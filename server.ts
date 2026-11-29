import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ClientWsMessage,
  ColorBehavior,
  GradientBehavior,
  GradientDirection,
  GradientStyle,
  GroupId,
  LightCategory,
  LightingSyncState,
  LiveSessionSummary,
  ParticipantInfo,
  PlaybackStatus,
  RhythmDivision,
  RgbMode,
  ServerWsMessage,
} from './src/types/lumora.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readAppVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      version?: string;
    };
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : '0.3.2';
  } catch {
    return '0.3.2';
  }
}

const APP_VERSION = readAppVersion();
const PORT = Number(process.env.PORT || 3000);
const VALID_GROUPS: GroupId[] = ['floor', 'balcony', 'booth'];
const VALID_STATUSES: PlaybackStatus[] = ['playing', 'paused', 'blackout'];
const VALID_RHYTHMS: RhythmDivision[] = ['1/4', '1/2', '1', '2', '4'];
const VALID_GRADIENT_STYLES: GradientStyle[] = [
  'linear',
  'reflect',
  'circular',
  'conic',
  'aurora',
  'wave',
];
const VALID_GRADIENT_DIRECTIONS: GradientDirection[] = [
  'forward',
  'reverse',
  'vertical',
  'bounce',
];
const VALID_LIGHT_CATEGORIES: LightCategory[] = ['color', 'gradient', 'rgb'];
const VALID_COLOR_BEHAVIORS: ColorBehavior[] = ['sharp', 'smooth', 'surge'];
const VALID_RGB_MODES: RgbMode[] = ['hyper', 'flashy', 'hypnotize', 'smooth'];
const VALID_GRADIENT_BEHAVIORS: GradientBehavior[] = [
  'glide',
  'surge',
  'breathe',
];

interface ServerParticipant {
  id: string;
  tokenHash: Buffer;
  deviceName: string;
  groupId: GroupId;
  status: 'connected' | 'disconnected';
  screenBrightness: number | null;
  rttMs: number | null;
  joinedAt: number;
  lastSeenAt: number;
  socket: WebSocket | null;
  cleanupTimer: NodeJS.Timeout | null;
}

interface ServerSession {
  sessionId: string;
  masterTokenHash: Buffer;
  masterSocket: WebSocket | null;
  lighting: LightingSyncState;
  participants: Map<string, ServerParticipant>;
  nextGuestNumber: number;
  createdAt: number;
}

interface SocketMeta {
  role: 'unauthenticated' | 'master' | 'audience';
  sessionId: string | null;
  participantId: string | null;
  isAlive: boolean;
  p2pHostSessionId?: string | null;
  p2pGuestPeerKey?: { sessionId: string; peerId: string } | null;
}

interface P2PSignalingRoom {
  hostSocket: WebSocket;
  guests: Map<string, WebSocket>;
}

const sessions = new Map<string, ServerSession>();
const p2pSignalingRooms = new Map<string, P2PSignalingRoom>();
const socketMetaMap = new Map<WebSocket, SocketMeta>();

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeEqualsHash(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function generateSessionId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `LMR-${suffix}`;
}

function generateSecretToken(bytesLength = 24): string {
  return crypto.randomBytes(bytesLength).toString('hex');
}

