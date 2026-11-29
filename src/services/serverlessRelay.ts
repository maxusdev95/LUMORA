import type {
  ClientWsMessage,
  GroupId,
  LightingSyncState,
  LiveSessionSummary,
  ParticipantInfo,
  ServerWsMessage,
} from '../types/lumora';

const RELAY_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const TOPIC_PREFIX = 'lumora/v1/rooms';

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) {
      encodedByte |= 128;
    }
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

function encodeUtf8String(str: string): Uint8Array<ArrayBuffer> {
  const utf8 = new TextEncoder().encode(str);
  const out = new Uint8Array(new ArrayBuffer(2 + utf8.length));
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function buildMqttConnectPacket(clientId: string): Uint8Array<ArrayBuffer> {
  // Protocol Name "MQTT", Level 4 (3.1.1), Flags 0x02 (CleanSession), KeepAlive 25s
  const varHeader = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x19,
  ]);
  const payload = encodeUtf8String(clientId);
  const remLen = encodeRemainingLength(varHeader.length + payload.length);
  return concatBytes([new Uint8Array([0x10, ...remLen]), varHeader, payload]);
}

function buildMqttSubscribePacket(
  packetId: number,
  topic: string
): Uint8Array<ArrayBuffer> {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qosByte = new Uint8Array([0x00]);
  const body = concatBytes([idBytes, topicBytes, qosByte]);
  const remLen = encodeRemainingLength(body.length);
  return concatBytes([new Uint8Array([0x82, ...remLen]), body]);
}

function buildMqttPublishPacket(
  topic: string,
  payloadStr: string,
  retain = false
): Uint8Array<ArrayBuffer> {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = new TextEncoder().encode(payloadStr);
  const body = concatBytes([topicBytes, payloadBytes]);
  const remLen = encodeRemainingLength(body.length);
  const headerByte = retain ? 0x31 : 0x30;
  return concatBytes([new Uint8Array([headerByte, ...remLen]), body]);
}

export class MqttWssClient {
  private ws: WebSocket | null = null;
  private recvBuf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  private packetId = 1;
  private keepAliveTimer: number | null = null;
  private closed = false;
  private connectedBroker = '';
  private subWaiters = new Map<number, () => void>();

  onConnect: (() => void) | null = null;
  onMessage: ((topic: string, payload: string) => void) | null = null;
  onClose: ((reason: string) => void) | null = null;

  async connect(preferredBrokers = RELAY_BROKERS): Promise<string> {
    this.closed = false;
    let lastError = 'Could not reach wireless relay.';

    for (const brokerUrl of preferredBrokers) {
      if (this.closed) {
        throw new Error('Connection cancelled.');
      }
      try {
        await this.connectSingle(brokerUrl);
        this.connectedBroker = brokerUrl;
        return brokerUrl;
      } catch (err) {
        lastError =
          err instanceof Error ? err.message : `Failed connecting to ${brokerUrl}`;
      }
    }
    throw new Error(lastError);
  }

