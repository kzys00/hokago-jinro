import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { TitleScreen } from './components/TitleScreen';
import { LobbyHUD } from './components/LobbyHUD';
import { PlayingActionState, PlayingHUD } from './components/PlayingHUD';
import { MeetingOverlay } from './components/MeetingOverlay';
import { GameOverOverlay } from './components/GameOverOverlay';
import { CharacterCustomizer } from './components/CharacterCustomizer';
import { MobileControls } from './components/MobileControls';
import { PhotoLightbox } from './components/PhotoLightbox';
import { CameraRollModal } from './components/CameraRollModal';
import { TaskModal } from './components/TaskModal';
import { LOBBY_ROOM_BOUNDS, LobbyClassroomRenderer } from './game/lobbyCanvas';
import {
  CapturedEvidenceResult,
  LiveActionContext,
  LiveMinimapTelemetry,
  SchoolWorldRenderer,
} from './game/schoolCanvas';
import { SCHOOL_ROOMS, getCourtyardSpawns, getRoomAt } from './game/schoolMap';
import { MovementVector } from './game/movement';
import { PeerNetwork } from './game/network';
import { schoolAudio } from './game/audio';
import { loadSavedAppearance, saveAppearance } from './game/appearance';
import {
  ENGINEER_VENT_COOLDOWN_SEC,
  ENGINEER_VENT_MAX_SEC,
  PHOTO_COOLDOWN_SEC,
  SABOTAGE_COOLDOWN_SEC,
  SCIENTIST_VITALS_MAX_SEC,
  areAllLivingVotersDone,
  canAcceptMeetingVote,
  createSabotageState,
  evaluateWinCondition,
  getLinkedVents,
  getVentById,
  isActionDisabledByComms,
  remainingSecFromEnd,
  tallyVotes,
} from './game/gameLogic';
import {
  BotMemory,
  chooseBotVoteFromMemory,
  createBotMemory,
  recordBotHeardChat,
  summarizeBotMemoryForPrompt,
} from './game/botPerception';
import { requestCpuDiscuss, requestCpuVote } from './game/cpuGeminiClient';
import {
  CPU_PERSONALITIES,
  assignRoles,
  defaultRules,
  loadSavedRules,
  roleDisplayName,
  sanitizeRules,
  saveRules,
  validateRules,
} from './game/rules';
import {
  allocateTasksForMatch,
  buildProgressListFromPacket,
} from './game/taskAllocator';
import { getTaskById } from './game/taskRegistry';
import {
  BodyEvidence,
  ChatMessage,
  LobbyRules,
  MeetingState,
  NetMessage,
  PhotoEvidence,
  PhotoMeta,
  PlayerAppearance,
  PlayerState,
  PlayerTaskProgress,
  PublicSyncState,
  RoleId,
  SabotageId,
  VitalsEntry,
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
function layoutPlayersInLobby(
  players: PlayerState[],
  hostEditingBoard: boolean,
  preserveLocalId?: string
): PlayerState[] {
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
        y: LOBBY_ROOM_BOUNDS.minY + 12,
        facing: 1,
        moving: false,
        editingBoard: true,
      };
    }

    if (preserveLocalId && p.id === preserveLocalId) {
      return { ...p, editingBoard: false };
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

function buildSoloPlayers(
  host: PlayerState,
  maxPlayers: number,
  preserveHostPos = false
): PlayerState[] {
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
  return layoutPlayersInLobby(
    [host, ...bots],
    host.editingBoard,
    preserveHostPos ? host.id : undefined
  );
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
    rules: loadSavedRules(),
    players: [],
    countdown: null,
    chat: [],
    phaseNote: '',
    bodies: [],
    sabotage: null,
    meeting: null,
    gameOver: null,
    tasksCompleted: 0,
    tasksTotal: 0,
  };
}

const EMPTY_ACTION_STATE: PlayingActionState = {
  canKill: false,
  killTargetName: null,
  killCooldown: 0,
  canReport: false,
  reportVictimName: null,
  canEmergency: false,
  emergencyUsesLeft: 1,
  emergencyCooldown: 0,
  canRepair: false,
  repairLabel: null,
  canTask: false,
  nearestTaskLabel: null,
  nearestTaskStage: null,
  canVent: false,
  inVentId: null,
  linkedVents: [],
  sabotageCooldown: 0,
  canPhoto: false,
  photoCharges: 2,
  photoCooldown: 0,
  ventCooldown: 0,
  ventDwellLeft: null,
  commsActive: false,
};

function detectInitialTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  );
}

