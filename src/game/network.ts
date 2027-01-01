import Peer, { DataConnection } from 'peerjs';
import { BotSyncEntry, NetMessage, PhotoEvidence, PhotoMeta, PlayerAppearance, PublicSyncState } from './types';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomCodeToPeerId,
} from './rules';
import { PHOTO_CHUNK_CHAR_SIZE, splitStringIntoChunks } from './gameLogic';

export interface NetworkCallbacks {
  onHostMessage: (peerId: string, msg: NetMessage) => void;
  onClientMessage: (msg: NetMessage) => void;
  onHostPhoto: (peerId: string, photo: PhotoEvidence) => void;
  onClientPhoto: (photo: PhotoEvidence) => void;
  onPeerLeave: (peerId: string) => void;
  onHostLost: () => void;
  onError: (msg: string) => void;
}

interface PendingPhotoBuffer {
  meta: PhotoMeta;
  totalChunks: number;
  receivedCount: number;
  chunks: string[];
  startedAt: number;
}

/**
 * Host-authoritative PeerJS 1.5.4 transport manager.
 * - Uses `schoolwolf2d-XXXXXX` IDs to avoid collisions.
 * - Separates public broadcasts from targeted private messages (sendToClient).
 * - Supports movement throttling (14Hz + quantized coordinates) for smooth 20-player sync.
 */
export class PeerNetwork {
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns = new Map<string, DataConnection>();
  private photoBuffers = new Map<string, PendingPhotoBuffer>();
  private callbacks: NetworkCallbacks;
  private lastMoveSentMs = 0;

  public isHost = false;
  public isSolo = true;
  public roomCode = '';
  public localPeerId = 'local-host';

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public startSolo(): string {
    this.destroy();
    this.isHost = true;
    this.isSolo = true;
    this.roomCode = ''; // Never exposed in solo UI
    this.localPeerId = 'local-host';
    return '';
  }

