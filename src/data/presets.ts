import {
  AppSettings,
  AutonomousState,
  ColorPreset,
  CrowdGroup,
  GradientRampPreset,
  GroupId,
  LightPresetTemplate,
  LightingTemplate,
  MasterShowState,
  RhythmDivision,
} from '../types/lumora';

export const COLOR_PRESET_TEMPLATES: LightPresetTemplate[] = [
  {
    id: 'tpl-cyber-strobe',
    category: 'color',
    name: 'Cyber Strobe',
    templateId: 'strobe-pulse',
    colorId: 'cyan',
    customHex: '#06B6D4',
    colorBehavior: 'sharp',
    flashEnabled: true,
    flashDurationMs: 110,
    bpm: 128,
    rhythm: '1',
    velocity: 120,
  },
  {
    id: 'tpl-bass-kick',
    category: 'color',
    name: 'Bass Kick',
    templateId: 'kick-flash',
    colorId: 'magenta',
    customHex: '#EC4899',
    colorBehavior: 'surge',
    flashEnabled: true,
    flashDurationMs: 150,
    bpm: 132,
    rhythm: '1',
    velocity: 105,
  },
  {
    id: 'tpl-club-wash',
    category: 'color',
    name: 'Club Wash',
    templateId: 'color-wash',
    colorId: 'violet',
    customHex: '#8B5CF6',
    colorBehavior: 'smooth',
    flashEnabled: false,
    flashDurationMs: 220,
    bpm: 120,
    rhythm: '1',
    velocity: 75,
  },
  {
    id: 'tpl-rave-dual',
    category: 'color',
    name: 'Police Dual',
    templateId: 'dual-alternating',
    colorId: 'crimson',
    customHex: '#EF4444',
    colorBehavior: 'sharp',
    flashEnabled: true,
    flashDurationMs: 120,
    bpm: 138,
    rhythm: '1/2',
    velocity: 130,
  },
  {
    id: 'tpl-emerald-wave',
    category: 'color',
    name: 'Emerald Wave',
    templateId: 'wave-sweep',
    colorId: 'emerald',
    customHex: '#10B981',
    colorBehavior: 'smooth',
    flashEnabled: true,
    flashDurationMs: 260,
    bpm: 112,
    rhythm: '1',
    velocity: 65,
  },
];

export const GRADIENT_PRESET_TEMPLATES: LightPresetTemplate[] = [
  {
    id: 'gtpl-cyber-neon',
    category: 'gradient',
    name: 'Cyber Neon',
    templateId: 'neon-gradient',
    gradientColors: ['#06B6D4', '#8B5CF6', '#EC4899'],
  },
  {
    id: 'gtpl-aurora-rave',
    category: 'gradient',
    name: 'Aurora Flow',
    templateId: 'neon-gradient',
    gradientColors: ['#10B981', '#06B6D4', '#3B82F6'],
  },
  {
    id: 'gtpl-solar-surge',
    category: 'gradient',
    name: 'Solar Surge',
    templateId: 'neon-gradient',
    gradientColors: ['#F59E0B', '#EF4444', '#EC4899'],
  },
  {
    id: 'gtpl-prism-spin',
    category: 'gradient',
    name: 'Prism Spin',
    templateId: 'neon-gradient',
    gradientColors: ['#EF4444', '#F59E0B', '#10B981', '#06B6D4', '#EC4899'],
  },
  {
    id: 'gtpl-uv-vortex',
    category: 'gradient',
    name: 'UV Vortex',
    templateId: 'neon-gradient',
    gradientColors: ['#22D3EE', '#6366F1', '#D946EF'],
  },
  {
    id: 'gtpl-toxic-pulse',
    category: 'gradient',
    name: 'Toxic Pulse',
    templateId: 'neon-gradient',
    gradientColors: ['#84CC16', '#06B6D4', '#EC4899'],
  },
];

