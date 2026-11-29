import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  LogOut,
  Mic,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  Unlock,
  Volume2,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import flashlightIcon from '../assets/flashlight-icon.webp';
import { COLOR_PRESETS, LIGHTING_TEMPLATES } from '../data/presets';
import { startGuestAcousticListener } from '../engine/audioSync';
import {
  syncEngine,
  SyncStatusSnapshot,
  zoneGroupToCoord,
  zoneGroupToLabel,
} from '../engine/syncEngine';
import { torchController, TorchStatus } from '../hardware/torchController';
import {
  ConnectionTier,
  GroupId,
  LightingSyncState,
  SocketConnectionState,
} from '../types/lumora';
import { LightOutputPreview } from './LightOutputPreview';

interface AudienceScreenProps {
  sessionId: string;
  deviceName: string;
  participantId: string;
  assignedGroup: GroupId;
  connectionTier: ConnectionTier;
  hostBrightnessOverride?: number | null;
  lighting: LightingSyncState;
  connectionState: SocketConnectionState;
  statusMessage: string;
  beatTick: number;
  onChangeLocalZone?: (group: GroupId) => void;
  onReconnect: () => void;
  onLeaveShow: () => void;
}

const ZONE_OPTIONS: { id: GroupId; label: string }[] = [
  { id: 'floor', label: 'Front' },
  { id: 'balcony', label: 'Mid' },
  { id: 'booth', label: 'Back' },
];

const HOLD_UNLOCK_MS = 2000;

