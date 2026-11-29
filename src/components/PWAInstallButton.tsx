import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install LUMORA app to Home Screen"
        className={`inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 font-semibold transition-colors shrink-0 ${
          compact
            ? 'min-h-[40px] px-2.5 text-xs'
            : 'min-h-[44px] px-3.5 text-xs sm:text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Add LUMORA to iPhone Home Screen"
          className={`inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#12141E] hover:bg-[#191C2A] text-slate-200 font-semibold transition-colors shrink-0 ${
            compact
              ? 'min-h-[40px] px-2.5 text-xs'
              : 'min-h-[44px] px-3.5 text-xs sm:text-sm'
          }`}
        >
          <Share className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>Add App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full sm:max-w-sm rounded-2xl bg-[#11131A] border border-white/15 p-5 space-y-4 max-h-full overflow-y-auto shadow-2xl shadow-black/70">
              <div className="flex items-center justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Add LUMORA to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="min-h-[38px] min-w-[38px] rounded-lg bg-[#181B24] text-slate-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to save LUMORA with its app icon.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-semibold"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