function generateParticipantId(): string {
  return `ptp_${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeText(input: unknown, fallback: string, maxLen: number): string {
  if (typeof input !== 'string') return fallback;
  const trimmed = input.trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function normalizeSessionId(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase();
}

function toParticipantList(session: ServerSession): ParticipantInfo[] {
  return Array.from(session.participants.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      deviceName: p.deviceName,
      groupId: p.groupId,
      status: p.status,
      screenBrightness: p.screenBrightness,
      rttMs: p.rttMs,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
    }));
}

function getConnectedCount(session: ServerSession): number {
  let count = 0;
  for (const p of session.participants.values()) {
    if (p.status === 'connected') {
      count += 1;
    }
  }
  return count;
}

function sendJson(ws: WebSocket | null, payload: ServerWsMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastToAudience(session: ServerSession, payload: ServerWsMessage): void {
  for (const participant of session.participants.values()) {
    if (participant.status === 'connected' && participant.socket) {
      sendJson(participant.socket, payload);
    }
  }
}

function notifyMasterParticipants(session: ServerSession): void {
  if (session.masterSocket) {
    sendJson(session.masterSocket, {
      type: 'master:participants_updated',
      sessionId: session.sessionId,
      participants: toParticipantList(session),
    });
  }
}

function verifyMasterToken(session: ServerSession, token: unknown): boolean {
  if (typeof token !== 'string' || token.length < 16) return false;
  return timingSafeEqualsHash(session.masterTokenHash, sha256(token));
}

function applyLightingPatch(
  current: LightingSyncState,
  patch: Partial<LightingSyncState>
): LightingSyncState {
  const next: LightingSyncState = { ...current, updatedAt: Date.now() };

  if (typeof patch.showName === 'string') {
    next.showName = sanitizeText(patch.showName, current.showName, 40);
  }
  if (typeof patch.venue === 'string') {
    next.venue = sanitizeText(patch.venue, current.venue, 32);
  }
  if (patch.status && VALID_STATUSES.includes(patch.status)) {
    next.status = patch.status;
  }
  if (typeof patch.templateId === 'string' && patch.templateId.length <= 40) {
    next.templateId = patch.templateId;
  }
  if (
    patch.lightCategory &&
    VALID_LIGHT_CATEGORIES.includes(patch.lightCategory)
  ) {
    next.lightCategory = patch.lightCategory;
  }
  if (patch.rgbMode && VALID_RGB_MODES.includes(patch.rgbMode)) {
    next.rgbMode = patch.rgbMode;
  }
  if (typeof patch.colorId === 'string' && patch.colorId.length <= 40) {
    next.colorId = patch.colorId;
  }
  if (
    typeof patch.customHex === 'string' &&
    /^#[0-9A-Fa-f]{6}$/.test(patch.customHex)
  ) {
    next.customHex = patch.customHex;
  }
  if (
    patch.colorBehavior &&
    VALID_COLOR_BEHAVIORS.includes(patch.colorBehavior)
  ) {
    next.colorBehavior = patch.colorBehavior;
  }
  if (typeof patch.velocity === 'number' && Number.isFinite(patch.velocity)) {
    next.velocity = Math.max(20, Math.min(200, Math.round(patch.velocity)));
  }
  if (typeof patch.hueShift === 'number' && Number.isFinite(patch.hueShift)) {
    next.hueShift = Math.max(-180, Math.min(180, Math.round(patch.hueShift)));
  }
  if (typeof patch.bpm === 'number' && Number.isFinite(patch.bpm)) {
    next.bpm = Math.max(60, Math.min(180, Math.round(patch.bpm)));
  }
  if (patch.rhythm && VALID_RHYTHMS.includes(patch.rhythm)) {
    next.rhythm = patch.rhythm;
  }
  if (
    typeof patch.flashDurationMs === 'number' &&
    Number.isFinite(patch.flashDurationMs)
  ) {
    next.flashDurationMs = Math.max(
      40,
      Math.min(500, Math.round(patch.flashDurationMs / 10) * 10)
    );
  }
  if (typeof patch.flashEnabled === 'boolean') {
    next.flashEnabled = patch.flashEnabled;
  }
  if (typeof patch.intensity === 'number' && Number.isFinite(patch.intensity)) {
    next.intensity = Math.max(0, Math.min(100, Math.round(patch.intensity)));
  }
  if (
    typeof patch.guestBrightness === 'number' &&
    Number.isFinite(patch.guestBrightness)
  ) {
    next.guestBrightness = Math.max(
      0,
      Math.min(100, Math.round(patch.guestBrightness))
    );
  }
  if (typeof patch.torchEnabled === 'boolean') {
    next.torchEnabled = patch.torchEnabled;
  }
  if (
    typeof patch.strobeBoost === 'number' &&
    Number.isFinite(patch.strobeBoost)
  ) {
    next.strobeBoost = Math.max(0, Math.min(100, Math.round(patch.strobeBoost)));
  }
  if (
    typeof patch.syncEpoch === 'number' &&
    Number.isFinite(patch.syncEpoch)
  ) {
    next.syncEpoch = patch.syncEpoch;
  }
  if (
    typeof patch.anchorTime === 'number' &&
    Number.isFinite(patch.anchorTime)
  ) {
    next.anchorTime = patch.anchorTime;
  }
  if (
    typeof patch.targetTime === 'number' &&
    Number.isFinite(patch.targetTime)
  ) {
    next.targetTime = patch.targetTime;
  }
  if (
    typeof patch.leadTimeMs === 'number' &&
    Number.isFinite(patch.leadTimeMs)
  ) {
    next.leadTimeMs = Math.max(40, Math.min(500, Math.round(patch.leadTimeMs)));
  }
  if (
    typeof patch.waveSpanMs === 'number' &&
    Number.isFinite(patch.waveSpanMs)
  ) {
    next.waveSpanMs = Math.max(100, Math.min(3000, Math.round(patch.waveSpanMs)));
  }
  if (
    typeof patch.cueType === 'string' &&
    ['solid_drop', 'bpm_pulse', 'strobe_burst', 'crowd_wave', 'countdown'].includes(
      patch.cueType
    )
  ) {
    next.cueType = patch.cueType;
  }
  if (
    patch.gradientStyle &&
    VALID_GRADIENT_STYLES.includes(patch.gradientStyle)
  ) {
    next.gradientStyle = patch.gradientStyle;
  }
  if (
    patch.gradientDirection &&
    VALID_GRADIENT_DIRECTIONS.includes(patch.gradientDirection)
  ) {
    next.gradientDirection = patch.gradientDirection;
  }
  if (
    patch.gradientBehavior &&
    VALID_GRADIENT_BEHAVIORS.includes(patch.gradientBehavior)
  ) {
    next.gradientBehavior = patch.gradientBehavior;
  }
  if (Array.isArray(patch.gradientColors)) {
    const validColors = patch.gradientColors
      .filter((c): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c))
      .slice(0, 5);
    if (validColors.length >= 2) {
      next.gradientColors = validColors;
    }
  }
  if (typeof patch.micSyncActive === 'boolean') {
    next.micSyncActive = patch.micSyncActive;
  }
  if (Array.isArray(patch.mutedGroups)) {
    next.mutedGroups = patch.mutedGroups.filter((g): g is GroupId =>
      VALID_GROUPS.includes(g)
    );
  }

  return next;
}

function closeSessionAndNotify(session: ServerSession, reason: string): void {
  for (const participant of session.participants.values()) {
    if (participant.cleanupTimer) {
      clearTimeout(participant.cleanupTimer);
    }
    if (participant.socket && participant.socket.readyState === WebSocket.OPEN) {
      sendJson(participant.socket, {
        type: 'session:closed',
        sessionId: session.sessionId,
        reason,
      });
      participant.socket.close(1000, reason);
    }
  }
  session.participants.clear();
  if (session.masterSocket && session.masterSocket.readyState === WebSocket.OPEN) {
    sendJson(session.masterSocket, {
      type: 'session:closed',
      sessionId: session.sessionId,
      reason,
    });
  }
  sessions.delete(session.sessionId);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), screen-wake-lock=(self)'
    );
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: Number(process.uptime().toFixed(2)),
      version: APP_VERSION,
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeSessions: sessions.size });
  });

  app.get('/api/public-config', (_req, res) => {
    const rawAppUrl = (process.env.APP_URL || '').trim();
    const isProduction = process.env.NODE_ENV === 'production';
    let publicAppUrl: string | null = null;
    if (rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
      try {
        const parsed = new URL(rawAppUrl);
        const isAllowedProtocol =
          parsed.protocol === 'http:' || parsed.protocol === 'https:';
        const isDevPreviewInProd =
          isProduction && parsed.hostname.includes('ais-dev-');
        if (isAllowedProtocol && !isDevPreviewInProd) {
          publicAppUrl = parsed.origin;
        }
      } catch {
        publicAppUrl = null;
      }
    }
    res.json({ publicAppUrl });
  });

  app.get('/api/sessions', (_req, res) => {
    const list: LiveSessionSummary[] = Array.from(sessions.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => ({
        sessionId: s.sessionId,
        showName: s.lighting.showName,
        venue: s.lighting.venue,
        connectedDevices: getConnectedCount(s),
        status: s.lighting.status,
        bpm: s.lighting.bpm,
        createdAt: s.createdAt,
      }));
    res.json({ sessions: list });
  });

  app.get('/api/sessions/:sessionId', (req, res) => {
    const id = normalizeSessionId(req.params.sessionId);
    const session = sessions.get(id);
    if (!session) {
      res.status(404).json({
        error: 'Session not found or already closed.',
      });
      return;
    }

    const summary: LiveSessionSummary = {
      sessionId: session.sessionId,
      showName: session.lighting.showName,
      venue: session.lighting.venue,
      connectedDevices: getConnectedCount(session),
      status: session.lighting.status,
      bpm: session.lighting.bpm,
      createdAt: session.createdAt,
    };
    res.json({ session: summary });
  });

  app.post('/api/sessions', (req, res) => {
    const body = req.body ?? {};
    let sessionId = generateSessionId();
    while (sessions.has(sessionId)) {
      sessionId = generateSessionId();
    }

    const masterToken = generateSecretToken(24);
    const now = Date.now();
    const initialLighting = applyLightingPatch(
      {
        showName: 'Party Sync',
        venue: 'Main Room',
        status: 'playing',
        lightCategory: 'color',
        rgbMode: 'flashy',
        templateId: 'strobe-pulse',
        colorId: 'cyan',
        customHex: '#06B6D4',
        colorBehavior: 'sharp',
        velocity: 100,
        hueShift: 0,
        bpm: 128,
        rhythm: '1',
        flashDurationMs: 120,
        flashEnabled: true,
        intensity: 85,
        guestBrightness: 100,
        torchEnabled: false,
        strobeBoost: 0,
        syncEpoch: now,
        gradientStyle: 'linear',
        gradientDirection: 'forward',
        gradientBehavior: 'glide',
        gradientColors: ['#06B6D4', '#8B5CF6', '#EC4899'],
        micSyncActive: false,
        mutedGroups: [],
        updatedAt: now,
      },
      body
    );

    const session: ServerSession = {
      sessionId,
      masterTokenHash: sha256(masterToken),
      masterSocket: null,
      lighting: initialLighting,
      participants: new Map(),
      nextGuestNumber: 1,
      createdAt: now,
    };

    sessions.set(sessionId, session);

    res.status(201).json({
      sessionId,
      masterToken,
      lighting: session.lighting,
    });
  });

  app.post('/api/sessions/:sessionId/close', (req, res) => {
    const id = normalizeSessionId(req.params.sessionId);
    const session = sessions.get(id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

    if (!verifyMasterToken(session, token)) {
      res.status(403).json({ error: 'Unauthorized master token.' });
      return;
    }

    closeSessionAndNotify(session, 'Session closed by Master Controller.');
    res.json({ closed: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    socketMetaMap.set(ws, {
      role: 'unauthenticated',
      sessionId: null,
      participantId: null,
      isAlive: true,
    });

    ws.on('pong', () => {
      const meta = socketMetaMap.get(ws);
      if (meta) meta.isAlive = true;
    });

    ws.on('message', (raw) => {
      const incomingMeta = socketMetaMap.get(ws);
      if (incomingMeta) {
        incomingMeta.isAlive = true;
      }

      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientWsMessage;
      } catch {
        sendJson(ws, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Malformed WebSocket message.',
        });
        return;
      }

      if (!msg || typeof msg.type !== 'string') {
        sendJson(ws, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Missing message type.',
        });
        return;
      }

      if (msg.type === 'ping') {
        const t1 = Date.now();
        const t2 = Date.now();
        sendJson(ws, {
          type: 'pong',
          ts: msg.ts,
          t0: typeof msg.t0 === 'number' ? msg.t0 : msg.ts,
          t1,
          t2,
          clientId: msg.clientId,
        });
        return;
      }

      const rawMsg = msg as unknown as {
        type: string;
        sessionId?: string;
        peerId?: string;
        data?: unknown;
      };

      if (rawMsg.type === 'p2p:host_register') {
        const sid = normalizeSessionId(rawMsg.sessionId);
        if (!sid) return;
        const existing = p2pSignalingRooms.get(sid);
        if (existing) {
          existing.hostSocket = ws;
        } else {
          p2pSignalingRooms.set(sid, { hostSocket: ws, guests: new Map() });
        }
        const meta = socketMetaMap.get(ws);
        if (meta) {
          meta.p2pHostSessionId = sid;
        }
        return;
      }

      if (rawMsg.type === 'p2p:guest_signal') {
        const sid = normalizeSessionId(rawMsg.sessionId);
        const peerId = typeof rawMsg.peerId === 'string' ? rawMsg.peerId : '';
        if (!sid || !peerId) return;
        const room = p2pSignalingRooms.get(sid);
        if (!room || room.hostSocket.readyState !== WebSocket.OPEN) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'p2p:signal',
                sessionId: sid,
                peerId,
                from: 'host',
                data: { kind: 'closed' },
              })
            );
          }
          return;
        }
        room.guests.set(peerId, ws);
        const meta = socketMetaMap.get(ws);
        if (meta) {
          meta.p2pGuestPeerKey = { sessionId: sid, peerId };
        }
        room.hostSocket.send(
          JSON.stringify({
            type: 'p2p:signal',
            sessionId: sid,
            peerId,
            from: 'guest',
            data: rawMsg.data,
          })
        );
        return;
      }

      if (rawMsg.type === 'p2p:host_signal') {
        const sid = normalizeSessionId(rawMsg.sessionId);
        const peerId = typeof rawMsg.peerId === 'string' ? rawMsg.peerId : '';
        if (!sid || !peerId) return;
        const room = p2pSignalingRooms.get(sid);
        if (!room || room.hostSocket !== ws) return;
        const dataObj = rawMsg.data as { kind?: string } | undefined;
        if (dataObj?.kind === 'closed') {
          for (const guestWs of room.guests.values()) {
            if (guestWs.readyState === WebSocket.OPEN) {
              guestWs.send(
                JSON.stringify({
                  type: 'p2p:signal',
                  sessionId: sid,
                  peerId,
                  from: 'host',
                  data: { kind: 'closed' },
                })
              );
            }
          }
          p2pSignalingRooms.delete(sid);
          return;
        }
        const guestWs = room.guests.get(peerId);
        if (guestWs && guestWs.readyState === WebSocket.OPEN) {
          guestWs.send(
            JSON.stringify({
              type: 'p2p:signal',
              sessionId: sid,
              peerId,
              from: 'host',
              data: rawMsg.data,
            })
          );
        }
        return;
      }

      if (msg.type === 'master:auth') {
        const sessionId = normalizeSessionId(msg.sessionId);
        const session = sessions.get(sessionId);
        if (!session) {
          sendJson(ws, {
            type: 'error',
            code: 'SESSION_NOT_FOUND',
            message: 'Session does not exist or was closed.',
          });
          return;
        }
        if (!verifyMasterToken(session, msg.masterToken)) {
          sendJson(ws, {
            type: 'error',
            code: 'UNAUTHORIZED',
            message: 'Invalid master credentials for this session.',
          });
          return;
        }

        if (session.masterSocket && session.masterSocket !== ws) {
          const oldMasterSocket = session.masterSocket;
          socketMetaMap.delete(oldMasterSocket);
          try {
            oldMasterSocket.terminate();
          } catch {
            // Ignore termination errors
          }
        }

        session.masterSocket = ws;
        socketMetaMap.set(ws, {
          role: 'master',
          sessionId,
          participantId: null,
          isAlive: true,
        });

        sendJson(ws, {
          type: 'master:synced',
          sessionId,
          lighting: session.lighting,
          participants: toParticipantList(session),
        });
        return;
      }

      if (
        msg.type === 'master:update' ||
        msg.type === 'master:beat' ||
        msg.type === 'master:assign_group' ||
        msg.type === 'master:set_device_brightness' ||
        msg.type === 'master:kick_participant' ||
        msg.type === 'master:close_session'
      ) {
        const sessionId = normalizeSessionId(msg.sessionId);
        const session = sessions.get(sessionId);
        const meta = socketMetaMap.get(ws);

        if (!session) {
          sendJson(ws, {
            type: 'error',
            code: 'SESSION_NOT_FOUND',
            message: 'Session does not exist or was closed.',
          });
          return;
        }

        if (
          !meta ||
          meta.role !== 'master' ||
          meta.sessionId !== sessionId ||
          !verifyMasterToken(session, msg.masterToken)
        ) {
          sendJson(ws, {
            type: 'error',
            code: 'UNAUTHORIZED',
            message: 'Only the Master Controller can modify this session.',
          });
          return;
        }

        if (msg.type === 'master:update') {
          session.lighting = applyLightingPatch(session.lighting, msg.patch ?? {});
          const statePayload: ServerWsMessage = {
            type: 'session:state',
            sessionId,
            lighting: session.lighting,
          };
          sendJson(ws, statePayload);
          broadcastToAudience(session, statePayload);
          return;
        }

        if (msg.type === 'master:assign_group') {
          if (!VALID_GROUPS.includes(msg.groupId)) {
            sendJson(ws, {
              type: 'error',
              code: 'INVALID_GROUP',
              message: 'Invalid group selection.',
            });
            return;
          }
          const participant = session.participants.get(msg.participantId);
          if (!participant) return;

          participant.groupId = msg.groupId;
          participant.lastSeenAt = Date.now();
          if (participant.socket) {
            sendJson(participant.socket, {
              type: 'audience:group_assigned',
              sessionId,
              groupId: msg.groupId,
            });
          }
          notifyMasterParticipants(session);
          return;
        }

        if (msg.type === 'master:set_device_brightness') {
          const clamped =
            typeof msg.brightness === 'number' && Number.isFinite(msg.brightness)
              ? Math.max(0, Math.min(100, Math.round(msg.brightness)))
              : null;

          if (msg.participantId === 'all') {
            if (clamped !== null) {
              session.lighting = applyLightingPatch(session.lighting, {
                guestBrightness: clamped,
              });
              const statePayload: ServerWsMessage = {
                type: 'session:state',
                sessionId,
                lighting: session.lighting,
              };
              sendJson(ws, statePayload);
              broadcastToAudience(session, statePayload);
            }
            for (const participant of session.participants.values()) {
              participant.screenBrightness = null;
              if (participant.socket) {
                sendJson(participant.socket, {
                  type: 'audience:device_settings',
                  sessionId,
                  screenBrightness: null,
                });
              }
            }
            notifyMasterParticipants(session);
            return;
          }

          const participant = session.participants.get(msg.participantId);
          if (!participant) return;

          participant.screenBrightness = clamped;
          participant.lastSeenAt = Date.now();
          if (participant.socket) {
            sendJson(participant.socket, {
              type: 'audience:device_settings',
              sessionId,
              screenBrightness: clamped,
            });
          }
          notifyMasterParticipants(session);
          return;
        }

        if (msg.type === 'master:kick_participant') {
          const participant = session.participants.get(msg.participantId);
          if (!participant) return;
          if (participant.cleanupTimer) {
            clearTimeout(participant.cleanupTimer);
          }
          if (
            participant.socket &&
            participant.socket.readyState === WebSocket.OPEN
          ) {
            sendJson(participant.socket, {
              type: 'session:kicked',
              sessionId,
              reason: 'Removed from session by Master Controller.',
            });
            participant.socket.close(1000, 'Removed by master');
          }
          session.participants.delete(msg.participantId);
          notifyMasterParticipants(session);
          return;
        }

        if (msg.type === 'master:close_session') {
          closeSessionAndNotify(session, 'Session closed by Host.');
          return;
        }

        if (msg.type === 'master:beat') {
          if (session.lighting.status !== 'playing') return;
          const clampedBpm =
            typeof msg.detectedBpm === 'number' &&
            Number.isFinite(msg.detectedBpm)
              ? Math.max(60, Math.min(180, Math.round(msg.detectedBpm)))
              : null;
          broadcastToAudience(session, {
            type: 'session:beat',
            sessionId,
            ts: Date.now(),
            targetTime:
              typeof msg.targetTime === 'number' && Number.isFinite(msg.targetTime)
                ? msg.targetTime
                : Date.now() + (session.lighting.leadTimeMs ?? 150),
            detectedBpm: clampedBpm,
          });
          return;
        }
      }

      if (msg.type === 'client:latency') {
        const sessionId = normalizeSessionId(msg.sessionId);
        const session = sessions.get(sessionId);
        if (!session) return;
        const participant = session.participants.get(msg.participantId);
        if (!participant) return;
        if (typeof msg.rttMs === 'number' && Number.isFinite(msg.rttMs)) {
          participant.rttMs = Math.max(0, Math.min(5000, Math.round(msg.rttMs)));
          participant.lastSeenAt = Date.now();
          notifyMasterParticipants(session);
        }
        return;
      }

      if (msg.type === 'audience:join') {
        const sessionId = normalizeSessionId(msg.sessionId);
        const session = sessions.get(sessionId);
        if (!session) {
          sendJson(ws, {
            type: 'error',
            code: 'SESSION_NOT_FOUND',
            message: 'Session not found. Check the room code or scan a valid QR.',
          });
          return;
        }

        const now = Date.now();
        let participant: ServerParticipant | undefined;
        let issuedToken = '';

        // Attempt secure reconnection to existing participant slot
        if (
          typeof msg.participantId === 'string' &&
          typeof msg.participantToken === 'string'
        ) {
          const existing = session.participants.get(msg.participantId);
          if (existing) {
            if (
              timingSafeEqualsHash(
                existing.tokenHash,
                sha256(msg.participantToken)
              )
            ) {
              participant = existing;
              if (participant.socket && participant.socket !== ws) {
                const oldParticipantSocket = participant.socket;
                socketMetaMap.delete(oldParticipantSocket);
                try {
                  oldParticipantSocket.terminate();
                } catch {
                  // Ignore termination errors
                }
              }
              issuedToken = msg.participantToken;
              if (participant.cleanupTimer) {
                clearTimeout(participant.cleanupTimer);
                participant.cleanupTimer = null;
              }
              participant.status = 'connected';
              participant.lastSeenAt = now;
              participant.socket = ws;
              if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
                participant.deviceName = sanitizeText(
                  msg.deviceName,
                  participant.deviceName,
                  28
                );
              }
            } else {
              sendJson(ws, {
                type: 'error',
                code: 'INVALID_PARTICIPANT_TOKEN',
                message:
                  'Could not verify previous guest session token. Rejoin as a new guest.',
              });
              return;
            }
          }
        }

        if (!participant) {
          const participantId = generateParticipantId();
          issuedToken = generateSecretToken(16);
          const groupIndex = session.participants.size % VALID_GROUPS.length;
          const defaultGroup = VALID_GROUPS[groupIndex];
          const guestNumber = String(session.nextGuestNumber).padStart(3, '0');
          session.nextGuestNumber += 1;
          const defaultGuestName = `Guest ${guestNumber}`;
          const deviceName = sanitizeText(
            msg.deviceName,
            defaultGuestName,
            28
          );

          participant = {
            id: participantId,
            tokenHash: sha256(issuedToken),
            deviceName,
            groupId: defaultGroup,
            status: 'connected',
            screenBrightness: null,
            rttMs: null,
            joinedAt: now,
            lastSeenAt: now,
            socket: ws,
            cleanupTimer: null,
          };
          session.participants.set(participantId, participant);
        }

        socketMetaMap.set(ws, {
          role: 'audience',
          sessionId,
          participantId: participant.id,
          isAlive: true,
        });

        sendJson(ws, {
          type: 'audience:joined',
          sessionId,
          participantId: participant.id,
          participantToken: issuedToken,
          deviceName: participant.deviceName,
          groupId: participant.groupId,
          screenBrightness: participant.screenBrightness,
          lighting: session.lighting,
        });

        notifyMasterParticipants(session);
        return;
      }

      if (msg.type === 'audience:leave') {
        const sessionId = normalizeSessionId(msg.sessionId);
        const session = sessions.get(sessionId);
        if (!session) return;
        const participant = session.participants.get(msg.participantId);
        if (
          participant &&
          typeof msg.participantToken === 'string' &&
          timingSafeEqualsHash(participant.tokenHash, sha256(msg.participantToken))
        ) {
          if (participant.cleanupTimer) {
            clearTimeout(participant.cleanupTimer);
          }
          session.participants.delete(participant.id);
          const meta = socketMetaMap.get(ws);
          if (meta) {
            meta.participantId = null;
            meta.sessionId = null;
          }
          notifyMasterParticipants(session);
        }
      }
    });

    ws.on('close', () => {
      const meta = socketMetaMap.get(ws);
      socketMetaMap.delete(ws);
      if (meta?.p2pHostSessionId) {
        const room = p2pSignalingRooms.get(meta.p2pHostSessionId);
        if (room && room.hostSocket === ws) {
          p2pSignalingRooms.delete(meta.p2pHostSessionId);
        }
      }
      if (meta?.p2pGuestPeerKey) {
        const room = p2pSignalingRooms.get(meta.p2pGuestPeerKey.sessionId);
        if (room && room.guests.get(meta.p2pGuestPeerKey.peerId) === ws) {
          room.guests.delete(meta.p2pGuestPeerKey.peerId);
          if (room.hostSocket.readyState === WebSocket.OPEN) {
            room.hostSocket.send(
              JSON.stringify({
                type: 'p2p:signal',
                sessionId: meta.p2pGuestPeerKey.sessionId,
                peerId: meta.p2pGuestPeerKey.peerId,
                from: 'guest',
                data: { kind: 'signal_closed' },
              })
            );
          }
        }
      }
      if (!meta || !meta.sessionId) return;

      const session = sessions.get(meta.sessionId);
      if (!session) return;

      if (meta.role === 'master' && session.masterSocket === ws) {
        session.masterSocket = null;
        return;
      }

      if (meta.role === 'audience' && meta.participantId) {
        const participant = session.participants.get(meta.participantId);
        if (!participant || participant.socket !== ws) return;

        participant.status = 'disconnected';
        participant.socket = null;
        participant.lastSeenAt = Date.now();
        notifyMasterParticipants(session);

        // Keep slot for 5 minutes for automatic mobile wake/reconnect, then prune
        participant.cleanupTimer = setTimeout(() => {
          const currentSession = sessions.get(meta.sessionId as string);
          if (!currentSession) return;
          const currentParticipant = currentSession.participants.get(
            participant.id
          );
          if (
            currentParticipant &&
            currentParticipant.status === 'disconnected'
          ) {
            currentSession.participants.delete(participant.id);
            notifyMasterParticipants(currentSession);
          }
        }, 300000);
      }
    });
  });

  // WebSocket heartbeat to detect dropped connections
  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      const meta = socketMetaMap.get(ws);
      if (!meta) continue;
      if (!meta.isAlive) {
        ws.terminate();
        continue;
      }
      meta.isAlive = false;
      ws.ping();
    }
  }, 20000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LUMORA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LUMORA server:', err);
  process.exit(1);
});
