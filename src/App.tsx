import { useCallback, useEffect, useRef, useState } from 'react';
import { AudienceJoinPage } from './components/AudienceJoinPage';
import { AudienceScreen } from './components/AudienceScreen';
import { AutonomousScreen } from './components/AutonomousScreen';
import { HomeScreen } from './components/HomeScreen';
import { JoinShowModal } from './components/JoinShowModal';
import { MasterDashboard } from './components/MasterDashboard';
import { SettingsModal } from './components/SettingsModal';
import { ShowSetupScreen } from './components/ShowSetupScreen';
import { VersionNotesModal } from './components/VersionNotesModal';
import {
  INITIAL_AUTONOMOUS_STATE,
  INITIAL_MASTER_STATE,
  INITIAL_SETTINGS,
} from './data/presets';
import {
  extractP2PSessionIdFromInput,
  HotspotP2PGuestClient,
  HotspotP2PHostManager,
} from './engine/p2pTransport';
import { syncEngine } from './engine/syncEngine';
import {
  createRelayGuestConnection,
  createRelayHostConnection,
  RelaySocketLike,
} from './services/serverlessRelay';
import {
  AirGapPresetTokenPayload,
  createServerSession,
  extractSessionIdFromInput,
  fetchPublicConfig,
  getWebSocketUrl,
  SessionTransport,
  setActiveSessionTransport,
  setSavedBackendUrl,
  shouldUseRelayMode,
} from './services/sessionApi';
import {
  AppScreen,
  AppSettings,
  AutonomousState,
  ClientWsMessage,
  ConnectionTier,
  GroupId,
  LightingSyncState,
  OperatingMode,
  ParticipantInfo,
  ServerWsMessage,
  SocketConnectionState,
} from './types/lumora';

const INITIAL_LIGHTING_STATE: LightingSyncState = {
  showName: INITIAL_MASTER_STATE.showName,
  venue: INITIAL_MASTER_STATE.venue,
  status: INITIAL_MASTER_STATE.status,
  lightCategory: 'color',
  rgbMode: 'flashy',
  templateId: INITIAL_MASTER_STATE.templateId,
  colorId: INITIAL_MASTER_STATE.colorId,
  customHex: INITIAL_MASTER_STATE.customHex,
  colorBehavior: 'sharp',
  velocity: 100,
  hueShift: 0,
  bpm: INITIAL_MASTER_STATE.bpm,
  rhythm: INITIAL_MASTER_STATE.rhythm,
  flashDurationMs: INITIAL_MASTER_STATE.flashDurationMs,
  flashEnabled: true,
  intensity: INITIAL_MASTER_STATE.intensity,
  guestBrightness: 100,
  torchEnabled: false,
  strobeBoost: 0,
  syncEpoch: Date.now(),
  anchorTime: Date.now(),
  leadTimeMs: 150,
  waveSpanMs: 450,
  gradientStyle: 'linear',
  gradientDirection: 'forward',
  gradientBehavior: 'glide',
  gradientColors: ['#06B6D4', '#8B5CF6', '#EC4899'],
  micSyncActive: false,
  mutedGroups: [],
  updatedAt: Date.now(),
};

interface ActiveConnectionSession {
  role: 'master' | 'audience';
  sessionId: string;
  transport?: SessionTransport;
  connectionTier?: ConnectionTier;
  masterToken?: string;
  deviceName?: string;
  participantId?: string;
  participantToken?: string;
}

const SESSION_STORAGE_KEY = 'lumora_active_session_v1';
const CLOSED_ROOMS_STORAGE_KEY = 'lumora_closed_temp_rooms_v1';
const TEMP_GUEST_LOCK_KEY = 'lumora_temp_guest_lock_v1';