export function App() {
  const [syncState, setSyncState] = useState<PublicSyncState>(() => createInitialState());
  const [localPlayerId, setLocalPlayerId] = useState('local-host');
  const [myAppearance, setMyAppearance] = useState<PlayerAppearance>(() => loadSavedAppearance());
  const [editingBoard, setEditingBoard] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [isTouchMode, setIsTouchMode] = useState<boolean>(() => detectInitialTouch());
  const [hasMoved, setHasMoved] = useState(false);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [hostLost, setHostLost] = useState(false);
  const [localRole, setLocalRole] = useState<RoleId>('student');
  const [allies, setAllies] = useState<string[]>([]);
  const [rolesMap, setRolesMap] = useState<Record<string, RoleId>>({});
  const [currentRoomName, setCurrentRoomName] = useState('中庭・時計広場');
  const [mapExpanded, setMapExpanded] = useState(false);
  const [showRoleBanner, setShowRoleBanner] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [inVentId, setInVentId] = useState<string | null>(null);
  const [sabotageMenuOpen, setSabotageMenuOpen] = useState(false);
  const [killCooldown, setKillCooldown] = useState(0);
  const [emergencyUsesLeft, setEmergencyUsesLeft] = useState(1);
  const [emergencyCooldown, setEmergencyCooldown] = useState(0);
  const [sabotageCooldown, setSabotageCooldown] = useState(0);
  const [photoCharges, setPhotoCharges] = useState(3);
  const [photoCooldown, setPhotoCooldown] = useState(0);
  const [ventCooldown, setVentCooldown] = useState(0);
  const [ventDwellLeft, setVentDwellLeft] = useState<number | null>(null);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [vitalsBattery, setVitalsBattery] = useState(SCIENTIST_VITALS_MAX_SEC);
  const [photos, setPhotos] = useState<PhotoEvidence[]>([]);
  const [photoStore, setPhotoStore] = useState<Record<string, PhotoEvidence>>({});
  const [photoToast, setPhotoToast] = useState<PhotoEvidence | null>(null);
  const [carrySway, setCarrySway] = useState<{ active: boolean; pct: number; slowed: boolean }>({
    active: false,
    pct: 0,
    slowed: false,
  });
  const [cameraRollOpen, setCameraRollOpen] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoEvidence | null>(null);
  const [meetingTickNow, setMeetingTickNow] = useState(() => Date.now());
  const [geminiNotice, setGeminiNotice] = useState<string | null>(null);
  const [myTasks, setMyTasks] = useState<PlayerTaskProgress[]>([]);
  const [activeTaskModal, setActiveTaskModal] = useState<{
    taskId: string;
    stage: 'main' | 'pickup' | 'deliver';
    isCommon: boolean;
  } | null>(null);
  const [actionState, setActionState] = useState<PlayingActionState>(EMPTY_ACTION_STATE);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const schoolCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<LobbyClassroomRenderer | null>(null);
  const schoolRendererRef = useRef<SchoolWorldRenderer | null>(null);
  const netRef = useRef<PeerNetwork | null>(null);
  const syncRef = useRef<PublicSyncState>(syncState);
  const editingBoardRef = useRef(editingBoard);
  const customizerOpenRef = useRef(customizerOpen);
  const mapExpandedRef = useRef(mapExpanded);
  const cameraRollOpenRef = useRef(cameraRollOpen);
  const lightboxPhotoRef = useRef<PhotoEvidence | null>(lightboxPhoto);
  const myTasksRef = useRef<PlayerTaskProgress[]>(myTasks);
  const activeTaskModalRef = useRef(activeTaskModal);
  const myAppearanceRef = useRef(myAppearance);
  const localPlayerIdRef = useRef(localPlayerId);
  const localRoleRef = useRef(localRole);
  const alliesRef = useRef<string[]>(allies);
  const rolesMapRef = useRef<Record<string, RoleId>>(rolesMap);
  const hasMovedRef = useRef(hasMoved);
  const inVentIdRef = useRef<string | null>(inVentId);
  const sabotageMenuOpenRef = useRef(sabotageMenuOpen);
  const emergencyUsesRef = useRef(emergencyUsesLeft);
  const emergencyCdRef = useRef(emergencyCooldown);
  const killCdRef = useRef(killCooldown);
  const sabotageCdRef = useRef(sabotageCooldown);
  const photoChargesRef = useRef(photoCharges);
  const photoCdRef = useRef(photoCooldown);
  const ventCdRef = useRef(ventCooldown);
  const ventDwellRef = useRef<number | null>(ventDwellLeft);
  const vitalsOpenRef = useRef(vitalsOpen);
  const vitalsBatteryRef = useRef(vitalsBattery);
  const photosRef = useRef<PhotoEvidence[]>(photos);
  const photoStoreRef = useRef<Record<string, PhotoEvidence>>(photoStore);
  const photoCounterRef = useRef(0);
  const allMatchPhotosRef = useRef<PhotoEvidence[]>([]);
  const lastActionCtxRef = useRef<LiveActionContext | null>(null);
  const matchStartMsRef = useRef<number>(Date.now());
  const meetingBotChatCountRef = useRef(0);
  const meetingBotChatNextAtRef = useRef(0);
  const meetingBotVoteScheduleRef = useRef<Record<string, number>>({});
  const meetingBotMemoriesRef = useRef<Record<string, BotMemory>>({});
  const meetingLastSpeakerIdRef = useRef<string | null>(null);
  const meetingBotDiscussInFlightRef = useRef(false);
  const meetingBotVoteInFlightRef = useRef<Set<string>>(new Set());
  const meetingPendingReplyToPlayerRef = useRef(false);
  const meetingGeminiDisabledRef = useRef(false);
  const meetingLastTickSecRef = useRef<number>(999);
  const countdownTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const photoToastTimerRef = useRef<number | null>(null);
  const botReplyTimerRef = useRef<number | null>(null);
  const roleBannerTimerRef = useRef<number | null>(null);
  const actionsRef = useRef<{
    kill?: () => void;
    report?: () => void;
    emergencyOrRepair?: () => void;
    vent?: () => void;
    ability?: () => void;
    sabotageToggle?: () => void;
  }>({});

  // Direct mutable input refs for zero-overhead 60fps movement polling
  const keysPressedRef = useRef<Set<string>>(new Set());
  const joystickVecRef = useRef<MovementVector>({ x: 0, y: 0 });

  useEffect(() => {
    syncRef.current = syncState;
    document.body.dataset.state = syncState.screen;
  }, [syncState]);

  useEffect(() => { editingBoardRef.current = editingBoard; }, [editingBoard]);
  useEffect(() => { customizerOpenRef.current = customizerOpen; }, [customizerOpen]);
  useEffect(() => { myAppearanceRef.current = myAppearance; }, [myAppearance]);
  useEffect(() => { localPlayerIdRef.current = localPlayerId; }, [localPlayerId]);
  useEffect(() => { hasMovedRef.current = hasMoved; }, [hasMoved]);
  useEffect(() => { mapExpandedRef.current = mapExpanded; }, [mapExpanded]);
  useEffect(() => { localRoleRef.current = localRole; }, [localRole]);
  useEffect(() => { alliesRef.current = allies; }, [allies]);
  useEffect(() => { rolesMapRef.current = rolesMap; }, [rolesMap]);
  useEffect(() => { inVentIdRef.current = inVentId; }, [inVentId]);
  useEffect(() => { sabotageMenuOpenRef.current = sabotageMenuOpen; }, [sabotageMenuOpen]);
  useEffect(() => { emergencyUsesRef.current = emergencyUsesLeft; }, [emergencyUsesLeft]);
  useEffect(() => { emergencyCdRef.current = emergencyCooldown; }, [emergencyCooldown]);
  useEffect(() => { killCdRef.current = killCooldown; }, [killCooldown]);
  useEffect(() => { sabotageCdRef.current = sabotageCooldown; }, [sabotageCooldown]);
  useEffect(() => { photoChargesRef.current = photoCharges; }, [photoCharges]);
  useEffect(() => { photoCdRef.current = photoCooldown; }, [photoCooldown]);
  useEffect(() => { ventCdRef.current = ventCooldown; }, [ventCooldown]);
  useEffect(() => { ventDwellRef.current = ventDwellLeft; }, [ventDwellLeft]);
  useEffect(() => { vitalsOpenRef.current = vitalsOpen; }, [vitalsOpen]);
  useEffect(() => { vitalsBatteryRef.current = vitalsBattery; }, [vitalsBattery]);
  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => { photoStoreRef.current = photoStore; }, [photoStore]);
  useEffect(() => { cameraRollOpenRef.current = cameraRollOpen; }, [cameraRollOpen]);
  useEffect(() => { lightboxPhotoRef.current = lightboxPhoto; }, [lightboxPhoto]);
  useEffect(() => { myTasksRef.current = myTasks; }, [myTasks]);
  useEffect(() => { activeTaskModalRef.current = activeTaskModal; }, [activeTaskModal]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const showPhotoToast = useCallback((ph: PhotoEvidence) => {
    setPhotoToast(ph);
    if (photoToastTimerRef.current !== null) window.clearTimeout(photoToastTimerRef.current);
    photoToastTimerRef.current = window.setTimeout(() => setPhotoToast(null), 2800);
  }, []);

  const storePhoto = useCallback((ph: PhotoEvidence) => {
    photoStoreRef.current = { ...photoStoreRef.current, [ph.id]: ph };
    setPhotoStore(photoStoreRef.current);
    if (!allMatchPhotosRef.current.some((x) => x.id === ph.id)) {
      allMatchPhotosRef.current = [...allMatchPhotosRef.current, ph];
    }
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

  // Keyboard & automatic PC/touch detection listeners
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const MOVE_KEYS = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (MOVE_KEYS.has(e.code)) {
        e.preventDefault();
        keysPressedRef.current.add(e.code);
        setIsTouchMode(false);
      }
      if (e.code === 'KeyM' && syncRef.current.screen === 'playing' && !customizerOpenRef.current && !activeTaskModalRef.current) {
        e.preventDefault();
        setMapExpanded((v) => !v);
        schoolAudio.playTap();
      }
      if (
        syncRef.current.screen === 'playing' &&
        !customizerOpenRef.current &&
        !cameraRollOpenRef.current &&
        !lightboxPhotoRef.current &&
        !activeTaskModalRef.current
      ) {
        if (e.code === 'KeyQ') { e.preventDefault(); actionsRef.current.kill?.(); }
        else if (e.code === 'KeyR') { e.preventDefault(); actionsRef.current.report?.(); }
        else if (e.code === 'KeyE') { e.preventDefault(); actionsRef.current.emergencyOrRepair?.(); }
        else if (e.code === 'KeyV') { e.preventDefault(); actionsRef.current.vent?.(); }
        else if (e.code === 'KeyC' || e.code === 'KeyF') { e.preventDefault(); actionsRef.current.ability?.(); }
        else if (e.code === 'KeyB') { e.preventDefault(); actionsRef.current.sabotageToggle?.(); }
      }
      if (e.code === 'Escape') {
        // Strict layering priority: NEVER closes meeting overlay!
        if (lightboxPhotoRef.current) {
          e.preventDefault();
          setLightboxPhoto(null);
        } else if (activeTaskModalRef.current) {
          e.preventDefault();
          setActiveTaskModal(null);
        } else if (cameraRollOpenRef.current) {
          e.preventDefault();
          setCameraRollOpen(false);
        } else if (customizerOpenRef.current) {
          setCustomizerOpen(false);
        } else if (sabotageMenuOpenRef.current) {
          setSabotageMenuOpen(false);
        } else if (mapExpandedRef.current) {
          setMapExpanded(false);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
      joystickVecRef.current = { x: 0, y: 0 };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        setIsTouchMode(true);
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  const getMoveInput = useCallback((): MovementVector => {
    const joy = joystickVecRef.current;
    if (Math.hypot(joy.x, joy.y) > 0.05) {
      return joy;
    }
    const k = keysPressedRef.current;
    let x = 0;
    let y = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    return { x, y };
  }, []);

  const handleLocalMove = useCallback(
    (move: {
      x: number;
      y: number;
      facing: number;
      moving: boolean;
      editingBoard: boolean;
      carryingTaskId?: string | null;
    }) => {
      if (move.moving && !hasMovedRef.current) {
        hasMovedRef.current = true;
        setHasMoved(true);
      }
      const net = netRef.current;
      if (!net) return;
      if (net.isHost && !net.isSolo) {
        const cur = syncRef.current;
        const myId = localPlayerIdRef.current;
        const updated: PublicSyncState = {
          ...cur,
          players: cur.players.map((p) =>
            p.id === myId
              ? {
                  ...p,
                  x: Math.round(move.x * 10) / 10,
                  y: Math.round(move.y * 10) / 10,
                  facing: move.facing,
                  moving: move.moving,
                  editingBoard: move.editingBoard,
                  carryingTaskId: move.carryingTaskId ?? p.carryingTaskId ?? null,
                }
              : p
          ),
        };
        syncRef.current = updated;
        net.broadcastState(updated);
      } else if (!net.isHost && !net.isSolo) {
        net.sendThrottledMove(
          move.x,
          move.y,
          move.facing,
          move.moving,
          move.editingBoard,
          move.carryingTaskId
        );
      }
    },
    []
  );

  const handleJoystickMove = useCallback((vec: MovementVector) => {
    joystickVecRef.current = vec;
  }, []);

  const finalizeGameOver = useCallback(
    (latest: PublicSyncState, winnerEval: NonNullable<ReturnType<typeof evaluateWinCondition>>) => {
      const survivors = latest.players.filter((p) => p.alive).length;
      const durationSec = Math.max(1, (Date.now() - matchStartMsRef.current) / 1000);
      schoolAudio.playResultFanfare(winnerEval.winner === 'crew');
      setInVentId(null);
      setSabotageMenuOpen(false);
      setMapExpanded(false);
      setCameraRollOpen(false);
      setActiveTaskModal(null);
      setPhotoToast(null);

      const albumMeta: PhotoMeta[] = allMatchPhotosRef.current.map(({ dataUrl: _d, ...m }) => m);
      commitAndBroadcast({
        ...latest,
        screen: 'gameover',
        meeting: null,
        sabotage: null,
        gameOver: {
          winner: winnerEval.winner,
          reason: winnerEval.reason,
          reasonText: winnerEval.reasonText,
          roles: { ...rolesMapRef.current },
          survivors,
          totalPlayers: latest.players.length,
          durationSec,
          photos: albumMeta,
        },
        phaseNote: 'Phase 4.5',
      });
    },
    [commitAndBroadcast]
  );

  const scheduleBotVotes = useCallback((players: PlayerState[], votingSec: number, diff: LobbyRules['cpuDifficulty'], nowMs: number) => {
    const schedule: Record<string, number> = {};
    const maxSpread = Math.max(3, Math.min(votingSec * 0.65, 16)) * 1000;
    const minDelay = diff === 'hard' ? 1200 : diff === 'easy' ? 2800 : 1800;
    for (const p of players) {
      if (!p.isBot || !p.alive) continue;
      schedule[p.id] = nowMs + minDelay + Math.random() * Math.max(1200, maxSpread - minDelay);
    }
    meetingBotVoteScheduleRef.current = schedule;
  }, []);

  const beginMeeting = useCallback(
    (
      latest: PublicSyncState,
      reason: 'report' | 'emergency',
      caller: PlayerState,
      reportedBody?: BodyEvidence
    ) => {
      schoolAudio.playReportAlarm();
      setInVentId(null);
      setSabotageMenuOpen(false);
      setMapExpanded(false);
      setCustomizerOpen(false);
      setCameraRollOpen(false);
      setActiveTaskModal(null);
      setPhotoToast(null);
      meetingBotChatCountRef.current = 0;
      meetingBotChatNextAtRef.current = Date.now() + 2200;
      meetingBotVoteScheduleRef.current = {};
      meetingBotMemoriesRef.current = schoolRendererRef.current?.getBotMemories() ?? {};
      meetingLastSpeakerIdRef.current = null;
      meetingBotDiscussInFlightRef.current = false;
      meetingBotVoteInFlightRef.current.clear();
      meetingPendingReplyToPlayerRef.current = false;
      meetingGeminiDisabledRef.current = false;
      setGeminiNotice(null);
      meetingLastTickSecRef.current = 999;

      // Gather all unshared/saved evidence photos from local Newspaper + bots + received clients
      const mergedFull: PhotoEvidence[] = [];
      const seen = new Set<string>();
      for (const ph of [...photosRef.current, ...allMatchPhotosRef.current]) {
        if (seen.has(ph.id)) continue;
        seen.add(ph.id);
        mergedFull.push({ ...ph, shared: true });
      }
      const sharedMeta: PhotoMeta[] = mergedFull.map(({ dataUrl: _d, ...m }) => m);

      // Push actual JPEG data to all connected peers (including ghosts) safely via chunking
      const net = netRef.current;
      if (net && net.isHost && !net.isSolo) {
        for (const ph of mergedFull) {
          net.broadcastPhotoChunked(ph);
        }
      }

      const nextBodies = reportedBody
        ? latest.bodies.map((b) => (b.id === reportedBody.id ? { ...b, reported: true } : b))
        : latest.bodies;

      const now = Date.now();
      const introSec = 2.0;
      const meeting: MeetingState = {
        phase: 'intro',
        reason,
        callerId: caller.id,
        callerName: caller.name,
        reportedVictimName: reportedBody?.victimName,
        reportedVictimColor: reportedBody?.victimColor,
        reportedRoomName: reportedBody?.roomName,
        timerSec: introSec,
        phaseEndAt: now + introSec * 1000,
        phaseTotalSec: introSec,
        earlyFinishAt: null,
        votes: {},
        ejectedId: null,
        ejectedName: null,
        ejectedRole: null,
        tallySummary: '',
        wasTie: false,
        sharedPhotos: sharedMeta,
      };

      commitAndBroadcast({
        ...latest,
        screen: 'meeting',
        bodies: nextBodies,
        sabotage: null,
        meeting,
        chat: [
          ...latest.chat,
          makeSystemMessage(
            reason === 'report'
              ? `${caller.name} が ${reportedBody?.victimName ?? '生徒'} のイタズラ（トラップ）を通報しました！`
              : `${caller.name} が緊急会議を招集しました！`
          ),
        ].slice(-60),
      });
    },
    [commitAndBroadcast]
  );

  const applyHostKill = useCallback(
    (killerId: string, victimId: string, x?: number, y?: number, roomId?: string, roomName?: string) => {
      const cur = syncRef.current;
      if (cur.screen !== 'playing') return;
      const victim = cur.players.find((p) => p.id === victimId);
      const killer = cur.players.find((p) => p.id === killerId);
      if (!victim || !victim.alive || !killer || !killer.alive) return;

      const bx = x ?? victim.x;
      const by = y ?? victim.y;
      const rObj = getRoomAt(bx, by);
      const body: BodyEvidence = {
        id: `body_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        victimId: victim.id,
        victimName: victim.name,
        victimColor: victim.appearance.color,
        victimAppearance: victim.appearance,
        killerId,
        roomId: roomId ?? rObj.id,
        roomName: roomName ?? rObj.name,
        x: bx,
        y: by,
        timestamp: Date.now(),
        reported: false,
      };

      if (killerId === localPlayerIdRef.current || victimId === localPlayerIdRef.current) {
        schoolAudio.playKillStamp();
        schoolRendererRef.current?.triggerScreenShake(8, 0.24);
      }

      const nextPlayers = cur.players.map((p) =>
        p.id === victimId ? { ...p, alive: false, moving: false, carryingTaskId: null } : p
      );
      const nextState: PublicSyncState = {
        ...cur,
        players: nextPlayers,
        bodies: [...cur.bodies, body],
      };

      const win = evaluateWinCondition(
        nextPlayers,
        rolesMapRef.current,
        nextState.sabotage,
        nextState.tasksCompleted,
        nextState.tasksTotal
      );
      if (win) {
        finalizeGameOver(nextState, win);
      } else {
        commitAndBroadcast(nextState);
      }
    },
    [commitAndBroadcast, finalizeGameOver]
  );

  const handleHostMessage = useCallback(
    (peerId: string, msg: NetMessage) => {
      const cur = syncRef.current;
      if (cur.screen !== 'lobby' && cur.screen !== 'playing' && cur.screen !== 'meeting') return;

      if (msg.type === 'join_request' && cur.screen === 'lobby') {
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
        const nextPlayers = layoutPlayersInLobby(
          [...existing, joined],
          editingBoardRef.current,
          localPlayerIdRef.current
        );
        const next: PublicSyncState = {
          ...cur,
          players: nextPlayers,
          chat: [...cur.chat, makeSystemMessage(`${safeName} さんが教室に入りました。`)].slice(-60),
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
                carryingTaskId: msg.carryingTaskId !== undefined ? msg.carryingTaskId : p.carryingTaskId,
              }
            : p
        );
        commitAndBroadcast({ ...cur, players: nextPlayers });
        return;
      }

      if (msg.type === 'carrying_update' && cur.screen === 'playing') {
        const nextPlayers = cur.players.map((p) =>
          p.id === peerId ? { ...p, carryingTaskId: msg.carryingTaskId } : p
        );
        commitAndBroadcast({ ...cur, players: nextPlayers });
        return;
      }

      if (msg.type === 'task_step_complete' && cur.screen === 'playing') {
        const sender = cur.players.find((p) => p.id === peerId);
        if (!sender || !sender.alive) return;
        const nextPlayers = cur.players.map((p) =>
          p.id === peerId
            ? { ...p, carryingTaskId: msg.stage === 'carrying' ? msg.taskId : null }
            : p
        );
        const nextCompleted =
          msg.stage === 'done' ? cur.tasksCompleted + 1 : cur.tasksCompleted;
        const nextState: PublicSyncState = {
          ...cur,
          players: nextPlayers,
          tasksCompleted: nextCompleted,
        };
        const win = evaluateWinCondition(
          nextPlayers,
          rolesMapRef.current,
          nextState.sabotage,
          nextState.tasksCompleted,
          nextState.tasksTotal
        );
        if (win) {
          finalizeGameOver(nextState, win);
        } else {
          commitAndBroadcast(nextState);
        }
        return;
      }

      if (msg.type === 'chat_send') {
        const sender = cur.players.find((p) => p.id === peerId);
        if (!sender) return;
        const clean = msg.text.trim().slice(0, 80);
        if (!clean) return;
        const isGhostMsg = !sender.alive || Boolean(msg.ghostOnly && !sender.alive);
        const until = Date.now() + 5000;
        const chatMsg: ChatMessage = {
          id: makeMessageId(),
          senderId: sender.id,
          senderName: sender.name,
          senderColor: sender.appearance.color,
          text: clean,
          timestamp: Date.now(),
          ghostOnly: isGhostMsg,
        };
        const nextPlayers = isGhostMsg
          ? cur.players
          : cur.players.map((p) =>
              p.id === peerId ? { ...p, bubbleText: clean, bubbleUntil: until } : p
            );
        commitAndBroadcast({
          ...cur,
          players: nextPlayers,
          chat: [...cur.chat, chatMsg].slice(-60),
        });
        return;
      }

      if (msg.type === 'action_kill') {
        if (rolesMapRef.current[peerId] === 'prankster') {
          applyHostKill(peerId, msg.targetId);
        }
        return;
      }

      if (msg.type === 'action_report' && cur.screen === 'playing') {
        const caller = cur.players.find((p) => p.id === peerId && p.alive);
        const body = cur.bodies.find((b) => b.id === msg.bodyId && !b.reported);
        if (caller && body) beginMeeting(cur, 'report', caller, body);
        return;
      }

      if (msg.type === 'action_emergency' && cur.screen === 'playing') {
        const caller = cur.players.find((p) => p.id === peerId && p.alive);
        if (caller && cur.sabotage?.id !== 'bell_alarm') {
          beginMeeting(cur, 'emergency', caller);
        }
        return;
      }

      if (msg.type === 'action_sabotage' && cur.screen === 'playing') {
        if (rolesMapRef.current[peerId] === 'prankster' && !cur.sabotage) {
          schoolAudio.playSabotage();
          commitAndBroadcast({
            ...cur,
            sabotage: createSabotageState(msg.sabotageId, Date.now(), msg.wing),
          });
        }
        return;
      }

      if (msg.type === 'action_repair' && cur.screen === 'playing') {
        if (cur.sabotage && cur.sabotage.id === msg.sabotageId) {
          schoolAudio.playRepair();
          commitAndBroadcast({ ...cur, sabotage: null });
        }
        return;
      }

      if (msg.type === 'action_photo' && cur.screen === 'playing') {
        // Metadata-only fallback (actual JPEG arrives via chunked photo_chunk transfer)
        return;
      }

      if (msg.type === 'vote_cast' && cur.screen === 'meeting') {
        const voter = cur.players.find((p) => p.id === peerId);
        // STRICT host-side vote guard: reject any packet during discussion, intro, tally, expired, duplicate, or ghost
        if (!canAcceptMeetingVote(cur.meeting, voter, Date.now())) {
          return;
        }
        const mt = cur.meeting!;
        const nextVotes = { ...mt.votes, [peerId]: msg.targetId };
        const allDone = areAllLivingVotersDone(cur.players, nextVotes);
        commitAndBroadcast({
          ...cur,
          meeting: {
            ...mt,
            votes: nextVotes,
            earlyFinishAt: allDone && !mt.earlyFinishAt ? Date.now() + 800 : mt.earlyFinishAt,
          },
        });
      }
    },
    [applyHostKill, beginMeeting, commitAndBroadcast, finalizeGameOver]
  );

  const handleHostPhoto = useCallback(
    (peerId: string, photo: PhotoEvidence) => {
      const cur = syncRef.current;
      const sender = cur.players.find((p) => p.id === peerId);
      if (!sender) return;
      const verified: PhotoEvidence = {
        ...photo,
        photographerId: sender.id,
        photographerName: sender.name,
        shared: cur.screen === 'meeting',
      };
      storePhoto(verified);
      // Relay submitted photo to all connected peers (including ghosts) when in meeting
      if (cur.screen === 'meeting') {
        netRef.current?.broadcastPhotoChunked(verified);
      }
    },
    [storePhoto]
  );

  const handleClientPhoto = useCallback(
    (photo: PhotoEvidence) => {
      storePhoto(photo);
    },
    [storePhoto]
  );

  const handleClientMessage = useCallback((msg: NetMessage) => {
    if (msg.type === 'state_sync') {
      const prevScreen = syncRef.current.screen;
      setSyncState(msg.state);
      syncRef.current = msg.state;
      if (msg.state.countdown === 0) {
        schoolAudio.playCountdownTick(true);
      } else if (msg.state.countdown !== null && msg.state.countdown > 0) {
        schoolAudio.playCountdownTick(false);
      }
      if (prevScreen !== 'meeting' && msg.state.screen === 'meeting') {
        schoolAudio.playReportAlarm();
        setInVentId(null);
        setSabotageMenuOpen(false);
        setMapExpanded(false);
      }
      if (prevScreen !== 'gameover' && msg.state.screen === 'gameover' && msg.state.gameOver) {
        schoolAudio.playResultFanfare(msg.state.gameOver.winner === 'crew');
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
      setLocalRole(msg.packet.role);
      localRoleRef.current = msg.packet.role;
      setAllies(msg.packet.allies);
      alliesRef.current = msg.packet.allies;
      const progressList = buildProgressListFromPacket(
        msg.packet.taskIds,
        msg.packet.commonTaskIds ?? []
      );
      setMyTasks(progressList);
      myTasksRef.current = progressList;
      setActiveTaskModal(null);
      setShowRoleBanner(true);
      if (roleBannerTimerRef.current !== null) window.clearTimeout(roleBannerTimerRef.current);
      roleBannerTimerRef.current = window.setTimeout(() => setShowRoleBanner(false), 4200);
    }
  }, []);

  const handlePeerLeave = useCallback(
    (peerId: string) => {
      const cur = syncRef.current;
      const leaving = cur.players.find((p) => p.id === peerId);
      if (!leaving) return;
      const remaining = layoutPlayersInLobby(
        cur.players.filter((p) => p.id !== peerId),
        editingBoardRef.current,
        localPlayerIdRef.current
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
      onHostPhoto: handleHostPhoto,
      onClientPhoto: handleClientPhoto,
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
      if (photoToastTimerRef.current !== null) window.clearTimeout(photoToastTimerRef.current);
      if (botReplyTimerRef.current !== null) window.clearTimeout(botReplyTimerRef.current);
      if (roleBannerTimerRef.current !== null) window.clearTimeout(roleBannerTimerRef.current);
      net.notifyClosingAndDestroy();
      netRef.current = null;
    };
  }, [clearCountdownTimer, handleClientMessage, handleClientPhoto, handleHostMessage, handleHostPhoto, handlePeerLeave, showToast]);

  // Mount isolated 2.5D classroom renderer when on lobby screen
  useEffect(() => {
    if (syncState.screen !== 'lobby' || !canvasRef.current) {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      return;
    }

    const renderer = new LobbyClassroomRenderer(
      canvasRef.current,
      {
        rules: syncState.rules,
        players: syncState.players,
        localPlayerId,
        editingBoard,
        countdown: syncState.countdown,
        pausedInput: customizerOpen,
      },
      {
        getMoveInput,
        onLocalMove: handleLocalMove,
      }
    );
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
      pausedInput: customizerOpen,
    });
  }, [
    syncState.rules,
    syncState.players,
    syncState.countdown,
    localPlayerId,
    editingBoard,
    customizerOpen,
  ]);

  // Mount flagship 3x-scale 2.5D school world renderer across playing & meeting screens
  const worldActive = syncState.screen === 'playing' || syncState.screen === 'meeting';
  useEffect(() => {
    if (!worldActive || !schoolCanvasRef.current) {
      schoolRendererRef.current?.dispose();
      schoolRendererRef.current = null;
      return;
    }

    const renderer = new SchoolWorldRenderer(
      schoolCanvasRef.current,
      {
        rules: syncState.rules,
        players: syncState.players,
        localPlayerId,
        localRole: localRoleRef.current,
        allies: alliesRef.current,
        roles: rolesMapRef.current,
        bodies: syncState.bodies,
        sabotage: syncState.sabotage,
        inVentId: inVentIdRef.current,
        pausedInput: customizerOpen || mapExpanded || Boolean(activeTaskModal) || syncState.screen !== 'playing',
        isSolo: syncState.isSolo,
        taskAssignments: myTasksRef.current,
      },
      {
        getMoveInput,
        onLocalMove: handleLocalMove,
        onRoomChange: (room) => setCurrentRoomName(room.name),
        onCarrySwayChange: (st) => setCarrySway(st),
        onBotKill: (killerId, victimId, x, y, roomId, roomName) => {
          applyHostKill(killerId, victimId, x, y, roomId, roomName);
        },
        onBotReport: (reporterId, bodyId) => {
          const cur = syncRef.current;
          if (cur.screen !== 'playing') return;
          const caller = cur.players.find((p) => p.id === reporterId && p.alive);
          const body = cur.bodies.find((b) => b.id === bodyId && !b.reported);
          if (caller && body) beginMeeting(cur, 'report', caller, body);
        },
        onBotSabotage: (sabId) => {
          const cur = syncRef.current;
          if (cur.screen !== 'playing' || cur.sabotage) return;
          schoolAudio.playSabotage();
          commitAndBroadcast({
            ...cur,
            sabotage: createSabotageState(sabId, Date.now()),
          });
        },
        onBotRepair: (botId, sabId) => {
          const cur = syncRef.current;
          if (cur.screen !== 'playing' || cur.sabotage?.id !== sabId) return;
          const botName = cur.players.find((p) => p.id === botId)?.name ?? '仲間';
          schoolAudio.playTap();
          showToast(`${botName} が妨害設備を復旧しました！`);
          commitAndBroadcast({ ...cur, sabotage: null });
        },
        onBotPhoto: (photographerId, cap) => {
          const cur = syncRef.current;
          const bot = cur.players.find((p) => p.id === photographerId);
          if (!bot) return;
          photoCounterRef.current += 1;
          const ph: PhotoEvidence = {
            id: `ph_${Date.now()}_bot_${photoCounterRef.current}`,
            photoIndex: photoCounterRef.current,
            photographerId: bot.id,
            photographerName: bot.name,
            roomName: cap.roomName,
            timestamp: Date.now(),
            elapsedSec: Math.max(0, Math.floor((Date.now() - matchStartMsRef.current) / 1000)),
            width: cap.width,
            height: cap.height,
            sizeBytes: cap.sizeBytes,
            subjects: cap.subjects,
            shared: false,
            dataUrl: cap.dataUrl,
          };
          storePhoto(ph);
        },
      }
    );
    schoolRendererRef.current = renderer;

    return () => {
      renderer.dispose();
      schoolRendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldActive]);

  useEffect(() => {
    schoolRendererRef.current?.updateSnapshot({
      rules: syncState.rules,
      players: syncState.players,
      localPlayerId,
      localRole,
      allies,
      roles: rolesMap,
      bodies: syncState.bodies,
      sabotage: syncState.sabotage,
      inVentId,
      pausedInput: customizerOpen || mapExpanded || Boolean(activeTaskModal) || syncState.screen !== 'playing',
      isSolo: syncState.isSolo,
      taskAssignments: myTasks,
    });
  }, [
    syncState.rules,
    syncState.players,
    syncState.bodies,
    syncState.sabotage,
    syncState.screen,
    syncState.isSolo,
    localPlayerId,
    localRole,
    allies,
    rolesMap,
    inVentId,
    customizerOpen,
    mapExpanded,
    activeTaskModal,
    myTasks,
  ]);

  const getMinimapTelemetry = useCallback((): LiveMinimapTelemetry | null => {
    return schoolRendererRef.current?.getLiveTelemetry() ?? null;
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      schoolAudio.setMuted(next);
      if (!next) schoolAudio.playTap();
      return next;
    });
  }, []);

  const handleAppearanceChange = useCallback(
    (nextApp: PlayerAppearance) => {
      setMyAppearance(nextApp);
      myAppearanceRef.current = nextApp;
      saveAppearance(nextApp);

      const net = netRef.current;
      const myId = localPlayerIdRef.current;
      const cur = syncRef.current;
      if (cur.screen !== 'lobby' && cur.screen !== 'playing') return;

      const updated: PublicSyncState = {
        ...cur,
        players: cur.players.map((p) => (p.id === myId ? { ...p, appearance: nextApp } : p)),
      };
      if (net && !net.isHost && !net.isSolo) {
        syncRef.current = updated;
        setSyncState(updated);
        net.sendToHost({ type: 'appearance_update', appearance: nextApp });
      } else {
        commitAndBroadcast(updated);
      }
    },
    [commitAndBroadcast]
  );

  const handlePlaySolo = useCallback((name: string) => {
    schoolAudio.unlock();
    schoolAudio.playTap();
    setTitleError(null);
    setHostLost(false);
    setMapExpanded(false);
    setShowRoleBanner(false);
    setEditingBoard(false);
    setCustomizerOpen(false);
    setHasMoved(false);
    hasMovedRef.current = false;

    const net = netRef.current;
    if (!net) return;
    net.startSolo();
    setLocalPlayerId(net.localPeerId);

    const rules = loadSavedRules();
    const host: PlayerState = {
      id: net.localPeerId,
      name,
      isHost: true,
      isBot: false,
      appearance: { ...myAppearanceRef.current },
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
      chat: [makeSystemMessage('ソロプレイを開始しました。自由に歩いて着替えやルール調整ができます。')],
      phaseNote: 'Phase 4',
      bodies: [],
      sabotage: null,
      meeting: null,
      gameOver: null,
      tasksCompleted: 0,
      tasksTotal: 0,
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
    setMapExpanded(false);
    setShowRoleBanner(false);
    setEditingBoard(false);
    setCustomizerOpen(false);
    setHasMoved(false);
    hasMovedRef.current = false;
    setBusy(true);

    try {
      const net = netRef.current;
      if (!net) return;
      const code = await net.hostRoom();
      setLocalPlayerId(net.localPeerId);

      const rules = loadSavedRules();
      const host: PlayerState = {
        id: net.localPeerId,
        name,
        isHost: true,
        isBot: false,
        appearance: { ...myAppearanceRef.current },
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
        phaseNote: 'Phase 4',
        bodies: [],
        sabotage: null,
        meeting: null,
        gameOver: null,
        tasksCompleted: 0,
        tasksTotal: 0,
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
    setMapExpanded(false);
    setShowRoleBanner(false);
    setEditingBoard(false);
    setCustomizerOpen(false);
    setHasMoved(false);
    hasMovedRef.current = false;
    setBusy(true);

    try {
      const net = netRef.current;
      if (!net) return;
      const normalized = await net.joinRoom(code, name, myAppearanceRef.current);
      setLocalPlayerId(net.localPeerId);

      const pending: PublicSyncState = {
        screen: 'lobby',
        roomCode: normalized,
        isSolo: false,
        rules: defaultRules(),
        players: [],
        countdown: null,
        chat: [makeSystemMessage(`ルーム ${normalized} へ接続しています…`)],
        phaseNote: 'Phase 4',
        bodies: [],
        sabotage: null,
        meeting: null,
        gameOver: null,
        tasksCompleted: 0,
        tasksTotal: 0,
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
      setCustomizerOpen(false);
      setEditingBoard(open);
      const net = netRef.current;
      if (!net || !net.isHost) return;
      const cur = syncRef.current;
      const pos = rendererRef.current?.getLocalPosition();
      const updated = layoutPlayersInLobby(
        cur.players.map((p) =>
          p.isHost
            ? {
                ...p,
                x: pos ? pos.x : p.x,
                y: pos ? pos.y : p.y,
                facing: pos ? pos.facing : p.facing,
                editingBoard: open,
              }
            : p
        ),
        open,
        open ? undefined : localPlayerIdRef.current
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
      saveRules(rules);
      const cur = syncRef.current;

      let players = cur.players;
      if (cur.isSolo) {
        const host = cur.players.find((p) => p.isHost) ?? cur.players[0];
        if (host) {
          const pos = rendererRef.current?.getLocalPosition();
          players = buildSoloPlayers(
            {
              ...host,
              x: pos ? pos.x : host.x,
              y: pos ? pos.y : host.y,
              editingBoard: editingBoardRef.current,
            },
            rules.maxPlayers,
            !editingBoardRef.current
          );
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

  const launchIntoSchoolWorld = useCallback(
    (latest: PublicSyncState) => {
      clearCountdownTimer();
      const ids = latest.players.map((p) => p.id);
      const assigned = assignRoles(ids, latest.rules);
      const myRole = assigned[localPlayerIdRef.current] ?? 'student';
      const myAllies =
        myRole === 'prankster'
          ? ids.filter((id) => assigned[id] === 'prankster' && id !== localPlayerIdRef.current)
          : [];

      setRolesMap(assigned);
      rolesMapRef.current = assigned;
      setLocalRole(myRole);
      localRoleRef.current = myRole;
      setAllies(myAllies);
      alliesRef.current = myAllies;
      setEditingBoard(false);
      setCustomizerOpen(false);
      setMapExpanded(false);
      setInVentId(null);
      setSabotageMenuOpen(false);
      setKillCooldown(Math.min(12, latest.rules.killCooldownSec));
      setEmergencyUsesLeft(latest.rules.emergencyUses);
      setEmergencyCooldown(latest.rules.emergencyCooldownSec);
      setSabotageCooldown(10);
      setPhotoCharges(3);
      setPhotoCooldown(0);
      setVentCooldown(0);
      setVentDwellLeft(null);
      setVitalsOpen(false);
      setVitalsBattery(SCIENTIST_VITALS_MAX_SEC);
      setPhotos([]);
      photosRef.current = [];
      setPhotoStore({});
      photoStoreRef.current = {};
      allMatchPhotosRef.current = [];
      photoCounterRef.current = 0;
      setCameraRollOpen(false);
      setLightboxPhoto(null);
      setPhotoToast(null);
      schoolRendererRef.current?.resetBotMemories();
      meetingBotMemoriesRef.current = {};
      setGeminiNotice(null);
      matchStartMsRef.current = Date.now();
      setCurrentRoomName('中庭・時計広場');
      setShowRoleBanner(true);
      setHasMoved(false);
      hasMovedRef.current = false;
      if (roleBannerTimerRef.current !== null) window.clearTimeout(roleBannerTimerRef.current);
      roleBannerTimerRef.current = window.setTimeout(() => setShowRoleBanner(false), 4200);

      // Host-authoritative map-scoped pool & Among Us–style common/individual allocation
      const crewIds = ids.filter((id) => (assigned[id] ?? 'student') !== 'prankster');
      const taskAlloc = allocateTasksForMatch(
        ids,
        latest.rules,
        Math.random,
        undefined,
        crewIds
      );
      const myAlloc = taskAlloc.byPlayer[localPlayerIdRef.current];
      const myProgress = myAlloc
        ? buildProgressListFromPacket(myAlloc.taskIds, myAlloc.commonTaskIds)
        : [];
      setMyTasks(myProgress);
      myTasksRef.current = myProgress;
      setActiveTaskModal(null);

      if (!latest.isSolo) {
        for (const p of latest.players) {
          if (!p.isHost && !p.isBot) {
            const role = assigned[p.id] ?? 'student';
            const pAllies =
              role === 'prankster'
                ? ids.filter((id) => assigned[id] === 'prankster' && id !== p.id)
                : [];
            const pAlloc = taskAlloc.byPlayer[p.id] ?? { taskIds: [], commonTaskIds: [] };
            netRef.current?.sendToClient(p.id, {
              type: 'role_assign',
              packet: {
                role,
                allies: pAllies,
                taskIds: pAlloc.taskIds,
                commonTaskIds: pAlloc.commonTaskIds,
                mapId: taskAlloc.mapId,
              },
            });
          }
        }
      }

      const spawns = getCourtyardSpawns(latest.players.length);
      const spawnedPlayers = latest.players.map((p, idx) => ({
        ...p,
        x: spawns[idx]?.x ?? 1520,
        y: spawns[idx]?.y ?? 1080,
        facing: spawns[idx]?.facing ?? 1,
        moving: false,
        editingBoard: false,
        alive: true,
        carryingTaskId: null,
      }));

      commitAndBroadcast({
        ...latest,
        screen: 'playing',
        players: spawnedPlayers,
        countdown: null,
        phaseNote: 'Task Foundation',
        bodies: [],
        sabotage: null,
        meeting: null,
        gameOver: null,
        tasksCompleted: 0,
        tasksTotal: Math.max(1, taskAlloc.totalTeamTasks),
        chat: [...latest.chat, makeSystemMessage('放課後が始まりました。校舎を探索し、怪しい動きに注意しましょう。')].slice(-60),
      });
    },
    [clearCountdownTimer, commitAndBroadcast]
  );

  const handleQuickEnterSchool = useCallback(() => {
    schoolAudio.unlock();
    schoolAudio.playSchoolChime(true);
    launchIntoSchoolWorld(syncRef.current);
  }, [launchIntoSchoolWorld]);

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
    setCustomizerOpen(false);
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
        launchIntoSchoolWorld(latest);
      }
    }, 1000);
  }, [clearCountdownTimer, commitAndBroadcast, launchIntoSchoolWorld, showToast]);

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

  // ── Phase 4 Action Polling (120ms) + Smooth Cooldowns & Sabotage Timers ──
  useEffect(() => {
    if (syncState.screen !== 'playing') return;
    const id = window.setInterval(() => {
      const ctx = schoolRendererRef.current?.getActionContext() ?? null;
      lastActionCtxRef.current = ctx;
      const cur = syncRef.current;
      const comms = isActionDisabledByComms(cur.sabotage);
      const nearPanel =
        ctx?.nearestPanelSabotageId && cur.sabotage && cur.sabotage.id === ctx.nearestPanelSabotageId
          ? cur.sabotage.id
          : null;
      const ventId = inVentIdRef.current;

      setActionState({
        canKill: Boolean(localRoleRef.current === 'prankster' && ctx?.nearestKillTarget && !ventId),
        killTargetName: ctx?.nearestKillTarget?.name ?? null,
        killCooldown: killCdRef.current,
        canReport: Boolean(ctx?.nearestBody),
        reportVictimName: ctx?.nearestBody?.victimName ?? null,
        canEmergency: Boolean(
          ctx?.nearBell && emergencyUsesRef.current > 0 && cur.sabotage?.id !== 'bell_alarm'
        ),
        emergencyUsesLeft: emergencyUsesRef.current,
        emergencyCooldown: emergencyCdRef.current,
        canRepair: Boolean(nearPanel),
        repairLabel:
          nearPanel === 'blackout'
            ? '配電盤'
            : nearPanel === 'bell_alarm'
            ? 'ベル解除'
            : nearPanel === 'comms'
            ? '放送復旧'
            : null,
        canTask: Boolean(ctx?.nearestTask && !nearPanel && !ventId && !comms),
        nearestTaskLabel: ctx?.nearestTask ? getTaskById(ctx.nearestTask.taskId)?.shortLabel ?? null : null,
        nearestTaskStage: ctx?.nearestTask?.stage ?? null,
        canVent: Boolean(
          (localRoleRef.current === 'prankster' ||
            (localRoleRef.current === 'engineer' && ventCdRef.current <= 0)) &&
            ctx?.nearestVentId
        ),
        inVentId: ventId,
        linkedVents: ventId ? getLinkedVents(ventId) : [],
        sabotageCooldown: sabotageCdRef.current,
        canPhoto: Boolean(localRoleRef.current === 'newspaper' && photoChargesRef.current > 0),
        photoCharges: photoChargesRef.current,
        photoCooldown: photoCdRef.current,
        ventCooldown: ventCdRef.current,
        ventDwellLeft: ventDwellRef.current,
        commsActive: comms,
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [syncState.screen]);

  // 1s match timer: cooldown ticks + scientist vitals battery + engineer vent limit + sabotage countdowns
  useEffect(() => {
    if (syncState.screen !== 'playing') return;
    const timer = window.setInterval(() => {
      setKillCooldown((v) => Math.max(0, v - 1));
      setEmergencyCooldown((v) => Math.max(0, v - 1));
      setSabotageCooldown((v) => Math.max(0, v - 1));
      setPhotoCooldown((v) => Math.max(0, v - 1));
      setVentCooldown((v) => Math.max(0, v - 1));

      if (localRoleRef.current === 'engineer' && inVentIdRef.current && ventDwellRef.current !== null) {
        const nextDwell = Math.max(0, ventDwellRef.current - 1);
        setVentDwellLeft(nextDwell);
        if (nextDwell <= 0) {
          schoolAudio.playVent();
          setInVentId(null);
          setVentDwellLeft(null);
          setVentCooldown(ENGINEER_VENT_COOLDOWN_SEC);
          showToast('滞在上限に達したため抜け道から出ました。');
        }
      }

      if (localRoleRef.current === 'scientist') {
        if (vitalsOpenRef.current) {
          if (isActionDisabledByComms(syncRef.current.sabotage)) {
            setVitalsOpen(false);
          } else {
            const nextBat = Math.max(0, vitalsBatteryRef.current - 1);
            setVitalsBattery(nextBat);
            if (nextBat <= 0) {
              setVitalsOpen(false);
              showToast('バイタル端末の電池が切れました。タスク完了で充電できます。');
            }
          }
        } else if (vitalsBatteryRef.current < SCIENTIST_VITALS_MAX_SEC) {
          setVitalsBattery((b) => Math.min(SCIENTIST_VITALS_MAX_SEC, b + 0.2));
        }
      }

      const net = netRef.current;
      const isHostAuth = net?.isHost ?? syncRef.current.isSolo;
      const cur = syncRef.current;
      if (isHostAuth && cur.sabotage && cur.sabotage.remainingSec !== null) {
        const nextRem = cur.sabotage.remainingSec - 1;
        if (nextRem <= 0) {
          if (cur.sabotage.id === 'door_lock') {
            commitAndBroadcast({ ...cur, sabotage: null });
          } else {
            const expiredSab = { ...cur.sabotage, remainingSec: 0 };
            const win = evaluateWinCondition(
              cur.players,
              rolesMapRef.current,
              expiredSab,
              cur.tasksCompleted,
              cur.tasksTotal
            );
            if (win) finalizeGameOver({ ...cur, sabotage: expiredSab }, win);
          }
        } else {
          commitAndBroadcast({ ...cur, sabotage: { ...cur.sabotage, remainingSec: nextRem } });
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [commitAndBroadcast, finalizeGameOver, syncState.screen]);

  // Drift-free meeting state machine driven by host-authoritative phaseEndAt timestamps
  useEffect(() => {
    if (syncState.screen !== 'meeting') return;
    const net = netRef.current;
    const isHostAuth = net?.isHost ?? syncRef.current.isSolo;

    const tick = () => {
      const now = Date.now();
      setMeetingTickNow(now);

      const cur = syncRef.current;
      if (cur.screen !== 'meeting' || !cur.meeting) return;
      const mt = cur.meeting;

      // Subtle final-5s tick cue for ALL players during voting
      if (mt.phase === 'voting') {
        const remCeil = Math.ceil(remainingSecFromEnd(mt.phaseEndAt, now));
        if (remCeil <= 5 && remCeil >= 1 && remCeil !== meetingLastTickSecRef.current) {
          meetingLastTickSecRef.current = remCeil;
          schoolAudio.playVoteTick(remCeil <= 2);
        }
      }

      if (!isHostAuth) return;

      // 1. INTRO -> DISCUSSION (or straight to VOTING if discussionSec === 0!)
      if (mt.phase === 'intro') {
        if (now >= mt.phaseEndAt) {
          if (cur.rules.discussionSec <= 0) {
            const vSec = cur.rules.votingSec;
            schoolAudio.playVoteStartChime();
            meetingLastTickSecRef.current = 999;
            scheduleBotVotes(cur.players, vSec, cur.rules.cpuDifficulty, now);
            commitAndBroadcast({
              ...cur,
              meeting: {
                ...mt,
                phase: 'voting',
                timerSec: vSec,
                phaseEndAt: now + vSec * 1000,
                phaseTotalSec: vSec,
                earlyFinishAt: null,
              },
            });
          } else {
            const dSec = cur.rules.discussionSec;
            commitAndBroadcast({
              ...cur,
              meeting: {
                ...mt,
                phase: 'discussion',
                timerSec: dSec,
                phaseEndAt: now + dSec * 1000,
                phaseTotalSec: dSec,
                earlyFinishAt: null,
              },
            });
          }
        }
        return;
      }

      // 2. DISCUSSION (votes strictly locked!) -> VOTING (Gemini POV cross-talk!)
      if (mt.phase === 'discussion') {
        const wantsReply = meetingPendingReplyToPlayerRef.current;
        const canSpeak =
          cur.isSolo &&
          !meetingGeminiDisabledRef.current &&
          !meetingBotDiscussInFlightRef.current &&
          (wantsReply || (meetingBotChatCountRef.current < 8 && now >= meetingBotChatNextAtRef.current));

        if (canSpeak) {
          const aliveBots = cur.players.filter((p) => p.isBot && p.alive);
          if (aliveBots.length > 0) {
            const lastSpokeId = meetingLastSpeakerIdRef.current;
            const latestLine = [...cur.chat].reverse().find((m) => !m.system && !m.ghostOnly);
            const mentionedBot = latestLine
              ? aliveBots.find(
                  (b) => b.id !== latestLine.senderId && latestLine.text.includes(b.name)
                )
              : undefined;
            const reporterBot =
              meetingBotChatCountRef.current === 0 && mt.reason === 'report'
                ? aliveBots.find((b) => b.id === mt.callerId)
                : undefined;
            const witnessingBots = aliveBots.filter((b) => {
              const m = meetingBotMemoriesRef.current[b.id];
              return Boolean(
                b.id !== lastSpokeId &&
                  m &&
                  (m.bodiesSeen.length > 0 || m.sightings.length > 0)
              );
            });
            const nonLastBots = aliveBots.filter((b) => b.id !== lastSpokeId);
            const botPool = nonLastBots.length > 0 ? nonLastBots : aliveBots;
            const speaker =
              reporterBot ??
              mentionedBot ??
              (meetingBotChatCountRef.current < 3 && witnessingBots.length > 0
                ? witnessingBots[Math.floor(Math.random() * witnessingBots.length)]
                : botPool[Math.floor(Math.random() * botPool.length)]);

            const mem =
              meetingBotMemoriesRef.current[speaker.id] ?? createBotMemory(speaker.id);
            meetingBotMemoriesRef.current[speaker.id] = mem;
            const botRole = rolesMapRef.current[speaker.id] ?? 'student';
            const allyNames =
              botRole === 'prankster'
                ? cur.players
                    .filter((p) => p.id !== speaker.id && rolesMapRef.current[p.id] === 'prankster')
                    .map((p) => p.name)
                : [];
            const recentChat = cur.chat
              .filter((m) => !m.system && !m.ghostOnly)
              .slice(-10)
              .map((m) => ({ senderName: m.senderName, text: m.text }));
            const focusHint = wantsReply && latestLine
              ? `${latestLine.senderName}の発言に答えて、自分の見聞や質問を返してください。`
              : mentionedBot && latestLine
              ? `${latestLine.senderName}に名前を呼ばれたので、返答しつつ他の人にも聞いてください。`
              : meetingBotChatCountRef.current === 0
              ? 'まずは自分がいた部屋と、誰を見かけたか（または見ていないか）を共有してください。'
              : '直前の発言に触れたり、別の生存者（プレイヤー含む）にアリバイを尋ねたりして会話を進めてください。';

            meetingPendingReplyToPlayerRef.current = false;
            meetingBotDiscussInFlightRef.current = true;
            meetingBotChatCountRef.current++;
            meetingBotChatNextAtRef.current = now + 3800 + Math.random() * 2000;

            void requestCpuDiscuss({
              botId: speaker.id,
              botName: speaker.name,
              toneLabel: speaker.toneLabel ?? '丁寧',
              botRole,
              allyNames,
              reason: mt.reason,
              victimName: mt.reportedVictimName,
              roomName: mt.reportedRoomName,
              players: cur.players.map((p) => ({ id: p.id, name: p.name, alive: p.alive })),
              recentChat,
              memory: summarizeBotMemoryForPrompt(mem),
              latestSpeakerName: latestLine?.senderName,
              focusHint,
            }).then((result) => {
              meetingBotDiscussInFlightRef.current = false;
              const latest = syncRef.current;
              if (latest.screen !== 'meeting' || !latest.meeting) return;

              if (!result.ok) {
                setGeminiNotice(result.error);
                if (result.status === 503 || result.status === 403 || result.code === 'GEMINI_KEY_MISSING' || result.code === 'API_KEY_INVALID') {
                  meetingGeminiDisabledRef.current = true;
                }
                return;
              }

              setGeminiNotice(null);
              const msgNow = Date.now();
              const botMsg: ChatMessage = {
                id: makeMessageId(),
                senderId: speaker.id,
                senderName: speaker.name,
                senderColor: speaker.appearance.color,
                text: result.message,
                timestamp: msgNow,
              };
              meetingLastSpeakerIdRef.current = speaker.id;
              // Propagate speech to every other living bot's POV memory so they detect claims/contradictions
              const roomNames = SCHOOL_ROOMS.map((r) => r.name);
              const peerList = latest.players.map((p) => ({ id: p.id, name: p.name }));
              for (const other of latest.players) {
                if (!other.isBot || !other.alive || other.id === speaker.id) continue;
                const om =
                  meetingBotMemoriesRef.current[other.id] ?? createBotMemory(other.id);
                meetingBotMemoriesRef.current[other.id] = om;
                recordBotHeardChat(om, speaker.id, speaker.name, result.message, peerList, roomNames);
              }
              commitAndBroadcast({ ...latest, chat: [...latest.chat, botMsg].slice(-60) });
            });
          }
        }

        if (now >= mt.phaseEndAt) {
          const vSec = cur.rules.votingSec;
          schoolAudio.playVoteStartChime();
          meetingLastTickSecRef.current = 999;
          scheduleBotVotes(cur.players, vSec, cur.rules.cpuDifficulty, now);
          commitAndBroadcast({
            ...cur,
            meeting: {
              ...mt,
              phase: 'voting',
              timerSec: vSec,
              phaseEndAt: now + vSec * 1000,
              phaseTotalSec: vSec,
              earlyFinishAt: null,
            },
          });
        }
        return;
      }

      // 3. VOTING -> TALLY (POV Gemini votes, 0.8s early finish, timeout abstains != skip)
      if (mt.phase === 'voting') {
        let nextVotes = mt.votes;
        let votesChanged = false;
        if (cur.isSolo) {
          const alive = cur.players.filter((p) => p.alive);
          for (const bot of alive) {
            if (!bot.isBot || nextVotes[bot.id] || meetingBotVoteInFlightRef.current.has(bot.id)) {
              continue;
            }
            const due = meetingBotVoteScheduleRef.current[bot.id];
            if (due !== undefined && now >= due) {
              const botMem = meetingBotMemoriesRef.current[bot.id];
              const botRole = rolesMapRef.current[bot.id] ?? 'student';

              if (meetingGeminiDisabledRef.current) {
                if (!votesChanged) nextVotes = { ...nextVotes };
                nextVotes[bot.id] = chooseBotVoteFromMemory(
                  bot,
                  botRole,
                  botMem,
                  alive,
                  rolesMapRef.current
                );
                votesChanged = true;
              } else {
                meetingBotVoteInFlightRef.current.add(bot.id);
                const allyIds =
                  botRole === 'prankster'
                    ? cur.players
                        .filter((p) => p.id !== bot.id && rolesMapRef.current[p.id] === 'prankster')
                        .map((p) => p.id)
                    : [];
                const recentChat = cur.chat
                  .filter((m) => !m.system && !m.ghostOnly)
                  .slice(-14)
                  .map((m) => ({ senderName: m.senderName, text: m.text }));

                void requestCpuVote({
                  botId: bot.id,
                  botName: bot.name,
                  toneLabel: bot.toneLabel ?? '丁寧',
                  botRole,
                  allyIds,
                  players: cur.players.map((p) => ({ id: p.id, name: p.name, alive: p.alive })),
                  recentChat,
                  memory: summarizeBotMemoryForPrompt(botMem ?? createBotMemory(bot.id)),
                }).then((voteRes) => {
                  const latest = syncRef.current;
                  if (latest.screen !== 'meeting' || !latest.meeting || latest.meeting.phase !== 'voting') {
                    return;
                  }
                  if (latest.meeting.votes[bot.id] !== undefined) return;
                  let chosen = 'skip';
                  if (voteRes.ok) {
                    chosen = voteRes.targetId;
                  } else {
                    setGeminiNotice(voteRes.error);
                    if (voteRes.status === 503 || voteRes.status === 403) {
                      meetingGeminiDisabledRef.current = true;
                    }
                    chosen = chooseBotVoteFromMemory(
                      bot,
                      botRole,
                      meetingBotMemoriesRef.current[bot.id],
                      latest.players.filter((p) => p.alive),
                      rolesMapRef.current
                    );
                  }
                  const updatedVotes = { ...latest.meeting.votes, [bot.id]: chosen };
                  const allDoneNow = areAllLivingVotersDone(latest.players, updatedVotes);
                  commitAndBroadcast({
                    ...latest,
                    meeting: {
                      ...latest.meeting,
                      votes: updatedVotes,
                      earlyFinishAt:
                        allDoneNow && !latest.meeting.earlyFinishAt
                          ? Date.now() + 800
                          : latest.meeting.earlyFinishAt,
                    },
                  });
                });
              }
            }
          }
        }

        const allDone = areAllLivingVotersDone(cur.players, nextVotes);
        let earlyFinishAt = mt.earlyFinishAt ?? null;
        if (allDone && !earlyFinishAt) {
          earlyFinishAt = now + 800;
          votesChanged = true;
        }

        const shouldTally = now >= mt.phaseEndAt || (earlyFinishAt !== null && now >= earlyFinishAt);
        if (shouldTally) {
          const tally = tallyVotes(
            nextVotes,
            cur.players,
            rolesMapRef.current,
            cur.rules.confirmEjects
          );
          schoolAudio.playDrumroll();
          const tallySec = 4.8;
          commitAndBroadcast({
            ...cur,
            meeting: {
              ...mt,
              phase: 'tally',
              timerSec: tallySec,
              phaseEndAt: now + tallySec * 1000,
              phaseTotalSec: tallySec,
              earlyFinishAt: null,
              votes: nextVotes,
              ejectedId: tally.ejectedId,
              ejectedName: tally.ejectedName,
              ejectedRole: tally.ejectedRole,
              tallySummary: tally.summary,
              wasTie: tally.wasTie,
            },
          });
        } else if (votesChanged) {
          commitAndBroadcast({
            ...cur,
            meeting: { ...mt, votes: nextVotes, earlyFinishAt },
          });
        }
        return;
      }

      // 4. TALLY -> WIN CHECK or COURTYARD RETURN (preserving carryingTaskId for living players!)
      if (mt.phase === 'tally' && now >= mt.phaseEndAt) {
        const updatedPlayers = mt.ejectedId
          ? cur.players.map((p) =>
              p.id === mt.ejectedId ? { ...p, alive: false, carryingTaskId: null } : p
            )
          : cur.players;
        const spawns = getCourtyardSpawns(updatedPlayers.length);
        const respawned = updatedPlayers.map((p, idx) => ({
          ...p,
          x: spawns[idx]?.x ?? 1520,
          y: spawns[idx]?.y ?? 1080,
          facing: spawns[idx]?.facing ?? 1,
          moving: false,
          carryingTaskId: p.alive ? p.carryingTaskId ?? null : null,
        }));
        const mySpawn = respawned.find((p) => p.id === localPlayerIdRef.current);
        if (mySpawn) {
          schoolRendererRef.current?.teleportLocal(mySpawn.x, mySpawn.y);
        }

        const nextState: PublicSyncState = {
          ...cur,
          screen: 'playing',
          players: respawned,
          bodies: [],
          sabotage: null,
          meeting: null,
        };
        setKillCooldown(cur.rules.killCooldownSec);
        setEmergencyCooldown(cur.rules.emergencyCooldownSec);
        schoolRendererRef.current?.decayBotMemoriesAfterMeeting();
        setGeminiNotice(null);

        const win = evaluateWinCondition(
          respawned,
          rolesMapRef.current,
          null,
          nextState.tasksCompleted,
          nextState.tasksTotal
        );
        if (win) {
          finalizeGameOver(nextState, win);
        } else {
          commitAndBroadcast(nextState);
        }
      }
    };

    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [commitAndBroadcast, finalizeGameOver, scheduleBotVotes, syncState.screen]);

  // ── Player Action Handlers (Solo + PeerJS Host/Client) ──
  const handleKill = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing' || localRoleRef.current !== 'prankster') return;
    if (killCdRef.current > 0 || inVentIdRef.current) return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    const target = ctx?.nearestKillTarget;
    if (!target) return;
    schoolAudio.unlock();
    setKillCooldown(cur.rules.killCooldownSec);
    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'action_kill', targetId: target.id });
    } else {
      applyHostKill(localPlayerIdRef.current, target.id);
    }
  }, [applyHostKill]);

  const handleReport = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing') return;
    const me = cur.players.find((p) => p.id === localPlayerIdRef.current);
    if (!me?.alive) return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    const body = ctx?.nearestBody;
    if (!body) return;
    schoolAudio.unlock();
    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'action_report', bodyId: body.id });
    } else {
      beginMeeting(cur, 'report', me, body);
    }
  }, [beginMeeting]);

  const handleEmergency = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing') return;
    const me = cur.players.find((p) => p.id === localPlayerIdRef.current);
    if (!me?.alive || emergencyUsesRef.current <= 0 || emergencyCdRef.current > 0) return;
    if (cur.sabotage?.id === 'bell_alarm') return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    if (!ctx?.nearBell) return;
    schoolAudio.unlock();
    setEmergencyUsesLeft((u) => Math.max(0, u - 1));
    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'action_emergency' });
    } else {
      beginMeeting(cur, 'emergency', me);
    }
  }, [beginMeeting]);

  const handleRepair = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing' || !cur.sabotage) return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    if (!ctx?.nearestPanelSabotageId || ctx.nearestPanelSabotageId !== cur.sabotage.id) return;
    schoolAudio.unlock();
    schoolAudio.playRepair();
    showToast('設備を復旧しました！');
    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'action_repair', sabotageId: cur.sabotage.id });
    } else {
      commitAndBroadcast({ ...cur, sabotage: null });
    }
  }, [commitAndBroadcast, showToast]);

  const handleToggleVent = useCallback(() => {
    const role = localRoleRef.current;
    if (syncRef.current.screen !== 'playing' || (role !== 'prankster' && role !== 'engineer')) return;
    schoolAudio.unlock();
    if (inVentIdRef.current) {
      schoolAudio.playVent();
      setInVentId(null);
      setVentDwellLeft(null);
      if (role === 'engineer') {
        setVentCooldown(ENGINEER_VENT_COOLDOWN_SEC);
      }
      return;
    }
    if (role === 'engineer' && ventCdRef.current > 0) return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    if (!ctx?.nearestVentId) return;
    const v = getVentById(ctx.nearestVentId);
    if (!v) return;
    schoolAudio.playVent();
    schoolRendererRef.current?.teleportLocal(v.x, v.y);
    setInVentId(v.id);
    if (role === 'engineer') {
      setVentDwellLeft(ENGINEER_VENT_MAX_SEC);
    }
    setSabotageMenuOpen(false);
  }, []);

  const handleJumpVent = useCallback((ventId: string) => {
    const v = getVentById(ventId);
    if (!v) return;
    schoolAudio.playVent();
    schoolRendererRef.current?.teleportLocal(v.x, v.y);
    setInVentId(v.id);
  }, []);

  const handleTriggerSabotage = useCallback(
    (sabId: SabotageId, wing?: 'north' | 'mid' | 'south') => {
      const cur = syncRef.current;
      if (cur.screen !== 'playing' || localRoleRef.current !== 'prankster') return;
      if (cur.sabotage || sabotageCdRef.current > 0) return;
      schoolAudio.unlock();
      schoolAudio.playSabotage();
      setSabotageMenuOpen(false);
      setSabotageCooldown(SABOTAGE_COOLDOWN_SEC);
      const net = netRef.current;
      if (net && !net.isHost && !net.isSolo) {
        net.sendToHost({ type: 'action_sabotage', sabotageId: sabId, wing });
      } else {
        commitAndBroadcast({ ...cur, sabotage: createSabotageState(sabId, Date.now(), wing) });
      }
    },
    [commitAndBroadcast]
  );

  const performRealPhotoCapture = useCallback(
    (isDebug = false): PhotoEvidence | null => {
      const cur = syncRef.current;
      const renderer = schoolRendererRef.current;
      if (!renderer) return null;

      const cap: CapturedEvidenceResult = renderer.captureEvidencePhoto();
      schoolAudio.unlock();
      schoolAudio.playCameraShutter();
      renderer.triggerCameraFlash();

      photoCounterRef.current += 1;
      const me = cur.players.find((p) => p.id === localPlayerIdRef.current);
      const ph: PhotoEvidence = {
        id: `ph_${Date.now()}_${photoCounterRef.current}_${Math.random().toString(36).slice(2, 5)}`,
        photoIndex: photoCounterRef.current,
        photographerId: localPlayerIdRef.current,
        photographerName: me?.name ?? '新聞部',
        roomName: cap.roomName,
        timestamp: Date.now(),
        elapsedSec: Math.max(0, Math.floor((Date.now() - matchStartMsRef.current) / 1000)),
        width: cap.width,
        height: cap.height,
        sizeBytes: cap.sizeBytes,
        subjects: cap.subjects,
        shared: false,
        dataUrl: cap.dataUrl,
      };

      storePhoto(ph);

      // Keep max 3 shots in Newspaper Camera Roll (replace oldest if full)
      const nextRoll = [...photosRef.current, ph].slice(-3);
      photosRef.current = nextRoll;
      setPhotos(nextRoll);

      // Send safely to host via PeerJS chunking in multiplayer
      const net = netRef.current;
      if (net && !net.isHost && !net.isSolo) {
        net.sendPhotoChunkedToHost(ph);
      }

      if (isDebug) {
        setLightboxPhoto(ph);
      } else {
        showPhotoToast(ph);
      }
      return ph;
    },
    [showPhotoToast, storePhoto]
  );

  const handleTakePhoto = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing' || localRoleRef.current !== 'newspaper') return;
    if (photoChargesRef.current <= 0 || photoCdRef.current > 0 || isActionDisabledByComms(cur.sabotage)) {
      return;
    }
    setPhotoCharges((c) => Math.max(0, c - 1));
    setPhotoCooldown(PHOTO_COOLDOWN_SEC);
    performRealPhotoCapture(false);
  }, [performRealPhotoCapture]);

  const handleDeletePhoto = useCallback((photoId: string) => {
    schoolAudio.playTap();
    const next = photosRef.current.filter((p) => p.id !== photoId);
    photosRef.current = next;
    setPhotos(next);
    setPhotoCharges((c) => Math.min(3, c + 1));
    if (lightboxPhotoRef.current?.id === photoId) {
      setLightboxPhoto(null);
    }
  }, []);

  const handleDebugCapturePhoto = useCallback(() => {
    performRealPhotoCapture(true);
  }, [performRealPhotoCapture]);

  const handleDebugStartMeeting = useCallback(() => {
    const cur = syncRef.current;
    const me = cur.players.find((p) => p.id === localPlayerIdRef.current);
    if (!me) return;
    beginMeeting(cur, 'emergency', me);
  }, [beginMeeting]);

  const handleDebugSetMeeting5s = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'meeting' || !cur.meeting) {
      showToast('会議中に実行すると残時間を5秒に短縮できます。');
      return;
    }
    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      showToast('ホストのみ残時間短縮を実行できます。');
      return;
    }
    const now = Date.now();
    commitAndBroadcast({
      ...cur,
      meeting: {
        ...cur.meeting,
        timerSec: 5,
        phaseEndAt: now + 5000,
        phaseTotalSec: Math.max(5, cur.meeting.phaseTotalSec),
      },
    });
    showToast('現在のフェーズの残時間を5秒に設定しました。');
  }, [commitAndBroadcast, showToast]);

  const handleToggleVitals = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing' || localRoleRef.current !== 'scientist') return;
    schoolAudio.unlock();
    if (vitalsOpenRef.current) {
      schoolAudio.playTap();
      setVitalsOpen(false);
      return;
    }
    if (isActionDisabledByComms(cur.sabotage)) {
      showToast('放送妨害中はバイタル端末が使えません。');
      return;
    }
    if (vitalsBatteryRef.current <= 0) {
      showToast('電池切れです。タスク完了で充電できます。');
      return;
    }
    schoolAudio.playSeerChime();
    setVitalsOpen(true);
  }, [showToast]);

  const handleCastVote = useCallback((targetId: string) => {
    schoolAudio.unlock();
    schoolAudio.playTap();
    const cur = syncRef.current;
    if (cur.screen !== 'meeting') return;
    const meId = localPlayerIdRef.current;
    const me = cur.players.find((p) => p.id === meId);
    if (!canAcceptMeetingVote(cur.meeting, me, Date.now())) return;

    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'vote_cast', targetId });
    } else {
      const mt = cur.meeting!;
      const nextVotes = { ...mt.votes, [meId]: targetId };
      const allDone = areAllLivingVotersDone(cur.players, nextVotes);
      commitAndBroadcast({
        ...cur,
        meeting: {
          ...mt,
          votes: nextVotes,
          earlyFinishAt: allDone && !mt.earlyFinishAt ? Date.now() + 800 : mt.earlyFinishAt,
        },
      });
    }
  }, [commitAndBroadcast]);

  const handleSwitchSoloRole = useCallback((role: RoleId) => {
    if (!syncRef.current.isSolo) return;
    schoolAudio.playTap();
    setLocalRole(role);
    localRoleRef.current = role;
    setInVentId(null);
    setVentDwellLeft(null);
    setVentCooldown(0);
    setVitalsOpen(false);
    setVitalsBattery(SCIENTIST_VITALS_MAX_SEC);
    setSabotageMenuOpen(false);
    setKillCooldown(0);
    setSabotageCooldown(0);
    setPhotoCooldown(0);
    setRolesMap((prev) => {
      const next = { ...prev, [localPlayerIdRef.current]: role };
      rolesMapRef.current = next;
      return next;
    });
    showToast(`試遊モード：役職を「${roleDisplayName(role)}」に切替`);
  }, [showToast]);

  const handleOpenNearestTask = useCallback(() => {
    const cur = syncRef.current;
    if (cur.screen !== 'playing' || isActionDisabledByComms(cur.sabotage)) return;
    const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
    const near = ctx?.nearestTask;
    if (!near) return;
    const entry = myTasksRef.current.find((t) => t.taskId === near.taskId);
    schoolAudio.unlock();
    schoolAudio.playTap();
    setActiveTaskModal({
      taskId: near.taskId,
      stage: near.stage,
      isCommon: entry?.isCommon ?? false,
    });
  }, []);

  const handleTaskComplete = useCallback(
    (taskId: string, stage: 'main' | 'pickup' | 'deliver') => {
      setActiveTaskModal(null);
      const cur = syncRef.current;
      const myId = localPlayerIdRef.current;
      const net = netRef.current;

      if (stage === 'pickup') {
        const nextList = myTasksRef.current.map((t) =>
          t.taskId === taskId ? { ...t, stage: 'carrying' as const } : t
        );
        myTasksRef.current = nextList;
        setMyTasks(nextList);
        showToast('荷物を受け取りました！矢印の配達先へ運びましょう（速度92%）');

        if (net && !net.isHost && !net.isSolo) {
          net.sendToHost({ type: 'task_step_complete', taskId, stage: 'carrying' });
        } else {
          commitAndBroadcast({
            ...cur,
            players: cur.players.map((p) =>
              p.id === myId ? { ...p, carryingTaskId: taskId } : p
            ),
          });
        }
        return;
      }

      const prevEntry = myTasksRef.current.find((t) => t.taskId === taskId);
      const wasAlreadyDone = prevEntry?.stage === 'done';
      const nextList = myTasksRef.current.map((t) =>
        t.taskId === taskId ? { ...t, stage: 'done' as const } : t
      );
      myTasksRef.current = nextList;
      setMyTasks(nextList);
      if (localRoleRef.current === 'scientist') {
        setVitalsBattery((b) => Math.min(SCIENTIST_VITALS_MAX_SEC, b + 6));
      }
      showToast(stage === 'deliver' ? '配達完了！タスクが進みました' : 'タスク完了！');

      if (net && !net.isHost && !net.isSolo) {
        if (!wasAlreadyDone) {
          net.sendToHost({ type: 'task_step_complete', taskId, stage: 'done' });
        }
      } else {
        const nextPlayers = cur.players.map((p) =>
          p.id === myId && p.carryingTaskId === taskId
            ? { ...p, carryingTaskId: null }
            : p
        );
        const nextState: PublicSyncState = {
          ...cur,
          players: nextPlayers,
          tasksCompleted: wasAlreadyDone ? cur.tasksCompleted : cur.tasksCompleted + 1,
        };
        const win = evaluateWinCondition(
          nextPlayers,
          rolesMapRef.current,
          nextState.sabotage,
          nextState.tasksCompleted,
          nextState.tasksTotal
        );
        if (win) {
          finalizeGameOver(nextState, win);
        } else {
          commitAndBroadcast(nextState);
        }
      }
    },
    [commitAndBroadcast, finalizeGameOver, showToast]
  );

  const handleDebugLaunchTask = useCallback(
    (taskId: string, stage: 'main' | 'pickup' | 'deliver') => {
      const def = getTaskById(taskId);
      if (!def) return;
      schoolAudio.unlock();
      schoolAudio.playTap();
      setActiveTaskModal({
        taskId,
        stage,
        isCommon: def.scope === 'common',
      });
    },
    []
  );

  const handleDebugTeleportCarry = useCallback((target: 'pickup' | 'deliver', taskId?: string) => {
    const cur = syncRef.current;
    const myId = localPlayerIdRef.current;
    const me = cur.players.find((p) => p.id === myId);
    const chosenId = taskId ?? me?.carryingTaskId ?? 'cmn_carry_prints';
    const def = getTaskById(chosenId);
    if (!def) return;
    const zone = target === 'pickup' ? def.startZones[0] : def.targetZones?.[0];
    if (!zone) return;
    schoolRendererRef.current?.teleportLocal(zone.x, zone.y);
    showToast(`${zone.label}へ移動しました`);
  }, [showToast]);

  const handleDebugToggleCarry = useCallback(() => {
    const cur = syncRef.current;
    const myId = localPlayerIdRef.current;
    const me = cur.players.find((p) => p.id === myId);
    const cycle: Array<string | null> = ['cmn_carry_prints', 'cmn_carry_firstaid', 'cmn_carry_broom', null];
    const idx = cycle.indexOf(me?.carryingTaskId ?? null);
    const nextCarry = cycle[(idx + 1) % cycle.length];
    const nextTasks = myTasksRef.current.map((t) =>
      t.taskId === nextCarry
        ? { ...t, stage: 'carrying' as const }
        : t.taskId === me?.carryingTaskId
        ? { ...t, stage: 'todo' as const }
        : t
    );
    myTasksRef.current = nextTasks;
    setMyTasks(nextTasks);

    const net = netRef.current;
    if (net && !net.isHost && !net.isSolo) {
      net.sendToHost({ type: 'carrying_update', carryingTaskId: nextCarry });
    } else {
      commitAndBroadcast({
        ...cur,
        players: cur.players.map((p) =>
          p.id === myId ? { ...p, carryingTaskId: nextCarry } : p
        ),
      });
    }
    const label = nextCarry ? getTaskById(nextCarry)?.shortLabel ?? nextCarry : 'OFF';
    showToast(`デバッグ：手持ち運搬 → ${label}`);
  }, [commitAndBroadcast, showToast]);

  useEffect(() => {
    actionsRef.current = {
      kill: handleKill,
      report: handleReport,
      emergencyOrRepair: () => {
        const ctx = schoolRendererRef.current?.getActionContext() ?? lastActionCtxRef.current;
        if (ctx?.nearestPanelSabotageId && syncRef.current.sabotage?.id === ctx.nearestPanelSabotageId) {
          handleRepair();
        } else if (ctx?.nearestTask && !isActionDisabledByComms(syncRef.current.sabotage)) {
          handleOpenNearestTask();
        } else {
          handleEmergency();
        }
      },
      vent: handleToggleVent,
      ability: () => {
        if (localRoleRef.current === 'newspaper') handleTakePhoto();
        else if (localRoleRef.current === 'scientist') handleToggleVitals();
      },
      sabotageToggle: () => {
        if (localRoleRef.current === 'prankster') setSabotageMenuOpen((v) => !v);
      },
    };
  }, [handleEmergency, handleKill, handleOpenNearestTask, handleRepair, handleReport, handleTakePhoto, handleToggleVent, handleToggleVitals]);

  const handleLeave = useCallback(() => {
    schoolAudio.playTap();
    clearCountdownTimer();
    if (botReplyTimerRef.current !== null) window.clearTimeout(botReplyTimerRef.current);
    netRef.current?.notifyClosingAndDestroy();
    keysPressedRef.current.clear();
    joystickVecRef.current = { x: 0, y: 0 };
    setEditingBoard(false);
    setCustomizerOpen(false);
    setMapExpanded(false);
    setShowRoleBanner(false);
    setInVentId(null);
    setSabotageMenuOpen(false);
    setHostLost(false);
    setTitleError(null);
    const fresh = createInitialState();
    syncRef.current = fresh;
    setSyncState(fresh);
  }, [clearCountdownTimer]);

  const handleReturnToLobby = useCallback(() => {
    schoolAudio.playTap();
    setMapExpanded(false);
    setShowRoleBanner(false);
    setCustomizerOpen(false);
    setInVentId(null);
    setSabotageMenuOpen(false);
    setActiveTaskModal(null);
    setMyTasks([]);
    keysPressedRef.current.clear();
    joystickVecRef.current = { x: 0, y: 0 };
    const cur = syncRef.current;
    const resetPlayers = layoutPlayersInLobby(
      cur.players.map((p) => ({
        ...p,
        editingBoard: false,
        moving: false,
        alive: true,
        carryingTaskId: null,
      })),
      false
    );
    commitAndBroadcast({
      ...cur,
      screen: 'lobby',
      countdown: null,
      bodies: [],
      sabotage: null,
      meeting: null,
      gameOver: null,
      players: resetPlayers,
    });
  }, [commitAndBroadcast]);

  const handleMeetingChat = useCallback(
    (rawText: string, ghostOnly?: boolean) => {
      const clean = rawText.trim().slice(0, 80);
      if (!clean) return;
      schoolAudio.unlock();
      schoolAudio.playTap();
      const net = netRef.current;
      if (!net) return;
      if (!net.isHost && !net.isSolo) {
        net.sendToHost({ type: 'chat_send', text: clean, ghostOnly });
        return;
      }
      const cur = syncRef.current;
      const me = cur.players.find((p) => p.id === localPlayerIdRef.current);
      if (!me) return;
      const isGhostMsg = !me.alive || Boolean(ghostOnly);
      const msg: ChatMessage = {
        id: makeMessageId(),
        senderId: me.id,
        senderName: me.name,
        senderColor: me.appearance.color,
        text: clean,
        timestamp: Date.now(),
        ghostOnly: isGhostMsg,
      };
      if (!isGhostMsg && cur.isSolo && cur.meeting?.phase === 'discussion') {
        const roomNames = SCHOOL_ROOMS.map((r) => r.name);
        const peerList = cur.players.map((p) => ({ id: p.id, name: p.name }));
        for (const bot of cur.players) {
          if (!bot.isBot || !bot.alive) continue;
          const mem = meetingBotMemoriesRef.current[bot.id] ?? createBotMemory(bot.id);
          meetingBotMemoriesRef.current[bot.id] = mem;
          recordBotHeardChat(mem, me.id, me.name, clean, peerList, roomNames);
        }
        meetingPendingReplyToPlayerRef.current = true;
      }
      commitAndBroadcast({ ...cur, chat: [...cur.chat, msg].slice(-60) });
    },
    [commitAndBroadcast]
  );

  const isHost = netRef.current?.isHost ?? syncState.isSolo;
  const localPlayer = syncState.players.find((p) => p.id === localPlayerId);
  const localAlive = localPlayer?.alive ?? true;
  const isInWorld =
    syncState.screen === 'playing' || syncState.screen === 'meeting' || syncState.screen === 'gameover';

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
      ) : isInWorld ? (
        <div className="relative h-full w-full overflow-hidden">
          <canvas
            ref={schoolCanvasRef}
            className="block h-full w-full"
            aria-label="放課後の校舎マップ"
          />
          <div className="film-vignette pointer-events-none absolute inset-0" />

          {syncState.screen === 'playing' && (
            <>
              <PlayingHUD
                roomName={currentRoomName}
                localRole={localRole}
                localAlive={localAlive}
                isSolo={syncState.isSolo}
                muted={muted}
                isTouchMode={isTouchMode}
                hasMoved={hasMoved}
                mapExpanded={mapExpanded}
                showRoleBanner={showRoleBanner}
                sabotage={syncState.sabotage}
                sabotageMenuOpen={sabotageMenuOpen}
                taskBarMode={syncState.rules.taskBarMode}
                tasksCompleted={syncState.tasksCompleted}
                tasksTotal={syncState.tasksTotal}
                myTasks={myTasks}
                carryingTaskId={localPlayer?.carryingTaskId ?? null}
                carrySway={carrySway}
                actions={actionState}
                latestPhotos={photos}
                photoToast={photoToast}
                vitalsEntries={syncState.players.map((p): VitalsEntry => {
                  const hasUnreported = syncState.bodies.some((b) => !b.reported && b.victimId === p.id);
                  return {
                    id: p.id,
                    name: p.name,
                    color: p.appearance.color,
                    status: p.alive ? 'ok' : hasUnreported ? 'trapped' : 'absent',
                  };
                })}
                vitalsOpen={vitalsOpen}
                vitalsBattery={vitalsBattery}
                vitalsMaxBattery={SCIENTIST_VITALS_MAX_SEC}
                getTelemetry={getMinimapTelemetry}
                onToggleMap={() => {
                  schoolAudio.playTap();
                  setMapExpanded((v) => !v);
                }}
                onToggleMute={handleToggleMute}
                onOpenCustomizer={() => {
                  schoolAudio.unlock();
                  schoolAudio.playTap();
                  setMapExpanded(false);
                  setCustomizerOpen(true);
                }}
                onReturnLobby={handleReturnToLobby}
                onKill={handleKill}
                onReport={handleReport}
                onEmergency={handleEmergency}
                onRepair={handleRepair}
                onOpenTask={handleOpenNearestTask}
                onToggleVent={handleToggleVent}
                onJumpVent={handleJumpVent}
                onToggleSabotageMenu={() => {
                  schoolAudio.playTap();
                  setSabotageMenuOpen((v) => !v);
                }}
                onTriggerSabotage={handleTriggerSabotage}
                onTakePhoto={handleTakePhoto}
                onOpenCameraRoll={() => {
                  schoolAudio.playTap();
                  setCameraRollOpen(true);
                }}
                onInspectPhoto={(ph) => {
                  schoolAudio.playTap();
                  setPhotoToast(null);
                  setLightboxPhoto(ph);
                }}
                onToggleVitals={handleToggleVitals}
                onSwitchSoloRole={syncState.isSolo ? handleSwitchSoloRole : undefined}
                onDebugCapturePhoto={handleDebugCapturePhoto}
                onDebugStartMeeting={isHost ? handleDebugStartMeeting : undefined}
                onDebugSetMeeting5s={isHost ? handleDebugSetMeeting5s : undefined}
                onDebugLaunchTask={handleDebugLaunchTask}
                onDebugTeleportCarry={handleDebugTeleportCarry}
                onDebugToggleCarry={handleDebugToggleCarry}
              />

              <MobileControls
                visible={isTouchMode && !customizerOpen && !mapExpanded && !cameraRollOpen && !lightboxPhoto && !activeTaskModal && !inVentId}
                onMoveVector={handleJoystickMove}
              />

              {activeTaskModal && (() => {
                const taskDef = getTaskById(activeTaskModal.taskId);
                if (!taskDef) return null;
                return (
                  <TaskModal
                    task={taskDef}
                    mapId={syncState.rules.mapId}
                    stage={activeTaskModal.stage}
                    isCommon={activeTaskModal.isCommon}
                    playerName={localPlayer?.name ?? 'あかね'}
                    playerAppearance={myAppearance}
                    onComplete={handleTaskComplete}
                    onCancel={() => setActiveTaskModal(null)}
                  />
                );
              })()}

              {customizerOpen && (
                <CharacterCustomizer
                  appearance={myAppearance}
                  playerName={localPlayer?.name ?? 'あかね'}
                  onChange={handleAppearanceChange}
                  onClose={() => setCustomizerOpen(false)}
                />
              )}

              {cameraRollOpen && (
                <CameraRollModal
                  photos={photos}
                  maxPhotos={3}
                  onSelectPhoto={(ph) => setLightboxPhoto(ph)}
                  onDeletePhoto={handleDeletePhoto}
                  onClose={() => setCameraRollOpen(false)}
                />
              )}
            </>
          )}

          {syncState.screen === 'meeting' && syncState.meeting && (
            <MeetingOverlay
              meeting={syncState.meeting}
              players={syncState.players}
              localPlayerId={localPlayerId}
              localAlive={localAlive}
              anonymousVotes={syncState.rules.anonymousVotes}
              taskBarMode={syncState.rules.taskBarMode}
              tasksCompleted={syncState.tasksCompleted}
              tasksTotal={syncState.tasksTotal}
              chat={syncState.chat}
              photoStore={photoStore}
              onOpenPhoto={(ph) => {
                schoolAudio.playTap();
                setLightboxPhoto(ph);
              }}
              onCastVote={handleCastVote}
              onSendChat={handleMeetingChat}
              onDebugSetMeeting5s={isHost ? handleDebugSetMeeting5s : undefined}
              geminiNotice={geminiNotice}
            />
          )}

          {syncState.screen === 'gameover' && syncState.gameOver && (
            <GameOverOverlay
              result={syncState.gameOver}
              players={syncState.players}
              isHost={isHost}
              photoStore={photoStore}
              onOpenPhoto={(ph) => {
                schoolAudio.playTap();
                setLightboxPhoto(ph);
              }}
              onPlayAgain={() => {
                schoolAudio.playSchoolChime(true);
                launchIntoSchoolWorld(syncRef.current);
              }}
              onReturnLobby={handleReturnToLobby}
            />
          )}

          {lightboxPhoto && (
            <PhotoLightbox
              photo={lightboxPhoto}
              meetingRemainingSec={
                syncState.screen === 'meeting' && syncState.meeting
                  ? remainingSecFromEnd(syncState.meeting.phaseEndAt, meetingTickNow)
                  : null
              }
              meetingPhaseLabel={
                syncState.screen === 'meeting' && syncState.meeting
                  ? syncState.meeting.phase === 'discussion'
                    ? '討論残り'
                    : syncState.meeting.phase === 'voting'
                    ? '投票残り'
                    : '会議中'
                  : null
              }
              onClose={() => setLightboxPhoto(null)}
            />
          )}
        </div>
      ) : (
        <div className="relative h-full w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            aria-label="放課後の教室ロビー"
          />
          <div className="film-vignette pointer-events-none absolute inset-0" />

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
            customizerOpen={customizerOpen}
            isTouchMode={isTouchMode}
            hasMoved={hasMoved}
            onToggleMute={handleToggleMute}
            onToggleEditBoard={handleToggleEditBoard}
            onOpenCustomizer={() => {
              schoolAudio.unlock();
              schoolAudio.playTap();
              setEditingBoard(false);
              setCustomizerOpen(true);
            }}
            onUpdateRules={handleUpdateRules}
            onStartCountdown={handleStartCountdown}
            onCancelCountdown={handleCancelCountdown}
            onQuickEnterSchool={handleQuickEnterSchool}
            onSendChat={handleSendChat}
            onLeave={handleLeave}
          />

          {/* Auto-switching virtual analog joystick for touch/mobile players */}
          <MobileControls
            visible={
              isTouchMode && !editingBoard && !customizerOpen && syncState.countdown === null
            }
            onMoveVector={handleJoystickMove}
          />

          {/* Real-time standing school mirror customizer */}
          {customizerOpen && (
            <CharacterCustomizer
              appearance={myAppearance}
              playerName={localPlayer?.name ?? 'あかね'}
              onChange={handleAppearanceChange}
              onClose={() => setCustomizerOpen(false)}
            />
          )}
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed bottom-28 sm:bottom-24 left-1/2 -translate-x-1/2 z-50 glass-panel rounded-lg px-4 py-2 text-xs text-[#f5ce52] shadow-lg anim-enter max-w-[calc(100vw-32px)] text-center">
          {toast}
        </div>
      )}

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
