import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Users,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { COLOR_PRESETS, LIGHTING_TEMPLATES } from '../data/presets';
import { isP2PSignalToken } from '../engine/p2pTransport';
import {
  AirGapPresetTokenPayload,
  decodeAirGapPresetToken,
  extractSessionIdFromInput,
  fetchLiveSessions,
  fetchSessionSummary,
} from '../services/sessionApi';
import { GroupId, LiveSessionSummary } from '../types/lumora';
import { QrCameraScanner } from './QrCameraScanner';
import { QrCodeMatrix } from './QrCodeMatrix';

type JoinTab = 'online' | 'p2p' | 'airgap';

interface JoinShowModalProps {
  isOpen: boolean;
  initialSessionId?: string;
  onClose: () => void;
  onJoinSession: (params: { sessionId: string; deviceName: string }) => void;
  onJoinP2POffer: (params: {
    offerToken: string;
    deviceName: string;
  }) => Promise<{ sessionId: string; answerToken: string }>;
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
  onJoinP2POffer,
  onJoinAirGap,
}: JoinShowModalProps) {
  const [activeTab, setActiveTab] = useState<JoinTab>('online');
  const [roomInput, setRoomInput] = useState(initialSessionId);
  const [deviceName, setDeviceName] = useState('');
  const [liveSessions, setLiveSessions] = useState<LiveSessionSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [joining, setJoining] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Hotspot P2P SDP Offer -> Answer state
  const [p2pOfferInput, setP2pOfferInput] = useState('');
  const [p2pAnswerToken, setP2pAnswerToken] = useState('');

  // Offline Air-Gap state
  const [airBpm, setAirBpm] = useState(128);
  const [airColorId, setAirColorId] = useState(COLOR_PRESETS[0].id);
  const [airTemplateId, setAirTemplateId] = useState(LIGHTING_TEMPLATES[0].id);
  const [airZone, setAirZone] = useState<GroupId>('floor');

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
    setP2pAnswerToken('');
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

  const handleSubmitOnline = (e: React.FormEvent) => {
    e.preventDefault();
    void validateAndJoin(roomInput);
  };

  const handleProcessP2POffer = async (rawOffer: string) => {
    const trimmed = rawOffer.trim();
    if (!isP2PSignalToken(trimmed)) {
      setErrorMessage('Scan or paste a valid Host P2P Offer code.');
      return;
    }
    setJoining(true);
    setErrorMessage('');
    try {
      const res = await onJoinP2POffer({
        offerToken: trimmed,
        deviceName: deviceName.trim(),
      });
      setP2pAnswerToken(res.answerToken);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not build P2P Answer.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleQrDetected = (rawPayload: string) => {
    setScannerOpen(false);
    setErrorMessage('');

    if (isP2PSignalToken(rawPayload)) {
      setActiveTab('p2p');
      setP2pOfferInput(rawPayload);
      void handleProcessP2POffer(rawPayload);
      return;
    }

    const airGapPreset = decodeAirGapPresetToken(rawPayload);
    if (airGapPreset) {
      setActiveTab('airgap');
      onJoinAirGap({
        preset: airGapPreset,
        deviceName: deviceName.trim(),
        zone: airZone,
      });
      return;
    }

    setActiveTab('online');
    const extracted = extractSessionIdFromInput(rawPayload);
    setRoomInput(extracted || rawPayload);
    void validateAndJoin(rawPayload);
  };

  const handleJoinOfflineAirGap = () => {
    const color =
      COLOR_PRESETS.find((c) => c.id === airColorId) ?? COLOR_PRESETS[0];
    onJoinAirGap({
      preset: {
        v: 1,
        showName: 'Offline Air-Gap Show',
        templateId: airTemplateId,
        colorId: color.id,
        customHex: color.hex,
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
      <div className="w-full sm:max-w-md rounded-2xl bg-[#0D0F19] border border-cyan-500/25 p-4 sm:p-5 space-y-3 max-h-full overflow-y-auto shadow-2xl shadow-black/70">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="join-show-title"
            className="font-display text-lg font-bold text-white"
          >
            Join as Guest
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setScannerOpen((prev) => !prev);
              }}
              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                scannerOpen
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-[#151828] hover:bg-[#1D2238] border-cyan-400/35 text-cyan-300'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{scannerOpen ? 'Hide Cam' : 'Scan QR'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Join Party"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-[#151828] hover:bg-[#1D2238] text-slate-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tier Selector Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#07080F] border border-white/10">
          <button
            type="button"
            onClick={() => {
              setActiveTab('online');
              setErrorMessage('');
            }}
            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
              activeTab === 'online'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>Online</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('p2p');
              setErrorMessage('');
            }}
            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
              activeTab === 'p2p'
                ? 'bg-violet-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Hotspot P2P</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('airgap');
              setErrorMessage('');
            }}
            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
              activeTab === 'airgap'
                ? 'bg-fuchsia-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Air-Gap</span>
          </button>
        </div>

        {scannerOpen && (
          <QrCameraScanner
            onScan={handleQrDetected}
            onClose={() => setScannerOpen(false)}
          />
        )}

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

        {activeTab === 'online' && (
          <>
            <form onSubmit={handleSubmitOnline} className="space-y-2.5">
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
                    <span>Join Show</span>
                  </>
                )}
              </button>
            </form>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Live Rooms
                </p>
                <button
                  type="button"
                  onClick={() => void loadSessions()}
                  disabled={loadingList}
                  className="min-h-[28px] px-2 text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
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
                  Scan Host QR or enter a room code above.
                </div>
              ) : (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#080910] max-h-36 overflow-y-auto">
                  {liveSessions.map((show) => (
                    <button
                      key={show.sessionId}
                      type="button"
                      disabled={joining}
                      onClick={() => void validateAndJoin(show.sessionId)}
                      className="w-full min-h-[48px] px-3.5 py-2 text-left hover:bg-[#131726] flex items-center justify-between gap-3 transition-colors"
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
          </>
        )}

        {activeTab === 'p2p' && (
          <div className="space-y-2.5">
            {!p2pAnswerToken ? (
              <>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Connect phones on the same Wi-Fi Hotspot with zero internet data.
                  Scan the Host&apos;s Offer QR, then show your Answer QR to the Host.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={p2pOfferInput}
                    onChange={(e) => {
                      setP2pOfferInput(e.target.value);
                      setErrorMessage('');
                    }}
                    placeholder="Paste LMRP2P Offer code..."
                    className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-[#07080F] border border-white/15 font-mono text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="min-h-[42px] px-3 rounded-xl bg-violet-500/20 border border-violet-400/40 text-violet-200 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Scan</span>
                  </button>
                </div>
                {errorMessage && (
                  <p className="text-xs text-rose-400">{errorMessage}</p>
                )}
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => void handleProcessP2POffer(p2pOfferInput)}
                  className="w-full min-h-[44px] rounded-xl bg-violet-400 hover:bg-violet-300 disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2"
                >
                  {joining ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>Create P2P Answer QR</span>
                  )}
                </button>
              </>
            ) : (
              <div className="rounded-xl border border-violet-400/35 bg-[#080912] p-3 text-center space-y-2.5">
                <p className="text-xs font-bold text-violet-200">
                  Have Host scan this Answer QR
                </p>
                <div className="flex justify-center">
                  <QrCodeMatrix
                    value={p2pAnswerToken}
                    size={190}
                    label="Guest P2P Answer QR"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Waiting for Host scan — Guest light screen opens automatically once linked.
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'airgap' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-400 leading-snug">
              Works in Airplane Mode with zero Wi-Fi or cellular data. Scan the Host&apos;s
              Air-Gap QR or match their BPM &amp; color, then sync on the 3-2-1 chirp.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  BPM
                </span>
                <input
                  type="number"
                  min={60}
                  max={180}
                  value={airBpm}
                  onChange={(e) =>
                    setAirBpm(Math.max(60, Math.min(180, Number(e.target.value) || 128)))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#07080F] border border-white/15 font-mono text-base text-white focus:outline-none focus:border-fuchsia-400"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Pattern
                </span>
                <select
                  value={airTemplateId}
                  onChange={(e) => setAirTemplateId(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080F] border border-white/15 text-base text-white focus:outline-none focus:border-fuchsia-400"
                >
                  {LIGHTING_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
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
                  className={`min-h-[36px] rounded-lg border text-xs font-bold ${
                    airZone === z.id
                      ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-300'
                      : 'bg-[#080912] text-slate-300 border-white/10'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {COLOR_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setAirColorId(c.id)}
                  aria-label={c.name}
                  className={`w-8 h-8 rounded-lg shrink-0 border-2 ${
                    airColorId === c.id ? 'border-white scale-105' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={handleJoinOfflineAirGap}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-fuchsia-400 to-cyan-400 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2"
            >
              <Volume2 className="w-4 h-4" />
              <span>Enter Air-Gap Node</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
