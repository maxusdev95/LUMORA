export interface SyncSample {
  t0: number;
  t1: number;
  t2: number;
  t3: number;
  rtt: number;
  theta: number;
  recordedAt: number;
}

export interface SyncStatusSnapshot {
  thetaMs: number;
  bestRttMs: number | null;
  accuracyMs: number | null;
  airGapOffsetMs: number;
  sampleCount: number;
  lastSyncAt: number;
  isOfflineDrift: boolean;
}

const MAX_SAMPLES = 8;
const STALE_SYNC_THRESHOLD_MS = 22000;

export class LumoraSyncEngine {
  private samples: SyncSample[] = [];
  private thetaMs = 0;
  private bestRttMs: number | null = null;
  private airGapOffsetMs = 0;
  private airGapAnchorTime: number | null = null;
  private lastSyncAt = 0;
  private isHostAuthority = false;

  private readonly originEpochMs = Date.now();
  private readonly originPerfMs =
    typeof performance !== 'undefined' ? performance.now() : 0;

  private listeners = new Set<(snapshot: SyncStatusSnapshot) => void>();
  private scheduledCues = new Map<number, number>();
  private nextCueId = 1;

  /** Monotonic wall-clock approximation anchored to performance.now() */
  getLocalNow(): number {
    if (typeof performance !== 'undefined') {
      return this.originEpochMs + (performance.now() - this.originPerfMs);
    }
    return Date.now();
  }

  /** Authoritative synchronized room timestamp (local + NTP theta + manual air-gap nudge) */
  getSyncedNow(): number {
    if (this.isHostAuthority) {
      return this.getLocalNow();
    }
    return this.getLocalNow() + this.thetaMs + this.airGapOffsetMs;
  }

  setHostAuthority(isHost: boolean): void {
    this.isHostAuthority = isHost;
    if (isHost) {
      this.thetaMs = 0;
      this.bestRttMs = 0;
      this.lastSyncAt = this.getLocalNow();
    }
    this.emit();
  }

  /**
   * NTP 4-timestamp offset estimation:
   * RTT = (t3 - t0) - (t2 - t1)
   * theta = ((t1 - t0) + (t2 - t3)) / 2
   * Keeps rolling window of last 8 samples, picks minimum RTT to filter network jitter,
   * and smoothly interpolates theta.
   */
  recordPong(params: {
    t0: number;
    t1?: number;
    t2?: number;
    t3?: number;
  }): SyncSample | null {
    if (this.isHostAuthority) return null;
    const t3 = params.t3 ?? this.getLocalNow();
    const t0 = params.t0;
    const t1 = typeof params.t1 === 'number' ? params.t1 : (t0 + t3) / 2;
    const t2 = typeof params.t2 === 'number' ? params.t2 : t1;

    const rtt = Math.max(0, t3 - t0 - (t2 - t1));
    // Reject obvious corrupted outlier packets (> 10s)
    if (!Number.isFinite(rtt) || rtt > 10000) return null;

    const rawTheta = (t1 - t0 + (t2 - t3)) / 2;
    const sample: SyncSample = {
      t0,
      t1,
      t2,
      t3,
      rtt,
      theta: rawTheta,
      recordedAt: t3,
    };

    this.samples.push(sample);
    if (this.samples.length > MAX_SAMPLES) {
      this.samples.shift();
    }

    let best = this.samples[0];
    for (const s of this.samples) {
      if (s.rtt < best.rtt) best = s;
    }

    const firstLock = this.lastSyncAt === 0;
    const delta = Math.abs(best.theta - this.thetaMs);
    if (firstLock || delta > 350) {
      this.thetaMs = best.theta;
    } else {
      const alpha = 0.28;
      this.thetaMs = this.thetaMs + (best.theta - this.thetaMs) * alpha;
    }

    this.bestRttMs = Math.round(best.rtt);
    this.lastSyncAt = t3;
    this.emit();
    return sample;
  }

  /** Air-Gap manual micro phase nudge (-10ms / +10ms) */
  nudgePhase(deltaMs: number): number {
    this.airGapOffsetMs = Math.max(
      -2000,
      Math.min(2000, Math.round(this.airGapOffsetMs + deltaMs))
    );
    this.emit();
    return this.airGapOffsetMs;
  }

  resetAirGapNudge(): void {
    this.airGapOffsetMs = 0;
    this.emit();
  }

