import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2, Play, Square } from 'lucide-react';
import {
  ColorBehavior,
  GradientBehavior,
  GradientDirection,
  GradientStyle,
  LightCategory,
  RhythmDivision,
  RgbMode,
} from '../types/lumora';

const HYPER_RGB_PALETTE = [
  '#FF0055',
  '#00FFFF',
  '#FFEE00',
  '#8B5CF6',
  '#00FF66',
  '#FF4D00',
  '#0066FF',
  '#FF00CC',
];

const FLASHY_RGB_PALETTE = [
  '#FF0040',
  '#00E5FF',
  '#FFE600',
  '#A855F7',
  '#00FF87',
  '#FF6B00',
];

interface LightOutputPreviewProps {
  active: boolean;
  reactiveOnly?: boolean;
  blackout?: boolean;
  colorHex: string;
  secondaryHex?: string;
  lightCategory?: LightCategory;
  rgbMode?: RgbMode;
  templatePattern: 'strobe' | 'pulse' | 'wave' | 'dual' | 'glow' | 'gradient';
  colorBehavior?: ColorBehavior;
  velocity?: number;
  hueShift?: number;
  bpm: number;
  rhythm?: RhythmDivision;
  flashDurationMs?: number;
  flashEnabled?: boolean;
  intensity: number;
  strobeBoost?: number;
  syncEpoch?: number;
  gradientStyle?: GradientStyle;
  gradientDirection?: GradientDirection;
  gradientBehavior?: GradientBehavior;
  gradientColors?: string[];
  manualBeatTick?: number;
  compact?: boolean;
  dockedBar?: boolean;
  tall?: boolean;
  allowFullscreen?: boolean;
  label?: string;
  sublabel?: string;
  onLitChange?: (lit: boolean) => void;
  onTogglePlay?: () => void;
}

function getBeatIntervalMs(bpm: number, rhythm: RhythmDivision): number {
  const baseMs = 60000 / Math.max(40, Math.min(220, bpm));
  switch (rhythm) {
    case '1/4':
      return baseMs * 0.25;
    case '1/2':
      return baseMs * 0.5;
    case '2':
      return baseMs * 2;
    case '4':
      return baseMs * 4;
    case '1':
    default:
      return baseMs;
  }
}

function shiftHexHue(hex: string, degShift: number): string {
  if (Math.round(degShift) === 0) return hex;
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) return hex;
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  const nextHue = (((h + degShift) % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((nextHue / 60) % 2) - 1));
  const m = l - c / 2;

  let nr = 0;
  let ng = 0;
  let nb = 0;
  if (nextHue < 60) {
    nr = c;
    ng = x;
  } else if (nextHue < 120) {
    nr = x;
    ng = c;
  } else if (nextHue < 180) {
    ng = c;
    nb = x;
  } else if (nextHue < 240) {
    ng = x;
    nb = c;
  } else if (nextHue < 300) {
    nr = x;
    nb = c;
  } else {
    nr = c;
    nb = x;
  }
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

function parseHexRgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(c)) return [6, 182, 212];
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
  ];
}

function sampleRampColor(colors: string[], t: number): string {
  const n = colors.length;
  if (n === 0) return '#06B6D4';
  if (n === 1) return colors[0];
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i0 = Math.floor(scaled) % n;
  const i1 = (i0 + 1) % n;
  const frac = scaled - Math.floor(scaled);
  const [r0, g0, b0] = parseHexRgb(colors[i0]);
  const [r1, g1, b1] = parseHexRgb(colors[i1]);
  const r = Math.round(r0 + (r1 - r0) * frac);
  const g = Math.round(g0 + (g1 - g0) * frac);
  const b = Math.round(b0 + (b1 - b0) * frac);
  return `rgb(${r}, ${g}, ${b})`;
}

