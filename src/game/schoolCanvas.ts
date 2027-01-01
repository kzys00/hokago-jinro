import {
  BodyEvidence,
  BotSyncEntry,
  CarryVisualId,
  LobbyRules,
  PlayerState,
  PlayerTaskProgress,
  RoleId,
  SabotageId,
  SabotageState,
  TaskZone,
} from './types';
import { getEligibleTasksForMap, getTaskById } from './taskRegistry';
import { REAGENT_SLOW_SPEED_MUL, ReagentSwayState, stepReagentSway } from './map2TasksLogic';
import { schoolAudio } from './audio';
import { PALETTE } from './palette';
import { CachedPatterns, buildCachedPatterns } from './textures';
import { drawStudentCharacter } from './characterRenderer';
import {
  BOT_VISION_RADIUS_BLACKOUT,
  BOT_VISION_RADIUS_NORMAL,
  BotMemory,
  ObservedActor,
  createBotMemory,
  decayBotSuspicions,
  recordBotObservation,
} from './botPerception';
import {
  BASE_MOVE_SPEED,
  KinematicState,
  MovementVector,
  PLAYER_HIT_RADIUS,
  RectCollider,
  stepMovement,
} from './movement';
import {
  COURTYARD_CENTER,
  LOCKABLE_DOORS,
  OccluderSegment,
  RoomFloorType,
  SABOTAGE_PANELS,
  SCHOOL_BOUNDS,
  SCHOOL_COLLIDERS,
  SCHOOL_PROPS,
  SCHOOL_ROOMS,
  SCHOOL_VENTS,
  SCHOOL_VISION_SEGMENTS,
  SCHOOL_WALLS,
  SCHOOL_WALL_FACE_H,
  SCHOOL_WAYPOINTS,
  SCHOOL_WORLD_H,
  SCHOOL_WORLD_W,
  SchoolProp,
  SchoolRoomDef,
  getRoomAt,
} from './schoolMap';
import { GridPoint, NavGrid, buildNavGrid, findPathAStar } from './pathfinding';
import { computeVisibilityPolygon, isTargetVisible } from './visibility';
import { CPU_PERSONALITIES } from './rules';
import {
  findNearestBody,
  findNearestSabotagePanel,
  findNearestTarget,
  findNearestVent,
  getLinkedVents,
  isNearEmergencyBell,
  killRangePx,
} from './gameLogic';

export interface SchoolCanvasSnapshot {
  rules: LobbyRules;
  players: PlayerState[];
  localPlayerId: string;
  localRole: RoleId;
  allies: string[];
  roles?: Record<string, RoleId>;
  bodies: BodyEvidence[];
  sabotage: SabotageState | null;
  inVentId: string | null;
  pausedInput?: boolean;
  isSolo: boolean;
  isHostAuthority?: boolean;
  taskAssignments?: PlayerTaskProgress[];
}

export interface LiveActionContext {
  x: number;
  y: number;
  roomId: string;
  roomName: string;
  nearestKillTarget: PlayerState | null;
  nearestBody: BodyEvidence | null;
  nearestVentId: string | null;
  nearestPanelSabotageId: 'blackout' | 'bell_alarm' | 'comms' | null;
  nearestTask: { taskId: string; stage: 'pickup' | 'deliver' | 'main'; zone: TaskZone } | null;
  nearBell: boolean;
  visibleSubjects: Array<{ id: string; name: string; color: string; isBody: boolean }>;
  botPositions: Record<string, { x: number; y: number }>;
}

export interface CapturedEvidenceResult {
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  roomId: string;
  roomName: string;
  subjects: Array<{ id: string; name: string; color: string; isBody: boolean }>;
}

export interface SchoolCanvasCallbacks {
  getMoveInput?: () => MovementVector;
  onLocalMove?: (state: {
    x: number;
    y: number;
    facing: number;
    moving: boolean;
    editingBoard: boolean;
    carryingTaskId?: string | null;
  }) => void;
  onRoomChange?: (room: SchoolRoomDef) => void;
  onBotKill?: (killerId: string, victimId: string, x: number, y: number, roomId: string, roomName: string) => void;
  onBotReport?: (reporterId: string, bodyId: string) => void;
  onBotSabotage?: (sabotageId: SabotageId) => void;
  onBotRepair?: (botId: string, sabotageId: SabotageId) => void;
  onBotPhoto?: (photographerId: string, capture: CapturedEvidenceResult) => void;
  onCarrySwayChange?: (state: { active: boolean; pct: number; slowed: boolean }) => void;
  onHostBotsSync?: (bots: BotSyncEntry[]) => void;
}

export interface MinimapTaskMarker {
  taskId: string;
  label: string;
  x: number;
  y: number;
  stage: 'pickup' | 'deliver' | 'main';
  isCommon: boolean;
}

export interface MinimapCarryRoute {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  label: string;
  stage: 'pickup' | 'deliver';
}

export interface LiveMinimapTelemetry {
  x: number;
  y: number;
  facing: number;
  color: string;
  visionRadius: number;
  activeTasks: MinimapTaskMarker[];
  activeCarryRoutes: MinimapCarryRoute[];
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  phase: number;
}

interface StepPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

interface BotAgent {
  id: string;
  kin: KinematicState;
  path: GridPoint[];
  pathIdx: number;
  waitTimer: number;
  speedMul: number;
  behavior: 'task_rush' | 'patrol' | 'buddy' | 'solo';
  targetRoomId: string;
  stuckTimer: number;
  lastCheckX: number;
  lastCheckY: number;
  walkPhaseSeed: number;
  /** Role-fulfilling AI state */
  carryingTaskId: string | null;
  activeTaskId: string | null;
  taskStage: 'pickup' | 'deliver' | 'main' | null;
  ventCooldown: number;
  escapeAfterKill: boolean;
  repairTargetSabotageId: 'blackout' | 'bell_alarm' | 'comms' | null;
  repairTimer: number;
}

interface SmoothPeer {
  x: number;
  y: number;
  facing: number;
  moving: boolean;
  walkPhase: number;
}

/**
 * Flagship 3x-scale 2.5D Japanese school campus renderer.
 * Features:
 * - Offscreen-cached textured rooms, 2.5D wall faces & signage (60fps effortless)
 * - Diagonal late-afternoon sunset light shafts & ambient dust motes
 * - Full Y-sorting across all multi-seat props and characters
 * - Crisp 2D raycast visibility shadow polygon with line-of-sight character culling
 * - Smooth Grid A* roaming CPUs with doorway clearance & anti-stuck watchdog
 */
