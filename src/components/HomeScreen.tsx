import { Settings } from 'lucide-react';
import hostConsoleIcon from '../assets/host-console-icon.webp';
import mainMenuBg from '../assets/images/main_menu_bg_1795885106043.jpg';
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
    <div className="relative min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pb-safe overflow-x-hidden">
      <div
        className="fixed inset-0 pointer-events-none select-none z-0 overflow-hidden bg-[#06060B]"
        aria-hidden="true"
      >
        <img
          src={mainMenuBg}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#06060B]/70 via-[#06060B]/45 to-[#06060B]/90" />
      </div>

      <header className="sticky top-0 z-30 pt-safe border-b border-white/10 bg-[#06060B]/90 backdrop-blur-md">
        <div className="max-w-4xl mx-auto h-12 px-4 flex items-center justify-between gap-3">
          <LumoraLogo size="sm" />
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-white/12 bg-[#10121C]/90 hover:bg-[#171A29] text-slate-200 inline-flex items-center justify-center transition-colors"
            >
              <Settings className="w-4 h-4 text-cyan-400" />
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-4 py-4 sm:py-8 flex flex-col justify-center">
        <section className="rounded-2xl sm:rounded-3xl bg-[#0B0D16]/85 backdrop-blur-md border border-white/12 shadow-2xl shadow-black/60 p-4 sm:p-8 space-y-5">
          {/* Compact Hero Strip */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="min-w-0">
              <p className="text-[11px] font-mono tracking-wider text-cyan-400 uppercase">
                Live Crowd Light Sync
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight mt-0.5">
                Sync Every Screen &amp; LED
              </h1>
            </div>

            <svg
              viewBox="0 0 96 44"
              fill="none"
              className="w-20 h-9 sm:w-28 sm:h-12 shrink-0"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="neon-eq" x1="0" y1="44" x2="96" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#22D3EE" />
                  <stop offset="55%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#E879F9" />
                </linearGradient>
              </defs>
              <rect x="4" y="20" width="7" height="20" rx="3.5" fill="url(#neon-eq)" opacity="0.7" />
              <rect x="16" y="10" width="7" height="30" rx="3.5" fill="url(#neon-eq)" opacity="0.9" />
              <rect x="28" y="4" width="7" height="36" rx="3.5" fill="url(#neon-eq)" />
              <rect x="40" y="15" width="7" height="25" rx="3.5" fill="url(#neon-eq)" opacity="0.8" />
              <rect x="52" y="7" width="7" height="33" rx="3.5" fill="url(#neon-eq)" />
              <rect x="64" y="14" width="7" height="26" rx="3.5" fill="url(#neon-eq)" opacity="0.85" />
              <rect x="76" y="6" width="7" height="34" rx="3.5" fill="url(#neon-eq)" />
              <rect x="88" y="18" width="7" height="22" rx="3.5" fill="url(#neon-eq)" opacity="0.75" />
            </svg>
          </div>

          {/* Primary Role Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onCreateShow('master')}
              className="min-h-[76px] sm:min-h-[92px] px-4 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-105 active:scale-[0.99] text-slate-950 flex items-center gap-3.5 text-left transition-transform"
            >
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#06060B] overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={hostConsoleIcon}
                  alt="Host a Show"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-base sm:text-lg font-extrabold leading-tight">
                  Host a Show
                </p>
                <p className="text-xs font-semibold text-slate-900/80 mt-0.5 truncate">
                  Control room, beats &amp; cues
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenJoinShow}
              className="min-h-[76px] sm:min-h-[92px] px-4 py-3.5 rounded-2xl bg-[#131624] hover:bg-[#191E32] active:scale-[0.99] border border-cyan-400/30 text-white flex items-center gap-3.5 text-left transition-transform"
            >
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#06060B] border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={joinPartyIcon}
                  alt="Join as Guest"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-base sm:text-lg font-extrabold leading-tight">
                  Join as Guest
                </p>
                <p className="text-xs font-medium text-slate-400 mt-0.5 truncate">
                  QR, Hotspot P2P, or Offline Air-Gap
                </p>
              </div>
            </button>
          </div>

          {/* Clean Inline Flow Metadata */}
          <div className="pt-1 flex items-center justify-center gap-2.5 text-[11px] font-mono text-slate-400 flex-wrap">
            <span className="text-cyan-400 font-semibold">Online Relay</span>
            <span aria-hidden="true">·</span>
            <span className="text-violet-400 font-semibold">Hotspot P2P</span>
            <span aria-hidden="true">·</span>
            <span className="text-fuchsia-400 font-semibold">Offline Air-Gap</span>
          </div>
        </section>
      </main>
    </div>
  );
}
