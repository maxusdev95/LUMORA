import { useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Radio,
  Settings,
  Smartphone,
  Volume2,
  Wifi,
} from 'lucide-react';
import { ConnectionTier, OperatingMode } from '../types/lumora';

interface ShowSetupScreenProps {
  initialShowName: string;
  initialVenue: string;
  initialMode: OperatingMode;
  initialTier?: ConnectionTier;
  isCreating?: boolean;
  errorMessage?: string;
  onBack: () => void;
  onOpenSettings: () => void;
  onLaunchShow: (config: {
    showName: string;
    venue: string;
    mode: OperatingMode;
    connectionTier: ConnectionTier;
  }) => void;
}

const CONNECTION_TIERS: {
  id: ConnectionTier;
  title: string;
  subtitle: string;
  latencyTag: string;
  icon: typeof Wifi;
}[] = [
  {
    id: 'online_relay',
    title: 'Online Relay',
    subtitle: 'Internet / Wi-Fi / Server',
    latencyTag: 'NTP ±15ms',
    icon: Wifi,
  },
  {
    id: 'local_p2p',
    title: 'Local Hotspot P2P',
    subtitle: 'Wi-Fi Hotspot QR (0 Data)',
    latencyTag: 'LAN <15ms',
    icon: Smartphone,
  },
  {
    id: 'offline_airgap',
    title: 'Offline Air-Gap',
    subtitle: 'Zero Wi-Fi · 3-2-1 Chirp',
    latencyTag: '0 Data',
    icon: Volume2,
  },
];

export function ShowSetupScreen({
  initialShowName,
  initialVenue,
  initialTier = 'online_relay',
  isCreating = false,
  errorMessage = '',
  onBack,
  onOpenSettings,
  onLaunchShow,
}: ShowSetupScreenProps) {
  const [showName, setShowName] = useState(initialShowName);
  const [venue, setVenue] = useState(initialVenue);
  const [connectionTier, setConnectionTier] =
    useState<ConnectionTier>(initialTier);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    onLaunchShow({
      showName: showName.trim() || 'Party Sync',
      venue: venue.trim() || 'Main Room',
      mode: 'master',
      connectionTier,
    });
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pb-safe">
      <header className="sticky top-0 z-30 pt-safe border-b border-white/10 bg-[#06060B]/95 backdrop-blur-md">
        <div className="max-w-lg mx-auto h-12 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-2 -ml-2 rounded-lg text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-sm font-medium shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <h1 className="font-display text-sm font-bold text-white truncate">
            Host a Show
          </h1>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-white/12 bg-[#10121C] hover:bg-[#171A29] text-slate-300 inline-flex items-center justify-center shrink-0"
          >
            <Settings className="w-4 h-4 text-cyan-400" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-4 flex flex-col justify-center">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#0D0F18] border border-white/12 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4 text-cyan-300" />
              </div>
              <h2 className="font-display text-base font-bold text-white">
                Host Cockpit Setup
              </h2>
            </div>
            <span className="text-[11px] font-mono text-cyan-300">
              NTP Sync
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-300">
                Show Name
              </span>
              <input
                type="text"
                value={showName}
                onChange={(e) => setShowName(e.target.value)}
                placeholder="Party Sync"
                maxLength={40}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-300">
                Room / Zone
              </span>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Main Room"
                maxLength={32}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07080F] border border-white/15 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-slate-300">
              Connectivity Mode
            </span>
            <div className="space-y-1.5">
              {CONNECTION_TIERS.map((tier) => {
                const Icon = tier.icon;
                const active = connectionTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setConnectionTier(tier.id)}
                    className={`w-full min-h-[52px] px-3 py-2 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-400 text-white'
                        : 'bg-[#080A12] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-cyan-300' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight">
                          {tier.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {tier.subtitle}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                        active
                          ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/10 bg-white/5 text-slate-400'
                      }`}
                    >
                      {tier.latencyTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <p className="text-xs text-rose-400">{errorMessage}</p>
          )}

          <button
            type="submit"
            disabled={isCreating}
            className="w-full min-h-[52px] px-6 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)] transition-all"
          >
            {isCreating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Starting...</span>
              </>
            ) : (
              <>
                <Radio className="w-5 h-5" />
                <span>Start Show</span>
              </>
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
