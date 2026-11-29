export type AppScreen =
  | 'home'
  | 'setup'
  | 'master'
  | 'join'
  | 'audience'
  | 'guest_closed'
  | 'autonomous';

export type OperatingMode = 'master' | 'autonomous';

export type PlaybackStatus = 'playing' | 'paused' | 'blackout';

export type RhythmDivision = '1/4' | '1/2' | '1' | '2' | '4';

export type OutputTarget = 'flashlight' | 'screen' | 'both';

export type AudienceStatus = 'waiting' | 'active' | 'blackout';

export type GroupId = 'floor' | 'balcony' | 'booth';

export type ParticipantConnectionStatus = 'connected' | 'disconnected';

export type SocketConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface ColorPreset {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
}

export interface LightingTemplate {
  id: string;
  name: string;
  description: string;
  pattern: 'strobe' | 'pulse' | 'wave' | 'dual' | 'glow' | 'gradient';
}

export interface CrowdGroup {
  id: string;
  name: string;
  deviceCount: number;
  active: boolean;
}

export type ConnectionTier = 'online_relay' | 'local_p2p' | 'offline_airgap';

export type ScenePresetId =
  | 'solid_drop'
  | 'bpm_pulse'
  | 'strobe_burst'
  | 'crowd_wave'
  | 'countdown';

export interface ParticipantInfo {
  id: string;
  deviceName: string;
  groupId: GroupId;
  status: ParticipantConnectionStatus;
  screenBrightness?: number | null;
  rttMs?: number | null;
  joinedAt: number;
  lastSeenAt: number;
}

export type LightCategory = 'color' | 'gradient' | 'rgb';
export type ColorBehavior = 'sharp' | 'smooth' | 'surge';
export type RgbMode = 'hyper' | 'flashy' | 'hypnotize' | 'smooth';

export type GradientStyle =
  | 'linear'
  | 'reflect'
  | 'circular'
  | 'conic'
  | 'aurora'
  | 'wave';
export type GradientDirection = 'forward' | 'reverse' | 'vertical' | 'bounce';
export type GradientBehavior = 'glide' | 'surge' | 'breathe';

export interface GradientRampPreset {
  id: string;
  name: string;
  colors: string[];
}

export interface LightPresetTemplate {
  id: string;
  category: LightCategory;
  name: string;
  isCustom?: boolean;
  templateId: string;
  colorId?: string;
  customHex?: string;
  colorBehavior?: ColorBehavior;
  flashEnabled?: boolean;
  flashDurationMs?: number;
  gradientStyle?: GradientStyle;
  gradientDirection?: GradientDirection;
  gradientBehavior?: GradientBehavior;
  gradientColors?: string[];
  bpm?: number;
  rhythm?: RhythmDivision;
  velocity?: number;
}

export interface LightingSyncState {
  showName: string;
  venue: string;
  status: PlaybackStatus;
  lightCategory?: LightCategory;
  rgbMode?: RgbMode;
  templateId: string;
  colorId: string;
  customHex: string;
  colorBehavior?: ColorBehavior;
  velocity?: number;
  hueShift?: number;
  bpm: number;
  rhythm: RhythmDivision;
  flashDurationMs: number;
  flashEnabled?: boolean;
  intensity: number;
  guestBrightness?: number;
  torchEnabled?: boolean;
  strobeBoost?: number;
  syncEpoch?: number;
  anchorTime?: number;
  targetTime?: number;
  leadTimeMs?: number;
  waveSpanMs?: number;
  cueType?: ScenePresetId;
  gradientStyle?: GradientStyle;
  gradientDirection?: GradientDirection;
  gradientBehavior?: GradientBehavior;
  gradientColors?: string[];
  micSyncActive: boolean;
  mutedGroups: GroupId[];
  updatedAt: number;
}

