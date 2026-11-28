interface LumoraLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export function LumoraLogo({ size = 'md', showWordmark = true }: LumoraLogoProps) {
  const iconDimensions =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const textSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${iconDimensions} rounded-xl bg-[#0F111E] border border-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.22)] flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="w-5 h-5"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="lumora-neon" x1="5" y1="4" x2="27" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#E879F9" />
            </linearGradient>
          </defs>
          <path
            d="M16 4L27 24H5L16 4Z"
            stroke="url(#lumora-neon)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 11L21.5 21H10.5L16 11Z"
            fill="url(#lumora-neon)"
            fillOpacity="0.32"
          />
          <circle cx="16" cy="18" r="2.2" fill="#F8FAFC" />
        </svg>
      </div>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-[0.08em] bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 bg-clip-text text-transparent whitespace-nowrap shrink-0 ${textSize}`}
        >
          LUMORA
        </span>
      )}
    </div>
  );
}
