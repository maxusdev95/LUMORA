import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  extractSessionIdFromInput,
  fetchLiveSessions,
  fetchSessionSummary,
} from '../services/sessionApi';
import { LiveSessionSummary } from '../types/lumora';
import { QrCameraScanner } from './QrCameraScanner';

interface JoinShowModalProps {
  isOpen: boolean;
  initialSessionId?: string;
  onClose: () => void;
  onJoinSession: (params: { sessionId: string; deviceName: string }) => void;
}

export function JoinShowModal({
  isOpen,
  initialSessionId = '',
  onClose,
  onJoinSession,
}: JoinShowModalProps) {
  const [roomInput, setRoomInput] = useState(initialSessionId);
  const [deviceName, setDeviceName] = useState('');
  const [liveSessions, setLiveSessions] = useState<LiveSessionSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [joining, setJoining] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (initialSessionId) {
      setRoomInput(initialSessionId);
    }
  }, [initialSessionId]);

  const loadSessions = async () => {
    setLoadingList(true);
    try {
      const sessions = await fetchLiveSessions();
      setLiveSessions(sessions);
    } catch {
      setLiveSessions([]);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setScannerOpen(false);
      return;
    }
    setErrorMessage('');
    void loadSessions();
  }, [isOpen]);

  if (!isOpen) return null;

  const validateAndJoin = async (rawSession: string) => {
    const sessionId = extractSessionIdFromInput(rawSession);
    if (sessionId.length < 4) {
      setErrorMessage('Enter a valid room code or scan a host QR.');
      return;
    }

    setJoining(true);
    setErrorMessage('');
    try {
      await fetchSessionSummary(sessionId);
      onJoinSession({
        sessionId,
        deviceName: deviceName.trim(),
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Party not found.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void validateAndJoin(roomInput);
  };

  const handleQrDetected = (rawPayload: string) => {
    setScannerOpen(false);
    const extracted = extractSessionIdFromInput(rawPayload);
    setRoomInput(extracted || rawPayload);
    setErrorMessage('');
    void validateAndJoin(rawPayload);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-show-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#0D0F19] border border-cyan-500/25 px-4 pt-2.5 pb-5 sm:p-5 space-y-3.5 max-h-[90dvh] overflow-y-auto pb-safe">
        <div className="w-9 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <h2
            id="join-show-title"
            className="font-display text-lg font-bold text-white"
          >
            Join Party
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setScannerOpen((prev) => !prev);
              }}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                scannerOpen
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-[#151828] hover:bg-[#1D2238] border-cyan-400/35 text-cyan-300'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{scannerOpen ? 'Hide Camera' : 'Scan QR'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Join Party"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#151828] hover:bg-[#1D2238] text-slate-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {scannerOpen && (
          <QrCameraScanner
            onScan={handleQrDetected}
            onClose={() => setScannerOpen(false)}
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-slate-300">
              Your Name (Optional)
            </span>
            <div className="relative">
              <Smartphone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Guest 001"
                maxLength={28}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </label>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-300">
              Room Code
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => {
                  setRoomInput(e.target.value);
                  setErrorMessage('');
                }}
                placeholder="LMR-XXXXXXXX"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#07080F] border border-white/15 font-mono text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => {
                  setErrorMessage('');
                  setScannerOpen((prev) => !prev);
                }}
                aria-label="Scan QR code with camera"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#151828] hover:bg-[#1D2238] border border-white/15 text-cyan-300 flex items-center justify-center shrink-0"
              >
                <QrCode className="w-5 h-5" />
              </button>
            </div>
          </div>

          {errorMessage && (
            <p className="text-xs text-rose-400">{errorMessage}</p>
          )}

          <button
            type="submit"
            disabled={joining}
            className="w-full min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-105 disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-all"
          >
            {joining ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Zap className="w-4 h-4" />
                <span>Join Party</span>
              </>
            )}
          </button>
        </form>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Live Parties
            </p>
            <button
              type="button"
              onClick={() => void loadSessions()}
              disabled={loadingList}
              className="min-h-[30px] px-2 text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
            >
              <RefreshCw
                className={`w-3 h-3 ${loadingList ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          {loadingList ? (
            <div className="rounded-xl border border-white/10 bg-[#080910] p-3 text-center text-xs text-slate-400">
              Loading...
            </div>
          ) : liveSessions.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#080910] p-3 text-center text-xs text-slate-500">
              No active parties right now.
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#080910] max-h-40 overflow-y-auto">
              {liveSessions.map((show) => (
                <button
                  key={show.sessionId}
                  type="button"
                  disabled={joining}
                  onClick={() => void validateAndJoin(show.sessionId)}
                  className="w-full min-h-[50px] px-3.5 py-2 text-left hover:bg-[#131726] flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white truncate">
                        {show.showName}
                      </span>
                      <span className="font-mono text-[11px] text-cyan-400 shrink-0">
                        {show.sessionId}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-cyan-400" />
                        {show.connectedDevices}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{show.bpm} BPM</span>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-fuchsia-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
