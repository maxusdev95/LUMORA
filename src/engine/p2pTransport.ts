import type {
  ClientWsMessage,
  GroupId,
  LightingSyncState,
  ParticipantInfo,
  ServerWsMessage,
} from '../types/lumora';

/**
 * Serverless Local Hotspot P2P Transport (Tier 2):
 * Uses WebRTC RTCDataChannel with iceServers: [] so phones connected to the same
 * Wi-Fi hotspot or LAN exchange direct host ICE candidates with ZERO internet data.
 * Offer & Answer SDPs are compacted + deflated (when supported) so they fit in a single QR.
 */

interface CompactSignalPayload {
  v: 1;
  k: 'offer' | 'answer';
  sid: string;
  sdp: string;
  cands: string[];
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded =
    str.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function encodeSignalToken(payload: CompactSignalPayload): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      await writer.write(new Uint8Array(jsonBytes));
      await writer.close();
      const compressed = await new Response(cs.readable).arrayBuffer();
      return `LMRP2PZ:${toBase64Url(new Uint8Array(compressed))}`;
    } catch {
      // Fallback to raw base64url
    }
  }
  return `LMRP2P1:${toBase64Url(jsonBytes)}`;
}

export async function decodeSignalToken(
  raw: string
): Promise<CompactSignalPayload | null> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('LMRP2PZ:') && typeof DecompressionStream !== 'undefined') {
      const b64 = trimmed.slice('LMRP2PZ:'.length);
      const compressed = fromBase64Url(b64);
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      await writer.write(new Uint8Array(compressed));
      await writer.close();
      const decompressed = await new Response(ds.readable).text();
      return JSON.parse(decompressed) as CompactSignalPayload;
    }
    if (trimmed.startsWith('LMRP2P1:')) {
      const b64 = trimmed.slice('LMRP2P1:'.length);
      const rawText = new TextDecoder().decode(fromBase64Url(b64));
      return JSON.parse(rawText) as CompactSignalPayload;
    }
  } catch {
    return null;
  }
  return null;
}

export function isP2PSignalToken(raw: string): boolean {
  const t = raw.trim();
  return t.startsWith('LMRP2PZ:') || t.startsWith('LMRP2P1:');
}

function gatherLocalCandidates(
  pc: RTCPeerConnection,
  timeoutMs = 1100
): Promise<string[]> {
  return new Promise((resolve) => {
    const cands: string[] = [];
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(cands);
    };

    const timer = window.setTimeout(finish, timeoutMs);

    pc.onicecandidate = (ev) => {
      if (ev.candidate && ev.candidate.candidate) {
        // Prioritize host candidates (LAN / Hotspot IPs) and skip IPv6 duplicates if plenty
        if (cands.length < 8) {
          cands.push(ev.candidate.candidate);
        }
      } else if (!ev.candidate) {
        finish();
      }
    };

    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };
  });
}

interface HostPeerSlot {
  peerId: string;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  participantId: string | null;
}

export class HotspotP2PHostManager {
  private sessionId: string;
  private currentLighting: LightingSyncState;
  private participants = new Map<string, ParticipantInfo>();
  private peers = new Map<string, HostPeerSlot>();
  private pendingOfferPeer: HostPeerSlot | null = null;
  private guestSeq = 0;

  private onServerMessage: (msg: ServerWsMessage) => void;
  private onStatusChange: (connected: boolean, message: string) => void;

