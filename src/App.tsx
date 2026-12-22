import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Crosshair, Eye } from 'lucide-react';
import {
  ActiveSabotage,
  AppScreen,
  AssignedTask,
  CarryStage,
  CarryTaskKind,
  CarryVisualId,
  ChatMessage,
  DebugBotPath,
  GameResult,
  GameSettings,
  LabelProjection,
  LobbyRules,
  NetMessage,
  PhotoEvidence,
  PlayerState,
  PublicSyncState,
  RoleId,
  RoleRevealInfo,
  SabotageType,
  SeerReport,
  TaskKind,
  WitnessEvent,
} from './game/types';
import { ALL_TASKS_CATALOG, MAPS, getCarryTasksForMap, getRoomNameAt } from './game/maps';
import {
  BotMotionState,
  EMERGENCY_INTERACT_RADIUS,
  createBotMotionState,
  getMapAllColliders,
  stepBotSteering,
} from './game/ai';
import {
  BOT_NAMES,
  assignRoles,
  checkWinCondition,
  defaultRules,
  eliminationLabel,
  generateBotTestimony,
  getActiveTaskCoord,
  isWolfRole,
  makeBotAppearance,
  pickBotVote,
  pickTasksForPlayer,
  roleDisplayName,
  tallyVotes,
} from './game/rules';
import { SchoolGameEngine } from './game/engine';
import { PeerNetwork } from './game/network';
import { schoolAudio } from './game/audio';
import { TitleScreen } from './components/TitleScreen';
import { LobbyHUD } from './components/LobbyHUD';
import { GameHUD, NightActionOverlay } from './components/GameHUD';
import { TaskModal } from './components/TaskModal';
import { MeetingModal } from './components/MeetingModal';
import { ResultModal } from './components/ResultModal';
import { SettingsModal, DebugActions } from './components/SettingsModal';
import { VirtualJoystick } from './components/VirtualJoystick';
import { RoleRevealOverlay } from './components/RoleRevealOverlay';
import { MorningHRCard } from './components/MorningHRCard';

const MAX_CHAT = 50;

