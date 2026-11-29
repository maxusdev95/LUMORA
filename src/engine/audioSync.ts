export type CountdownStep = 3 | 2 | 1 | 0;

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  startAt: number,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  gainLevel = 0.25
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, startAt + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(gainLevel, startAt + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.01);
}

/**
 * Emits a 3-2-1 countdown followed by a sharp high-frequency acoustic sync chirp
 * and visual callback at step 0, working 100% offline with zero external audio assets.
 */
export function startHostAcousticCountdown(callbacks: {
  onStep: (step: CountdownStep, lockEpochMs?: number) => void;
  onDone?: () => void;
}): () => void {
  let cancelled = false;
  const timers: number[] = [];
  const ctx = getAudioContext();
  const stepMs = 750;
  const nowPerf = Date.now();

  if (ctx) {
    const baseAudio = ctx.currentTime + 0.04;
    // 3, 2, 1 ticks
    playTone(ctx, baseAudio, 880, 880, 0.08, 0.22);
    playTone(ctx, baseAudio + (stepMs / 1000), 880, 880, 0.08, 0.22);
    playTone(ctx, baseAudio + (stepMs * 2) / 1000, 1046, 1046, 0.09, 0.26);
    // Step 0 high-frequency sync chirp (3600Hz -> 4800Hz)
    playTone(ctx, baseAudio + (stepMs * 3) / 1000, 3600, 4800, 0.11, 0.34);
  }

  const steps: CountdownStep[] = [3, 2, 1, 0];
  steps.forEach((step, idx) => {
    const t = window.setTimeout(() => {
      if (cancelled) return;
      const lockTime = step === 0 ? nowPerf + stepMs * 3 : undefined;
      callbacks.onStep(step, lockTime);
      if (step === 0) {
        callbacks.onDone?.();
      }
    }, idx * stepMs);
    timers.push(t);
  });

  return () => {
    cancelled = true;
    timers.forEach((t) => window.clearTimeout(t));
  };
}

/**
 * Listens via device microphone AnalyserNode for the 3.5kHz-5.0kHz sync lock chirp
 * emitted by the Host in Offline Air-Gap mode and calls onDetected(timestamp).
 */
export async function startGuestAcousticListener(params: {
  onDetected: (detectedAtMs: number) => void;
  onError: (message: string) => void;
}): Promise<() => void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    !navigator.mediaDevices.getUserMedia
  ) {
    params.onError('Microphone not available in this browser.');
    return () => {};
  }

  let stopped = false;
  let rafId = 0;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;

  const cleanup = () => {
    stopped = true;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      stream = null;
    }
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });

    if (stopped) {
      cleanup();
      return () => {};
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) {
      cleanup();
      params.onError('Web Audio API unavailable.');
      return () => {};
    }

    ctx = new Ctx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.25;
    source.connect(analyser);

    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const sampleRate = ctx.sampleRate || 48000;
    const binHz = sampleRate / analyser.fftSize;
    const targetStartBin = Math.max(1, Math.floor(3400 / binHz));
    const targetEndBin = Math.min(
      freqBins.length - 1,
      Math.ceil(5000 / binHz)
    );
    const refStartBin = Math.max(1, Math.floor(600 / binHz));
    const refEndBin = Math.min(freqBins.length - 1, Math.floor(2400 / binHz));

    let baseline = 25;
    let consecutiveHits = 0;
    const startedAt = performance.now();

    const scan = () => {
      if (stopped) return;
      analyser.getByteFrequencyData(freqBins);

      let targetPeak = 0;
      for (let i = targetStartBin; i <= targetEndBin; i++) {
        if (freqBins[i] > targetPeak) targetPeak = freqBins[i];
      }

      let refSum = 0;
      let refCount = 0;
      for (let i = refStartBin; i <= refEndBin; i++) {
        refSum += freqBins[i];
        refCount++;
      }
      const refAvg = refCount > 0 ? refSum / refCount : 20;

      // Adapt ambient baseline gently during initial 300ms+
      baseline = baseline * 0.92 + targetPeak * 0.08;

      const isWarm = performance.now() - startedAt > 250;
      if (
        isWarm &&
        targetPeak > 115 &&
        targetPeak > baseline * 1.9 &&
        targetPeak > refAvg * 1.55
      ) {
        consecutiveHits += 1;
        if (consecutiveHits >= 2) {
          const detectedAt = Date.now();
          cleanup();
          params.onDetected(detectedAt);
          return;
        }
      } else {
        consecutiveHits = 0;
      }

      rafId = window.requestAnimationFrame(scan);
    };

    rafId = window.requestAnimationFrame(scan);
    return cleanup;
  } catch (err) {
    cleanup();
    const message =
      err instanceof Error && err.name === 'NotAllowedError'
        ? 'Mic permission denied. Use Tap Sync on "0" instead.'
        : 'Unable to open microphone. Use Tap Sync on "0".';
    params.onError(message);
    return () => {};
  }
}
