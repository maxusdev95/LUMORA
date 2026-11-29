import { MqttWssClient } from '../services/serverlessRelay';
import {
  getBackendBaseUrl,
  getWebSocketUrl,
  isStaticHostingEnvironment,
} from '../services/sessionApi';
import type {
  ClientWsMessage,
  GroupId,
  LightingSyncState,
  ParticipantInfo,
  ServerWsMessage,
} from '../types/lumora';

/**
 * 1-Scan Local Hotspot P2P Transport (Tier 2):
 * Guests scan ONE Host QR (?p2p=P2P-XXXXX). Signaling exchanges WebRTC Offer/Answer/ICE
 * automatically over same-origin /ws or serverless MQTT-WSS.
 * - Prefers direct WebRTC RTCDataChannel (<5ms LAN latency, closes guest signaling on open).
 * - Automatically falls back to the active P2P signaling bridge if router AP isolation or
 *   strict NAT/sandbox prevents WebRTC ICE from opening within 1.8s.
 */

const P2P_ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

type P2PSignalData =
  | { kind: 'join'; deviceName: string }
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit }
  | { kind: 'app'; msg: ClientWsMessage | ServerWsMessage }
  | { kind: 'signal_closed' }
  | { kind: 'closed'; reason?: string };

export function extractP2PSessionIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const fromP2p = parsed.searchParams.get('p2p');
      if (fromP2p) return fromP2p.trim().toUpperCase();
    } catch {
      // ignore invalid URL
    }
  }
  const upper = trimmed.toUpperCase();
  if (upper.startsWith('P2P-')) return upper;
  return '';
}

export function isP2PSessionInput(raw: string): boolean {
  return Boolean(extractP2PSessionIdFromInput(raw));
}

function getPreferredSignalingMode(): 'ws' | 'mqtt' {
  if (getBackendBaseUrl()) return 'ws';
  if (isStaticHostingEnvironment()) return 'mqtt';
  return 'ws';
}

interface HostPeerSlot {
  peerId: string;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  useSignalBridge: boolean;
  participantId: string | null;
  deviceName: string;
  remoteDescSet: boolean;
  pendingCands: RTCIceCandidateInit[];
}

export class HotspotP2PHostManager {
  private sessionId: string;
  private currentLighting: LightingSyncState;
  private participants = new Map<string, ParticipantInfo>();
  private peers = new Map<string, HostPeerSlot>();
  private guestSeq = 0;

  private ws: WebSocket | null = null;
  private mqtt: MqttWssClient | null = null;
  private closed = false;

  private onServerMessage: (msg: ServerWsMessage) => void;
  private onStatusChange: (connected: boolean, message: string) => void;

  constructor(
    sessionId: string,
    initialLighting: LightingSyncState,
    onServerMessage: (msg: ServerWsMessage) => void,
    onStatusChange: (connected: boolean, message: string) => void
  ) {
    this.sessionId = sessionId.trim().toUpperCase();
    this.currentLighting = { ...initialLighting };
    this.onServerMessage = onServerMessage;
    this.onStatusChange = onStatusChange;

    this.onServerMessage({
      type: 'master:synced',
      sessionId: this.sessionId,
      lighting: this.currentLighting,
      participants: [],
    });

    void this.startSignaling();
  }

  private async startSignaling(): Promise<void> {
    const mode = getPreferredSignalingMode();
    if (mode === 'ws') {
      const ok = await this.connectWsSignaling();
      if (ok || this.closed) return;
    }
    await this.connectMqttSignaling();
  }

