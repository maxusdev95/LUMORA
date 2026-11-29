import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Flashlight,
  Link2,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Palette,
  Plus,
  QrCode,
  RotateCcw,
  ScanLine,
  Settings,
  Sparkles,
  Sun,
  UserX,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  microphoneAnalyzer,
  MicrophoneStatus,
} from '../audio/microphoneAnalyzer';
import {
  COLOR_PRESETS,
  GRADIENT_PRESET_TEMPLATES,
  GROUP_DEFINITIONS,
  LIGHTING_TEMPLATES,
  RHYTHM_DIVISIONS,
} from '../data/presets';
import { CountdownStep, startHostAcousticCountdown } from '../engine/audioSync';
import { HotspotP2PHostManager } from '../engine/p2pTransport';
import { syncEngine } from '../engine/syncEngine';
import {
  isInsideIframe,
  torchController,
  TorchStatus,
} from '../hardware/torchController';
import { buildJoinUrl, encodeAirGapPresetToken } from '../services/sessionApi';
import {
  ColorBehavior,
  ConnectionTier,
  GradientBehavior,
  GradientDirection,
  GradientStyle,
  GroupId,
  LightCategory,
  LightPresetTemplate,
  LightingSyncState,
  ParticipantInfo,
  PlaybackStatus,
  RhythmDivision,
  RgbMode,
  ScenePresetId,
  SocketConnectionState,
} from '../types/lumora';
import { HueColorWheel } from './HueColorWheel';
import { LightOutputPreview } from './LightOutputPreview';
import { QrCameraScanner } from './QrCameraScanner';
import { QrCodeMatrix } from './QrCodeMatrix';
import { VerticalFader } from './VerticalFader';

const CUSTOM_TEMPLATES_STORAGE_KEY = 'lumora_custom_templates_v1';

function loadCustomTemplates(): LightPresetTemplate[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LightPresetTemplate[]) : [];
  } catch {
    return [];
  }
}

