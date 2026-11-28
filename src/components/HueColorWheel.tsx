import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Plus, X } from 'lucide-react';

interface HueColorWheelProps {
  hex: string;
  onChangeHex: (hex: string) => void;
  onCommitHex?: (hex: string) => void;
  // Multi-stop gradient wheel support
  mode?: 'color' | 'gradient';
  gradientColors?: string[];
  activeStopIndex?: number;
  onSelectStop?: (index: number) => void;
  onAddStop?: (hex: string) => void;
  onRemoveStop?: (index: number) => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hsvToHex(hDeg: number, s: number, v = 1): string {
  const h = ((hDeg % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (val: number) =>
    Math.round((val + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToHsv(hex: string): { h: number; s: number } {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return { h: 188, s: 0.95 };
  }
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : delta / max;
  return { h, s };
}

function getPuckPosition(hex: string, fallbackHue = 188): { x: number; y: number; hue: number } {
  const parsed = hexToHsv(hex);
  const hue = parsed.s > 0.02 ? parsed.h : fallbackHue;
  const rad = (hue * Math.PI) / 180;
  const radiusPct = parsed.s * 44;
  return {
    x: 50 + Math.sin(rad) * radiusPct,
    y: 50 - Math.cos(rad) * radiusPct,
    hue,
  };
}

export function HueColorWheel({
  hex,
  onChangeHex,
  onCommitHex,
  mode = 'color',
  gradientColors = [],
  activeStopIndex = 0,
  onSelectStop,
  onAddStop,
  onRemoveStop,
}: HueColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const lastHueRef = useRef(188);
  const [dragging, setDragging] = useState(false);
  const [tapAddMode, setTapAddMode] = useState(false);

  const isGradient = mode === 'gradient' && gradientColors.length >= 2;
  const safeStopIndex = clamp(
    activeStopIndex,
    0,
    Math.max(0, gradientColors.length - 1)
  );
  const activeHex = isGradient ? gradientColors[safeStopIndex] || hex : hex;

  const activePos = getPuckPosition(activeHex, lastHueRef.current);
  if (hexToHsv(activeHex).s > 0.02) {
    lastHueRef.current = activePos.hue;
  }

  const computeHexAtPointer = (clientX: number, clientY: number): string => {
    const el = wheelRef.current;
    if (!el) return activeHex;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const radius = Math.max(1, rect.width / 2);

    const dist = Math.hypot(dx, dy);
    const sat = clamp(dist / radius, 0, 1);
    const hueDeg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    if (sat > 0.03) {
      lastHueRef.current = hueDeg;
    }
    return hsvToHex(hueDeg, sat, 1);
  };

  const findHitStopIndex = (clientX: number, clientY: number): number => {
    const el = wheelRef.current;
    if (!el || !isGradient) return -1;
    const rect = el.getBoundingClientRect();
    const clickX = ((clientX - rect.left) / rect.width) * 100;
    const clickY = ((clientY - rect.top) / rect.height) * 100;

    for (let i = gradientColors.length - 1; i >= 0; i--) {
      if (i === safeStopIndex) continue;
      const pos = getPuckPosition(gradientColors[i], 188);
      if (Math.hypot(clickX - pos.x, clickY - pos.y) <= 9.5) {
        return i;
      }
    }
    return -1;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pickedHex = computeHexAtPointer(e.clientX, e.clientY);

    if (isGradient && tapAddMode && gradientColors.length < 5 && onAddStop) {
      onAddStop(pickedHex);
      if (gradientColors.length + 1 >= 5) {
        setTapAddMode(false);
      }
      return;
    }

    if (isGradient && onSelectStop) {
      const hitIdx = findHitStopIndex(e.clientX, e.clientY);
      if (hitIdx !== -1) {
        onSelectStop(hitIdx);
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        return;
      }
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onChangeHex(pickedHex);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    onChangeHex(computeHexAtPointer(e.clientX, e.clientY));
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    const finalHex = computeHexAtPointer(e.clientX, e.clientY);
    onCommitHex?.(finalHex);
  };

  return (
    <div className="flex flex-col items-center gap-3 select-none w-full">
      {/* Precision Dark Console Bezel */}
      <div
        className="p-2 rounded-full bg-[#06070D] border border-white/15"
        style={{
          boxShadow: isGradient
            ? `0 0 30px -8px ${gradientColors[0]}65, 0 0 24px -10px ${gradientColors[gradientColors.length - 1]}65`
            : `0 0 28px -8px ${activeHex}75`,
        }}
      >
        <div
          ref={wheelRef}
          role="application"
          aria-label={isGradient ? 'Gradient Multi-Color Wheel' : 'Hue Color Wheel'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="relative isolate z-0 w-44 h-44 sm:w-48 sm:h-48 rounded-full touch-none cursor-crosshair overflow-hidden"
          style={{
            backgroundImage:
              'radial-gradient(circle closest-side, #FFFFFF 0%, rgba(255,255,255,0.28) 38%, rgba(255,255,255,0) 90%), conic-gradient(from 0deg, #FF0000 0deg, #FFFF00 60deg, #00FF00 120deg, #00FFFF 180deg, #0000FF 240deg, #FF00FF 300deg, #FF0000 360deg)',
          }}
        >
          {/* Inner subtle ring guide */}
          <div
            className="absolute inset-0 rounded-full ring-1 ring-inset ring-black/25 pointer-events-none"
            aria-hidden="true"
          />

          {isGradient ? (
            gradientColors.map((stopHex, index) => {
              const pos = getPuckPosition(stopHex, (index * 75 + 188) % 360);
              const isSelected = index === safeStopIndex;
              return (
                <div
                  key={`${index}-${stopHex}`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center font-mono font-extrabold text-[11px] pointer-events-none transition-transform ${
                    isSelected
                      ? 'w-7 h-7 border-2 border-white ring-2 ring-cyan-400 shadow-[0_0_12px_rgba(0,0,0,0.8)] text-white z-[2] scale-110'
                      : 'w-6 h-6 border-2 border-white/85 ring-1 ring-black/70 text-white z-[1]'
                  }`}
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    backgroundColor: stopHex,
                    textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                  }}
                >
                  {index + 1}
                </div>
              );
            })
          ) : (
            <div
              className={`absolute w-6 h-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-2 ring-black/60 pointer-events-none ${
                dragging ? 'scale-110' : 'transition-transform duration-100'
              }`}
              style={{
                left: `${activePos.x}%`,
                top: `${activePos.y}%`,
                backgroundColor: activeHex,
              }}
            />
          )}
        </div>
      </div>

      {isGradient ? (
        <div className="w-full space-y-2.5">
          {/* Gradient Ramp Bar with Number Indicators */}
          <div className="relative h-5 w-full rounded-full border border-white/20 overflow-hidden bg-[#07080F]">
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(90deg, ${gradientColors.join(', ')})`,
              }}
            />
            {gradientColors.map((_, idx) => {
              const pct =
                gradientColors.length <= 1
                  ? 50
                  : (idx / (gradientColors.length - 1)) * 88 + 6;
              const isSelected = idx === safeStopIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setTapAddMode(false);
                    onSelectStop?.(idx);
                  }}
                  aria-label={`Select color ${idx + 1}`}
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full font-mono text-[9px] font-extrabold flex items-center justify-center border transition-transform ${
                    isSelected
                      ? 'bg-white text-slate-950 border-cyan-400 scale-110 shadow'
                      : 'bg-black/75 text-white border-white/60'
                  }`}
                  style={{ left: `${pct}%` }}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Numbered Color Stop Chips + Tap-to-Add Toggle */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {gradientColors.map((stopHex, index) => {
              const isSelected = index === safeStopIndex && !tapAddMode;
              return (
                <div
                  key={`${index}-${stopHex}`}
                  className={`inline-flex items-center rounded-xl border p-1 gap-1 transition-all ${
                    isSelected
                      ? 'bg-[#1A2036] border-cyan-400 shadow-[0_0_12px_-4px_rgba(34,211,238,0.65)]'
                      : 'bg-[#090B14] border-white/15'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTapAddMode(false);
                      onSelectStop?.(index);
                    }}
                    className="min-h-[34px] px-1.5 inline-flex items-center gap-1.5"
                  >
                    <span className="w-5 h-5 rounded-full bg-white/10 text-white font-mono text-[11px] font-extrabold flex items-center justify-center">
                      {index + 1}
                    </span>
                    <span
                      className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: stopHex }}
                    />
                  </button>

                  {gradientColors.length > 2 && onRemoveStop && (
                    <button
                      type="button"
                      onClick={() => onRemoveStop(index)}
                      aria-label={`Remove color ${index + 1}`}
                      className="w-6 h-7 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {gradientColors.length < 5 && onAddStop && (
              <button
                type="button"
                onClick={() => setTapAddMode((prev) => !prev)}
                className={`min-h-[42px] px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition-all ${
                  tapAddMode
                    ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200 shadow-[0_0_14px_-4px_rgba(232,121,249,0.6)]'
                    : 'bg-[#121524] hover:bg-[#191E33] border-dashed border-cyan-400/45 text-cyan-300'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tapAddMode ? 'Tap Wheel...' : 'Add Color'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#07080F] border border-white/10 font-mono text-xs font-bold text-slate-200">
          <span
            className="w-4 h-4 rounded-full border border-white/30 shrink-0"
            style={{ backgroundColor: activeHex }}
          />
          <span>{activeHex.toUpperCase()}</span>
        </div>
      )}
    </div>
  );
}
