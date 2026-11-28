import lumoraLogoWebp from '../assets/lumora-logo.webp';

interface LumoraLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export function LumoraLogo({ size = 'md', showWordmark = true }: LumoraLogoProps) {
  const iconDimensions =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  const textSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${iconDimensions} rounded-xl bg-[#06060B] border border-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.22)] overflow-hidden flex items-center justify-center shrink-0`}
      >
        <img
          src={lumoraLogoWebp}
          alt="LUMORA Logo"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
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
