import type {
  LightingSyncState,
  LiveSessionSummary,
  PlaybackStatus,
  RhythmDivision,
} from '../types/lumora';
import {
  fetchRelaySessionSummary,
  generateRelayCredentials,
} from './serverlessRelay';

export type SessionTransport = 'server' | 'relay' | 'p2p' | 'airgap';

export interface AirGapPresetTokenPayload {
  v: 1;
  showName: string;
  templateId: string;
  colorId: string;
  customHex: string;
  bpm: number;
  rhythm: RhythmDivision;
  intensity: number;
}

export function encodeAirGapPresetToken(p: AirGapPresetTokenPayload): string {
  const json = JSON.stringify(p);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `LMRAIR1:${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeAirGapPresetToken(raw: string): AirGapPresetTokenPayload | null {
  let trimmed = raw.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsedUrl = new URL(trimmed);
      const fromAir = parsedUrl.searchParams.get('air');
      if (fromAir) trimmed = fromAir.trim();
    } catch {
      // ignore invalid URL
    }
  }
  if (!trimmed.startsWith('LMRAIR1:')) return null;
  try {
    const str = trimmed.slice('LMRAIR1:'.length);
    const padded =
      str.replace(/-/g, '+').replace(/_/g, '/') +
      '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as AirGapPresetTokenPayload;
    if (parsed && parsed.v === 1 && typeof parsed.bpm === 'number') {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

const BACKEND_URL_STORAGE_KEY = 'lumora_backend_url_v1';
let activeSessionTransport: SessionTransport = 'server';

export function setActiveSessionTransport(transport: SessionTransport): void {
  activeSessionTransport = transport;
}

export function getActiveSessionTransport(): SessionTransport {
  return activeSessionTransport;
}

export function isStaticHostingEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.gitlab.io')
  );
}

export function normalizeBackendUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getSavedBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return normalizeBackendUrl(
      window.localStorage.getItem(BACKEND_URL_STORAGE_KEY) || ''
    );
  } catch {
    return '';
  }
}

export function setSavedBackendUrl(raw: string): string {
  const normalized = normalizeBackendUrl(raw);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(BACKEND_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(BACKEND_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }
  return normalized;
}

export function getBackendBaseUrl(): string {
  const saved = getSavedBackendUrl();
  if (saved) return saved;
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_BACKEND_URL === 'string'
      ? normalizeBackendUrl(import.meta.env.VITE_BACKEND_URL)
      : '';
  return envUrl;
}

function apiUrl(path: string): string {
  const base = getBackendBaseUrl();
  return `${base}${path}`;
}

async function parseJsonOrThrow(response: Response, fallbackMsg: string) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (
      response.status === 404 ||
      response.status === 405 ||
      !getBackendBaseUrl()
    ) {
      throw new Error(
        'No live sync server found at this static URL. Open Settings -> Sync Server URL to point to your Node server (e.g. Render), or use Autonomous Mode.'
      );
    }
    throw new Error(fallbackMsg);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error ? data.error : fallbackMsg
    );
  }
  return data;
}

export function shouldUseRelayMode(): boolean {
  if (getBackendBaseUrl()) return false;
  return activeSessionTransport === 'relay' || isStaticHostingEnvironment();
}

export function getAppShareBaseUrl(preferredBaseUrl?: string | null): string {
  const currentAppPath =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/index\.html$/, '')}`
      : '';
  return (preferredBaseUrl || currentAppPath).replace(/\/+$/, '');
}

export function buildJoinUrl(
  sessionId: string,
  preferredBaseUrl?: string | null
): string {
  const base = getAppShareBaseUrl(preferredBaseUrl);
  const backendOverride = getBackendBaseUrl();
  const params = new URLSearchParams();
  params.set('join', sessionId);
  if (backendOverride) {
    params.set('server', backendOverride);
  } else if (shouldUseRelayMode()) {
    params.set('mode', 'relay');
  }
  if (!base) {
    return `/?${params.toString()}`;
  }
  return `${base}/?${params.toString()}`;
}

export function buildP2PJoinUrl(
  offerToken: string,
  preferredBaseUrl?: string | null
): string {
  const base = getAppShareBaseUrl(preferredBaseUrl);
  const params = new URLSearchParams();
  params.set('p2p', offerToken.trim());
  if (!base) {
    return `/?${params.toString()}`;
  }
  return `${base}/?${params.toString()}`;
}

export function buildAirGapJoinUrl(
  airToken: string,
  preferredBaseUrl?: string | null
): string {
  const base = getAppShareBaseUrl(preferredBaseUrl);
  const params = new URLSearchParams();
  params.set('air', airToken.trim());
  if (!base) {
    return `/?${params.toString()}`;
  }
  return `${base}/?${params.toString()}`;
}

export async function fetchPublicConfig(): Promise<{
  publicAppUrl: string | null;
}> {
  if (shouldUseRelayMode()) {
    return { publicAppUrl: null };
  }
  try {
    const response = await fetch(apiUrl('/api/public-config'));
    if (!response.ok) return { publicAppUrl: null };
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { publicAppUrl: null };
    }
    const data = await response.json();
    return {
      publicAppUrl:
        typeof data.publicAppUrl === 'string' ? data.publicAppUrl : null,
    };
  } catch {
    return { publicAppUrl: null };
  }
}