export function AudienceScreen({
  sessionId,
  deviceName,
  participantId,
  assignedGroup,
  connectionTier,
  hostBrightnessOverride = null,
  lighting,
  connectionState,
  statusMessage,
  beatTick,
  onChangeLocalZone,
  onReconnect,
  onLeaveShow,
}: AudienceScreenProps) {
  const [localBrightness, setLocalBrightness] = useState<number | null>(null);
  const [localZone, setLocalZone] = useState<GroupId>(assignedGroup);
  const [torchArmed, setTorchArmed] = useState(false);
  const [torchStatus, setTorchStatus] = useState<TorchStatus>('idle');
  const [torchMessage, setTorchMessage] = useState('');
  const [lightLit, setLightLit] = useState(false);

  // Onboarding 100% Brightness & Wake Lock hint
  const [showBrightnessBanner, setShowBrightnessBanner] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Accidental-Touch Lock: requires 2-second long-press on corner pill to unlock drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number>(0);

  // Offline Air-Gap Acoustic Sync state
  const [listeningChirp, setListeningChirp] = useState(false);
  const [chirpMessage, setChirpMessage] = useState('');
  const stopChirpRef = useRef<(() => void) | null>(null);

  // Live SyncEngine telemetry
  const [syncSnap, setSyncSnap] = useState<SyncStatusSnapshot>(() =>
    syncEngine.getSnapshot()
  );
  useEffect(() => {
    return syncEngine.subscribe(setSyncSnap);
  }, []);

  useEffect(() => {
    setLocalZone(assignedGroup);
  }, [assignedGroup]);

  useEffect(() => {
    const t = window.setTimeout(() => setShowBrightnessBanner(false), 6500);
    return () => window.clearTimeout(t);
  }, []);

  const selectedColor =
    COLOR_PRESETS.find((c) => c.id === lighting.colorId) ?? {
      id: 'custom',
      name: 'Custom',
      hex: lighting.customHex || '#06B6D4',
    };
  const selectedTemplate =
    LIGHTING_TEMPLATES.find((t) => t.id === lighting.templateId) ??
    LIGHTING_TEMPLATES[0];

  const activeZone = onChangeLocalZone ? localZone : assignedGroup;
  const isGroupMuted = lighting.mutedGroups.includes(activeZone);
  const effectiveBlackout = lighting.status === 'blackout' || isGroupMuted;
  const effectiveActive = lighting.status === 'playing' && !effectiveBlackout;

  const isAirGap = connectionTier === 'offline_airgap';
  const isOfflineDrift =
    !isAirGap &&
    (connectionState === 'disconnected' ||
      connectionState === 'error' ||
      connectionState === 'reconnecting' ||
      syncSnap.isOfflineDrift);

  const hostTargetBrightness =
    hostBrightnessOverride !== null ? hostBrightnessOverride : lighting.intensity;
  const effectiveBrightness =
    localBrightness !== null ? localBrightness : hostTargetBrightness;

  useEffect(() => {
    if (hostBrightnessOverride !== null) {
      setLocalBrightness(null);
    }
  }, [hostBrightnessOverride]);

  // Keep mobile screen awake while Guest node is active
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const nav = navigator as unknown as {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };

    const acquireWakeLock = async () => {
      if (!nav.wakeLock || cancelled) return;
      try {
        wakeLock = await nav.wakeLock.request('screen');
        if (!cancelled) setWakeLockActive(true);
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    void acquireWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, []);

  // Drive physical rear LED torch in sync with LightOutputPreview & Host torchEnabled
  const hostTorchAllowed = lighting.torchEnabled !== false;
  useEffect(() => {
    if (!torchArmed || torchStatus !== 'ready') return;
    const shouldLight =
      hostTorchAllowed && effectiveActive && !effectiveBlackout && lightLit;
    torchController.setTorch(shouldLight);
  }, [
    torchArmed,
    torchStatus,
    hostTorchAllowed,
    effectiveActive,
    effectiveBlackout,
    lightLit,
  ]);

  useEffect(() => {
    return () => {
      stopChirpRef.current?.();
      void torchController.disable();
    };
  }, []);

  // 2-Second Long-Press Hold Handler for Accidental-Touch Lock
  const cancelHold = () => {
    holdStartRef.current = null;
    if (holdRafRef.current) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = 0;
    }
    setHoldProgress(0);
  };

  const startHold = () => {
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    cancelHold();
    holdStartRef.current = performance.now();

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(1, elapsed / HOLD_UNLOCK_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        holdStartRef.current = null;
        setHoldProgress(0);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(25);
        }
        setDrawerOpen(true);
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(tick);
    };
    holdRafRef.current = window.requestAnimationFrame(tick);
  };

  const handleToggleFlashlight = async () => {
    if (torchArmed) {
      setTorchArmed(false);
      setTorchStatus('idle');
      setTorchMessage('');
      await torchController.disable();
      return;
    }

    setTorchStatus('requesting');
    setTorchMessage('Enabling camera LED...');
    const res = await torchController.enable();
    setTorchStatus(res.status);
    setTorchMessage(res.message);
    setTorchArmed(res.status === 'ready');
  };

  const handleToggleAcousticListen = async () => {
    if (listeningChirp) {
      stopChirpRef.current?.();
      stopChirpRef.current = null;
      setListeningChirp(false);
      setChirpMessage('');
      return;
    }
    setListeningChirp(true);
    setChirpMessage('Listening for Host 3-2-1 chirp...');
    const stop = await startGuestAcousticListener({
      onDetected: (detectedMs) => {
        syncEngine.lockAirGapAnchor(detectedMs);
        setListeningChirp(false);
        setChirpMessage('Acoustic lock synced!');
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([30, 40, 30]);
        }
      },
      onError: (msg) => {
        setListeningChirp(false);
        setChirpMessage(msg);
      },
    });
    stopChirpRef.current = stop;
  };

  const handleManualAirGapLock = () => {
    syncEngine.lockAirGapAnchor();
    setChirpMessage('Locked on Beat 1');
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
  };

  const handleZoneSelect = (z: GroupId) => {
    setLocalZone(z);
    onChangeLocalZone?.(z);
  };

  const pillBadgeText = isAirGap
    ? `AIR-GAP ${syncSnap.airGapOffsetMs >= 0 ? `+${syncSnap.airGapOffsetMs}` : syncSnap.airGapOffsetMs}ms`
    : isOfflineDrift
    ? 'OFFLINE DRIFT'
    : syncSnap.accuracyMs !== null
    ? `LOCKED ±${syncSnap.accuracyMs}ms`
    : 'SYNCING';

  const anchorForPreview = isAirGap
    ? syncEngine.getAirGapAnchor() ?? lighting.anchorTime ?? lighting.syncEpoch ?? 0
    : lighting.anchorTime ?? lighting.syncEpoch ?? 0;

  return (
    <div className="fixed inset-0 h-[100dvh] w-full bg-black text-slate-100 overflow-hidden select-none">
      {/* 95%+ Pure Full-Bleed Color / Shader Canvas */}
      <div
        className="absolute inset-0 transition-[filter] duration-150"
        style={{
          filter: `brightness(${(0.2 + 0.8 * (effectiveBrightness / 100)).toFixed(2)})`,
        }}
      >
        <LightOutputPreview
          active={effectiveActive}
          reactiveOnly={lighting.micSyncActive}
          blackout={effectiveBlackout}
          colorHex={selectedColor.hex}
          secondaryHex={selectedColor.secondaryHex}
          lightCategory={lighting.lightCategory ?? 'color'}
          rgbMode={lighting.rgbMode ?? 'flashy'}
          templatePattern={selectedTemplate.pattern}
          colorBehavior={lighting.colorBehavior ?? 'sharp'}
          velocity={lighting.velocity ?? 100}
          hueShift={lighting.hueShift ?? 0}
          bpm={lighting.bpm}
          rhythm={lighting.rhythm}
          flashDurationMs={lighting.flashDurationMs}
          flashEnabled={lighting.flashEnabled ?? true}
          intensity={effectiveBrightness}
          strobeBoost={lighting.strobeBoost ?? 0}
          syncEpoch={lighting.syncEpoch ?? 0}
          anchorTime={anchorForPreview}
          zoneCoord={zoneGroupToCoord(activeZone)}
          waveSpanMs={lighting.waveSpanMs ?? 450}
          gradientStyle={lighting.gradientStyle ?? 'linear'}
          gradientDirection={lighting.gradientDirection ?? 'forward'}
          gradientBehavior={lighting.gradientBehavior ?? 'glide'}
          gradientColors={lighting.gradientColors}
          manualBeatTick={beatTick}
          fillContainer
          allowFullscreen={false}
          onLitChange={setLightLit}
        />
      </div>

      {/* On-Join Brightness 100% + Wake Lock Prompt */}
      {showBrightnessBanner && !drawerOpen && (
        <div
          className="fixed left-3 right-3 z-20 flex justify-center pointer-events-none"
          style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0.75rem))' }}
        >
          <button
            type="button"
            onClick={() => setShowBrightnessBanner(false)}
            className="pointer-events-auto max-w-sm px-3.5 py-2 rounded-2xl bg-black/75 backdrop-blur-md border border-cyan-400/35 text-xs text-slate-100 flex items-center gap-2.5 shadow-xl"
          >
            <Sun className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-left leading-snug">
              Set phone brightness to <strong>100%</strong>.{' '}
              {wakeLockActive ? 'Screen wake locked.' : 'Keep screen active.'}
            </span>
            <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </div>
      )}

      {/* Quick Edge-Tap Phase Nudge (-10ms / +10ms) in Air-Gap Mode */}
      {isAirGap && !drawerOpen && (
        <div
          className="fixed left-3 z-20 flex items-center gap-1.5"
          style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))' }}
        >
          <button
            type="button"
            onClick={() => syncEngine.nudgePhase(-10)}
            aria-label="Nudge phase minus 10ms"
            className="h-9 px-2.5 rounded-xl bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-[11px] font-mono font-bold text-slate-200 inline-flex items-center gap-1 active:scale-95"
          >
            <Minus className="w-3 h-3 text-cyan-300" />
            <span>10ms</span>
          </button>
          <button
            type="button"
            onClick={() => syncEngine.nudgePhase(10)}
            aria-label="Nudge phase plus 10ms"
            className="h-9 px-2.5 rounded-xl bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-[11px] font-mono font-bold text-slate-200 inline-flex items-center gap-1 active:scale-95"
          >
            <Plus className="w-3 h-3 text-fuchsia-300" />
            <span>10ms</span>
          </button>
        </div>
      )}

      {/* Minimal Accidental-Touch-Locked Corner Status Pill (2-sec Hold to Unlock) */}
      <div
        className="fixed right-3 z-30 flex flex-col items-end gap-1.5"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))' }}
      >
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Hold 2 seconds to unlock Guest controls"
          className="relative overflow-hidden min-h-[38px] px-3 py-1.5 rounded-xl bg-black/65 hover:bg-black/80 backdrop-blur-md border border-white/20 text-[11px] font-mono font-bold text-white flex items-center gap-2 shadow-lg touch-none"
        >
          {/* Hold progress fill */}
          {holdProgress > 0 && (
            <span
              className="absolute inset-y-0 left-0 bg-cyan-400/35 transition-none pointer-events-none"
              style={{ width: `${Math.round(holdProgress * 100)}%` }}
            />
          )}

          {isOfflineDrift ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 relative z-10 shrink-0" />
          ) : isAirGap ? (
            <Volume2 className="w-3.5 h-3.5 text-fuchsia-300 relative z-10 shrink-0" />
          ) : (
            <Wifi className="w-3.5 h-3.5 text-emerald-400 relative z-10 shrink-0" />
          )}

          <span className="relative z-10 tracking-tight">{pillBadgeText}</span>
          <span className="relative z-10 text-slate-400">·</span>
          <span className="relative z-10 text-cyan-300">
            {zoneGroupToLabel(activeZone)}
          </span>
          <span className="relative z-10 ml-0.5 text-slate-400">
            {drawerOpen ? (
              <Unlock className="w-3 h-3 text-cyan-300" />
            ) : (
              <Lock className="w-3 h-3" />
            )}
          </span>
        </button>
        {holdProgress > 0 && !drawerOpen && (
          <span className="text-[10px] font-mono text-cyan-300 bg-black/70 px-2 py-0.5 rounded-md">
            Hold to unlock...
          </span>
        )}
      </div>

      {/* Unlocked Guest Utility Drawer (Strictly Guest Controls Only — No Host/App Settings) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#0D0F18]/95 border border-white/15 p-4 space-y-3 shadow-2xl max-h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Guest Identity & Room Status */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white truncate">
                  {lighting.showName}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {deviceName || 'Guest'} · {sessionId || 'AIR-GAP'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Lock Guest Screen"
                className="min-h-[36px] px-2.5 rounded-xl bg-[#171A28] hover:bg-[#1F2436] border border-white/10 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            </div>

            {/* Connection & Drift Warning */}
            {isOfflineDrift && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-950/40 px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                  <p className="text-[11px] text-amber-100 truncate">
                    {statusMessage || 'Offline Drift — pulsing on last BPM'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onReconnect}
                  className="min-h-[32px] px-2.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Resync</span>
                </button>
              </div>
            )}

            {/* Zone Selector (Front / Mid / Back for spatial crowd wave) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">
                  Spatial Crowd Zone
                </span>
                <span className="font-mono text-cyan-300">
                  {lighting.bpm} BPM
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#07080F] border border-white/10">
                {ZONE_OPTIONS.map((z) => {
                  const active = activeZone === z.id;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => handleZoneSelect(z.id)}
                      className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors ${
                        active
                          ? 'bg-cyan-400 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {z.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Air-Gap Acoustic / Manual Sync & Phase Nudge */}
            {isAirGap && (
              <div className="rounded-xl border border-fuchsia-400/25 bg-[#090B14] p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-fuchsia-300">
                    Offline Air-Gap Sync
                  </span>
                  <span className="font-mono text-slate-300">
                    Offset: {syncSnap.airGapOffsetMs >= 0 ? `+${syncSnap.airGapOffsetMs}` : syncSnap.airGapOffsetMs}ms
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleAcousticListen()}
                    className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                      listeningChirp
                        ? 'bg-fuchsia-500 text-slate-950 border-fuchsia-300'
                        : 'bg-[#151828] text-fuchsia-200 border-fuchsia-400/30'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>{listeningChirp ? 'Listening...' : 'Mic Chirp'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleManualAirGapLock}
                    className="min-h-[38px] px-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Tap &quot;0&quot; Sync</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => syncEngine.nudgePhase(-10)}
                    className="flex-1 min-h-[34px] rounded-lg bg-[#141724] border border-white/10 text-xs font-mono text-slate-200"
                  >
                    -10ms
                  </button>
                  <button
                    type="button"
                    onClick={() => syncEngine.resetAirGapNudge()}
                    className="min-h-[34px] px-3 rounded-lg bg-[#141724] border border-white/10 text-[11px] font-mono text-slate-400"
                  >
                    0ms
                  </button>
                  <button
                    type="button"
                    onClick={() => syncEngine.nudgePhase(10)}
                    className="flex-1 min-h-[34px] rounded-lg bg-[#141724] border border-white/10 text-xs font-mono text-slate-200"
                  >
                    +10ms
                  </button>
                </div>
                {chirpMessage && (
                  <p className="text-[11px] text-cyan-300">{chirpMessage}</p>
                )}
              </div>
            )}

            {/* Local Screen Dimmer */}
            <div className="rounded-xl bg-[#07080F] border border-white/10 px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">
                  Local Screen Brightness
                </span>
                <div className="flex items-center gap-2">
                  {localBrightness !== null && (
                    <button
                      type="button"
                      onClick={() => setLocalBrightness(null)}
                      className="text-[10px] font-mono text-cyan-300 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Host</span>
                    </button>
                  )}
                  <span className="font-mono font-bold text-cyan-300">
                    {effectiveBrightness}%
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={effectiveBrightness}
                onChange={(e) => setLocalBrightness(Number(e.target.value))}
                aria-label="Device Brightness"
                className="w-full console-slider"
              />
            </div>

            {/* Camera Flashlight LED Toggle */}
            <button
              type="button"
              onClick={() => void handleToggleFlashlight()}
              disabled={torchStatus === 'requesting'}
              className={`w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-3 ${
                torchArmed && hostTorchAllowed
                  ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-400 text-slate-950 border-cyan-300'
                  : 'bg-[#121523] text-slate-200 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={flashlightIcon}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover shrink-0"
                />
                <div className="text-left min-w-0">
                  <p className="text-xs font-bold leading-tight">
                    Camera LED Torch
                  </p>
                  <p
                    className={`text-[10px] truncate ${
                      torchArmed && hostTorchAllowed
                        ? 'text-slate-950/80'
                        : 'text-slate-400'
                    }`}
                  >
                    {torchMessage || 'Sync rear flashlight'}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-extrabold shrink-0">
                {torchArmed ? 'ON' : 'OFF'}
              </span>
            </button>

            {/* Only Action Allowed to Leave: Leave Room */}
            <div className="pt-1 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
              <span>{participantId || 'NODE'}</span>
              <button
                type="button"
                onClick={onLeaveShow}
                className="min-h-[40px] px-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Leave Room</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
