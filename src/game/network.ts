import Peer, { DataConnection } from 'peerjs';
import {
  NetMessage,
  PlayerAppearance,
  PublicSyncState,
} from './types';
import { generateRoomCode, normalizeRoomCode, toPeerId } from './rules';

export interface NetworkCallbacks {
  onHostMessage?: (peerId: string, msg: NetMessage) => void;
  onClientMessage?: (msg: NetMessage) => void;
  onPeerJoin?: (peerId: string) => void;
  onPeerLeave?: (peerId: string) => void;
  onHostLost?: () => void;
  onError?: (message: string) => void;
}

/**
 * Host-authoritative PeerJS transport (`schoolwolf-v1-XXXXXX`).
 * Solo mode never opens a PeerJS connection.
 */
export class PeerNetwork {
  private peer: Peer | null = null;
  private connections: Map<string, DataConnection> = new Map();
  private hostConn: DataConnection | null = null;
  public isHost = false;
  public isSolo = true;
  public localPeerId = 'local-host';
  public roomCode = '';
  private callbacks: NetworkCallbacks;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public startSolo(): string {
    this.destroy();
    this.isSolo = true;
    this.isHost = true;
    this.localPeerId = 'local-host';
    this.roomCode = generateRoomCode();
    return this.roomCode;
  }

  public hostRoom(): Promise<string> {
    this.destroy();
    this.isSolo = false;
    this.isHost = true;
    const code = generateRoomCode();
    this.roomCode = code;
    const fullId = toPeerId(code);

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('通信サーバーへの接続がタイムアウトしました。'));
        }
      }, 10000);

      try {
        const peer = new Peer(fullId, { debug: 0 });
        this.peer = peer;

        peer.on('open', (id) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          this.localPeerId = id;
          resolve(code);
        });

        peer.on('connection', (conn) => {
          this.connections.set(conn.peer, conn);
          conn.on('open', () => {
            this.callbacks.onPeerJoin?.(conn.peer);
          });
          conn.on('data', (raw) => {
            const msg = raw as NetMessage;
            if (msg && typeof msg === 'object' && 'type' in msg) {
              this.callbacks.onHostMessage?.(conn.peer, msg);
            }
          });
          const handleClose = () => {
            if (this.connections.has(conn.peer)) {
              this.connections.delete(conn.peer);
              this.callbacks.onPeerLeave?.(conn.peer);
            }
          };
          conn.on('close', handleClose);
          conn.on('error', handleClose);
        });

        peer.on('error', (err) => {
          const msg =
            err.type === 'unavailable-id'
              ? 'ルームコードが重複しました。もう一度お試しください。'
              : '通信エラーが発生しました。ネットワークを確認してください。';
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            reject(new Error(msg));
          } else {
            this.callbacks.onError?.(msg);
          }
        });
      } catch {
        window.clearTimeout(timer);
        reject(new Error('PeerJSの初期化に失敗しました。'));
      }
    });
  }

  public joinRoom(rawCode: string, name: string, appearance: PlayerAppearance): Promise<string> {
    this.destroy();
    this.isSolo = false;
    this.isHost = false;
    const code = normalizeRoomCode(rawCode);
    this.roomCode = code;
    const targetId = toPeerId(code);

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.destroy();
          reject(new Error('ルームが見つかりません。コードを確認してください。'));
        }
      }, 10000);

      try {
        const peer = new Peer({ debug: 0 });
        this.peer = peer;

        peer.on('open', (id) => {
          this.localPeerId = id;
          const conn = peer.connect(targetId, { reliable: true });
          this.hostConn = conn;

          conn.on('open', () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            conn.send({ type: 'join_request', name, appearance } satisfies NetMessage);
            resolve(code);
          });

          conn.on('data', (raw) => {
            const msg = raw as NetMessage;
            if (msg && typeof msg === 'object' && 'type' in msg) {
              if (msg.type === 'host_closing') {
                this.callbacks.onHostLost?.();
              } else {
                this.callbacks.onClientMessage?.(msg);
              }
            }
          });

          conn.on('close', () => {
            this.callbacks.onHostLost?.();
          });

          conn.on('error', () => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              reject(new Error('ホストへの接続に失敗しました。'));
            } else {
              this.callbacks.onHostLost?.();
            }
          });
        });

        peer.on('error', (err) => {
          const msg =
            err.type === 'peer-unavailable'
              ? '指定したルームコードは見つかりませんでした。'
              : 'ルーム接続中にエラーが発生しました。';
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            this.destroy();
            reject(new Error(msg));
          } else {
            this.callbacks.onError?.(msg);
          }
        });
      } catch {
        window.clearTimeout(timer);
        reject(new Error('PeerJSの初期化に失敗しました。'));
      }
    });
  }

  public broadcastState(state: PublicSyncState) {
    if (this.isSolo || !this.isHost) return;
    // Strip secret roles AND filter ghost-only chat strictly per recipient!
    const playersSanitized = state.players.map((p) => ({
      ...p,
      role: state.screen === 'gameover' ? p.role : undefined,
    }));
    const aliveOnlyChat = state.chat.filter((m) => !m.ghostOnly);
    for (const [peerId, conn] of this.connections.entries()) {
      if (!conn.open) continue;
      const recipient = state.players.find((p) => p.id === peerId);
      const isGhost = recipient ? !recipient.alive : false;
      const sanitized: PublicSyncState = {
        ...state,
        players: playersSanitized,
        chat: isGhost || state.screen === 'gameover' ? state.chat : aliveOnlyChat,
      };
      conn.send({ type: 'state_sync', state: sanitized } satisfies NetMessage);
    }
  }

  public sendToClient(peerId: string, msg: NetMessage) {
    if (this.isSolo) return;
    const conn = this.connections.get(peerId);
    if (conn && conn.open) {
      conn.send(msg);
    }
  }

  public sendToHost(msg: NetMessage) {
    if (this.isSolo || this.isHost) return;
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  public notifyClosingAndDestroy() {
    if (!this.isSolo && this.isHost) {
      const msg: NetMessage = { type: 'host_closing' };
      for (const conn of this.connections.values()) {
        if (conn.open) conn.send(msg);
      }
    }
    this.destroy();
  }

  public destroy() {
    this.connections.forEach((c) => {
      try {
        c.close();
      } catch {
        // noop
      }
    });
    this.connections.clear();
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
