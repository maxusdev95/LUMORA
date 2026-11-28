export interface BeatAnalysisInput {
  frequencyData: Uint8Array;
  timeDomainData: Uint8Array;
  sampleRate: number;
  fftSize: number;
  nowMs: number;
}

export interface BeatDetectorConfig {
  /** Sensitivity from 10 (strict) to 100 (most sensitive) */
  sensitivity: number;
  /** Minimum milliseconds between detected beats */
  cooldownMs: number;
}

export interface BeatAnalysisFrame {
  /** Normalized live audio level (0-100) for meter display */
  audioLevel: number;
  /** True on the exact frame a beat transient is detected */
  beatDetected: boolean;
  /** Normalized energy [0..1] */
  energy: number;
  /** Adaptive detection threshold [0..1] */
  threshold: number;
  /** Estimated BPM (null until enough rhythmic beats are observed) */
  estimatedBpm: number | null;
}

const HISTORY_LENGTH = 45;
const MIN_ENERGY_FLOOR = 0.032;
const MIN_ONSET_DELTA = 0.012;
const MAX_IBI_MS = 1500; // 40 BPM
const MIN_IBI_MS = 300; // 200 BPM
const SILENCE_RESET_MS = 2200;

export class BeatDetectorEngine {
  private energyHistory: number[] = [];
  private prevEnergy = 0;
  private smoothedLevel = 0;
  private lastBeatTimeMs = -Infinity;
  private beatTimestamps: number[] = [];
  private smoothedBpm: number | null = null;
  private config: BeatDetectorConfig;

  constructor(config: Partial<BeatDetectorConfig> = {}) {
    this.config = {
      sensitivity: config.sensitivity ?? 72,
      cooldownMs: config.cooldownMs ?? 240,
    };
  }

  updateConfig(partial: Partial<BeatDetectorConfig>): void {
    if (typeof partial.sensitivity === 'number') {
      this.config.sensitivity = Math.max(10, Math.min(100, partial.sensitivity));
    }
    if (typeof partial.cooldownMs === 'number') {
      this.config.cooldownMs = Math.max(120, Math.min(600, partial.cooldownMs));
    }
  }

  reset(): void {
    this.energyHistory = [];
    this.prevEnergy = 0;
    this.smoothedLevel = 0;
    this.lastBeatTimeMs = -Infinity;
    this.beatTimestamps = [];
    this.smoothedBpm = null;
  }