export class SchoolWorldRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private patterns: CachedPatterns;
  private staticWorldCanvas: HTMLCanvasElement;
  private sunsetLayerCanvas: HTMLCanvasElement;
  private visionCanvas: HTMLCanvasElement;
  private visionCtx: CanvasRenderingContext2D;
  private navGrid: NavGrid;

  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private width = 1440;
  private height = 900;
  private dpr = 1;
  private camX = COURTYARD_CENTER.x;
  private camY = COURTYARD_CENTER.y;
  private camZoom = 1;

  private dust: DustMote[] = [];
  private puffs: StepPuff[] = [];
  private stepAccum = 0;

  private snap: SchoolCanvasSnapshot;
  private callbacks: SchoolCanvasCallbacks;
  private resizeObs: ResizeObserver;
  private onVisibilityChange: () => void;

  private localKin: KinematicState;
  private currentRoomId = 'courtyard';
  private bots = new Map<string, BotAgent>();
  private remoteSmooth = new Map<string, SmoothPeer>();
  private lastNotifyMs = 0;
  private cameraFlashAlpha = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private botKillTimers = new Map<string, number>();
  private botSabotageTimer = 24;
  private botReportCooldown = 0;
  private botPhotoCooldown = 14;
  private botPhotoCount = 0;
  private botMemories = new Map<string, BotMemory>();
  private botObserveTimer = 0;
  private remoteBotTargets = new Map<string, BotSyncEntry>();
  private lastBotsSyncMs = 0;
  private reagentSway: ReagentSwayState = { pct: 0, slowTimerSec: 0, warned: false };
  private lastSwayReportMs = 0;
  private swayWasActive = false;

  constructor(
    canvas: HTMLCanvasElement,
    initial: SchoolCanvasSnapshot,
    callbacks: SchoolCanvasCallbacks = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.snap = initial;
    this.callbacks = callbacks;

    this.visionCanvas = document.createElement('canvas');
    const vCtx = this.visionCanvas.getContext('2d');
    if (!vCtx) throw new Error('Vision Canvas 2D context unavailable');
    this.visionCtx = vCtx;

    this.patterns = buildCachedPatterns(ctx);
    this.navGrid = buildNavGrid(SCHOOL_COLLIDERS, 40, SCHOOL_WORLD_W, SCHOOL_WORLD_H, PLAYER_HIT_RADIUS + 2);
    this.staticWorldCanvas = this.bakeStaticWorld();
    this.sunsetLayerCanvas = this.bakeSunsetLayer();

    const localPlayer = initial.players.find((p) => p.id === initial.localPlayerId);
    this.localKin = {
      x: localPlayer?.x ?? COURTYARD_CENTER.x,
      y: localPlayer?.y ?? COURTYARD_CENTER.y + 96,
      vx: 0,
      vy: 0,
      facing: localPlayer?.facing ?? 1,
      moving: false,
      speedRatio: 0,
      walkPhase: 0,
    };
    this.camX = this.localKin.x;
    this.camY = this.localKin.y;

    const startRoom = getRoomAt(this.localKin.x, this.localKin.y);
    this.currentRoomId = startRoom.id;
    this.callbacks.onRoomChange?.(startRoom);

    this.syncBots(initial.players);

    const isMobilePerf =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches);
    const dustCount = isMobilePerf ? 22 : 42;
    for (let i = 0; i < dustCount; i++) {
      this.dust.push({
        x: Math.random() * 1440,
        y: Math.random() * 900,
        vx: 10 + Math.random() * 16,
        vy: -3 + Math.random() * 7,
        r: 1.2 + Math.random() * 2.1,
        a: 0.16 + Math.random() * 0.34,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.handleResize();
    this.resizeObs = new ResizeObserver(() => this.handleResize());
    if (canvas.parentElement) this.resizeObs.observe(canvas.parentElement);

    this.onVisibilityChange = () => {
      if (!document.hidden) {
        this.lastTs = performance.now();
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  public updateSnapshot(next: SchoolCanvasSnapshot) {
    this.snap = next;
    this.syncBots(next.players);
  }

  public getVisionRadius(): number {
    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const localAlive = localPlayer?.alive ?? true;
    // Ghosts see brightly across the whole campus ignoring blackout.
    if (!localAlive) return 960;
    const mult =
      this.snap.localRole === 'prankster'
        ? this.snap.rules.pranksterVision
        : this.snap.rules.studentVision;
    const base = Math.round(410 * Math.max(0.5, Math.min(1.5, mult)));
    if (this.snap.sabotage?.id === 'blackout' && this.snap.localRole !== 'prankster') {
      return Math.round(base * 0.42);
    }
    return base;
  }

  public triggerCameraFlash() {
    this.cameraFlashAlpha = 0.85;
  }

  public triggerScreenShake(mag = 7, duration = 0.22) {
    this.shakeMag = mag;
    this.shakeTimer = duration;
  }

  /**
   * Capture a pure world-only 800x450 JPEG evidence screenshot (NO HUD/UI overlays, NO flash).
   * Strictly enforces line-of-sight shadow culling and ghost hiding from the photographer's POV.
   */
  public captureEvidencePhoto(customPov?: {
    x: number;
    y: number;
    playerId: string;
    role: RoleId;
    alive: boolean;
  }): CapturedEvidenceResult {
    const lp = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const povX = customPov ? customPov.x : this.localKin.x;
    const povY = customPov ? customPov.y : this.localKin.y;
    const povId = customPov ? customPov.playerId : this.snap.localPlayerId;
    const povRole = customPov ? customPov.role : this.snap.localRole;
    const povAlive = customPov ? customPov.alive : lp?.alive ?? true;

    const TARGET_W = 800;
    const TARGET_H = 450;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = TARGET_W;
    outCanvas.height = TARGET_H;
    const outCtx = outCanvas.getContext('2d')!;

    const visionR = this.getVisionRadiusFor(povRole, povAlive);
    const zoom = 0.94;
    const halfW = TARGET_W / (2 * zoom);
    const halfH = TARGET_H / (2 * zoom);
    let camX = povX;
    let camY = povY - 14;
    if (halfW * 2 < SCHOOL_WORLD_W) {
      camX = Math.max(halfW, Math.min(SCHOOL_WORLD_W - halfW, camX));
    } else {
      camX = SCHOOL_WORLD_W / 2;
    }
    if (halfH * 2 < SCHOOL_WORLD_H) {
      camY = Math.max(halfH, Math.min(SCHOOL_WORLD_H - halfH, camY));
    } else {
      camY = SCHOOL_WORLD_H / 2;
    }

    // Dedicated shadow overlay buffer matching 800x450 exactly
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = TARGET_W;
    shadowCanvas.height = TARGET_H;
    const shadowCtx = shadowCanvas.getContext('2d')!;

    outCtx.fillStyle = PALETTE.shadowMidnight;
    outCtx.fillRect(0, 0, TARGET_W, TARGET_H);

    outCtx.save();
    outCtx.translate(TARGET_W / 2, TARGET_H / 2);
    outCtx.scale(zoom, zoom);
    outCtx.translate(-camX, -camY);

    outCtx.drawImage(this.staticWorldCanvas, 0, 0);
    this.drawFloorVents(outCtx, povRole, povX, povY);
    this.drawLockedDoors(outCtx);
    this.drawSabotagePanels(outCtx);
    this.drawYSortedWorld(outCtx, {
      camX,
      camY,
      zoom,
      viewW: TARGET_W,
      viewH: TARGET_H,
      povX,
      povY,
      povPlayerId: povId,
      povRole,
      povAlive,
      visionR,
      showHighlightRing: false,
    });
    outCtx.drawImage(this.sunsetLayerCanvas, 0, 0);
    outCtx.restore();

    // Dynamic raycast visibility shadow from photographer's exact position
    this.drawVisibilityShadowOverlay(outCtx, {
      shadowCanvas,
      shadowCtx,
      viewW: TARGET_W,
      viewH: TARGET_H,
      camX,
      camY,
      zoom,
      povX,
      povY,
      povRole,
      povAlive,
      visionR,
    });

    // Subtle film vignette frame for authentic newspaper photography look
    const vig = outCtx.createRadialGradient(
      TARGET_W / 2,
      TARGET_H / 2,
      TARGET_W * 0.28,
      TARGET_W / 2,
      TARGET_H / 2,
      TARGET_W * 0.62
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(18, 16, 22, 0.28)');
    outCtx.fillStyle = vig;
    outCtx.fillRect(0, 0, TARGET_W, TARGET_H);

    // Auto-compress JPEG quality to keep base64 safely within ~180KB for PeerJS stability
    const qualities = [0.76, 0.72, 0.64, 0.56, 0.48];
    let dataUrl = '';
    for (const q of qualities) {
      dataUrl = outCanvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= 180_000) break;
    }

    const room = getRoomAt(povX, povY);
    const segs = this.getEffectiveVisionSegments();
    const subjects: CapturedEvidenceResult['subjects'] = [];
    for (const p of this.snap.players) {
      if (p.id === povId || !p.alive) continue;
      const pos = this.getLivePlayerPosition(p);
      if (isTargetVisible(povX, povY - 16, pos.x, pos.y - 16, visionR * 0.98, segs)) {
        subjects.push({ id: p.id, name: p.name, color: p.appearance.color, isBody: false });
      }
    }
    for (const b of this.snap.bodies) {
      if (b.reported) continue;
      if (isTargetVisible(povX, povY - 16, b.x, b.y - 12, visionR * 0.98, segs)) {
        subjects.push({ id: b.victimId, name: b.victimName, color: b.victimColor, isBody: true });
      }
    }

    return {
      dataUrl,
      width: TARGET_W,
      height: TARGET_H,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
      roomId: room.id,
      roomName: room.name,
      subjects: subjects.slice(0, 8),
    };
  }

  private getVisionRadiusFor(role: RoleId, alive: boolean): number {
    if (!alive) return 960;
    const mult = role === 'prankster' ? this.snap.rules.pranksterVision : this.snap.rules.studentVision;
    const base = Math.round(410 * Math.max(0.5, Math.min(1.5, mult)));
    if (this.snap.sabotage?.id === 'blackout' && role !== 'prankster') {
      return Math.round(base * 0.42);
    }
    return base;
  }

  public teleportLocal(x: number, y: number) {
    this.localKin.x = x;
    this.localKin.y = y;
    this.localKin.vx = 0;
    this.localKin.vy = 0;
    this.camX = x;
    this.camY = y;
    const room = getRoomAt(x, y);
    if (room.id !== this.currentRoomId) {
      this.currentRoomId = room.id;
      this.callbacks.onRoomChange?.(room);
    }
  }

  /** Returns a snapshot clone of every CPU's private first-person LOS memory. */
  public getBotMemories(): Record<string, BotMemory> {
    const out: Record<string, BotMemory> = {};
    for (const [id, mem] of this.botMemories.entries()) {
      out[id] = {
        botId: mem.botId,
        currentRoomId: mem.currentRoomId,
        currentRoomName: mem.currentRoomName,
        recentRooms: mem.recentRooms.map((r) => ({ ...r })),
        sightings: mem.sightings.map((s) => ({ ...s })),
        bodiesSeen: mem.bodiesSeen.map((b) => ({
          ...b,
          witnessedNear: b.witnessedNear.map((w) => ({ ...w })),
        })),
        suspicions: Object.fromEntries(
          Object.entries(mem.suspicions).map(([k, v]) => [
            k,
            { playerId: v.playerId, score: v.score, reasons: [...v.reasons] },
          ])
        ),
        heardClaims: mem.heardClaims.map((c) => ({
          ...c,
          mentionedIds: [...c.mentionedIds],
        })),
      };
    }
    return out;
  }

  /** Softly decays old bot suspicions after a meeting finishes. */
  public decayBotMemoriesAfterMeeting() {
    for (const mem of this.botMemories.values()) {
      decayBotSuspicions(mem, 0.65);
    }
  }

  /** Clears all CPU observation memories at the start of a new match. */
  public resetBotMemories() {
    this.botMemories.clear();
    this.botObserveTimer = 0;
  }

  /** Applies lightweight host-authoritative bot positions on non-host room clients. */
  public applyRemoteBotsSync(bots: BotSyncEntry[]) {
    if (this.snap.isHostAuthority ?? this.snap.isSolo) return;
    for (const entry of bots) {
      this.remoteBotTargets.set(entry.id, entry);
    }
  }

  private getActiveLockedDoorIds(): Set<string> {
    if (this.snap.sabotage?.id !== 'door_lock' || !this.snap.sabotage.lockedDoorIds) {
      return new Set();
    }
    return new Set(this.snap.sabotage.lockedDoorIds);
  }

  private getEffectiveColliders(): RectCollider[] {
    const locked = this.getActiveLockedDoorIds();
    if (locked.size === 0) return SCHOOL_COLLIDERS;
    const doorColliders = LOCKABLE_DOORS.filter((d) => locked.has(d.id));
    return [...SCHOOL_COLLIDERS, ...doorColliders];
  }

  private getEffectiveVisionSegments(): OccluderSegment[] {
    const locked = this.getActiveLockedDoorIds();
    if (locked.size === 0) return SCHOOL_VISION_SEGMENTS;
    const extras: OccluderSegment[] = [];
    for (const d of LOCKABLE_DOORS) {
      if (!locked.has(d.id)) continue;
      extras.push(
        { ax: d.x, ay: d.y, bx: d.x + d.w, by: d.y },
        { ax: d.x, ay: d.y + d.h, bx: d.x + d.w, by: d.y + d.h }
      );
    }
    return [...SCHOOL_VISION_SEGMENTS, ...extras];
  }

  private getLivePlayerPosition(p: PlayerState): { x: number; y: number } {
    if (p.id === this.snap.localPlayerId) {
      return { x: this.localKin.x, y: this.localKin.y };
    }
    const bot = this.bots.get(p.id);
    if (bot) return { x: bot.kin.x, y: bot.kin.y };
    const smooth = this.remoteSmooth.get(p.id);
    if (smooth) return { x: smooth.x, y: smooth.y };
    return { x: p.x, y: p.y };
  }

  /** Instant action proximity context for buttons & keyboard shortcuts. */
  public getActionContext(): LiveActionContext {
    const x = this.localKin.x;
    const y = this.localKin.y;
    const room = getRoomAt(x, y);
    const livePlayers: PlayerState[] = this.snap.players.map((p) => {
      const pos = this.getLivePlayerPosition(p);
      return { ...p, x: pos.x, y: pos.y };
    });

    const allyExclude = new Set<string>(this.snap.allies);
    const killTarget =
      this.snap.localRole === 'prankster' && !this.snap.inVentId
        ? findNearestTarget(x, y, this.snap.localPlayerId, livePlayers, allyExclude, killRangePx(this.snap.rules.killRange))
        : null;
    const nearestBody = findNearestBody(x, y, this.snap.bodies);
    const nearestVent =
      this.snap.localRole === 'prankster' || this.snap.localRole === 'engineer'
        ? findNearestVent(x, y)
        : null;
    const nearestPanel = findNearestSabotagePanel(x, y, this.snap.sabotage);
    const nearBell = isNearEmergencyBell(x, y);

    const visionR = this.getVisionRadius();
    const segs = this.getEffectiveVisionSegments();
    const visibleSubjects: LiveActionContext['visibleSubjects'] = [];
    for (const p of livePlayers) {
      if (p.id === this.snap.localPlayerId || !p.alive) continue;
      if (isTargetVisible(x, y - 16, p.x, p.y - 16, Math.min(310, visionR), segs)) {
        visibleSubjects.push({ id: p.id, name: p.name, color: p.appearance.color, isBody: false });
      }
    }
    for (const b of this.snap.bodies) {
      if (b.reported) continue;
      if (isTargetVisible(x, y - 16, b.x, b.y - 12, Math.min(310, visionR), segs)) {
        visibleSubjects.push({ id: b.victimId, name: b.victimName, color: b.victimColor, isBody: true });
      }
    }

    const botPositions: Record<string, { x: number; y: number }> = {};
    for (const [id, bot] of this.bots.entries()) {
      botPositions[id] = { x: bot.kin.x, y: bot.kin.y };
    }

    const nearestTask = this.findNearestActiveTask(x, y);

    return {
      x,
      y,
      roomId: room.id,
      roomName: room.name,
      nearestKillTarget: killTarget,
      nearestBody,
      nearestVentId: nearestVent?.id ?? null,
      nearestPanelSabotageId: nearestPanel?.sabotageId ?? null,
      nearestTask,
      nearBell,
      visibleSubjects: visibleSubjects.slice(0, 6),
      botPositions,
    };
  }

  private getActiveTaskEntries(): Array<{
    taskId: string;
    label: string;
    stage: 'pickup' | 'deliver' | 'main';
    zone: TaskZone;
    isCommon: boolean;
  }> {
    const assignments = this.snap.taskAssignments ?? [];
    const out: Array<{
      taskId: string;
      label: string;
      stage: 'pickup' | 'deliver' | 'main';
      zone: TaskZone;
      isCommon: boolean;
    }> = [];
    for (const item of assignments) {
      if (item.stage === 'done') continue;
      const def = getTaskById(item.taskId);
      if (!def) continue;
      if (item.stage === 'carrying' && def.isCarry && def.targetZones?.[0]) {
        out.push({
          taskId: def.id,
          label: `${def.shortLabel}（配達）`,
          stage: 'deliver',
          zone: def.targetZones[0],
          isCommon: item.isCommon,
        });
      } else if (def.startZones[0]) {
        out.push({
          taskId: def.id,
          label: def.isCarry ? `${def.shortLabel}（受取）` : def.shortLabel,
          stage: def.isCarry ? 'pickup' : 'main',
          zone: def.startZones[0],
          isCommon: item.isCommon,
        });
      }
    }
    return out;
  }

  private findNearestActiveTask(
    x: number,
    y: number
  ): { taskId: string; stage: 'pickup' | 'deliver' | 'main'; zone: TaskZone } | null {
    const entries = this.getActiveTaskEntries();
    let best: { taskId: string; stage: 'pickup' | 'deliver' | 'main'; zone: TaskZone } | null = null;
    let bestDist = Infinity;
    for (const entry of entries) {
      const r = entry.zone.radius ?? 86;
      const d = Math.hypot(entry.zone.x - x, entry.zone.y - y);
      if (d <= r && d < bestDist) {
        bestDist = d;
        best = { taskId: entry.taskId, stage: entry.stage, zone: entry.zone };
      }
    }
    return best;
  }

  /** Zero-re-render telemetry accessor for the crisp 60fps minimap canvas. */
  public getLiveTelemetry(): LiveMinimapTelemetry {
    const lp = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const activeEntries = this.getActiveTaskEntries();
    const activeTasks: MinimapTaskMarker[] = activeEntries.map((e) => ({
      taskId: e.taskId,
      label: e.label,
      x: e.zone.x,
      y: e.zone.y,
      stage: e.stage,
      isCommon: e.isCommon,
    }));

    const activeCarryRoutes: MinimapCarryRoute[] = [];
    for (const item of this.snap.taskAssignments ?? []) {
      if (item.stage === 'done') continue;
      const def = getTaskById(item.taskId);
      if (!def || !def.isCarry || !def.startZones[0] || !def.targetZones?.[0]) continue;
      activeCarryRoutes.push({
        fromX: def.startZones[0].x,
        fromY: def.startZones[0].y,
        toX: def.targetZones[0].x,
        toY: def.targetZones[0].y,
        label: def.shortLabel,
        stage: item.stage === 'carrying' ? 'deliver' : 'pickup',
      });
    }

    return {
      x: this.localKin.x,
      y: this.localKin.y,
      facing: this.localKin.facing,
      color: lp?.appearance.color ?? PALETTE.chalkYellow,
      visionRadius: this.getVisionRadius(),
      activeTasks,
      activeCarryRoutes,
    };
  }

  /** Exposes current A* bot positions for diagnostic inspection if needed. */
  public getBotSnapshot(): Array<{ id: string; x: number; y: number; room: string }> {
    const out: Array<{ id: string; x: number; y: number; room: string }> = [];
    for (const bot of this.bots.values()) {
      out.push({ id: bot.id, x: bot.kin.x, y: bot.kin.y, room: bot.targetRoomId });
    }
    return out;
  }

  private syncBots(players: PlayerState[]) {
    const activeBotIds = new Set<string>();
    const isAuthority = this.snap.isHostAuthority ?? this.snap.isSolo;

    for (const p of players) {
      if (!p.isBot) continue;
      activeBotIds.add(p.id);
      if (!this.bots.has(p.id) && isAuthority) {
        const personality = CPU_PERSONALITIES.find((c) => c.id === p.id);
        const speedMul = personality?.speedMul ?? 1.0;
        const behavior = personality?.behavior ?? 'patrol';
        const bot: BotAgent = {
          id: p.id,
          kin: {
            x: p.x,
            y: p.y,
            vx: 0,
            vy: 0,
            facing: p.facing,
            moving: false,
            speedRatio: 0,
            walkPhase: Math.random() * 6,
          },
          path: [],
          pathIdx: 0,
          waitTimer: 0.25 + Math.random() * 1.4,
          speedMul,
          behavior,
          targetRoomId: 'courtyard',
          stuckTimer: 0,
          lastCheckX: p.x,
          lastCheckY: p.y,
          walkPhaseSeed: Math.random() * 6,
          carryingTaskId: null,
          activeTaskId: null,
          taskStage: null,
          ventCooldown: 12 + Math.random() * 14,
          escapeAfterKill: false,
          repairTargetSabotageId: null,
          repairTimer: 0,
        };
        this.assignNextBotPath(bot);
        this.bots.set(p.id, bot);
      }
    }

    for (const id of this.bots.keys()) {
      if (!activeBotIds.has(id)) this.bots.delete(id);
    }
  }

  private spawnVentPuff(x: number, y: number) {
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
      this.puffs.push({
        x: x + Math.cos(ang) * 8,
        y: y + Math.sin(ang) * 5,
        vx: Math.cos(ang) * (18 + Math.random() * 14),
        vy: Math.sin(ang) * (10 + Math.random() * 10) - 8,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        r: 5 + Math.random() * 4,
      });
    }
  }

  private assignNextBotPath(bot: BotAgent) {
    const role = this.snap.roles?.[bot.id] ?? 'student';
    const isCrew = role !== 'prankster';
    let destX = 0;
    let destY = 0;
    let destRoomId = '';
    bot.repairTargetSabotageId = null;

    // 1. Continue an active carry task delivery so CPUs visibly transport items across the campus!
    if (isCrew && bot.taskStage === 'pickup' && bot.activeTaskId) {
      const def = getTaskById(bot.activeTaskId);
      const tgt = def?.targetZones?.[0];
      if (def && tgt) {
        bot.carryingTaskId = def.id;
        bot.taskStage = 'deliver';
        destX = tgt.x;
        destY = tgt.y;
        destRoomId = tgt.roomId;
      } else {
        bot.carryingTaskId = null;
        bot.activeTaskId = null;
        bot.taskStage = null;
      }
    } else if (isCrew && bot.taskStage === 'deliver') {
      bot.carryingTaskId = null;
      bot.activeTaskId = null;
      bot.taskStage = null;
    }

    const isAuthority = this.snap.isHostAuthority ?? this.snap.isSolo;

    // 2. Active sabotage: cooperative crew bots rally reliably to repair panel
    if (
      !destRoomId &&
      isCrew &&
      isAuthority &&
      this.snap.sabotage &&
      this.snap.sabotage.id !== 'door_lock' &&
      Math.random() < (role === 'engineer' ? 0.92 : 0.72)
    ) {
      const panels = SABOTAGE_PANELS.filter((pn) => pn.sabotageId === this.snap.sabotage!.id);
      if (panels.length > 0) {
        const panel = panels[Math.floor(Math.random() * panels.length)];
        destX = panel.x;
        destY = panel.y;
        destRoomId = getRoomAt(panel.x, panel.y).id;
        bot.repairTargetSabotageId = panel.sabotageId;
      }
    }

    // 3. Prankster escape via vent or distant room right after placing a trap
    if (!destRoomId && role === 'prankster' && bot.escapeAfterKill) {
      bot.escapeAfterKill = false;
      const nearVent = findNearestVent(bot.kin.x, bot.kin.y, 260);
      if (nearVent) {
        const linked = getLinkedVents(nearVent.id);
        if (linked.length > 0) {
          const exit = linked[Math.floor(Math.random() * linked.length)];
          this.spawnVentPuff(bot.kin.x, bot.kin.y);
          bot.kin.x = exit.x;
          bot.kin.y = exit.y;
          this.spawnVentPuff(exit.x, exit.y);
          bot.ventCooldown = 14 + Math.random() * 10;
        }
      }
    }

    // 4. Engineer bots occasionally take a school vent shortcut when cooldown is ready
    if (
      !destRoomId &&
      role === 'engineer' &&
      isAuthority &&
      bot.ventCooldown <= 0 &&
      Math.random() < 0.35
    ) {
      const nearVent = findNearestVent(bot.kin.x, bot.kin.y, 190);
      if (nearVent) {
        const linked = getLinkedVents(nearVent.id);
        if (linked.length > 0) {
          const exit = linked[Math.floor(Math.random() * linked.length)];
          this.spawnVentPuff(bot.kin.x, bot.kin.y);
          bot.kin.x = exit.x;
          bot.kin.y = exit.y;
          this.spawnVentPuff(exit.x, exit.y);
          bot.ventCooldown = 20 + Math.random() * 14;
        }
      }
    }

    // 5. Newspaper bots patrol toward rooms with active players to gather real photographic evidence
    if (!destRoomId && role === 'newspaper' && Math.random() < 0.6) {
      const others = this.snap.players.filter((p) => p.alive && p.id !== bot.id);
      if (others.length > 0) {
        const focus = others[Math.floor(Math.random() * others.length)];
        const pos = this.getLivePlayerPosition(focus);
        destX = pos.x + (Math.random() - 0.5) * 64;
        destY = pos.y + (Math.random() - 0.5) * 48;
        destRoomId = getRoomAt(pos.x, pos.y).id;
      }
    }

    // 6. Prankster bots sometimes stalk isolated crew targets
    if (!destRoomId && role === 'prankster' && isAuthority && Math.random() < 0.58) {
      const targets = this.snap.players.filter(
        (p) => p.alive && p.id !== bot.id && this.snap.roles?.[p.id] !== 'prankster'
      );
      if (targets.length > 0) {
        const tgt = targets[Math.floor(Math.random() * targets.length)];
        const pos = this.getLivePlayerPosition(tgt);
        destX = pos.x + (Math.random() - 0.5) * 40;
        destY = pos.y + (Math.random() - 0.5) * 40;
        destRoomId = getRoomAt(pos.x, pos.y).id;
      }
    }

    // 6b. Cooperative buddy patrol: crew bots frequently group near teammates/player for real alibis
    if (!destRoomId && isCrew && Math.random() < 0.42) {
      const buddies = this.snap.players.filter((p) => p.alive && p.id !== bot.id);
      if (buddies.length > 0) {
        const buddy = buddies[Math.floor(Math.random() * buddies.length)];
        const pos = this.getLivePlayerPosition(buddy);
        destX = pos.x + (Math.random() - 0.5) * 76;
        destY = pos.y + (Math.random() - 0.5) * 58;
        destRoomId = getRoomAt(pos.x, pos.y).id;
      }
    }

    // 7. Crew bots head to real implemented tasks (including carry pickups!)
    if (!destRoomId && isCrew && Math.random() < 0.82) {
      const eligible = getEligibleTasksForMap(this.snap.rules.mapId);
      if (eligible.length > 0) {
        const taskDef = eligible[Math.floor(Math.random() * eligible.length)];
        const zone = taskDef.startZones[0];
        if (zone) {
          destX = zone.x;
          destY = zone.y;
          destRoomId = zone.roomId;
          bot.activeTaskId = taskDef.id;
          bot.taskStage = taskDef.isCarry ? 'pickup' : 'main';
        }
      }
    }

    // 8. Fallback: pick a distinct school waypoint
    if (!destRoomId) {
      const candidates = SCHOOL_WAYPOINTS.filter((wp) => wp.roomId !== bot.targetRoomId);
      const pool = candidates.length > 0 ? candidates : SCHOOL_WAYPOINTS;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      destX = picked.x + (Math.random() - 0.5) * 32;
      destY = picked.y + (Math.random() - 0.5) * 28;
      destRoomId = picked.roomId;
    }

    const path = findPathAStar(this.navGrid, bot.kin.x, bot.kin.y, destX, destY);
    if (path.length > 0) {
      bot.path = path;
      bot.pathIdx = 0;
      bot.targetRoomId = destRoomId;
    } else {
      bot.waitTimer = 0.8 + Math.random() * 1.0;
    }
    bot.stuckTimer = 0;
    bot.lastCheckX = bot.kin.x;
    bot.lastCheckY = bot.kin.y;
  }

  private handleResize() {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // Vision overlay at 1x CSS pixels keeps soft feathering crisp & super fast
    this.visionCanvas.width = Math.max(1, Math.round(w));
    this.visionCanvas.height = Math.max(1, Math.round(h));

    if (this.staticWorldCanvas) {
      this.render();
    }
  }

  private loop = (ts: number) => {
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.updateLocalPhysics(dt, ts);
    this.updateBots(dt);
    this.updateRemoteSmoothing(dt);
    this.updateCamera(dt);
    this.updateDustAndPuffs(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private updateLocalPhysics(dt: number, ts: number) {
    const lp = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    if (!lp) return;

    if (this.cameraFlashAlpha > 0) {
      this.cameraFlashAlpha = Math.max(0, this.cameraFlashAlpha - dt * 2.8);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    const lockedInput = Boolean(this.snap.pausedInput || this.snap.inVentId);
    const input = lockedInput
      ? { x: 0, y: 0 }
      : this.callbacks.getMoveInput?.() ?? { x: 0, y: 0 };

    const prevMoving = this.localKin.moving;
    // Ghosts float smoothly through ALL walls and locked doors!
    const colliders = lp.alive ? this.getEffectiveColliders() : [];
    const isCarryingReagents = lp.alive && lp.carryingTaskId === 'm2_carry_reagents';
    if (isCarryingReagents) {
      const nextSway = stepReagentSway(this.reagentSway, this.localKin.speedRatio, dt);
      if (nextSway.warned) {
        schoolAudio.playTaskSfx('warn_alarm');
        this.shakeTimer = 0.25;
        this.shakeMag = 5;
      }
      this.reagentSway = nextSway;
      this.swayWasActive = true;
      if (ts - this.lastSwayReportMs >= 80 || nextSway.warned) {
        this.lastSwayReportMs = ts;
        this.callbacks.onCarrySwayChange?.({
          active: true,
          pct: Math.round(nextSway.pct),
          slowed: nextSway.slowTimerSec > 0,
        });
      }
    } else if (this.swayWasActive) {
      this.swayWasActive = false;
      this.reagentSway = { pct: 0, slowTimerSec: 0, warned: false };
      this.callbacks.onCarrySwayChange?.({ active: false, pct: 0, slowed: false });
    }

    const carryMul =
      lp.alive && lp.carryingTaskId
        ? isCarryingReagents && this.reagentSway.slowTimerSec > 0
          ? REAGENT_SLOW_SPEED_MUL
          : 0.92
        : 1.0;
    const speed = (lp.alive ? BASE_MOVE_SPEED * 1.06 : BASE_MOVE_SPEED * 1.24) * carryMul;

    this.localKin = stepMovement(this.localKin, input, dt, SCHOOL_BOUNDS, colliders, speed);

    const room = getRoomAt(this.localKin.x, this.localKin.y);
    if (room.id !== this.currentRoomId) {
      this.currentRoomId = room.id;
      this.callbacks.onRoomChange?.(room);
    }

    if (this.localKin.moving && lp.alive) {
      this.stepAccum += dt * (5.2 + this.localKin.speedRatio * 3.8);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        const rn = room.name || '';
        const surface: 'wood' | 'tile' | 'sand' =
          /グラウンド|校庭|中庭|庭|砂|プール|屋上|トラック|テニス|コート|正門/.test(rn)
            ? 'sand'
            : /廊下|昇降口|トイレ|洗面|廊|ロビー|ラウンジ|階段|玄関|ホール|食堂|理科|保健/.test(rn)
            ? 'tile'
            : 'wood';
        schoolAudio.playFootstep(surface, this.localKin.speedRatio);
        this.puffs.push({
          x: this.localKin.x + (Math.random() - 0.5) * 10,
          y: this.localKin.y + 1,
          vx: -this.localKin.vx * 0.14 + (Math.random() - 0.5) * 18,
          vy: -12 - Math.random() * 10,
          life: 0,
          maxLife: 0.34 + Math.random() * 0.12,
          r: 2.8 + Math.random() * 2.2,
        });
      }
    } else {
      this.stepAccum = 0.65;
    }

    if (
      this.callbacks.onLocalMove &&
      (this.localKin.moving || prevMoving) &&
      (ts - this.lastNotifyMs >= 72 || !this.localKin.moving)
    ) {
      this.lastNotifyMs = ts;
      this.callbacks.onLocalMove({
        x: this.localKin.x,
        y: this.localKin.y,
        facing: this.localKin.facing,
        moving: this.localKin.moving,
        editingBoard: false,
        carryingTaskId: lp.carryingTaskId ?? null,
      });
    }
  }

  private updateBots(dt: number) {
    if (this.snap.pausedInput) return;

    const diffMult =
      this.snap.rules.cpuDifficulty === 'easy'
        ? 0.88
        : this.snap.rules.cpuDifficulty === 'hard'
        ? 1.08
        : 0.96;
    const colliders = this.getEffectiveColliders();
    const playerById = new Map<string, PlayerState>();
    for (const p of this.snap.players) playerById.set(p.id, p);

    if (this.botReportCooldown > 0) this.botReportCooldown = Math.max(0, this.botReportCooldown - dt);
    if (this.botPhotoCooldown > 0) this.botPhotoCooldown = Math.max(0, this.botPhotoCooldown - dt);
    this.botObserveTimer += dt;
    const shouldSamplePov = this.botObserveTimer >= 0.4;
    if (shouldSamplePov) this.botObserveTimer = 0;
    const povSegs = shouldSamplePov ? this.getEffectiveVisionSegments() : [];
    const botVisionR =
      this.snap.sabotage?.id === 'blackout'
        ? BOT_VISION_RADIUS_BLACKOUT
        : BOT_VISION_RADIUS_NORMAL;
    const observedActors: ObservedActor[] = shouldSamplePov
      ? this.snap.players.map((pl) => {
          const pos = this.getLivePlayerPosition(pl);
          const bAgent = this.bots.get(pl.id);
          return {
            id: pl.id,
            name: pl.name,
            x: pos.x,
            y: pos.y,
            alive: pl.alive,
            moving: bAgent ? bAgent.kin.moving : pl.id === this.snap.localPlayerId ? this.localKin.moving : pl.moving,
          };
        })
      : [];

    for (const bot of this.bots.values()) {
      const pState = playerById.get(bot.id);
      if (!pState || !pState.alive) continue;

      if (bot.ventCooldown > 0) bot.ventCooldown = Math.max(0, bot.ventCooldown - dt);

      if (bot.waitTimer > 0) {
        bot.waitTimer -= dt;
        // Finish repairing a sabotage panel if a crew bot waited at it
        const isAuthorityNow = this.snap.isHostAuthority ?? this.snap.isSolo;
        if (
          bot.repairTargetSabotageId &&
          isAuthorityNow &&
          this.snap.sabotage?.id === bot.repairTargetSabotageId
        ) {
          bot.repairTimer += dt;
          if (bot.repairTimer >= 1.9) {
            const fixedId = bot.repairTargetSabotageId;
            bot.repairTargetSabotageId = null;
            bot.repairTimer = 0;
            this.callbacks.onBotRepair?.(bot.id, fixedId);
          }
        }
        bot.kin = stepMovement(
          bot.kin,
          { x: 0, y: 0 },
          dt,
          SCHOOL_BOUNDS,
          colliders,
          BASE_MOVE_SPEED * bot.speedMul * diffMult
        );
        if (bot.waitTimer <= 0) {
          bot.repairTimer = 0;
          this.assignNextBotPath(bot);
        }
      } else if (bot.pathIdx >= bot.path.length) {
        bot.waitTimer = bot.repairTargetSabotageId
          ? 2.8
          : bot.behavior === 'task_rush'
          ? 1.2 + Math.random() * 1.8
          : 2.0 + Math.random() * 2.8;
      } else {
        const target = bot.path[bot.pathIdx];
        const dx = target.x - bot.kin.x;
        const dy = target.y - bot.kin.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 22) {
          bot.pathIdx++;
          if (bot.pathIdx >= bot.path.length) {
            bot.waitTimer =
              bot.behavior === 'task_rush'
                ? 1.4 + Math.random() * 1.6
                : 2.2 + Math.random() * 2.6;
          }
        } else {
          const inv = dist > 0.001 ? 1 / dist : 0;
          bot.kin = stepMovement(
            bot.kin,
            { x: dx * inv, y: dy * inv },
            dt,
            SCHOOL_BOUNDS,
            colliders,
            BASE_MOVE_SPEED * 0.86 * bot.speedMul * diffMult
          );
        }

        // Anti-stuck watchdog re-routes cleanly if colliding awkwardly
        bot.stuckTimer += dt;
        if (bot.stuckTimer >= 1.25) {
          const moved = Math.hypot(bot.kin.x - bot.lastCheckX, bot.kin.y - bot.lastCheckY);
          bot.lastCheckX = bot.kin.x;
          bot.lastCheckY = bot.kin.y;
          bot.stuckTimer = 0;
          if (moved < 10) {
            this.assignNextBotPath(bot);
          }
        }
      }

      // ── Strict First-Person POV Observation Sampling (zero omniscience!) ──
      if (shouldSamplePov) {
        let mem = this.botMemories.get(bot.id);
        const curRoom = getRoomAt(bot.kin.x, bot.kin.y);
        if (!mem) {
          mem = createBotMemory(bot.id, curRoom.id, curRoom.name);
          this.botMemories.set(bot.id, mem);
        }
        recordBotObservation(
          mem,
          bot.kin.x,
          bot.kin.y,
          botVisionR,
          this.elapsed,
          curRoom,
          observedActors,
          this.snap.bodies,
          povSegs,
          (rx, ry) => getRoomAt(rx, ry)
        );
      }

      // ── Host-Authoritative AI Behaviors (works in BOTH Solo and Online Rooms) ──
      const isAuthorityNow = this.snap.isHostAuthority ?? this.snap.isSolo;
      if (!isAuthorityNow || !this.snap.roles) continue;
      const role = this.snap.roles[bot.id] ?? 'student';

      // 1. Living crew noticing an unreported reflection-sheet body triggers report promptly!
      if (role !== 'prankster' && this.botReportCooldown <= 0 && this.snap.bodies.length > 0) {
        const spotted = findNearestBody(bot.kin.x, bot.kin.y, this.snap.bodies, 185);
        if (spotted && isTargetVisible(bot.kin.x, bot.kin.y - 16, spotted.x, spotted.y - 12, 195, SCHOOL_VISION_SEGMENTS)) {
          this.botReportCooldown = 2.5;
          this.callbacks.onBotReport?.(bot.id, spotted.id);
          return;
        }
      }

      // 1b. AI Newspaper Club bot captures real 800x450 witness photos when spotting bodies or nearby players
      if (
        role === 'newspaper' &&
        this.botPhotoCooldown <= 0 &&
        this.botPhotoCount < 2 &&
        this.callbacks.onBotPhoto
      ) {
        const segs = this.getEffectiveVisionSegments();
        const seesBody = this.snap.bodies.some(
          (b) => !b.reported && isTargetVisible(bot.kin.x, bot.kin.y - 16, b.x, b.y - 12, 320, segs)
        );
        const seesPlayer = this.snap.players.some((other) => {
          if (!other.alive || other.id === bot.id) return false;
          const pos = this.getLivePlayerPosition(other);
          return (
            Math.hypot(pos.x - bot.kin.x, pos.y - bot.kin.y) <= 270 &&
            isTargetVisible(bot.kin.x, bot.kin.y - 16, pos.x, pos.y - 16, 300, segs)
          );
        });
        if (seesBody || (seesPlayer && this.elapsed > 14 && Math.random() < 0.015)) {
          this.botPhotoCooldown = 26;
          this.botPhotoCount += 1;
          const cap = this.captureEvidencePhoto({
            x: bot.kin.x,
            y: bot.kin.y,
            playerId: bot.id,
            role: 'newspaper',
            alive: true,
          });
          this.callbacks.onBotPhoto(bot.id, cap);
        }
      }

      // 2. Prankster bot opportunistically sets a prank trap on an isolated target and escapes!
      if (role === 'prankster') {
        const curCd = this.botKillTimers.get(bot.id) ?? this.snap.rules.killCooldownSec + 4;
        if (curCd > 0) {
          this.botKillTimers.set(bot.id, curCd - dt);
        } else {
          const kRange = killRangePx(this.snap.rules.killRange) * 0.92;
          let candidate: PlayerState | null = null;
          let candidatePos = { x: 0, y: 0 };
          for (const other of this.snap.players) {
            if (!other.alive || other.id === bot.id) continue;
            if (this.snap.roles[other.id] === 'prankster') continue;
            const opos = this.getLivePlayerPosition(other);
            const d = Math.hypot(opos.x - bot.kin.x, opos.y - bot.kin.y);
            if (d <= kRange) {
              // Avoid blatantly springing a trap right in front of a crowd
              let witnesses = 0;
              for (const w of this.snap.players) {
                if (!w.alive || w.id === bot.id || w.id === other.id) continue;
                const wpos = this.getLivePlayerPosition(w);
                if (Math.hypot(wpos.x - bot.kin.x, wpos.y - bot.kin.y) < 220) witnesses++;
              }
              if (witnesses === 0 || (witnesses === 1 && Math.random() < 0.08)) {
                candidate = other;
                candidatePos = opos;
                break;
              }
            }
          }
          if (candidate) {
            this.botKillTimers.set(bot.id, this.snap.rules.killCooldownSec + 3 + Math.random() * 6);
            bot.escapeAfterKill = true;
            bot.waitTimer = 0.05;
            const room = getRoomAt(candidatePos.x, candidatePos.y);
            this.callbacks.onBotKill?.(
              bot.id,
              candidate.id,
              Math.round(candidatePos.x),
              Math.round(candidatePos.y),
              room.id,
              room.name
            );
            return;
          }
        }

        // Occasional ambient sabotage when none active
        if (!this.snap.sabotage && this.elapsed > 18) {
          this.botSabotageTimer -= dt;
          if (this.botSabotageTimer <= 0) {
            this.botSabotageTimer = 28 + Math.random() * 18;
            const roll = Math.random();
            const sabId: SabotageId =
              roll < 0.36 ? 'blackout' : roll < 0.62 ? 'comms' : roll < 0.84 ? 'bell_alarm' : 'door_lock';
            this.callbacks.onBotSabotage?.(sabId);
          }
        }
      }
    }

    // Broadcast lightweight bot coordinates to remote clients (~8Hz) when hosting an online room
    const isAuthoritySync = this.snap.isHostAuthority ?? this.snap.isSolo;
    const nowMs = performance.now();
    if (
      isAuthoritySync &&
      !this.snap.isSolo &&
      this.bots.size > 0 &&
      this.callbacks.onHostBotsSync &&
      nowMs - this.lastBotsSyncMs >= 125
    ) {
      this.lastBotsSyncMs = nowMs;
      const syncList: BotSyncEntry[] = [];
      for (const bot of this.bots.values()) {
        const pState = playerById.get(bot.id);
        if (!pState || !pState.alive) continue;
        syncList.push({
          id: bot.id,
          x: Math.round(bot.kin.x),
          y: Math.round(bot.kin.y),
          facing: bot.kin.facing,
          moving: bot.kin.moving,
          carryingTaskId: bot.carryingTaskId,
        });
      }
      if (syncList.length > 0) {
        this.callbacks.onHostBotsSync(syncList);
      }
    }
  }

  private updateRemoteSmoothing(dt: number) {
    const activeIds = new Set<string>();
    const alpha = 1 - Math.exp(-12 * dt);

    for (const p of this.snap.players) {
      if (p.id === this.snap.localPlayerId || (p.isBot && this.bots.has(p.id))) continue;
      activeIds.add(p.id);
      const botTarget = p.isBot ? this.remoteBotTargets.get(p.id) : undefined;
      const tx = botTarget ? botTarget.x : p.x;
      const ty = botTarget ? botTarget.y : p.y;
      const tfacing = botTarget ? botTarget.facing : p.facing;
      const tmoving = botTarget ? botTarget.moving : p.moving;

      let s = this.remoteSmooth.get(p.id);
      if (!s) {
        s = { x: tx, y: ty, facing: tfacing, moving: tmoving, walkPhase: Math.random() * 6 };
        this.remoteSmooth.set(p.id, s);
      } else {
        const dx = tx - s.x;
        const dy = ty - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 340) {
          s.x = tx;
          s.y = ty;
        } else {
          s.x += dx * alpha;
          s.y += dy * alpha;
        }
        s.moving = tmoving || dist > 2.2;
        if (s.moving) s.walkPhase += dt * 9.6;
        s.facing = tfacing;
      }
    }

    for (const id of this.remoteSmooth.keys()) {
      if (!activeIds.has(id)) this.remoteSmooth.delete(id);
    }
  }

  private updateCamera(dt: number) {
    const isNarrow = this.width < 720;
    const targetZoom = isNarrow ? 0.84 : 1.04;

    const halfW = this.width / (2 * targetZoom);
    const halfH = this.height / (2 * targetZoom);

    let tx = this.localKin.x;
    let ty = this.localKin.y - 18;
    if (halfW * 2 < SCHOOL_WORLD_W) {
      tx = Math.max(halfW, Math.min(SCHOOL_WORLD_W - halfW, tx));
    } else {
      tx = SCHOOL_WORLD_W / 2;
    }
    if (halfH * 2 < SCHOOL_WORLD_H) {
      ty = Math.max(halfH, Math.min(SCHOOL_WORLD_H - halfH, ty));
    } else {
      ty = SCHOOL_WORLD_H / 2;
    }

    const alpha = 1 - Math.exp(-9.0 * dt);
    this.camX += (tx - this.camX) * alpha;
    this.camY += (ty - this.camY) * alpha;
    this.camZoom += (targetZoom - this.camZoom) * alpha;
  }

  private updateDustAndPuffs(dt: number) {
    for (const m of this.dust) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(this.elapsed * 1.1 + m.phase) * 4) * dt;
      if (m.x > this.width + 16) m.x = -12;
      if (m.y < -12) m.y = this.height + 12;
      if (m.y > this.height + 12) m.y = -12;
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * 6.5;
      if (p.life >= p.maxLife) {
        this.puffs.splice(i, 1);
      }
    }
  }

  // ────────────────────────────────────────────────────────────
  // STATIC WORLD & SUNSET OFF-SCREEN BAKING (3040 × 1920)
  // ────────────────────────────────────────────────────────────

  private bakeStaticWorld(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = SCHOOL_WORLD_W;
    off.height = SCHOOL_WORLD_H;
    const ctx = off.getContext('2d')!;

    ctx.fillStyle = PALETTE.shadowMidnight;
    ctx.fillRect(0, 0, SCHOOL_WORLD_W, SCHOOL_WORLD_H);

    // 1. Textured floor fills per room
    for (const room of SCHOOL_ROOMS) {
      this.drawRoomFloor(ctx, room);
    }

    // 2. Courtyard central plaza inlaid compass clock emblem
    this.drawCourtyardFloorArt(ctx);

    // 3. Soft wall-base ambient occlusion shadows
    for (const w of SCHOOL_WALLS) {
      ctx.fillStyle = 'rgba(26, 20, 14, 0.24)';
      if (w.orientation === 'h') {
        ctx.fillRect(w.x, w.y + w.h + SCHOOL_WALL_FACE_H * 0.35, w.w, 18);
      } else {
        ctx.fillRect(w.x + w.w, w.y, 12, w.h);
      }
    }

    // 4. 2.5D Wall front faces (south-facing plaster + wainscot)
    for (const w of SCHOOL_WALLS) {
      if (w.orientation === 'h' && w.y < 1800) {
        const fy = w.y + w.h;
        ctx.fillStyle = this.patterns.plaster ?? PALETTE.wallUpper;
        ctx.fillRect(w.x, fy, w.w, SCHOOL_WALL_FACE_H - 18);
        ctx.fillStyle = this.patterns.wainscot ?? PALETTE.wallLower;
        ctx.fillRect(w.x, fy + SCHOOL_WALL_FACE_H - 18, w.w, 18);
        ctx.fillStyle = PALETTE.woodDark;
        ctx.fillRect(w.x, fy + SCHOOL_WALL_FACE_H - 20, w.w, 3);
        ctx.fillRect(w.x, fy + SCHOOL_WALL_FACE_H - 4, w.w, 4);
      }
    }

    // 5. Room props on back walls (chalkboards, mottos, clocks, west windows)
    this.drawWallFixtures(ctx);

    // 6. Structural wall top caps (crisp silhouette for spatial clarity)
    for (const w of SCHOOL_WALLS) {
      ctx.fillStyle = '#4B433C';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = '#6B6056';
      if (w.orientation === 'h') {
        ctx.fillRect(w.x, w.y + w.h - 4, w.w, 4);
      } else {
        ctx.fillRect(w.x + 2, w.y, 3, w.h);
      }
    }

    // 7. Subtle room title floor plaques inside doorways for effortless wayfinding
    for (const room of SCHOOL_ROOMS) {
      if (room.id.startsWith('hall_')) continue;
      ctx.save();
      ctx.font = 'bold 13px sans-serif';
      const tw = ctx.measureText(room.name).width;
      const px = room.x + room.w / 2;
      const py = room.y + (room.id === 'courtyard' ? 112 : 96);
      if (room.id !== 'courtyard') {
        ctx.fillStyle = 'rgba(28, 32, 42, 0.24)';
        ctx.beginPath();
        ctx.roundRect(px - tw / 2 - 12, py - 12, tw + 24, 24, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(247, 242, 231, 0.72)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.name, px, py);
      }
      ctx.restore();
    }

    return off;
  }

  private drawRoomFloor(ctx: CanvasRenderingContext2D, room: SchoolRoomDef) {
    ctx.save();
    const fillMap: Record<RoomFloorType, string | CanvasPattern> = {
      classroom_wood: this.patterns.woodFloor ?? PALETTE.floorBase,
      hallway_wood: '#A98A69',
      courtyard_stone: '#CFC7B8',
      library_carpet: '#6E8577',
      science_tile: '#BAC4C6',
      infirmary_mint: '#CFE0D8',
      art_plaster: '#D4CAB9',
      broadcast_dark: '#4D515C',
      cafeteria_tile: '#DCD2C1',
      entrance_stone: '#B8B1A5',
      staff_carpet: '#8E8891',
    };

    ctx.fillStyle = fillMap[room.floor];
    ctx.fillRect(room.x, room.y, room.w, room.h);

    if (room.floor === 'hallway_wood' && this.patterns.woodFloor) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = this.patterns.woodFloor;
      ctx.fillRect(room.x, room.y, room.w, room.h);
      ctx.globalAlpha = 1;
      // Subtle hallway center runner stripe
      if (room.w > room.h) {
        ctx.fillStyle = 'rgba(246, 238, 224, 0.14)';
        ctx.fillRect(room.x, room.y + room.h * 0.25, room.w, room.h * 0.5);
      } else {
        ctx.fillStyle = 'rgba(246, 238, 224, 0.14)';
        ctx.fillRect(room.x + room.w * 0.22, room.y, room.w * 0.56, room.h);
      }
    }

    if (
      room.floor === 'science_tile' ||
      room.floor === 'infirmary_mint' ||
      room.floor === 'cafeteria_tile' ||
      room.floor === 'courtyard_stone' ||
      room.floor === 'entrance_stone'
    ) {
      const tile = room.floor === 'courtyard_stone' ? 60 : 48;
      ctx.strokeStyle = 'rgba(54, 52, 48, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = room.x; x <= room.x + room.w; x += tile) {
        ctx.moveTo(x, room.y);
        ctx.lineTo(x, room.y + room.h);
      }
      for (let y = room.y; y <= room.y + room.h; y += tile) {
        ctx.moveTo(room.x, y);
        ctx.lineTo(room.x + room.w, y);
      }
      ctx.stroke();
    }

    if (room.floor === 'library_carpet') {
      ctx.strokeStyle = 'rgba(241, 239, 234, 0.18)';
      ctx.lineWidth = 3;
      ctx.strokeRect(room.x + 28, room.y + 52, room.w - 56, room.h - 80);
    }

    if (room.floor === 'art_plaster') {
      // Subtle charming pastel paint speckles
      const colors = ['rgba(201,127,90,0.16)', 'rgba(91,130,166,0.16)', 'rgba(229,185,78,0.18)'];
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.arc(
          room.x + 90 + ((i * 83) % (room.w - 160)),
          room.y + 80 + ((i * 57) % (room.h - 140)),
          6 + (i % 5) * 3,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    if (room.floor === 'broadcast_dark') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let x = room.x + 32; x < room.x + room.w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, room.y);
        ctx.lineTo(x, room.y + room.h);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCourtyardFloorArt(ctx: CanvasRenderingContext2D) {
    const cx = COURTYARD_CENTER.x;
    const cy = COURTYARD_CENTER.y;

    ctx.save();
    // Outer stone plaza circle
    ctx.fillStyle = '#DED7C8';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 240, 152, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9D907E';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner muted terracotta school crest ring
    ctx.strokeStyle = 'rgba(180, 108, 92, 0.42)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 184, 114, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Compass tick lines
    ctx.strokeStyle = 'rgba(92, 82, 70, 0.24)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 38);
      ctx.lineTo(cx + Math.cos(a) * 234, cy + Math.sin(a) * 148);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWallFixtures(ctx: CanvasRenderingContext2D) {
    for (const room of SCHOOL_ROOMS) {
      if (room.hasChalkboard) {
        const bw = Math.min(340, room.w * 0.42);
        const bh = 36;
        const bx = room.x + room.w / 2 - bw / 2;
        const by = room.y + 18;
        ctx.fillStyle = PALETTE.woodDark;
        ctx.fillRect(bx - 5, by - 5, bw + 10, bh + 10);
        ctx.fillStyle = this.patterns.chalkboard ?? PALETTE.chalkboard;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = PALETTE.chalkWhite;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.chalkboardTitle ?? room.name, bx + bw / 2, by + bh / 2);
      }

      if (room.mottoText) {
        const mx = room.x + 110;
        const my = room.y + 22;
        ctx.fillStyle = PALETTE.woodDark;
        ctx.fillRect(mx, my, 82, 26);
        ctx.fillStyle = '#F7F3EA';
        ctx.fillRect(mx + 3, my + 3, 76, 20);
        ctx.fillStyle = '#2A2F36';
        ctx.font = 'bold 11px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.mottoText, mx + 41, my + 13);
      }

      if (room.westWindows) {
        const count = room.h >= 400 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const wy = room.y + 62 + i * Math.max(120, (room.h - 160) / Math.max(1, count));
          ctx.fillStyle = '#F9D6B0';
          ctx.fillRect(room.x - 10, wy, 12, 86);
          ctx.fillStyle = PALETTE.woodDark;
          ctx.fillRect(room.x, wy - 3, 6, 92);
        }
      }
    }
  }

  private bakeSunsetLayer(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = SCHOOL_WORLD_W;
    off.height = SCHOOL_WORLD_H;
    const ctx = off.getContext('2d')!;

    // Warm diagonal shafts streaming from west wing windows
    const shafts = [
      { x: 94, y: 170, w: 540, h: 170 },
      { x: 94, y: 360, w: 480, h: 150 },
      { x: 94, y: 600, w: 560, h: 140 },
      { x: 94, y: 830, w: 480, h: 150 },
      { x: 94, y: 1020, w: 440, h: 140 },
      { x: 94, y: 1260, w: 580, h: 140 },
      { x: 94, y: 1500, w: 480, h: 170 },
      // Golden courtyard open-sky skylight pool
      { x: 1120, y: 790, w: 780, h: 360 },
    ];

    for (const s of shafts) {
      const g = ctx.createLinearGradient(s.x, s.y, s.x + s.w, s.y + s.h);
      g.addColorStop(0, 'rgba(255, 212, 158, 0.22)');
      g.addColorStop(0.5, 'rgba(242, 166, 121, 0.09)');
      g.addColorStop(1, 'rgba(242, 166, 121, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x, s.y + s.h * 0.68);
      ctx.lineTo(s.x + s.w, s.y + s.h * 1.2);
      ctx.lineTo(s.x + s.w * 0.88, s.y + s.h * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(242, 166, 121, 0.11)';
    ctx.fillRect(0, 0, SCHOOL_WORLD_W, SCHOOL_WORLD_H);
    return off;
  }

  // ────────────────────────────────────────────────────────────
  // FRAME RENDERING (WORLD + Y-SORT + RAYCAST SHADOW)
  // ────────────────────────────────────────────────────────────

  private render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = PALETTE.shadowMidnight;
    ctx.fillRect(0, 0, this.width, this.height);

    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

    ctx.save();
    ctx.translate(this.width / 2 + shakeX, this.height / 2 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    ctx.drawImage(this.staticWorldCanvas, 0, 0);
    this.drawFloorVents(ctx);
    this.drawLockedDoors(ctx);
    this.drawSabotagePanels(ctx);
    this.drawTaskZoneMarkers(ctx);
    this.drawFootstepPuffs(ctx);
    this.drawYSortedWorld(ctx);
    ctx.drawImage(this.sunsetLayerCanvas, 0, 0);

    ctx.restore();

    // 2D raycast visibility shadow overlay (screen-space compositing!)
    this.drawVisibilityShadowOverlay(ctx);

    // Subtle directional beacon arrow toward active sabotage repair panel
    this.drawSabotageArrow(ctx);

    // Critical bell alarm pulsing edge vignette
    if (this.snap.sabotage?.id === 'bell_alarm') {
      const pulse = 0.12 + (Math.sin(this.elapsed * 6.5) * 0.5 + 0.5) * 0.18;
      ctx.fillStyle = `rgba(212, 75, 62, ${pulse})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Subtle drifting afternoon dust motes on top of warm lit scene
    this.drawDustMotes(ctx);

    // Crisp Newspaper Club camera shutter flash overlay
    if (this.cameraFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 250, 236, ${this.cameraFlashAlpha})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawFloorVents(
    ctx: CanvasRenderingContext2D,
    roleOverride?: RoleId,
    povX?: number,
    povY?: number
  ) {
    const canUseVent =
      (roleOverride ?? this.snap.localRole) === 'prankster' ||
      (roleOverride ?? this.snap.localRole) === 'engineer';
    const refX = povX ?? this.localKin.x;
    const refY = povY ?? this.localKin.y;
    for (const v of SCHOOL_VENTS) {
      const d = Math.hypot(v.x - refX, v.y - refY);
      const highlight = canUseVent && d <= 86;
      const isOccupied = !roleOverride && this.snap.inVentId === v.id;

      ctx.save();
      if (highlight || isOccupied) {
        const pulse = 0.45 + Math.sin(this.elapsed * 6) * 0.25;
        const isEng = (roleOverride ?? this.snap.localRole) === 'engineer';
        ctx.fillStyle = isEng
          ? `rgba(217, 155, 67, ${pulse * 0.35})`
          : `rgba(212, 101, 90, ${pulse * 0.35})`;
        ctx.beginPath();
        ctx.arc(v.x, v.y, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isEng ? '#F5CF87' : '#E37D72';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.fillStyle = '#3C434E';
      ctx.beginPath();
      ctx.roundRect(v.x - 20, v.y - 12, 40, 24, 4);
      ctx.fill();
      ctx.strokeStyle = highlight ? '#F5CE52' : '#7C8594';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Grate slats
      ctx.fillStyle = '#1E232B';
      for (let sx = -13; sx <= 13; sx += 6.5) {
        ctx.fillRect(v.x + sx - 1.6, v.y - 8, 3.2, 16);
      }
      ctx.restore();
    }
  }

  private drawLockedDoors(ctx: CanvasRenderingContext2D) {
    const locked = this.getActiveLockedDoorIds();
    if (locked.size === 0) return;

    for (const d of LOCKABLE_DOORS) {
      if (!locked.has(d.id)) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 14, 10, 0.35)';
      ctx.fillRect(d.x, d.y + 8, d.w, d.h + 18);
      ctx.fillStyle = '#6D4B34';
      ctx.fillRect(d.x, d.y - 4, d.w, d.h + 12);
      ctx.strokeStyle = '#D4655A';
      ctx.lineWidth = 3;
      ctx.strokeRect(d.x + 2, d.y - 2, d.w - 4, d.h + 8);
      // Cross-bar lock indicator
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(d.x + d.w / 2 - 14, d.y + 4, 28, 12);
      ctx.fillStyle = '#2B221D';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('施錠', d.x + d.w / 2, d.y + 10);
      ctx.restore();
    }
  }

  private drawSabotagePanels(ctx: CanvasRenderingContext2D) {
    const activeSab = this.snap.sabotage;
    for (const panel of SABOTAGE_PANELS) {
      const isTarget = activeSab && activeSab.id === panel.sabotageId;
      ctx.save();
      if (isTarget) {
        const pulse = 0.55 + Math.sin(this.elapsed * 8) * 0.45;
        ctx.fillStyle = `rgba(245, 206, 82, ${0.22 + pulse * 0.25})`;
        ctx.beginPath();
        ctx.arc(panel.x, panel.y, 28 + pulse * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = activeSab.id === 'bell_alarm' ? '#E37D72' : '#F5CE52';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = isTarget ? '#D4655A' : '#586270';
      ctx.beginPath();
      ctx.roundRect(panel.x - 16, panel.y - 16, 32, 26, 5);
      ctx.fill();
      ctx.strokeStyle = '#1E242E';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = isTarget ? '#FFF2C6' : '#A0AAB8';
      ctx.beginPath();
      ctx.arc(panel.x, panel.y - 3, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawTaskZoneMarkers(ctx: CanvasRenderingContext2D) {
    const entries = this.getActiveTaskEntries();
    if (entries.length === 0) return;
    const pulse = 0.5 + Math.sin(this.elapsed * 4.5) * 0.5;
    for (const entry of entries) {
      const z = entry.zone;
      const d = Math.hypot(z.x - this.localKin.x, z.y - this.localKin.y);
      const isNear = d <= (z.radius ?? 86);
      const ringColor = entry.stage === 'deliver' ? '#E68A3E' : '#F5CE52';

      ctx.save();
      ctx.fillStyle = entry.stage === 'deliver'
        ? `rgba(230, 138, 62, ${0.12 + pulse * 0.12})`
        : `rgba(245, 206, 82, ${0.11 + pulse * 0.11})`;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y + 4, 34 + pulse * 6, 17 + pulse * 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = ringColor;
      ctx.lineWidth = isNear ? 3.2 : 2.1;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -this.elapsed * 18;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y + 4, 30 + pulse * 4, 15 + pulse * 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny overhead badge showing action label
      if (isNear || d < 320) {
        ctx.font = 'bold 10.5px sans-serif';
        const txt = isNear ? `[E] ${entry.label}` : entry.label;
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(24, 32, 42, 0.84)';
        ctx.beginPath();
        ctx.roundRect(z.x - tw / 2 - 7, z.y - 34, tw + 14, 18, 4);
        ctx.fill();
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = ringColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, z.x, z.y - 25);
      }
      ctx.restore();
    }
  }

  private drawSabotageArrow(ctx: CanvasRenderingContext2D) {
    const sab = this.snap.sabotage;
    if (!sab || sab.id === 'door_lock') return;
    const panels = SABOTAGE_PANELS.filter((p) => p.sabotageId === sab.id);
    if (panels.length === 0) return;

    // Point toward the nearest active repair panel
    let target = panels[0];
    let bestD = Infinity;
    for (const p of panels) {
      const d = Math.hypot(p.x - this.localKin.x, p.y - this.localKin.y);
      if (d < bestD) {
        bestD = d;
        target = p;
      }
    }
    if (bestD < 110) return;

    const angle = Math.atan2(target.y - this.localKin.y, target.x - this.localKin.x);
    const rx = Math.min(this.width * 0.34, 240);
    const ry = Math.min(this.height * 0.3, 180);
    const ax = this.width / 2 + Math.cos(angle) * rx;
    const ay = this.height / 2 + Math.sin(angle) * ry;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    const pulse = 0.72 + Math.sin(this.elapsed * 8) * 0.28;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = sab.id === 'bell_alarm' ? '#E37D72' : '#F5CE52';
    ctx.strokeStyle = '#181E29';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawVisibilityShadowOverlay(
    ctx: CanvasRenderingContext2D,
    custom?: {
      shadowCanvas: HTMLCanvasElement;
      shadowCtx: CanvasRenderingContext2D;
      viewW: number;
      viewH: number;
      camX: number;
      camY: number;
      zoom: number;
      povX: number;
      povY: number;
      povRole: RoleId;
      povAlive: boolean;
      visionR: number;
    }
  ) {
    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const localAlive = custom ? custom.povAlive : localPlayer?.alive ?? true;
    const role = custom ? custom.povRole : this.snap.localRole;
    const viewW = custom ? custom.viewW : this.width;
    const viewH = custom ? custom.viewH : this.height;
    const camX = custom ? custom.camX : this.camX;
    const camY = custom ? custom.camY : this.camY;
    const zoom = custom ? custom.zoom : this.camZoom;
    const povX = custom ? custom.povX : this.localKin.x;
    const povY = custom ? custom.povY : this.localKin.y;
    const vCanvas = custom ? custom.shadowCanvas : this.visionCanvas;
    const vCtx = custom ? custom.shadowCtx : this.visionCtx;
    const vw = vCanvas.width;
    const vh = vCanvas.height;

    // Ghosts see a gentle ethereal twilight tint without wall occlusion.
    if (!localAlive) {
      ctx.save();
      ctx.fillStyle = 'rgba(42, 62, 92, 0.22)';
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
      return;
    }

    const visionR = custom ? custom.visionR : this.getVisionRadius();
    const segs = this.getEffectiveVisionSegments();
    const poly = computeVisibilityPolygon(povX, povY - 16, visionR, segs, 64);

    const toScreenX = (wx: number) => viewW / 2 + (wx - camX) * zoom;
    const toScreenY = (wy: number) => viewH / 2 + (wy - camY) * zoom;

    const px = toScreenX(povX);
    const py = toScreenY(povY - 16);
    const sr = visionR * zoom;

    vCtx.clearRect(0, 0, vw, vh);
    vCtx.globalCompositeOperation = 'source-over';
    const isBlackout = this.snap.sabotage?.id === 'blackout' && role !== 'prankster';
    vCtx.fillStyle = isBlackout ? 'rgba(6, 8, 16, 0.90)' : 'rgba(13, 18, 30, 0.72)';
    vCtx.fillRect(0, 0, vw, vh);

    if (poly.length >= 3) {
      vCtx.save();
      vCtx.globalCompositeOperation = 'destination-out';
      const grad = vCtx.createRadialGradient(px, py, sr * 0.12, px, py, sr);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.68, 'rgba(0,0,0,0.92)');
      grad.addColorStop(0.92, 'rgba(0,0,0,0.38)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      vCtx.fillStyle = grad;

      vCtx.beginPath();
      vCtx.moveTo(toScreenX(poly[0].x), toScreenY(poly[0].y));
      for (let i = 1; i < poly.length; i++) {
        vCtx.lineTo(toScreenX(poly[i].x), toScreenY(poly[i].y));
      }
      vCtx.closePath();
      vCtx.fill();
      vCtx.restore();
    }

    ctx.drawImage(vCanvas, 0, 0, viewW, viewH);
  }

  private drawFootstepPuffs(ctx: CanvasRenderingContext2D) {
    for (const p of this.puffs) {
      const a = Math.max(0, 1 - p.life / p.maxLife) * 0.28;
      ctx.fillStyle = `rgba(241, 232, 214, ${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawYSortedWorld(
    ctx: CanvasRenderingContext2D,
    custom?: {
      camX: number;
      camY: number;
      zoom: number;
      viewW: number;
      viewH: number;
      povX: number;
      povY: number;
      povPlayerId: string;
      povRole: RoleId;
      povAlive: boolean;
      visionR: number;
      showHighlightRing: boolean;
    }
  ) {
    const cX = custom ? custom.camX : this.camX;
    const cY = custom ? custom.camY : this.camY;
    const cZ = custom ? custom.zoom : this.camZoom;
    const vW = custom ? custom.viewW : this.width;
    const vH = custom ? custom.viewH : this.height;

    const viewHalfW = vW / (2 * cZ) + 220;
    const viewHalfH = vH / (2 * cZ) + 220;
    const minX = cX - viewHalfW;
    const maxX = cX + viewHalfW;
    const minY = cY - viewHalfH;
    const maxY = cY + viewHalfH;

    type RenderItem = { y: number; draw: () => void };
    const items: RenderItem[] = [];

    for (const prop of SCHOOL_PROPS) {
      if (prop.x + prop.w < minX || prop.x > maxX || prop.y + prop.h < minY || prop.y > maxY) {
        continue;
      }
      items.push({
        y: prop.sortY ?? prop.y + prop.h,
        draw: () => this.drawProp(ctx, prop),
      });
    }

    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const povPlayerId = custom ? custom.povPlayerId : this.snap.localPlayerId;
    const povRole = custom ? custom.povRole : this.snap.localRole;
    const localAlive = custom ? custom.povAlive : localPlayer?.alive ?? true;
    const visionR = custom ? custom.visionR : this.getVisionRadius();
    const segs = this.getEffectiveVisionSegments();
    const ox = custom ? custom.povX : this.localKin.x;
    const oy = (custom ? custom.povY : this.localKin.y) - 16;
    const now = Date.now();
    const ctxHints = custom ? null : this.getActionContext();
    const showHighlight = custom ? custom.showHighlightRing : true;
    const highlightTargetId =
      showHighlight && ctxHints && povRole === 'prankster'
        ? ctxHints.nearestKillTarget?.id ?? null
        : null;

    // ── Prank-trap evidence markers ("イタズラ・トラップ現場") ──
    for (const body of this.snap.bodies) {
      if (body.reported) continue;
      if (body.x < minX || body.x > maxX || body.y < minY || body.y > maxY) continue;
      if (localAlive && !isTargetVisible(ox, oy, body.x, body.y - 12, visionR * 0.98, segs)) {
        continue;
      }
      const nearReport = Boolean(showHighlight && ctxHints?.nearestBody?.id === body.id);
      items.push({
        y: body.y,
        draw: () => this.drawReflectionBody(ctx, body, nearReport),
      });
    }

    for (let i = 0; i < this.snap.players.length; i++) {
      const p = this.snap.players[i];
      const isLocal = p.id === this.snap.localPlayerId;
      const isPovOwner = p.id === povPlayerId;

      // Hide local player neatly while hiding inside a school vent
      if (isLocal && this.snap.inVentId) continue;

      // Strict Ghost Isolation: living players & Newspaper cameras NEVER see eliminated ghosts!
      if (!isPovOwner && !p.alive && localAlive) continue;

      let drawX: number;
      let drawY: number;
      let facing: number;
      let moving: boolean;
      let speedRatio: number;
      let walkPhase: number | undefined;

      if (isLocal) {
        drawX = this.localKin.x;
        drawY = this.localKin.y;
        facing = this.localKin.facing;
        moving = this.localKin.moving;
        speedRatio = this.localKin.speedRatio;
        walkPhase = this.localKin.walkPhase;
      } else {
        const bot = this.bots.get(p.id);
        if (bot) {
          drawX = bot.kin.x;
          drawY = bot.kin.y;
          facing = bot.kin.facing;
          moving = bot.kin.moving;
          speedRatio = bot.kin.speedRatio;
          walkPhase = bot.kin.walkPhase;
        } else {
          const smooth = this.remoteSmooth.get(p.id);
          drawX = smooth?.x ?? p.x;
          drawY = smooth?.y ?? p.y;
          facing = smooth?.facing ?? p.facing;
          moving = smooth?.moving ?? p.moving;
          speedRatio = moving ? 0.85 : 0;
          walkPhase = smooth?.walkPhase;
        }
      }

      if (drawX < minX || drawX > maxX || drawY < minY || drawY > maxY) continue;

      // Strict LOS culling for living players & camera shots (ghosts see everyone clearly!)
      if (!isPovOwner && localAlive && !isTargetVisible(ox, oy, drawX, drawY - 16, visionR * 0.98, segs)) {
        continue;
      }

      const isAllyPrankster =
        povRole === 'prankster' && this.snap.allies.includes(p.id) && !custom;
      const isHighlighted = highlightTargetId === p.id;
      const isGhostDraw = !p.alive;

      items.push({
        y: drawY,
        draw: () => {
          if (isHighlighted && localAlive) {
            ctx.save();
            ctx.strokeStyle = this.snap.localRole === 'prankster' ? '#E37D72' : '#C9A9DB';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(drawX, drawY + 2, 28, 12, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          ctx.save();
          const botCarryId = !isLocal && p.isBot ? this.bots.get(p.id)?.carryingTaskId : null;
          const activeCarryId = p.carryingTaskId ?? botCarryId ?? null;
          const carryingVisual: CarryVisualId | null =
            p.alive && activeCarryId
              ? getTaskById(activeCarryId)?.carryVisual ?? 'box'
              : null;
          drawStudentCharacter(ctx, drawX, drawY - (isGhostDraw ? 14 + Math.sin(this.elapsed * 3.1 + i) * 5.5 : 0), {
            appearance: p.appearance,
            facing,
            moving,
            speedRatio,
            walkPhase,
            elapsed: this.elapsed,
            blinkSeed: i * 1.37,
            carryingVisual,
            isLocal,
            scale: 1,
            showRing: true,
            showShadow: !isGhostDraw,
            isGhost: isGhostDraw,
            nameLabel: isAllyPrankster ? `★ ${p.name}` : p.name,
            isHost: p.isHost,
            bubbleText: p.bubbleText,
            bubbleActive: Boolean(p.bubbleText && p.bubbleUntil && p.bubbleUntil > now),
          });
          ctx.restore();
        },
      });
    }

    items.sort((a, b) => a.y - b.y);
    for (let i = 0; i < items.length; i++) {
      items[i].draw();
    }
  }

  private drawReflectionBody(ctx: CanvasRenderingContext2D, body: BodyEvidence, highlight: boolean) {
    ctx.save();
    const x = body.x;
    const y = body.y;

    if (highlight) {
      const pulse = 0.55 + Math.sin(this.elapsed * 8) * 0.45;
      ctx.strokeStyle = `rgba(227, 125, 114, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 48, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Chalk-dust puff splash on floor
    ctx.fillStyle = 'rgba(245, 240, 228, 0.72)';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 30, 15, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // Playful colorful prank confetti dots
    const confetti = [
      { dx: -24, dy: -6, r: 3.2, c: '#F5CE52' },
      { dx: 23, dy: -4, r: 2.8, c: '#D4655A' },
      { dx: -16, dy: 13, r: 2.9, c: '#6BA38D' },
      { dx: 18, dy: 11, r: 3.1, c: '#5B82A6' },
      { dx: 3, dy: 16, r: 2.5, c: '#F5CE52' },
      { dx: -8, dy: -11, r: 2.6, c: '#D4655A' },
    ];
    for (const cf of confetti) {
      ctx.fillStyle = cf.c;
      ctx.beginPath();
      ctx.arc(x + cf.dx, y + cf.dy, cf.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crossed yellow/black caution prank ribbon
    ctx.save();
    ctx.translate(x, y + 6);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#F5CE52';
    ctx.fillRect(-26, -3.5, 52, 7);
    ctx.fillStyle = '#2B2B34';
    for (let sx = -22; sx <= 18; sx += 10) {
      ctx.fillRect(sx, -3.5, 4, 7);
    }
    ctx.restore();

    // Cute slumped silhouette in victim's color
    ctx.fillStyle = body.victimColor;
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 18, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2B2B34';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Overturned chalkboard-eraser prank pop sign ("トラップ！")
    ctx.fillStyle = '#FFFDF7';
    ctx.strokeStyle = '#D4655A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 20, y - 22, 40, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#C44536';
    ctx.font = 'bold 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('トラップ!', x, y - 12);

    // Floating victim name tag
    ctx.fillStyle = 'rgba(20, 24, 34, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - 42, y - 42, 84, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#F7E7E2';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(body.victimName, x, y - 34);

    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, p: SchoolProp) {
    // Ground contact shadow
    ctx.fillStyle = 'rgba(34, 24, 16, 0.22)';
    ctx.beginPath();
    ctx.roundRect(p.x + 5, p.y + 10, p.w - 4, p.h - 4, 6);
    ctx.fill();

    switch (p.kind) {
      case 'desk':
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(p.x + 10, p.y + p.h - 20, 5, 20);
        ctx.fillRect(p.x + p.w - 15, p.y + p.h - 20, 5, 20);
        ctx.fillStyle = '#6C737E';
        ctx.fillRect(p.x + 8, p.y + 10, p.w - 16, 12);
        ctx.fillStyle = PALETTE.woodLight;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y - 6, p.w, 26, 4);
        ctx.fill();
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (p.hasDetail) {
          ctx.fillStyle = p.bookColor ?? PALETTE.dustyBlue;
          ctx.fillRect(p.x + 22, p.y, 26, 14);
          ctx.fillStyle = '#F7F2E7';
          ctx.fillRect(p.x + 24, p.y + 11, 22, 2);
        }
        break;

      case 'podium':
        ctx.fillStyle = PALETTE.woodDark;
        ctx.fillRect(p.x, p.y + 12, p.w, p.h - 12);
        ctx.fillStyle = PALETTE.woodLight;
        ctx.fillRect(p.x - 4, p.y - 4, p.w + 8, 22);
        ctx.strokeStyle = '#604731';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x - 4, p.y - 4, p.w + 8, 22);
        ctx.fillStyle = PALETTE.sage;
        ctx.fillRect(p.x + 42, p.y + 1, 28, 12);
        break;

      case 'teacher_desk':
        ctx.fillStyle = '#525A66';
        ctx.fillRect(p.x, p.y + 12, p.w, p.h - 12);
        ctx.fillStyle = '#C9B9A2';
        ctx.beginPath();
        ctx.roundRect(p.x - 2, p.y - 4, p.w + 4, 28, 4);
        ctx.fill();
        ctx.strokeStyle = '#4A525C';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Stacked papers & folder
        ctx.fillStyle = '#F7F2E7';
        ctx.fillRect(p.x + 18, p.y + 4, 28, 14);
        ctx.fillStyle = p.bookColor ?? '#5B82A6';
        ctx.fillRect(p.x + p.w - 46, p.y + 2, 26, 16);
        break;

      case 'bookshelf':
        // Tall shelf body blocking line-of-sight
        ctx.fillStyle = '#634A34';
        ctx.fillRect(p.x, p.y - 26, p.w, p.h + 26);
        ctx.fillStyle = '#806044';
        ctx.fillRect(p.x + 4, p.y - 22, p.w - 8, p.h + 16);
        // Colorful book spines in 2 rows
        const bookCols = ['#B85B52', '#4F779A', '#608F78', '#D1A648', '#806B92', '#C98A65'];
        for (let row = 0; row < 2; row++) {
          const ry = p.y - 16 + row * 22;
          ctx.fillStyle = '#473424';
          ctx.fillRect(p.x + 6, ry + 14, p.w - 12, 4);
          for (let bx = p.x + 10; bx < p.x + p.w - 18; bx += 11) {
            ctx.fillStyle = bookCols[((bx / 11) | 0 + row * 2) % bookCols.length];
            ctx.fillRect(bx, ry + (bx % 3), 9, 14 - (bx % 3));
          }
        }
        ctx.strokeStyle = '#3C2D1F';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 26, p.w, p.h + 26);
        break;

      case 'study_table':
      case 'lunch_table':
        ctx.fillStyle = '#6C737E';
        ctx.fillRect(p.x + 14, p.y + p.h - 18, 6, 18);
        ctx.fillRect(p.x + p.w - 20, p.y + p.h - 18, 6, 18);
        ctx.fillStyle = p.kind === 'lunch_table' ? '#E9E2D4' : '#B79573';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y - 4, p.w, p.h - 12, 6);
        ctx.fill();
        ctx.strokeStyle = p.kind === 'lunch_table' ? '#8A8073' : PALETTE.woodDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        break;

      case 'lab_bench':
        ctx.fillStyle = '#2F353C';
        ctx.fillRect(p.x, p.y - 4, p.w, p.h);
        ctx.strokeStyle = '#1D2228';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 4, p.w, p.h);
        // Stainless sink basin
        ctx.fillStyle = '#9BA6AD';
        ctx.fillRect(p.x + p.w / 2 - 18, p.y + 8, 36, 22);
        // Glass flasks
        ctx.fillStyle = '#73B6BD';
        ctx.beginPath();
        ctx.arc(p.x + 32, p.y + 18, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E09B5A';
        ctx.beginPath();
        ctx.arc(p.x + p.w - 30, p.y + 20, 6, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'infirmary_bed':
        ctx.fillStyle = '#CFD5DA';
        ctx.fillRect(p.x, p.y - 4, p.w, p.h);
        ctx.fillStyle = '#F7F9F8';
        ctx.fillRect(p.x + 6, p.y + 4, p.w - 12, p.h - 12);
        // Mint blanket
        ctx.fillStyle = '#89B8A3';
        ctx.fillRect(p.x + 6, p.y + 44, p.w - 12, p.h - 52);
        // Pillow
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(p.x + 14, p.y + 10, p.w - 28, 22, 6);
        ctx.fill();
        ctx.strokeStyle = '#6A7A76';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 4, p.w, p.h);
        break;

      case 'easel':
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x + 10, p.y + p.h);
        ctx.lineTo(p.x + 24, p.y - 12);
        ctx.lineTo(p.x + 38, p.y + p.h);
        ctx.stroke();
        // Little painted sunset canvas
        ctx.fillStyle = '#F7F2E7';
        ctx.fillRect(p.x + 8, p.y - 4, 32, 26);
        ctx.fillStyle = '#E89B72';
        ctx.fillRect(p.x + 11, p.y, 26, 12);
        ctx.fillStyle = '#5B82A6';
        ctx.fillRect(p.x + 11, p.y + 12, 26, 7);
        break;

      case 'art_table':
        ctx.fillStyle = '#9D7B5A';
        ctx.fillRect(p.x + 14, p.y + p.h - 18, 6, 18);
        ctx.fillRect(p.x + p.w - 20, p.y + p.h - 18, 6, 18);
        ctx.fillStyle = '#C6B6A1';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y - 4, p.w, p.h - 14, 5);
        ctx.fill();
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        // Paint palette & jars
        ctx.fillStyle = '#F4ECDC';
        ctx.beginPath();
        ctx.ellipse(p.x + 56, p.y + 20, 18, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#D4655A';
        ctx.beginPath();
        ctx.arc(p.x + 50, p.y + 18, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5B82A6';
        ctx.beginPath();
        ctx.arc(p.x + 64, p.y + 19, 4, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'broadcast_console':
        ctx.fillStyle = '#333844';
        ctx.fillRect(p.x, p.y - 6, p.w, p.h + 2);
        ctx.strokeStyle = '#1E222B';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 6, p.w, p.h + 2);
        // Illuminated VU meters & sliders
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#6BA38D' : '#F5CE52';
          ctx.fillRect(p.x + 22 + i * 32, p.y + 6, 18, 8);
          ctx.fillStyle = '#A0AAB8';
          ctx.fillRect(p.x + 29 + i * 32, p.y + 20, 4, 24);
        }
        break;

      case 'bell_stand':
        // Iconic central school meeting bell pedestal
        ctx.fillStyle = '#8C7E6A';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y + 14, p.w, p.h - 14, 10);
        ctx.fill();
        ctx.strokeStyle = '#5B5042';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#B8AD99';
        ctx.beginPath();
        ctx.roundRect(p.x + 8, p.y + 4, p.w - 16, p.h - 22, 8);
        ctx.fill();
        // Brass bell dome
        ctx.fillStyle = '#E5B94E';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + 14, 22, Math.PI, Math.PI * 2);
        ctx.lineTo(p.x + p.w / 2 + 26, p.y + 26);
        ctx.lineTo(p.x + p.w / 2 - 26, p.y + 26);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#8E6A20';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Golden glint & top button
        ctx.fillStyle = '#FFF2C6';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2 - 6, p.y + 8, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#D4655A';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y - 8, 6, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'bench':
        ctx.fillStyle = PALETTE.woodDark;
        ctx.fillRect(p.x + 12, p.y + 22, 8, 16);
        ctx.fillRect(p.x + p.w - 20, p.y + 22, 8, 16);
        ctx.fillStyle = PALETTE.woodLight;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, 26, 5);
        ctx.fill();
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        break;

      case 'planter':
        // Wooden planter box + lush multi-leaf shrub
        ctx.fillStyle = '#8F6A4A';
        ctx.fillRect(p.x + 4, p.y + 16, p.w - 8, p.h - 14);
        ctx.strokeStyle = '#5B402A';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x + 4, p.y + 16, p.w - 8, p.h - 14);
        ctx.fillStyle = '#4B7256';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + 8, p.w * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6BA38D';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2 - 6, p.y + 4, p.w * 0.28, 0, Math.PI * 2);
        ctx.arc(p.x + p.w / 2 + 7, p.y + 6, p.w * 0.26, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'shoebox':
      case 'locker':
      case 'cabinet':
        ctx.fillStyle = p.kind === 'cabinet' ? '#6D767E' : '#9C7C5D';
        ctx.fillRect(p.x, p.y - 12, p.w, p.h + 12);
        ctx.strokeStyle = '#43382E';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 12, p.w, p.h + 12);
        ctx.fillStyle = p.kind === 'cabinet' ? '#A4AEB5' : '#C9B8A3';
        const rows = Math.max(2, Math.floor(p.h / 42));
        for (let i = 0; i < rows; i++) {
          ctx.fillRect(p.x + 5, p.y - 4 + i * ((p.h + 2) / rows), p.w - 10, ((p.h + 2) / rows) - 6);
        }
        break;

      case 'copier':
        ctx.fillStyle = '#DEDAD1';
        ctx.fillRect(p.x, p.y - 6, p.w, p.h + 6);
        ctx.fillStyle = '#5B6470';
        ctx.fillRect(p.x + 12, p.y + 2, p.w - 24, 16);
        ctx.strokeStyle = '#444950';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 6, p.w, p.h + 6);
        break;

      case 'sink':
        ctx.fillStyle = '#D5DBDF';
        ctx.fillRect(p.x, p.y - 4, p.w, p.h + 4);
        ctx.fillStyle = '#8FA4B0';
        ctx.fillRect(p.x + 12, p.y + 8, p.w - 24, p.h - 20);
        ctx.strokeStyle = '#56626B';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y - 4, p.w, p.h + 4);
        break;
    }
  }

  private drawDustMotes(ctx: CanvasRenderingContext2D) {
    for (const m of this.dust) {
      const pulse = 0.55 + Math.sin(this.elapsed * 2 + m.phase) * 0.45;
      ctx.fillStyle = `rgba(255, 236, 204, ${m.a * pulse * 0.72})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public dispose() {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    this.resizeObs.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
