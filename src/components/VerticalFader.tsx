import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';

interface VerticalFaderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unitLabel: string;
  accent?: 'cyan' | 'fuchsia';
  momentary?: boolean;
  icon?: ReactNode;
  onChange: (value: number) => void;
  onRelease?: () => void;
}

export function VerticalFader({
  label,
  value,
  min,
  max,
  unitLabel,
  accent = 'cyan',
  momentary = false,
  icon,
  onChange,
  onRelease,
}: VerticalFaderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampedValue = Math.max(min, Math.min(max, value));
  const percent = ((clampedValue - min) / Math.max(1, max - min)) * 100;

  const computeValueFromPointer = (clientY: number): number => {
    const el = trackRef.current;
    if (!el) return clampedValue;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    const bounded = Math.max(0, Math.min(1, ratio));
    return Math.round(min + bounded * (max - min));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onChange(computeValueFromPointer(e.clientY));
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    onChange(computeValueFromPointer(e.clientY));
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    if (momentary) {
      onChange(min);
    }
    onRelease?.();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = Math.max(1, Math.round((max - min) / 20));
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(Math.min(max, clampedValue + step));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(Math.max(min, clampedValue - step));
    }
  };

  const fillGradient =
    accent === 'fuchsia'
      ? 'bg-gradient-to-t from-fuchsia-500 via-pink-400 to-amber-300'
      : 'bg-gradient-to-t from-cyan-500 via-cyan-300 to-emerald-300';

  const capBorder =
    accent === 'fuchsia' ? 'border-fuchsia-400' : 'border-cyan-400';

  const valueTextColor =
    accent === 'fuchsia' ? 'text-fuchsia-300' : 'text-cyan-300';

  return (
    <div className="rounded-xl bg-[#090B12] border border-white/10 px-2 py-2 flex flex-col items-center justify-between gap-1.5 select-none h-full">
      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-200 whitespace-nowrap">
        {icon}
        <span>{label}</span>
      </div>

      {/* Vertical Fader Channel */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clampedValue}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        className="relative w-full max-w-[52px] min-h-[132px] sm:min-h-[148px] flex-1 rounded-xl bg-[#05060B] border border-white/10 touch-none cursor-ns-resize flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {/* Subtle tick marks */}
        <div
          className="absolute inset-x-2 inset-y-3 flex flex-col justify-between pointer-events-none"
          aria-hidden="true"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="w-full h-px bg-white/10" />
          ))}
        </div>

        {/* Center recessed rail + active fill */}
        <div className="relative w-2.5 h-[calc(100%-22px)] rounded-full bg-[#131726] overflow-hidden border border-white/10 pointer-events-none">
          <div
            className={`absolute bottom-0 inset-x-0 rounded-full ${fillGradient} ${
              dragging ? '' : 'transition-all duration-150 ease-out'
            }`}
            style={{ height: `${percent}%` }}
          />
        </div>

        {/* Tactile Fader Cap */}
        <div
          className={`absolute left-1.5 right-1.5 h-5 sm:h-6 rounded-lg bg-slate-100 border-2 ${capBorder} flex items-center justify-center pointer-events-none transition-transform duration-150 ${
            dragging ? 'scale-105' : ''
          }`}
          style={{
            bottom: `calc(${percent}% * 0.78 + 6px)`,
          }}
        >
          <span className="w-4 h-0.5 rounded-full bg-slate-900/70" />
        </div>
      </div>

      <span
        className={`font-mono tabular-nums text-[11px] font-bold whitespace-nowrap ${valueTextColor}`}
      >
        {unitLabel}
      </span>
    </div>
  );
}