  constructor(
    sessionId: string,
    initialLighting: LightingSyncState,
    onServerMessage: (msg: ServerWsMessage) => void,
    onStatusChange: (connected: boolean, message: string) => void
  ) {
    this.sessionId = sessionId;
    this.currentLighting = { ...initialLighting };
    this.onServerMessage = onServerMessage;
    this.onStatusChange = onStatusChange;

    this.onStatusChange(true, 'Local Hotspot P2P ready.');
    this.onServerMessage({
      type: 'master:synced',
      sessionId: this.sessionId,
      lighting: this.currentLighting,
      participants: [],
    });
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

  async createGuestOfferToken(): Promise<string> {
    if (this.pendingOfferPeer) {
      try {
        this.pendingOfferPeer.pc.close();
      } catch {
        // ignore
      }
      this.pendingOfferPeer = null;
    }

    const peerId = `PEER-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const channel = pc.createDataChannel('lumora-sync', { ordered: true });
    const slot: HostPeerSlot = {
      peerId,
      pc,
      channel,
      participantId: null,
    };
    this.pendingOfferPeer = slot;
    this.peers.set(peerId, slot);
    this.attachChannelHandlers(slot, channel);

    const gatherPromise = gatherLocalCandidates(pc, 1100);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const cands = await gatherPromise;

    const token = await encodeSignalToken({
      v: 1,
      k: 'offer',
      sid: this.sessionId,
      sdp: offer.sdp || '',
      cands,
    });
    return token;
  }

  async acceptGuestAnswerToken(rawAnswer: string): Promise<void> {
    const parsed = await decodeSignalToken(rawAnswer);
    if (!parsed || parsed.k !== 'answer') {
      throw new Error('Invalid Guest P2P Answer QR.');
    }
    const slot = this.pendingOfferPeer;
    if (!slot) {
      throw new Error('Generate a Host Offer QR first.');
    }
    this.pendingOfferPeer = null;

    await slot.pc.setRemoteDescription({
      type: 'answer',
      sdp: parsed.sdp,
    });
    for (const cand of parsed.cands) {
      try {
        await slot.pc.addIceCandidate({
          candidate: cand,
          sdpMid: '0',
          sdpMLineIndex: 0,
        });
      } catch {
        // ignore stale candidates
      }
    }
  }

  private attachChannelHandlers(slot: HostPeerSlot, channel: RTCDataChannel): void {
    channel.onopen = () => {
      // Guest will immediately send audience:join + ping burst
    };

    channel.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as ClientWsMessage;
        this.handleGuestMessage(slot, channel, msg);
      } catch {
        // ignore invalid frames
      }
    };

    channel.onclose = () => {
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

  private sendToChannel(channel: RTCDataChannel | null, payload: ServerWsMessage): void {
    if (!channel || channel.readyState !== 'open') return;
    channel.send(JSON.stringify(payload));
  }

  private broadcastAll(payload: ServerWsMessage): void {
    for (const slot of this.peers.values()) {
      this.sendToChannel(slot.channel, payload);
    }
  }

  private handleGuestMessage(
    slot: HostPeerSlot,
    channel: RTCDataChannel,
    msg: ClientWsMessage
  ): void {
    if (msg.type === 'ping') {
      const t1 = Date.now();
      this.sendToChannel(channel, {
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
        msg.deviceName.trim() || `Guest ${String(this.guestSeq).padStart(3, '0')}`;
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

      this.sendToChannel(channel, {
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
            this.sendToChannel(slot.channel, {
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
          this.sendToChannel(slot.channel, {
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
      this.close();
      return true;
    }
    return true;
  }

  close(): void {
    for (const slot of this.peers.values()) {
      try {
        slot.pc.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();
    this.pendingOfferPeer = null;
  }
}

export class HotspotP2PGuestClient {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private sessionId = '';
  private deviceName = '';

  async acceptHostOfferAndCreateAnswer(params: {
    offerToken: string;
    deviceName: string;
    onServerMessage: (msg: ServerWsMessage) => void;
    onStatusChange: (connected: boolean, message: string) => void;
  }): Promise<{ sessionId: string; answerToken: string }> {
    const parsed = await decodeSignalToken(params.offerToken);
    if (!parsed || parsed.k !== 'offer') {
      throw new Error('Invalid Host P2P Offer QR.');
    }

    this.sessionId = parsed.sid;
    this.deviceName = params.deviceName;
    this.close();

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      this.channel = ch;

      ch.onopen = () => {
        params.onStatusChange(true, 'Local Hotspot P2P linked.');
        this.sendMessage({
          type: 'audience:join',
          sessionId: this.sessionId,
          deviceName: this.deviceName,
        });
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
        params.onStatusChange(false, 'Host P2P link disconnected.');
      };
    };

    await pc.setRemoteDescription({
      type: 'offer',
      sdp: parsed.sdp,
    });
    for (const cand of parsed.cands) {
      try {
        await pc.addIceCandidate({
          candidate: cand,
          sdpMid: '0',
          sdpMLineIndex: 0,
        });
      } catch {
        // ignore
      }
    }

    const gatherPromise = gatherLocalCandidates(pc, 1100);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    const cands = await gatherPromise;

    const answerToken = await encodeSignalToken({
      v: 1,
      k: 'answer',
      sid: this.sessionId,
      sdp: answer.sdp || '',
      cands,
    });

    return { sessionId: this.sessionId, answerToken };
  }

  sendMessage(msg: ClientWsMessage): boolean {
    if (!this.channel || this.channel.readyState !== 'open') return false;
    this.channel.send(JSON.stringify(msg));
    return true;
  }

  isConnected(): boolean {
    return !!this.channel && this.channel.readyState === 'open';
  }

  close(): void {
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
