import { BeatAnalysisFrame, BeatDetectorEngine } from './beatDetector';

export type MicrophoneStatus =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'permission-denied'
  | 'unavailable'
  | 'error';

export interface MicrophoneListenerCallbacks {
  onStatusChange: (status: MicrophoneStatus, message?: string) => void;
  onFrame: (frame: BeatAnalysisFrame) => void;
}

class MicrophoneAnalyzerService {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private detector = new BeatDetectorEngine();
  private frequencyData: Uint8Array<ArrayBuffer> | null = null;
  private timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  private active = false;

  updateConfig(sensitivity: number, cooldownMs: number): void {
    this.detector.updateConfig({ sensitivity, cooldownMs });
  }

  async start(callbacks: MicrophoneListenerCallbacks): Promise<void> {
    if (this.active) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      callbacks.onStatusChange(
        'unavailable',
        'Microphone capture is not supported in this browser or context.'
      );
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) {
      callbacks.onStatusChange(
        'unavailable',
        'Web Audio API is unavailable in this browser.'
      );
      return;
    }

    callbacks.onStatusChange('requesting', 'Requesting microphone access...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      this.mediaStream = stream;

      // Reuse single AudioContext instance across start/stop cycles
      if (!this.audioContext || this.audioContext.state === 'closed') {
        this.audioContext = new AudioCtx();
      }
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.65;

      this.sourceNode = this.audioContext.createMediaStreamSource(stream);
      this.sourceNode.connect(this.analyser);

      this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeDomainData = new Uint8Array(this.analyser.fftSize);
      this.detector.reset();
      this.active = true;

      // Monitor unexpected hardware track ends (e.g. mic unplugged)
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (this.active) {
            this.stop();
            callbacks.onStatusChange(
              'error',
              'Microphone input disconnected unexpectedly.'
            );
          }
        };
      }

      callbacks.onStatusChange('listening', 'Listening to room audio');

      const tick = () => {
        if (
          !this.active ||
          !this.analyser ||
          !this.audioContext ||
          !this.frequencyData ||
          !this.timeDomainData
        ) {
          return;
        }

        this.analyser.getByteFrequencyData(this.frequencyData);
        this.analyser.getByteTimeDomainData(this.timeDomainData);

        const frame = this.detector.processFrame({
          frequencyData: this.frequencyData,
          timeDomainData: this.timeDomainData,
          sampleRate: this.audioContext.sampleRate,
          fftSize: this.analyser.fftSize,
          nowMs: performance.now(),
        });

        callbacks.onFrame(frame);
        this.rafId = window.requestAnimationFrame(tick);
      };

      this.rafId = window.requestAnimationFrame(tick);
    } catch (err) {
      this.cleanupStreamAndNodes();
      const domError = err as DOMException | undefined;
      const name = domError?.name || '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        callbacks.onStatusChange(
          'permission-denied',
          'Microphone permission was denied. Allow microphone access in browser settings and retry.'
        );
      } else if (
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError' ||
        name === 'NotReadableError'
      ) {
        callbacks.onStatusChange(
          'unavailable',
          'No usable microphone device was found or it is busy in another app.'
        );
      } else {
        callbacks.onStatusChange(
          'error',
          domError?.message || 'Unable to initialize microphone audio capture.'
        );
      }
    }
  }

  stop(): void {
    this.active = false;
    this.cleanupStreamAndNodes();
    if (this.audioContext && this.audioContext.state === 'running') {
      this.audioContext.suspend().catch(() => {});
    }
  }

  private cleanupStreamAndNodes(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.sourceNode = null;
    }

    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.analyser = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.mediaStream = null;
    }

    this.frequencyData = null;
    this.timeDomainData = null;
    this.detector.reset();
  }
}

export const microphoneAnalyzer = new MicrophoneAnalyzerService();