  lockAirGapAnchor(anchorNow?: number): number {
    const locked = typeof anchorNow === 'number' ? anchorNow : this.getLocalNow();
    this.airGapAnchorTime = locked;
    this.lastSyncAt = this.getLocalNow();
    this.bestRttMs = 0;
    this.emit();
    return locked;
  }

  getAirGapAnchor(): number | null {
    return this.airGapAnchorTime;
  }

  reset(): void {
    this.samples = [];
    this.thetaMs = 0;
    this.bestRttMs = null;
    this.airGapOffsetMs = 0;
    this.airGapAnchorTime = null;
    this.lastSyncAt = 0;
    this.isHostAuthority = false;
    this.cancelAllCues();
    this.emit();
  }

  /**
   * Schedules a discrete cue against authoritative targetTime - theta,
   * aligned to requestAnimationFrame display refresh boundaries.
   */
  scheduleCue(targetTime: number, callback: () => void): () => void {
    const id = this.nextCueId++;
    const delayMs = targetTime - this.getSyncedNow();

    if (delayMs <= 6) {
      const raf = window.requestAnimationFrame(() => {
        this.scheduledCues.delete(id);
        callback();
      });
      this.scheduledCues.set(id, raf);
      return () => {
        const handle = this.scheduledCues.get(id);
        if (handle !== undefined) {
          window.cancelAnimationFrame(handle);
          this.scheduledCues.delete(id);
        }
      };
    }

    // Wait coarse interval minus one frame, then lock final edge to rAF vsync
    const coarseDelay = Math.max(0, delayMs - 14);
    const timeoutId = window.setTimeout(() => {
      const raf = window.requestAnimationFrame(() => {
        this.scheduledCues.delete(id);
        callback();
      });
      this.scheduledCues.set(id, raf);
    }, coarseDelay);

    this.scheduledCues.set(id, timeoutId);

    return () => {
      const handle = this.scheduledCues.get(id);
      if (handle !== undefined) {
        window.clearTimeout(handle);
        window.cancelAnimationFrame(handle);
        this.scheduledCues.delete(id);
      }
    };
  }

  cancelAllCues(): void {
    for (const handle of this.scheduledCues.values()) {
      window.clearTimeout(handle);
      window.cancelAnimationFrame(handle);
    }
    this.scheduledCues.clear();
  }

  /**
   * Deterministic phase helper: computes exact elapsed time & cycle progress
   * for any continuous or spatial crowd-wave effect with zero packet spam.
   */
  computePhase(params: {
    anchorTime: number;
    cycleMs: number;
    zoneCoord?: number;
    waveSpanMs?: number;
  }): {
    elapsedMs: number;
    cycleIndex: number;
    phase: number;
  } {
    const safeCycle = Math.max(40, params.cycleMs);
    const syncedNow = this.getSyncedNow();
    const spatialDelay =
      (params.zoneCoord ?? 0) * Math.max(0, params.waveSpanMs ?? 0);
    const effectiveElapsed = Math.max(
      0,
      syncedNow - params.anchorTime - spatialDelay
    );
    const cycleIndex = Math.floor(effectiveElapsed / safeCycle);
    const phase = (effectiveElapsed % safeCycle) / safeCycle;
    return {
      elapsedMs: effectiveElapsed,
      cycleIndex,
      phase,
    };
  }

  getSnapshot(): SyncStatusSnapshot {
    const now = this.getLocalNow();
    const isOfflineDrift =
      !this.isHostAuthority &&
      this.lastSyncAt > 0 &&
      now - this.lastSyncAt > STALE_SYNC_THRESHOLD_MS;

    return {
      thetaMs: Math.round(this.thetaMs),
      bestRttMs: this.bestRttMs,
      accuracyMs:
        this.bestRttMs !== null ? Math.max(1, Math.round(this.bestRttMs / 2)) : null,
      airGapOffsetMs: this.airGapOffsetMs,
      sampleCount: this.samples.length,
      lastSyncAt: this.lastSyncAt,
      isOfflineDrift,
    };
  }

  subscribe(listener: (snapshot: SyncStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export const syncEngine = new LumoraSyncEngine();

export function zoneGroupToCoord(groupId: string): number {
  switch (groupId) {
    case 'balcony':
      return 0.5;
    case 'booth':
      return 1.0;
    case 'floor':
    default:
      return 0.0;
  }
}

export function zoneGroupToLabel(groupId: string): string {
  switch (groupId) {
    case 'balcony':
      return 'Mid';
    case 'booth':
      return 'Back';
    case 'floor':
    default:
      return 'Front';
  }
}