  private connectWsSignaling(): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.closed) {
        resolve(false);
        return;
      }
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(ok);
      };

      const ws = new WebSocket(getWebSocketUrl());
      this.ws = ws;
      const timer = window.setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        done(false);
      }, 3000);

      ws.onopen = () => {
        if (this.closed || this.ws !== ws) {
          done(false);
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'p2p:host_register',
            sessionId: this.sessionId,
          })
        );
        this.onStatusChange(true, 'Hotspot P2P listening for guest QR scans.');
        done(true);
      };

      ws.onmessage = (ev) => {
        if (this.closed || this.ws !== ws) return;
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            peerId?: string;
            data?: P2PSignalData;
          };
          if (msg.type === 'p2p:signal' && msg.peerId && msg.data) {
            void this.handleGuestSignal(msg.peerId, msg.data);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        done(false);
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!settled) {
          done(false);
        } else if (!this.closed) {
          window.setTimeout(() => {
            if (!this.closed) void this.startSignaling();
          }, 1500);
        }
      };
    });
  }

  private async connectMqttSignaling(): Promise<void> {
    if (this.closed) return;
    const client = new MqttWssClient();
    this.mqtt = client;
    const toHostTopic = `lumora/v1/p2p/${this.sessionId}/to_host`;

    client.onMessage = (topic, payload) => {
      if (this.closed || topic !== toHostTopic) return;
      try {
        const msg = JSON.parse(payload) as {
          peerId?: string;
          data?: P2PSignalData;
        };
        if (msg.peerId && msg.data) {
          void this.handleGuestSignal(msg.peerId, msg.data);
        }
      } catch {
        // ignore
      }
    };

    client.onClose = () => {
      if (!this.closed && this.mqtt === client) {
        window.setTimeout(() => {
          if (!this.closed) void this.connectMqttSignaling();
        }, 2000);
      }
    };

    try {
      await client.connect();
      if (this.closed) {
        client.close();
        return;
      }
      await client.subscribeAsync(toHostTopic);
      this.onStatusChange(true, 'Hotspot P2P listening for guest QR scans.');
    } catch {
      this.onStatusChange(
        false,
        'Hotspot has no signaling link. Use Offline 3-2-1 Sync for zero-internet rooms.'
      );
    }
  }

  private sendSignalToGuest(peerId: string, data: P2PSignalData): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'p2p:host_signal',
          sessionId: this.sessionId,
          peerId,
          data,
        })
      );
      return;
    }
    if (this.mqtt && this.mqtt.isOpen()) {
      this.mqtt.publish(
        `lumora/v1/p2p/${this.sessionId}/to_guest/${peerId}`,
        JSON.stringify({ peerId, data }),
        false
      );
    }
  }

  private async handleGuestSignal(
    peerId: string,
    data: P2PSignalData
  ): Promise<void> {
    if (this.closed) return;

    if (data.kind === 'join') {
      const existing = this.peers.get(peerId);
      if (existing) {
        try {
          existing.pc.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection(P2P_ICE_CONFIG);
      const channel = pc.createDataChannel('lumora-sync', { ordered: true });
      const slot: HostPeerSlot = {
        peerId,
        pc,
        channel,
        useSignalBridge: false,
        participantId: null,
        deviceName: data.deviceName || '',
        remoteDescSet: false,
        pendingCands: [],
      };
      this.peers.set(peerId, slot);
      this.attachChannelHandlers(slot, channel);

      pc.onicecandidate = (ev) => {
        if (ev.candidate && !this.closed) {
          this.sendSignalToGuest(peerId, {
            kind: 'ice',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignalToGuest(peerId, {
        kind: 'offer',
        sdp: offer.sdp || '',
      });
      return;
    }

    const slot = this.peers.get(peerId);
    if (!slot) return;

    if (data.kind === 'answer') {
      await slot.pc.setRemoteDescription({
        type: 'answer',
        sdp: data.sdp,
      });
      slot.remoteDescSet = true;
      for (const cand of slot.pendingCands) {
        await slot.pc.addIceCandidate(cand).catch(() => {});
      }
      slot.pendingCands = [];
      return;
    }

    if (data.kind === 'ice') {
      if (slot.remoteDescSet) {
        await slot.pc.addIceCandidate(data.candidate).catch(() => {});
      } else {
        slot.pendingCands.push(data.candidate);
      }
      return;
    }

    if (data.kind === 'app') {
      slot.useSignalBridge = true;
      this.handleGuestMessage(slot, data.msg as ClientWsMessage);
      return;
    }

    if (data.kind === 'signal_closed') {
      // Only treat signaling close as disconnect if guest wasn't already running direct WebRTC
      if (slot.channel && slot.channel.readyState === 'open') {
        return;
      }
      if (slot.useSignalBridge && slot.participantId) {
        const existing = this.participants.get(slot.participantId);
        if (existing) {
          existing.status = 'disconnected';
          existing.lastSeenAt = Date.now();
          this.notifyParticipants();
        }
      }
      this.peers.delete(peerId);
    }
  }

  private getParticipantsList(): ParticipantInfo[] {
    return Array.from(this.participants.values()).sort(
      (a, b) => a.joinedAt - b.joinedAt
    );
  }

  private notifyParticipants(): void {
    this.onServerMessage({
      type: 'master:participants_updated',
      sessionId: this.sessionId,
      participants: this.getParticipantsList(),
    });
  }

  private attachChannelHandlers(slot: HostPeerSlot, channel: RTCDataChannel): void {
    channel.onopen = () => {
      slot.useSignalBridge = false;
    };

    channel.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as ClientWsMessage;
        this.handleGuestMessage(slot, msg);
      } catch {
        // ignore invalid frames
      }
    };

    channel.onclose = () => {
      if (slot.useSignalBridge) return;
      if (slot.participantId) {
        const existing = this.participants.get(slot.participantId);
        if (existing) {
          existing.status = 'disconnected';
          existing.lastSeenAt = Date.now();
          this.notifyParticipants();
        }
      }
      this.peers.delete(slot.peerId);
    };
  }

  private sendToSlot(slot: HostPeerSlot, payload: ServerWsMessage): void {
    if (slot.channel && slot.channel.readyState === 'open') {
      slot.channel.send(JSON.stringify(payload));
      return;
    }
    if (slot.useSignalBridge) {
      this.sendSignalToGuest(slot.peerId, { kind: 'app', msg: payload });
    }
  }

  private broadcastAll(payload: ServerWsMessage): void {
    for (const slot of this.peers.values()) {
      this.sendToSlot(slot, payload);
    }
  }

  private handleGuestMessage(slot: HostPeerSlot, msg: ClientWsMessage): void {
    if (msg.type === 'ping') {
      const t1 = Date.now();
      this.sendToSlot(slot, {
        type: 'pong',
        ts: msg.ts,
        t0: msg.t0 ?? msg.ts,
        t1,
        t2: Date.now(),
        clientId: msg.clientId,
      });
      return;
    }

    if (msg.type === 'client:latency') {
      const p = this.participants.get(msg.participantId);
      if (p) {
        p.rttMs = Math.round(msg.rttMs);
        p.lastSeenAt = Date.now();
        this.notifyParticipants();
      }
      return;
    }

    if (msg.type === 'audience:join') {
      this.guestSeq += 1;
      const pId = `P2P-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const pToken = `PT-${Math.random().toString(36).slice(2, 12).toUpperCase()}`;
      const name =
        (msg.deviceName || slot.deviceName).trim() ||
        `Guest ${String(this.guestSeq).padStart(3, '0')}`;
      const groupCycle: GroupId[] = ['floor', 'balcony', 'booth'];
      const assignedGroup = groupCycle[(this.guestSeq - 1) % groupCycle.length];

      slot.participantId = pId;
      this.participants.set(pId, {
        id: pId,
        deviceName: name,
        groupId: assignedGroup,
        status: 'connected',
        screenBrightness: null,
        rttMs: null,
        joinedAt: Date.now(),
        lastSeenAt: Date.now(),
      });

      this.sendToSlot(slot, {
        type: 'audience:joined',
        sessionId: this.sessionId,
        participantId: pId,
        participantToken: pToken,
        deviceName: name,
        groupId: assignedGroup,
        screenBrightness: null,
        lighting: this.currentLighting,
      });
      this.notifyParticipants();
      return;
    }

    if (msg.type === 'audience:leave') {
      if (slot.participantId) {
        this.participants.delete(slot.participantId);
        this.notifyParticipants();
      }
      this.peers.delete(slot.peerId);
      try {
        slot.pc.close();
      } catch {
        // ignore
      }
    }
  }

  sendMessage(msg: ClientWsMessage): boolean {
    if (msg.type === 'master:update') {
      this.currentLighting = {
        ...this.currentLighting,
        ...msg.patch,
        updatedAt: Date.now(),
      };
      this.broadcastAll({
        type: 'session:state',
        sessionId: this.sessionId,
        lighting: this.currentLighting,
      });
      return true;
    }

    if (msg.type === 'master:beat') {
      this.broadcastAll({
        type: 'session:beat',
        sessionId: this.sessionId,
        ts: Date.now(),
        targetTime:
          typeof msg.targetTime === 'number'
            ? msg.targetTime
            : Date.now() + (this.currentLighting.leadTimeMs ?? 150),
        detectedBpm: msg.detectedBpm ?? null,
      });
      return true;
    }

    if (msg.type === 'master:assign_group') {
      const p = this.participants.get(msg.participantId);
      if (p) {
        p.groupId = msg.groupId;
        this.notifyParticipants();
        for (const slot of this.peers.values()) {
          if (slot.participantId === msg.participantId) {
            this.sendToSlot(slot, {
              type: 'audience:group_assigned',
              sessionId: this.sessionId,
              groupId: msg.groupId,
            });
          }
        }
      }
      return true;
    }

    if (msg.type === 'master:kick_participant') {
      this.participants.delete(msg.participantId);
      this.notifyParticipants();
      for (const slot of this.peers.values()) {
        if (slot.participantId === msg.participantId) {
          this.sendToSlot(slot, {
            type: 'session:kicked',
            sessionId: this.sessionId,
            reason: 'Removed by Host.',
          });
          try {
            slot.pc.close();
          } catch {
            // ignore
          }
          this.peers.delete(slot.peerId);
        }
      }
      return true;
    }

    if (msg.type === 'master:close_session') {
      this.broadcastAll({
        type: 'session:closed',
        sessionId: this.sessionId,
        reason: 'Host ended the party.',
      });
      this.sendSignalToGuest('*', {
        kind: 'closed',
        reason: 'Host ended the party.',
      });
      window.setTimeout(() => this.close(), 120);
      return true;
    }
    return true;
  }

  close(): void {
    this.closed = true;
    for (const slot of this.peers.values()) {
      try {
        slot.pc.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
  }
}

export class HotspotP2PGuestClient {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private ws: WebSocket | null = null;
  private mqtt: MqttWssClient | null = null;
  private sessionId = '';
  private peerId = `GP-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
  private deviceName = '';
  private remoteDescSet = false;
  private pendingCands: RTCIceCandidateInit[] = [];
  private usingSignalBridge = false;
  private closed = false;

  async connectViaOneScan(params: {
    sessionId: string;
    deviceName: string;
    onServerMessage: (msg: ServerWsMessage) => void;
    onStatusChange: (connected: boolean, message: string) => void;
  }): Promise<void> {
    this.close();
    this.closed = false;
    this.usingSignalBridge = false;
    this.sessionId =
      extractP2PSessionIdFromInput(params.sessionId) ||
      params.sessionId.trim().toUpperCase();
    if (!this.sessionId) {
      throw new Error('Invalid Hotspot P2P room link.');
    }
    this.deviceName = params.deviceName;
    this.remoteDescSet = false;
    this.pendingCands = [];

    const pc = new RTCPeerConnection(P2P_ICE_CONFIG);
    this.pc = pc;

    return new Promise((resolve, reject) => {
      let settled = false;
      let fallbackTimer: number | null = null;

      const clearTimers = () => {
        window.clearTimeout(connectTimer);
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      };

      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        clearTimers();
        this.closeSignalingOnly();
        reject(new Error(message));
      };

      const connectTimer = window.setTimeout(() => {
        fail(
          'Could not reach Host over Wi-Fi Hotspot. Check room is live or use Offline 3-2-1 Sync.'
        );
      }, 9000);

      const sendSignalToHost = (data: P2PSignalData): boolean => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({
              type: 'p2p:guest_signal',
              sessionId: this.sessionId,
              peerId: this.peerId,
              data,
            })
          );
          return true;
        }
        if (this.mqtt && this.mqtt.isOpen()) {
          this.mqtt.publish(
            `lumora/v1/p2p/${this.sessionId}/to_host`,
            JSON.stringify({ peerId: this.peerId, data }),
            false
          );
          return true;
        }
        return false;
      };

      const activateSignalBridge = () => {
        if (settled || this.closed) return;
        const canSignal =
          (this.ws && this.ws.readyState === WebSocket.OPEN) ||
          (this.mqtt && this.mqtt.isOpen());
        if (!canSignal) return;

        settled = true;
        this.usingSignalBridge = true;
        clearTimers();
        try {
          pc.close();
        } catch {
          // ignore
        }
        this.pc = null;
        this.channel = null;
        params.onStatusChange(true, 'Hotspot P2P linked.');
        this.sendMessage({
          type: 'audience:join',
          sessionId: this.sessionId,
          deviceName: this.deviceName,
        });
        resolve();
      };

      pc.ondatachannel = (ev) => {
        if (this.usingSignalBridge || this.closed) return;
        const ch = ev.channel;
        this.channel = ch;

        ch.onopen = () => {
          if (settled || this.closed) return;
          settled = true;
          this.usingSignalBridge = false;
          clearTimers();
          this.closeSignalingOnly();
          params.onStatusChange(true, 'Local Hotspot P2P linked.');
          this.sendMessage({
            type: 'audience:join',
            sessionId: this.sessionId,
            deviceName: this.deviceName,
          });
          resolve();
        };

        ch.onmessage = (msgEv) => {
          if (typeof msgEv.data !== 'string') return;
          try {
            const parsedMsg = JSON.parse(msgEv.data) as ServerWsMessage;
            params.onServerMessage(parsedMsg);
          } catch {
            // ignore
          }
        };

        ch.onclose = () => {
          if (!this.usingSignalBridge) {
            params.onStatusChange(false, 'Host P2P link disconnected.');
          }
        };
      };

      const handleHostSignal = async (data: P2PSignalData) => {
        if (this.closed) return;

        if (data.kind === 'closed') {
          if (!settled) {
            fail('This temporary room has closed.');
          } else {
            params.onServerMessage({
              type: 'session:closed',
              sessionId: this.sessionId,
              reason: data.reason || 'Host ended the party.',
            });
          }
          return;
        }

        if (data.kind === 'app') {
          params.onServerMessage(data.msg as ServerWsMessage);
          return;
        }

        if (settled || this.usingSignalBridge) return;

        if (data.kind === 'offer') {
          await pc.setRemoteDescription({
            type: 'offer',
            sdp: data.sdp,
          });
          this.remoteDescSet = true;
          for (const cand of this.pendingCands) {
            await pc.addIceCandidate(cand).catch(() => {});
          }
          this.pendingCands = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignalToHost({ kind: 'answer', sdp: answer.sdp || '' });

          // Host proved reachable! Give direct WebRTC 1.8s to open; otherwise seamlessly
          // promote the open signaling tunnel to a zero-config P2P bridge.
          if (fallbackTimer === null) {
            fallbackTimer = window.setTimeout(() => {
              activateSignalBridge();
            }, 1800);
          }
          return;
        }

        if (data.kind === 'ice') {
          if (this.remoteDescSet) {
            await pc.addIceCandidate(data.candidate).catch(() => {});
          } else {
            this.pendingCands.push(data.candidate);
          }
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && !this.closed && !settled && !this.usingSignalBridge) {
          sendSignalToHost({
            kind: 'ice',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      const startMqtt = async () => {
        if (this.closed || settled) return;
        const client = new MqttWssClient();
        this.mqtt = client;
        const toMeTopic = `lumora/v1/p2p/${this.sessionId}/to_guest/${this.peerId}`;
        const broadcastClosedTopic = `lumora/v1/p2p/${this.sessionId}/to_guest/*`;

        client.onMessage = (_topic, payload) => {
          try {
            const msg = JSON.parse(payload) as { data?: P2PSignalData };
            if (msg.data) void handleHostSignal(msg.data);
          } catch {
            // ignore
          }
        };

        client.onClose = () => {
          if (this.usingSignalBridge && !this.closed) {
            params.onStatusChange(false, 'Host P2P link disconnected.');
          }
        };

        try {
          await client.connect();
          await client.subscribeAsync(toMeTopic);
          await client.subscribeAsync(broadcastClosedTopic);
          sendSignalToHost({ kind: 'join', deviceName: this.deviceName });
        } catch {
          fail('No signaling path reachable. Switch to Offline 3-2-1 Sync.');
        }
      };

      const mode = getPreferredSignalingMode();
      if (mode === 'ws') {
        const ws = new WebSocket(getWebSocketUrl());
        this.ws = ws;
        let wsOpened = false;
        const wsFallbackTimer = window.setTimeout(() => {
          if (!wsOpened && !settled && !this.closed) {
            try {
              ws.close();
            } catch {
              // ignore
            }
            void startMqtt();
          }
        }, 2200);

        ws.onopen = () => {
          wsOpened = true;
          window.clearTimeout(wsFallbackTimer);
          sendSignalToHost({ kind: 'join', deviceName: this.deviceName });
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type?: string;
              data?: P2PSignalData;
            };
            if (msg.type === 'p2p:signal' && msg.data) {
              void handleHostSignal(msg.data);
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => {
          window.clearTimeout(wsFallbackTimer);
          if (!wsOpened && !settled && !this.closed) {
            void startMqtt();
          }
        };

        ws.onclose = () => {
          if (this.usingSignalBridge && !this.closed) {
            params.onStatusChange(false, 'Host P2P link disconnected.');
          }
        };
      } else {
        void startMqtt();
      }
    });
  }

  private closeSignalingOnly(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
  }

  sendMessage(msg: ClientWsMessage): boolean {
    if (this.channel && this.channel.readyState === 'open') {
      this.channel.send(JSON.stringify(msg));
      return true;
    }
    if (this.usingSignalBridge) {
      const data: P2PSignalData = { kind: 'app', msg };
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'p2p:guest_signal',
            sessionId: this.sessionId,
            peerId: this.peerId,
            data,
          })
        );
        return true;
      }
      if (this.mqtt && this.mqtt.isOpen()) {
        this.mqtt.publish(
          `lumora/v1/p2p/${this.sessionId}/to_host`,
          JSON.stringify({ peerId: this.peerId, data }),
          false
        );
        return true;
      }
    }
    return false;
  }

  isConnected(): boolean {
    if (this.channel && this.channel.readyState === 'open') return true;
    if (this.usingSignalBridge) {
      return Boolean(
        (this.ws && this.ws.readyState === WebSocket.OPEN) ||
          (this.mqtt && this.mqtt.isOpen())
      );
    }
    return false;
  }

  close(): void {
    this.closed = true;
    this.usingSignalBridge = false;
    this.closeSignalingOnly();
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.channel = null;
  }
}
