import { useState } from 'react';
import { ArrowLeft, Loader2, Radio, Settings } from 'lucide-react';
import { OperatingMode } from '../types/lumora';

interface ShowSetupScreenProps {
  initialShowName: string;
  initialVenue: string;
  initialMode: OperatingMode;
  isCreating?: boolean;
  errorMessage?: string;
  onBack: () => void;
  onOpenSettings: () => void;
  onLaunchShow: (config: {
    showName: string;
    venue: string;
    mode: OperatingMode;
  }) => void;
}

export function ShowSetupScreen({
  initialShowName,
  initialVenue,
  isCreating = false,
  errorMessage = '',
  onBack,
  onOpenSettings,
  onLaunchShow,
}: ShowSetupScreenProps) {
  const [showName, setShowName] = useState(initialShowName);
  const [venue, setVenue] = useState(initialVenue);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    onLaunchShow({
      showName: showName.trim() || 'Party Sync',
      venue: venue.trim() || 'Main Room',
      mode: 'master',
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#06060B] text-slate-100">
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#06060B]/90 backdrop-blur-md">
        <div className="max-w-md mx-auto h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-2 -ml-2 rounded-lg text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-sm font-medium shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back</span>
          </button>

          <h1 className="font-display text-sm font-bold text-white truncate">
            New Party
          </h1>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-white/15 bg-[#10121C] hover:bg-[#171A29] text-slate-300 inline-flex items-center justify-center shrink-0"
          >
            <Settings className="w-5 h-5 text-cyan-400" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 flex flex-col justify-center">
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-[#0D0F19] border border-cyan-500/25 shadow-[0_0_40px_-16px_rgba(34,211,238,0.35)] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/20 border border-cyan-400/35 flex items-center justify-center shrink-0">
                <Radio className="w-6 h-6 text-cyan-300" />
              </div>
              <h2 className="font-display text-xl font-bold text-white">
                Host Console
              </h2>
            </div>

            <svg
              viewBox="0 0 48 28"
              fill="none"
              className="w-12 h-7 shrink-0"
              aria-hidden="true"
            >
              <path
                d="M2 14H10L15 4L21 24L27 8L33 20L38 14H46"
                stroke="#E879F9"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Party Name
              </span>
              <input
                type="text"
                value={showName}
                onChange={(e) => setShowName(e.target.value)}
                placeholder="Party Sync"
                maxLength={40}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#07080F] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Room
              </span>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Main Room"
                maxLength={32}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#07080F] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>

          {errorMessage && (
            <p className="text-xs text-rose-400">{errorMessage}</p>
          )}

          <button
            type="submit"
            disabled={isCreating}
            className="w-full min-h-[58px] px-6 rounded-2xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2.5 shadow-[0_0_28px_-6px_rgba(34,211,238,0.5)] transition-all"
          >
            {isCreating ? (
              <>
                <Loader2 className="w-6 h-6 animate-spin" />
                <span>Starting...</span>
              </>
            ) : (
              <>
                <Radio className="w-6 h-6" />
                <span>Start Party</span>
              </>
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
