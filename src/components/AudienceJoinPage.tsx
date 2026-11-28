import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Radio,
  Smartphone,
  Users,
  Zap,
} from 'lucide-react';
import {
  extractSessionIdFromInput,
  fetchSessionSummary,
} from '../services/sessionApi';
import { LiveSessionSummary } from '../types/lumora';
import { LumoraLogo } from './LumoraLogo';

interface AudienceJoinPageProps {
  sessionId: string;
  isConnecting: boolean;
  connectionError: string;
  onJoinShow: (params: { sessionId: string; deviceName: string }) => void;
  onChangeSessionId: (nextSessionId: string) => void;
  onBackHome: () => void;
}

export function AudienceJoinPage({
  sessionId,
  isConnecting,
  connectionError,
  onJoinShow,
  onChangeSessionId,
  onBackHome,
}: AudienceJoinPageProps) {
  const [guestName, setGuestName] = useState('');
  const [validating, setValidating] = useState(true);
  const [sessionSummary, setSessionSummary] =
    useState<LiveSessionSummary | null>(null);
  const [validationError, setValidationError] = useState('');
  const [fallbackCode, setFallbackCode] = useState(sessionId);

  useEffect(() => {
    let cancelled = false;
    setFallbackCode(sessionId);

    if (!sessionId) {
      setValidating(false);
      setSessionSummary(null);
      setValidationError('No code.');
      return;
    }

    setValidating(true);
    setValidationError('');
    setSessionSummary(null);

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
            err instanceof Error ? err.message : 'Session closed.'
          );
          setValidating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const handleJoinClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionSummary || isConnecting) return;
    onJoinShow({
      sessionId: sessionSummary.sessionId,
      deviceName: guestName.trim(),
    });
  };

  const handleTryOtherCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractSessionIdFromInput(fallbackCode);
    if (cleaned.length >= 4) {
      onChangeSessionId(cleaned);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pt-safe pb-safe">
      <header className="sticky top-0 z-30 h-12 border-b border-white/10 bg-[#06060B]/95 backdrop-blur-md">
        <div className="max-w-md mx-auto h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[40px] px-2 -ml-2 rounded-lg text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-sm font-medium shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Home</span>
          </button>
          <LumoraLogo size="sm" />
          <span className="text-xs font-mono text-fuchsia-400 shrink-0">
            Guest
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 flex flex-col justify-center">
        {validating ? (
          <div className="rounded-3xl bg-[#0D0F19] border border-cyan-500/25 p-8 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto" />
            <p className="font-display text-lg font-bold text-white">
              Connecting...
            </p>
            <p className="text-xs font-mono text-slate-400">{sessionId}</p>
          </div>
        ) : sessionSummary ? (
          <form
            onSubmit={handleJoinClick}
            className="rounded-3xl bg-[#0D0F19] border border-cyan-500/30 shadow-[0_0_40px_-14px_rgba(34,211,238,0.4)] p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-400 inline-flex items-center gap-1.5">
                  <Radio className="w-4 h-4" />
                  <span>Live</span>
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

              <svg
                viewBox="0 0 48 48"
                fill="none"
                className="w-12 h-12 shrink-0"
                aria-hidden="true"
              >
                <circle cx="24" cy="24" r="20" stroke="#22D3EE" strokeOpacity="0.25" strokeWidth="2" />
                <circle cx="24" cy="24" r="13" stroke="#E879F9" strokeOpacity="0.45" strokeWidth="2" />
                <circle cx="24" cy="24" r="5" fill="#22D3EE" />
              </svg>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Name (Optional)
              </span>
              <div className="relative">
                <Smartphone className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest 001"
                  maxLength={28}
                  className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-[#07080F] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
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
              className="w-full min-h-[60px] px-6 rounded-2xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2.5 shadow-[0_0_28px_-6px_rgba(232,121,249,0.55)] transition-all"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span>Joining...</span>
                </>
              ) : (
                <>
                  <Zap className="w-6 h-6" />
                  <span>Join Party</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="rounded-3xl bg-[#0D0F19] border border-rose-500/35 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-rose-400 shrink-0" />
              <div>
                <h1 className="font-display text-base font-bold text-white">
                  Party Ended
                </h1>
                <p className="text-xs text-rose-200/90 mt-1">
                  {validationError || 'Session unavailable.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleTryOtherCode} className="flex gap-2 pt-2 border-t border-white/10">
              <input
                type="text"
                value={fallbackCode}
                onChange={(e) => setFallbackCode(e.target.value)}
                placeholder="LMR-XXXXXXXX"
                className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#07080F] border border-white/15 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="min-h-[46px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold whitespace-nowrap"
              >
                Check
              </button>
            </form>

            <button
              type="button"
              onClick={onBackHome}
              className="w-full min-h-[46px] rounded-xl bg-[#141726] hover:bg-[#1B1F33] border border-white/10 text-xs font-semibold text-slate-200"
            >
              Home
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