function makeInitialState(): PublicSyncState {
  return {
    screen: 'title',
    roomCode: '',
    rules: defaultRules(),
    players: [],
    countdown: null,
    phaseLabel: '休み時間',
    isNight: false,
    dayNumber: 1,
    phaseTimer: 60,
    taskProgressDone: 0,
    taskProgressTotal: 0,
    victims: [],
    sabotage: null,
    meeting: null,
    result: null,
    chat: [],
    lastToast: null,
    emergencyUsesLeft: 2,
  };
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SchoolGameEngine | null>(null);
  const netRef = useRef<PeerNetwork | null>(null);

  const [syncState, setSyncState] = useState<PublicSyncState>(makeInitialState);
  const syncRef = useRef<PublicSyncState>(syncState);
  syncRef.current = syncState;

  const [myId, setMyId] = useState('local-host');
  const myIdRef = useRef('local-host');
  myIdRef.current = myId;

  const [isHost, setIsHost] = useState(true);
  const isHostRef = useRef(true);
  isHostRef.current = isHost;

  const [isSolo, setIsSolo] = useState(true);
  const isSoloRef = useRef(true);
  isSoloRef.current = isSolo;

  const [myRole, setMyRole] = useState<RoleId>('student');
  const [myAllies, setMyAllies] = useState<string[]>([]);
  const [myTasks, setMyTasks] = useState<AssignedTask[]>([]);
  const [myPhotos, setMyPhotos] = useState<PhotoEvidence[]>([]);
  const [allPhotos, setAllPhotos] = useState<PhotoEvidence[]>([]);
  const [seerReports, setSeerReports] = useState<SeerReport[]>([]);
  const [roleReveal, setRoleReveal] = useState<RoleRevealInfo | null>(null);
  const [morningHR, setMorningHR] = useState<{
    dayNumber: number;
    summary: string;
    highlight: 'victim' | 'saved' | 'none';
  } | null>(null);
  const [sabMenuSignal, setSabMenuSignal] = useState(0);

  const [editingBoard, setEditingBoard] = useState(false);
  const [activeTask, setActiveTask] = useState<AssignedTask | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [hostLostModal, setHostLostModal] = useState(false);
  const [flashWhite, setFlashWhite] = useState(false);

  const [localPos, setLocalPos] = useState({ x: 0, z: 3.9, roomName: '2年B組（放課後）' });
  const [pointerLocked, setPointerLocked] = useState(false);
  const [faceViewActive, setFaceViewActive] = useState(false);
  const [labels, setLabels] = useState<LabelProjection[]>([]);
  const [killCooldown, setKillCooldown] = useState(0);
  const [roleCooldown, setRoleCooldown] = useState(0);
  const [sabotageCooldown, setSabotageCooldown] = useState(0);
  const [nightSubmitted, setNightSubmitted] = useState(false);
  const [debugVisualize, setDebugVisualize] = useState(false);
  const [myLastProtectedId, setMyLastProtectedId] = useState<string | null>(null);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [carryShock, setCarryShock] = useState(0);

  const [settings, setSettings] = useState<GameSettings>({
    volume: 0.55,
    muted: false,
    cameraSensitivity: 1.0,
    cpuDifficulty: 'normal',
    taskDifficulty: 'normal',
    forcedRole: 'random',
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Smooth decay for fragile carry shock gauge
  useEffect(() => {
    if (carryShock <= 0) return;
    const id = window.setInterval(() => {
      setCarryShock((s) => (s <= 1.5 ? 0 : s - 1.5));
    }, 220);
    return () => window.clearInterval(id);
  }, [carryShock > 0]);

  // Host-only secret authority refs (never leaked to clients!)
  const rolesRef = useRef<Record<string, RoleId>>({});
  const allTasksRef = useRef<Record<string, AssignedTask[]>>({});
  const witnessesRef = useRef<WitnessEvent[]>([]);
  const killsByPlayerRef = useRef<Record<string, number>>({});
  const protectsByPlayerRef = useRef<Record<string, number>>({});
  const botMotionsRef = useRef<Record<string, BotMotionState>>({});
  const debugBotPathsRef = useRef<DebugBotPath[]>([]);
  const lastProtectedByActorRef = useRef<Record<string, string>>({});
  const botKillCdRef = useRef<Record<string, number>>({});
  const nightActionsRef = useRef<Record<string, { action: string; targetId?: string }>>({});
  const countdownTimerRef = useRef<number | null>(null);
  const roleRevealTimerRef = useRef<number | null>(null);
  const morningTimerRef = useRef<number | null>(null);
  const lastBreakBeepRef = useRef<number>(999);
  const toastSeqRef = useRef(1);

  // Detect touch device (PC must NEVER show virtual joystick!)
  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;
  }, []);

  // Sync audio settings
  useEffect(() => {
    schoolAudio.setVolume(settings.volume);
    schoolAudio.setMuted(settings.muted);
  }, [settings.volume, settings.muted]);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = syncState.screen;
  }, [syncState.screen]);

  const commitState = useCallback((updater: (prev: PublicSyncState) => PublicSyncState, broadcast = true) => {
    setSyncState((prev) => {
      const next = updater(prev);
      syncRef.current = next;
      if (broadcast && isHostRef.current && !isSoloRef.current) {
        netRef.current?.broadcastState(next);
      }
      return next;
    });
  }, []);

  const pushChat = useCallback(
    (senderId: string, senderName: string, text: string, opts?: { system?: boolean; color?: string; ghostOnly?: boolean }) => {
      const msg: ChatMessage = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId,
        senderName,
        senderColor: opts?.color,
        text,
        timestamp: Date.now(),
        system: opts?.system,
        ghostOnly: opts?.ghostOnly,
      };
      commitState((prev) => ({
        ...prev,
        chat: [...prev.chat.slice(-(MAX_CHAT - 1)), msg],
        players: opts?.system || opts?.ghostOnly
          ? prev.players
          : prev.players.map((p) =>
              p.id === senderId ? { ...p, bubbleText: text, bubbleUntil: Date.now() + 4500 } : p
            ),
      }));
    },
    [commitState]
  );

  const showToast = useCallback(
    (text: string, tone: 'info' | 'warn' | 'danger' | 'success' = 'info') => {
      const id = toastSeqRef.current++;
      commitState((prev) => ({ ...prev, lastToast: { id, text, tone } }));
    },
    [commitState]
  );

  // Sync NPCs to fill remaining slots in Solo mode
  const fillBotsIfSolo = useCallback((players: PlayerState[], maxPlayers: number): PlayerState[] => {
    const humans = players.filter((p) => !p.isBot);
    const out = [...humans];
    let botIdx = 0;
    while (out.length < maxPlayers && botIdx < BOT_NAMES.length) {
      const id = `bot_${botIdx}`;
      const existing = players.find((p) => p.id === id);
      if (existing) {
        out.push(existing);
      } else {
        const lobbySpots: Array<[number, number]> = [
          [-1.75, 1.55],
          [1.75, 1.55],
          [-0.9, 0.55],
          [0.9, 0.55],
          [0.0, -0.55],
          [-1.85, -1.15],
          [1.85, -1.15],
          [-0.85, -1.95],
          [0.85, -1.95],
        ];
        const [sx, sz] = lobbySpots[botIdx % lobbySpots.length];
        out.push({
          id,
          name: BOT_NAMES[botIdx],
          isHost: false,
          isBot: true,
          appearance: makeBotAppearance(botIdx + 1),
          x: sx,
          y: 0,
          z: sz,
          yaw: Math.atan2(-sx, 3.9 - sz),
          moving: false,
          editingBoard: false,
          alive: true,
          connected: true,
          tasksCompleted: 0,
          tasksTotal: 0,
        });
      }
      botIdx++;
    }
    return out;
  }, []);

  // ---------- Host-authoritative Game Flow ----------
  const finalizeGameIfWon = useCallback(
    (stateSnapshot: PublicSyncState, sabotageFailed = false): boolean => {
      const playersWithRoles = stateSnapshot.players.map((p) => ({
        alive: p.alive,
        role: rolesRef.current[p.id] ?? 'student',
      }));
      const outcome = checkWinCondition({
        players: playersWithRoles,
        taskDone: stateSnapshot.taskProgressDone,
        taskTotal: stateSnapshot.taskProgressTotal,
        sabotageFailed,
      });
      if (!outcome) return false;

      const result: GameResult = {
        winner: outcome.winner,
        reason: outcome.reason,
        modeId: stateSnapshot.rules.modeId,
        mapId: stateSnapshot.rules.mapId,
        players: stateSnapshot.players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.appearance.color,
          appearance: p.appearance,
          role: rolesRef.current[p.id] ?? 'student',
          alive: p.alive,
          tasksCompleted: p.tasksCompleted,
          tasksTotal: p.tasksTotal,
          kills: killsByPlayerRef.current[p.id] ?? 0,
          protects: protectsByPlayerRef.current[p.id] ?? 0,
          isBot: p.isBot,
        })),
        photos: allPhotos.length > 0 ? allPhotos : stateSnapshot.meeting?.submittedPhotos ?? [],
      };
      schoolAudio.playResultFanfare(outcome.winner === 'students');
      setRoleReveal(null);
      setMorningHR(null);
      commitState((prev) => ({
        ...prev,
        screen: 'gameover',
        result,
        sabotage: null,
        meeting: null,
        isNight: false,
        countdown: null,
      }));
      return true;
    },
    [allPhotos, commitState]
  );

  const startMatchHost = useCallback(() => {
    const prev = syncRef.current;
    const map = MAPS[prev.rules.mapId];
    const assigned = assignRoles(
      prev.players.map((p) => p.id),
      prev.rules
    );

    // Optional debug forced starting role for host
    const forced = settingsRef.current.forcedRole ?? 'random';
    if (forced !== 'random') {
      const swapEntry = Object.entries(assigned).find(
        ([pid, r]) => pid !== myIdRef.current && r === forced
      );
      if (swapEntry) {
        const [swapId] = swapEntry;
        assigned[swapId] = assigned[myIdRef.current] ?? 'student';
      }
      assigned[myIdRef.current] = forced;
    }

    rolesRef.current = assigned;
    witnessesRef.current = [];
    killsByPlayerRef.current = {};
    protectsByPlayerRef.current = {};
    botMotionsRef.current = {};
    debugBotPathsRef.current = [];
    lastProtectedByActorRef.current = {};
    botKillCdRef.current = {};
    nightActionsRef.current = {};
    lastBreakBeepRef.current = 999;

    const tasksByPlayer: Record<string, AssignedTask[]> = {};
    let totalTasks = 0;

    const updatedPlayers = prev.players.map((p, idx) => {
      const tasks = pickTasksForPlayer(prev.rules.mapId, prev.rules.taskCount);
      tasksByPlayer[p.id] = tasks;
      // Global progress counts every player's personal assigned tasks (N × playerCount)
      totalTasks += tasks.length;
      const angle = Math.PI / 2 + (idx / Math.max(1, prev.players.length)) * Math.PI * 2;
      const sx = map.spawnCenter.x + Math.cos(angle) * 1.35;
      const sz = map.spawnCenter.z + Math.sin(angle) * 1.35;
      if (p.isBot) {
        botMotionsRef.current[p.id] = createBotMotionState(p.id, sx, sz);
      }
      return {
        ...p,
        alive: true,
        editingBoard: false,
        x: sx,
        z: sz,
        yaw: 0,
        moving: false,
        tasksCompleted: 0,
        tasksTotal: tasks.length,
        bubbleText: undefined,
        history: [map.meetingRoomName],
      };
    });
    allTasksRef.current = tasksByPlayer;

    const localR = assigned[myIdRef.current] ?? 'student';
    const localAllyIds = isWolfRole(localR)
      ? updatedPlayers.filter((x) => x.id !== myIdRef.current && isWolfRole(assigned[x.id])).map((x) => x.id)
      : [];
    const localAllyNames = updatedPlayers
      .filter((x) => localAllyIds.includes(x.id))
      .map((x) => x.name);

    setMyRole(localR);
    setMyAllies(localAllyIds);
    setMyTasks(tasksByPlayer[myIdRef.current] ?? []);
    setMyPhotos([]);
    setAllPhotos([]);
    setSeerReports([]);
    setEditingBoard(false);
    setActiveTask(null);
    setMorningHR(null);
    setKillCooldown(prev.rules.modeId === 'festival_realtime' ? 12 : 0);
    setRoleCooldown(4);
    setSabotageCooldown(10);
    setNightSubmitted(false);
    setMyLastProtectedId(null);

    // Show 3.5-second Role Reveal cut-in
    setRoleReveal({ role: localR, allyNames: localAllyNames });
    if (roleRevealTimerRef.current !== null) window.clearTimeout(roleRevealTimerRef.current);
    roleRevealTimerRef.current = window.setTimeout(() => {
      setRoleReveal(null);
      roleRevealTimerRef.current = null;
    }, 3500);

    // Send private roles to online clients (NEVER in public broadcast!)
    if (!isSoloRef.current) {
      for (const p of updatedPlayers) {
        if (p.id === myIdRef.current || p.isBot) continue;
        const r = assigned[p.id];
        const allies = isWolfRole(r)
          ? updatedPlayers.filter((x) => x.id !== p.id && isWolfRole(assigned[x.id])).map((x) => x.id)
          : [];
        netRef.current?.sendToClient(p.id, {
          type: 'role_assign',
          role: r,
          tasks: tasksByPlayer[p.id],
          allies,
        });
      }
    }

    schoolAudio.playSchoolChime(true);
    commitState((cur) => ({
      ...cur,
      screen: 'playing',
      countdown: null,
      players: updatedPlayers,
      victims: [],
      sabotage: null,
      meeting: null,
      result: null,
      isNight: false,
      dayNumber: 1,
      emergencyUsesLeft: 2,
      phaseLabel: cur.rules.modeId === 'night_class' ? '休み時間（昼）' : '文化祭・自由行動',
      phaseTimer: 180,
      taskProgressDone: 0,
      taskProgressTotal: totalTasks,
      chat: [
        {
          id: `sys_${Date.now()}`,
          senderId: 'system',
          senderName: 'システム',
          text:
            cur.rules.modeId === 'night_class'
              ? '通常授業モード開始！昼のうちにタスクを進め、夜の授業に備えましょう。'
              : '文化祭モード開始！いつでもイタズラに気をつけてタスクを完了させましょう。',
          timestamp: Date.now(),
          system: true,
        },
      ],
    }));
  }, [commitState]);

  const startMeetingHost = useCallback(
    (
      reason: 'emergency' | 'report' | 'morning_hr',
      callerName: string,
      opts?: { victimId?: string; victimName?: string; victimRoom?: string; morningSummary?: string; morningHighlight?: 'victim' | 'saved' | 'none' }
    ) => {
      if (syncRef.current.screen === 'meeting' || syncRef.current.screen === 'gameover') return;
      schoolAudio.playEmergencyBell();
      setActiveTask(null);
      setMorningHR(null);

      commitState((prev) => ({
        ...prev,
        screen: 'meeting',
        isNight: false,
        sabotage: null,
        victims: prev.victims.map((v) =>
          v.id === opts?.victimId || reason === 'emergency' ? { ...v, reported: true } : v
        ),
        meeting: {
          reason,
          callerName,
          victimName: opts?.victimName,
          victimRoom: opts?.victimRoom,
          phase: 'discuss',
          remainingSec: 32,
          votes: {},
          ejectedId: null,
          ejectedName: null,
          ejectedWasWolf: null,
          ejectedRole: null,
          showRoleOnEject: true,
          tie: false,
          submittedPhotos: [],
          morningSummary: opts?.morningSummary,
          morningHighlight: opts?.morningHighlight,
        },
      }));

      // Trigger staggered Japanese AI NPC testimonies during meeting
      if (isSoloRef.current) {
        const aliveBots = syncRef.current.players.filter((p) => p.isBot && p.alive);
        const wolfIds = Object.entries(rolesRef.current)
          .filter(([, r]) => isWolfRole(r))
          .map(([id]) => id);
        aliveBots.slice(0, 4).forEach((bot, idx) => {
          window.setTimeout(() => {
            if (syncRef.current.screen !== 'meeting') return;
            const line = generateBotTestimony({
              bot,
              botRole: rolesRef.current[bot.id] ?? 'student',
              witnesses: witnessesRef.current,
              alivePlayers: syncRef.current.players.filter((p) => p.alive),
              mapId: syncRef.current.rules.mapId,
              difficulty: settingsRef.current.cpuDifficulty ?? 'normal',
              photos: syncRef.current.meeting?.submittedPhotos ?? [],
              wolfAllies: wolfIds,
            });
            pushChat(bot.id, bot.name, line, { color: bot.appearance.color });
          }, 1600 + idx * 2300);
        });
      }
    },
    [commitState, pushChat]
  );

  const performKillHost = useCallback(
    (killerId: string, targetId: string, validateDistance = false) => {
      const cur = syncRef.current;
      const killer = cur.players.find((p) => p.id === killerId && p.alive);
      const target = cur.players.find((p) => p.id === targetId && p.alive);
      if (!killer || !target || killerId === targetId) return;
      if (!isWolfRole(rolesRef.current[killerId])) return;
      if (validateDistance && Math.hypot(killer.x - target.x, killer.z - target.z) > 4.2) return;

      killsByPlayerRef.current[killerId] = (killsByPlayerRef.current[killerId] ?? 0) + 1;
      const roomName = getRoomNameAt(MAPS[cur.rules.mapId], target.x, target.z);
      const victim = {
        id: `vic_${Date.now()}_${target.id}`,
        playerId: target.id,
        playerName: target.name,
        color: target.appearance.color,
        x: target.x,
        z: target.z,
        roomName,
        reported: false,
        createdAt: Date.now(),
      };
      for (const b of cur.players) {
        if (!b.isBot || !b.alive || b.id === killerId || b.id === targetId) continue;
        if (Math.hypot(b.x - target.x, b.z - target.z) < 8.5) {
          witnessesRef.current.push({
            time: Date.now(),
            observerId: b.id,
            targetId: killer.id,
            targetName: killer.name,
            roomName,
            suspicious: true,
          });
        }
      }

      if (targetId === myIdRef.current || killerId === myIdRef.current) {
        schoolAudio.playKill();
      }
      commitState((prev) => {
        const next: PublicSyncState = {
          ...prev,
          players: prev.players.map((p) => (p.id === targetId ? { ...p, alive: false } : p)),
          victims: [...prev.victims, victim],
        };
        window.setTimeout(() => finalizeGameIfWon(next), 300);
        return next;
      });
    },
    [commitState, finalizeGameIfWon]
  );

  const setPlayerCarryHost = useCallback(
    (playerId: string, visualId: CarryVisualId | null) => {
      commitState((prev) => ({
        ...prev,
        players: prev.players.map((p) =>
          p.id === playerId ? { ...p, carryingVisualId: visualId } : p
        ),
      }));
    },
    [commitState]
  );

  const completeTaskHost = useCallback(
    (playerId: string, spotId: string) => {
      const list = allTasksRef.current[playerId];
      if (!list) return;
      const t = list.find((x) => x.spotId === spotId);
      if (!t || t.completed) return;
      t.completed = true;
      if (t.isCarry) t.carryStage = 'done';

      const stillCarrying =
        list.find((x) => !x.completed && x.isCarry && (x.carryStage === 'midway' || x.carryStage === 'dropoff'))
          ?.carryVisualId ?? null;

      if (playerId === myIdRef.current) {
        setMyTasks([...list]);
        if (!stillCarrying) setCarryShock(0);
      }

      commitState((prev) => {
        const next: PublicSyncState = {
          ...prev,
          players: prev.players.map((p) =>
            p.id === playerId
              ? { ...p, tasksCompleted: p.tasksCompleted + 1, carryingVisualId: stillCarrying }
              : p
          ),
          taskProgressDone: prev.taskProgressDone + 1,
        };
        window.setTimeout(() => finalizeGameIfWon(next), 150);
        return next;
      });
    },
    [commitState, finalizeGameIfWon]
  );

  const advanceTaskStageHost = useCallback(
    (playerId: string, spotId: string, nextStage: CarryStage) => {
      if (nextStage === 'done') {
        completeTaskHost(playerId, spotId);
        return;
      }
      const list = allTasksRef.current[playerId];
      if (!list) return;
      const t = list.find((x) => x.spotId === spotId);
      if (!t || t.completed) return;
      t.carryStage = nextStage;
      if (playerId === myIdRef.current) {
        setMyTasks([...list]);
      }
      setPlayerCarryHost(playerId, t.carryVisualId ?? null);
    },
    [completeTaskHost, setPlayerCarryHost]
  );

  const triggerSabotageHost = useCallback(
    (sabType: SabotageType) => {
      const cur = syncRef.current;
      if (cur.sabotage) return;
      const map = MAPS[cur.rules.mapId];
      let sab: ActiveSabotage;
      if (sabType === 'blackout') {
        schoolAudio.playBlackout();
        const spot = map.sabotageFixes.find((s) => s.type === 'blackout')!;
        sab = {
          type: 'blackout',
          label: 'ブレーカー落ち（停電）！配電盤を復旧せよ',
          remainingSec: 999,
          totalSec: 999,
          fixedSpotIds: [],
          requiredSpotIds: [spot.id],
        };
      } else if (sabType === 'alarm') {
        schoolAudio.playEmergencyBell();
        const spots = map.sabotageFixes.filter((s) => s.type === 'alarm').map((s) => s.id);
        sab = {
          type: 'alarm',
          label: '非常ベル・放送ジャック！2か所停止せよ',
          remainingSec: 45,
          totalSec: 45,
          fixedSpotIds: [],
          requiredSpotIds: spots,
        };
      } else if (sabType === 'door_lock') {
        schoolAudio.playBlackout();
        sab = {
          type: 'door_lock',
          label: '扉がカギ締めされた！（しばらく待機）',
          remainingSec: 12,
          totalSec: 12,
          fixedSpotIds: [],
          requiredSpotIds: [],
          lockedDoorIds: map.doors.slice(0, 2).map((d) => d.id),
        };
      } else {
        schoolAudio.playChalk();
        const spot = map.sabotageFixes.find((s) => s.type === 'chalk_fog')!;
        sab = {
          type: 'chalk_fog',
          label: 'チョーク粉散乱！緊急会議ロック中',
          remainingSec: 999,
          totalSec: 999,
          fixedSpotIds: [],
          requiredSpotIds: [spot.id],
        };
      }
      commitState((prev) => ({ ...prev, sabotage: sab }));
    },
    [commitState]
  );

  const fixSabotageHost = useCallback(
    (spotId: string) => {
      commitState((prev) => {
        if (!prev.sabotage) return prev;
        if (prev.sabotage.fixedSpotIds.includes(spotId)) return prev;
        const fixed = [...prev.sabotage.fixedSpotIds, spotId];
        const done = prev.sabotage.requiredSpotIds.every((id) => fixed.includes(id));
        if (done) schoolAudio.playSabotageFix();
        return {
          ...prev,
          sabotage: done ? null : { ...prev.sabotage, fixedSpotIds: fixed },
        };
      });
    },
    [commitState]
  );

  const resolveNightHost = useCallback(() => {
    const cur = syncRef.current;
    const actions = { ...nightActionsRef.current };
    nightActionsRef.current = {};

    // Bot night actions (with consecutive-protect rule for monitor)
    for (const p of cur.players) {
      if (!p.isBot || !p.alive) continue;
      const r = rolesRef.current[p.id];
      const others = cur.players.filter((x) => x.alive && x.id !== p.id);
      if (others.length === 0) continue;
      if (r === 'saboteur') {
        const targets = others.filter((x) => !isWolfRole(rolesRef.current[x.id]));
        const t = targets[Math.floor(Math.random() * targets.length)] ?? others[0];
        actions[p.id] = { action: 'kill', targetId: t.id };
      } else if (r === 'monitor') {
        const prevProt = lastProtectedByActorRef.current[p.id];
        const valid = others.filter((x) => x.id !== prevProt);
        const pool = valid.length > 0 ? valid : others;
        const t = pool[Math.floor(Math.random() * pool.length)];
        actions[p.id] = { action: 'protect', targetId: t.id };
      }
    }

    const protectedMap = new Map<string, string>(); // targetId -> protectorId
    for (const [actorId, act] of Object.entries(actions)) {
      if (act.action === 'protect' && act.targetId) {
        protectedMap.set(act.targetId, actorId);
        lastProtectedByActorRef.current[actorId] = act.targetId;
        if (actorId === myIdRef.current) setMyLastProtectedId(act.targetId);
      }
    }

    let victimName: string | undefined;
    let victimId: string | undefined;
    let savedByProtect = false;

    for (const [actorId, act] of Object.entries(actions)) {
      if (act.action === 'seer' && act.targetId) {
        const target = cur.players.find((p) => p.id === act.targetId);
        if (target) {
          const rep: SeerReport = {
            targetId: target.id,
            targetName: target.name,
            isWolf: isWolfRole(rolesRef.current[target.id]),
            dayOrPhase: `${cur.dayNumber}日目 夜`,
          };
          if (actorId === myIdRef.current) setSeerReports((prev) => [...prev, rep]);
          else netRef.current?.sendToClient(actorId, { type: 'seer_result', report: rep });
        }
      }
      if (act.action === 'kill' && act.targetId) {
        if (protectedMap.has(act.targetId)) {
          savedByProtect = true;
          const protectorId = protectedMap.get(act.targetId)!;
          protectsByPlayerRef.current[protectorId] =
            (protectsByPlayerRef.current[protectorId] ?? 0) + 1;
          schoolAudio.playProtectSuccess();
        } else {
          const target = cur.players.find((p) => p.id === act.targetId && p.alive);
          if (target) {
            victimId = target.id;
            victimName = target.name;
            killsByPlayerRef.current[actorId] = (killsByPlayerRef.current[actorId] ?? 0) + 1;
          }
        }
      }
    }

    const highlight: 'victim' | 'saved' | 'none' = victimId
      ? 'victim'
      : savedByProtect
      ? 'saved'
      : 'none';
    const summary = victimId && victimName
      ? `今朝のHR：${victimName} が「居残り」になっていました...`
      : savedByProtect
      ? '昨夜は指摘者の護衛が成功し、誰も居残りになりませんでした！'
      : '昨夜は誰も居残りになりませんでした。';

    if (victimId) {
      commitState((prev) => ({
        ...prev,
        players: prev.players.map((p) => (p.id === victimId ? { ...p, alive: false } : p)),
      }));
    }

    // Show 3.2-second Morning HR chalkboard card before opening meeting
    setMorningHR({ dayNumber: cur.dayNumber + 1, summary, highlight });
    if (morningTimerRef.current !== null) window.clearTimeout(morningTimerRef.current);
    morningTimerRef.current = window.setTimeout(() => {
      setMorningHR(null);
      morningTimerRef.current = null;
      if (finalizeGameIfWon(syncRef.current)) return;
      startMeetingHost('morning_hr', '担任アナウンス', {
        morningSummary: summary,
        morningHighlight: highlight,
      });
    }, 3200);
  }, [commitState, finalizeGameIfWon, startMeetingHost]);

  // ---------- PeerJS Message Handlers ----------
  const handleHostMessage = useCallback(
    (peerId: string, msg: NetMessage) => {
      if (!isHostRef.current) return;
      const cur = syncRef.current;
      if (msg.type === 'join_request') {
        if (cur.screen !== 'lobby' || cur.players.length >= cur.rules.maxPlayers) {
          netRef.current?.sendToClient(peerId, { type: 'join_reject', reason: '満員かゲーム進行中です。' });
          return;
        }
        const newP: PlayerState = {
          id: peerId,
          name: msg.name.slice(0, 12) || '生徒',
          isHost: false,
          isBot: false,
          appearance: msg.appearance ?? makeBotAppearance(cur.players.length),
          x: (Math.random() - 0.5) * 3.5,
          y: 0,
          z: 1.5,
          yaw: Math.PI,
          moving: false,
          editingBoard: false,
          alive: true,
          connected: true,
          tasksCompleted: 0,
          tasksTotal: 0,
        };
        commitState((prev) => ({
          ...prev,
          players: [...prev.players.filter((p) => p.id !== peerId), newP],
        }));
        pushChat('system', 'システム', `${newP.name} が入室しました。`, { system: true });
      } else if (msg.type === 'player_move') {
        commitState((prev) => ({
          ...prev,
          players: prev.players.map((p) =>
            p.id === peerId
              ? { ...p, x: msg.x, z: msg.z, yaw: msg.yaw, moving: msg.moving, editingBoard: msg.editingBoard }
              : p
          ),
        }));
      } else if (msg.type === 'chat_send') {
        const sender = cur.players.find((p) => p.id === peerId);
        if (sender) {
          pushChat(peerId, sender.name, msg.text.slice(0, 100), {
            color: sender.appearance.color,
            ghostOnly: !sender.alive,
          });
        }
      } else if (msg.type === 'task_done') {
        completeTaskHost(peerId, msg.spotId);
      } else if (msg.type === 'task_stage') {
        advanceTaskStageHost(peerId, msg.spotId, msg.stage);
      } else if (msg.type === 'player_carry') {
        setPlayerCarryHost(peerId, msg.carryingVisualId);
      } else if (msg.type === 'action_kill') {
        performKillHost(peerId, msg.targetId, true);
      } else if (msg.type === 'action_report') {
        if (cur.sabotage?.type === 'chalk_fog') return;
        const v = cur.victims.find((x) => x.id === msg.victimId && !x.reported);
        const caller = cur.players.find((p) => p.id === peerId && p.alive);
        if (v && caller) {
          startMeetingHost('report', caller.name, { victimId: v.id, victimName: v.playerName, victimRoom: v.roomName });
        }
      } else if (msg.type === 'action_emergency') {
        const caller = cur.players.find((p) => p.id === peerId && p.alive);
        if (caller && cur.sabotage?.type !== 'chalk_fog' && (cur.emergencyUsesLeft ?? 2) > 0) {
          commitState((prev) => ({
            ...prev,
            emergencyUsesLeft: Math.max(0, (prev.emergencyUsesLeft ?? 2) - 1),
          }));
          startMeetingHost('emergency', caller.name);
        }
      } else if (msg.type === 'action_sabotage') {
        if (isWolfRole(rolesRef.current[peerId])) triggerSabotageHost(msg.sabotageType);
      } else if (msg.type === 'action_fix_sabotage') {
        fixSabotageHost(msg.spotId);
      } else if (msg.type === 'action_seer') {
        if (rolesRef.current[peerId] !== 'seer') return;
        const target = cur.players.find((p) => p.id === msg.targetId);
        if (target) {
          netRef.current?.sendToClient(peerId, {
            type: 'seer_result',
            report: {
              targetId: target.id,
              targetName: target.name,
              isWolf: isWolfRole(rolesRef.current[target.id]),
              dayOrPhase: `${cur.dayNumber}日目`,
            },
          });
        }
      } else if (msg.type === 'action_vote' && cur.meeting) {
        const voter = cur.players.find((p) => p.id === peerId && p.alive);
        if (!voter) return;
        commitState((prev) =>
          prev.meeting
            ? { ...prev, meeting: { ...prev.meeting, votes: { ...prev.meeting.votes, [peerId]: msg.targetId } } }
            : prev
        );
      } else if (msg.type === 'action_submit_photo' && cur.meeting) {
        if (cur.meeting.submittedPhotos.length >= 2) return;
        commitState((prev) =>
          prev.meeting
            ? {
                ...prev,
                meeting: {
                  ...prev.meeting,
                  submittedPhotos: [...prev.meeting.submittedPhotos, { ...msg.photo, submitted: true }],
                },
              }
            : prev
        );
      } else if (msg.type === 'night_submit') {
        nightActionsRef.current[peerId] = { action: msg.action, targetId: msg.targetId };
      }
    },
    [commitState, completeTaskHost, fixSabotageHost, performKillHost, pushChat, startMeetingHost, triggerSabotageHost]
  );

  // Initialize PeerNetwork once
  useEffect(() => {
    const net = new PeerNetwork({
      onHostMessage: handleHostMessage,
      onClientMessage: (msg) => {
        if (msg.type === 'state_sync') {
          setSyncState(msg.state);
          syncRef.current = msg.state;
        } else if (msg.type === 'role_assign') {
          setMyRole(msg.role);
          setMyAllies(msg.allies);
          setMyTasks(msg.tasks);
          setMyPhotos([]);
          setSeerReports([]);
          setRoleReveal({
            role: msg.role,
            allyNames: syncRef.current.players
              .filter((p) => msg.allies.includes(p.id))
              .map((p) => p.name),
          });
          if (roleRevealTimerRef.current !== null) window.clearTimeout(roleRevealTimerRef.current);
          roleRevealTimerRef.current = window.setTimeout(() => {
            setRoleReveal(null);
            roleRevealTimerRef.current = null;
          }, 3500);
        } else if (msg.type === 'seer_result') {
          setSeerReports((prev) => [...prev, msg.report]);
        } else if (msg.type === 'join_reject') {
          setConnectError(msg.reason);
        }
      },
      onPeerLeave: (peerId) => {
        const cur = syncRef.current;
        const left = cur.players.find((p) => p.id === peerId);
        if (!left) return;
        pushChat('system', 'システム', `${left.name} が退出しました。`, { system: true });
        commitState((prev) => ({
          ...prev,
          players: prev.players.filter((p) => p.id !== peerId),
        }));
      },
      onHostLost: () => {
        setHostLostModal(true);
      },
      onError: (msg) => {
        setConnectError(msg);
      },
    });
    netRef.current = net;
    return () => net.destroy();
  }, [commitState, handleHostMessage, pushChat]);

  // ---------- Host Tick: Cooldowns, Timers, Sabotage, Meeting, AI Bots ----------
  useEffect(() => {
    const interval = window.setInterval(() => {
      setKillCooldown((c) => (c > 0 ? Math.max(0, c - 0.5) : 0));
      setRoleCooldown((c) => (c > 0 ? Math.max(0, c - 0.5) : 0));
      setSabotageCooldown((c) => (c > 0 ? Math.max(0, c - 0.5) : 0));

      if (!isHostRef.current) return;
      const cur = syncRef.current;

      // Playing loop
      if (cur.screen === 'playing') {
        const map = MAPS[cur.rules.mapId];
        let nextSab = cur.sabotage;
        if (nextSab && nextSab.remainingSec < 900) {
          const rem = nextSab.remainingSec - 0.5;
          if (rem <= 0) {
            if (nextSab.type === 'alarm') {
              finalizeGameIfWon(cur, true);
              return;
            }
            nextSab = null;
          } else {
            nextSab = { ...nextSab, remainingSec: rem };
          }
        }

        // Day -> Night transition in `night_class` mode (3-minute break 03:00 -> 00:00!)
        let nextTimer = cur.phaseTimer;
        if (cur.rules.modeId === 'night_class') {
          nextTimer = Math.max(0, cur.phaseTimer - 0.5);
          const ceilSec = Math.ceil(nextTimer);
          if (ceilSec <= 10 && ceilSec >= 1 && ceilSec !== lastBreakBeepRef.current) {
            lastBreakBeepRef.current = ceilSec;
            schoolAudio.playCountdownTick(false);
          }
          if (nextTimer <= 0) {
            schoolAudio.playSchoolChime(false);
            lastBreakBeepRef.current = 999;
            setNightSubmitted(false);
            nightActionsRef.current = {};
            commitState((prev) => ({
              ...prev,
              screen: 'night',
              isNight: true,
              phaseLabel: '授業時間（夜）',
              phaseTimer: 40,
              sabotage: null,
            }));
            return;
          }
        }

        // Smooth BFS Steering AI for all NPC bots (uses formal emergency button + wall colliders!)
        const activeColliders = getMapAllColliders(map, nextSab?.lockedDoorIds ?? []);
        const actorPosList = cur.players.filter((x) => x.alive).map((x) => ({ id: x.id, x: x.x, z: x.z }));
        const nextDebugPaths: DebugBotPath[] = [];
        const wpById = new Map(map.waypoints.map((w) => [w.id, w]));

        const nextPlayers = cur.players.map((p) => {
          if (!p.isBot || !p.alive) return p;
          let motion = botMotionsRef.current[p.id];
          if (!motion) {
            motion = createBotMotionState(p.id, p.x, p.z);
            botMotionsRef.current[p.id] = motion;
          }
          const steered = stepBotSteering({
            bot: p,
            motion,
            map,
            colliders: activeColliders,
            otherActors: actorPosList,
            dt: 0.5,
          });

          // Track debug path polyline for visualizer overlay
          const pts: Array<{ x: number; z: number }> = [{ x: steered.x, z: steered.z }];
          for (const wid of motion.path) {
            const w = wpById.get(wid);
            if (w) pts.push({ x: w.x, z: w.z });
          }
          nextDebugPaths.push({ id: p.id, points: pts });

          // Record casual sightings for realistic meeting testimony
          if (Math.random() < 0.08) {
            const seen = cur.players.find(
              (other) => other.id !== p.id && other.alive && Math.hypot(other.x - steered.x, other.z - steered.z) < 6.0
            );
            if (seen) {
              witnessesRef.current.push({
                time: Date.now(),
                observerId: p.id,
                targetId: seen.id,
                targetName: seen.name,
                roomName: getRoomNameAt(map, steered.x, steered.z),
              });
              if (witnessesRef.current.length > 60) witnessesRef.current.shift();
            }
          }

          return {
            ...p,
            x: steered.x,
            z: steered.z,
            yaw: steered.yaw,
            moving: steered.moving,
            history: steered.arrivedGoal
              ? [...(p.history ?? []).slice(-3), getRoomNameAt(map, steered.x, steered.z)]
              : p.history,
          };
        });
        debugBotPathsRef.current = nextDebugPaths;

        // AI wolf kill attempt in `festival_realtime` ONLY (never during `night_class` break!)
        if (cur.rules.modeId === 'festival_realtime') {
          for (const b of nextPlayers) {
            if (!b.isBot || !b.alive || !isWolfRole(rolesRef.current[b.id])) continue;
            const cd = (botKillCdRef.current[b.id] ?? 18) - 0.5;
            botKillCdRef.current[b.id] = cd;
            if (cd <= 0) {
              const victim = nextPlayers.find(
                (t) =>
                  t.alive &&
                  t.id !== b.id &&
                  !isWolfRole(rolesRef.current[t.id]) &&
                  Math.hypot(t.x - b.x, t.z - b.z) < 2.6
              );
              if (victim) {
                botKillCdRef.current[b.id] = 24;
                performKillHost(b.id, victim.id);
                return;
              }
            }
          }
        }

        commitState((prev) => ({
          ...prev,
          players: nextPlayers,
          sabotage: nextSab,
          phaseTimer: nextTimer,
        }));
      }

      // Night timer — auto-advances early once all alive human role actors submit!
      if (cur.screen === 'night') {
        const nextT = cur.phaseTimer - 0.5;
        const aliveHumanRoleActors = cur.players.filter((p) => {
          if (!p.alive || p.isBot) return false;
          const r = rolesRef.current[p.id];
          return r === 'saboteur' || r === 'seer' || r === 'monitor';
        });
        const allHumansSubmitted = aliveHumanRoleActors.every((p) =>
          Boolean(nightActionsRef.current[p.id])
        );
        if (nextT <= 0 || allHumansSubmitted) {
          resolveNightHost();
        } else {
          commitState((prev) => ({ ...prev, phaseTimer: nextT }));
        }
      }

      // Meeting timer & tally
      if (cur.screen === 'meeting' && cur.meeting) {
        const m = cur.meeting;
        const alivePlayers = cur.players.filter((p) => p.alive);
        const rem = m.remainingSec - 0.5;

        if (m.phase === 'discuss' || m.phase === 'vote') {
          // AI bots vote during vote phase or when <= 18s left
          const nextVotes = { ...m.votes };
          if (m.phase === 'vote' || rem < 18) {
            const wolfIds = Object.entries(rolesRef.current)
              .filter(([, r]) => isWolfRole(r))
              .map(([id]) => id);
            for (const b of alivePlayers) {
              if (b.isBot && !nextVotes[b.id] && Math.random() < 0.25) {
                nextVotes[b.id] = pickBotVote({
                  botId: b.id,
                  botRole: rolesRef.current[b.id] ?? 'student',
                  alivePlayers,
                  witnesses: witnessesRef.current,
                  difficulty: settingsRef.current.cpuDifficulty ?? 'normal',
                  wolfAllies: wolfIds,
                });
              }
            }
          }
          const allVoted = alivePlayers.every((p) => Boolean(nextVotes[p.id]));

          if (allVoted || rem <= 0) {
            const tallied = tallyVotes(nextVotes);
            const ejected = tallied.ejectedId
              ? cur.players.find((p) => p.id === tallied.ejectedId) ?? null
              : null;
            schoolAudio.playDrumRoll(0.85);
            commitState((prev) =>
              prev.meeting
                ? {
                    ...prev,
                    meeting: {
                      ...prev.meeting,
                      phase: 'result',
                      votes: nextVotes,
                      remainingSec: 4.8,
                      ejectedId: ejected?.id ?? null,
                      ejectedName: ejected?.name ?? null,
                      ejectedWasWolf: ejected ? isWolfRole(rolesRef.current[ejected.id]) : null,
                      ejectedRole: ejected ? rolesRef.current[ejected.id] ?? 'student' : null,
                      showRoleOnEject: true,
                      tie: tallied.tie,
                    },
                    players: ejected
                      ? prev.players.map((p) => (p.id === ejected.id ? { ...p, alive: false } : p))
                      : prev.players,
                  }
                : prev
            );
          } else {
            commitState((prev) =>
              prev.meeting
                ? {
                    ...prev,
                    meeting: {
                      ...prev.meeting,
                      phase: rem < 20 ? 'vote' : 'discuss',
                      votes: nextVotes,
                      remainingSec: rem,
                    },
                  }
                : prev
            );
          }
        } else if (m.phase === 'result') {
          if (rem <= 0) {
            if (finalizeGameIfWon(cur)) return;
            const map = MAPS[cur.rules.mapId];
            commitState((prev) => ({
              ...prev,
              screen: 'playing',
              meeting: null,
              isNight: false,
              dayNumber: prev.dayNumber + 1,
              phaseLabel: prev.rules.modeId === 'night_class' ? '休み時間（昼）' : '文化祭・自由行動',
              phaseTimer: 180,
              players: prev.players.map((p, idx) => {
                const a = Math.PI / 2 + (idx / Math.max(1, prev.players.length)) * Math.PI * 2;
                return { ...p, x: map.spawnCenter.x + Math.cos(a) * 1.35, z: map.spawnCenter.z + Math.sin(a) * 1.35 };
              }),
            }));
          } else {
            commitState((prev) =>
              prev.meeting ? { ...prev, meeting: { ...prev.meeting, remainingSec: rem } } : prev
            );
          }
        }
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [commitState, finalizeGameIfWon, performKillHost, resolveNightHost]);

  // ---------- Lobby 10-second countdown ----------
  const stopCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    commitState((prev) => ({ ...prev, countdown: null }));
  }, [commitState]);

  const startCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) return;
    setEditingBoard(false);
    let t = 10;
    schoolAudio.playCountdownTick(false);
    commitState((prev) => ({ ...prev, countdown: t }));
    countdownTimerRef.current = window.setInterval(() => {
      t -= 1;
      if (t <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        schoolAudio.playCountdownTick(true);
        startMatchHost();
      } else {
        schoolAudio.playCountdownTick(false);
        commitState((prev) => ({ ...prev, countdown: t }));
      }
    }, 1000);
  }, [commitState, startMatchHost]);

  // ---------- Proximity checks for contextual buttons ----------
  const localPlayer = syncState.players.find((p) => p.id === myId);
  const myAlive = localPlayer?.alive ?? true;
  const activeMap = MAPS[syncState.rules.mapId];

  const nearbyTask = useMemo(() => {
    if (syncState.screen !== 'playing') return null;
    return (
      myTasks.find((t) => {
        if (t.completed) return false;
        const coord = getActiveTaskCoord(t);
        return Math.hypot(coord.x - localPos.x, coord.z - localPos.z) < 2.8;
      }) ?? null
    );
  }, [localPos.x, localPos.z, myTasks, syncState.screen]);

  const nearbyFix = useMemo(() => {
    if (syncState.screen !== 'playing' || !syncState.sabotage) return null;
    for (const id of syncState.sabotage.requiredSpotIds) {
      if (syncState.sabotage.fixedSpotIds.includes(id)) continue;
      const spot = activeMap.sabotageFixes.find((s) => s.id === id);
      if (spot && Math.hypot(spot.x - localPos.x, spot.z - localPos.z) < 2.8) return spot;
    }
    return null;
  }, [activeMap.sabotageFixes, localPos.x, localPos.z, syncState.sabotage, syncState.screen]);

  const nearbyVictim = useMemo(() => {
    if (syncState.screen !== 'playing') return null;
    return (
      syncState.victims.find(
        (v) => !v.reported && Math.hypot(v.x - localPos.x, v.z - localPos.z) < 3.4
      ) ?? null
    );
  }, [localPos.x, localPos.z, syncState.screen, syncState.victims]);

  const nearbyEmergency = useMemo(() => {
    if (syncState.screen !== 'playing') return false;
    return (
      Math.hypot(activeMap.emergencyButton.x - localPos.x, activeMap.emergencyButton.z - localPos.z) <
      EMERGENCY_INTERACT_RADIUS
    );
  }, [activeMap.emergencyButton.x, activeMap.emergencyButton.z, localPos.x, localPos.z, syncState.screen]);

  const killTarget = useMemo(() => {
    if (syncState.screen !== 'playing' || !myAlive || !isWolfRole(myRole)) return null;
    return (
      syncState.players.find(
        (p) =>
          p.alive &&
          p.id !== myId &&
          Math.hypot(p.x - localPos.x, p.z - localPos.z) < 3.0
      ) ?? null
    );
  }, [localPos.x, localPos.z, myAlive, myId, myRole, syncState.players, syncState.screen]);

  const roleTarget = useMemo(() => {
    if (syncState.screen !== 'playing' || !myAlive) return null;
    return (
      syncState.players.find(
        (p) => p.alive && p.id !== myId && Math.hypot(p.x - localPos.x, p.z - localPos.z) < 3.6
      ) ?? null
    );
  }, [localPos.x, localPos.z, myAlive, myId, syncState.players, syncState.screen]);

  // ---------- Action handlers ----------
  const handleTriggerTask = useCallback(() => {
    if (nearbyTask) setActiveTask(nearbyTask);
  }, [nearbyTask]);

  const handleCompleteTask = useCallback(
    (spotId: string) => {
      setActiveTask(null);
      // Debug preview launcher tasks use `dbg_preview_` prefix and don't affect real progress
      if (spotId.startsWith('dbg_preview_')) return;
      if (isHostRef.current) {
        completeTaskHost(myIdRef.current, spotId);
      } else {
        setMyTasks((prev) => prev.map((t) => (t.spotId === spotId ? { ...t, completed: true } : t)));
        netRef.current?.sendToHost({ type: 'task_done', spotId });
      }
    },
    [completeTaskHost]
  );

  const handleStageAdvance = useCallback(
    (spotId: string, nextStage: CarryStage) => {
      if (spotId.startsWith('dbg_preview_')) {
        if (nextStage === 'done') {
          setActiveTask(null);
          setPlayerCarryHost(myIdRef.current, null);
          setCarryShock(0);
          return;
        }
        setActiveTask((prev) => {
          if (!prev) return null;
          setPlayerCarryHost(myIdRef.current, prev.carryVisualId ?? null);
          return { ...prev, carryStage: nextStage };
        });
        return;
      }
      if (nextStage === 'done') {
        handleCompleteTask(spotId);
        return;
      }
      setActiveTask(null);
      if (isHostRef.current) {
        advanceTaskStageHost(myIdRef.current, spotId, nextStage);
      } else {
        setMyTasks((prev) => {
          const next = prev.map((t) =>
            t.spotId === spotId ? { ...t, carryStage: nextStage } : t
          );
          const item = next.find((t) => t.spotId === spotId);
          if (item?.carryVisualId) {
            netRef.current?.sendToHost({ type: 'player_carry', carryingVisualId: item.carryVisualId });
          }
          return next;
        });
        netRef.current?.sendToHost({ type: 'task_stage', spotId, stage: nextStage });
      }
    },
    [advanceTaskStageHost, handleCompleteTask, setPlayerCarryHost]
  );

  const handleKill = useCallback(() => {
    if (!killTarget || killCooldown > 0) return;
    setKillCooldown(18);
    if (isHostRef.current) performKillHost(myIdRef.current, killTarget.id);
    else netRef.current?.sendToHost({ type: 'action_kill', targetId: killTarget.id });
  }, [killCooldown, killTarget, performKillHost]);

  const handleReport = useCallback(() => {
    if (!nearbyVictim) return;
    if (isHostRef.current) {
      startMeetingHost('report', localPlayer?.name ?? '生徒', {
        victimId: nearbyVictim.id,
        victimName: nearbyVictim.playerName,
        victimRoom: nearbyVictim.roomName,
      });
    } else {
      netRef.current?.sendToHost({ type: 'action_report', victimId: nearbyVictim.id });
    }
  }, [localPlayer?.name, nearbyVictim, startMeetingHost]);

  const handleEmergency = useCallback(() => {
    if (!nearbyEmergency || syncState.sabotage?.type === 'chalk_fog') return;
    if ((syncRef.current.emergencyUsesLeft ?? 2) <= 0) return;
    if (isHostRef.current) {
      commitState((prev) => ({
        ...prev,
        emergencyUsesLeft: Math.max(0, (prev.emergencyUsesLeft ?? 2) - 1),
      }));
      startMeetingHost('emergency', localPlayer?.name ?? '生徒');
    } else {
      netRef.current?.sendToHost({ type: 'action_emergency' });
    }
  }, [commitState, localPlayer?.name, nearbyEmergency, startMeetingHost, syncState.sabotage?.type]);

  const handleRoleAction = useCallback(() => {
    if (myRole === 'seer' && roleTarget && roleCooldown <= 0) {
      setRoleCooldown(14);
      if (isHostRef.current) {
        const isW = isWolfRole(rolesRef.current[roleTarget.id]);
        setSeerReports((prev) => [
          ...prev,
          {
            targetId: roleTarget.id,
            targetName: roleTarget.name,
            isWolf: isW,
            dayOrPhase: `${syncRef.current.dayNumber}日目`,
          },
        ]);
        schoolAudio.playTaskComplete();
      } else {
        netRef.current?.sendToHost({ type: 'action_seer', targetId: roleTarget.id });
      }
    } else if (myRole === 'newspaper' && myPhotos.length < 3 && roleCooldown <= 0) {
      setRoleCooldown(6);
      const dataUrl = engineRef.current?.capturePhotoDataUrl() ?? '';
      if (dataUrl) {
        schoolAudio.playShutter();
        setFlashWhite(true);
        window.setTimeout(() => setFlashWhite(false), 160);
        const ph: PhotoEvidence = {
          id: `ph_${Date.now()}`,
          photographerId: myIdRef.current,
          photographerName: localPlayer?.name ?? '新聞部',
          dataUrl,
          location: localPos.roomName,
          timeLabel: nowTimeStr(),
          submitted: false,
          filmNo: myPhotos.length + 1,
        };
        setMyPhotos((prev) => [...prev, ph]);
        setAllPhotos((prev) => [...prev, ph]);
      }
    }
  }, [localPlayer?.name, localPos.roomName, myPhotos.length, myRole, roleCooldown, roleTarget]);

  const quickActionRef = useRef<(key: 'task' | 'report' | 'kill' | 'emergency' | 'photo') => void>(() => {});
  quickActionRef.current = (key) => {
    if (key === 'task') {
      if (nearbyFix) {
        if (isHostRef.current) fixSabotageHost(nearbyFix.id);
        else netRef.current?.sendToHost({ type: 'action_fix_sabotage', spotId: nearbyFix.id });
      } else {
        handleTriggerTask();
      }
    } else if (key === 'report') handleReport();
    else if (key === 'kill') handleKill();
    else if (key === 'emergency') {
      if (isWolfRole(myRole) && myAlive) {
        setSabMenuSignal((n) => n + 1);
      } else {
        handleEmergency();
      }
    } else if (key === 'photo') handleRoleAction();
  };

  // ---------- Mount Three.js engine once ----------
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new SchoolGameEngine(
      el,
      {
        screen: syncRef.current.screen,
        rules: syncRef.current.rules,
        countdown: syncRef.current.countdown,
        players: syncRef.current.players,
        localPlayerId: myIdRef.current,
        myTasks: [],
        victims: [],
        sabotage: null,
        isNight: false,
        editingBlackboard: false,
        cameraSensitivity: settings.cameraSensitivity,
        allowMovement: false,
      },
      {
        onLocalMove: (x, z, yaw, moving, roomName) => {
          setLocalPos((prev) =>
            Math.abs(prev.x - x) < 0.02 && Math.abs(prev.z - z) < 0.02 && prev.roomName === roomName
              ? prev
              : { x, z, roomName }
          );
          if (isHostRef.current) {
            setSyncState((prev) => {
              const updated = prev.players.map((p) =>
                p.id === myIdRef.current
                  ? { ...p, x, z, yaw, moving }
                  : p
              );
              const next = { ...prev, players: updated };
              syncRef.current = next;
              if (!isSoloRef.current) netRef.current?.broadcastState(next);
              return next;
            });
          } else {
            netRef.current?.sendToHost({
              type: 'player_move',
              x,
              z,
              yaw,
              moving,
              editingBoard: false,
            });
          }
        },
        onLabelsUpdate: setLabels,
        onQuickAction: (k) => quickActionRef.current(k),
        onPointerLockChange: setPointerLocked,
        onFaceViewChange: setFaceViewActive,
        onToggleFullMap: () => setFullMapOpen((v) => !v),
        onCarryBump: (intensity) => {
          schoolAudio.playShockWarn();
          setCarryShock((s) => Math.min(100, s + 20 + intensity * 26));
        },
      }
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push snapshots into isolated 3D engine without remounting
  useEffect(() => {
    engineRef.current?.updateSnapshot({
      screen: syncState.screen,
      rules: syncState.rules,
      countdown: syncState.countdown,
      players: syncState.players,
      localPlayerId: myId,
      myTasks,
      victims: syncState.victims,
      sabotage: syncState.sabotage,
      isNight: syncState.isNight,
      editingBlackboard: editingBoard,
      cameraSensitivity: settings.cameraSensitivity,
      allowMovement: (syncState.screen === 'lobby' || syncState.screen === 'playing') && !activeTask && !settingsOpen && !roleReveal && !morningHR,
      isWolfLocal: isWolfRole(myRole),
      debugVisualize,
      debugBotPaths: debugVisualize ? debugBotPathsRef.current : undefined,
    });
  }, [activeTask, debugVisualize, editingBoard, morningHR, myId, myRole, myTasks, roleReveal, settings.cameraSensitivity, settingsOpen, syncState]);

  // ---------- Entry Flows ----------
  const handlePlaySolo = useCallback(
    (name: string) => {
      schoolAudio.unlock();
      schoolAudio.playTap();
      const code = netRef.current!.startSolo();
      const rules = defaultRules();
      const hostP: PlayerState = {
        id: 'local-host',
        name,
        isHost: true,
        isBot: false,
        appearance: makeBotAppearance(0),
        x: 0,
        y: 0,
        z: 3.9,
        yaw: Math.PI,
        moving: false,
        editingBoard: false,
        alive: true,
        connected: true,
        tasksCompleted: 0,
        tasksTotal: 0,
      };
      setIsHost(true);
      isHostRef.current = true;
      setIsSolo(true);
      isSoloRef.current = true;
      setMyId('local-host');
      myIdRef.current = 'local-host';
      setEditingBoard(false);
      setConnectError(null);
      commitState(() => ({
        ...makeInitialState(),
        screen: 'lobby',
        roomCode: code,
        rules,
        players: fillBotsIfSolo([hostP], rules.maxPlayers),
        chat: [
          {
            id: `welcome_${Date.now()}`,
            senderId: 'system',
            senderName: 'システム',
            text: '放課後ロビーへようこそ！黒板でルールを決めて開始しましょう。',
            timestamp: Date.now(),
            system: true,
          },
        ],
      }));
    },
    [commitState, fillBotsIfSolo]
  );

  const handleCreateRoom = useCallback(
    async (name: string) => {
      schoolAudio.unlock();
      setConnectBusy(true);
      setConnectError(null);
      try {
        const code = await netRef.current!.hostRoom();
        const pid = netRef.current!.localPeerId;
        const rules = defaultRules();
        const hostP: PlayerState = {
          id: pid,
          name,
          isHost: true,
          isBot: false,
          appearance: makeBotAppearance(0),
          x: 0,
          y: 0,
          z: 3.9,
          yaw: Math.PI,
          moving: false,
          editingBoard: false,
          alive: true,
          connected: true,
          tasksCompleted: 0,
          tasksTotal: 0,
        };
        setIsHost(true);
        isHostRef.current = true;
        setIsSolo(false);
        isSoloRef.current = false;
        setMyId(pid);
        myIdRef.current = pid;
        setEditingBoard(false);
        commitState(() => ({
          ...makeInitialState(),
          screen: 'lobby',
          roomCode: code,
          rules,
          players: [hostP],
          chat: [
            {
              id: `welcome_${Date.now()}`,
              senderId: 'system',
              senderName: 'システム',
              text: `ルーム「${code}」を開設しました。コードを共有して参加者を待ちましょう。`,
              timestamp: Date.now(),
              system: true,
            },
          ],
        }));
      } catch (err) {
        setConnectError(err instanceof Error ? err.message : 'ルーム開設に失敗しました。');
      } finally {
        setConnectBusy(false);
      }
    },
    [commitState]
  );

  const handleJoinRoom = useCallback(async (name: string, code: string) => {
    schoolAudio.unlock();
    setConnectBusy(true);
    setConnectError(null);
    try {
      const appearance = makeBotAppearance(Math.floor(Math.random() * 8) + 1);
      await netRef.current!.joinRoom(code, name, appearance);
      setIsHost(false);
      isHostRef.current = false;
      setIsSolo(false);
      isSoloRef.current = false;
      setMyId(netRef.current!.localPeerId);
      myIdRef.current = netRef.current!.localPeerId;
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'ルーム参加に失敗しました。');
    } finally {
      setConnectBusy(false);
    }
  }, []);

  const handleLeaveToTitle = useCallback(() => {
    stopCountdown();
    netRef.current?.notifyClosingAndDestroy();
    setEditingBoard(false);
    setActiveTask(null);
    setSettingsOpen(false);
    setHostLostModal(false);
    setSyncState(makeInitialState());
    syncRef.current = makeInitialState();
  }, [stopCountdown]);

  // Support `?autostart=1` query parameter to jump straight to Solo lobby
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      handlePlaySolo('あかね');
    }
  }, [handlePlaySolo]);

  const handleUpdateRules = (nextRules: LobbyRules) => {
    schoolAudio.playChalk();
    commitState((prev) => ({
      ...prev,
      rules: nextRules,
      players: isSoloRef.current ? fillBotsIfSolo(prev.players, nextRules.maxPlayers) : prev.players,
    }));
  };

  const handleToggleEditBoard = (open: boolean) => {
    schoolAudio.playTap();
    setEditingBoard(open);
    commitState((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === myIdRef.current ? { ...p, editingBoard: open } : p)),
    }));
  };

  const handleSendChat = (text: string) => {
    schoolAudio.playTap();
    if (isHostRef.current) {
      const ghostOnly = syncState.screen !== 'lobby' && !myAlive;
      pushChat(myIdRef.current, localPlayer?.name ?? 'ホスト', text, {
        color: localPlayer?.appearance.color,
        ghostOnly,
      });
      // Staggered contextual AI replies during solo meeting discussions
      if (isSoloRef.current && syncRef.current.screen === 'meeting' && !ghostOnly) {
        const aliveBots = syncRef.current.players.filter((p) => p.isBot && p.alive);
        const responders = aliveBots.sort(() => Math.random() - 0.5).slice(0, 1);
        const wolfIds = Object.entries(rolesRef.current)
          .filter(([, r]) => isWolfRole(r))
          .map(([id]) => id);
        responders.forEach((bot, idx) => {
          window.setTimeout(() => {
            if (syncRef.current.screen !== 'meeting') return;
            const reply = generateBotTestimony({
              bot,
              botRole: rolesRef.current[bot.id] ?? 'student',
              witnesses: witnessesRef.current,
              alivePlayers: syncRef.current.players.filter((p) => p.alive),
              mapId: syncRef.current.rules.mapId,
              difficulty: settingsRef.current.cpuDifficulty ?? 'normal',
              photos: syncRef.current.meeting?.submittedPhotos ?? [],
              wolfAllies: wolfIds,
              playerMessage: text,
            });
            pushChat(bot.id, bot.name, reply, { color: bot.appearance.color });
          }, 1150 + idx * 1100);
        });
      }
    } else {
      netRef.current?.sendToHost({ type: 'chat_send', text, ghostOnly: !myAlive });
    }
  };

  const handleVote = (targetId: string) => {
    schoolAudio.playVoteConfirm();
    if (isHostRef.current) {
      commitState((prev) =>
        prev.meeting
          ? { ...prev, meeting: { ...prev.meeting, votes: { ...prev.meeting.votes, [myIdRef.current]: targetId } } }
          : prev
      );
    } else {
      netRef.current?.sendToHost({ type: 'action_vote', targetId });
    }
  };

  // Collapsible SettingsModal Debug Actions (host/solo verification)
  const debugActions: DebugActions = {
    onForceMeeting: () => {
      if (syncRef.current.screen === 'title' || syncRef.current.screen === 'lobby') {
        startMatchHost();
        window.setTimeout(() => startMeetingHost('emergency', localPlayer?.name ?? 'テスト'), 150);
      } else {
        startMeetingHost('emergency', localPlayer?.name ?? 'テスト');
      }
    },
    onToggleDayNight: () => {
      if (syncRef.current.screen === 'night') {
        commitState((prev) => ({
          ...prev,
          screen: 'playing',
          isNight: false,
          phaseLabel: '休み時間（昼）',
          phaseTimer: 180,
        }));
      } else {
        setNightSubmitted(false);
        nightActionsRef.current = {};
        commitState((prev) => ({
          ...prev,
          screen: 'night',
          isNight: true,
          phaseLabel: '授業時間（夜）',
          phaseTimer: 40,
        }));
      }
    },
    onJumpBreakTo5s: () => {
      lastBreakBeepRef.current = 999;
      commitState((prev) => ({
        ...prev,
        screen: 'playing',
        isNight: false,
        rules: { ...prev.rules, modeId: 'night_class' },
        phaseLabel: '休み時間（昼）',
        phaseTimer: 5,
      }));
    },
    onCompleteOneMyTask: () => {
      const nextTodo = myTasks.find((t) => !t.completed);
      if (nextTodo) completeTaskHost(myIdRef.current, nextTodo.spotId);
    },
    myTasks,
    debugVisualize,
    onToggleDebugVisualize: () => {
      setDebugVisualize((v) => !v);
    },
    onLaunchTaskPreview: (kind: TaskKind, stage?: CarryStage) => {
      const entry = ALL_TASKS_CATALOG.find((e) => e.kind === kind);
      const carrySpot = getCarryTasksForMap(syncRef.current.rules.mapId).find((s) => s.kind === kind);
      if (carrySpot) {
        setActiveTask({
          spotId: `dbg_preview_${kind}`,
          kind,
          title: carrySpot.title,
          roomName: carrySpot.roomName,
          x: carrySpot.x,
          z: carrySpot.z,
          completed: false,
          isCarry: true,
          carryVisualId: carrySpot.carryVisualId,
          carryStage: stage ?? 'pickup',
          pickup: carrySpot.pickup,
          midway: carrySpot.midway,
          dropoff: carrySpot.dropoff,
        });
        return;
      }
      setActiveTask({
        spotId: `dbg_preview_${kind}`,
        kind,
        title: entry?.title ?? kind,
        roomName: entry ? `${entry.mapLabel} / ${entry.roomName}` : 'テスト起動',
        x: localPos.x,
        z: localPos.z,
        completed: false,
      });
    },
    onJumpToCarryPoint: (kind: CarryTaskKind, point: 'pickup' | 'dropoff') => {
      const spot = getCarryTasksForMap(syncRef.current.rules.mapId).find((s) => s.kind === kind);
      if (!spot) return;
      const coord = point === 'dropoff' ? spot.dropoff : spot.pickup;
      if (!coord) return;
      engineRef.current?.setLocalPosition(coord.x, coord.z, 0);
      setLocalPos({ x: coord.x, z: coord.z, roomName: coord.roomName });
      if (point === 'dropoff' && spot.carryVisualId) {
        setPlayerCarryHost(myIdRef.current, spot.carryVisualId);
      }
    },
    onTriggerSabotage: (t) => {
      triggerSabotageHost(t);
    },
    onPreviewResult: (winner) => {
      const cur = syncRef.current;
      const previewResult: GameResult = {
        winner,
        reason:
          winner === 'students'
            ? 'デバッグ確認：生徒陣営勝利プレビュー'
            : 'デバッグ確認：人狼陣営勝利プレビュー',
        modeId: cur.rules.modeId,
        mapId: cur.rules.mapId,
        players: cur.players.map((p, i) => ({
          id: p.id,
          name: p.name,
          color: p.appearance.color,
          appearance: p.appearance,
          role: rolesRef.current[p.id] ?? (i === 1 ? 'prankster' : 'student'),
          alive: i !== 2,
          tasksCompleted: Math.min(cur.rules.taskCount, p.tasksCompleted + (i % 2 === 0 ? 2 : 1)),
          tasksTotal: cur.rules.taskCount,
          kills: i === 1 ? 1 : 0,
          protects: i === 3 ? 1 : 0,
          isBot: p.isBot,
        })),
        photos: allPhotos,
      };
      schoolAudio.playResultFanfare(winner === 'students');
      commitState((prev) => ({
        ...prev,
        screen: 'gameover',
        result: previewResult,
      }));
    },
    onTestDummyPhoto: () => {
      const dataUrl = engineRef.current?.capturePhotoDataUrl() ?? '';
      if (!dataUrl) return;
      schoolAudio.playShutter();
      setFlashWhite(true);
      window.setTimeout(() => setFlashWhite(false), 160);
      const ph: PhotoEvidence = {
        id: `dbg_${Date.now()}`,
        photographerId: myIdRef.current,
        photographerName: localPlayer?.name ?? '新聞部',
        dataUrl,
        location: localPos.roomName,
        timeLabel: nowTimeStr(),
        submitted: false,
        filmNo: myPhotos.length + 1,
      };
      setMyPhotos((prev) => [...prev.slice(-2), ph]);
      setAllPhotos((prev) => [...prev, ph]);
    },
  };

  const handleSubmitPhoto = (photo: PhotoEvidence) => {
    schoolAudio.playShutter();
    setMyPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, submitted: true } : p)));
    if (isHostRef.current) {
      commitState((prev) =>
        prev.meeting
          ? {
              ...prev,
              meeting: {
                ...prev.meeting,
                submittedPhotos: [...prev.meeting.submittedPhotos, { ...photo, submitted: true }],
              },
            }
          : prev
      );
    } else {
      netRef.current?.sendToHost({ type: 'action_submit_photo', photo });
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1e2430]">
      {/* Isolated Three.js WebGL Mount */}
      <div ref={mountRef} data-testid="three-canvas-mount" className="absolute inset-0 h-full w-full" />

      {/* Camera Shutter White Flash */}
      {flashWhite && <div className="fixed inset-0 z-50 bg-white/80 pointer-events-none" />}

      {/* Floating 3D Overhead Name Pills & Speech Bubbles */}
      {(syncState.screen === 'lobby' || syncState.screen === 'playing') && !editingBoard && (
        <div className="fixed inset-0 z-10 overflow-hidden pointer-events-none">
          {labels.map((lb) => (
            <div
              key={lb.id}
              className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center gap-1"
              style={{
                left: lb.x,
                top: lb.y,
                opacity: lb.opacity,
                transform: `translate(-50%, -100%) scale(${lb.scale})`,
              }}
            >
              {lb.bubbleText && (
                <div className="max-w-[160px] rounded-md bg-[#f4efe6] text-[#28313f] border border-[#73573e]/50 px-2 py-1 text-[11px] font-medium shadow">
                  {lb.bubbleText}
                </div>
              )}
              <div
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold shadow whitespace-nowrap border ${
                  lb.isVictim
                    ? 'bg-[#d4655a] text-white border-white/50'
                    : 'bg-[#181e2a]/82 text-[#f1efea] border-white/15'
                }`}
              >
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: lb.color }} />
                <span>{lb.name}</span>
                {lb.isHost && <Crown className="h-2.5 w-2.5 text-[#f5ce52]" />}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Touch-Only Virtual Joystick (never rendered on PC!) */}
      {isTouchDevice && (syncState.screen === 'lobby' || syncState.screen === 'playing') && !editingBoard && !activeTask && (
        <VirtualJoystick onChange={(x, y) => engineRef.current?.setJoystick(x, y)} />
      )}

      {/* FPS Crosshair Dot (shown only when Pointer Locked in first-person view) */}
      {(syncState.screen === 'lobby' || syncState.screen === 'playing') &&
        pointerLocked &&
        !faceViewActive &&
        !editingBoard &&
        !activeTask &&
        !settingsOpen && (
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none">
            <div className="h-1.5 w-1.5 rounded-full bg-[#f1efea]/90 ring-1 ring-black/45 shadow-sm" />
          </div>
        )}

      {/* Compact FPS Controls & Front-Facing Inspection Toggle */}
      {(syncState.screen === 'lobby' || syncState.screen === 'playing') &&
        !editingBoard &&
        !activeTask &&
        !settingsOpen &&
        syncState.countdown === null && (
          <div
            className={`fixed z-30 flex items-center gap-2 pointer-events-auto ${
              syncState.screen === 'lobby'
                ? 'top-4 left-1/2 -translate-x-1/2'
                : 'top-4 right-16'
            }`}
          >
            {syncState.screen === 'lobby' && !isTouchDevice && (
              <button
                type="button"
                onClick={() => engineRef.current?.requestFpsLock()}
                className="hud-panel hidden md:flex items-center gap-1.5 h-9 px-3 rounded-md text-[11px] font-bold text-[#f1efea]/90 hover:bg-[#232c3d] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#f5ce52]" />
                {pointerLocked ? 'FPS操作中（Esc解除）' : 'クリックでFPS視点'}
              </button>
            )}
            <button
              type="button"
              data-testid="toggle-face-view"
              onClick={() => engineRef.current?.toggleFaceInspectMode()}
              className={`hud-panel flex items-center gap-1.5 h-9 px-3 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                faceViewActive
                  ? 'border-[#f5ce52] text-[#f5ce52] bg-[#283b33]/92'
                  : 'text-[#f1efea]/90 hover:bg-[#232c3d]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {faceViewActive ? 'FPS視点に戻る (V)' : '正面確認 (V)'}
            </button>
          </div>
        )}

      {/* Screens */}
      {syncState.screen === 'title' && (
        <TitleScreen
          defaultName="あかね"
          muted={settings.muted}
          busy={connectBusy}
          errorText={connectError}
          onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onPlaySolo={handlePlaySolo}
          onClearError={() => setConnectError(null)}
        />
      )}

      {syncState.screen === 'lobby' && (
        <LobbyHUD
          roomCode={syncState.roomCode}
          isHost={isHost}
          isSolo={isSolo}
          rules={syncState.rules}
          players={syncState.players}
          chat={syncState.chat}
          countdown={syncState.countdown}
          editingBoard={editingBoard}
          onToggleEditBoard={handleToggleEditBoard}
          onUpdateRules={handleUpdateRules}
          onStartCountdown={startCountdown}
          onCancelCountdown={stopCountdown}
          onSendChat={handleSendChat}
          onLeave={handleLeaveToTitle}
        />
      )}

      {syncState.screen === 'playing' && (
        <GameHUD
          mapId={syncState.rules.mapId}
          modeId={syncState.rules.modeId}
          myRole={myRole}
          myAlive={myAlive}
          localPos={localPos}
          myTasks={myTasks}
          taskProgressDone={syncState.taskProgressDone}
          taskProgressTotal={syncState.taskProgressTotal}
          phaseLabel={syncState.phaseLabel}
          phaseTimer={syncState.phaseTimer}
          dayNumber={syncState.dayNumber}
          isNight={syncState.isNight}
          sabotage={syncState.sabotage}
          victims={syncState.victims}
          nearbyTaskSpotId={nearbyTask?.spotId ?? null}
          nearbySabotageFixId={nearbyFix?.id ?? null}
          nearbyVictimId={nearbyVictim?.id ?? null}
          nearbyEmergency={nearbyEmergency}
          emergencyUsesLeft={syncState.emergencyUsesLeft ?? 2}
          killTarget={killTarget}
          roleTarget={roleTarget}
          killCooldown={killCooldown}
          roleCooldown={roleCooldown}
          sabotageCooldown={sabotageCooldown}
          photosRemaining={Math.max(0, 3 - myPhotos.length)}
          seerReports={seerReports}
          sabMenuSignal={sabMenuSignal}
          carryingVisualId={localPlayer?.carryingVisualId ?? null}
          carryShock={carryShock}
          fullMapOpen={fullMapOpen}
          onToggleFullMap={() => setFullMapOpen((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onTriggerTask={handleTriggerTask}
          onFixSabotage={(spotId) => {
            if (isHostRef.current) fixSabotageHost(spotId);
            else netRef.current?.sendToHost({ type: 'action_fix_sabotage', spotId });
          }}
          onReportVictim={handleReport}
          onCallEmergency={handleEmergency}
          onKill={handleKill}
          onSabotage={(type) => {
            setSabotageCooldown(22);
            if (isHostRef.current) triggerSabotageHost(type);
            else netRef.current?.sendToHost({ type: 'action_sabotage', sabotageType: type });
          }}
          onUseRoleAction={handleRoleAction}
        />
      )}

      {syncState.screen === 'night' && (
        <NightActionOverlay
          myRole={myRole}
          myAlive={myAlive}
          players={syncState.players}
          localPlayerId={myId}
          allyIds={myAllies}
          lastProtectedId={myLastProtectedId}
          seerReports={seerReports}
          remainingSec={syncState.phaseTimer}
          submitted={nightSubmitted}
          onSubmit={(action, targetId) => {
            setNightSubmitted(true);
            schoolAudio.playTap();
            if (isHostRef.current) nightActionsRef.current[myIdRef.current] = { action, targetId };
            else netRef.current?.sendToHost({ type: 'night_submit', action, targetId });
          }}
        />
      )}

      {syncState.screen === 'meeting' && syncState.meeting && (
        <MeetingModal
          modeId={syncState.rules.modeId}
          meeting={syncState.meeting}
          players={syncState.players}
          localPlayerId={myId}
          myRole={myRole}
          myAlive={myAlive}
          myAllies={myAllies}
          myPhotos={myPhotos}
          seerReports={seerReports}
          chat={syncState.chat}
          onVote={handleVote}
          onSendChat={handleSendChat}
          onSubmitPhoto={handleSubmitPhoto}
        />
      )}

      {syncState.screen === 'gameover' && syncState.result && (
        <ResultModal
          result={syncState.result}
          onReturnLobby={() => {
            setRoleReveal(null);
            setMorningHR(null);
            commitState((prev) => ({
              ...prev,
              screen: 'lobby',
              result: null,
              meeting: null,
              sabotage: null,
              victims: [],
              isNight: false,
              players: prev.players.map((p) => ({ ...p, alive: true, tasksCompleted: 0 })),
            }));
          }}
          onReturnTitle={handleLeaveToTitle}
        />
      )}

      {roleReveal && (
        <RoleRevealOverlay
          role={roleReveal.role}
          modeId={syncState.rules.modeId}
          playerName={localPlayer?.name ?? 'あかね'}
          playerAppearance={localPlayer?.appearance}
          allyNames={roleReveal.allyNames}
          onDismiss={() => {
            if (roleRevealTimerRef.current !== null) {
              window.clearTimeout(roleRevealTimerRef.current);
              roleRevealTimerRef.current = null;
            }
            setRoleReveal(null);
          }}
        />
      )}

      {morningHR && (
        <MorningHRCard
          dayNumber={morningHR.dayNumber}
          summary={morningHR.summary}
          highlight={morningHR.highlight}
          onDismiss={() => {
            if (morningTimerRef.current !== null) {
              window.clearTimeout(morningTimerRef.current);
              morningTimerRef.current = null;
            }
            const cur = morningHR;
            setMorningHR(null);
            if (!finalizeGameIfWon(syncRef.current)) {
              startMeetingHost('morning_hr', '担任アナウンス', {
                morningSummary: cur.summary,
                morningHighlight: cur.highlight,
              });
            }
          }}
        />
      )}

      {activeTask && (
        <TaskModal
          task={activeTask}
          difficulty={syncState.rules.taskDifficulty ?? settings.taskDifficulty ?? 'normal'}
          onComplete={handleCompleteTask}
          onStageAdvance={handleStageAdvance}
          onClose={() => setActiveTask(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
          onLeave={handleLeaveToTitle}
          debugActions={isHost ? debugActions : undefined}
        />
      )}

      {hostLostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="hud-panel rounded-md p-6 max-w-sm w-full text-center space-y-4">
            <h2 className="text-lg font-bold text-[#f5ce52]">ホストが退出しました</h2>
            <p className="text-xs text-[#f1efea]/80">ルームが閉じられたため、タイトル画面へ戻ります。</p>
            <button
              type="button"
              onClick={handleLeaveToTitle}
              className="w-full h-10 rounded bg-[#f5ce52] text-[#1e252e] font-bold text-sm cursor-pointer"
            >
              タイトルへ戻る
            </button>
          </div>
        </div>
      )}

      {/* Subtle toast if present */}
      {syncState.lastToast && (
        <div className="sr-only" role="status">
          {eliminationLabel(syncState.rules.modeId)} {roleDisplayName(myRole)} {syncState.lastToast.text}
        </div>
      )}
    </div>
  );
}
