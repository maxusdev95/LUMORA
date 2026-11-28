import { Settings, Sparkles } from 'lucide-react';
import hostConsoleIcon from '../assets/host-console-icon.webp';
import joinPartyIcon from '../assets/join-party-icon.webp';
import { OperatingMode } from '../types/lumora';
import { LumoraLogo } from './LumoraLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeScreenProps {
  onCreateShow: (preselectedMode?: OperatingMode) => void;
  onOpenJoinShow: () => void;
  onOpenSettings: () => void;
}

export function HomeScreen({
  onCreateShow,
  onOpenJoinShow,
  onOpenSettings,
}: HomeScreenProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#06060B] text-slate-100">
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#06060B]/90 backdrop-blur-md">
        <div className="max-w-2xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <LumoraLogo size="sm" />
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="min-h-[42px] min-w-[42px] px-3 rounded-xl border border-white/15 bg-[#10121C] hover:bg-[#171A29] text-slate-200 inline-flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
            >
              <Settings className="w-5 h-5 text-cyan-400" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 flex flex-col justify-center">
        <section className="relative overflow-hidden rounded-3xl bg-[#0D0F19] border border-cyan-500/25 shadow-[0_0_50px_-18px_rgba(34,211,238,0.35)] p-5 sm:p-8 space-y-6">
          {/* Neon Party Equalizer & Light-Beam SVG */}
          <div className="rounded-2xl bg-[#07080F] border border-white/10 p-4 flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-widest text-fuchsia-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Neon Sync</span>
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                Party Light Sync
              </h1>
            </div>

            <svg
              viewBox="0 0 120 56"
              fill="none"
              className="w-28 h-14 shrink-0"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="neon-eq" x1="0" y1="56" x2="120" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#22D3EE" />
                  <stop offset="55%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#E879F9" />
                </linearGradient>
              </defs>
              <rect x="6" y="26" width="8" height="24" rx="4" fill="url(#neon-eq)" opacity="0.7" />
              <rect x="20" y="14" width="8" height="36" rx="4" fill="url(#neon-eq)" opacity="0.9" />
              <rect x="34" y="6" width="8" height="44" rx="4" fill="url(#neon-eq)" />
              <rect x="48" y="20" width="8" height="30" rx="4" fill="url(#neon-eq)" opacity="0.8" />
              <rect x="62" y="10" width="8" height="40" rx="4" fill="url(#neon-eq)" />
              <rect x="76" y="18" width="8" height="32" rx="4" fill="url(#neon-eq)" opacity="0.85" />
              <rect x="90" y="8" width="8" height="42" rx="4" fill="url(#neon-eq)" />
              <rect x="104" y="24" width="8" height="26" rx="4" fill="url(#neon-eq)" opacity="0.75" />
            </svg>
          </div>

          {/* Big Primary Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => onCreateShow('master')}
              className="min-h-[82px] px-5 py-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-110 active:scale-[0.99] text-slate-950 flex items-center gap-4 text-left shadow-[0_0_30px_-6px_rgba(34,211,238,0.55)] transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-[#06060B] border border-slate-950/20 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={hostConsoleIcon}
                  alt="Host Party"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <p className="font-display text-lg font-extrabold leading-tight">
                  Host Party
                </p>
                <p className="text-xs font-semibold text-slate-900/80 mt-0.5">
                  Lights &amp; Mic
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenJoinShow}
              className="min-h-[82px] px-5 py-4 rounded-2xl bg-[#131624] hover:bg-[#191D30] active:scale-[0.99] border border-cyan-400/35 text-white flex items-center gap-4 text-left shadow-[0_0_24px_-10px_rgba(232,121,249,0.45)] transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-[#06060B] border border-cyan-400/35 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={joinPartyIcon}
                  alt="Join Party"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <p className="font-display text-lg font-extrabold leading-tight">
                  Join Party
                </p>
                <p className="text-xs font-medium text-slate-400 mt-0.5">
                  Scan QR / Code
                </p>
              </div>
            </button>
          </div>

          {/* Minimal 3-Step Visual Strip */}
          <div className="grid grid-cols-3 gap-2 pt-1 text-center">
            <div className="rounded-xl bg-[#090B12] border border-white/10 py-2.5 px-2">
              <p className="font-mono text-xs font-bold text-cyan-400">1. Host</p>
            </div>
            <div className="rounded-xl bg-[#090B12] border border-white/10 py-2.5 px-2">
              <p className="font-mono text-xs font-bold text-violet-400">2. Scan</p>
            </div>
            <div className="rounded-xl bg-[#090B12] border border-white/10 py-2.5 px-2">
              <p className="font-mono text-xs font-bold text-fuchsia-400">3. Sync</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