export async function testBackendConnection(rawUrl?: string): Promise<{
  ok: boolean;
  version?: string;
  error?: string;
}> {
  const base =
    typeof rawUrl === 'string'
      ? normalizeBackendUrl(rawUrl)
      : getBackendBaseUrl();
  if (typeof rawUrl === 'string' && rawUrl.trim() && !base) {
    return { ok: false, error: 'Enter a valid http:// or https:// URL.' };
  }
  try {
    const res = await fetch(`${base}/health`);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        error: 'Server did not respond with a valid LUMORA /health endpoint.',
      };
    }
    const data = await res.json();
    if (data?.status !== 'ok') {
      return { ok: false, error: 'Unexpected health response.' };
    }
    return { ok: true, version: String(data.version || '') };
  } catch {
    return {
      ok: false,
      error: 'Could not reach server. Check the URL and HTTPS availability.',
    };
  }
}

export function extractSessionIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const fromServer = parsed.searchParams.get('server');
      if (fromServer) {
        setSavedBackendUrl(fromServer);
      }
      const fromQuery = parsed.searchParams.get('join') || parsed.searchParams.get('p2p');
      if (fromQuery) return fromQuery.trim().toUpperCase();
    }
  } catch {
    // Fall back to treating input as direct room code
  }
  return trimmed.toUpperCase();
}

export function getWebSocketUrl(): string {
  const backendBase = getBackendBaseUrl();
  if (backendBase) {
    const parsed = new URL(backendBase);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}/ws`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function buildRelayInitialLighting(initial: {
  showName: string;
  venue: string;
  templateId: string;
  colorId: string;
  customHex: string;
  bpm: number;
  rhythm: string;
  flashDurationMs: number;
  intensity: number;
}): LightingSyncState {
  const now = Date.now();
  return {
    showName: initial.showName.trim() || 'Party Sync',
    venue: initial.venue.trim() || 'Main Room',
    status: 'playing' as PlaybackStatus,
    lightCategory: 'color',
    rgbMode: 'flashy',
    templateId: initial.templateId,
    colorId: initial.colorId,
    customHex: initial.customHex,
    colorBehavior: 'sharp',
    velocity: 100,
    hueShift: 0,
    bpm: initial.bpm,
    rhythm: (initial.rhythm || '1') as RhythmDivision,
    flashDurationMs: initial.flashDurationMs,
    flashEnabled: true,
    intensity: initial.intensity,
    guestBrightness: 100,
    torchEnabled: false,
    strobeBoost: 0,
    syncEpoch: now,
    anchorTime: now,
    leadTimeMs: 150,
    waveSpanMs: 450,
    gradientStyle: 'linear',
    gradientDirection: 'forward',
    gradientBehavior: 'glide',
    gradientColors: ['#06B6D4', '#8B5CF6', '#EC4899'],
    micSyncActive: false,
    mutedGroups: [],
    updatedAt: now,
  };
}

export async function createServerSession(initial: {
  showName: string;
  venue: string;
  templateId: string;
  colorId: string;
  customHex: string;
  bpm: number;
  rhythm: string;
  flashDurationMs: number;
  intensity: number;
}): Promise<{
  sessionId: string;
  masterToken: string;
  lighting: LightingSyncState;
  transport: SessionTransport;
}> {
  const explicitBackend = getBackendBaseUrl();

  if (!explicitBackend && isStaticHostingEnvironment()) {
    const creds = generateRelayCredentials();
    setActiveSessionTransport('relay');
    return {
      ...creds,
      lighting: buildRelayInitialLighting(initial),
      transport: 'relay',
    };
  }

  try {
    const response = await fetch(apiUrl('/api/sessions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(initial),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!explicitBackend && !contentType.includes('application/json')) {
      const creds = generateRelayCredentials();
      setActiveSessionTransport('relay');
      return {
        ...creds,
        lighting: buildRelayInitialLighting(initial),
        transport: 'relay',
      };
    }

    const data = await parseJsonOrThrow(
      response,
      'Failed to create lighting session.'
    );
    setActiveSessionTransport('server');
    return { ...data, transport: 'server' };
  } catch (err) {
    if (!explicitBackend) {
      const creds = generateRelayCredentials();
      setActiveSessionTransport('relay');
      return {
        ...creds,
        lighting: buildRelayInitialLighting(initial),
        transport: 'relay',
      };
    }
    throw err;
  }
}

export async function fetchLiveSessions(): Promise<LiveSessionSummary[]> {
  if (shouldUseRelayMode()) {
    return [];
  }
  try {
    const response = await fetch(apiUrl('/api/sessions'));
    const contentType = response.headers.get('content-type') || '';
    if (!getBackendBaseUrl() && !contentType.includes('application/json')) {
      return [];
    }
    const data = await parseJsonOrThrow(
      response,
      'Could not load active sessions.'
    );
    return Array.isArray(data.sessions) ? data.sessions : [];
  } catch {
    if (!getBackendBaseUrl()) return [];
    return [];
  }
}

export async function fetchSessionSummary(
  sessionId: string
): Promise<LiveSessionSummary> {
  if (shouldUseRelayMode()) {
    return fetchRelaySessionSummary(sessionId);
  }

  const response = await fetch(
    apiUrl(`/api/sessions/${encodeURIComponent(sessionId.trim().toUpperCase())}`)
  );
  const contentType = response.headers.get('content-type') || '';
  if (!getBackendBaseUrl() && !contentType.includes('application/json')) {
    setActiveSessionTransport('relay');
    return fetchRelaySessionSummary(sessionId);
  }
  const data = await parseJsonOrThrow(
    response,
    'Session not found or already closed.'
  );
  return data.session;
}