export function LightOutputPreview({
  active,
  reactiveOnly = false,
  blackout = false,
  colorHex,
  secondaryHex,
  lightCategory = 'color',
  rgbMode = 'flashy',
  templatePattern,
  colorBehavior = 'sharp',
  velocity = 100,
  hueShift = 0,
  bpm,
  rhythm = '1',
  flashDurationMs = 140,
  flashEnabled = true,
  intensity,
  strobeBoost = 0,
  syncEpoch = 0,
  gradientStyle = 'linear',
  gradientDirection = 'forward',
  gradientBehavior = 'glide',
  gradientColors,
  manualBeatTick = 0,
  compact = false,
  dockedBar = false,
  tall = false,
  allowFullscreen = true,
  label,
  sublabel,
  onLitChange,
  onTogglePlay,
}: LightOutputPreviewProps) {
  const [pulsePhase, setPulsePhase] = useState(0);
  const [isFlashing, setIsFlashing] = useState(false);
  const [strobeOn, setStrobeOn] = useState(false);
  const [gradPhase, setGradPhase] = useState(0);
  const [hyperPhase, setHyperPhase] = useState(0);
  const [hypnoHue, setHypnoHue] = useState(0);
  const [smoothHue, setSmoothHue] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toggleVisible, setToggleVisible] = useState(true);

  const hideToggleTimerRef = useRef<number | null>(null);
  const strobeBoostRef = useRef(strobeBoost);
  strobeBoostRef.current = strobeBoost;
  const blackoutRef = useRef(blackout);
  blackoutRef.current = blackout;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const rhythmRef = useRef(rhythm);
  rhythmRef.current = rhythm;
  const velocityRef = useRef(velocity);
  velocityRef.current = velocity;
  const gradBehaviorRef = useRef(gradientBehavior);
  gradBehaviorRef.current = gradientBehavior;
  const gradPhaseRef = useRef(0);
  const hypnoHueRef = useRef(0);
  const smoothHueRef = useRef(0);

  const scheduleToggleAutoHide = useCallback(() => {
    setToggleVisible(true);
    if (hideToggleTimerRef.current !== null) {
      window.clearTimeout(hideToggleTimerRef.current);
    }
    hideToggleTimerRef.current = window.setTimeout(() => {
      setToggleVisible(false);
    }, 2500);
  }, []);

  useEffect(() => {
    if (!isFullscreen) {
      if (hideToggleTimerRef.current !== null) {
        window.clearTimeout(hideToggleTimerRef.current);
        hideToggleTimerRef.current = null;
      }
      return;
    }

    scheduleToggleAutoHide();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (hideToggleTimerRef.current !== null) {
        window.clearTimeout(hideToggleTimerRef.current);
        hideToggleTimerRef.current = null;
      }
    };
  }, [isFullscreen, scheduleToggleAutoHide]);

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next) {
        try {
          if (document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
          }
        } catch {
          // Safe fallback to viewport fixed portal overlay
        }
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      return next;
    });
  };

  // Manual Resync epoch aligns phase back to Beat 1 immediately
  useEffect(() => {
    if (!syncEpoch) return;
    setPulsePhase(0);
    setHyperPhase(0);
    gradPhaseRef.current = 0;
    setGradPhase(0);
    hypnoHueRef.current = 0;
    setHypnoHue(0);
    smoothHueRef.current = 0;
    setSmoothHue(0);
  }, [syncEpoch]);

  const isRgbMode = lightCategory === 'rgb';
  const isGradientMode =
    !isRgbMode &&
    (lightCategory === 'gradient' || templatePattern === 'gradient');
  const isRgbHypnotize = isRgbMode && rgbMode === 'hypnotize';
  const isRgbHyper = isRgbMode && rgbMode === 'hyper';
  const isRgbSmooth = isRgbMode && rgbMode === 'smooth';

  // Smooth rAF strobe oscillator when momentary Strobe fader is held (> 0) — disabled in non-flashing Smooth RGB
  const isStrobeBoosted = !blackout && strobeBoost > 0 && !isRgbSmooth;
  useEffect(() => {
    if (!isStrobeBoosted) {
      setStrobeOn(false);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let phase = 0;
    let prevOn = true;
    setStrobeOn(true);

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      const boost = strobeBoostRef.current;
      if (blackoutRef.current || boost <= 0) {
        setStrobeOn(false);
        return;
      }
      const hz = 3.5 + (boost / 100) * 16.5;
      phase = (phase + (dt / 1000) * hz) % 1;
      const on = phase < 0.4;
      if (on !== prevOn) {
        prevOn = on;
        setStrobeOn(on);
        if (on) {
          setPulsePhase((p) => p + 1);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      setStrobeOn(false);
    };
  }, [isStrobeBoosted]);

  // Continuous moving Gradient rAF loop (moving, NOT flashing; Beat = Speed + Behavior)

  useEffect(() => {
    if (blackout || !isGradientMode || !active) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      const cycleMs = Math.max(
        260,
        getBeatIntervalMs(bpmRef.current, rhythmRef.current) * 2
      );
      const velocityMult = Math.max(0.2, Math.min(2.2, velocityRef.current / 100));
      const baseStep = (dt / cycleMs) * velocityMult;
      const p = gradPhaseRef.current;
      const behavior = gradBehaviorRef.current;

      let factor = 1;
      if (behavior === 'surge') {
        factor = 0.45 + 1.65 * Math.pow(Math.cos(Math.PI * p), 2);
      } else if (behavior === 'breathe') {
        factor = 0.4 + 1.2 * (0.5 - 0.5 * Math.cos(Math.PI * 2 * p));
      }

      const nextPhase = (p + baseStep * factor) % 1;
      gradPhaseRef.current = nextPhase;
      setGradPhase(nextPhase);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [blackout, isGradientMode, active]);

  // Continuous smooth RGB Hypnotize rainbow trance loop
  useEffect(() => {
    if (blackout || !isRgbHypnotize || !active) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      const cycleMs = Math.max(
        900,
        getBeatIntervalMs(bpmRef.current, rhythmRef.current) * 4
      );
      const degStep = (dt / cycleMs) * 360;
      const nextHue = (hypnoHueRef.current + degStep) % 360;
      hypnoHueRef.current = nextHue;
      setHypnoHue(nextHue);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [blackout, isRgbHypnotize, active]);

  // Continuous non-flashing Smooth RGB hue loop (Beat, Rhythm, and Strobe change hue speed only)
  useEffect(() => {
    if (blackout || !isRgbSmooth || !active) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      const beatMs = getBeatIntervalMs(bpmRef.current, rhythmRef.current);
      const strobeSpeedMult = 1 + (strobeBoostRef.current / 100) * 7;
      const cycleMs = Math.max(200, beatMs * 6);
      const degStep = (dt / cycleMs) * strobeSpeedMult * 360;
      const nextHue = (smoothHueRef.current + degStep) % 360;
      smoothHueRef.current = nextHue;
      setSmoothHue(nextHue);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [blackout, isRgbSmooth, active]);

  // Fast high-energy RGB Hyper color-hopping loop
  useEffect(() => {
    if (blackout || !isRgbHyper || strobeBoost > 0 || !active) return;

    const stepMs = Math.max(
      70,
      Math.round(getBeatIntervalMs(bpm, rhythm) * 0.25)
    );
    const timer = window.setInterval(() => {
      setHyperPhase((p) => p + 1);
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [blackout, isRgbHyper, strobeBoost, active, bpm, rhythm, syncEpoch]);

  // Trigger visual flash on external beat event or Host Mic beat
  useEffect(() => {
    if (
      manualBeatTick === 0 ||
      blackout ||
      strobeBoost > 0 ||
      isGradientMode ||
      isRgbHypnotize ||
      isRgbSmooth
    ) {
      return;
    }
    setPulsePhase((p) => p + 1);
    if (!flashEnabled) {
      setIsFlashing(true);
      return;
    }
    setIsFlashing(true);
    const holdMs =
      templatePattern === 'glow' || templatePattern === 'wave'
        ? Math.min(Math.max(flashDurationMs * 1.6, 160), 460)
        : Math.min(Math.max(flashDurationMs, 60), 420);
    const timeout = window.setTimeout(() => setIsFlashing(false), holdMs);
    return () => window.clearTimeout(timeout);
  }, [
    manualBeatTick,
    flashDurationMs,
    flashEnabled,
    blackout,
    templatePattern,
    strobeBoost,
    isGradientMode,
    isRgbHypnotize,
    isRgbSmooth,
  ]);

  // Continuous BPM timer for Flash & Flashy RGB modes (resets cleanly on syncEpoch)
  useEffect(() => {
    if (
      blackout ||
      strobeBoost > 0 ||
      isGradientMode ||
      isRgbHypnotize ||
      isRgbSmooth ||
      reactiveOnly ||
      !active
    ) {
      if (
        !reactiveOnly &&
        strobeBoost === 0 &&
        !isGradientMode &&
        !isRgbHypnotize &&
        !isRgbSmooth
      ) {
        setIsFlashing(false);
      }
      return;
    }

    const intervalMs = Math.max(
      90,
      isRgbHyper ? getBeatIntervalMs(bpm, rhythm) * 0.25 : getBeatIntervalMs(bpm, rhythm)
    );
    let offTimer: number | null = null;
    const triggerFlash = () => {
      setPulsePhase((p) => p + 1);
      if (!flashEnabled) {
        setIsFlashing(true);
        return;
      }
      setIsFlashing(true);
      const offDelay = isRgbHyper
        ? Math.max(38, Math.min(intervalMs * 0.65, flashDurationMs))
        : templatePattern === 'glow' || templatePattern === 'wave'
        ? intervalMs * 0.68
        : Math.min(intervalMs * 0.62, Math.max(55, flashDurationMs));
      offTimer = window.setTimeout(() => setIsFlashing(false), offDelay);
    };

    triggerFlash();
    const timer = window.setInterval(triggerFlash, intervalMs);
    return () => {
      window.clearInterval(timer);
      if (offTimer !== null) window.clearTimeout(offTimer);
    };
  }, [
    reactiveOnly,
    active,
    blackout,
    bpm,
    rhythm,
    flashDurationMs,
    flashEnabled,
    templatePattern,
    strobeBoost,
    isGradientMode,
    isRgbHypnotize,
    isRgbSmooth,
    isRgbHyper,
    syncEpoch,
  ]);

  const baseColor = isRgbSmooth
    ? `hsl(${Math.round(smoothHue)} 100% 52%)`
    : isRgbHypnotize
    ? `hsl(${Math.round(hypnoHue)} 100% 54%)`
    : isRgbHyper
    ? HYPER_RGB_PALETTE[hyperPhase % HYPER_RGB_PALETTE.length]
    : isRgbMode && rgbMode === 'flashy'
    ? FLASHY_RGB_PALETTE[pulsePhase % FLASHY_RGB_PALETTE.length]
    : templatePattern === 'dual' && secondaryHex && pulsePhase % 2 === 1
    ? secondaryHex
    : colorHex;

  const effectiveColor =
    !isRgbMode && hueShift !== 0 ? shiftHexHue(baseColor, hueShift) : baseColor;

  // Build gradient ramp for Gradient mode with live hue shift applied across all stops
  const rawRamp =
    gradientColors && gradientColors.length >= 2
      ? gradientColors
      : secondaryHex
      ? [colorHex, shiftHexHue(colorHex, 45), secondaryHex]
      : [colorHex, shiftHexHue(colorHex, 65), shiftHexHue(colorHex, 145)];
  const ramp =
    hueShift !== 0 ? rawRamp.map((c) => shiftHexHue(c, hueShift)) : rawRamp;

  // Direction-mapped normalized progress (0..1)
  const directedProgress =
    gradientDirection === 'reverse'
      ? (1 - gradPhase) % 1
      : gradientDirection === 'bounce'
      ? 0.5 - 0.5 * Math.cos(gradPhase * Math.PI * 2)
      : gradPhase;

  const isGradientVisual =
    isGradientMode ||
    (!isRgbMode && Boolean(secondaryHex) && templatePattern !== 'dual');

  const normalizedIntensity = Math.max(0, Math.min(1, intensity / 100));

  const isVisualLit =
    !blackout &&
    normalizedIntensity > 0.01 &&
    (isStrobeBoosted
      ? strobeOn
      : isGradientMode || isRgbHypnotize || isRgbSmooth || !flashEnabled
      ? active
      : isFlashing);

  const onLitChangeRef = useRef(onLitChange);
  onLitChangeRef.current = onLitChange;
  useEffect(() => {
    onLitChangeRef.current?.(isVisualLit);
  }, [isVisualLit]);

  const opacity = blackout
    ? 0
    : isStrobeBoosted
    ? strobeOn
      ? 1 * normalizedIntensity
      : 0
    : isGradientMode || isRgbHypnotize || isRgbSmooth
    ? active
      ? 1 * normalizedIntensity
      : 0.45 * normalizedIntensity
    : !flashEnabled && active
    ? 1 * normalizedIntensity
    : !active && !isFlashing
    ? 0.22 * normalizedIntensity
    : templatePattern === 'glow' && !isRgbMode
    ? (isFlashing ? 0.96 : 0.5) * normalizedIntensity
    : templatePattern === 'wave' && !isRgbMode
    ? (isFlashing ? 0.92 : 0.28) * normalizedIntensity
    : colorBehavior === 'surge' && !isRgbMode
    ? isFlashing
      ? 1 * normalizedIntensity
      : 0.16 * normalizedIntensity
    : colorBehavior === 'smooth' && !isRgbMode
    ? isFlashing
      ? 0.98 * normalizedIntensity
      : 0.1 * normalizedIntensity
    : isFlashing
    ? 1 * normalizedIntensity
    : 0.04;

  const velocityScale = Math.max(0.2, Math.min(2.0, velocity / 100));
  const colorTransitionMs =
    isStrobeBoosted ||
    isGradientMode ||
    isRgbHypnotize ||
    isRgbSmooth ||
    isRgbHyper ||
    (isRgbMode && rgbMode === 'flashy') ||
    (colorBehavior === 'sharp' && velocityScale >= 0.7)
      ? 0
      : colorBehavior === 'smooth'
      ? Math.round(320 / velocityScale)
      : colorBehavior === 'surge'
      ? Math.round(160 / velocityScale)
      : Math.round(80 / velocityScale);

  const isCrispStrobe =
    isStrobeBoosted ||
    isRgbHyper ||
    (templatePattern === 'strobe' && flashEnabled && colorBehavior === 'sharp');

  const statusText = blackout
    ? 'OFF'
    : isStrobeBoosted
    ? 'STROBE'
    : isRgbMode
    ? rgbMode.toUpperCase()
    : isGradientMode
    ? active
      ? 'GRADIENT'
      : 'READY'
    : active
    ? flashEnabled
      ? 'LIVE'
      : 'STEADY'
    : isFlashing
    ? 'BEAT'
    : 'READY';

  const getVisualStyle = (): Record<string, string | number> => {
    if (isRgbSmooth) {
      return {
        backgroundColor: `hsl(${smoothHue.toFixed(1)} 100% 52%)`,
        opacity,
      };
    }

    if (isRgbHypnotize) {
      const h1 = Math.round(hypnoHue);
      const h2 = (h1 + 120) % 360;
      const h3 = (h1 + 240) % 360;
      const rad = (hypnoHue * Math.PI) / 180;
      const cx = Math.round(50 + Math.cos(rad) * 18);
      const cy = Math.round(50 + Math.sin(rad) * 18);
      return {
        backgroundImage: `radial-gradient(circle at ${cx}% ${cy}%, hsl(${h1} 100% 56%) 0%, hsl(${h2} 100% 50%) 52%, hsl(${h3} 100% 45%) 100%)`,
        opacity,
      };
    }

    if (!isGradientVisual) {
      return {
        backgroundColor: effectiveColor,
        opacity,
      };
    }

    const mirrored = [...ramp, ...[...ramp].reverse().slice(1)];
    const stopList = mirrored.join(', ');

    if (gradientStyle === 'conic') {
      const deg = Math.round(directedProgress * 360);
      return {
        backgroundImage: `conic-gradient(from ${deg}deg at 50% 50%, ${[
          ...ramp,
          ramp[0],
        ].join(', ')})`,
        opacity,
      };
    }

    if (gradientStyle === 'circular') {
      const steps = [0, 14, 28, 42, 57, 71, 85, 100];
      const stops = steps.map((pct) => {
        const col = sampleRampColor(ramp, pct / 55 - directedProgress);
        return `${col} ${pct}%`;
      });
      const shape =
        gradientDirection === 'vertical'
          ? 'ellipse at 50% 50%'
          : 'circle at 50% 50%';
      return {
        backgroundImage: `radial-gradient(${shape}, ${stops.join(', ')})`,
        opacity,
      };
    }

    if (gradientStyle === 'reflect') {
      const reflectedStops = [
        ...ramp,
        ...[...ramp].reverse().slice(1),
        ...ramp.slice(1),
      ];
      const angle = gradientDirection === 'vertical' ? '180deg' : '135deg';
      const pos = `${(directedProgress * 100).toFixed(1)}%`;
      return {
        backgroundImage: `linear-gradient(${angle}, ${reflectedStops.join(', ')})`,
        backgroundSize:
          gradientDirection === 'vertical' ? '100% 250%' : '250% 250%',
        backgroundPosition:
          gradientDirection === 'vertical' ? `50% ${pos}` : `${pos} ${pos}`,
        opacity,
      };
    }

    if (gradientStyle === 'aurora') {
      const posX = Math.round(directedProgress * 100);
      const posY = Math.round((0.5 - 0.5 * Math.cos(directedProgress * Math.PI * 2)) * 100);
      return {
        backgroundImage: `linear-gradient(125deg, ${stopList})`,
        backgroundSize: '300% 300%',
        backgroundPosition: `${posX}% ${posY}%`,
        opacity,
      };
    }

    // Default: seamless moving Linear sweep
    const isVertical = gradientDirection === 'vertical';
    return {
      backgroundImage: `linear-gradient(${isVertical ? '180deg' : '90deg'}, ${stopList})`,
      backgroundSize: isVertical ? '100% 300%' : '300% 100%',
      backgroundPosition: isVertical
        ? `50% ${(directedProgress * 100).toFixed(1)}%`
        : `${(directedProgress * 100).toFixed(1)}% 50%`,
      opacity,
    };
  };

  const visualStyle = getVisualStyle();

  const fullscreenPortal =
    isFullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            onPointerDown={scheduleToggleAutoHide}
            onPointerMove={scheduleToggleAutoHide}
            onClick={scheduleToggleAutoHide}
            className="fixed inset-0 z-[9999] bg-black overflow-hidden select-none"
            role="dialog"
            aria-modal="true"
            aria-label="Full-Screen Light Output"
          >
            {/* Pure full-bleed edge-to-edge color / moving gradient: NO dim, NO vignette, NO text, NO frame */}
            <div
              className="absolute inset-0"
              style={{
                ...visualStyle,
                transition:
                  colorTransitionMs > 0
                    ? `opacity ${colorTransitionMs}ms ${
                        colorBehavior === 'smooth' ? 'ease-in-out' : 'ease-out'
                      }, background-color ${colorTransitionMs}ms ease-out`
                    : 'none',
              }}
            />

            {/* Single faded small maximize/minimize icon toggle that auto-hides */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFullscreen();
              }}
              aria-label="Exit full-screen light preview"
              className={`fixed top-4 right-4 z-10 w-10 h-10 rounded-full bg-black/25 hover:bg-black/45 border border-white/15 text-white/65 hover:text-white flex items-center justify-center transition-opacity duration-300 ${
                toggleVisible
                  ? 'opacity-70'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>,
          document.body
        )
      : null;

  const heightClass = dockedBar
    ? 'h-28'
    : tall
    ? 'h-64 xl:h-72'
    : compact
    ? 'h-32'
    : 'h-52 sm:h-60';

  return (
    <>
      <div
        className={`relative overflow-hidden rounded-2xl border border-white/15 bg-[#06070B] transition-colors duration-150 ${heightClass}`}
        style={
          !blackout
            ? { boxShadow: `0 0 28px -8px ${effectiveColor}60` }
            : undefined
        }
      >
        <div
          className="absolute inset-0"
          style={{
            ...visualStyle,
            transition:
              isCrispStrobe || colorTransitionMs === 0
                ? 'none'
                : `opacity ${colorTransitionMs}ms ${
                    colorBehavior === 'smooth' ? 'ease-in-out' : 'ease-out'
                  }, background-color ${colorTransitionMs}ms ease-out`,
          }}
        />

        <div
          className={`relative z-10 h-full w-full flex flex-col justify-between ${
            dockedBar ? 'p-2.5' : 'p-3.5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-mono font-extrabold tracking-wider text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              {statusText} · {blackout ? '0%' : `${intensity}%`}
            </span>

            {allowFullscreen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFullscreen();
                }}
                aria-label="Maximize light preview"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-black/45 hover:bg-black/70 border border-white/20 text-white inline-flex items-center justify-center transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {(label || sublabel) && (
            <div className="min-w-0">
              {label && (
                <p className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {label}
                </p>
              )}
              {!dockedBar && sublabel && (
                <p className="text-xs text-slate-200 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {sublabel}
                </p>
              )}
            </div>
          )}
        </div>

        {onTogglePlay && (
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label={active ? 'Stop lighting' : 'Start lighting'}
              className={`pointer-events-auto rounded-full flex items-center justify-center border transition-all active:scale-95 ${
                dockedBar ? 'w-12 h-12' : 'w-16 h-16'
              } ${
                active
                  ? 'bg-black/40 hover:bg-black/65 border-white/30 text-white backdrop-blur-sm shadow-[0_0_20px_rgba(0,0,0,0.45)]'
                  : 'bg-gradient-to-br from-cyan-400 to-emerald-400 hover:brightness-110 border-cyan-200 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.55)]'
              }`}
            >
              {active ? (
                <Square
                  className={
                    dockedBar ? 'w-5 h-5 fill-current' : 'w-6 h-6 fill-current'
                  }
                />
              ) : (
                <Play
                  className={
                    dockedBar
                      ? 'w-5 h-5 fill-current ml-0.5'
                      : 'w-7 h-7 fill-current ml-0.5'
                  }
                />
              )}
            </button>
          </div>
        )}
      </div>

      {fullscreenPortal}
    </>
  );
}