  private connectSingle(brokerUrl: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      this.recvBuf = new Uint8Array(0);

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error(`Timeout connecting to ${brokerUrl}`));
        }
      }, 4500);

      ws.onopen = () => {
        const clientId = `lmr_${Math.random().toString(36).slice(2, 12)}`;
        ws.send(buildMqttConnectPacket(clientId));
      };

      ws.onmessage = (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        const incoming = new Uint8Array(event.data);
        this.recvBuf = concatBytes([this.recvBuf, incoming]);
        this.drainPackets(
          () => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              this.startKeepAlive();
              this.onConnect?.();
              resolve();
            }
          },
          (errMsg) => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              reject(new Error(errMsg));
            }
          }
        );
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error(`Relay error on ${brokerUrl}`));
        }
      };

      ws.onclose = () => {
        this.stopKeepAlive();
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error(`Relay closed on ${brokerUrl}`));
        } else if (!this.closed && this.ws === ws) {
          this.onClose?.('Relay connection lost.');
        }
      };
    });
  }

  private drainPackets(
    onConnAck: () => void,
    onConnFail: (msg: string) => void
  ): void {
    while (this.recvBuf.length >= 2) {
      const firstByte = this.recvBuf[0];
      const packetType = (firstByte & 0xf0) >> 4;

      let multiplier = 1;
      let remLen = 0;
      let offset = 1;
      let hasFullVarLen = false;

      while (offset < this.recvBuf.length && offset <= 4) {
        const encodedByte = this.recvBuf[offset];
        remLen += (encodedByte & 127) * multiplier;
        offset += 1;
        if ((encodedByte & 128) === 0) {
          hasFullVarLen = true;
          break;
        }
        multiplier *= 128;
      }

      if (!hasFullVarLen) return;
      const totalLen = offset + remLen;
      if (this.recvBuf.length < totalLen) return;

      const body = this.recvBuf.slice(offset, totalLen);
      this.recvBuf = this.recvBuf.slice(totalLen);

      if (packetType === 2) {
        // CONNACK
        const returnCode = body[1] ?? 1;
        if (returnCode === 0) {
          onConnAck();
        } else {
          onConnFail(`Relay refused connection (code ${returnCode}).`);
        }
      } else if (packetType === 3) {
        // PUBLISH
        if (body.length >= 2) {
          const topicLen = (body[0] << 8) | body[1];
          let pos = 2 + topicLen;
          const qos = (firstByte & 0x06) >> 1;
          const topic = new TextDecoder().decode(body.slice(2, pos));
          if (qos > 0) {
            pos += 2; // Skip 2-byte Packet Identifier if broker sent QoS > 0
          }
          const payload = new TextDecoder().decode(body.slice(pos));
          this.onMessage?.(topic, payload);
        }
      } else if (packetType === 9) {
        // SUBACK
        if (body.length >= 2) {
          const ackId = (body[0] << 8) | body[1];
          const waiter = this.subWaiters.get(ackId);
          if (waiter) {
            this.subWaiters.delete(ackId);
            waiter();
          }
        }
      }
      // PINGRESP (13) handled silently
    }
  }

  private startKeepAlive(): void {
    this.stopKeepAlive();
    this.keepAliveTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(new Uint8Array([0xc0, 0x00]));
      }
    }, 18000);
  }

  private stopKeepAlive(): void {
    if (this.keepAliveTimer !== null) {
      window.clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  subscribe(topic: string): number {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return 0;
    this.packetId = (this.packetId % 65000) + 1;
    const id = this.packetId;
    this.ws.send(buildMqttSubscribePacket(id, topic));
    return id;
  }

  subscribeAsync(topic: string): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const id = this.subscribe(topic);
      if (!id) {
        resolve();
        return;
      }
      const timer = window.setTimeout(() => {
        this.subWaiters.delete(id);
        resolve();
      }, 1200);
      this.subWaiters.set(id, () => {
        window.clearTimeout(timer);
        resolve();
      });
    });
  }

  publish(topic: string, payload: string, retain = false): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(buildMqttPublishPacket(topic, payload, retain));
    return true;
  }

  getBrokerUrl(): string {
    return this.connectedBroker;
  }

  isOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  close(): void {
    this.closed = true;
    this.stopKeepAlive();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(new Uint8Array([0xe0, 0x00])); // MQTT DISCONNECT
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

export function generateRelayCredentials(): {
  sessionId: string;
  masterToken: string;
} {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomCode = (len: number) => {
    let out = '';
    const bytes = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    for (let i = 0; i < len; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  };
  return {
    sessionId: `LMR-${randomCode(8)}`,
    masterToken: `MT-${randomCode(20)}`,
  };
}

export async function fetchRelaySessionSummary(
  sessionId: string
): Promise<LiveSessionSummary> {
  const cleanId = sessionId.trim().toUpperCase();
  const client = new MqttWssClient();
  const metaTopic = `${TOPIC_PREFIX}/${cleanId}/meta`;
  const h2cTopic = `${TOPIC_PREFIX}/${cleanId}/h2c`;
  const c2hTopic = `${TOPIC_PREFIX}/${cleanId}/c2h`;
  const reqId = `META-${Math.random().toString(36).slice(2, 10)}`;

  try {
    await client.connect();
    return await new Promise<LiveSessionSummary>((resolve, reject) => {
      let settled = false;
      let retryTimer: number | null = null;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          if (retryTimer !== null) window.clearTimeout(retryTimer);
          reject(new Error('Party not found or Host is offline.'));
        }
      }, 4500);

      const done = (summary?: LiveSessionSummary, err?: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        if (err) reject(err);
        else if (summary) resolve(summary);
      };

      client.onMessage = (topic, payload) => {
        if (topic === metaTopic) {
          if (!payload.trim()) {
            done(undefined, new Error('This temporary room has closed.'));
            return;
          }
          try {
            const parsed = JSON.parse(payload) as LiveSessionSummary & {
              closed?: boolean;
            };
            if (parsed?.closed) {
              done(undefined, new Error('This temporary room has closed.'));
              return;
            }
            if (parsed && parsed.sessionId) done(parsed);
          } catch {
            // ignore
          }
          return;
        }
        if (topic === h2cTopic && payload.trim()) {
          try {
            const msg = JSON.parse(payload) as {
              type?: string;
              targetReqId?: string;
              summary?: LiveSessionSummary;
            };
            if (
              msg.type === 'meta:reply' &&
              msg.targetReqId === reqId &&
              msg.summary?.sessionId
            ) {
              done(msg.summary);
            }
          } catch {
            // ignore
          }
        }
      };

      void Promise.all([
        client.subscribeAsync(h2cTopic),
        client.subscribeAsync(metaTopic),
      ]).then(() => {
        if (settled) return;
        const sendProbe = () =>
          client.publish(
            c2hTopic,
            JSON.stringify({ type: 'meta:probe', reqId, sessionId: cleanId })
          );
        sendProbe();
        retryTimer = window.setTimeout(() => {
          if (!settled) sendProbe();
        }, 900);
      });
    });
  } finally {
    client.close();
  }
}