function markTempRoomClosed(sessionId: string): void {
  const clean = sessionId.trim().toUpperCase();
  if (!clean) return;
  try {
    const raw = window.localStorage.getItem(CLOSED_ROOMS_STORAGE_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const next = Array.from(new Set([clean, ...list])).slice(0, 40);
    window.localStorage.setItem(CLOSED_ROOMS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restrictions
  }
}

function isTempRoomMarkedClosed(sessionId: string): boolean {
  const clean = sessionId.trim().toUpperCase();
  if (!clean) return false;
  try {
    const raw = window.localStorage.getItem(CLOSED_ROOMS_STORAGE_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(clean);
  } catch {
    return false;
  }
}

function saveStoredConnection(conn: ActiveConnectionSession | null): void {
  try {
    if (!conn) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(conn));
    }
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

function loadStoredConnection(): ActiveConnectionSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveConnectionSession;
    if (
      parsed &&
      (parsed.role === 'master' || parsed.role === 'audience') &&
      typeof parsed.sessionId === 'string' &&
      parsed.sessionId.length >= 4 &&
      parsed.transport !== 'p2p' &&
      parsed.transport !== 'airgap'
    ) {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [isTempLinkGuest, setIsTempLinkGuest] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('join') || params.get('p2p') || params.get('air')) {
      return true;
    }
    try {
      return Boolean(window.sessionStorage.getItem(TEMP_GUEST_LOCK_KEY));
    } catch {
      return false;
    }
  });
  const [setupPreferredMode, setSetupPreferredMode] =
    useState<OperatingMode>('master');
  const [connectionTier, setConnectionTier] =
    useState<ConnectionTier>('online_relay');
  const [audienceReturnScreen, setAudienceReturnScreen] = useState<
    'home' | 'master'
  >('home');

  // Active real-time session state
  const [sessionId, setSessionId] = useState('');
  const [publicAppUrl, setPublicAppUrl] = useState<string | null>(null);
  const [lighting, setLighting] = useState<LightingSyncState>(
    INITIAL_LIGHTING_STATE
  );
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [assignedGroup, setAssignedGroup] = useState<GroupId>('floor');
  const [participantId, setParticipantId] = useState('');
  const [hostBrightnessOverride, setHostBrightnessOverride] = useState<
    number | null
  >(null);
  const [audienceDeviceName, setAudienceDeviceName] = useState('');
  const [audienceBeatTick, setAudienceBeatTick] = useState(0);

  // Connection & UI states
  const [connectionState, setConnectionState] =
    useState<SocketConnectionState>('idle');
  const [connectionMessage, setConnectionMessage] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Autonomous mode & settings
  const [autonomousState, setAutonomousState] = useState<AutonomousState>(
    INITIAL_AUTONOMOUS_STATE
  );
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);

  // Modals & QR Join State
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinInitialSessionId, setJoinInitialSessionId] = useState('');
  const [qrJoinSessionId, setQrJoinSessionId] = useState('');
  const [qrP2pSessionInput, setQrP2pSessionInput] = useState('');
  const [qrAirGapToken, setQrAirGapToken] = useState('');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [versionNotesOpen, setVersionNotesOpen] = useState(false);

  // Refs for WebSocket / Relay / P2P lifecycle, NTP sync & reconnect
  const wsRef = useRef<WebSocket | null>(null);
  const relayRef = useRef<RelaySocketLike | null>(null);
  const p2pHostRef = useRef<HotspotP2PHostManager | null>(null);
  const p2pGuestRef = useRef<HotspotP2PGuestClient | null>(null);
  const activeConnRef = useRef<ActiveConnectionSession | null>(null);
  const preservedMasterRef = useRef<{
    sessionId: string;
    masterToken: string;
    transport?: SessionTransport;
    connectionTier?: ConnectionTier;
  } | null>(null);
  const lightingRef = useRef<LightingSyncState>(lighting);
  lightingRef.current = lighting;
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const wakeProbeTimerRef = useRef<number | null>(null);
  const ntpBurstTimersRef = useRef<number[]>([]);
  const cueCancelRefs = useRef<(() => void)[]>([]);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastLatencyReportAtRef = useRef<number>(0);
  const pendingMasterPatchRef = useRef<Partial<LightingSyncState> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const manualDisconnectRef = useRef(false);
  const syncClientIdRef = useRef<string>(
    `CID-${Math.random().toString(36).slice(2, 9)}`
  );

  const clearNtpBurstTimers = useCallback(() => {
    for (const id of ntpBurstTimersRef.current) {
      window.clearTimeout(id);
    }
    ntpBurstTimersRef.current = [];
  }, []);

  const clearScheduledCues = useCallback(() => {
    for (const cancel of cueCancelRefs.current) {
      cancel();
    }
    cueCancelRefs.current = [];
    syncEngine.cancelAllCues();
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
    if (wakeProbeTimerRef.current !== null) {
      window.clearTimeout(wakeProbeTimerRef.current);
      wakeProbeTimerRef.current = null;
    }
    clearNtpBurstTimers();
  }, [clearNtpBurstTimers]);

  const closeTransportsOnly = useCallback(
    (manual: boolean, preserveP2pHost = false) => {
      manualDisconnectRef.current = manual;
      clearTimers();
      clearScheduledCues();

      const prevRelay = relayRef.current;
      relayRef.current = null;
      if (prevRelay) {
        try {
          prevRelay.close();
        } catch {
          // Ignore relay close errors
        }
      }

      if (!preserveP2pHost && p2pHostRef.current) {
        try {
          p2pHostRef.current.close();
        } catch {
          // Ignore P2P close errors
        }
        p2pHostRef.current = null;
      }

      if (p2pGuestRef.current) {
        try {
          p2pGuestRef.current.close();
        } catch {
          // Ignore P2P guest close errors
        }
        p2pGuestRef.current = null;
      }

      const prevWs = wsRef.current;
      wsRef.current = null;
      if (prevWs) {
        // Detach handlers first so async close never races with a newer socket
        prevWs.onopen = null;
        prevWs.onmessage = null;
        prevWs.onerror = null;
        prevWs.onclose = null;
        try {
          prevWs.close(1000, 'Client disconnect');
        } catch {
          // Ignore close errors
        }
      }
    },
    [clearScheduledCues, clearTimers]
  );

  const sendWsMessage = useCallback((msg: ClientWsMessage) => {
    if (p2pHostRef.current) {
      return p2pHostRef.current.sendMessage(msg);
    }
    if (p2pGuestRef.current && p2pGuestRef.current.isConnected()) {
      return p2pGuestRef.current.sendMessage(msg);
    }
    if (relayRef.current) {
      return relayRef.current.sendMessage(msg);
    }
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const triggerNtpSyncBurst = useCallback(
    (sendFn: (msg: ClientWsMessage) => boolean) => {
      clearNtpBurstTimers();
      const offsets = [0, 140, 290, 450];
      offsets.forEach((delay) => {
        const id = window.setTimeout(() => {
          const t0 = syncEngine.getLocalNow();
          sendFn({
            type: 'ping',
            ts: t0,
            t0,
            clientId: syncClientIdRef.current,
          });
        }, delay);
        ntpBurstTimersRef.current.push(id);
      });
    },
    [clearNtpBurstTimers]
  );

  const handleServerMessage = useCallback(
    (
      msg: ServerWsMessage,
      sendReply: (reply: ClientWsMessage) => boolean,
      targetConn?: ActiveConnectionSession | null
    ) => {
      const activeConn = targetConn ?? activeConnRef.current;

      if (msg.type === 'pong') {
        if (
          activeConn?.role === 'audience' &&
          (!msg.clientId || msg.clientId === syncClientIdRef.current)
        ) {
          const sample = syncEngine.recordPong({
            t0: typeof msg.t0 === 'number' ? msg.t0 : msg.ts,
            t1: msg.t1,
            t2: msg.t2,
            t3: syncEngine.getLocalNow(),
          });
          if (
            sample &&
            activeConn.participantId &&
            Date.now() - lastLatencyReportAtRef.current > 2500
          ) {
            lastLatencyReportAtRef.current = Date.now();
            sendReply({
              type: 'client:latency',
              sessionId: activeConn.sessionId,
              participantId: activeConn.participantId,
              participantToken: activeConn.participantToken,
              rttMs: Math.round(sample.rtt),
            });
          }
        }
        return;
      }

      if (msg.type === 'master:synced') {
        setConnectionState('connected');
        setConnectionMessage('');
        setSessionId(msg.sessionId);
        setParticipants(msg.participants);

        const pendingPatch = pendingMasterPatchRef.current;
        pendingMasterPatchRef.current = null;
        if (pendingPatch && activeConn?.masterToken) {
          setLighting({ ...msg.lighting, ...pendingPatch });
          sendReply({
            type: 'master:update',
            sessionId: msg.sessionId,
            masterToken: activeConn.masterToken,
            patch: pendingPatch,
          });
        } else {
          setLighting(msg.lighting);
        }
        return;
      }

      if (msg.type === 'master:participants_updated') {
        setParticipants(msg.participants);
        return;
      }

      if (msg.type === 'audience:joined') {
        setConnectionState('connected');
        setConnectionMessage('');
        setSessionId(msg.sessionId);
        setParticipantId(msg.participantId);
        setAudienceDeviceName(msg.deviceName);
        setAssignedGroup(msg.groupId);
        setHostBrightnessOverride(msg.screenBrightness ?? null);
        setLighting(msg.lighting);
        setScreen((prevScreen) =>
          prevScreen === 'join' ? 'audience' : prevScreen
        );

        if (activeConnRef.current) {
          const updatedConn: ActiveConnectionSession = {
            ...activeConnRef.current,
            participantId: msg.participantId,
            participantToken: msg.participantToken,
            deviceName: msg.deviceName,
          };
          activeConnRef.current = updatedConn;
          if (
            updatedConn.transport !== 'p2p' &&
            updatedConn.transport !== 'airgap'
          ) {
            saveStoredConnection(updatedConn);
          }
        }

        // Kick off initial 4-packet NTP calibration burst immediately
        triggerNtpSyncBurst(sendReply);
        return;
      }

      if (msg.type === 'session:state') {
        const nextLighting = msg.lighting;
        const targetTime = nextLighting.targetTime;
        const syncedNow = syncEngine.getSyncedNow();

        if (
          activeConn?.role === 'audience' &&
          typeof targetTime === 'number' &&
          targetTime > syncedNow + 6 &&
          targetTime - syncedNow < 2000
        ) {
          const cancel = syncEngine.scheduleCue(targetTime, () => {
            setLighting(nextLighting);
          });
          cueCancelRefs.current.push(cancel);
        } else {
          setLighting(nextLighting);
        }
        return;
      }

      if (msg.type === 'session:beat') {
        const applyBeat = () => {
          setAudienceBeatTick((t) => t + 1);
          if (typeof msg.detectedBpm === 'number') {
            setLighting((prev) => ({
              ...prev,
              bpm: msg.detectedBpm as number,
            }));
          }
        };

        const syncedNow = syncEngine.getSyncedNow();
        if (
          activeConn?.role === 'audience' &&
          typeof msg.targetTime === 'number' &&
          msg.targetTime > syncedNow + 6 &&
          msg.targetTime - syncedNow < 2000
        ) {
          const cancel = syncEngine.scheduleCue(msg.targetTime, applyBeat);
          cueCancelRefs.current.push(cancel);
        } else {
          applyBeat();
        }
        return;
      }

      if (msg.type === 'audience:group_assigned') {
        setAssignedGroup(msg.groupId);
        return;
      }

      if (msg.type === 'audience:device_settings') {
        setHostBrightnessOverride(msg.screenBrightness);
        return;
      }

      if (msg.type === 'session:kicked' || msg.type === 'session:closed') {
        const wasAudience = activeConn?.role === 'audience';
        manualDisconnectRef.current = true;
        clearTimers();
        saveStoredConnection(null);
        activeConnRef.current = null;
        setConnectionState('disconnected');
        setConnectionMessage(msg.reason);
        if (msg.type === 'session:closed') {
          markTempRoomClosed(msg.sessionId);
          preservedMasterRef.current = null;
        }
        if (wasAudience) {
          closeTransportsOnly(true);
          syncEngine.reset();
          setScreen('guest_closed');
        }
        return;
      }

      if (msg.type === 'error') {
        if (
          msg.code === 'INVALID_PARTICIPANT_TOKEN' &&
          activeConnRef.current
        ) {
          const cleanTarget: ActiveConnectionSession = {
            role: 'audience',
            transport: activeConnRef.current.transport,
            connectionTier: activeConnRef.current.connectionTier,
            sessionId: activeConnRef.current.sessionId,
            deviceName: activeConnRef.current.deviceName,
          };
          // Reconnect clean without stale token
          activeConnRef.current = cleanTarget;
          return;
        }

        if (
          msg.code === 'SESSION_NOT_FOUND' ||
          msg.code === 'UNAUTHORIZED'
        ) {
          manualDisconnectRef.current = true;
          clearTimers();
          saveStoredConnection(null);
          setConnectionState('error');
        } else {
          setConnectionState('error');
        }
        setConnectionMessage(msg.message);
      }
    },
    [clearTimers, closeTransportsOnly, triggerNtpSyncBurst]
  );

  const connectWebSocket = useCallback(
    (target: ActiveConnectionSession, isReconnect = false) => {
      closeTransportsOnly(false);

      syncEngine.reset();
      syncEngine.setHostAuthority(target.role === 'master');

      const transport: SessionTransport =
        target.transport || (shouldUseRelayMode() ? 'relay' : 'server');
      const tier: ConnectionTier =
        target.connectionTier ||
        (transport === 'p2p'
          ? 'local_p2p'
          : transport === 'airgap'
          ? 'offline_airgap'
          : 'online_relay');

      setConnectionTier(tier);
      const normalizedTarget: ActiveConnectionSession = {
        ...target,
        transport,
        connectionTier: tier,
      };
      setActiveSessionTransport(transport);
      activeConnRef.current = normalizedTarget;
      if (transport !== 'p2p' && transport !== 'airgap') {
        saveStoredConnection(normalizedTarget);
      }

      if (transport === 'airgap') {
        setConnectionState('connected');
        setConnectionMessage('');
        return;
      }

      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');
      setConnectionMessage('');

      if (transport === 'p2p' && normalizedTarget.role === 'master') {
        const manager = new HotspotP2PHostManager(
          normalizedTarget.sessionId,
          lightingRef.current,
          (msg) => {
            lastActivityAtRef.current = Date.now();
            handleServerMessage(
              msg,
              (reply) => manager.sendMessage(reply),
              normalizedTarget
            );
          },
          (connected, message) => {
            setConnectionState(connected ? 'connected' : 'disconnected');
            setConnectionMessage(message);
          }
        );
        p2pHostRef.current = manager;
        return;
      }

      if (transport === 'relay') {
        let currentRelay: RelaySocketLike | null = null;
        const onRelayStatus = (connected: boolean, message: string) => {
          if (relayRef.current !== currentRelay) return;
          if (connected) {
            reconnectAttemptRef.current = 0;
            lastActivityAtRef.current = Date.now();
            setConnectionState('connected');
            setConnectionMessage('');
            if (normalizedTarget.role === 'audience' && currentRelay) {
              triggerNtpSyncBurst((r) =>
                currentRelay ? currentRelay.sendMessage(r) : false
              );
            }
          } else {
            if (manualDisconnectRef.current || !activeConnRef.current) {
              setConnectionState('disconnected');
              setConnectionMessage(message);
              return;
            }
            const attempt = reconnectAttemptRef.current;
            reconnectAttemptRef.current = attempt + 1;
            const delayMs = Math.min(5000, 900 * Math.pow(1.5, attempt));
            setConnectionState('reconnecting');
            setConnectionMessage(message);
            reconnectTimerRef.current = window.setTimeout(() => {
              if (activeConnRef.current && !manualDisconnectRef.current) {
                connectWebSocket(activeConnRef.current, true);
              }
            }, delayMs);
          }
        };

        if (normalizedTarget.role === 'master') {
          currentRelay = createRelayHostConnection(
            normalizedTarget.sessionId,
            lightingRef.current,
            (msg) => {
              if (relayRef.current !== currentRelay) return;
              lastActivityAtRef.current = Date.now();
              handleServerMessage(
                msg,
                (reply) =>
                  currentRelay ? currentRelay.sendMessage(reply) : false,
                normalizedTarget
              );
            },
            onRelayStatus
          );
        } else {
          currentRelay = createRelayGuestConnection(
            {
              sessionId: normalizedTarget.sessionId,
              deviceName: normalizedTarget.deviceName || '',
              participantId: normalizedTarget.participantId,
              participantToken: normalizedTarget.participantToken,
            },
            (msg) => {
              if (relayRef.current !== currentRelay) return;
              lastActivityAtRef.current = Date.now();
              handleServerMessage(
                msg,
                (reply) =>
                  currentRelay ? currentRelay.sendMessage(reply) : false,
                normalizedTarget
              );
            },
            onRelayStatus
          );

          heartbeatTimerRef.current = window.setInterval(() => {
            if (relayRef.current === currentRelay && currentRelay?.isConnected()) {
              const t0 = syncEngine.getLocalNow();
              currentRelay.sendMessage({
                type: 'ping',
                ts: t0,
                t0,
                clientId: syncClientIdRef.current,
              });
            }
          }, 4000);
        }
        relayRef.current = currentRelay;
        return;
      }

      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;
      lastActivityAtRef.current = Date.now();

      connectTimeoutRef.current = window.setTimeout(() => {
        if (wsRef.current === ws && ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.close();
          } catch {
            // Trigger reconnect via onclose
          }
        }
      }, 8000);

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        if (connectTimeoutRef.current !== null) {
          window.clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        reconnectAttemptRef.current = 0;
        lastActivityAtRef.current = Date.now();

        if (target.role === 'master' && target.masterToken) {
          ws.send(
            JSON.stringify({
              type: 'master:auth',
              sessionId: target.sessionId,
              masterToken: target.masterToken,
            } satisfies ClientWsMessage)
          );
        } else if (target.role === 'audience') {
          ws.send(
            JSON.stringify({
              type: 'audience:join',
              sessionId: target.sessionId,
              deviceName: target.deviceName || '',
              participantId: target.participantId,
              participantToken: target.participantToken,
            } satisfies ClientWsMessage)
          );
        }

        const pingIntervalMs = target.role === 'audience' ? 4000 : 8000;
        heartbeatTimerRef.current = window.setInterval(() => {
          if (wsRef.current !== ws) return;
          if (ws.readyState === WebSocket.OPEN) {
            if (Date.now() - lastActivityAtRef.current > 24000) {
              try {
                ws.close();
              } catch {
                // Force reconnect via onclose
              }
              return;
            }
            const t0 = syncEngine.getLocalNow();
            ws.send(
              JSON.stringify({
                type: 'ping',
                ts: t0,
                t0,
                clientId: syncClientIdRef.current,
              } satisfies ClientWsMessage)
            );
          }
        }, pingIntervalMs);
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        lastActivityAtRef.current = Date.now();
        if (wakeProbeTimerRef.current !== null) {
          window.clearTimeout(wakeProbeTimerRef.current);
          wakeProbeTimerRef.current = null;
        }

        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(event.data) as ServerWsMessage;
        } catch {
          return;
        }

        handleServerMessage(
          msg,
          (reply) => {
            if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(reply));
              return true;
            }
            return false;
          },
          normalizedTarget
        );
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setConnectionMessage('WebSocket connection error.');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        clearTimers();
        wsRef.current = null;

        if (manualDisconnectRef.current || !activeConnRef.current) {
          return;
        }

        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = attempt + 1;
        const delayMs = Math.min(5000, 600 * Math.pow(1.5, attempt));
        setConnectionState('reconnecting');

        reconnectTimerRef.current = window.setTimeout(() => {
          if (activeConnRef.current && !manualDisconnectRef.current) {
            connectWebSocket(activeConnRef.current, true);
          }
        }, delayMs);
      };
    },
    [clearTimers, closeTransportsOnly, handleServerMessage, triggerNtpSyncBurst]
  );

  // Instant reconnect & NTP sync burst on mobile wake / tab visibility / network recovery
  useEffect(() => {
    const verifyOrReconnect = () => {
      const target = activeConnRef.current;
      if (!target || manualDisconnectRef.current) return;

      if (target.transport === 'airgap') return;

      if (target.transport === 'p2p') {
        if (target.role === 'audience' && p2pGuestRef.current) {
          if (p2pGuestRef.current.isConnected()) {
            triggerNtpSyncBurst((r) => p2pGuestRef.current!.sendMessage(r));
          } else {
            setConnectionState('disconnected');
            setConnectionMessage('Host P2P link dropped. Running on local drift.');
          }
        }
        return;
      }

      if (target.transport === 'relay') {
        if (!relayRef.current || !relayRef.current.isConnected()) {
          reconnectAttemptRef.current = 0;
          connectWebSocket(target, true);
        } else if (target.role === 'audience') {
          triggerNtpSyncBurst((r) => relayRef.current!.sendMessage(r));
        }
        return;
      }

      const ws = wsRef.current;
      if (
        !ws ||
        ws.readyState === WebSocket.CLOSED ||
        ws.readyState === WebSocket.CLOSING
      ) {
        reconnectAttemptRef.current = 0;
        connectWebSocket(target, true);
        return;
      }

      if (ws.readyState === WebSocket.OPEN) {
        const sentAt = Date.now();
        if (target.role === 'audience') {
          triggerNtpSyncBurst((r) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(r));
              return true;
            }
            return false;
          });
        } else {
          try {
            const t0 = syncEngine.getLocalNow();
            ws.send(
              JSON.stringify({
                type: 'ping',
                ts: t0,
                t0,
                clientId: syncClientIdRef.current,
              } satisfies ClientWsMessage)
            );
          } catch {
            connectWebSocket(target, true);
            return;
          }
        }

        if (wakeProbeTimerRef.current !== null) {
          window.clearTimeout(wakeProbeTimerRef.current);
        }
        wakeProbeTimerRef.current = window.setTimeout(() => {
          if (
            activeConnRef.current &&
            !manualDisconnectRef.current &&
            lastActivityAtRef.current < sentAt
          ) {
            reconnectAttemptRef.current = 0;
            connectWebSocket(activeConnRef.current, true);
          }
        }, 3000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        verifyOrReconnect();
      }
    };

    window.addEventListener('online', verifyOrReconnect);
    window.addEventListener('focus', verifyOrReconnect);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', verifyOrReconnect);
      window.removeEventListener('focus', verifyOrReconnect);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [connectWebSocket, triggerNtpSyncBurst]);

  // Detect QR join URL parameter (?join=LMR-XXXXXXXX&server=...&mode=relay), restore active tab session, and fetch public URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const serverParam = params.get('server');
    const modeParam = params.get('mode');
    if (serverParam) {
      setSavedBackendUrl(serverParam);
      setActiveSessionTransport('server');
    } else if (modeParam === 'relay') {
      setActiveSessionTransport('relay');
    }

    fetchPublicConfig().then(({ publicAppUrl: url }) => {
      setPublicAppUrl(url);
    });

    const joinParam = params.get('join');
    const p2pParam = params.get('p2p');
    const airParam = params.get('air');

    if (p2pParam) {
      const cleanedP2p =
        extractP2PSessionIdFromInput(p2pParam) ||
        p2pParam.trim().toUpperCase();
      setIsTempLinkGuest(true);
      setQrAirGapToken('');
      if (cleanedP2p && cleanedP2p.length >= 4) {
        setQrP2pSessionInput(cleanedP2p);
        setQrJoinSessionId(cleanedP2p);
        try {
          window.sessionStorage.setItem(TEMP_GUEST_LOCK_KEY, cleanedP2p);
        } catch {
          // ignore
        }
        setScreen(
          isTempRoomMarkedClosed(cleanedP2p) ? 'guest_closed' : 'join'
        );
      } else {
        setQrP2pSessionInput('');
        setQrJoinSessionId('');
        setScreen('guest_closed');
      }
      if (serverParam) {
        const safeParams = new URLSearchParams();
        if (cleanedP2p) safeParams.set('p2p', cleanedP2p);
        if (modeParam) safeParams.set('mode', modeParam);
        const keptUrl = `${window.location.pathname}?${safeParams.toString()}${window.location.hash}`;
        window.history.replaceState({}, '', keptUrl);
      }
    } else if (airParam) {
      setIsTempLinkGuest(true);
      setQrAirGapToken(airParam);
      setQrP2pSessionInput('');
      setQrJoinSessionId('AIR-GAP');
      try {
        window.sessionStorage.setItem(TEMP_GUEST_LOCK_KEY, 'AIR-GAP');
      } catch {
        // ignore
      }
      setScreen('join');
    } else if (joinParam) {
      const cleaned = extractSessionIdFromInput(joinParam);
      setQrP2pSessionInput('');
      setQrAirGapToken('');
      if (cleaned) {
        setIsTempLinkGuest(true);
        try {
          window.sessionStorage.setItem(TEMP_GUEST_LOCK_KEY, cleaned);
        } catch {
          // ignore
        }
        setQrJoinSessionId(cleaned);
        setScreen(isTempRoomMarkedClosed(cleaned) ? 'guest_closed' : 'join');
      } else {
        setIsTempLinkGuest(true);
        setScreen('guest_closed');
      }
      // Preserve ?join= temp link in address bar so refresh never exposes bare main URL
      if (serverParam) {
        const safeParams = new URLSearchParams();
        if (cleaned) safeParams.set('join', cleaned);
        if (modeParam) safeParams.set('mode', modeParam);
        const keptUrl = `${window.location.pathname}?${safeParams.toString()}${window.location.hash}`;
        window.history.replaceState({}, '', keptUrl);
      }
    } else if (serverParam || modeParam) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    } else {
      const stored = loadStoredConnection();
      if (stored) {
        if (stored.role === 'audience' && isTempRoomMarkedClosed(stored.sessionId)) {
          saveStoredConnection(null);
          setQrJoinSessionId(stored.sessionId);
          setScreen('guest_closed');
        } else {
          setSessionId(stored.sessionId);
          if (stored.role === 'master' && stored.masterToken) {
            preservedMasterRef.current = {
              sessionId: stored.sessionId,
              masterToken: stored.masterToken,
              transport: stored.transport,
              connectionTier: stored.connectionTier,
            };
            setScreen('master');
            connectWebSocket(stored, true);
          } else if (stored.role === 'audience') {
            setAudienceDeviceName(stored.deviceName || '');
            setParticipantId(stored.participantId || '');
            setScreen('audience');
            connectWebSocket(stored, true);
          }
        }
      } else {
        try {
          const lockedRoom = window.sessionStorage.getItem(TEMP_GUEST_LOCK_KEY);
          if (lockedRoom) {
            setIsTempLinkGuest(true);
            setQrJoinSessionId(lockedRoom);
            setScreen('guest_closed');
          }
        } catch {
          // ignore
        }
      }
    }

    return () => {
      closeTransportsOnly(true);
    };
  }, [closeTransportsOnly, connectWebSocket]);

  const handleOpenSetup = (preselectedMode?: OperatingMode) => {
    if (preselectedMode) {
      setSetupPreferredMode(preselectedMode);
    }
    setSetupError('');
    setScreen('setup');
  };

  const handleLaunchShow = async ({
    showName,
    venue,
    mode,
    connectionTier: selectedTier,
  }: {
    showName: string;
    venue: string;
    mode: OperatingMode;
    connectionTier: ConnectionTier;
  }) => {
    if (mode === 'autonomous') {
      setAutonomousState((prev) => ({
        ...prev,
        showName,
        outputTarget: settings.defaultOutputTarget,
      }));
      setScreen('autonomous');
      return;
    }

    setConnectionTier(selectedTier);
    setSetupError('');

    if (selectedTier === 'local_p2p') {
      const p2pId = `P2P-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const p2pToken = `MT-${Math.random().toString(36).slice(2, 12).toUpperCase()}`;
      const now = syncEngine.getLocalNow();
      const initialP2PLighting: LightingSyncState = {
        ...lightingRef.current,
        showName: showName.trim() || 'Party Sync',
        venue: venue.trim() || 'Hotspot LAN',
        status: 'playing',
        syncEpoch: now,
        anchorTime: now,
        updatedAt: Date.now(),
      };
      preservedMasterRef.current = {
        sessionId: p2pId,
        masterToken: p2pToken,
        transport: 'p2p',
        connectionTier: 'local_p2p',
      };
      setSessionId(p2pId);
      setLighting(initialP2PLighting);
      setParticipants([]);
      setScreen('master');
      connectWebSocket({
        role: 'master',
        transport: 'p2p',
        connectionTier: 'local_p2p',
        sessionId: p2pId,
        masterToken: p2pToken,
      });
      return;
    }

    if (selectedTier === 'offline_airgap') {
      closeTransportsOnly(true);
      syncEngine.reset();
      syncEngine.setHostAuthority(true);
      const now = syncEngine.getLocalNow();
      const airGapId = 'AIR-GAP';
      const airToken = 'AIR-HOST';
      const initialAirLighting: LightingSyncState = {
        ...lightingRef.current,
        showName: showName.trim() || 'Air-Gap Show',
        venue: venue.trim() || 'Offline Venue',
        status: 'playing',
        syncEpoch: now,
        anchorTime: now,
        updatedAt: Date.now(),
      };
      activeConnRef.current = {
        role: 'master',
        transport: 'airgap',
        connectionTier: 'offline_airgap',
        sessionId: airGapId,
        masterToken: airToken,
      };
      preservedMasterRef.current = {
        sessionId: airGapId,
        masterToken: airToken,
        transport: 'airgap',
        connectionTier: 'offline_airgap',
      };
      setSessionId(airGapId);
      setLighting(initialAirLighting);
      setParticipants([]);
      setConnectionState('connected');
      setConnectionMessage('');
      setScreen('master');
      return;
    }

    setCreatingSession(true);
    try {
      const created = await createServerSession({
        showName,
        venue,
        templateId: lighting.templateId,
        colorId: lighting.colorId,
        customHex: lighting.customHex,
        bpm: lighting.bpm,
        rhythm: lighting.rhythm,
        flashDurationMs: lighting.flashDurationMs,
        intensity: lighting.intensity,
      });

      preservedMasterRef.current = {
        sessionId: created.sessionId,
        masterToken: created.masterToken,
        transport: created.transport,
        connectionTier: 'online_relay',
      };
      setSessionId(created.sessionId);
      setLighting({
        ...created.lighting,
        anchorTime:
          created.lighting.anchorTime ?? created.lighting.syncEpoch ?? Date.now(),
      });
      setParticipants([]);
      setScreen('master');

      connectWebSocket({
        role: 'master',
        transport: created.transport,
        connectionTier: 'online_relay',
        sessionId: created.sessionId,
        masterToken: created.masterToken,
      });
    } catch (err) {
      setSetupError(
        err instanceof Error
          ? err.message
          : 'Could not start session on server.'
      );
    } finally {
      setCreatingSession(false);
    }
  };

  const handleJoinAudienceSession = (
    {
      sessionId: targetSessionId,
      deviceName,
    }: {
      sessionId: string;
      deviceName: string;
    },
    waitForJoinConfirmation = false
  ) => {
    setJoinModalOpen(false);
    preservedMasterRef.current = null;
    setAudienceReturnScreen('home');
    setConnectionTier('online_relay');
    setSessionId(targetSessionId);
    setAudienceDeviceName(deviceName);
    setParticipantId('');
    setHostBrightnessOverride(null);
    if (!waitForJoinConfirmation) {
      setScreen('audience');
    }

    connectWebSocket({
      role: 'audience',
      transport: shouldUseRelayMode() ? 'relay' : 'server',
      connectionTier: 'online_relay',
      sessionId: targetSessionId,
      deviceName,
    });
  };

  const handleJoinP2PSession = async ({
    sessionId: targetP2pId,
    deviceName,
  }: {
    sessionId: string;
    deviceName: string;
  }): Promise<void> => {
    const cleanedId =
      extractP2PSessionIdFromInput(targetP2pId) ||
      targetP2pId.trim().toUpperCase();
    if (!cleanedId) {
      throw new Error('Invalid Hotspot P2P room link.');
    }
    if (isTempRoomMarkedClosed(cleanedId)) {
      setScreen('guest_closed');
      throw new Error('This temporary room has closed.');
    }

    closeTransportsOnly(true);
    syncEngine.reset();
    syncEngine.setHostAuthority(false);
    preservedMasterRef.current = null;
    setAudienceReturnScreen('home');
    setConnectionTier('local_p2p');
    setActiveSessionTransport('p2p');
    setConnectionState('connecting');
    setConnectionMessage('');

    const guestClient = new HotspotP2PGuestClient();
    p2pGuestRef.current = guestClient;

    const connTarget: ActiveConnectionSession = {
      role: 'audience',
      transport: 'p2p',
      connectionTier: 'local_p2p',
      sessionId: cleanedId,
      deviceName,
    };
    activeConnRef.current = connTarget;
    setSessionId(cleanedId);
    setAudienceDeviceName(deviceName || 'P2P Guest');

    try {
      await guestClient.connectViaOneScan({
        sessionId: cleanedId,
        deviceName,
        onServerMessage: (msg) => {
          lastActivityAtRef.current = Date.now();
          handleServerMessage(
            msg,
            (reply) => guestClient.sendMessage(reply),
            activeConnRef.current
          );
        },
        onStatusChange: (connected, message) => {
          setConnectionState(connected ? 'connected' : 'disconnected');
          setConnectionMessage(message);
          if (!connected && heartbeatTimerRef.current !== null) {
            window.clearInterval(heartbeatTimerRef.current);
            heartbeatTimerRef.current = null;
          }
        },
      });
    } catch (err) {
      closeTransportsOnly(true);
      activeConnRef.current = null;
      setConnectionState('error');
      throw err;
    }

    setJoinModalOpen(false);
    setScreen('audience');
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
    }
    heartbeatTimerRef.current = window.setInterval(() => {
      if (p2pGuestRef.current && p2pGuestRef.current.isConnected()) {
        const t0 = syncEngine.getLocalNow();
        p2pGuestRef.current.sendMessage({
          type: 'ping',
          ts: t0,
          t0,
          clientId: syncClientIdRef.current,
        });
      }
    }, 3000);
  };

  const handleJoinAirGap = ({
    preset,
    deviceName,
    zone,
  }: {
    preset: AirGapPresetTokenPayload;
    deviceName: string;
    zone: GroupId;
  }) => {
    closeTransportsOnly(true);
    syncEngine.reset();
    syncEngine.setHostAuthority(false);
    preservedMasterRef.current = null;
    setJoinModalOpen(false);
    setAudienceReturnScreen('home');
    setConnectionTier('offline_airgap');
    setActiveSessionTransport('airgap');
    const anchor = syncEngine.lockAirGapAnchor();

    activeConnRef.current = {
      role: 'audience',
      transport: 'airgap',
      connectionTier: 'offline_airgap',
      sessionId: 'AIR-GAP',
      deviceName,
    };

    setSessionId('AIR-GAP');
    setParticipantId('AIR-LOCAL');
    setAudienceDeviceName(deviceName || 'Air-Gap Node');
    setAssignedGroup(zone);
    setHostBrightnessOverride(null);
    setLighting((prev) => ({
      ...prev,
      showName: preset.showName || 'Air-Gap Show',
      venue: 'Zero-Data Mode',
      status: 'playing',
      templateId: preset.templateId,
      colorId: preset.colorId,
      customHex: preset.customHex,
      bpm: preset.bpm,
      rhythm: preset.rhythm,
      intensity: preset.intensity,
      syncEpoch: anchor,
      anchorTime: anchor,
      updatedAt: Date.now(),
    }));
    setConnectionState('connected');
    setConnectionMessage('');
    setScreen('audience');
  };

  const handleMasterUpdateLighting = (patch: Partial<LightingSyncState>) => {
    const prev = lightingRef.current;
    const now = syncEngine.getSyncedNow();
    const leadMs = patch.leadTimeMs ?? prev.leadTimeMs ?? 150;
    const targetTime = now + leadMs;

    const shouldReanchor =
      patch.anchorTime !== undefined ||
      patch.syncEpoch !== undefined ||
      (patch.status === 'playing' && prev.status !== 'playing') ||
      (typeof patch.bpm === 'number' && patch.bpm !== prev.bpm);

    const nextAnchor =
      patch.anchorTime ??
      patch.syncEpoch ??
      (shouldReanchor ? targetTime : prev.anchorTime ?? prev.syncEpoch ?? now);

    const enrichedPatch: Partial<LightingSyncState> = {
      ...patch,
      anchorTime: nextAnchor,
      syncEpoch: nextAnchor,
      targetTime,
    };

    setLighting((current) => ({
      ...current,
      ...enrichedPatch,
      updatedAt: Date.now(),
    }));

    const conn = activeConnRef.current;
    if (
      conn?.role === 'master' &&
      conn.masterToken &&
      conn.transport !== 'airgap'
    ) {
      const sent = sendWsMessage({
        type: 'master:update',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        patch: enrichedPatch,
      });
      if (!sent) {
        pendingMasterPatchRef.current = {
          ...(pendingMasterPatchRef.current || {}),
          ...enrichedPatch,
        };
      }
    }
  };

  const handleEmitHostBeat = (detectedBpm?: number | null) => {
    const conn = activeConnRef.current;
    if (
      conn?.role === 'master' &&
      conn.masterToken &&
      conn.transport !== 'airgap'
    ) {
      const targetTime =
        syncEngine.getSyncedNow() + (lightingRef.current.leadTimeMs ?? 150);
      sendWsMessage({
        type: 'master:beat',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        detectedBpm,
        targetTime,
      });
    }
  };

  const handleAssignParticipantGroup = (
    targetParticipantId: string,
    groupId: GroupId
  ) => {
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      sendWsMessage({
        type: 'master:assign_group',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        participantId: targetParticipantId,
        groupId,
      });
    }
  };

  const handleRemoveParticipant = (targetParticipantId: string) => {
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      sendWsMessage({
        type: 'master:kick_participant',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        participantId: targetParticipantId,
      });
    }
  };

  const handleCloseMasterSession = () => {
    const conn = activeConnRef.current;
    const needsFlushDelay =
      conn?.transport === 'relay' || conn?.transport === 'p2p';
    if (
      conn?.role === 'master' &&
      conn.masterToken &&
      conn.transport !== 'airgap'
    ) {
      markTempRoomClosed(conn.sessionId);
      sendWsMessage({
        type: 'master:close_session',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
      });
    }
    syncEngine.reset();
    saveStoredConnection(null);
    pendingMasterPatchRef.current = null;
    activeConnRef.current = null;
    preservedMasterRef.current = null;
    setParticipants([]);
    setSessionId('');
    setConnectionState('idle');
    setScreen('home');

    if (needsFlushDelay) {
      // Allow MQTT/P2P session:closed broadcast to flush before closing socket
      window.setTimeout(() => closeTransportsOnly(true), 180);
    } else {
      closeTransportsOnly(true);
    }
  };

  const handlePreviewAudience = () => {
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      preservedMasterRef.current = {
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        transport: conn.transport,
        connectionTier: conn.connectionTier,
      };
    }

    setAudienceReturnScreen('master');
    setScreen('audience');
    if (
      conn?.transport === 'relay' ||
      conn?.transport === 'p2p' ||
      conn?.transport === 'airgap'
    ) {
      // Keep the Host relay/P2P/Air-Gap controller alive while previewing Guest view
      setAudienceDeviceName('Host Preview');
      return;
    }
    connectWebSocket({
      role: 'audience',
      transport: conn?.transport,
      connectionTier: conn?.connectionTier,
      sessionId,
      deviceName: 'Host Preview',
    });
  };

  const handleLeaveAudience = () => {
    const conn = activeConnRef.current;
    if (
      audienceReturnScreen === 'master' &&
      preservedMasterRef.current !== null
    ) {
      const masterCreds = preservedMasterRef.current;
      if (
        conn?.role === 'master' &&
        (masterCreds.transport === 'relay' ||
          masterCreds.transport === 'p2p' ||
          masterCreds.transport === 'airgap')
      ) {
        setScreen('master');
        return;
      }
      if (
        conn?.role === 'audience' &&
        conn.participantId &&
        conn.participantToken
      ) {
        sendWsMessage({
          type: 'audience:leave',
          sessionId: conn.sessionId,
          participantId: conn.participantId,
          participantToken: conn.participantToken,
        });
      }
      closeTransportsOnly(true);
      activeConnRef.current = null;
      setScreen('master');
      connectWebSocket({
        role: 'master',
        transport: masterCreds.transport,
        connectionTier: masterCreds.connectionTier,
        sessionId: masterCreds.sessionId,
        masterToken: masterCreds.masterToken,
      });
      return;
    }

    if (
      conn?.role === 'audience' &&
      conn.participantId &&
      conn.participantToken
    ) {
      sendWsMessage({
        type: 'audience:leave',
        sessionId: conn.sessionId,
        participantId: conn.participantId,
        participantToken: conn.participantToken,
      });
    }

    closeTransportsOnly(true);
    syncEngine.reset();
    activeConnRef.current = null;
    saveStoredConnection(null);
    setConnectionState('idle');
    setConnectionMessage('');
    if (isTempLinkGuest) {
      setScreen('guest_closed');
    } else {
      setScreen('home');
    }
  };

  const handleManualReconnect = () => {
    if (activeConnRef.current) {
      reconnectAttemptRef.current = 0;
      connectWebSocket(activeConnRef.current, false);
    }
  };

  const handleResetDefaults = () => {
    setAutonomousState(INITIAL_AUTONOMOUS_STATE);
    setSettings(INITIAL_SETTINGS);
  };

  return (
    <div
      className={`min-h-[100dvh] bg-[#06060B] text-slate-100 ${
        settings.highContrastLabels ? 'contrast-125' : ''
      }`}
    >
      {screen === 'home' && (
        <HomeScreen
          onCreateShow={handleOpenSetup}
          onOpenJoinShow={() => {
            setJoinInitialSessionId('');
            setJoinModalOpen(true);
          }}
          onOpenSettings={() => setSettingsModalOpen(true)}
        />
      )}

      {screen === 'setup' && (
        <ShowSetupScreen
          initialShowName={lighting.showName}
          initialVenue={lighting.venue}
          initialMode={setupPreferredMode}
          initialTier={connectionTier}
          isCreating={creatingSession}
          errorMessage={setupError}
          onBack={() => setScreen('home')}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onLaunchShow={handleLaunchShow}
        />
      )}

      {screen === 'master' && (
        <MasterDashboard
          sessionId={sessionId}
          publicAppUrl={publicAppUrl}
          connectionTier={connectionTier}
          lighting={lighting}
          participants={participants}
          connectionState={connectionState}
          connectionError={connectionMessage}
          onUpdateLighting={handleMasterUpdateLighting}
          onEmitHostBeat={handleEmitHostBeat}
          onAssignParticipantGroup={handleAssignParticipantGroup}
          onRemoveParticipant={handleRemoveParticipant}
          onCloseSession={handleCloseMasterSession}
          onReconnect={handleManualReconnect}
          onPreviewAudience={handlePreviewAudience}
          onOpenSettings={() => setSettingsModalOpen(true)}
        />
      )}

      {(screen === 'join' || screen === 'guest_closed') && (
        <AudienceJoinPage
          sessionId={qrJoinSessionId || sessionId}
          p2pSessionInput={qrP2pSessionInput}
          airGapToken={qrAirGapToken}
          isConnecting={connectionState === 'connecting'}
          isClosedLock={
            screen === 'guest_closed' ||
            isTempRoomMarkedClosed(qrJoinSessionId || sessionId)
          }
          connectionError={
            connectionState === 'error' || connectionState === 'disconnected'
              ? connectionMessage
              : ''
          }
          onJoinShow={(params) => handleJoinAudienceSession(params, true)}
          onJoinP2PSession={handleJoinP2PSession}
          onJoinAirGap={handleJoinAirGap}
        />
      )}

      {screen === 'audience' && (
        <AudienceScreen
          sessionId={sessionId}
          participantId={participantId}
          deviceName={audienceDeviceName}
          assignedGroup={assignedGroup}
          connectionTier={connectionTier}
          hostBrightnessOverride={hostBrightnessOverride}
          lighting={lighting}
          beatTick={audienceBeatTick}
          connectionState={connectionState}
          statusMessage={connectionMessage}
          onChangeLocalZone={setAssignedGroup}
          onLeaveShow={handleLeaveAudience}
          onReconnect={handleManualReconnect}
        />
      )}

      {screen === 'autonomous' && (
        <AutonomousScreen
          state={autonomousState}
          onUpdateState={setAutonomousState}
          onExit={() => setScreen('home')}
          onOpenSettings={() => setSettingsModalOpen(true)}
        />
      )}

      <JoinShowModal
        isOpen={joinModalOpen}
        initialSessionId={joinInitialSessionId}
        onClose={() => setJoinModalOpen(false)}
        onJoinSession={handleJoinAudienceSession}
        onJoinP2PSession={handleJoinP2PSession}
        onJoinAirGap={handleJoinAirGap}
      />

      {screen !== 'audience' &&
        screen !== 'join' &&
        screen !== 'guest_closed' && (
          <SettingsModal
            isOpen={settingsModalOpen}
            settings={settings}
            onUpdateSettings={setSettings}
            onResetDefaults={handleResetDefaults}
            onOpenVersionNotes={() => {
              setSettingsModalOpen(false);
              setVersionNotesOpen(true);
            }}
            onClose={() => setSettingsModalOpen(false)}
          />
        )}

      <VersionNotesModal
        isOpen={versionNotesOpen}
        onBackToSettings={() => {
          setVersionNotesOpen(false);
          setSettingsModalOpen(true);
        }}
        onClose={() => setVersionNotesOpen(false)}
      />
    </div>
  );
}
