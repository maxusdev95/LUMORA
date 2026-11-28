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
  createRelayGuestConnection,
  createRelayHostConnection,
  RelaySocketLike,
} from './services/serverlessRelay';
import {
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
  masterToken?: string;
  deviceName?: string;
  participantId?: string;
  participantToken?: string;
}

const SESSION_STORAGE_KEY = 'lumora_active_session_v1';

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
      parsed.sessionId.length >= 4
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
  const [setupPreferredMode, setSetupPreferredMode] =
    useState<OperatingMode>('master');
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
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [versionNotesOpen, setVersionNotesOpen] = useState(false);

  // Refs for WebSocket / Relay lifecycle, reconnect, and preserved master credentials
  const wsRef = useRef<WebSocket | null>(null);
  const relayRef = useRef<RelaySocketLike | null>(null);
  const activeConnRef = useRef<ActiveConnectionSession | null>(null);
  const preservedMasterRef = useRef<{
    sessionId: string;
    masterToken: string;
    transport?: SessionTransport;
  } | null>(null);
  const lightingRef = useRef<LightingSyncState>(lighting);
  lightingRef.current = lighting;
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const wakeProbeTimerRef = useRef<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const pendingMasterPatchRef = useRef<Partial<LightingSyncState> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const manualDisconnectRef = useRef(false);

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
  }, []);

  const closeSocketOnly = useCallback(
    (manual: boolean) => {
      manualDisconnectRef.current = manual;
      clearTimers();
      const prevRelay = relayRef.current;
      relayRef.current = null;
      if (prevRelay) {
        try {
          prevRelay.close();
        } catch {
          // Ignore relay close errors
        }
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
    [clearTimers]
  );

  const sendWsMessage = useCallback((msg: ClientWsMessage) => {
    if (relayRef.current) {
      return relayRef.current.sendMessage(msg);
    }
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const connectWebSocket = useCallback(
    (target: ActiveConnectionSession, isReconnect = false) => {
      closeSocketOnly(false);
      const transport: SessionTransport =
        target.transport || (shouldUseRelayMode() ? 'relay' : 'server');
      const normalizedTarget: ActiveConnectionSession = {
        ...target,
        transport,
      };
      setActiveSessionTransport(transport);
      activeConnRef.current = normalizedTarget;
      saveStoredConnection(normalizedTarget);
      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');
      setConnectionMessage('');

      const handleServerMessage = (
        msg: ServerWsMessage,
        sendReply: (reply: ClientWsMessage) => boolean
      ) => {
        if (msg.type === 'pong') return;

        if (msg.type === 'master:synced') {
          setConnectionState('connected');
          setConnectionMessage('');
          setSessionId(msg.sessionId);
          setParticipants(msg.participants);

          const pendingPatch = pendingMasterPatchRef.current;
          pendingMasterPatchRef.current = null;
          if (pendingPatch && normalizedTarget.masterToken) {
            setLighting({ ...msg.lighting, ...pendingPatch });
            sendReply({
              type: 'master:update',
              sessionId: msg.sessionId,
              masterToken: normalizedTarget.masterToken,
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
            saveStoredConnection(updatedConn);
          }
          return;
        }

        if (msg.type === 'session:state') {
          setLighting(msg.lighting);
          return;
        }

        if (msg.type === 'session:beat') {
          setAudienceBeatTick((t) => t + 1);
          if (typeof msg.detectedBpm === 'number') {
            setLighting((prev) => ({
              ...prev,
              bpm: msg.detectedBpm as number,
            }));
          }
          return;
        }

        if (msg.type === 'audience:group_assigned') {
          setAssignedGroup(msg.groupId);
          return;
        }

        if (msg.type === 'audience:device_settings') {
          return;
        }

        if (msg.type === 'session:kicked' || msg.type === 'session:closed') {
          manualDisconnectRef.current = true;
          clearTimers();
          saveStoredConnection(null);
          activeConnRef.current = null;
          setConnectionState('disconnected');
          setConnectionMessage(msg.reason);
          if (msg.type === 'session:closed') {
            preservedMasterRef.current = null;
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
              sessionId: activeConnRef.current.sessionId,
              deviceName: activeConnRef.current.deviceName,
            };
            connectWebSocket(cleanTarget, true);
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
      };

      if (transport === 'relay') {
        let currentRelay: RelaySocketLike | null = null;
        const onRelayStatus = (connected: boolean, message: string) => {
          if (relayRef.current !== currentRelay) return;
          if (connected) {
            reconnectAttemptRef.current = 0;
            lastActivityAtRef.current = Date.now();
            setConnectionState('connected');
            setConnectionMessage('');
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
              handleServerMessage(msg, (reply) =>
                currentRelay ? currentRelay.sendMessage(reply) : false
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
              handleServerMessage(msg, (reply) =>
                currentRelay ? currentRelay.sendMessage(reply) : false
              );
            },
            onRelayStatus
          );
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
            ws.send(
              JSON.stringify({
                type: 'ping',
                ts: Date.now(),
              } satisfies ClientWsMessage)
            );
          }
        }, 8000);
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

        handleServerMessage(msg, (reply) => {
          if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(reply));
            return true;
          }
          return false;
        });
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
    [clearTimers, closeSocketOnly]
  );

  // Instant reconnect on mobile wake / tab visibility / network recovery
  useEffect(() => {
    const verifyOrReconnect = () => {
      const target = activeConnRef.current;
      if (!target || manualDisconnectRef.current) return;

      if (target.transport === 'relay') {
        if (!relayRef.current || !relayRef.current.isConnected()) {
          reconnectAttemptRef.current = 0;
          connectWebSocket(target, true);
        }
        return;
      }

      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        reconnectAttemptRef.current = 0;
        connectWebSocket(target, true);
        return;
      }

      if (ws.readyState === WebSocket.OPEN) {
        const sentAt = Date.now();
        try {
          ws.send(JSON.stringify({ type: 'ping', ts: sentAt } satisfies ClientWsMessage));
        } catch {
          connectWebSocket(target, true);
          return;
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
  }, [connectWebSocket]);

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
    if (joinParam) {
      const cleaned = extractSessionIdFromInput(joinParam);
      if (cleaned) {
        setQrJoinSessionId(cleaned);
        setScreen('join');
      }
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    } else if (serverParam || modeParam) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    } else {
      const stored = loadStoredConnection();
      if (stored) {
        setSessionId(stored.sessionId);
        if (stored.role === 'master' && stored.masterToken) {
          preservedMasterRef.current = {
            sessionId: stored.sessionId,
            masterToken: stored.masterToken,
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
    }

    return () => {
      closeSocketOnly(true);
    };
  }, [closeSocketOnly, connectWebSocket]);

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
  }: {
    showName: string;
    venue: string;
    mode: OperatingMode;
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

    setCreatingSession(true);
    setSetupError('');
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
      };
      setSessionId(created.sessionId);
      setLighting(created.lighting);
      setParticipants([]);
      setScreen('master');

      connectWebSocket({
        role: 'master',
        transport: created.transport,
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
    setSessionId(targetSessionId);
    setAudienceDeviceName(deviceName);
    setParticipantId('');
    if (!waitForJoinConfirmation) {
      setScreen('audience');
    }

    connectWebSocket({
      role: 'audience',
      transport: shouldUseRelayMode() ? 'relay' : 'server',
      sessionId: targetSessionId,
      deviceName,
    });
  };

  const handleMasterUpdateLighting = (patch: Partial<LightingSyncState>) => {
    setLighting((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }));
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      const sent = sendWsMessage({
        type: 'master:update',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        patch,
      });
      if (!sent) {
        pendingMasterPatchRef.current = {
          ...(pendingMasterPatchRef.current || {}),
          ...patch,
        };
      }
    }
  };

  const handleEmitHostBeat = (detectedBpm?: number | null) => {
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      sendWsMessage({
        type: 'master:beat',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        detectedBpm,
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
    if (conn?.role === 'master' && conn.masterToken) {
      sendWsMessage({
        type: 'master:close_session',
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
      });
    }
    closeSocketOnly(true);
    saveStoredConnection(null);
    pendingMasterPatchRef.current = null;
    activeConnRef.current = null;
    preservedMasterRef.current = null;
    setParticipants([]);
    setSessionId('');
    setConnectionState('idle');
    setScreen('home');
  };

  const handlePreviewAudience = () => {
    const conn = activeConnRef.current;
    if (conn?.role === 'master' && conn.masterToken) {
      preservedMasterRef.current = {
        sessionId: conn.sessionId,
        masterToken: conn.masterToken,
        transport: conn.transport,
      };
    }

    setAudienceReturnScreen('master');
    setScreen('audience');
    if (conn?.transport === 'relay') {
      // Keep the Host relay alive in the background so connected guests remain synced during local preview
      setAudienceDeviceName('Host Preview');
      return;
    }
    connectWebSocket({
      role: 'audience',
      transport: conn?.transport,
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
      if (conn?.role === 'master' && masterCreds.transport === 'relay') {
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
      closeSocketOnly(true);
      activeConnRef.current = null;
      setScreen('master');
      connectWebSocket({
        role: 'master',
        transport: masterCreds.transport,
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

    closeSocketOnly(true);
    activeConnRef.current = null;
    saveStoredConnection(null);
    setConnectionState('idle');
    setConnectionMessage('');
    setScreen('home');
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

      {screen === 'join' && (
        <AudienceJoinPage
          sessionId={qrJoinSessionId}
          isConnecting={connectionState === 'connecting'}
          connectionError={
            connectionState === 'error' || connectionState === 'disconnected'
              ? connectionMessage
              : ''
          }
          onJoinShow={(params) => handleJoinAudienceSession(params, true)}
          onChangeSessionId={(nextId) => {
            setConnectionMessage('');
            setConnectionState('idle');
            setQrJoinSessionId(nextId);
          }}
          onBackHome={() => {
            closeSocketOnly(true);
            setConnectionState('idle');
            setConnectionMessage('');
            setScreen('home');
          }}
        />
      )}

      {screen === 'audience' && (
        <AudienceScreen
          sessionId={sessionId}
          participantId={participantId}
          deviceName={audienceDeviceName}
          assignedGroup={assignedGroup}
          lighting={lighting}
          beatTick={audienceBeatTick}
          connectionState={connectionState}
          statusMessage={connectionMessage}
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
      />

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
