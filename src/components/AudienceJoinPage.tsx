import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Lock,
  Radio,
  Smartphone,
  Users,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { extractP2PSessionIdFromInput } from '../engine/p2pTransport';
import {
  AirGapPresetTokenPayload,
  decodeAirGapPresetToken,
  fetchSessionSummary,
} from '../services/sessionApi';
import { GroupId, LiveSessionSummary } from '../types/lumora';
import { LumoraLogo } from './LumoraLogo';

interface AudienceJoinPageProps {
  sessionId: string;
  p2pSessionInput?: string;
  airGapToken?: string;
  isConnecting: boolean;
  connectionError: string;
  isClosedLock?: boolean;
  onJoinShow: (params: { sessionId: string; deviceName: string }) => void;
  onJoinP2PSession?: (params: {
    sessionId: string;
    deviceName: string;
  }) => Promise<void>;
  onJoinAirGap?: (params: {
    preset: AirGapPresetTokenPayload;
    deviceName: string;
    zone: GroupId;
  }) => void;
}

export function AudienceJoinPage({
  sessionId,
  p2pSessionInput = '',
  airGapToken = '',
  isConnecting,
  connectionError,
  isClosedLock = false,
  onJoinShow,
  onJoinP2PSession,
  onJoinAirGap,
}: AudienceJoinPageProps) {
  const [guestName, setGuestName] = useState('');
  const [validating, setValidating] = useState(!isClosedLock);
  const [sessionSummary, setSessionSummary] =
    useState<LiveSessionSummary | null>(null);
  const [validationError, setValidationError] = useState('');

  // 1-Scan Hotspot P2P Guest Pass state
  const [p2pSessionId, setP2pSessionId] = useState('');
  const [p2pBusy, setP2pBusy] = useState(false);

  // Offline Air-Gap Guest Pass state
  const [airPreset, setAirPreset] = useState<AirGapPresetTokenPayload | null>(
    null
  );
  const [airZone, setAirZone] = useState<GroupId>('floor');

  useEffect(() => {
    let cancelled = false;

    if (isClosedLock) {
      setValidating(false);
      setSessionSummary(null);
      setP2pSessionId('');
      setAirPreset(null);
      setValidationError('This temporary room has closed.');
      return;
    }

    if (p2pSessionInput) {
      const cleanedP2P =
        extractP2PSessionIdFromInput(p2pSessionInput) ||
        p2pSessionInput.trim().toUpperCase();
      setValidating(false);
      setSessionSummary(null);
      setAirPreset(null);
      if (!cleanedP2P || cleanedP2P.length < 4) {
        setP2pSessionId('');
        setValidationError('This Hotspot P2P link is invalid or expired.');
      } else {
        setP2pSessionId(cleanedP2P);
        setValidationError('');
      }
      return;
    }

    if (airGapToken) {
      const decodedAir = decodeAirGapPresetToken(airGapToken);
      setValidating(false);
      setSessionSummary(null);
      setP2pSessionId('');
      if (!decodedAir) {
        setAirPreset(null);
        setValidationError('This Offline Air-Gap QR link is invalid.');
      } else {
        setAirPreset(decodedAir);
        setValidationError('');
      }
      return;
    }

    if (!sessionId) {
      setValidating(false);
      setSessionSummary(null);
      setValidationError('This temporary link is invalid or expired.');
      return;
    }

    setValidating(true);
    setValidationError('');
    setSessionSummary(null);
    setP2pSessionId('');
    setAirPreset(null);

    fetchSessionSummary(sessionId)
      .then((summary) => {
        if (!cancelled) {
          setSessionSummary(summary);
          setValidating(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSessionSummary(null);
          setValidationError(
            err instanceof Error
              ? err.message
              : 'This temporary room has closed.'
          );
          setValidating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, p2pSessionInput, airGapToken, isClosedLock]);

  const handleJoinClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionSummary || isConnecting || isClosedLock) return;
    onJoinShow({
      sessionId: sessionSummary.sessionId,
      deviceName: guestName.trim(),
    });
  };

  const handleJoinP2PClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p2pSessionId || !onJoinP2PSession || p2pBusy || isClosedLock) return;
    setP2pBusy(true);
    setValidationError('');
    try {
      await onJoinP2PSession({
        sessionId: p2pSessionId,
        deviceName: guestName.trim(),
      });
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Could not join Hotspot P2P room.'
      );
    } finally {
      setP2pBusy(false);
    }
  };

  const handleEnterAirGap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!airPreset || !onJoinAirGap || isClosedLock) return;
    onJoinAirGap({
      preset: airPreset,
      deviceName: guestName.trim(),
      zone: airZone,
    });
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pb-safe">
      <header className="sticky top-0 z-30 pt-safe border-b border-white/10 bg-[#06060B]/95 backdrop-blur-md">
        <div className="max-w-md mx-auto h-12 px-4 flex items-center justify-between gap-3">
          <LumoraLogo size="sm" />
          <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300 shrink-0">
            Guest Pass
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 flex flex-col justify-center">
        {validating ? (
          <div className="rounded-2xl bg-[#0D0F19] border border-cyan-500/25 p-8 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto" />
            <p className="font-display text-lg font-bold text-white">
              Verifying Temp Link...
            </p>
            {sessionId && (
              <p className="text-xs font-mono text-slate-400">{sessionId}</p>
            )}
          </div>
        ) : !isClosedLock && p2pSessionInput && p2pSessionId ? (
          <form
            onSubmit={handleJoinP2PClick}
            className="rounded-2xl bg-[#0D0F19] border border-amber-400/35 shadow-[0_0_40px_-14px_rgba(251,191,36,0.35)] p-5 space-y-5"
          >
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                <Wifi className="w-4 h-4" />
                <span>Hotspot P2P Room</span>
              </span>
              <h1 className="font-display text-2xl font-bold text-white">
                {p2pSessionId}
              </h1>
              <p className="text-xs text-slate-400">
                1-tap local Wi-Fi sync with the Host.
              </p>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Your Name (Optional)
              </span>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest 001"
                  maxLength={28}
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </label>

            {(validationError || connectionError) && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/50 p-3 flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{validationError || connectionError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={p2pBusy}
              className="w-full min-h-[56px] px-6 rounded-2xl bg-gradient-to-r from-amber-400 to-cyan-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 transition-all"
            >
              {p2pBusy ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Connecting to Host...</span>
                </>
              ) : (
                <>
                  <Zap className="w-5 h-5" />
                  <span>Join Room</span>
                </>
              )}
            </button>
          </form>
        ) : !isClosedLock && airGapToken && airPreset ? (
          <form
            onSubmit={handleEnterAirGap}
            className="rounded-2xl bg-[#0D0F19] border border-fuchsia-400/35 p-5 space-y-5"
          >
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-fuchsia-300 inline-flex items-center gap-1.5">
                <Volume2 className="w-4 h-4" />
                <span>Offline 3-2-1 Sync</span>
              </span>
              <h1 className="font-display text-2xl font-bold text-white truncate">
                {airPreset.showName || 'Air-Gap Party'}
              </h1>
              <p className="text-xs font-mono text-slate-400">
                {airPreset.bpm} BPM · Zero Data Mode
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'floor', label: 'Front' },
                  { id: 'balcony', label: 'Mid' },
                  { id: 'booth', label: 'Back' },
                ] as { id: GroupId; label: string }[]
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setAirZone(z.id)}
                  className={`min-h-[40px] rounded-xl border text-xs font-bold ${
                    airZone === z.id
                      ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-300'
                      : 'bg-[#07080F] text-slate-300 border-white/10'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="w-full min-h-[56px] px-6 rounded-2xl bg-gradient-to-r from-fuchsia-400 to-amber-300 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2"
            >
              <Volume2 className="w-5 h-5" />
              <span>Enter Light Node</span>
            </button>
          </form>
        ) : sessionSummary && !isClosedLock ? (
          <form
            onSubmit={handleJoinClick}
            className="rounded-2xl bg-[#0D0F19] border border-cyan-500/30 shadow-[0_0_40px_-14px_rgba(34,211,238,0.4)] p-5 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-400 inline-flex items-center gap-1.5">
                  <Radio className="w-4 h-4" />
                  <span>Live Room</span>
                </span>
                <h1 className="font-display text-2xl font-bold text-white truncate">
                  {sessionSummary.showName}
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <Users className="w-4 h-4 text-cyan-400" />
                    {sessionSummary.connectedDevices}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{sessionSummary.bpm} BPM</span>
                </div>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Your Name (Optional)
              </span>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest 001"
                  maxLength={28}
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </label>

            {connectionError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/50 p-3 flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{connectionError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isConnecting}
              className="w-full min-h-[56px] px-6 rounded-2xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 shadow-[0_0_28px_-6px_rgba(232,121,249,0.55)] transition-all"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Joining...</span>
                </>
              ) : (
                <>
                  <Zap className="w-5 h-5" />
                  <span>Join Room</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="rounded-2xl bg-[#0D0F19] border border-rose-500/35 p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-rose-300" />
            </div>
            <h1 className="font-display text-lg font-bold text-white">
              Room Closed
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {validationError || 'This temporary party link has expired.'}{' '}
              Ask the Host for a new link if another room starts.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
