import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, RotateCcw, WifiOff } from 'lucide-react';
import { TitleScreen } from './components/TitleScreen';
import { LobbyHUD } from './components/LobbyHUD';
import { LOBBY_ROOM_BOUNDS, LobbyClassroomRenderer } from './game/lobbyCanvas';
import { PeerNetwork } from './game/network';
import { schoolAudio } from './game/audio';
import {
  CPU_PERSONALITIES,
  DEFAULT_PLAYER_APPEARANCE,
  assignRoles,
  defaultRules,
  roleDisplayName,
  sanitizeRules,
  validateRules,
} from './game/rules';
import {
  ChatMessage,
  LobbyRules,
  NetMessage,
  PlayerState,
  PublicSyncState,
  RoleId,
} from './game/types';

function makeMessageId(): string {
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeSystemMessage(text: string): ChatMessage {
  return {
    id: makeMessageId(),
    senderId: 'system',
    senderName: '放送室',
    text,
    timestamp: Date.now(),
    system: true,
  };
}

/**
 * Arranges up to 20 students comfortably in the open classroom center
 * without overlapping the perimeter desks or north-wall chalkboard.
 */
function layoutPlayersInLobby(players: PlayerState[], hostEditingBoard: boolean): PlayerState[] {
  const cx = 740;
  const cy = 548;
  const safeMinX = LOBBY_ROOM_BOUNDS.minX + 168;
  const safeMaxX = LOBBY_ROOM_BOUNDS.maxX - 168;
  const safeMinY = LOBBY_ROOM_BOUNDS.minY + 46;
  const safeMaxY = LOBBY_ROOM_BOUNDS.maxY - 110;

  return players.map((p, idx) => {
    if (p.isHost && hostEditingBoard) {
      return {
        ...p,
        x: 740,
        y: LOBBY_ROOM_BOUNDS.minY + 6,
        facing: 1,
        moving: false,
        editingBoard: true,
      };
    }

    const innerCount = Math.min(8, players.length);
    let x = cx;
    let y = cy;
    if (idx < innerCount) {
      const angle = (idx / Math.max(1, innerCount)) * Math.PI * 2 - Math.PI / 2;
      const rx = innerCount <= 4 ? 156 : 216;
      const ry = innerCount <= 4 ? 76 : 104;
      x = cx + Math.cos(angle) * rx;
      y = cy + Math.sin(angle) * ry;
    } else {
      const outerIdx = idx - innerCount;
      const outerTotal = Math.max(1, players.length - innerCount);
      const angle = (outerIdx / outerTotal) * Math.PI * 2 - Math.PI / 2 + Math.PI / outerTotal;
      x = cx + Math.cos(angle) * 344;
      y = cy + Math.sin(angle) * 146;
    }

    return {
      ...p,
      x: Math.max(safeMinX, Math.min(safeMaxX, Math.round(x))),
      y: Math.max(safeMinY, Math.min(safeMaxY, Math.round(y))),
      facing: x < cx ? 1 : -1,
      moving: false,
      editingBoard: false,
    };
  });
}

function buildSoloPlayers(host: PlayerState, maxPlayers: number): PlayerState[] {
  const targetBots = Math.max(0, Math.min(CPU_PERSONALITIES.length, maxPlayers - 1));
  const bots: PlayerState[] = CPU_PERSONALITIES.slice(0, targetBots).map((npc) => ({
    id: npc.id,
    name: npc.name,
    isHost: false,
    isBot: true,
    toneLabel: npc.toneLabel,
    appearance: { ...npc.appearance },
    x: 740,
    y: 540,
    facing: 1,
    moving: false,
    editingBoard: false,
    alive: true,
    connected: true,
  }));
  return layoutPlayersInLobby([host, ...bots], host.editingBoard);
}

const SOLO_REPLIES: Record<string, string[]> = {
  丁寧: ['了解しました。よろしくお願いします。', '確認しました、準備バッチリです。'],
  元気: ['よっしゃー！今日も楽しみだね！', 'おー、任せて！'],
  クール: ['…了解。静かに始めよう。', '問題ない。いつでもいいよ。'],
  おっとり: ['は〜い、のんびり頑張ろうね。', 'お茶でも飲んでから始めよっか。'],
  優等生: ['ルール確認済みです。規律正しく進めましょう。', '時間厳守でいきましょう。'],
  文系: ['…なんだか小説の始まりみたいな夕方ですね。', '記録はちゃんと取っておきましょう。'],
  関西弁: ['おお、ええやん！準備OKやで！', 'ほな、ぼちぼちいこか〜！'],
};

function createInitialState(): PublicSyncState {
  return {
    screen: 'title',
    roomCode: '',
    isSolo: true,
    rules: defaultRules(),
    players: [],
    countdown: null,
    chat: [],
    phaseNote: '',
  };
}

export function App() {
  const [syncState, setSyncState] = useState<PublicSyncState>(() => createInitialState());
  const [localPlayerId, setLocalPlayerId] = useState('local-host');
  const [editingBoard, setEditingBoard] = useState(false);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [hostLost, setHostLost] = useState(false);
  const [phaseReadyModal, setPhaseReadyModal] = useState<{
    role: RoleId;
    participantCount: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<LobbyClassroomRenderer | null>(null);
  const netRef = useRef<PeerNetwork | null>(null);
  const syncRef = useRef<PublicSyncState>(syncState);
  const editingBoardRef = useRef(editingBoard);
  const countdownTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const botReplyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    syncRef.current = syncState;
    document.body.dataset.state = syncState.screen;
  }, [syncState]);

  useEffect(() => {
    editingBoardRef.current = editingBoard;
  }, [editingBoard]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const commitAndBroadcast = useCallback((next: PublicSyncState) => {
    syncRef.current = next;
    setSyncState(next);
    const net = netRef.current;
    if (net && net.isHost && !net.isSolo) {
      net.broadcastState(next);
    }
  }, []);

  const handleHostMessage = useCallback(
    (peerId: string, msg: NetMessage) => {
      const cur = syncRef.current;
      if (cur.screen !== 'lobby') return;

      if (msg.type === 'join_request') {
        if (cur.players.length >= cur.rules.maxPlayers) {
          netRef.current?.sendToClient(peerId, {
            type: 'join_reject',
            reason: '満員のため入室できませんでした。',
          });
          return;
        }
        const safeName = msg.name.trim().slice(0, 12) || '転校生';
        const existing = cur.players.filter((p) => p.id !== peerId);
        const joined: PlayerState = {
          id: peerId,
          name: safeName,
          isHost: false,
          isBot: false,
          appearance: msg.appearance,
          x: 740,
          y: 540,
          facing: 1,
          moving: false,
          editingBoard: false,
          alive: true,
          connected: true,
        };
        const nextPlayers = layoutPlayersInLobby([...existing, joined], editingBoardRef.current);
        const next: PublicSyncState = {
          ...cur,
          players: nextPlayers,
          chat: [...cur.chat, makeSystemMessage(`${safeName} さんが教室に入りました。`)].slice(-50),
        };
        commitAndBroadcast(next);
        schoolAudio.playTap();
        return;
      }

      if (msg.type === 'appearance_update') {
        const nextPlayers = cur.players.map((p) =>
          p.id === peerId ? { ...p, appearance: msg.appearance } : p
        );
        commitAndBroadcast({ ...cur, players: nextPlayers });
        return;
      }

      if (msg.type === 'player_move') {
        const nextPlayers = cur.players.map((p) =>
          p.id === peerId
            ? {
                ...p,
                x: msg.x,
                y: msg.y,
                facing: msg.facing,
                moving: msg.moving,
                editingBoard: msg.editingBoard,
              }
            : p
        );
        commitAndBroadcast({ ...cur, players: nextPlayers });
        return;
      }

      if (msg.type === 'chat_send') {
        const sender = cur.players.find((p) => p.id === peerId);
        if (!sender) return;
        const clean = msg.text.trim().slice(0, 80);
        if (!clean) return;
        const until = Date.now() + 5000;
        const chatMsg: ChatMessage = {
          id: makeMessageId(),
          senderId: sender.id,
          senderName: sender.name,
          senderColor: sender.appearance.color,
          text: clean,
          timestamp: Date.now(),
        };
        const nextPlayers = cur.players.map((p) =>
          p.id === peerId ? { ...p, bubbleText: clean, bubbleUntil: until } : p
        );
        commitAndBroadcast({
          ...cur,
          players: nextPlayers,
          chat: [...cur.chat, chatMsg].slice(-50),
        });
      }
    },
    [commitAndBroadcast]
  );

  const handleClientMessage = useCallback(
    (msg: NetMessage) => {
      if (msg.type === 'state_sync') {
        setSyncState(msg.state);
        syncRef.current = msg.state;
        if (msg.state.countdown === 0) {
          schoolAudio.playCountdownTick(true);
        } else if (msg.state.countdown !== null && msg.state.countdown > 0) {
          schoolAudio.playCountdownTick(false);
        }
        return;
      }
      if (msg.type === 'join_reject') {
        setTitleError(msg.reason);
        schoolAudio.playError();
        netRef.current?.destroy();
        setSyncState(createInitialState());
        return;
      }
      if (msg.type === 'role_assign') {
        setPhaseReadyModal({
          role: msg.packet.role,
          participantCount: syncRef.current.players.length,
        });
      }
    },
    []
  );

  const handlePeerLeave = useCallback(
    (peerId: string) => {
      const cur = syncRef.current;
      const leaving = cur.players.find((p) => p.id === peerId);
      if (!leaving) return;
      const remaining = layoutPlayersInLobby(
        cur.players.filter((p) => p.id !== peerId),
        editingBoardRef.current
      );
      const next: PublicSyncState = {
        ...cur,
        players: remaining,
        chat: [...cur.chat, makeSystemMessage(`${leaving.name} さんが退出しました。`)].slice(-50),
      };
      commitAndBroadcast(next);
    },
    [commitAndBroadcast]
  );

  // Initialize PeerNetwork once
  useEffect(() => {
    const net = new PeerNetwork({
      onHostMessage: handleHostMessage,
      onClientMessage: handleClientMessage,
      onPeerLeave: handlePeerLeave,
      onHostLost: () => {
        clearCountdownTimer();
        setHostLost(true);
        schoolAudio.playError();
      },
      onError: (msg) => {
        showToast(msg);
      },
    });
    netRef.current = net;

    return () => {
      clearCountdownTimer();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (botReplyTimerRef.current !== null) window.clearTimeout(botReplyTimerRef.current);
      net.notifyClosingAndDestroy();
      netRef.current = null;
    };
  }, [clearCountdownTimer, handleClientMessage, handleHostMessage, handlePeerLeave, showToast]);

  // Mount isolated 2.5D classroom renderer when on lobby screen
  useEffect(() => {
    if (syncState.screen !== 'lobby' || !canvasRef.current) {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      return;
    }

    const renderer = new LobbyClassroomRenderer(canvasRef.current, {
      rules: syncState.rules,
      players: syncState.players,
      localPlayerId,
      editingBoard,
      countdown: syncState.countdown,
    });
    rendererRef.current = renderer;

    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
    // Re-create only when entering/leaving lobby screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState.screen]);

  // Push live state snapshots into the Canvas 2D renderer without re-mounting
  useEffect(() => {
    rendererRef.current?.updateSnapshot({
      rules: syncState.rules,
      players: syncState.players,
      localPlayerId,
      editingBoard,
      countdown: syncState.countdown,
    });
  }, [syncState.rules, syncState.players, syncState.countdown, localPlayerId, editingBoard]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      schoolAudio.setMuted(next);
      if (!next) schoolAudio.playTap();
      return next;
    });
  }, []);

  const handlePlaySolo = useCallback((name: string) => {
    schoolAudio.unlock();
    schoolAudio.playTap();
    setTitleError(null);
    setHostLost(false);
    setPhaseReadyModal(null);
    setEditingBoard(false);

    const net = netRef.current;
    if (!net) return;
    net.startSolo();
    setLocalPlayerId(net.localPeerId);

    const rules = defaultRules();
    const host: PlayerState = {
      id: net.localPeerId,
      name,
      isHost: true,
      isBot: false,
      appearance: { ...DEFAULT_PLAYER_APPEARANCE },
      x: 740,
      y: 540,
      facing: 1,
      moving: false,
      editingBoard: false,
      alive: true,
      connected: true,
    };

    const next: PublicSyncState = {
      screen: 'lobby',
      roomCode: '',
      isSolo: true,
      rules,
      players: buildSoloPlayers(host, rules.maxPlayers),
      countdown: null,
      chat: [makeSystemMessage('ソロプレイを開始しました。黒板からルールを調整できます。')],
      phaseNote: 'Phase 1',
    };
    syncRef.current = next;
    setSyncState(next);
    schoolAudio.playSchoolChime(true);
  }, []);

  const handleCreateRoom = useCallback(async (name: string) => {
    schoolAudio.unlock();
    schoolAudio.playTap();
    setTitleError(null);
    setHostLost(false);
    setPhaseReadyModal(null);
    setEditingBoard(false);
    setBusy(true);

    try {
      const net = netRef.current;
      if (!net) return;
      const code = await net.hostRoom();
      setLocalPlayerId(net.localPeerId);

      const rules = defaultRules();
      const host: PlayerState = {
        id: net.localPeerId,
        name,
        isHost: true,
        isBot: false,
        appearance: { ...DEFAULT_PLAYER_APPEARANCE },
        x: 740,
        y: 540,
        facing: 1,
        moving: false,
        editingBoard: false,
        alive: true,
        connected: true,
      };
      const next: PublicSyncState = {
        screen: 'lobby',
        roomCode: code,
        isSolo: false,
        rules,
        players: layoutPlayersInLobby([host], false),
        countdown: null,
        chat: [makeSystemMessage(`ルーム ${code} を作成しました。右上のコードで招待できます。`)],
        phaseNote: 'Phase 1',
      };
      syncRef.current = next;
      setSyncState(next);
      schoolAudio.playSchoolChime(true);
    } catch (err) {
      schoolAudio.playError();
      setTitleError(err instanceof Error ? err.message : 'ルームの作成に失敗しました。');
    } finally {
      setBusy(false);
    }
  }, []);

  const handleJoinRoom = useCallback(async (name: string, code: string) => {
    schoolAudio.unlock();
    schoolAudio.playTap();
    setTitleError(null);
    setHostLost(false);
    setPhaseReadyModal(null);
    setEditingBoard(false);
    setBusy(true);

    try {
      const net = netRef.current;
      if (!net) return;
      const normalized = await net.joinRoom(code, name, DEFAULT_PLAYER_APPEARANCE);
      setLocalPlayerId(net.localPeerId);

      const pending: PublicSyncState = {
        screen: 'lobby',
        roomCode: normalized,
        isSolo: false,
        rules: defaultRules(),
        players: [],
        countdown: null,
        chat: [makeSystemMessage(`ルーム ${normalized} へ接続しています…`)],
        phaseNote: 'Phase 1',
      };
      syncRef.current = pending;
      setSyncState(pending);
    } catch (err) {
      schoolAudio.playError();
      setTitleError(err instanceof Error ? err.message : 'ルームへの参加に失敗しました。');
    } finally {
      setBusy(false);
    }
  }, []);

  const handleToggleEditBoard = useCallback(
    (open: boolean) => {
      schoolAudio.unlock();
      schoolAudio.playTap();
      setEditingBoard(open);
      const net = netRef.current;
      if (!net || !net.isHost) return;
      const cur = syncRef.current;
      const updated = layoutPlayersInLobby(
        cur.players.map((p) => (p.isHost ? { ...p, editingBoard: open } : p)),
        open
      );
      commitAndBroadcast({ ...cur, players: updated });
    },
    [commitAndBroadcast]
  );

  const handleUpdateRules = useCallback(
    (nextRaw: LobbyRules) => {
      const net = netRef.current;
      if (!net || !net.isHost) return;
      schoolAudio.unlock();
      schoolAudio.playChalk();
      const rules = sanitizeRules(nextRaw);
      const cur = syncRef.current;

      let players = cur.players;
      if (cur.isSolo) {
        const host = cur.players.find((p) => p.isHost) ?? cur.players[0];
        if (host) {
          players = buildSoloPlayers({ ...host, editingBoard: editingBoardRef.current }, rules.maxPlayers);
        }
      }

      commitAndBroadcast({
        ...cur,
        rules,
        players,
      });
    },
    [commitAndBroadcast]
  );

  const handleCancelCountdown = useCallback(() => {
    clearCountdownTimer();
    schoolAudio.playTap();
    const cur = syncRef.current;
    if (!netRef.current?.isHost) return;
    const next: PublicSyncState = {
      ...cur,
      countdown: null,
      chat: [...cur.chat, makeSystemMessage('開始カウントダウンをキャンセルしました。')].slice(-50),
    };
    commitAndBroadcast(next);
  }, [clearCountdownTimer, commitAndBroadcast]);

  const handleStartCountdown = useCallback(() => {
    schoolAudio.unlock();
    const net = netRef.current;
    if (!net || !net.isHost) return;
    const cur = syncRef.current;
    const check = validateRules(cur.rules);
    if (!check.valid) {
      schoolAudio.playError();
      showToast(check.error ?? 'ルール設定を確認してください。');
      return;
    }
    if (cur.players.length < 4) {
      schoolAudio.playError();
      showToast('ゲーム開始には最低4人の参加者が必要です。');
      return;
    }

    setEditingBoard(false);
    setPhaseReadyModal(null);
    clearCountdownTimer();

    const updatedPlayers = layoutPlayersInLobby(
      cur.players.map((p) => ({ ...p, editingBoard: false })),
      false
    );
    commitAndBroadcast({
      ...cur,
      players: updatedPlayers,
      countdown: 10,
      chat: [...cur.chat, makeSystemMessage('放課後のチャイムまであと10秒です…')].slice(-50),
    });
    schoolAudio.playSchoolChime(true);

    countdownTimerRef.current = window.setInterval(() => {
      const latest = syncRef.current;
      if (latest.countdown === null) {
        clearCountdownTimer();
        return;
      }
      const nextCount = latest.countdown - 1;
      if (nextCount > 0) {
        schoolAudio.playCountdownTick(false);
        commitAndBroadcast({ ...latest, countdown: nextCount });
      } else {
        clearCountdownTimer();
        schoolAudio.playCountdownTick(true);
        schoolAudio.playSchoolChime(false);
        const ids = latest.players.map((p) => p.id);
        const assigned = assignRoles(ids, latest.rules);
        const myRole = assigned[localPlayerId] ?? 'student';

        // Deliver private role packets to connected online peers (kept hidden from public sync)
        if (!latest.isSolo) {
          for (const p of latest.players) {
            if (!p.isHost && !p.isBot) {
              const role = assigned[p.id] ?? 'student';
              const allies =
                role === 'prankster' ? ids.filter((id) => assigned[id] === 'prankster' && id !== p.id) : [];
              netRef.current?.sendToClient(p.id, {
                type: 'role_assign',
                packet: { role, allies, taskIds: [] },
              });
            }
          }
        }

        commitAndBroadcast({
          ...latest,
          countdown: 0,
          chat: [...latest.chat, makeSystemMessage('準備完了！チャイムが鳴りました。')].slice(-50),
        });
        setPhaseReadyModal({
          role: myRole,
          participantCount: latest.players.length,
        });
      }
    }, 1000);
  }, [clearCountdownTimer, commitAndBroadcast, localPlayerId, showToast]);

  const handleSendChat = useCallback(
    (rawText: string) => {
      const clean = rawText.trim().slice(0, 80);
      if (!clean) return;
      schoolAudio.unlock();
      schoolAudio.playTap();
      const net = netRef.current;
      if (!net) return;

      if (!net.isHost && !net.isSolo) {
        net.sendToHost({ type: 'chat_send', text: clean });
        return;
      }

      const cur = syncRef.current;
      const me = cur.players.find((p) => p.id === localPlayerId) ?? cur.players[0];
      if (!me) return;
      const until = Date.now() + 5000;
      const msg: ChatMessage = {
        id: makeMessageId(),
        senderId: me.id,
        senderName: me.name,
        senderColor: me.appearance.color,
        text: clean,
        timestamp: Date.now(),
      };
      const nextPlayers = cur.players.map((p) =>
        p.id === me.id ? { ...p, bubbleText: clean, bubbleUntil: until } : p
      );
      commitAndBroadcast({
        ...cur,
        players: nextPlayers,
        chat: [...cur.chat, msg].slice(-50),
      });

      // Friendly lightweight CPU bubble echo in solo lobby
      if (cur.isSolo) {
        const bots = cur.players.filter((p) => p.isBot);
        if (bots.length > 0) {
          if (botReplyTimerRef.current !== null) window.clearTimeout(botReplyTimerRef.current);
          botReplyTimerRef.current = window.setTimeout(() => {
            const latest = syncRef.current;
            if (latest.screen !== 'lobby') return;
            const responder = bots[Math.floor(Math.random() * bots.length)];
            const pool = SOLO_REPLIES[responder.toneLabel ?? '丁寧'] ?? SOLO_REPLIES['丁寧'];
            const reply = pool[Math.floor(Math.random() * pool.length)];
            const replyUntil = Date.now() + 4500;
            const botMsg: ChatMessage = {
              id: makeMessageId(),
              senderId: responder.id,
              senderName: responder.name,
              senderColor: responder.appearance.color,
              text: reply,
              timestamp: Date.now(),
            };
            const updated: PublicSyncState = {
              ...latest,
              players: latest.players.map((p) =>
                p.id === responder.id ? { ...p, bubbleText: reply, bubbleUntil: replyUntil } : p
              ),
              chat: [...latest.chat, botMsg].slice(-50),
            };
            syncRef.current = updated;
            setSyncState(updated);
          }, 850);
        }
      }
    },
    [commitAndBroadcast, localPlayerId]
  );

  const handleLeave = useCallback(() => {
    schoolAudio.playTap();
    clearCountdownTimer();
    if (botReplyTimerRef.current !== null) window.clearTimeout(botReplyTimerRef.current);
    netRef.current?.notifyClosingAndDestroy();
    setEditingBoard(false);
    setPhaseReadyModal(null);
    setHostLost(false);
    setTitleError(null);
    const fresh = createInitialState();
    syncRef.current = fresh;
    setSyncState(fresh);
  }, [clearCountdownTimer]);

  const handleReturnFromReady = useCallback(() => {
    schoolAudio.playTap();
    setPhaseReadyModal(null);
    if (netRef.current?.isHost) {
      const cur = syncRef.current;
      commitAndBroadcast({ ...cur, countdown: null });
    }
  }, [commitAndBroadcast]);

  const isHost = netRef.current?.isHost ?? syncState.isSolo;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#111722] select-none">
      {syncState.screen === 'title' ? (
        <TitleScreen
          defaultName="あかね"
          muted={muted}
          busy={busy}
          errorText={titleError}
          onToggleMute={handleToggleMute}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onPlaySolo={handlePlaySolo}
          onClearError={() => setTitleError(null)}
        />
      ) : (
        <div className="relative h-full w-full overflow-hidden">
          {/* Isolated 2.5D Classroom Canvas */}
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            aria-label="放課後の教室ロビー"
          />
          {/* Subtle atmospheric film vignette */}
          <div className="film-vignette pointer-events-none absolute inset-0" />

          {/* Frosted Glass Lobby HUD & Chalkboard Rules Editor */}
          <LobbyHUD
            roomCode={syncState.roomCode}
            isHost={isHost}
            isSolo={syncState.isSolo}
            muted={muted}
            rules={syncState.rules}
            players={syncState.players}
            chat={syncState.chat}
            countdown={syncState.countdown}
            editingBoard={editingBoard}
            onToggleMute={handleToggleMute}
            onToggleEditBoard={handleToggleEditBoard}
            onUpdateRules={handleUpdateRules}
            onStartCountdown={handleStartCountdown}
            onCancelCountdown={handleCancelCountdown}
            onSendChat={handleSendChat}
            onLeave={handleLeave}
          />
        </div>
      )}

      {/* Subtle transient feedback toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 glass-panel rounded-lg px-4 py-2 text-xs text-[#f5ce52] shadow-lg anim-enter">
          {toast}
        </div>
      )}

      {/* Honest Phase 1 Ready Modal when 10s chime countdown finishes */}
      {phaseReadyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d121a]/65 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-md rounded-xl p-6 text-center shadow-2xl border border-[#f5ce52]/35 anim-pop">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#6ba38d]/20 border border-[#6ba38d]/45 text-[#6ba38d]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="font-hand text-xl font-bold text-[#f1efea] tracking-wide">
              放課後のチャイムが鳴りました
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#f1efea]/75">
              Phase 1（デザイン基盤・タイトル・PeerJS通信・教室ロビー＆黒板ルール・10秒カウント）が完了しました。
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
              <div className="rounded-lg bg-white/5 border border-white/10 p-3">
                <div className="text-[10px] text-[#f1efea]/55">参加人数</div>
                <div className="mt-0.5 font-mono-code text-base font-bold text-[#f1efea]">
                  {phaseReadyModal.participantCount}人
                </div>
              </div>
              <div className="rounded-lg bg-white/5 border border-white/10 p-3">
                <div className="text-[10px] text-[#f1efea]/55">仮割り当て役職</div>
                <div className="mt-0.5 text-base font-bold text-[#f5ce52]">
                  {roleDisplayName(phaseReadyModal.role)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReturnFromReady}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f5ce52] py-2.5 text-sm font-bold text-[#1d2823] hover:bg-[#f9d96f] cursor-pointer transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              ロビーに戻る
            </button>
          </div>
        </div>
      )}

      {/* Clean Host Disconnect Notice */}
      {hostLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d121a]/75 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-sm rounded-xl p-6 text-center shadow-2xl border border-[#d4655a]/40 anim-pop">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#d4655a]/20 text-[#d4655a]">
              <WifiOff className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-[#f1efea]">ホストとの接続が切れました</h2>
            <p className="mt-2 text-xs text-[#f1efea]/70">
              ルームが解散されたか、通信が中断されました。タイトル画面へ戻ります。
            </p>
            <button
              type="button"
              onClick={handleLeave}
              className="mt-5 w-full rounded-lg bg-[#d4655a] py-2.5 text-sm font-bold text-white hover:bg-[#df756b] cursor-pointer transition-colors"
            >
              タイトルに戻る
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
