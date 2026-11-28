import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Flashlight,
  Loader2,
  Mic,
  Radio,
  RefreshCw,
  RotateCcw,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  COLOR_PRESETS,
  GROUP_DEFINITIONS,
  LIGHTING_TEMPLATES,
} from '../data/presets';
import {
  isInsideIframe,
  torchController,
  TorchStatus,
} from '../hardware/torchController';
import {
  GroupId,
  LightingSyncState,
  SocketConnectionState,
} from '../types/lumora';
import { LightOutputPreview } from './LightOutputPreview';

interface AudienceScreenProps {
  sessionId: string;
  participantId: string;
  deviceName: string;
  assignedGroup: GroupId;
  lighting: LightingSyncState;
  beatTick: number;
  connectionState: SocketConnectionState;
  statusMessage: string;
  onLeaveShow: () => void;
  onReconnect: () => void;
}

export function AudienceScreen({
  sessionId,
  participantId,
  deviceName,
  assignedGroup,
  lighting,
  beatTick,
  connectionState,
  statusMessage,
  onLeaveShow,
  onReconnect,
}: AudienceScreenProps) {
  const [torchArmed, setTorchArmed] = useState(false);
  const [torchStatus, setTorchStatus] = useState<TorchStatus>('idle');
  const [torchMessage, setTorchMessage] = useState('');
  const [lightLit, setLightLit] = useState(false);
  // Null = follow Host brightness; number = local device brightness override (0..100)
  const [localBrightness, setLocalBrightness] = useState<number | null>(null);

  const selectedColor =
    COLOR_PRESETS.find((c) => c.id === lighting.colorId) ?? {
      id: 'custom',
      name: 'Custom',
      hex: lighting.customHex || '#06B6D4',
    };
  const selectedTemplate =
    LIGHTING_TEMPLATES.find((t) => t.id === lighting.templateId) ??
    LIGHTING_TEMPLATES[0];

  const isGroupMuted = lighting.mutedGroups.includes(assignedGroup);
  const groupLabel =
    GROUP_DEFINITIONS.find((g) => g.id === assignedGroup)?.name ?? 'Floor';

  const isConnected = connectionState === 'connected';
  const isConnecting =
    connectionState === 'connecting' || connectionState === 'reconnecting';

  const effectiveBlackout =
    lighting.status === 'blackout' || isGroupMuted || !isConnected;
  const effectiveActive =
    isConnected && lighting.status === 'playing' && !isGroupMuted;

  // Whenever Host moves the main Brightness slider, all connected devices follow it immediately
  useEffect(() => {
    setLocalBrightness(null);
  }, [lighting.intensity]);

  const effectiveBrightness = localBrightness ?? lighting.intensity;

  // Screen Wake Lock keeps Guest display awake during party sync
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquireWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: {
            request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
          };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          const lock = await nav.wakeLock.request('screen');
          if (cancelled) {
            void lock.release().catch(() => {});
          } else {
            wakeLock = lock;
          }
        }
      } catch {
        // Wake Lock not supported or battery saver active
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

  // Drive physical rear camera LED torch in sync with LightOutputPreview & Host torchEnabled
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

  // Cleanly release hardware torch on unmount
  useEffect(() => {
    return () => {
      void torchController.disable();
    };
  }, []);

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
    if (res.status === 'ready') {
      setTorchArmed(true);
    } else {
      setTorchArmed(false);
    }
  };

  const statusHeadline = !isConnected
    ? connectionState === 'reconnecting'
      ? 'Reconnecting...'
      : connectionState === 'connecting'
      ? 'Connecting...'
      : statusMessage || 'Offline'
    : isGroupMuted
    ? `${groupLabel} Muted`
    : lighting.status === 'playing'
    ? lighting.micSyncActive
      ? 'Mic Sync'
      : 'Live'
    : lighting.status === 'blackout'
    ? 'Blackout'
    : 'Paused';

  return (
    <div className="min-h-screen flex flex-col bg-[#06060B] text-slate-100">
      <header className="sticky top-0 z-40 h-14 border-b border-white/10 bg-[#06060B]/90 backdrop-blur-md">
        <div className="max-w-md mx-auto h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onLeaveShow}
            className="min-h-[44px] px-2 -ml-2 rounded-lg text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-sm font-medium shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Leave</span>
          </button>

          <p className="font-display text-sm font-bold text-white truncate">
            {lighting.showName}
          </p>

          <span className="font-mono text-xs text-cyan-400 shrink-0">
            {sessionId}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-4 flex flex-col justify-between gap-4">
        <div className="space-y-3.5">
          {/* Compact Connection & Mode Strip */}
          <section className="rounded-2xl bg-[#0D0F19] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div
              className={`flex items-center gap-2 font-semibold truncate ${
                isConnected
                  ? 'text-emerald-400'
                  : isConnecting
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              {isConnecting ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : isConnected ? (
                <Wifi className="w-4 h-4 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{deviceName}</span>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400 shrink-0">
              <span>{groupLabel}</span>
              {lighting.micSyncActive ? (
                <span className="inline-flex items-center gap-1 text-fuchsia-300">
                  <Mic className="w-3.5 h-3.5" />
                  <span>Mic</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <Radio className="w-3.5 h-3.5" />
                  <span>{lighting.bpm}</span>
                </span>
              )}
            </div>
          </section>

          {(connectionState === 'disconnected' ||
            connectionState === 'error') && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-950/50 p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-rose-200 truncate">
                  {statusMessage || 'Disconnected'}
                </p>
                {participantId && (
                  <p className="text-[11px] font-mono text-rose-300/75 truncate">
                    {participantId}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onReconnect}
                className="min-h-[42px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Docked Synced Light Preview (with Fullscreen Maximize Toggle) */}
          <section className="sticky top-14 z-30 -mx-4 px-4 pt-1 pb-2.5 bg-[#06060B]/95 backdrop-blur-md border-b border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span
                className={`text-xs font-mono font-bold uppercase tracking-wider ${
                  effectiveActive
                    ? 'text-cyan-300'
                    : effectiveBlackout
                    ? 'text-rose-400'
                    : 'text-amber-300'
                }`}
              >
                {statusHeadline}
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {selectedTemplate.name} · {lighting.rhythm}
              </span>
            </div>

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
              gradientStyle={lighting.gradientStyle ?? 'linear'}
              gradientDirection={lighting.gradientDirection ?? 'forward'}
              gradientBehavior={lighting.gradientBehavior ?? 'glide'}
              gradientColors={lighting.gradientColors}
              manualBeatTick={beatTick}
              tall
              allowFullscreen
              onLitChange={setLightLit}
              label={
                lighting.lightCategory === 'rgb'
                  ? `RGB · ${(lighting.rgbMode ?? 'flashy').toUpperCase()}`
                  : undefined
              }
            />
          </section>

          {/* Local Device Brightness Control */}
          <section className="rounded-2xl bg-[#0D0F19] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Sun className="w-5 h-5 text-cyan-300 shrink-0" />
                <span className="text-sm font-bold text-white">Brightness</span>
              </div>

              <div className="flex items-center gap-2">
                {localBrightness !== null && (
                  <button
                    type="button"
                    onClick={() => setLocalBrightness(null)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#16192A] hover:bg-[#1E2238] border border-white/15 text-[11px] font-mono text-cyan-300 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Host</span>
                  </button>
                )}
                <span className="font-mono tabular-nums text-base font-bold text-cyan-300">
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
          </section>
        </div>

        {/* Camera Flashlight (Real Hardware LED Torch Toggle) */}
        <button
          type="button"
          onClick={() => void handleToggleFlashlight()}
          disabled={torchStatus === 'requesting'}
          className={`w-full min-h-[68px] px-5 py-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
            torchArmed && hostTorchAllowed
              ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-400 text-slate-950 border-cyan-300 shadow-[0_0_26px_-8px_rgba(34,211,238,0.55)]'
              : torchArmed
              ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
              : 'bg-[#0D0F19] hover:bg-[#141727] text-slate-200 border-white/15'
          }`}
        >
          <div className="flex items-center gap-3.5 text-left min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                torchArmed && hostTorchAllowed
                  ? 'bg-slate-950/15 text-slate-950'
                  : 'bg-white/5 text-slate-400'
              }`}
            >
              {torchStatus === 'requesting' ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Flashlight className="w-6 h-6" />
              )}
            </div>
            <div className="min-w-0">
              <span className="font-display text-base font-extrabold block">
                Camera Flashlight
              </span>
              {(torchMessage || hostTorchAllowed) && (
                <span
                  className={`text-[11px] leading-snug block ${
                    torchArmed && hostTorchAllowed
                      ? 'text-slate-900/80 font-semibold'
                      : torchStatus === 'unsupported' ||
                        torchStatus === 'denied' ||
                        torchStatus === 'error'
                      ? 'text-rose-300'
                      : 'text-slate-400'
                  }`}
                >
                  {!hostTorchAllowed && torchArmed
                    ? 'LED OFF by Host'
                    : torchMessage ||
                      (hostTorchAllowed
                        ? 'Host LED ON · Tap to sync camera flash'
                        : '')}
                </span>
              )}
              {torchStatus === 'denied' && isInsideIframe() && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-block mt-1 text-[11px] font-semibold text-cyan-300 underline"
                >
                  Open direct tab for camera permission
                </a>
              )}
            </div>
          </div>

          <span
            className={`font-mono text-xs font-extrabold uppercase px-3 py-1.5 rounded-xl shrink-0 ${
              torchArmed && hostTorchAllowed
                ? 'bg-slate-950 text-cyan-300'
                : torchArmed
                ? 'bg-amber-500/20 text-amber-200'
                : 'bg-white/10 text-slate-400'
            }`}
          >
            {torchStatus === 'requesting'
              ? '...'
              : torchArmed
              ? hostTorchAllowed
                ? 'ON'
                : 'HOLD'
              : 'OFF'}
          </span>
        </button>
      </main>
    </div>
  );
}
