import type { LightingSyncState, LiveSessionSummary } from '../types/lumora';

export function buildJoinUrl(
  sessionId: string,
  preferredBaseUrl?: string | null
): string {
  const fallbackOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const base = (preferredBaseUrl || fallbackOrigin).replace(/\/+$/, '');
  if (!base) {
    return `/?join=${encodeURIComponent(sessionId)}`;
  }
  return `${base}/?join=${encodeURIComponent(sessionId)}`;
}

export async function fetchPublicConfig(): Promise<{
  publicAppUrl: string | null;
}> {
  try {
    const response = await fetch('/api/public-config');
    if (!response.ok) return { publicAppUrl: null };
    const data = await response.json();
    return {
      publicAppUrl:
        typeof data.publicAppUrl === 'string' ? data.publicAppUrl : null,
    };
  } catch {
    return { publicAppUrl: null };
  }
}

export function extractSessionIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const fromQuery = parsed.searchParams.get('join');
      if (fromQuery) return fromQuery.trim().toUpperCase();
    }
  } catch {
    // Fall back to treating input as direct room code
  }
  return trimmed.toUpperCase();
}

export function getWebSocketUrl(): string {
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
  const response = await fetch('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(initial),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create lighting session.');
  }

  return response.json();
}

export async function fetchLiveSessions(): Promise<LiveSessionSummary[]> {
  const response = await fetch('/api/sessions');
  if (!response.ok) {
    throw new Error('Could not load active sessions.');
  }
  const data = await response.json();
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function fetchSessionSummary(
  sessionId: string
): Promise<LiveSessionSummary> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId.trim().toUpperCase())}`
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Session not found or already closed.');
  }
  const data = await response.json();
  return data.session;
}