  public async hostRoom(): Promise<string> {
    this.destroy();
    this.isHost = true;
    this.isSolo = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode();
      const id = roomCodeToPeerId(code);
      try {
        await this.openPeerWithId(id);
        this.roomCode = code;
        this.localPeerId = id;
        this.bindHostEvents();
        return code;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === 4 || !/taken|unavailable/i.test(msg)) {
          throw new Error('ルームの作成に失敗しました。通信環境をご確認ください。');
        }
      }
    }
    throw new Error('ルームコードを確保できませんでした。');
  }

  public async joinRoom(
    rawCode: string,
    name: string,
    appearance: PlayerAppearance
  ): Promise<string> {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new Error('6桁のルームコード（0・O・1・Iを除く英数字）を入力してください。');
    }

    this.destroy();
    this.isHost = false;
    this.isSolo = false;
    this.roomCode = code;

    await this.openPeerWithId(undefined);
    if (!this.peer) throw new Error('PeerJSの初期化に失敗しました。');
    this.localPeerId = this.peer.id;

    const hostId = roomCodeToPeerId(code);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('ホストへ接続できませんでした。コードをご確認ください。'));
        }
      }, 9000);

      const conn = this.peer!.connect(hostId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        conn.send({ type: 'join_request', name, appearance } satisfies NetMessage);
        resolve();
      });

      conn.on('data', (raw) => {
        const msg = raw as NetMessage;
        if (msg.type === 'host_closing') {
          this.callbacks.onHostLost();
          return;
        }
        if (this.ingestPhotoChunk(msg, null)) return;
        this.callbacks.onClientMessage(msg);
      });

      conn.on('close', () => {
        if (!this.isSolo && !this.isHost) {
          this.callbacks.onHostLost();
        }
      });

      conn.on('error', () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('接続中にエラーが発生しました。'));
        }
      });
    });

    return code;
  }

  private openPeerWithId(id: string | undefined): Promise<void> {
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id) : new Peer();
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            peer.destroy();
          } catch {
            // noop
          }
          reject(new Error('PeerJSシグナリングサーバーへの接続がタイムアウトしました。'));
        }
      }, 9000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        this.peer = peer;
        resolve();
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          try {
            peer.destroy();
          } catch {
            // noop
          }
          reject(err);
        } else {
          this.callbacks.onError('通信接続が不安定になっています。');
        }
      });
    });
  }

  private bindHostEvents() {
    if (!this.peer) return;
    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        this.clientConns.set(conn.peer, conn);
      });
      conn.on('data', (raw) => {
        const msg = raw as NetMessage;
        if (this.ingestPhotoChunk(msg, conn.peer)) return;
        this.callbacks.onHostMessage(conn.peer, msg);
      });
      conn.on('close', () => {
        this.clientConns.delete(conn.peer);
        this.callbacks.onPeerLeave(conn.peer);
      });
      conn.on('error', () => {
        this.clientConns.delete(conn.peer);
        this.callbacks.onPeerLeave(conn.peer);
      });
    });
  }

  public broadcastState(state: PublicSyncState) {
    if (!this.isHost || this.isSolo) return;
    const packet: NetMessage = { type: 'state_sync', state };
    for (const conn of this.clientConns.values()) {
      if (conn.open) conn.send(packet);
    }
  }

  /**
   * Broadcasts per-recipient filtered public state so private messages
   * (such as ghostOnly chat) are stripped from the wire for living peers.
   */
  public broadcastStateFiltered(
    state: PublicSyncState,
    filterForPeer: (peerId: string, base: PublicSyncState) => PublicSyncState
  ) {
    if (!this.isHost || this.isSolo) return;
    for (const [peerId, conn] of this.clientConns.entries()) {
      if (!conn.open) continue;
      try {
        const tailored = filterForPeer(peerId, state);
        conn.send({ type: 'state_sync', state: tailored } satisfies NetMessage);
      } catch {
        // ignore transient send error
      }
    }
  }

  /** Broadcast lightweight CPU positions to online room clients (~8Hz). */
  public broadcastBotsSync(bots: BotSyncEntry[]) {
    if (!this.isHost || this.isSolo || bots.length === 0) return;
    const packet: NetMessage = { type: 'bots_sync', bots };
    for (const conn of this.clientConns.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore transient send error
        }
      }
    }
  }

  public sendToClient(peerId: string, msg: NetMessage) {
    if (!this.isHost || this.isSolo) return;
    const conn = this.clientConns.get(peerId);
    if (conn && conn.open) conn.send(msg);
  }

  public sendToHost(msg: NetMessage) {
    if (this.isHost || this.isSolo) return;
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  /** Send an evidence JPEG safely split into ~20KB chunks over WebRTC. */
  public sendPhotoChunkedToHost(photo: PhotoEvidence) {
    if (this.isHost || this.isSolo) return;
    if (!this.hostConn || !this.hostConn.open) return;
    this.sendPhotoOverConn(this.hostConn, photo);
  }

  /** Host broadcasts a submitted evidence JPEG safely to all connected peers (incl. ghosts). */
  public broadcastPhotoChunked(photo: PhotoEvidence) {
    if (!this.isHost || this.isSolo) return;
    for (const conn of this.clientConns.values()) {
      if (conn.open) {
        this.sendPhotoOverConn(conn, photo);
      }
    }
  }

  /** Host sends a photo directly to a single peer (e.g. late sync). */
  public sendPhotoToClient(peerId: string, photo: PhotoEvidence) {
    if (!this.isHost || this.isSolo) return;
    const conn = this.clientConns.get(peerId);
    if (conn && conn.open) {
      this.sendPhotoOverConn(conn, photo);
    }
  }

  private sendPhotoOverConn(conn: DataConnection, photo: PhotoEvidence) {
    const { dataUrl, ...meta } = photo;
    const chunks = splitStringIntoChunks(dataUrl, PHOTO_CHUNK_CHAR_SIZE);
    const transferId = `${photo.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      conn.send({
        type: 'photo_chunk_start',
        transferId,
        meta,
        totalChunks: chunks.length,
      } satisfies NetMessage);
      for (let i = 0; i < chunks.length; i++) {
        conn.send({
          type: 'photo_chunk',
          transferId,
          idx: i,
          chunk: chunks[i],
        } satisfies NetMessage);
      }
    } catch {
      // ignore transient channel close
    }
  }

  private ingestPhotoChunk(msg: NetMessage, fromPeerId: string | null): boolean {
    const now = Date.now();
    // Prune stale incomplete transfers older than 30s.
    for (const [k, buf] of this.photoBuffers.entries()) {
      if (now - buf.startedAt > 30_000) {
        this.photoBuffers.delete(k);
      }
    }

    if (msg.type === 'photo_chunk_start') {
      if (msg.totalChunks <= 0 || msg.totalChunks > 64) return true;
      this.photoBuffers.set(msg.transferId, {
        meta: msg.meta,
        totalChunks: msg.totalChunks,
        receivedCount: 0,
        chunks: new Array<string>(msg.totalChunks).fill(''),
        startedAt: now,
      });
      return true;
    }

    if (msg.type === 'photo_chunk') {
      const buf = this.photoBuffers.get(msg.transferId);
      if (!buf) return true;
      if (msg.idx < 0 || msg.idx >= buf.totalChunks) return true;
      if (buf.chunks[msg.idx] === '') {
        buf.chunks[msg.idx] = msg.chunk;
        buf.receivedCount += 1;
      }
      if (buf.receivedCount === buf.totalChunks) {
        this.photoBuffers.delete(msg.transferId);
        const dataUrl = buf.chunks.join('');
        // Security: accept only valid base64 JPEG/PNG evidence images.
        if (!/^data:image\/(jpeg|jpg|png);base64,/i.test(dataUrl)) {
          return true;
        }
        const photo: PhotoEvidence = {
          ...buf.meta,
          dataUrl,
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
        };
        if (fromPeerId) {
          this.callbacks.onHostPhoto(fromPeerId, photo);
        } else {
          this.callbacks.onClientPhoto(photo);
        }
      }
      return true;
    }

    return false;
  }

  /** Throttled & quantized player position update (~14Hz max). */
  public sendThrottledMove(
    x: number,
    y: number,
    facing: number,
    moving: boolean,
    editingBoard: boolean,
    carryingTaskId?: string | null
  ) {
    if (this.isHost || this.isSolo) return;
    const now = performance.now();
    if (now - this.lastMoveSentMs < 72) return;
    this.lastMoveSentMs = now;
    this.sendToHost({
      type: 'player_move',
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      facing: facing < 0 ? -1 : 1,
      moving,
      editingBoard,
      carryingTaskId,
    });
  }

  public notifyClosingAndDestroy() {
    if (this.isHost && !this.isSolo) {
      const bye: NetMessage = { type: 'host_closing' };
      for (const conn of this.clientConns.values()) {
        if (conn.open) {
          try {
            conn.send(bye);
          } catch {
            // noop
          }
        }
      }
    }
    this.destroy();
  }

  public destroy() {
    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {
        // noop
      }
    }
    this.clientConns.clear();
    this.photoBuffers.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // noop
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // noop
      }
      this.peer = null;
    }
  }
}
