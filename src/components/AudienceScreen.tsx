import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Mic,
  Radio,
  RefreshCw,
  RotateCcw,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import flashlightIcon from '../assets/flashlight-icon.webp';
import { COLOR_PRESETS, LIGHTING_TEMPLATES } from '../data/presets';
import { isInsideIframe, torchController, TorchStatus } from '../hardware/torchController';
import {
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
  hostBrightnessOverride?: number | null;
  lighting: LightingSyncState;
  connectionState: SocketConnectionState;
  statusMessage: string;
  beatTick: number;
  onReconnect: () => void;
  onLeaveShow: () => void;
}

const GROUP_LABELS: Record<GroupId, string> = {
  floor: 'Floor',
  balcony: 'Balcony',
  booth: 'DJ Booth',
};

export function AudienceScreen({
  sessionId,
  deviceName,
  participantId,
  assignedGroup,
  hostBrightnessOverride = null,
  lighting,
  connectionState,
  statusMessage,
  beatTick,
  onReconnect,
  onLeaveShow,
}: AudienceScreenProps) {
  const [localBrightness, setLocalBrightness] = useState<number | null>(null);
  const [torchArmed, setTorchArmed] = useState(false);
  const [torchStatus, setTorchStatus] = useState<TorchStatus>('idle');
  const [torchMessage, setTorchMessage] = useState('');
  const [lightLit, setLightLit] = useState(false);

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
  const effectiveBlackout = lighting.status === 'blackout' || isGroupMuted;
  const effectiveActive = lighting.status === 'playing' && !effectiveBlackout;
  const isConnected = connectionState === 'connected';
  const isConnecting =
    connectionState === 'connecting' || connectionState === 'reconnecting';
  const groupLabel = GROUP_LABELS[assignedGroup] ?? 'Floor';

  const hostTargetBrightness =
    hostBrightnessOverride !== null ? hostBrightnessOverride : lighting.intensity;
  const effectiveBrightness =
    localBrightness !== null ? localBrightness : hostTargetBrightness;

  useEffect(() => {
    if (hostBrightnessOverride !== null) {
      setLocalBrightness(null);
    }
  }, [hostBrightnessOverride]);

  // Keep mobile screen awake while Guest view is open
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
      } catch {
        // Ignore wake lock errors when battery saver or frame policy restricts it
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
    setTorchArmed(res.status === 'ready');
  };

  return (
    <div
      className="min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pt-safe pb-safe transition-[filter] duration-150"
      style={{
        filter: `brightness(${(0.2 + 0.8 * (effectiveBrightness / 100)).toFixed(2)})`,
      }}
    >
      <header className="sticky top-0 z-40 h-12 border-b border-white/10 bg-[#06060B]/95 backdrop-blur-md">
        <div className="max-w-xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onLeaveShow}
            className="min-h-[40px] px-2 -ml-2 rounded-lg text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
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

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-3 flex flex-col justify-between gap-3">
        {/* Compact Unboxed Status Metadata */}
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <div
            className={`flex items-center gap-1.5 font-semibold truncate ${
              isConnected
                ? 'text-emerald-400'
                : isConnecting
                ? 'text-amber-300'
                : 'text-rose-400'
            }`}
          >
            {isConnecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : isConnected ? (
              <Wifi className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{deviceName}</span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400 shrink-0">
            <span>{groupLabel}</span>
            <span aria-hidden="true">·</span>
            {lighting.micSyncActive ? (
              <span className="inline-flex items-center gap-1 text-fuchsia-300">
                <Mic className="w-3 h-3" />
                <span>Mic</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <Radio className="w-3 h-3" />
                <span>{lighting.bpm}</span>
              </span>
            )}
          </div>
        </div>

        {(connectionState === 'disconnected' ||
          connectionState === 'error') && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-950/45 px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rose-200 truncate">
                {statusMessage || 'Disconnected'}
              </p>
              {participantId && (
                <p className="text-[10px] font-mono text-rose-300/75 truncate">
                  {participantId}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onReconnect}
              className="min-h-[36px] px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Primary Light Output Canvas (clean, text-free, with fullscreen toggle) */}
        <div className="flex-1 flex flex-col justify-center">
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
          />
        </div>

        {/* Thumb-Zone Controls: Brightness + Camera Flashlight */}
        <div className="space-y-2.5">
          <section className="rounded-2xl bg-[#0D0F18] border border-white/10 px-3.5 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="text-xs font-bold text-white">Brightness</span>
              </div>

              <div className="flex items-center gap-2">
                {localBrightness !== null && (
                  <button
                    type="button"
                    onClick={() => setLocalBrightness(null)}
                    className="min-h-[28px] px-2 rounded-lg bg-[#16192A] hover:bg-[#1E2238] border border-white/15 text-[10px] font-mono text-cyan-300 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Host</span>
                  </button>
                )}
                <span className="font-mono tabular-nums text-sm font-bold text-cyan-300">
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

          <button
            type="button"
            onClick={() => void handleToggleFlashlight()}
            disabled={torchStatus === 'requesting'}
            className={`w-full min-h-[56px] px-4 py-2.5 rounded-2xl border flex items-center justify-between gap-3 transition-transform active:scale-[0.99] ${
              torchArmed && hostTorchAllowed
                ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-400 text-slate-950 border-cyan-300'
                : torchArmed
                ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
                : 'bg-[#0D0F18] hover:bg-[#141727] text-slate-200 border-white/12'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0 text-left">
              <div className="w-9 h-9 rounded-xl bg-black/30 border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                {torchStatus === 'requesting' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                ) : (
                  <img
                    src={flashlightIcon}
                    alt="Camera Flashlight"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold leading-tight">
                  Camera Flashlight
                </p>
                <p
                  className={`text-[11px] truncate ${
                    torchArmed && hostTorchAllowed
                      ? 'text-slate-950/80 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {torchStatus === 'ready'
                    ? hostTorchAllowed
                      ? 'Rear LED active with show'
                      : 'LED armed · Host LED OFF'
                    : torchStatus === 'requesting'
                    ? 'Requesting camera...'
                    : torchMessage || 'Tap to sync rear LED'}
                </p>
              </div>
            </div>

            <span
              className={`font-mono text-xs font-extrabold shrink-0 ${
                torchArmed && hostTorchAllowed
                  ? 'text-slate-950'
                  : torchArmed
                  ? 'text-amber-300'
                  : 'text-cyan-300'
              }`}
            >
              {torchArmed ? 'ON' : 'OFF'}
            </span>
          </button>

          {torchStatus === 'denied' && isInsideIframe() && (
            <div className="text-[11px] text-amber-300 flex items-center justify-between gap-2 px-1">
              <span>Blocked inside preview frame.</span>
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-cyan-300 underline shrink-0"
              >
                Open Standalone
              </a>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
