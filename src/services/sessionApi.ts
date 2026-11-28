import type { LightingSyncState, LiveSessionSummary } from '../types/lumora';

const BACKEND_URL_STORAGE_KEY = 'lumora_backend_url_v1';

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

export function buildJoinUrl(
  sessionId: string,
  preferredBaseUrl?: string | null
): string {
  const currentAppPath =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/index\.html$/, '')}`
      : '';
  const base = (preferredBaseUrl || currentAppPath).replace(/\/+$/, '');
  const backendOverride = getBackendBaseUrl();
  const params = new URLSearchParams();
  params.set('join', sessionId);
  if (backendOverride) {
    params.set('server', backendOverride);
  }
  if (!base) {
    return `/?${params.toString()}`;
  }
  return `${base}/?${params.toString()}`;
}

export async function fetchPublicConfig(): Promise<{
  publicAppUrl: string | null;
}> {
  if (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io') &&
    !getBackendBaseUrl()
  ) {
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
      const fromQuery = parsed.searchParams.get('join');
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
}> {
  const response = await fetch(apiUrl('/api/sessions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(initial),
  });

  return parseJsonOrThrow(response, 'Failed to create lighting session.');
}

export async function fetchLiveSessions(): Promise<LiveSessionSummary[]> {
  const response = await fetch(apiUrl('/api/sessions'));
  const data = await parseJsonOrThrow(
    response,
    'Could not load active sessions.'
  );
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function fetchSessionSummary(
  sessionId: string
): Promise<LiveSessionSummary> {
  const response = await fetch(
    apiUrl(`/api/sessions/${encodeURIComponent(sessionId.trim().toUpperCase())}`)
  );
  const data = await parseJsonOrThrow(
    response,
    'Session not found or already closed.'
  );
  return data.session;
}