export interface LiveSessionSummary {
  sessionId: string;
  showName: string;
  venue: string;
  connectedDevices: number;
  status: PlaybackStatus;
  bpm: number;
  createdAt: number;
}

export interface MasterShowState {
  showName: string;
  showCode: string;
  venue: string;
  status: PlaybackStatus;
  templateId: string;
  colorId: string;
  customHex: string;
  bpm: number;
  rhythm: RhythmDivision;
  flashDurationMs: number;
  intensity: number;
  groups: CrowdGroup[];
  selectedGroupId: string;
}

export interface AutonomousState {
  showName: string;
  micActive: boolean;
  sensitivity: number;
  cooldownMs: number;
  outputTarget: OutputTarget;
  templateId: string;
  colorId: string;
  customHex: string;
  intensity: number;
  flashDurationMs: number;
  rhythm: RhythmDivision;
}

export interface AppSettings {
  defaultOutputTarget: OutputTarget;
  keepScreenAwake: boolean;
  hapticBeatFeedback: boolean;
  highContrastLabels: boolean;
}

export interface VersionNote {
  version: string;
  date: string;
  title: string;
  status: string;
  summary: string;
  completedFeatures: string[];
  partiallyImplemented: string[];
  simulatedPlaceholders: string[];
  knownIssues: string[];
  testsPerformed: string[];
  nextObjectives: string[];
}

export type ClientWsMessage =
  | { type: 'master:auth'; sessionId: string; masterToken: string }
  | {
      type: 'master:update';
      sessionId: string;
      masterToken: string;
      patch: Partial<LightingSyncState>;
    }
  | {
      type: 'master:assign_group';
      sessionId: string;
      masterToken: string;
      participantId: string;
      groupId: GroupId;
    }
  | {
      type: 'master:set_device_brightness';
      sessionId: string;
      masterToken: string;
      participantId: string;
      brightness: number | null;
    }
  | {
      type: 'master:kick_participant';
      sessionId: string;
      masterToken: string;
      participantId: string;
    }
  | { type: 'master:close_session'; sessionId: string; masterToken: string }
  | {
      type: 'master:beat';
      sessionId: string;
      masterToken: string;
      detectedBpm?: number | null;
      targetTime?: number;
    }
  | {
      type: 'audience:join';
      sessionId: string;
      deviceName: string;
      participantId?: string;
      participantToken?: string;
    }
  | {
      type: 'audience:leave';
      sessionId: string;
      participantId: string;
      participantToken: string;
    }
  | {
      type: 'client:latency';
      sessionId: string;
      participantId: string;
      participantToken?: string;
      rttMs: number;
    }
  | { type: 'ping'; ts: number; t0?: number; clientId?: string };

export type ServerWsMessage =
  | {
      type: 'master:synced';
      sessionId: string;
      lighting: LightingSyncState;
      participants: ParticipantInfo[];
    }
  | {
      type: 'master:participants_updated';
      sessionId: string;
      participants: ParticipantInfo[];
    }
  | {
      type: 'audience:joined';
      sessionId: string;
      participantId: string;
      participantToken: string;
      deviceName: string;
      groupId: GroupId;
      screenBrightness?: number | null;
      lighting: LightingSyncState;
    }
  | {
      type: 'session:state';
      sessionId: string;
      lighting: LightingSyncState;
    }
  | {
      type: 'session:beat';
      sessionId: string;
      ts: number;
      targetTime?: number;
      detectedBpm?: number | null;
    }
  | {
      type: 'audience:group_assigned';
      sessionId: string;
      groupId: GroupId;
    }
  | {
      type: 'audience:device_settings';
      sessionId: string;
      screenBrightness: number | null;
    }
  | {
      type: 'session:kicked';
      sessionId: string;
      reason: string;
    }
  | {
      type: 'session:closed';
      sessionId: string;
      reason: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
      ts: number;
      t0?: number;
      t1?: number;
      t2?: number;
      clientId?: string;
    };