  processFrame(input: BeatAnalysisInput): BeatAnalysisFrame {
    const { frequencyData, timeDomainData, sampleRate, fftSize, nowMs } = input;

    // 1. Time-domain RMS level for responsive meter (0-100)
    let sumSq = 0;
    for (let i = 0; i < timeDomainData.length; i++) {
      const normalized = (timeDomainData[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = timeDomainData.length > 0 ? Math.sqrt(sumSq / timeDomainData.length) : 0;
    // Scale RMS for typical mic levels while clamping at 100
    const rawLevel = Math.min(100, Math.round(rms * 240));
    this.smoothedLevel = Math.round(this.smoothedLevel * 0.55 + rawLevel * 0.45);

    // 2. Frequency-weighted bass + mid energy [0..1]
    const hzPerBin = sampleRate / Math.max(1, fftSize);
    const bassStart = Math.max(1, Math.floor(40 / hzPerBin));
    const bassEnd = Math.min(frequencyData.length - 1, Math.ceil(180 / hzPerBin));
    const midStart = bassEnd + 1;
    const midEnd = Math.min(frequencyData.length - 1, Math.ceil(2200 / hzPerBin));

    let bassSum = 0;
    let bassCount = 0;
    for (let i = bassStart; i <= bassEnd; i++) {
      bassSum += frequencyData[i] / 255;
      bassCount += 1;
    }

    let midSum = 0;
    let midCount = 0;
    for (let i = midStart; i <= midEnd; i++) {
      midSum += frequencyData[i] / 255;
      midCount += 1;
    }

    const bassEnergy = bassCount > 0 ? bassSum / bassCount : 0;
    const midEnergy = midCount > 0 ? midSum / midCount : 0;
    const energy = 0.72 * bassEnergy + 0.28 * midEnergy;

    // 3. Rolling energy baseline
    const historyLen = this.energyHistory.length;
    const localAverage =
      historyLen > 0
        ? this.energyHistory.reduce((acc, v) => acc + v, 0) / historyLen
        : energy;

    let varianceSum = 0;
    for (let i = 0; i < historyLen; i++) {
      const diff = this.energyHistory[i] - localAverage;
      varianceSum += diff * diff;
    }
    const stdDev = historyLen > 0 ? Math.sqrt(varianceSum / historyLen) : 0;

    // Map sensitivity [10..100] -> multiplier [2.1..1.18] and floor scaling
    const normSens = (this.config.sensitivity - 10) / 90;
    const multiplier = 2.1 - normSens * 0.92;
    const noiseFloor = MIN_ENERGY_FLOOR * (1.35 - normSens * 0.5);
    const adaptiveThreshold = Math.max(
      noiseFloor,
      localAverage * multiplier + stdDev * (0.45 - normSens * 0.25)
    );

    const onsetDelta = energy - this.prevEnergy;
    const minDelta = MIN_ONSET_DELTA * (1.4 - normSens * 0.6);
    const cooldownElapsed = nowMs - this.lastBeatTimeMs >= this.config.cooldownMs;

    const beatDetected =
      historyLen >= 8 &&
      cooldownElapsed &&
      energy > adaptiveThreshold &&
      onsetDelta >= minDelta;

    if (beatDetected) {
      this.lastBeatTimeMs = nowMs;
      this.recordBeatAndEstimateBpm(nowMs);
    } else if (
      this.beatTimestamps.length > 0 &&
      nowMs - this.beatTimestamps[this.beatTimestamps.length - 1] > SILENCE_RESET_MS
    ) {
      // Clear stale beat history after prolonged silence
      this.beatTimestamps = [];
      this.smoothedBpm = null;
    }

    this.energyHistory.push(energy);
    if (this.energyHistory.length > HISTORY_LENGTH) {
      this.energyHistory.shift();
    }
    this.prevEnergy = energy;

    return {
      audioLevel: this.smoothedLevel,
      beatDetected,
      energy,
      threshold: Math.min(1, adaptiveThreshold),
      estimatedBpm: this.smoothedBpm,
    };
  }

  private recordBeatAndEstimateBpm(nowMs: number): void {
    const prevBeat = this.beatTimestamps[this.beatTimestamps.length - 1];
    if (prevBeat !== undefined && nowMs - prevBeat > SILENCE_RESET_MS) {
      this.beatTimestamps = [nowMs];
      return;
    }

    this.beatTimestamps.push(nowMs);
    if (this.beatTimestamps.length > 10) {
      this.beatTimestamps.shift();
    }

    if (this.beatTimestamps.length < 3) return;

    const intervals: number[] = [];
    for (let i = 1; i < this.beatTimestamps.length; i++) {
      const ibi = this.beatTimestamps[i] - this.beatTimestamps[i - 1];
      if (ibi >= MIN_IBI_MS && ibi <= MAX_IBI_MS) {
        intervals.push(ibi);
      }
    }

    if (intervals.length < 2) return;

    const sorted = [...intervals].sort((a, b) => a - b);
    const medianIbi = sorted[Math.floor(sorted.length / 2)];
    let candidateBpm = 60000 / medianIbi;

    // Normalize octave ambiguities into comfortable music tempo range (70-175 BPM)
    while (candidateBpm < 70) candidateBpm *= 2;
    while (candidateBpm > 175) candidateBpm /= 2;

    const rounded = Math.max(60, Math.min(180, Math.round(candidateBpm)));
    this.smoothedBpm =
      this.smoothedBpm === null
        ? rounded
        : Math.round(this.smoothedBpm * 0.65 + rounded * 0.35);
  }
}
