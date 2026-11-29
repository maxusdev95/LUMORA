import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  QrCode,
  Smartphone,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { COLOR_PRESETS, LIGHTING_TEMPLATES } from '../data/presets';
import {
  extractP2PSessionIdFromInput,
  isP2PSessionInput,
} from '../engine/p2pTransport';
import {
  AirGapPresetTokenPayload,
  decodeAirGapPresetToken,
  extractSessionIdFromInput,
  fetchSessionSummary,
} from '../services/sessionApi';
import { GroupId } from '../types/lumora';
import { QrCameraScanner } from './QrCameraScanner';

interface JoinShowModalProps {
  isOpen: boolean;
  initialSessionId?: string;
  onClose: () => void;
  onJoinSession: (params: { sessionId: string; deviceName: string }) => void;
  onJoinP2PSession: (params: {
    sessionId: string;
    deviceName: string;
  }) => Promise<void>;
  onJoinAirGap: (params: {
    preset: AirGapPresetTokenPayload;
    deviceName: string;
    zone: GroupId;
  }) => void;
}

export function JoinShowModal({
  isOpen,
  initialSessionId = '',
  onClose,
  onJoinSession,
  onJoinP2PSession,
  onJoinAirGap,
}: JoinShowModalProps) {
  const [roomInput, setRoomInput] = useState(initialSessionId);
  const [deviceName, setDeviceName] = useState('');
  const [joining, setJoining] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Optional collapsed Offline Air-Gap fallback
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [airBpm, setAirBpm] = useState(128);
  const [airZone, setAirZone] = useState<GroupId>('floor');

  useEffect(() => {
    if (initialSessionId) {
      setRoomInput(initialSessionId);
    }
  }, [initialSessionId]);

  useEffect(() => {
    if (!isOpen) {
      setScannerOpen(false);
      return;
    }
    setErrorMessage('');
    setOfflineOpen(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleJoinPayload = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setErrorMessage('Scan Host QR or paste a room code / temp link.');
      return;
    }

    if (isP2PSessionInput(trimmed)) {
      const p2pId = extractP2PSessionIdFromInput(trimmed);
      if (!p2pId) {
        setErrorMessage('Invalid Hotspot P2P room link.');
        return;
      }
      setJoining(true);
      setErrorMessage('');
      try {
        await onJoinP2PSession({
          sessionId: p2pId,
          deviceName: deviceName.trim(),
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Could not join Hotspot P2P room.'
        );
      } finally {
        setJoining(false);
      }
      return;
    }

    const airGapPreset = decodeAirGapPresetToken(trimmed);
    if (airGapPreset) {
      onJoinAirGap({
        preset: airGapPreset,
        deviceName: deviceName.trim(),
        zone: airZone,
      });
      return;
    }

    const sessionId = extractSessionIdFromInput(trimmed);
    if (sessionId.length < 4) {
      setErrorMessage('Enter a valid room code or scan a Host QR.');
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
        err instanceof Error ? err.message : 'Room not found or closed.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleJoinPayload(roomInput);
  };

  const handleQrDetected = (rawPayload: string) => {
    setScannerOpen(false);
    setErrorMessage('');
    setRoomInput(rawPayload);
    void handleJoinPayload(rawPayload);
  };

  const handleStartOffline = () => {
    onJoinAirGap({
      preset: {
        v: 1,
        showName: 'Offline Air-Gap',
        templateId: LIGHTING_TEMPLATES[0].id,
        colorId: COLOR_PRESETS[0].id,
        customHex: COLOR_PRESETS[0].hex,
        bpm: airBpm,
        rhythm: '1',
        intensity: 100,
      },
      deviceName: deviceName.trim(),
      zone: airZone,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-show-title"
    >
      <div className="w-full sm:max-w-md rounded-2xl bg-[#0D0F19] border border-cyan-500/25 p-4 sm:p-5 space-y-3.5 max-h-full overflow-y-auto shadow-2xl shadow-black/70">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="join-show-title"
            className="font-display text-lg font-bold text-white"
          >
            Join Room
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Join Room"
            className="min-h-[36px] min-w-[36px] rounded-xl bg-[#151828] hover:bg-[#1D2238] text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

            {/* 1-Tap Universal QR Scanner (Online / Hotspot P2P / Offline QR) */}
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setScannerOpen((prev) => !prev);
              }}
              className={`w-full min-h-[48px] px-4 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                scannerOpen
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-[#151828] hover:bg-[#1D2238] border-cyan-400/40 text-cyan-200'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{scannerOpen ? 'Hide Camera' : 'Scan Host QR'}</span>
            </button>

            {scannerOpen && (
              <QrCameraScanner
                onScan={handleQrDetected}
                onClose={() => setScannerOpen(false)}
              />
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Temp Code or Link
                </span>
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07080F] border border-white/15 font-mono text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </label>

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
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </label>

              {errorMessage && (
                <p className="text-xs text-rose-400">{errorMessage}</p>
              )}

              <button
                type="submit"
                disabled={joining}
                className="w-full min-h-[48px] px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-105 disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-all"
              >
                {joining ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    <span>Join Room</span>
                  </>
                )}
              </button>
            </form>

            {/* Collapsible No-Wi-Fi Offline Sync Option */}
            <div className="pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={() => setOfflineOpen((v) => !v)}
                className="w-full min-h-[36px] px-2 flex items-center justify-between text-xs font-semibold text-slate-400 hover:text-slate-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-fuchsia-400" />
                  <span>No Wi-Fi? Offline 3-2-1 Sync</span>
                </span>
                {offlineOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {offlineOpen && (
                <div className="mt-2.5 space-y-2.5 rounded-xl bg-[#080912] border border-white/10 p-3">
                  <div className="grid grid-cols-2 gap-2 items-end">
                    <label className="block space-y-1">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase">
                        BPM
                      </span>
                      <input
                        type="number"
                        min={60}
                        max={180}
                        value={airBpm}
                        onChange={(e) =>
                          setAirBpm(
                            Math.max(60, Math.min(180, Number(e.target.value) || 128))
                          )
                        }
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#07080F] border border-white/15 font-mono text-base text-white focus:outline-none focus:border-fuchsia-400"
                      />
                    </label>

                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'floor', label: 'F' },
                          { id: 'balcony', label: 'M' },
                          { id: 'booth', label: 'B' },
                        ] as { id: GroupId; label: string }[]
                      ).map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => setAirZone(z.id)}
                          className={`min-h-[38px] rounded-lg border text-xs font-bold ${
                            airZone === z.id
                              ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-300'
                              : 'bg-[#07080F] text-slate-300 border-white/10'
                          }`}
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartOffline}
                    className="w-full min-h-[42px] rounded-xl bg-fuchsia-400 hover:bg-fuchsia-300 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Enter Offline Light Node</span>
                  </button>
                </div>
              )}
            </div>
      </div>
    </div>
  );
}