export const GRADIENT_RAMPS: GradientRampPreset[] = [
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    colors: ['#06B6D4', '#8B5CF6', '#EC4899'],
  },
  {
    id: 'solar-sunset',
    name: 'Sunset',
    colors: ['#F59E0B', '#EF4444', '#EC4899'],
  },
  {
    id: 'acid-rave',
    name: 'Acid Rave',
    colors: ['#10B981', '#06B6D4', '#3B82F6'],
  },
  {
    id: 'prism-party',
    name: 'Prism',
    colors: ['#EF4444', '#F59E0B', '#10B981', '#06B6D4', '#EC4899'],
  },
  {
    id: 'uv-ice',
    name: 'UV Ice',
    colors: ['#22D3EE', '#6366F1', '#D946EF'],
  },
  {
    id: 'toxic-pulse',
    name: 'Toxic Pulse',
    colors: ['#84CC16', '#06B6D4', '#EC4899'],
  },
];

export const COLOR_PRESETS: ColorPreset[] = [
  { id: 'cyan', name: 'Electric Cyan', hex: '#06B6D4' },
  { id: 'amber', name: 'Solar Amber', hex: '#F59E0B' },
  { id: 'crimson', name: 'Crimson Red', hex: '#EF4444' },
  { id: 'emerald', name: 'Laser Emerald', hex: '#10B981' },
  { id: 'violet', name: 'Ultraviolet', hex: '#8B5CF6' },
  { id: 'magenta', name: 'Neon Magenta', hex: '#EC4899' },
  { id: 'white', name: 'Pure Strobe', hex: '#F8FAFC' },
  { id: 'lime', name: 'Acid Lime', hex: '#84CC16' },
  { id: 'orange', name: 'Neon Orange', hex: '#F97316' },
  { id: 'blue', name: 'Hyper Blue', hex: '#3B82F6' },
];

export const LIGHTING_TEMPLATES: LightingTemplate[] = [
  {
    id: 'strobe-pulse',
    name: 'Strobe',
    description: 'Sharp beat flash',
    pattern: 'strobe',
  },
  {
    id: 'neon-gradient',
    name: 'Gradient',
    description: 'Flowing multi-color',
    pattern: 'gradient',
  },
  {
    id: 'color-wash',
    name: 'Wash',
    description: 'Smooth steady glow',
    pattern: 'glow',
  },
  {
    id: 'wave-sweep',
    name: 'Wave',
    description: 'Rhythmic swell',
    pattern: 'wave',
  },
  {
    id: 'dual-alternating',
    name: 'Dual',
    description: 'Two-color flash',
    pattern: 'dual',
  },
  {
    id: 'kick-flash',
    name: 'Kick',
    description: 'Bass hit pulse',
    pattern: 'pulse',
  },
];

export const RHYTHM_DIVISIONS: { value: RhythmDivision; label: string }[] = [
  { value: '1/4', label: '1/4' },
  { value: '1/2', label: '1/2' },
  { value: '1', label: '1x' },
  { value: '2', label: '2x' },
  { value: '4', label: '4x' },
];

export const GROUP_DEFINITIONS: { id: GroupId; name: string }[] = [
  { id: 'floor', name: 'Floor' },
  { id: 'balcony', name: 'Back' },
  { id: 'booth', name: 'Front' },
];

export const DEFAULT_GROUPS: CrowdGroup[] = [
  { id: 'all', name: 'All', deviceCount: 0, active: true },
  { id: 'floor', name: 'Floor', deviceCount: 0, active: true },
  { id: 'balcony', name: 'Back', deviceCount: 0, active: true },
  { id: 'booth', name: 'Front', deviceCount: 0, active: true },
];

export const INITIAL_MASTER_STATE: MasterShowState = {
  showName: 'Party Sync',
  showCode: '',
  venue: 'Main Room',
  status: 'playing',
  templateId: 'strobe-pulse',
  colorId: 'cyan',
  customHex: '#06B6D4',
  bpm: 128,
  rhythm: '1',
  flashDurationMs: 120,
  intensity: 85,
  groups: DEFAULT_GROUPS,
  selectedGroupId: 'all',
};

export const INITIAL_AUTONOMOUS_STATE: AutonomousState = {
  showName: 'Local Beat Session',
  micActive: false,
  sensitivity: 72,
  cooldownMs: 240,
  outputTarget: 'both',
  templateId: 'kick-flash',
  colorId: 'cyan',
  customHex: '#06B6D4',
  intensity: 90,
  flashDurationMs: 140,
  rhythm: '1',
};

export const INITIAL_SETTINGS: AppSettings = {
  defaultOutputTarget: 'both',
  keepScreenAwake: true,
  hapticBeatFeedback: true,
  highContrastLabels: false,
};