export interface RelaySocketLike {
  sendMessage: (msg: ClientWsMessage) => boolean;
  isConnected: () => boolean;
  close: () => void;
}

interface RelayParticipantRecord {
  info: ParticipantInfo;
  token: string;
}

export function createRelayHostConnection(
  sessionId: string,
  initialLighting: LightingSyncState,
  onServerMessage: (msg: ServerWsMessage) => void,
  onStatusChange: (connected: boolean, message: string) => void
): RelaySocketLike {
  const cleanId = sessionId.trim().toUpperCase();
  const metaTopic = `${TOPIC_PREFIX}/${cleanId}/meta`;
  const h2cTopic = `${TOPIC_PREFIX}/${cleanId}/h2c`;
  const c2hTopic = `${TOPIC_PREFIX}/${cleanId}/c2h`;

  let currentLighting: LightingSyncState = { ...initialLighting };
  let guestSeq = 0;
  const createdAt = Date.now();
  const participantsMap = new Map<string, RelayParticipantRecord>();

  const client = new MqttWssClient();

  const getParticipantsList = (): ParticipantInfo[] =>
    Array.from(participantsMap.values()).map((r) => r.info);

  const buildSummary = (): LiveSessionSummary => ({
    sessionId: cleanId,
    showName: currentLighting.showName,
    venue: currentLighting.venue,
    connectedDevices: getParticipantsList().filter(
      (p) => p.status === 'connected'
    ).length,
    status: currentLighting.status,
    bpm: currentLighting.bpm,
    createdAt,
  });

  const publishMeta = (closed = false) => {
    if (closed) {
      client.publish(
        metaTopic,
        JSON.stringify({ sessionId: cleanId, closed: true, closedAt: Date.now() }),
        true
      );
      return;
    }
    client.publish(metaTopic, JSON.stringify(buildSummary()), true);
  };

  client.onMessage = (topic, payload) => {
    if (topic !== c2hTopic || !payload.trim()) return;
    try {
      const msg = JSON.parse(payload) as (ClientWsMessage | { type: 'meta:probe' }) & {
        reqId?: string;
      };

      if (msg.type === 'ping') {
        const t1 = Date.now();
        client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'pong',
            ts: msg.ts,
            t0: msg.t0 ?? msg.ts,
            t1,
            t2: Date.now(),
            clientId: msg.clientId,
          })
        );
        return;
      }

      if (msg.type === 'client:latency') {
        const rec = participantsMap.get(msg.participantId);
        if (rec) {
          rec.info = {
            ...rec.info,
            rttMs: Math.round(msg.rttMs),
            lastSeenAt: Date.now(),
          };
          onServerMessage({
            type: 'master:participants_updated',
            sessionId: cleanId,
            participants: getParticipantsList(),
          });
        }
        return;
      }

      if (msg.type === 'meta:probe') {
        client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'meta:reply',
            targetReqId: msg.reqId,
            summary: buildSummary(),
          })
        );
        return;
      }

      if (msg.type === 'audience:join') {
        const existing =
          msg.participantId && msg.participantToken
            ? participantsMap.get(msg.participantId)
            : undefined;

        if (existing && existing.token === msg.participantToken) {
          existing.info = {
            ...existing.info,
            deviceName: msg.deviceName.trim() || existing.info.deviceName,
            status: 'connected',
            lastSeenAt: Date.now(),
          };
          publishMeta();
          client.publish(
            h2cTopic,
            JSON.stringify({
              type: 'audience:joined',
              targetReqId: msg.reqId,
              sessionId: cleanId,
              participantId: existing.info.id,
              participantToken: existing.token,
              deviceName: existing.info.deviceName,
              groupId: existing.info.groupId,
              screenBrightness: existing.info.screenBrightness ?? null,
              lighting: currentLighting,
            })
          );
          onServerMessage({
            type: 'master:participants_updated',
            sessionId: cleanId,
            participants: getParticipantsList(),
          });
          return;
        }

        guestSeq += 1;
        const pId = `P-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        const pToken = `PT-${Math.random().toString(36).slice(2, 14).toUpperCase()}`;
        const name =
          msg.deviceName.trim() || `Guest ${String(guestSeq).padStart(3, '0')}`;
        const info: ParticipantInfo = {
          id: pId,
          deviceName: name,
          groupId: 'floor',
          status: 'connected',
          screenBrightness: null,
          joinedAt: Date.now(),
          lastSeenAt: Date.now(),
        };
        participantsMap.set(pId, { info, token: pToken });
        publishMeta();
        client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'audience:joined',
            targetReqId: msg.reqId,
            sessionId: cleanId,
            participantId: pId,
            participantToken: pToken,
            deviceName: name,
            groupId: 'floor',
            screenBrightness: null,
            lighting: currentLighting,
          })
        );
        onServerMessage({
          type: 'master:participants_updated',
          sessionId: cleanId,
          participants: getParticipantsList(),
        });
      } else if (msg.type === 'audience:leave') {
        const rec = participantsMap.get(msg.participantId);
        if (rec && rec.token === msg.participantToken) {
          participantsMap.delete(msg.participantId);
          publishMeta();
          onServerMessage({
            type: 'master:participants_updated',
            sessionId: cleanId,
            participants: getParticipantsList(),
          });
        }
      }
    } catch {
      // ignore invalid JSON
    }
  };

  client.onClose = (reason) => {
    onStatusChange(false, reason);
  };

  void client
    .connect()
    .then(async () => {
      await client.subscribeAsync(c2hTopic);
      publishMeta();
      onStatusChange(true, 'Wireless relay live.');
      onServerMessage({
        type: 'master:synced',
        sessionId: cleanId,
        lighting: currentLighting,
        participants: getParticipantsList(),
      });
    })
    .catch((err) => {
      onStatusChange(
        false,
        err instanceof Error ? err.message : 'Relay connection unavailable.'
      );
    });

  return {
    sendMessage: (msg: ClientWsMessage) => {
      if (msg.type === 'master:update') {
        const prevStatus = currentLighting.status;
        const prevBpm = currentLighting.bpm;
        currentLighting = {
          ...currentLighting,
          ...msg.patch,
          updatedAt: Date.now(),
        };
        if (
          currentLighting.status !== prevStatus ||
          currentLighting.bpm !== prevBpm
        ) {
          publishMeta();
        }
        return client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'session:state',
            sessionId: cleanId,
            lighting: currentLighting,
          })
        );
      }
      if (msg.type === 'master:beat') {
        return client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'session:beat',
            sessionId: cleanId,
            ts: Date.now(),
            targetTime:
              typeof msg.targetTime === 'number'
                ? msg.targetTime
                : Date.now() + (currentLighting.leadTimeMs ?? 150),
            detectedBpm: msg.detectedBpm ?? null,
          })
        );
      }
      if (msg.type === 'master:assign_group') {
        const rec = participantsMap.get(msg.participantId);
        if (rec) {
          rec.info = { ...rec.info, groupId: msg.groupId as GroupId };
          onServerMessage({
            type: 'master:participants_updated',
            sessionId: cleanId,
            participants: getParticipantsList(),
          });
          return client.publish(
            h2cTopic,
            JSON.stringify({
              type: 'audience:group_assigned',
              targetParticipantId: msg.participantId,
              sessionId: cleanId,
              groupId: msg.groupId,
            })
          );
        }
        return false;
      }
      if (msg.type === 'master:kick_participant') {
        if (participantsMap.delete(msg.participantId)) {
          publishMeta();
          onServerMessage({
            type: 'master:participants_updated',
            sessionId: cleanId,
            participants: getParticipantsList(),
          });
          return client.publish(
            h2cTopic,
            JSON.stringify({
              type: 'session:kicked',
              targetParticipantId: msg.participantId,
              sessionId: cleanId,
              reason: 'Removed by Host.',
            })
          );
        }
        return false;
      }
      if (msg.type === 'master:close_session') {
        client.publish(
          h2cTopic,
          JSON.stringify({
            type: 'session:closed',
            sessionId: cleanId,
            reason: 'Host ended the party.',
          })
        );
        publishMeta(true);
        return true;
      }
      return true;
    },
    isConnected: () => client.isOpen(),
    close: () => {
      client.close();
    },
  };
}

export function createRelayGuestConnection(
  params: {
    sessionId: string;
    deviceName: string;
    participantId?: string;
    participantToken?: string;
  },
  onServerMessage: (msg: ServerWsMessage) => void,
  onStatusChange: (connected: boolean, message: string) => void
): RelaySocketLike {
  const cleanId = params.sessionId.trim().toUpperCase();
  const h2cTopic = `${TOPIC_PREFIX}/${cleanId}/h2c`;
  const c2hTopic = `${TOPIC_PREFIX}/${cleanId}/c2h`;
  const reqId = `REQ-${Math.random().toString(36).slice(2, 10)}`;
  let myParticipantId = params.participantId || '';
  let joinConfirmed = false;
  let retryTimer: number | null = null;

  const client = new MqttWssClient();

  const sendJoinRequest = () => {
    client.publish(
      c2hTopic,
      JSON.stringify({
        type: 'audience:join',
        reqId,
        sessionId: cleanId,
        deviceName: params.deviceName,
        participantId: params.participantId,
        participantToken: params.participantToken,
      })
    );
  };

  client.onMessage = (topic, payload) => {
    if (topic !== h2cTopic || !payload.trim()) return;
    try {
      const msg = JSON.parse(payload) as ServerWsMessage & {
        targetReqId?: string;
        targetParticipantId?: string;
      };

      if (msg.type === 'audience:joined') {
        if (msg.targetReqId && msg.targetReqId !== reqId) return;
        joinConfirmed = true;
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
        myParticipantId = msg.participantId;
        onStatusChange(true, 'Synced to Host.');
        onServerMessage(msg);
      } else if (msg.type === 'audience:group_assigned') {
        if (
          msg.targetParticipantId &&
          msg.targetParticipantId !== myParticipantId
        ) {
          return;
        }
        onServerMessage(msg);
      } else if (msg.type === 'session:kicked') {
        if (
          msg.targetParticipantId &&
          msg.targetParticipantId !== myParticipantId
        ) {
          return;
        }
        onServerMessage(msg);
      } else if (
        msg.type === 'session:state' ||
        msg.type === 'session:beat' ||
        msg.type === 'session:closed' ||
        msg.type === 'pong'
      ) {
        onServerMessage(msg);
      }
    } catch {
      // ignore invalid JSON
    }
  };

  client.onClose = (reason) => {
    onStatusChange(false, reason);
  };

  void client
    .connect()
    .then(async () => {
      await client.subscribeAsync(h2cTopic);
      sendJoinRequest();
      retryTimer = window.setTimeout(() => {
        if (!joinConfirmed) {
          sendJoinRequest();
        }
      }, 1200);
    })
    .catch((err) => {
      onStatusChange(
        false,
        err instanceof Error ? err.message : 'Could not reach party relay.'
      );
    });

  return {
    sendMessage: (msg: ClientWsMessage) => {
      if (
        msg.type === 'audience:leave' ||
        msg.type === 'ping' ||
        msg.type === 'client:latency'
      ) {
        return client.publish(c2hTopic, JSON.stringify(msg));
      }
      return true;
    },
    isConnected: () => client.isOpen(),
    close: () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      client.close();
    },
  };
}