function saveCustomTemplates(templates: LightPresetTemplate[]): void {
  try {
    window.localStorage.setItem(
      CUSTOM_TEMPLATES_STORAGE_KEY,
      JSON.stringify(templates)
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface MasterDashboardProps {
  sessionId: string;
  publicAppUrl?: string | null;
  connectionTier: ConnectionTier;
  p2pHostManager?: HotspotP2PHostManager | null;
  lighting: LightingSyncState;
  participants: ParticipantInfo[];
  connectionState: SocketConnectionState;
  connectionError: string;
  onUpdateLighting: (patch: Partial<LightingSyncState>) => void;
  onEmitHostBeat: (detectedBpm?: number | null) => void;
  onAssignParticipantGroup: (participantId: string, groupId: GroupId) => void;
  onRemoveParticipant: (participantId: string) => void;
  onCloseSession: () => void;
  onReconnect: () => void;
  onPreviewAudience: () => void;
  onOpenSettings: () => void;
}

export function MasterDashboard({
  sessionId,
  publicAppUrl,
  connectionTier,
  p2pHostManager,
  lighting,
  participants,
  connectionState,
  connectionError,
  onUpdateLighting,
  onEmitHostBeat,
  onAssignParticipantGroup,
  onRemoveParticipant,
  onCloseSession,
  onReconnect,
  onPreviewAudience,
  onOpenSettings,
}: MasterDashboardProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [mobileSection, setMobileSection] = useState<'deck' | 'crew'>('deck');

  // Hotspot P2P QR pairing state
  const [p2pOfferToken, setP2pOfferToken] = useState('');
  const [p2pAnswerInput, setP2pAnswerInput] = useState('');
  const [p2pPairingBusy, setP2pPairingBusy] = useState(false);
  const [p2pPairingStatus, setP2pPairingStatus] = useState('');
  const [p2pScannerOpen, setP2pScannerOpen] = useState(false);

  // Offline Air-Gap & Countdown Sync state
  const [countdownStep, setCountdownStep] = useState<CountdownStep | null>(null);
  const cancelCountdownRef = useRef<(() => void) | null>(null);
  const preHoldStatusRef = useRef<PlaybackStatus>('playing');
  const [holdStrobeActive, setHoldStrobeActive] = useState(false);
  const [holdBlackoutActive, setHoldBlackoutActive] = useState(false);

  // Local immediate drag states for 60fps fader, wheel, and flash-width release calculation
  const [localStrobeBoost, setLocalStrobeBoost] = useState(0);
  const [dragIntensity, setDragIntensity] = useState<number | null>(null);
  const [dragCustomHex, setDragCustomHex] = useState<string | null>(null);
  const [dragGradientColors, setDragGradientColors] = useState<string[] | null>(
    null
  );
  const [dragFlashMs, setDragFlashMs] = useState<number | null>(null);
  const [dragHueShift, setDragHueShift] = useState<number | null>(null);
  const [selectedStopIndex, setSelectedStopIndex] = useState(0);
  const [customTemplates, setCustomTemplates] = useState<LightPresetTemplate[]>(
    () => loadCustomTemplates().filter((t) => t.category === 'gradient')
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const dragIntensityRef = useRef<number | null>(null);
  const dragFlashMsRef = useRef<number | null>(null);
  const lastColorTemplateIdRef = useRef('strobe-pulse');

  // Host Microphone Beat Sync state (Host device only)
  const [micStatus, setMicStatus] = useState<MicrophoneStatus>('idle');
  const [micError, setMicError] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [micSensitivity, setMicSensitivity] = useState(72);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);
  const [beatDotActive, setBeatDotActive] = useState(false);
  const [hostBeatTick, setHostBeatTick] = useState(0);
  const [hostTorchArmed, setHostTorchArmed] = useState(false);
  const [hostTorchStatus, setHostTorchStatus] = useState<TorchStatus>('idle');
  const [hostTorchMessage, setHostTorchMessage] = useState('');
  const [hostLightLit, setHostLightLit] = useState(false);
  const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false
  );

  const tapTimestamps = useRef<number[]>([]);
  const beatCounterRef = useRef(0);
  const beatDotTimerRef = useRef<number | null>(null);
  const echoTimersRef = useRef<number[]>([]);
  const lastBpmSyncAtRef = useRef(0);
  const lastDragSyncAtRef = useRef(0);
  const lightingRef = useRef(lighting);
  lightingRef.current = lighting;
  const onEmitHostBeatRef = useRef(onEmitHostBeat);
  onEmitHostBeatRef.current = onEmitHostBeat;
  const onUpdateLightingRef = useRef(onUpdateLighting);
  onUpdateLightingRef.current = onUpdateLighting;

  const joinUrl = buildJoinUrl(sessionId, publicAppUrl);
  const isDevPreviewUrl = joinUrl.includes('ais-dev-');

  const baseSelectedColor =
    COLOR_PRESETS.find((c) => c.id === lighting.colorId) ?? {
      id: 'custom',
      name: 'Custom',
      hex: lighting.customHex || '#06B6D4',
    };
  const activeHex = dragCustomHex ?? baseSelectedColor.hex;
  const activeIntensity = dragIntensity ?? lighting.intensity;
  const selectedColor = dragCustomHex
    ? { id: 'custom', name: 'Custom', hex: dragCustomHex, secondaryHex: undefined }
    : baseSelectedColor;

  const selectedTemplate =
    LIGHTING_TEMPLATES.find((t) => t.id === lighting.templateId) ??
    LIGHTING_TEMPLATES[0];

  const connectedParticipants = participants.filter(
    (p) => p.status === 'connected'
  );
  const connectedCount = connectedParticipants.length;

  const clearEchoTimers = () => {
    for (const id of echoTimersRef.current) {
      window.clearTimeout(id);
    }
    echoTimersRef.current = [];
  };

  useEffect(() => {
    microphoneAnalyzer.updateConfig(micSensitivity, 220);
  }, [micSensitivity]);

  useEffect(() => {
    if (!hostTorchArmed || hostTorchStatus !== 'ready') return;
    const shouldLight =
      lighting.status === 'playing' &&
      lighting.torchEnabled !== false &&
      hostLightLit;
    torchController.setTorch(shouldLight);
  }, [
    hostTorchArmed,
    hostTorchStatus,
    lighting.status,
    lighting.torchEnabled,
    hostLightLit,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktopLayout(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };
    const lock = async () => {
      try {
        if (nav.wakeLock) {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // Ignore unsupported wakeLock contexts
      }
    };
    void lock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void lock();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
      cancelCountdownRef.current?.();
      microphoneAnalyzer.stop();
      void torchController.disable();
      clearEchoTimers();
      if (beatDotTimerRef.current !== null) {
        window.clearTimeout(beatDotTimerRef.current);
      }
    };
  }, []);

  const handleToggleAllLed = async () => {
    const nextEnabled = !isTorchEnabled;
    onUpdateLighting({ torchEnabled: nextEnabled });

    if (!nextEnabled) {
      setHostTorchArmed(false);
      setHostTorchStatus('idle');
      setHostTorchMessage('');
      await torchController.disable();
      return;
    }

    setHostTorchStatus('requesting');
    setHostTorchMessage('Enabling camera LED...');
    const res = await torchController.enable();
    setHostTorchStatus(res.status);
    setHostTorchMessage(res.message);
    setHostTorchArmed(res.status === 'ready');
  };

  const throttledUpdateLighting = (patch: Partial<LightingSyncState>) => {
    const now = Date.now();
    if (now - lastDragSyncAtRef.current >= 70) {
      lastDragSyncAtRef.current = now;
      onUpdateLighting(patch);
    }
  };

  const flashBeatDot = () => {
    setBeatDotActive(true);
    if (beatDotTimerRef.current !== null) {
      window.clearTimeout(beatDotTimerRef.current);
    }
    beatDotTimerRef.current = window.setTimeout(() => {
      setBeatDotActive(false);
    }, 150);
  };

  const fireHostBeat = (rhythm: RhythmDivision, bpm: number | null) => {
    if (lightingRef.current.status !== 'playing') return;

    beatCounterRef.current += 1;
    const count = beatCounterRef.current;

    if (rhythm === '2' && count % 2 !== 1) return;
    if (rhythm === '4' && count % 4 !== 1) return;

    setHostBeatTick((t) => t + 1);
    onEmitHostBeatRef.current(bpm);

    if (rhythm === '1/2' || rhythm === '1/4') {
      clearEchoTimers();
      const beatMs = 60000 / (bpm ?? lightingRef.current.bpm ?? 120);
      const subdivisions = rhythm === '1/2' ? 2 : 4;
      const stepMs = beatMs / subdivisions;
      for (let i = 1; i < subdivisions; i++) {
        const timer = window.setTimeout(() => {
          if (lightingRef.current.status !== 'playing') return;
          setHostBeatTick((t) => t + 1);
          onEmitHostBeatRef.current(bpm);
        }, Math.round(stepMs * i));
        echoTimersRef.current.push(timer);
      }
    }
  };

  const handleToggleHostMic = async () => {
    if (micStatus === 'listening' || micStatus === 'requesting') {
      microphoneAnalyzer.stop();
      clearEchoTimers();
      setMicStatus('idle');
      setMicError('');
      setMicLevel(0);
      setDetectedBpm(null);
      setBeatDotActive(false);
      onUpdateLighting({ micSyncActive: false });
      return;
    }

    setMicError('');
    microphoneAnalyzer.updateConfig(micSensitivity, 220);
    await microphoneAnalyzer.start({
      onStatusChange: (status, message) => {
        setMicStatus(status);
        setMicError(message || '');
        const listening = status === 'listening';
        onUpdateLightingRef.current({ micSyncActive: listening });
        if (!listening) {
          setMicLevel(0);
          setBeatDotActive(false);
          clearEchoTimers();
        }
      },
      onFrame: (frame) => {
        setMicLevel(frame.audioLevel);
        setDetectedBpm(frame.estimatedBpm);

        if (
          frame.estimatedBpm &&
          Date.now() - lastBpmSyncAtRef.current > 1500 &&
          Math.abs(frame.estimatedBpm - lightingRef.current.bpm) >= 2
        ) {
          lastBpmSyncAtRef.current = Date.now();
          onUpdateLightingRef.current({ bpm: frame.estimatedBpm });
        }

        if (frame.beatDetected) {
          flashBeatDot();
          fireHostBeat(
            lightingRef.current.rhythm,
            frame.estimatedBpm ?? lightingRef.current.bpm
          );
        }
      },
    });
  };

  const setStatus = (status: PlaybackStatus) => {
    onUpdateLighting({ status });
  };

  const adjustBpm = (delta: number) => {
    const nextBpm = Math.max(60, Math.min(180, lighting.bpm + delta));
    onUpdateLighting({ bpm: nextBpm });
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimestamps.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimestamps.current = recent.slice(-5);

    if (recent.length >= 2) {
      let totalInterval = 0;
      for (let i = 1; i < recent.length; i++) {
        totalInterval += recent[i] - recent[i - 1];
      }
      const avgInterval = totalInterval / (recent.length - 1);
      const calculatedBpm = Math.round(60000 / avgInterval);
      const clampedBpm = Math.max(60, Math.min(180, calculatedBpm));
      onUpdateLighting({ bpm: clampedBpm });
    }
  };

  const handleCopyCode = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(sessionId).catch(() => {});
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleCopyJoinLink = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(joinUrl).catch(() => {});
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1600);
  };

  const toggleGroupMute = (groupId: GroupId | 'all') => {
    if (groupId === 'all') {
      const anyMuted = lighting.mutedGroups.length > 0;
      onUpdateLighting({
        mutedGroups: anyMuted ? [] : ['floor', 'balcony', 'booth'],
      });
      return;
    }

    const isMuted = lighting.mutedGroups.includes(groupId);
    const nextMuted = isMuted
      ? lighting.mutedGroups.filter((g) => g !== groupId)
      : [...lighting.mutedGroups, groupId];
    onUpdateLighting({ mutedGroups: nextMuted });
  };

  const triggerHaptic = (ms = 18) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  };

  const handleResyncBeat = () => {
    const now = syncEngine.getSyncedNow();
    beatCounterRef.current = 0;
    flashBeatDot();
    setHostBeatTick((t) => t + 1);
    triggerHaptic(15);
    onUpdateLighting({
      syncEpoch: now,
      anchorTime: now,
    });
  };

  const handleStartCountdownSync = () => {
    cancelCountdownRef.current?.();
    setCountdownStep(3);
    triggerHaptic(20);
    cancelCountdownRef.current = startHostAcousticCountdown({
      onStep: (step, lockEpochMs) => {
        setCountdownStep(step);
        if (step === 0) {
          const anchor = lockEpochMs ?? syncEngine.getLocalNow();
          syncEngine.lockAirGapAnchor(anchor);
          triggerHaptic(40);
          flashBeatDot();
          setHostBeatTick((t) => t + 1);
          onUpdateLighting({
            status: 'playing',
            cueType: 'countdown',
            syncEpoch: anchor,
            anchorTime: anchor,
          });
          window.setTimeout(() => setCountdownStep(null), 650);
        } else {
          triggerHaptic(16);
        }
      },
    });
  };

  const handleApplyScenePreset = (presetId: ScenePresetId) => {
    const now = syncEngine.getSyncedNow();
    triggerHaptic(16);
    if (presetId === 'countdown') {
      handleStartCountdownSync();
      return;
    }
    if (presetId === 'solid_drop') {
      onUpdateLighting({
        status: 'playing',
        lightCategory: 'color',
        templateId: 'color-wash',
        flashEnabled: false,
        strobeBoost: 0,
        cueType: 'solid_drop',
        anchorTime: now,
        syncEpoch: now,
      });
      return;
    }
    if (presetId === 'bpm_pulse') {
      onUpdateLighting({
        status: 'playing',
        lightCategory: 'color',
        templateId: 'strobe-pulse',
        flashEnabled: true,
        strobeBoost: 0,
        cueType: 'bpm_pulse',
        anchorTime: now,
        syncEpoch: now,
      });
      return;
    }
    if (presetId === 'strobe_burst') {
      onUpdateLighting({
        status: 'playing',
        lightCategory: 'color',
        templateId: 'strobe-pulse',
        flashEnabled: true,
        strobeBoost: 75,
        cueType: 'strobe_burst',
        anchorTime: now,
        syncEpoch: now,
      });
      return;
    }
    if (presetId === 'crowd_wave') {
      onUpdateLighting({
        status: 'playing',
        lightCategory: 'color',
        templateId: 'wave-sweep',
        flashEnabled: true,
        strobeBoost: 0,
        waveSpanMs: lighting.waveSpanMs && lighting.waveSpanMs > 0 ? lighting.waveSpanMs : 480,
        cueType: 'crowd_wave',
        anchorTime: now,
        syncEpoch: now,
      });
    }
  };

  const handleGenerateP2POffer = async () => {
    if (!p2pHostManager) return;
    setP2pPairingBusy(true);
    setP2pPairingStatus('Gathering local hotspot ICE...');
    try {
      const token = await p2pHostManager.createGuestOfferToken();
      setP2pOfferToken(token);
      setP2pPairingStatus('Guest scans this Offer QR, then you scan their Answer QR.');
    } catch (err) {
      setP2pPairingStatus(
        err instanceof Error ? err.message : 'Failed to create Hotspot Offer.'
      );
    } finally {
      setP2pPairingBusy(false);
    }
  };

  const handleAcceptP2PAnswer = async (rawToken: string) => {
    if (!p2pHostManager) return;
    const trimmed = rawToken.trim();
    if (!trimmed) return;
    setP2pPairingBusy(true);
    setP2pPairingStatus('Linking guest over Wi-Fi Hotspot...');
    try {
      await p2pHostManager.acceptGuestAnswerToken(trimmed);
      setP2pAnswerInput('');
      setP2pScannerOpen(false);
      setP2pOfferToken('');
      setP2pPairingStatus('Guest paired over Local Hotspot P2P!');
      triggerHaptic(30);
    } catch (err) {
      setP2pPairingStatus(
        err instanceof Error ? err.message : 'Invalid Guest Answer QR.'
      );
    } finally {
      setP2pPairingBusy(false);
    }
  };

  const isBlackout = lighting.status === 'blackout';
  const isPlaying = lighting.status === 'playing';
  const isMicListening = micStatus === 'listening';
  const activeCategory: LightCategory =
    lighting.lightCategory === 'rgb'
      ? 'rgb'
      : lighting.lightCategory === 'gradient' ||
        selectedTemplate.pattern === 'gradient'
      ? 'gradient'
      : 'color';
  const isGradientMode = activeCategory === 'gradient';
  const isRgbMode = activeCategory === 'rgb';
  const activeRgbMode: RgbMode = lighting.rgbMode ?? 'flashy';

  if (selectedTemplate.pattern !== 'gradient') {
    lastColorTemplateIdRef.current = selectedTemplate.id;
  }

  const isFlashEnabled = lighting.flashEnabled !== false;
  const isTorchEnabled = lighting.torchEnabled === true;
  const activeFlashDurationMs = dragFlashMs ?? lighting.flashDurationMs;
  const activeHueShift = dragHueShift ?? lighting.hueShift ?? 0;
  const activeColorBehavior: ColorBehavior = lighting.colorBehavior ?? 'sharp';
  const activeGradientStyle: GradientStyle = lighting.gradientStyle ?? 'linear';
  const activeGradientDirection: GradientDirection =
    lighting.gradientDirection ?? 'forward';
  const activeGradientBehavior: GradientBehavior =
    lighting.gradientBehavior ?? 'glide';
  const baseGradientColors =
    lighting.gradientColors && lighting.gradientColors.length >= 2
      ? lighting.gradientColors
      : ['#06B6D4', '#8B5CF6', '#EC4899'];
  const activeGradientColors = dragGradientColors ?? baseGradientColors;
  const safeSelectedStopIndex = Math.max(
    0,
    Math.min(selectedStopIndex, activeGradientColors.length - 1)
  );

  const commitFlashDuration = () => {
    const finalVal = dragFlashMsRef.current;
    if (finalVal === null) return;
    dragFlashMsRef.current = null;
    setDragFlashMs(null);
    onUpdateLighting({ flashDurationMs: finalVal });
  };

  const handleSelectCategory = (category: LightCategory) => {
    setCreatingTemplate(false);
    if (category === 'rgb') {
      onUpdateLighting({
        lightCategory: 'rgb',
        rgbMode: activeRgbMode,
      });
    } else if (category === 'gradient') {
      onUpdateLighting({
        lightCategory: 'gradient',
        templateId: 'neon-gradient',
      });
    } else {
      onUpdateLighting({
        lightCategory: 'color',
        templateId: lastColorTemplateIdRef.current || 'strobe-pulse',
      });
    }
  };

  const areGradientColorsEqual = (a: string[], b: string[]) =>
    a.length === b.length &&
    a.every((color, idx) => color.toUpperCase() === b[idx]?.toUpperCase());

  const handleApplyGradientTemplate = (tpl: LightPresetTemplate) => {
    setActiveTemplateId(tpl.id);
    setSelectedStopIndex(0);
    onUpdateLighting({
      lightCategory: 'gradient',
      templateId: 'neon-gradient',
      gradientColors: tpl.gradientColors
        ? [...tpl.gradientColors]
        : ['#06B6D4', '#8B5CF6', '#EC4899'],
    });
  };

  const handleSaveCustomGradientTemplate = () => {
    const trimmed = newTemplateName.trim();
    const name = trimmed || `Gradient ${customTemplates.length + 1}`;
    const newTpl: LightPresetTemplate = {
      id: `custom_${Date.now()}`,
      category: 'gradient',
      name: name.slice(0, 24),
      isCustom: true,
      templateId: 'neon-gradient',
      gradientColors: [...activeGradientColors],
    };

    const next = [...customTemplates, newTpl];
    setCustomTemplates(next);
    saveCustomTemplates(next);
    setActiveTemplateId(newTpl.id);
    setCreatingTemplate(false);
    setNewTemplateName('');
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const next = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(next);
    saveCustomTemplates(next);
    if (activeTemplateId === id) {
      setActiveTemplateId(null);
    }
  };

  const handleAddGradientStopColor = (hex: string) => {
    if (activeGradientColors.length >= 5) return;
    const next = [...activeGradientColors, hex.toUpperCase()];
    setSelectedStopIndex(next.length - 1);
    onUpdateLighting({ gradientColors: next });
  };

  const handleRemoveGradientStop = (index: number) => {
    if (activeGradientColors.length <= 2) return;
    const next = activeGradientColors.filter((_, idx) => idx !== index);
    setSelectedStopIndex((prev) => Math.max(0, Math.min(prev, next.length - 1)));
    onUpdateLighting({ gradientColors: next });
  };

  const visibleGradientTemplates = [
    ...GRADIENT_PRESET_TEMPLATES,
    ...customTemplates,
  ];

  const activeStrobeBoost =
    localStrobeBoost > 0 ? localStrobeBoost : lighting.strobeBoost ?? 0;
  const strobeHzLabel =
    activeStrobeBoost > 0
      ? `${(3.5 + (activeStrobeBoost / 100) * 16.5).toFixed(0)} Hz`
      : `${lighting.bpm} BPM`;

  // Average room half-RTT (±ms) telemetry across connected Guests
  const rttSamples = connectedParticipants
    .map((p) => p.rttMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgRoomAccuracyMs =
    rttSamples.length > 0
      ? Math.max(
          1,
          Math.round(
            rttSamples.reduce((sum, v) => sum + v, 0) / rttSamples.length / 2
          )
        )
      : null;

  const tierBadge =
    connectionTier === 'local_p2p'
      ? {
          label: 'LOCAL HOTSPOT P2P',
          cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
        }
      : connectionTier === 'offline_airgap'
      ? {
          label: 'OFFLINE AIR-GAP',
          cls: 'bg-fuchsia-500/15 border-fuchsia-400/35 text-fuchsia-200',
        }
      : {
          label: 'ONLINE RELAY',
          cls: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
        };

  const airGapPresetToken = encodeAirGapPresetToken({
    v: 1,
    showName: lighting.showName,
    templateId: lighting.templateId,
    colorId: lighting.colorId,
    customHex: lighting.customHex,
    bpm: lighting.bpm,
    rhythm: lighting.rhythm,
    intensity: lighting.intensity,
  });

  const activeQrValue =
    connectionTier === 'local_p2p' && p2pOfferToken
      ? p2pOfferToken
      : connectionTier === 'offline_airgap'
      ? airGapPresetToken
      : joinUrl;

  const activeAnchorTime =
    lighting.anchorTime ?? lighting.syncEpoch ?? lighting.updatedAt;
  const activeWaveSpanMs = lighting.waveSpanMs ?? 450;
  const activeLeadTimeMs = lighting.leadTimeMs ?? 150;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#06060B] text-slate-100 pb-safe">
      {/* Compact Console Header */}
      <header className="sticky top-0 z-40 pt-safe border-b border-white/10 bg-[#080912]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-12 px-2.5 sm:px-4 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setConfirmClose(true)}
              className="min-h-[34px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold whitespace-nowrap shrink-0"
            >
              End
            </button>
            <div className="min-w-0 flex items-center gap-1.5">
              <h1 className="font-display text-xs sm:text-sm font-bold text-white truncate max-w-[92px] sm:max-w-none">
                {lighting.showName}
              </h1>
              <span
                className={`hidden md:inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold tracking-wider uppercase shrink-0 ${tierBadge.cls}`}
              >
                {tierBadge.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`md:hidden inline-flex items-center px-1.5 py-1 rounded-md border text-[9px] font-mono font-bold uppercase ${tierBadge.cls}`}
              title={tierBadge.label}
            >
              {connectionTier === 'local_p2p'
                ? 'P2P'
                : connectionTier === 'offline_airgap'
                ? 'AIR'
                : 'LIVE'}
            </span>

            <span
              className="inline-flex items-center px-1.5 py-1 rounded-md bg-white/5 border border-white/10 text-[10px] font-mono font-bold text-emerald-300 tabular-nums"
              title="Average synced guest accuracy"
            >
              {connectionTier === 'offline_airgap'
                ? '0-DATA'
                : avgRoomAccuracyMs !== null
                ? `±${avgRoomAccuracyMs}ms`
                : '±0ms'}
            </span>

            <button
              type="button"
              onClick={() => setQrOpen((prev) => !prev)}
              aria-expanded={qrOpen}
              aria-label={qrOpen ? 'Close QR Section' : 'Open QR Section'}
              className={`min-h-[34px] px-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${
                qrOpen
                  ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                  : 'bg-[#111423] hover:bg-[#191E33] border-white/12 text-slate-200'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 text-fuchsia-400" />
              <span className="font-mono tabular-nums">{connectedCount}</span>
              {qrOpen ? (
                <ChevronUp className="w-3 h-3 text-fuchsia-300" />
              ) : (
                <ChevronDown className="w-3 h-3 text-slate-400" />
              )}
            </button>

            <span
              className={`inline-flex items-center gap-1 text-xs font-mono px-1 ${
                connectionTier === 'offline_airgap' ||
                connectionState === 'connected'
                  ? 'text-emerald-400'
                  : connectionState === 'error' ||
                    connectionState === 'disconnected'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
              title={connectionState === 'connected' ? 'Live' : 'Offline'}
            >
              {connectionTier === 'offline_airgap' ? (
                <Volume2 className="w-3.5 h-3.5 text-fuchsia-300" />
              ) : connectionState === 'connected' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
            </span>

            <button
              type="button"
              onClick={onPreviewAudience}
              aria-label="Guest Preview"
              className="min-h-[34px] px-2 rounded-lg border border-white/12 bg-[#111423] hover:bg-[#191E33] text-slate-200 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Guest</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="min-h-[34px] min-w-[34px] rounded-lg border border-white/12 bg-[#111423] hover:bg-[#191E33] text-slate-300 inline-flex items-center justify-center shrink-0"
            >
              <Settings className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          </div>
        </div>
      </header>

      {connectionTier === 'online_relay' &&
        (connectionState === 'reconnecting' ||
          connectionState === 'disconnected' ||
          connectionState === 'error') && (
          <div className="bg-rose-950/70 border-b border-rose-500/30 px-3 py-1.5">
            <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 text-xs">
              <span className="text-rose-200 truncate">
                {connectionError || 'Reconnecting...'}
              </span>
              <button
                type="button"
                onClick={onReconnect}
                className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold shrink-0"
              >
                Retry
              </button>
            </div>
          </div>
        )}

      {/* Compact Mobile Docked Preview (Always docked under header on mobile) */}
      <div
        className="lg:hidden sticky z-30 bg-[#06060B]/95 backdrop-blur-md border-b border-white/10 px-3 py-1.5"
        style={{ top: 'calc(3rem + env(safe-area-inset-top, 0px))' }}
      >
        <LightOutputPreview
          active={isPlaying}
          reactiveOnly={lighting.micSyncActive}
          blackout={isBlackout}
          colorHex={selectedColor.hex}
          secondaryHex={selectedColor.secondaryHex}
          lightCategory={activeCategory}
          rgbMode={activeRgbMode}
          templatePattern={isGradientMode ? 'gradient' : selectedTemplate.pattern}
          colorBehavior={activeColorBehavior}
          hueShift={activeHueShift}
          bpm={lighting.bpm}
          rhythm={lighting.rhythm}
          flashDurationMs={lighting.flashDurationMs}
          flashEnabled={isFlashEnabled}
          intensity={activeIntensity}
          strobeBoost={activeStrobeBoost}
          syncEpoch={lighting.syncEpoch}
          anchorTime={activeAnchorTime}
          zoneCoord={0}
          waveSpanMs={activeWaveSpanMs}
          gradientStyle={activeGradientStyle}
          gradientDirection={activeGradientDirection}
          gradientBehavior={activeGradientBehavior}
          gradientColors={activeGradientColors}
          manualBeatTick={hostBeatTick}
          dockedBar
          allowFullscreen
          onLitChange={isDesktopLayout ? undefined : setHostLightLit}
          onTogglePlay={() => setStatus(isPlaying ? 'blackout' : 'playing')}
        />
      </div>

      <main className="relative z-0 flex-1 max-w-6xl w-full mx-auto px-3 sm:px-4 py-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Desktop Docked Preview Column */}
          <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-[calc(4rem+env(safe-area-inset-top,0px))] space-y-3">
            <section className="rounded-2xl bg-[#0C0E16] border border-white/10 p-3">
              <LightOutputPreview
                active={isPlaying}
                reactiveOnly={lighting.micSyncActive}
                blackout={isBlackout}
                colorHex={selectedColor.hex}
                secondaryHex={selectedColor.secondaryHex}
                lightCategory={activeCategory}
                rgbMode={activeRgbMode}
                templatePattern={isGradientMode ? 'gradient' : selectedTemplate.pattern}
                colorBehavior={activeColorBehavior}
                hueShift={activeHueShift}
                bpm={lighting.bpm}
                rhythm={lighting.rhythm}
                flashDurationMs={lighting.flashDurationMs}
                flashEnabled={isFlashEnabled}
                intensity={activeIntensity}
                strobeBoost={activeStrobeBoost}
                syncEpoch={lighting.syncEpoch}
                anchorTime={activeAnchorTime}
                zoneCoord={0}
                waveSpanMs={activeWaveSpanMs}
                gradientStyle={activeGradientStyle}
                gradientDirection={activeGradientDirection}
                gradientBehavior={activeGradientBehavior}
                gradientColors={activeGradientColors}
                manualBeatTick={hostBeatTick}
                tall
                allowFullscreen
                onLitChange={isDesktopLayout ? setHostLightLit : undefined}
                onTogglePlay={() => setStatus(isPlaying ? 'blackout' : 'playing')}
              />
            </section>
          </aside>

          {/* Main Control Column */}
          <div className="lg:col-span-7 space-y-3">
            {/* Compact Mobile View Switcher (Controls vs Zones & Devices) */}
            <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0C0E16] border border-white/10">
              <button
                type="button"
                onClick={() => setMobileSection('deck')}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                  mobileSection === 'deck'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Light Deck
              </button>
              <button
                type="button"
                onClick={() => setMobileSection('crew')}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                  mobileSection === 'crew'
                    ? 'bg-fuchsia-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Zones &amp; Devices ({connectedCount})
              </button>
            </div>

            {/* Toggleable QR Join / Pairing Section */}
            {qrOpen && (
              <section className="rounded-2xl bg-[#0D0F19] border border-fuchsia-500/30 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-white inline-flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-fuchsia-400" />
                    <span>
                      {connectionTier === 'local_p2p'
                        ? 'Hotspot P2P Pairing'
                        : connectionTier === 'offline_airgap'
                        ? 'Offline Air-Gap Sync'
                        : 'Room QR & Code'}
                    </span>
                  </h2>
                  <div className="flex items-center gap-1.5">
                    {connectionTier === 'online_relay' && (
                      <button
                        type="button"
                        onClick={handleCopyJoinLink}
                        className="min-h-[36px] px-2.5 rounded-xl bg-[#141726] hover:bg-[#1C2136] border border-white/15 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Link</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setQrExpanded(true)}
                      aria-label="Expand QR"
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-[#141726] hover:bg-[#1C2136] border border-white/15 text-slate-200 flex items-center justify-center"
                    >
                      <Maximize2 className="w-4 h-4 text-fuchsia-300" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrOpen(false)}
                      aria-label="Close QR"
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-[#141726] hover:bg-[#1C2136] border border-white/15 text-slate-400 hover:text-white flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {connectionTier === 'local_p2p' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGenerateP2POffer()}
                        disabled={p2pPairingBusy}
                        className="min-h-[42px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        {p2pPairingBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <QrCode className="w-3.5 h-3.5" />
                        )}
                        <span>1. Guest Offer QR</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setP2pScannerOpen((p) => !p)}
                        className="min-h-[42px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ScanLine className="w-3.5 h-3.5" />
                        <span>2. Scan Answer QR</span>
                      </button>
                    </div>

                    {p2pOfferToken && (
                      <div className="flex items-center gap-3 pt-1">
                        <QrCodeMatrix
                          value={p2pOfferToken}
                          size={128}
                          label="Host P2P Offer QR"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-[11px] font-semibold text-amber-200">
                            Guest opens Join &rarr; Hotspot P2P and scans this Offer QR.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(p2pOfferToken).catch(() => {});
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#141726] border border-white/15 text-[11px] font-mono text-cyan-300"
                          >
                            Copy Offer Token
                          </button>
                        </div>
                      </div>
                    )}

                    {p2pScannerOpen && (
                      <QrCameraScanner
                        onScan={(raw) => void handleAcceptP2PAnswer(raw)}
                        onClose={() => setP2pScannerOpen(false)}
                      />
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={p2pAnswerInput}
                        onChange={(e) => setP2pAnswerInput(e.target.value)}
                        placeholder="Or paste Guest LMRP2P Answer..."
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#07080F] border border-white/15 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAcceptP2PAnswer(p2pAnswerInput)}
                        disabled={p2pPairingBusy || !p2pAnswerInput.trim()}
                        className="h-10 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 text-xs font-bold shrink-0"
                      >
                        Pair
                      </button>
                    </div>

                    {p2pPairingStatus && (
                      <p className="text-[11px] font-medium text-cyan-200">
                        {p2pPairingStatus}
                      </p>
                    )}
                  </div>
                ) : connectionTier === 'offline_airgap' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3.5">
                      <QrCodeMatrix
                        value={airGapPresetToken}
                        size={112}
                        label="Offline Air-Gap Preset QR"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-xs text-slate-300 leading-snug">
                          Guests scan this offline QR to match{' '}
                          <span className="font-mono text-cyan-300 font-bold">
                            {lighting.bpm} BPM
                          </span>{' '}
                          with zero data, then lock via acoustic chirp:
                        </p>
                        <button
                          type="button"
                          onClick={handleStartCountdownSync}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-gradient-to-r from-fuchsia-400 to-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                        >
                          <Volume2 className="w-4 h-4" />
                          <span>3-2-1 Acoustic &amp; Flash Sync</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <QrCodeMatrix
                      value={joinUrl}
                      size={112}
                      label={`Join QR for ${sessionId}`}
                    />

                    <div className="min-w-0 flex-1 space-y-2.5">
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[40px] px-2.5 -ml-2 rounded-xl hover:bg-white/5 inline-flex items-center gap-2 font-mono text-sm sm:text-base font-extrabold tracking-wider text-cyan-300 max-w-full"
                      >
                        <span className="truncate">{sessionId}</span>
                        {copiedCode ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>

                      <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          Guests
                        </span>
                        <span className="font-mono tabular-nums text-lg font-extrabold text-white inline-flex items-center gap-2">
                          <Users className="w-4 h-4 text-fuchsia-400" />
                          {connectedCount}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {connectionTier === 'online_relay' && isDevPreviewUrl && (
                  <p className="text-[11px] text-amber-300/90 leading-snug pt-1.5 border-t border-white/10">
                    Preview URL (`ais-dev`). Deploy publicly for guest phone QR scans.
                  </p>
                )}
              </section>
            )}

            {/* Quick Scene Presets + Hold-to-Trigger Strobe/Blackout Strip */}
            <div className={mobileSection === 'deck' ? 'space-y-2.5' : 'hidden lg:block space-y-2.5'}>
              <section className="rounded-2xl bg-[#0C0E16] border border-white/10 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Scene Cues · {activeLeadTimeMs}ms Buffer
                  </span>
                  {countdownStep !== null && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono text-xs font-extrabold animate-pulse">
                      SYNC {countdownStep === 0 ? 'LOCK!' : countdownStep}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'solid_drop', label: 'Solid' },
                      { id: 'bpm_pulse', label: 'Pulse' },
                      { id: 'strobe_burst', label: 'Strobe' },
                      { id: 'crowd_wave', label: 'Wave' },
                      { id: 'countdown', label: '3-2-1' },
                    ] as { id: ScenePresetId; label: string }[]
                  ).map((cue) => {
                    const active = lighting.cueType === cue.id;
                    return (
                      <button
                        key={cue.id}
                        type="button"
                        onClick={() => handleApplyScenePreset(cue.id)}
                        className={`min-h-[38px] px-1 rounded-xl text-[11px] font-bold border transition-all ${
                          cue.id === 'countdown'
                            ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200'
                            : active
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_12px_-3px_rgba(34,211,238,0.6)]'
                            : 'bg-[#141726] hover:bg-[#1B2034] border-white/10 text-slate-200'
                        }`}
                      >
                        {cue.label}
                      </button>
                    );
                  })}
                </div>

                {/* Haptic Hold-to-Trigger Momentary Strobe & Blackout */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onPointerDown={() => {
                      triggerHaptic(22);
                      preHoldStatusRef.current = lighting.status;
                      setHoldStrobeActive(true);
                      setLocalStrobeBoost(88);
                      onUpdateLighting({
                        status: 'playing',
                        flashEnabled: true,
                        strobeBoost: 88,
                      });
                    }}
                    onPointerUp={() => {
                      if (!holdStrobeActive) return;
                      setHoldStrobeActive(false);
                      setLocalStrobeBoost(0);
                      onUpdateLighting({
                        status: preHoldStatusRef.current,
                        strobeBoost: 0,
                      });
                    }}
                    onPointerCancel={() => {
                      if (!holdStrobeActive) return;
                      setHoldStrobeActive(false);
                      setLocalStrobeBoost(0);
                      onUpdateLighting({
                        status: preHoldStatusRef.current,
                        strobeBoost: 0,
                      });
                    }}
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 select-none transition-all ${
                      holdStrobeActive
                        ? 'bg-fuchsia-400 text-slate-950 border-white shadow-[0_0_20px_rgba(232,121,249,0.7)]'
                        : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border-fuchsia-400/40 text-fuchsia-200'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Hold Strobe</span>
                  </button>

                  <button
                    type="button"
                    onPointerDown={() => {
                      triggerHaptic(22);
                      preHoldStatusRef.current = lighting.status;
                      setHoldBlackoutActive(true);
                      onUpdateLighting({ status: 'blackout' });
                    }}
                    onPointerUp={() => {
                      if (!holdBlackoutActive) return;
                      setHoldBlackoutActive(false);
                      onUpdateLighting({
                        status:
                          preHoldStatusRef.current === 'blackout'
                            ? 'playing'
                            : preHoldStatusRef.current,
                      });
                    }}
                    onPointerCancel={() => {
                      if (!holdBlackoutActive) return;
                      setHoldBlackoutActive(false);
                      onUpdateLighting({
                        status:
                          preHoldStatusRef.current === 'blackout'
                            ? 'playing'
                            : preHoldStatusRef.current,
                      });
                    }}
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 select-none transition-all ${
                      holdBlackoutActive || isBlackout
                        ? 'bg-rose-500 text-white border-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.5)]'
                        : 'bg-[#141726] hover:bg-[#1C2136] border-white/15 text-slate-200'
                    }`}
                  >
                    <span>{holdBlackoutActive ? 'BLACKOUT ACTIVE' : 'Hold Blackout'}</span>
                  </button>
                </div>
              </section>
            </div>

            {/* Light Deck (visible on mobile 'deck' tab and always on desktop) */}
            <div className={mobileSection === 'deck' ? 'space-y-3' : 'hidden lg:block space-y-3'}>
            {/* 1 & 2. Beat/Rhythm Section (Left) + Brightness/Strobe Vertical Faders (Right) */}
            <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-stretch">
              {/* Left: Unified Beat & Rhythm (or Gradient Speed) Section */}
              <section className="col-span-7 rounded-2xl bg-[#0C0E16] border border-white/10 p-2.5 sm:p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="font-display text-sm font-bold text-white truncate">
                      {isGradientMode ? 'Speed' : 'Beat'}
                    </h2>
                    {isGradientMode && (
                      <span className="hidden sm:inline text-[10px] font-mono font-bold text-fuchsia-300 uppercase">
                        Flow
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleResyncBeat}
                    aria-label="Resync light to beat"
                    className="min-h-[38px] px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-95 border border-emerald-400/45 text-emerald-300 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Resync</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleHostMic}
                    disabled={micStatus === 'requesting'}
                    className={`min-h-[38px] sm:min-h-[42px] px-2 rounded-xl border text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                      isMicListening
                        ? 'bg-gradient-to-r from-fuchsia-400 to-amber-300 text-slate-950 border-fuchsia-300 shadow-[0_0_18px_-4px_rgba(232,121,249,0.65)]'
                        : 'bg-[#141726] hover:bg-[#1D2236] text-fuchsia-300 border-fuchsia-400/40'
                    }`}
                  >
                    {micStatus === 'requesting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isMicListening ? (
                      <Mic className="w-3.5 h-3.5" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5" />
                    )}
                    <span>{isMicListening ? 'Mic ON' : 'Mic'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTapTempo}
                    className="min-h-[38px] sm:min-h-[42px] px-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 active:scale-95 border border-cyan-400/45 text-cyan-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center whitespace-nowrap transition-all"
                  >
                    Tap BPM
                  </button>
                </div>

                {(isMicListening || micError) && (
                  <div className="rounded-2xl bg-[#07080F] border border-fuchsia-500/30 p-2.5 space-y-2">
                    {micError ? (
                      <p className="text-[11px] text-rose-300">{micError}</p>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-fuchsia-300">
                            <span
                              className={`w-2 h-2 rounded-full transition-colors ${
                                beatDotActive
                                  ? 'bg-fuchsia-400 shadow-[0_0_10px_#e879f9]'
                                  : 'bg-slate-600'
                              }`}
                            />
                            {detectedBpm ? `${detectedBpm} BPM` : 'Listening'}
                          </span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {micLevel}%
                          </span>
                        </div>

                        <div className="h-2 rounded-full bg-[#151828] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-400 to-fuchsia-400 transition-all duration-75"
                            style={{ width: `${micLevel}%` }}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                            Sens
                          </span>
                          <input
                            type="range"
                            min={20}
                            max={98}
                            value={micSensitivity}
                            onChange={(e) =>
                              setMicSensitivity(Number(e.target.value))
                            }
                            aria-label="Host Mic Sensitivity"
                            className="flex-1 console-slider"
                          />
                          <span className="font-mono text-[10px] font-bold text-fuchsia-300 w-7 text-right">
                            {micSensitivity}%
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-1.5 rounded-2xl bg-[#07080F] border border-white/10 p-1.5 sm:p-2">
                  <button
                    type="button"
                    onClick={() => adjustBpm(-1)}
                    aria-label="Decrease BPM"
                    className="min-h-[42px] min-w-[38px] sm:min-w-[44px] rounded-xl bg-[#141726] hover:bg-[#1D2236] border border-white/15 text-slate-200 flex items-center justify-center shrink-0"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <div className="text-center min-w-0">
                    <span className="font-mono tabular-nums text-xl sm:text-3xl font-extrabold text-white">
                      {lighting.bpm}
                    </span>
                    <span className="ml-1 font-mono text-[10px] sm:text-xs text-cyan-400">
                      BPM
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustBpm(1)}
                    aria-label="Increase BPM"
                    className="min-h-[42px] min-w-[38px] sm:min-w-[44px] rounded-xl bg-[#141726] hover:bg-[#1D2236] border border-white/15 text-slate-200 flex items-center justify-center shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="range"
                  min={60}
                  max={180}
                  value={lighting.bpm}
                  onChange={(e) =>
                    onUpdateLighting({ bpm: Number(e.target.value) })
                  }
                  aria-label="BPM Slider"
                  className="w-full console-slider"
                />

                {/* Rhythm / Flow Rate merged into Beat/Speed section */}
                <div className="pt-2.5 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">
                      {isGradientMode ? 'Flow Rate' : 'Rhythm'}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-cyan-300">
                      {lighting.rhythm === '1' ? '1x' : lighting.rhythm}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
                    {RHYTHM_DIVISIONS.map((div) => {
                      const active = lighting.rhythm === div.value;
                      return (
                        <button
                          key={div.value}
                          type="button"
                          onClick={() =>
                            onUpdateLighting({ rhythm: div.value })
                          }
                          className={`min-h-[40px] sm:min-h-[44px] rounded-xl font-mono text-[11px] sm:text-xs font-bold border transition-all ${
                            active
                              ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_14px_-4px_rgba(34,211,238,0.6)]'
                              : 'bg-[#141726] hover:bg-[#1B2034] text-slate-300 border-white/10'
                          }`}
                        >
                          {div.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Right: Vertical Brightness & Strobe Sliders */}
              <section className="col-span-5 rounded-2xl bg-[#0C0E16] border border-white/10 p-2.5 sm:p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-1">
                  <h2 className="font-display text-xs sm:text-sm font-bold text-white">
                    Output
                  </h2>
                  <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
                    {isRgbMode && activeRgbMode === 'smooth'
                      ? activeStrobeBoost > 0
                        ? 'Release -> Beat'
                        : 'Hue Speed'
                      : activeStrobeBoost > 0
                      ? 'Release -> Sync'
                      : 'Hold Strobe'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:gap-3 flex-1">
                  <VerticalFader
                    label="Bright"
                    value={activeIntensity}
                    min={0}
                    max={100}
                    unitLabel={`${activeIntensity}%`}
                    accent="cyan"
                    icon={<Sun className="w-3.5 h-3.5 text-cyan-400" />}
                    onChange={(val) => {
                      dragIntensityRef.current = val;
                      setDragIntensity(val);
                      throttledUpdateLighting({ intensity: val });
                    }}
                    onRelease={() => {
                      const finalVal =
                        dragIntensityRef.current ??
                        lightingRef.current.intensity;
                      dragIntensityRef.current = null;
                      setDragIntensity(null);
                      onUpdateLighting({ intensity: finalVal });
                    }}
                  />

                  <VerticalFader
                    label="Strobe"
                    value={activeStrobeBoost}
                    min={0}
                    max={100}
                    unitLabel={
                      activeStrobeBoost > 0
                        ? isRgbMode && activeRgbMode === 'smooth'
                          ? `${(1 + (activeStrobeBoost / 100) * 7).toFixed(1)}x`
                          : strobeHzLabel
                        : 'SYNC'
                    }
                    accent="fuchsia"
                    momentary
                    icon={<Zap className="w-3.5 h-3.5 text-fuchsia-400" />}
                    onChange={(val) => {
                      setLocalStrobeBoost(val);
                      throttledUpdateLighting({ strobeBoost: val });
                    }}
                    onRelease={() => {
                      setLocalStrobeBoost(0);
                      onUpdateLighting({ strobeBoost: 0 });
                    }}
                  />
                </div>
              </section>
            </div>

            {/* 2.5 Flash Width (calculated on release) + Flash & LED Toggles */}
            <section className="rounded-2xl bg-[#0C0E16] border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="master-flash-duration"
                  className="font-display text-sm font-bold text-white"
                >
                  Flash Width
                </label>
                <span
                  className={`font-mono tabular-nums text-sm font-extrabold ${
                    isFlashEnabled ? 'text-fuchsia-300' : 'text-slate-400'
                  }`}
                >
                  {isFlashEnabled ? `${activeFlashDurationMs} ms` : 'Steady'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  id="master-flash-duration"
                  type="range"
                  min={40}
                  max={500}
                  step={10}
                  disabled={!isFlashEnabled}
                  value={activeFlashDurationMs}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    dragFlashMsRef.current = val;
                    setDragFlashMs(val);
                  }}
                  onPointerUp={commitFlashDuration}
                  onPointerCancel={commitFlashDuration}
                  onTouchEnd={commitFlashDuration}
                  onMouseUp={commitFlashDuration}
                  onKeyUp={commitFlashDuration}
                  onBlur={commitFlashDuration}
                  className={`flex-1 min-w-[140px] console-slider transition-opacity ${
                    isFlashEnabled
                      ? 'opacity-100'
                      : 'opacity-40 cursor-not-allowed'
                  }`}
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateLighting({ flashEnabled: !isFlashEnabled })
                    }
                    aria-pressed={isFlashEnabled}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-all ${
                      isFlashEnabled
                        ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200 shadow-[0_0_14px_-4px_rgba(232,121,249,0.55)]'
                        : 'bg-[#141726] border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{isFlashEnabled ? 'Flash ON' : 'Flash OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleAllLed()}
                    disabled={hostTorchStatus === 'requesting'}
                    aria-pressed={isTorchEnabled}
                    title="Toggle camera LED flashlight across all devices"
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-all ${
                      isTorchEnabled
                        ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_16px_-4px_rgba(34,211,238,0.65)]'
                        : 'bg-[#141726] border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {hostTorchStatus === 'requesting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Flashlight className="w-3.5 h-3.5" />
                    )}
                    <span>{isTorchEnabled ? 'LED ON' : 'LED OFF'}</span>
                  </button>
                </div>
              </div>
              {hostTorchMessage && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug">
                  <p
                    className={
                      hostTorchStatus === 'ready'
                        ? 'text-emerald-300'
                        : hostTorchStatus === 'requesting'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                    }
                  >
                    {hostTorchMessage}
                  </p>
                  {hostTorchStatus === 'denied' && isInsideIframe() && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-cyan-300 underline shrink-0"
                    >
                      Open direct tab
                    </a>
                  )}
                </div>
              )}
            </section>

            {/* 3. Categorized Color | Gradient | RGB Deck */}
            <section className="rounded-2xl bg-[#0C0E16] border border-white/10 p-3 sm:p-4 space-y-3">
              {/* Top Category Switcher: Color | Gradient | RGB */}
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 p-1 rounded-2xl bg-[#07080F] border border-white/10">
                <button
                  type="button"
                  onClick={() => handleSelectCategory('color')}
                  className={`min-h-[46px] rounded-xl font-display text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                    activeCategory === 'color'
                      ? 'bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 shadow-[0_0_18px_-4px_rgba(34,211,238,0.65)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Palette className="w-4 h-4" />
                  <span>Color</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectCategory('gradient')}
                  className={`min-h-[46px] rounded-xl font-display text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                    activeCategory === 'gradient'
                      ? 'bg-gradient-to-r from-fuchsia-400 via-violet-400 to-cyan-400 text-slate-950 shadow-[0_0_18px_-4px_rgba(232,121,249,0.65)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Gradient</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectCategory('rgb')}
                  className={`min-h-[46px] rounded-xl font-display text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                    activeCategory === 'rgb'
                      ? 'bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 text-slate-950 shadow-[0_0_18px_-4px_rgba(251,191,36,0.65)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  <span>RGB</span>
                </button>
              </div>

              {activeCategory === 'color' && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    {/* Pure Solid Color Swatches (no gradients, no names) */}
                    <div className="sm:col-span-7 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-300">
                          Color Swatches
                        </span>
                        <span className="text-xs font-mono tabular-nums font-bold text-cyan-300">
                          {activeHex.toUpperCase()}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {COLOR_PRESETS.map((preset) => {
                          const active =
                            lighting.colorId === preset.id ||
                            activeHex.toUpperCase() === preset.hex.toUpperCase();
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-label={preset.name}
                              onClick={() => {
                                setActiveTemplateId(null);
                                onUpdateLighting({
                                  lightCategory: 'color',
                                  colorId: preset.id,
                                  customHex: preset.hex,
                                });
                              }}
                              className={`h-11 rounded-2xl border-2 transition-all ${
                                active
                                  ? 'border-white scale-[1.03] shadow-[0_0_14px_-2px_rgba(255,255,255,0.6)]'
                                  : 'border-white/15 hover:border-white/45'
                              }`}
                              style={{ backgroundColor: preset.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* Slide or Tap Color Wheel */}
                    <div className="sm:col-span-5 flex flex-col items-center gap-1.5">
                      <span className="text-[11px] font-mono text-slate-400">
                        Slide or tap wheel
                      </span>
                      <HueColorWheel
                        mode="color"
                        hex={activeHex}
                        onChangeHex={(hex) => {
                          setActiveTemplateId(null);
                          setDragCustomHex(hex);
                          throttledUpdateLighting({
                            lightCategory: 'color',
                            colorId: 'custom',
                            customHex: hex,
                          });
                        }}
                        onCommitHex={(hex) => {
                          setDragCustomHex(null);
                          onUpdateLighting({
                            lightCategory: 'color',
                            colorId: 'custom',
                            customHex: hex,
                          });
                        }}
                      />
                    </div>
                  </div>

                  {/* Color FX Control */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-xs sm:text-sm font-bold text-white">
                        Color FX
                      </h3>
                      <span className="text-[11px] font-mono text-cyan-300 uppercase">
                        {selectedTemplate.name} · {activeColorBehavior}
                      </span>
                    </div>

                    {/* Style */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Style
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'strobe-pulse', label: 'Strobe' },
                            { id: 'color-wash', label: 'Wash' },
                            { id: 'wave-sweep', label: 'Wave' },
                            { id: 'kick-flash', label: 'Kick' },
                          ] as const
                        ).map((st) => {
                          const active = lighting.templateId === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                onUpdateLighting({
                                  lightCategory: 'color',
                                  templateId: st.id,
                                })
                              }
                              className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_14px_-4px_rgba(34,211,238,0.55)]'
                                  : 'bg-[#131624] hover:bg-[#191E32] text-slate-300 border-white/10'
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Behavior */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Behavior
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'sharp', label: 'Sharp' },
                            { id: 'smooth', label: 'Smooth' },
                            { id: 'surge', label: 'Surge' },
                          ] as const
                        ).map((beh) => {
                          const active = activeColorBehavior === beh.id;
                          return (
                            <button
                              key={beh.id}
                              type="button"
                              onClick={() =>
                                onUpdateLighting({ colorBehavior: beh.id })
                              }
                              className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-300 shadow-[0_0_14px_-4px_rgba(232,121,249,0.55)]'
                                  : 'bg-[#131624] hover:bg-[#191E32] text-slate-300 border-white/10'
                              }`}
                            >
                              {beh.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hue Shift Slider */}
                    <div className="pt-1">
                      <div className="space-y-1.5 rounded-2xl bg-[#07080F] border border-white/10 p-3">
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="color-fx-hue-shift"
                            className="font-semibold text-slate-300"
                          >
                            Hue Shift
                          </label>
                          <div className="flex items-center gap-2">
                            {activeHueShift !== 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDragHueShift(null);
                                  onUpdateLighting({ hueShift: 0 });
                                }}
                                className="px-1.5 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono text-slate-200"
                              >
                                0°
                              </button>
                            )}
                            <span className="font-mono tabular-nums font-bold text-fuchsia-300">
                              {activeHueShift > 0
                                ? `+${activeHueShift}°`
                                : `${activeHueShift}°`}
                            </span>
                          </div>
                        </div>
                        <input
                          id="color-fx-hue-shift"
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={activeHueShift}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDragHueShift(val);
                            throttledUpdateLighting({ hueShift: val });
                          }}
                          onPointerUp={() => {
                            if (dragHueShift !== null) {
                              const val = dragHueShift;
                              setDragHueShift(null);
                              onUpdateLighting({ hueShift: val });
                            }
                          }}
                          onTouchEnd={() => {
                            if (dragHueShift !== null) {
                              const val = dragHueShift;
                              setDragHueShift(null);
                              onUpdateLighting({ hueShift: val });
                            }
                          }}
                          className="w-full console-slider"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeCategory === 'gradient' && (
                <div className="space-y-4 pt-1">
                  {/* Equal-size Gradient Quick Swatches (no names) + New */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-white">
                        Gradient Swatches
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingTemplate((prev) => !prev);
                          setNewTemplateName('');
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New</span>
                      </button>
                    </div>

                    {creatingTemplate && (
                      <div className="flex items-center gap-2 rounded-2xl bg-[#07080F] border border-cyan-400/35 p-2">
                        <input
                          type="text"
                          maxLength={24}
                          value={newTemplateName}
                          onChange={(e) => setNewTemplateName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleSaveCustomGradientTemplate();
                            }
                            if (e.key === 'Escape') setCreatingTemplate(false);
                          }}
                          placeholder="Save current gradient swatch..."
                          className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl bg-[#131624] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={handleSaveCustomGradientTemplate}
                          className="min-h-[38px] px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatingTemplate(false)}
                          aria-label="Cancel new template"
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-[#131624] hover:bg-[#1B2034] text-slate-400 hover:text-white flex items-center justify-center shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {visibleGradientTemplates.map((tpl) => {
                        const gradColors = tpl.gradientColors ?? [
                          '#06B6D4',
                          '#8B5CF6',
                          '#EC4899',
                        ];
                        const active =
                          activeTemplateId === tpl.id ||
                          areGradientColorsEqual(activeGradientColors, gradColors);
                        return (
                          <div
                            key={tpl.id}
                            className={`relative h-12 rounded-2xl border-2 overflow-hidden transition-all ${
                              active
                                ? 'border-white scale-[1.02] shadow-[0_0_14px_-2px_rgba(255,255,255,0.55)]'
                                : 'border-white/15 hover:border-white/45'
                            }`}
                          >
                            <button
                              type="button"
                              aria-label={tpl.name}
                              onClick={() => handleApplyGradientTemplate(tpl)}
                              className="w-full h-full block"
                              style={{
                                background: `linear-gradient(90deg, ${gradColors.join(
                                  ', '
                                )})`,
                              }}
                            />

                            {tpl.isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteCustomTemplate(tpl.id);
                                }}
                                aria-label={`Delete ${tpl.name}`}
                                className="absolute top-1 right-1 w-5 h-5 rounded-md bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Multi-Color Wheel with Color Numbers & Bar */}
                  <div className="pt-3 border-t border-white/10 flex flex-col items-center gap-2">
                    <div className="w-full max-w-md flex items-center justify-between text-xs px-1">
                      <span className="font-bold text-slate-300">
                        Gradient Color Wheel
                      </span>
                      <span className="font-mono text-fuchsia-300">
                        #{safeSelectedStopIndex + 1}
                      </span>
                    </div>
                    <div className="w-full max-w-md">
                      <HueColorWheel
                        mode="gradient"
                        hex={
                          activeGradientColors[safeSelectedStopIndex] ||
                          activeHex
                        }
                        gradientColors={activeGradientColors}
                        activeStopIndex={safeSelectedStopIndex}
                        onSelectStop={(idx) => setSelectedStopIndex(idx)}
                        onAddStop={(hex) => {
                          setActiveTemplateId(null);
                          handleAddGradientStopColor(hex);
                        }}
                        onRemoveStop={(idx) => {
                          setActiveTemplateId(null);
                          handleRemoveGradientStop(idx);
                        }}
                        onChangeHex={(hex) => {
                          setActiveTemplateId(null);
                          const next = [...activeGradientColors];
                          next[safeSelectedStopIndex] = hex;
                          setDragGradientColors(next);
                          throttledUpdateLighting({ gradientColors: next });
                        }}
                        onCommitHex={(hex) => {
                          const next = [...activeGradientColors];
                          next[safeSelectedStopIndex] = hex;
                          setDragGradientColors(null);
                          onUpdateLighting({ gradientColors: next });
                        }}
                      />
                    </div>
                  </div>

                  {/* Gradient FX Control */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-xs sm:text-sm font-bold text-white">
                        Gradient FX
                      </h3>
                      <span className="text-[11px] font-mono text-fuchsia-300 uppercase">
                        {activeGradientStyle} · {activeGradientDirection}
                      </span>
                    </div>

                    {/* Gradient Style: Linear, Reflect, Circular, Conic, Aurora, Wave */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Style
                      </span>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                        {(
                          [
                            { id: 'linear', label: 'Linear' },
                            { id: 'reflect', label: 'Reflect' },
                            { id: 'circular', label: 'Circular' },
                            { id: 'conic', label: 'Conic' },
                            { id: 'aurora', label: 'Aurora' },
                            { id: 'wave', label: 'Wave' },
                          ] as const
                        ).map((st) => {
                          const active = activeGradientStyle === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                onUpdateLighting({ gradientStyle: st.id })
                              }
                              className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-gradient-to-r from-fuchsia-400 to-cyan-400 text-slate-950 border-white shadow-[0_0_14px_-4px_rgba(232,121,249,0.55)]'
                                  : 'bg-[#131624] hover:bg-[#191E32] text-slate-300 border-white/10'
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Direction */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Direction
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'forward', label: 'Forward' },
                            { id: 'reverse', label: 'Reverse' },
                            { id: 'vertical', label: 'Vertical' },
                            { id: 'bounce', label: 'Bounce' },
                          ] as const
                        ).map((dir) => {
                          const active = activeGradientDirection === dir.id;
                          return (
                            <button
                              key={dir.id}
                              type="button"
                              onClick={() =>
                                onUpdateLighting({ gradientDirection: dir.id })
                              }
                              className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_14px_-4px_rgba(34,211,238,0.55)]'
                                  : 'bg-[#131624] hover:bg-[#191E32] text-slate-300 border-white/10'
                              }`}
                            >
                              {dir.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Behavior */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Behavior
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'glide', label: 'Glide' },
                            { id: 'surge', label: 'Surge' },
                            { id: 'breathe', label: 'Breathe' },
                          ] as const
                        ).map((beh) => {
                          const active = activeGradientBehavior === beh.id;
                          return (
                            <button
                              key={beh.id}
                              type="button"
                              onClick={() =>
                                onUpdateLighting({ gradientBehavior: beh.id })
                              }
                              className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all ${
                                active
                                  ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-300 shadow-[0_0_14px_-4px_rgba(232,121,249,0.55)]'
                                  : 'bg-[#131624] hover:bg-[#191E32] text-slate-300 border-white/10'
                              }`}
                            >
                              {beh.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hue Shift Slider */}
                    <div className="pt-1">
                      <div className="space-y-1.5 rounded-2xl bg-[#07080F] border border-white/10 p-3">
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="gradient-fx-hue-shift"
                            className="font-semibold text-slate-300"
                          >
                            Hue Shift
                          </label>
                          <div className="flex items-center gap-2">
                            {activeHueShift !== 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDragHueShift(null);
                                  onUpdateLighting({ hueShift: 0 });
                                }}
                                className="px-1.5 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono text-slate-200"
                              >
                                0°
                              </button>
                            )}
                            <span className="font-mono tabular-nums font-bold text-fuchsia-300">
                              {activeHueShift > 0
                                ? `+${activeHueShift}°`
                                : `${activeHueShift}°`}
                            </span>
                          </div>
                        </div>
                        <input
                          id="gradient-fx-hue-shift"
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={activeHueShift}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDragHueShift(val);
                            throttledUpdateLighting({ hueShift: val });
                          }}
                          onPointerUp={() => {
                            if (dragHueShift !== null) {
                              const val = dragHueShift;
                              setDragHueShift(null);
                              onUpdateLighting({ hueShift: val });
                            }
                          }}
                          onTouchEnd={() => {
                            if (dragHueShift !== null) {
                              const val = dragHueShift;
                              setDragHueShift(null);
                              onUpdateLighting({ hueShift: val });
                            }
                          }}
                          className="w-full console-slider"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeCategory === 'rgb' && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        {
                          id: 'hyper',
                          label: 'Hyper',
                          bar: 'linear-gradient(90deg, #FF0055, #00FFFF, #FFEE00, #00FF66, #FF00CC)',
                        },
                        {
                          id: 'flashy',
                          label: 'Flashy',
                          bar: 'linear-gradient(90deg, #FF0040, #00E5FF, #FFE600, #A855F7)',
                        },
                        {
                          id: 'hypnotize',
                          label: 'Hypnotize',
                          bar: 'linear-gradient(90deg, #06B6D4, #8B5CF6, #EC4899, #F59E0B, #10B981)',
                        },
                        {
                          id: 'smooth',
                          label: 'Smooth',
                          bar: 'linear-gradient(90deg, #EF4444, #F59E0B, #10B981, #06B6D4, #8B5CF6, #EC4899)',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = activeRgbMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateLighting({
                              lightCategory: 'rgb',
                              rgbMode: opt.id,
                            })
                          }
                          className={`min-h-[54px] px-3 py-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 transition-all ${
                            active
                              ? 'bg-[#191D33] border-white text-white shadow-[0_0_16px_-4px_rgba(255,255,255,0.4)]'
                              : 'bg-[#131624] hover:bg-[#191E32] border-white/10 text-slate-300'
                          }`}
                        >
                          <span
                            className="w-full h-2 rounded-full border border-white/20 block"
                            style={{ background: opt.bar }}
                          />
                          <span className="font-display text-xs sm:text-sm font-bold whitespace-nowrap">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
            </div>

            {/* 5. Zones & Synced Devices (mobile 'crew' tab + always visible on desktop) */}
            <div className={`${mobileSection === 'crew' ? 'grid' : 'hidden lg:grid'} grid-cols-1 md:grid-cols-12 gap-3`}>
              <section className="md:col-span-5 rounded-2xl bg-[#0C0E16] border border-white/10 p-3 space-y-2.5">
                <h2 className="font-display text-sm font-bold text-white">
                  Zones &amp; Sync Timing
                </h2>
                <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#080910] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleGroupMute('all')}
                    className="w-full min-h-[46px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#141726]"
                  >
                    <span className="text-xs font-bold text-white">All</span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold ${
                        lighting.mutedGroups.length === 0
                          ? 'bg-cyan-400/20 text-cyan-300'
                          : 'bg-white/5 text-slate-400'
                      }`}
                    >
                      {lighting.mutedGroups.length === 0 ? 'ON' : 'MIX'}
                    </span>
                  </button>

                  {GROUP_DEFINITIONS.map((group) => {
                    const count = connectedParticipants.filter(
                      (p) => p.groupId === group.id
                    ).length;
                    const isMuted = lighting.mutedGroups.includes(group.id);
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => toggleGroupMute(group.id)}
                        className="w-full min-h-[46px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#141726]"
                      >
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {group.name}{' '}
                          <span className="font-mono text-slate-500">
                            ({count})
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold shrink-0 ${
                            !isMuted
                              ? 'bg-cyan-400/20 text-cyan-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {!isMuted ? 'ON' : 'MUTE'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Sync Buffer Lead Time & Spatial Wave Span */}
                <div className="rounded-2xl bg-[#080910] border border-white/10 p-3 space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-300">
                        Cue Lead Buffer
                      </span>
                      <span className="font-mono font-bold text-cyan-300">
                        {activeLeadTimeMs} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={300}
                      step={10}
                      value={activeLeadTimeMs}
                      onChange={(e) =>
                        onUpdateLighting({ leadTimeMs: Number(e.target.value) })
                      }
                      aria-label="Cue Lead Buffer"
                      className="w-full console-slider"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-300">
                        Crowd Wave Delay
                      </span>
                      <span className="font-mono font-bold text-fuchsia-300">
                        {activeWaveSpanMs} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1200}
                      step={50}
                      value={activeWaveSpanMs}
                      onChange={(e) =>
                        onUpdateLighting({ waveSpanMs: Number(e.target.value) })
                      }
                      aria-label="Crowd Wave Delay"
                      className="w-full console-slider"
                    />
                  </div>
                </div>
              </section>

              <section className="md:col-span-7 rounded-2xl bg-[#0C0E16] border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-white">
                    Devices
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-cyan-300">
                    {connectedCount} online
                  </span>
                </div>

                {participants.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-[#080910] p-4 text-center text-xs text-slate-500">
                    Open QR or enter{' '}
                    <span className="font-mono text-slate-300">{sessionId}</span>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#080910] overflow-hidden">
                    {participants.map((participant) => {
                      const isConnected = participant.status === 'connected';
                      return (
                        <div
                          key={participant.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                              }`}
                            />
                            <span className="text-xs sm:text-sm font-semibold text-white truncate">
                              {participant.deviceName}
                            </span>
                            {typeof participant.rttMs === 'number' && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 shrink-0">
                                ±{Math.max(1, Math.round(participant.rttMs / 2))}ms
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={participant.groupId}
                              onChange={(e) =>
                                onAssignParticipantGroup(
                                  participant.id,
                                  e.target.value as GroupId
                                )
                              }
                              aria-label={`Zone for ${participant.deviceName}`}
                              className="min-h-[38px] px-2.5 rounded-xl bg-[#141726] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
                            >
                              {GROUP_DEFINITIONS.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() => onRemoveParticipant(participant.id)}
                              aria-label={`Remove ${participant.deviceName}`}
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 flex items-center justify-center"
                            >
                              <UserX className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      </main>

      {/* Expanded QR Modal */}
      {qrExpanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Show QR Code"
        >
          <div className="w-full max-w-xs rounded-2xl bg-[#0D0F19] border border-cyan-500/30 p-5 text-center space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white truncate">
                {lighting.showName}
              </span>
              <button
                type="button"
                onClick={() => setQrExpanded(false)}
                aria-label="Close QR"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#151828] hover:bg-[#1D2238] text-slate-300 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center">
              <QrCodeMatrix
                value={activeQrValue}
                size={220}
                label={`Join QR for ${sessionId}`}
              />
            </div>

            <div className="space-y-2">
              <p className="font-mono text-lg font-extrabold tracking-wider text-cyan-300">
                {connectionTier === 'local_p2p'
                  ? 'Hotspot P2P QR'
                  : connectionTier === 'offline_airgap'
                  ? 'Offline Air-Gap QR'
                  : sessionId}
              </p>
              {connectionTier === 'online_relay' && (
                <button
                  type="button"
                  onClick={handleCopyJoinLink}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#141726] hover:bg-[#1D2236] border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-2"
                >
                  <Link2 className="w-4 h-4 text-cyan-400" />
                  <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Close Modal */}
      {confirmClose && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="End Session"
        >
          <div className="w-full max-w-xs rounded-3xl bg-[#0D0F19] border border-rose-500/30 p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                End Party?
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Disconnects {connectedCount} device{connectedCount === 1 ? '' : 's'}.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClose(false)}
                className="min-h-[44px] px-4 rounded-xl bg-[#151828] hover:bg-[#1D2238] text-slate-200 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  microphoneAnalyzer.stop();
                  void torchController.disable();
                  setConfirmClose(false);
                  onCloseSession();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                End
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
