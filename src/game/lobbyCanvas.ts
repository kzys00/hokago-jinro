import { LobbyRules, PlayerState } from './types';
import { PALETTE } from './palette';
import {
  cpuDifficultyLabel,
  killRangeLabel,
  taskBarModeLabel,
  validateRules,
} from './rules';
import { CachedPatterns, buildCachedPatterns } from './textures';
import { drawStudentCharacter } from './characterRenderer';
import { schoolAudio } from './audio';
import {
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  DeskSpec,
  FLOOR_BOTTOM,
  FLOOR_TOP,
  KinematicState,
  LOBBY_COLLIDERS,
  LOBBY_DESKS,
  LOBBY_ROOM_BOUNDS,
  MovementVector,
  WALL_CAP,
  WALL_FRONT_H,
  WALL_LEFT,
  WALL_RIGHT,
  WALL_TOP,
  WORLD_H,
  WORLD_W,
  stepMovement,
} from './movement';

export { LOBBY_ROOM_BOUNDS };

export interface LobbyCanvasSnapshot {
  rules: LobbyRules;
  players: PlayerState[];
  localPlayerId: string;
  editingBoard: boolean;
  countdown: number | null;
  pausedInput?: boolean;
}

export interface LobbyCanvasCallbacks {
  getMoveInput?: () => MovementVector;
  onLocalMove?: (state: {
    x: number;
    y: number;
    facing: number;
    moving: boolean;
    editingBoard: boolean;
  }) => void;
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

interface SmoothPeer {
  x: number;
  y: number;
  facing: number;
  moving: boolean;
  walkPhase: number;
}

/**
 * Isolated 2.5D Canvas 2D classroom lobby renderer & local movement loop.
 * - Full devicePixelRatio scaling
 * - Offscreen-cached static architecture & sunset light shafts (60fps even on low-end/mobile)
 * - Smooth exponential camera tracking + chalkboard zoom when editing rules
 * - Live chalk summary on the 2.5D blackboard synced with LobbyRules
 * - High-detail shared student renderer (drawStudentCharacter) with walk swing, blinking & hair sway
 * - Zero React re-renders per frame: local physics run cleanly inside this controller
 */
export class LobbyClassroomRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private patterns: CachedPatterns;
  private staticWorldCanvas: HTMLCanvasElement;
  private sunsetLayerCanvas: HTMLCanvasElement;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private width = 1440;
  private height = 900;
  private dpr = 1;
  private camX = WORLD_W / 2;
  private camY = WORLD_H / 2 + 12;
  private camZoom = 1;
  private dust: DustMote[] = [];
  private puffs: StepPuff[] = [];
  private stepAccum = 0;
  private snap: LobbyCanvasSnapshot;
  private callbacks: LobbyCanvasCallbacks;
  private resizeObs: ResizeObserver;
  private onVisibilityChange: () => void;

  private localKin: KinematicState;
  private remoteSmooth = new Map<string, SmoothPeer>();
  private lastNotifyMs = 0;
  private localInitialized = false;

  constructor(
    canvas: HTMLCanvasElement,
    initial: LobbyCanvasSnapshot,
    callbacks: LobbyCanvasCallbacks = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.snap = initial;
    this.callbacks = callbacks;
    this.patterns = buildCachedPatterns(ctx);
    this.staticWorldCanvas = this.bakeStaticWorld();
    this.sunsetLayerCanvas = this.bakeSunsetLayer();

    const localPlayer = initial.players.find((p) => p.id === initial.localPlayerId);
    this.localKin = {
      x: localPlayer?.x ?? WORLD_W / 2,
      y: localPlayer?.y ?? 548,
      vx: 0,
      vy: 0,
      facing: localPlayer?.facing ?? 1,
      moving: false,
      speedRatio: 0,
      walkPhase: 0,
    };
    this.localInitialized = Boolean(localPlayer);

    for (let i = 0; i < 38; i++) {
      this.dust.push({
        x: WALL_LEFT + Math.random() * (WALL_RIGHT - WALL_LEFT),
        y: WALL_TOP + Math.random() * (FLOOR_BOTTOM - WALL_TOP),
        vx: 8 + Math.random() * 14,
        vy: -3 + Math.random() * 7,
        r: 1.2 + Math.random() * 2.1,
        a: 0.18 + Math.random() * 0.36,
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

  public updateSnapshot(next: LobbyCanvasSnapshot) {
    const prevEditing = this.snap.editingBoard;
    this.snap = next;

    const lp = next.players.find((p) => p.id === next.localPlayerId);
    if (lp && !this.localInitialized) {
      this.localKin.x = lp.x;
      this.localKin.y = lp.y;
      this.localKin.facing = lp.facing;
      this.localInitialized = true;
    }

    // Step host right up to the front of the chalkboard when opening rules editor
    if (!prevEditing && next.editingBoard && lp?.isHost) {
      this.localKin.x = WORLD_W / 2;
      this.localKin.y = LOBBY_ROOM_BOUNDS.minY + 12;
      this.localKin.vx = 0;
      this.localKin.vy = 0;
      this.localKin.facing = 1;
      this.localKin.moving = false;
      this.localKin.speedRatio = 0;
    }
  }

  public getLocalPosition(): { x: number; y: number; facing: number } {
    return {
      x: this.localKin.x,
      y: this.localKin.y,
      facing: this.localKin.facing,
    };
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
    this.updateRemoteSmoothing(dt);
    this.updateCamera(dt);
    this.updateDustAndPuffs(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private updateLocalPhysics(dt: number, ts: number) {
    const lp = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    if (!lp) return;

    const locked = Boolean(
      this.snap.editingBoard || this.snap.pausedInput || this.snap.countdown !== null
    );
    const input = locked ? { x: 0, y: 0 } : this.callbacks.getMoveInput?.() ?? { x: 0, y: 0 };

    const prevMoving = this.localKin.moving;
    this.localKin = stepMovement(
      this.localKin,
      input,
      dt,
      LOBBY_ROOM_BOUNDS,
      LOBBY_COLLIDERS
    );

    // Subtle chalk-dust footstep puffs + soft wooden floor footsteps when walking
    if (this.localKin.moving) {
      this.stepAccum += dt * (4.8 + this.localKin.speedRatio * 3.8);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        schoolAudio.playFootstep('wood', this.localKin.speedRatio * 0.85);
        this.puffs.push({
          x: this.localKin.x + (Math.random() - 0.5) * 10,
          y: this.localKin.y + 1,
          vx: -this.localKin.vx * 0.14 + (Math.random() - 0.5) * 18,
          vy: -12 - Math.random() * 10,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.14,
          r: 3 + Math.random() * 2.5,
        });
      }
    } else {
      this.stepAccum = 0.65;
    }

    // Notify PeerJS / host throttled move callback (~14Hz max or immediately when stopping)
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
        editingBoard: this.snap.editingBoard,
      });
    }
  }

  private updateRemoteSmoothing(dt: number) {
    const activeIds = new Set<string>();
    const alpha = 1 - Math.exp(-12 * dt);

    for (const p of this.snap.players) {
      if (p.id === this.snap.localPlayerId) continue;
      activeIds.add(p.id);
      let s = this.remoteSmooth.get(p.id);
      if (!s) {
        s = { x: p.x, y: p.y, facing: p.facing, moving: p.moving, walkPhase: Math.random() * 6 };
        this.remoteSmooth.set(p.id, s);
      } else {
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 260) {
          s.x = p.x;
          s.y = p.y;
        } else {
          s.x += dx * alpha;
          s.y += dy * alpha;
        }
        s.moving = p.moving || dist > 2.2;
        if (s.moving) {
          s.walkPhase += dt * 9.6;
        }
        // Gentle AI teammate glance toward local player when nearby & idle
        if (p.isBot && !s.moving) {
          const toLocalX = this.localKin.x - s.x;
          const toLocalY = this.localKin.y - s.y;
          if (Math.hypot(toLocalX, toLocalY) < 260) {
            s.facing = toLocalX < 0 ? -1 : 1;
          } else {
            s.facing = p.facing;
          }
        } else {
          s.facing = p.facing;
        }
      }
    }

    for (const id of this.remoteSmooth.keys()) {
      if (!activeIds.has(id)) this.remoteSmooth.delete(id);
    }
  }

  private updateCamera(dt: number) {
    const isNarrow = this.width < 720;
    const baseFit = Math.max(this.width / WORLD_W, this.height / WORLD_H) * (isNarrow ? 1.05 : 0.96);

    // Gentle player-follow bias so walking around feels dynamic while framing the classroom warmly
    const offsetX = (this.localKin.x - WORLD_W / 2) * (isNarrow ? 0.52 : 0.22);
    const offsetY = (this.localKin.y - 548) * (isNarrow ? 0.42 : 0.16);

    let targetX = WORLD_W / 2 + offsetX;
    let targetY = WORLD_H / 2 + 12 + offsetY;
    let targetZoom = Math.max(isNarrow ? 0.72 : 0.64, Math.min(1.22, baseFit));

    if (this.snap.editingBoard) {
      targetX = BOARD_X + BOARD_W / 2;
      targetY = BOARD_Y + BOARD_H / 2 + 30;
      targetZoom = Math.min(1.55, Math.max(1.05, (this.width * 0.56) / BOARD_W));
    }

    const alpha = 1 - Math.exp(-7.5 * dt);
    this.camX += (targetX - this.camX) * alpha;
    this.camY += (targetY - this.camY) * alpha;
    this.camZoom += (targetZoom - this.camZoom) * alpha;
  }

  private updateDustAndPuffs(dt: number) {
    for (const m of this.dust) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(this.elapsed * 1.1 + m.phase) * 4) * dt;
      if (m.x > WALL_RIGHT + 20) m.x = WALL_LEFT - 10;
      if (m.y < WALL_TOP) m.y = FLOOR_BOTTOM - 20;
      if (m.y > FLOOR_BOTTOM) m.y = WALL_TOP + 20;
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * 7;
      if (p.life >= p.maxLife) {
        this.puffs.splice(i, 1);
      }
    }
  }

  private bakeStaticWorld(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_W;
    off.height = WORLD_H;
    const ctx = off.getContext('2d')!;
    this.drawFloor(ctx);
    this.drawBackWall(ctx);
    this.drawSideWallsAndProps(ctx);
    this.drawChalkboardFrame(ctx);
    return off;
  }

  private bakeSunsetLayer(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_W;
    off.height = WORLD_H;
    const ctx = off.getContext('2d')!;
    for (let i = 0; i < 3; i++) {
      const wy = FLOOR_TOP + 54 + i * 168;
      const g = ctx.createLinearGradient(WALL_LEFT, wy, WALL_LEFT + 540, wy + 180);
      g.addColorStop(0, 'rgba(252, 206, 156, 0.24)');
      g.addColorStop(0.5, 'rgba(242, 166, 121, 0.10)');
      g.addColorStop(1, 'rgba(242, 166, 121, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(WALL_LEFT, wy);
      ctx.lineTo(WALL_LEFT, wy + 114);
      ctx.lineTo(WALL_LEFT + 610, wy + 250);
      ctx.lineTo(WALL_LEFT + 530, wy + 90);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.sunsetAmber;
    ctx.fillRect(WALL_LEFT, WALL_TOP, WALL_RIGHT - WALL_LEFT, FLOOR_BOTTOM - WALL_TOP);
    return off;
  }

  private render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = PALETTE.shadowMidnight;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    ctx.drawImage(this.staticWorldCanvas, 0, 0);
    this.drawChalkboardText(ctx);
    this.drawFootstepPuffs(ctx);
    this.drawYSortedWorld(ctx);
    ctx.drawImage(this.sunsetLayerCanvas, 0, 0);
    this.drawDustMotes(ctx);

    ctx.restore();
  }

  private drawFloor(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.fillStyle = this.patterns.woodFloor ?? PALETTE.floorBase;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, FLOOR_BOTTOM - FLOOR_TOP);

    const ao = ctx.createLinearGradient(0, FLOOR_TOP, 0, FLOOR_TOP + 34);
    ao.addColorStop(0, 'rgba(42, 30, 20, 0.28)');
    ao.addColorStop(1, 'rgba(42, 30, 20, 0)');
    ctx.fillStyle = ao;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, 34);

    const poolGrad = ctx.createLinearGradient(WALL_LEFT, FLOOR_TOP, WALL_LEFT + 720, FLOOR_BOTTOM);
    poolGrad.addColorStop(0, 'rgba(255, 206, 154, 0.22)');
    poolGrad.addColorStop(0.55, 'rgba(242, 166, 121, 0.08)');
    poolGrad.addColorStop(1, 'rgba(106, 93, 123, 0.08)');
    ctx.fillStyle = poolGrad;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, FLOOR_BOTTOM - FLOOR_TOP);

    ctx.strokeStyle = 'rgba(241, 239, 234, 0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.ellipse(WORLD_W / 2, 540, 260, 126, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawBackWall(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = this.patterns.plaster ?? PALETTE.wallUpper;
    ctx.fillRect(WALL_LEFT, WALL_TOP, WALL_RIGHT - WALL_LEFT, WALL_FRONT_H - 68);

    ctx.fillStyle = this.patterns.wainscot ?? PALETTE.wallLower;
    ctx.fillRect(WALL_LEFT, WALL_TOP + WALL_FRONT_H - 68, WALL_RIGHT - WALL_LEFT, 68);

    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(WALL_LEFT, WALL_TOP + WALL_FRONT_H - 72, WALL_RIGHT - WALL_LEFT, 6);
    ctx.fillRect(WALL_LEFT, FLOOR_TOP - 10, WALL_RIGHT - WALL_LEFT, 10);

    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP - WALL_CAP, WALL_RIGHT - WALL_LEFT + WALL_CAP * 2, WALL_CAP);
    ctx.fillStyle = '#6D6258';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP - 4, WALL_RIGHT - WALL_LEFT + WALL_CAP * 2, 4);

    // School clock (16:45 after-school)
    const cx = WORLD_W / 2;
    const cy = WALL_TOP + 22;
    ctx.fillStyle = PALETTE.woodDark;
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.chalkWhite;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3B424D';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 12.5, cy + Math.sin(a) * 12.5, i % 3 === 0 ? 1.5 : 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#2B313B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-0.65) * 8, cy + Math.sin(-0.65) * 8);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(Math.PI + 0.12) * 11.5, cy + Math.sin(Math.PI + 0.12) * 11.5);
    ctx.stroke();

    // Framed calligraphy motto "自主自律"
    this.drawFramedSign(ctx, 210, WALL_TOP + 46, 132, 48, '自主自律');

    // Bulletin notice sheet
    ctx.fillStyle = '#D8D1C4';
    ctx.fillRect(1088, WALL_TOP + 42, 62, 44);
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 2;
    ctx.strokeRect(1088, WALL_TOP + 42, 62, 44);
    ctx.strokeStyle = '#7E766C';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(1098, WALL_TOP + 52 + i * 7);
      ctx.lineTo(1140, WALL_TOP + 52 + i * 7);
      ctx.stroke();
    }

    // Class sign "2年B組"
    ctx.fillStyle = PALETTE.paperCream;
    ctx.fillRect(1224, WALL_TOP + 34, 68, 28);
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 2;
    ctx.strokeRect(1224, WALL_TOP + 34, 68, 28);
    ctx.fillStyle = PALETTE.inkDark;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2年B組', 1258, WALL_TOP + 48);

    // Sliding wood hallway door
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(1198, FLOOR_TOP - 122, 118, 122);
    ctx.fillStyle = '#B8946F';
    ctx.fillRect(1204, FLOOR_TOP - 116, 106, 112);
    ctx.fillStyle = 'rgba(246, 224, 198, 0.72)';
    ctx.fillRect(1214, FLOOR_TOP - 104, 38, 62);
    ctx.fillRect(1262, FLOOR_TOP - 104, 38, 62);
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 2;
    ctx.strokeRect(1257, FLOOR_TOP - 116, 1, 112);
    ctx.fillStyle = '#6B5239';
    ctx.fillRect(1248, FLOOR_TOP - 42, 4, 14);
  }

  private drawFramedSign(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string
  ) {
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = '#2A2F36';
    ctx.font = 'bold 19px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
    ctx.fillStyle = PALETTE.terra;
    ctx.fillRect(x + w - 18, y + h - 18, 7, 7);
  }

  private drawSideWallsAndProps(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP, WALL_CAP, FLOOR_BOTTOM - WALL_TOP + WALL_CAP);
    for (let i = 0; i < 3; i++) {
      const wy = FLOOR_TOP + 54 + i * 168;
      ctx.fillStyle = '#F9D6B0';
      ctx.fillRect(WALL_LEFT - 14, wy, 14, 118);
      ctx.fillStyle = 'rgba(255, 245, 224, 0.9)';
      ctx.fillRect(WALL_LEFT - 8, wy + 2, 4, 114);
      ctx.fillStyle = PALETTE.woodDark;
      ctx.fillRect(WALL_LEFT - 2, wy - 4, 8, 126);
    }

    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_RIGHT, WALL_TOP, WALL_CAP, FLOOR_BOTTOM - WALL_TOP + WALL_CAP);

    ctx.fillStyle = '#4B433B';
    ctx.fillRect(WALL_LEFT - WALL_CAP, FLOOR_BOTTOM, WALL_RIGHT - WALL_LEFT + WALL_CAP * 2, WALL_CAP);

    // Small wooden locker bank on right wall side
    for (let i = 0; i < 4; i++) {
      const lx = WALL_RIGHT - 34;
      const ly = FLOOR_TOP + 90 + i * 76;
      ctx.fillStyle = '#9C7C5D';
      ctx.fillRect(lx, ly, 32, 70);
      ctx.strokeStyle = PALETTE.woodDark;
      ctx.lineWidth = 2;
      ctx.strokeRect(lx, ly, 32, 70);
      ctx.fillStyle = '#C9B8A3';
      ctx.fillRect(lx + 4, ly + 8, 24, 54);
      ctx.fillStyle = '#5B534A';
      ctx.fillRect(lx + 8, ly + 32, 4, 6);
    }
  }

  private drawChalkboardFrame(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(BOARD_X - 12, BOARD_Y - 12, BOARD_W + 24, BOARD_H + 24);
    ctx.fillStyle = PALETTE.woodMain;
    ctx.fillRect(BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16);

    ctx.fillStyle = this.patterns.chalkboard ?? PALETTE.chalkboard;
    ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(BOARD_X - 14, BOARD_Y + BOARD_H + 8, BOARD_W + 28, 12);
    ctx.fillStyle = '#F1EFEA';
    ctx.fillRect(BOARD_X + 26, BOARD_Y + BOARD_H + 5, 18, 4);
    ctx.fillStyle = '#F5CE52';
    ctx.fillRect(BOARD_X + 52, BOARD_Y + BOARD_H + 5, 14, 4);
    ctx.fillStyle = '#3C4A58';
    ctx.fillRect(BOARD_X + BOARD_W - 64, BOARD_Y + BOARD_H + 1, 34, 9);
    ctx.fillStyle = '#C97B48';
    ctx.fillRect(BOARD_X + BOARD_W - 64, BOARD_Y + BOARD_H - 1, 34, 3);
  }

  private drawChalkboardText(ctx: CanvasRenderingContext2D) {
    const { rules, countdown } = this.snap;
    const v = validateRules(rules);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.fillStyle = PALETTE.chalkWhite;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('放課後ホームルーム · 文化祭ルール', BOARD_X + 22, BOARD_Y + 14);

    ctx.strokeStyle = 'rgba(241, 239, 234, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(BOARD_X + 20, BOARD_Y + 38);
    ctx.lineTo(BOARD_X + BOARD_W - 20, BOARD_Y + 38);
    ctx.stroke();

    const drawChalkItem = (label: string, val: string, x: number, y: number, highlight = false) => {
      ctx.fillStyle = 'rgba(241, 239, 234, 0.78)';
      ctx.font = '13px sans-serif';
      ctx.fillText(label, x, y);
      const lw = ctx.measureText(label).width;
      ctx.fillStyle = highlight ? PALETTE.chalkYellow : PALETTE.chalkWhite;
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(val, x + lw + 6, y - 0.5);
      if (highlight) {
        const vw = ctx.measureText(val).width;
        ctx.strokeStyle = PALETTE.chalkYellow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + lw + 5, y + 16);
        ctx.lineTo(x + lw + 7 + vw, y + 15.2);
        ctx.stroke();
      }
    };

    drawChalkItem('人数', `${rules.maxPlayers}名`, BOARD_X + 20, BOARD_Y + 50, true);
    drawChalkItem('悪戯屋', `${rules.pranksterCount}`, BOARD_X + 106, BOARD_Y + 50, true);
    drawChalkItem('新聞', `${rules.newspaperCount}`, BOARD_X + 190, BOARD_Y + 50, rules.newspaperCount > 0);
    drawChalkItem('整備', `${rules.engineerCount}`, BOARD_X + 266, BOARD_Y + 50, rules.engineerCount > 0);
    drawChalkItem('保健', `${rules.scientistCount}`, BOARD_X + 342, BOARD_Y + 50, rules.scientistCount > 0);
    drawChalkItem('生徒', `${Math.max(0, v.studentCount)}`, BOARD_X + 418, BOARD_Y + 50, false);

    drawChalkItem('タスク', `${rules.taskCount}個`, BOARD_X + 20, BOARD_Y + 78, true);
    drawChalkItem('イタズラCD', `${rules.killCooldownSec}秒`, BOARD_X + 126, BOARD_Y + 78, true);
    drawChalkItem('射程', killRangeLabel(rules.killRange), BOARD_X + 265, BOARD_Y + 78, false);
    drawChalkItem('視界', `${rules.studentVision.toFixed(2)}/${rules.pranksterVision.toFixed(2)}`, BOARD_X + 348, BOARD_Y + 78, false);

    drawChalkItem('議論/投票', `${rules.discussionSec}/${rules.votingSec}s`, BOARD_X + 22, BOARD_Y + 106, false);
    drawChalkItem('役職公開', rules.confirmEjects ? 'ON' : 'OFF', BOARD_X + 172, BOARD_Y + 106, rules.confirmEjects);
    drawChalkItem('匿名投票', rules.anonymousVotes ? 'ON' : 'OFF', BOARD_X + 282, BOARD_Y + 106, rules.anonymousVotes);
    drawChalkItem('バー', taskBarModeLabel(rules.taskBarMode), BOARD_X + 392, BOARD_Y + 106, false);
    drawChalkItem('AI', cpuDifficultyLabel(rules.cpuDifficulty), BOARD_X + 482, BOARD_Y + 106, false);

    if (countdown !== null) {
      ctx.fillStyle = PALETTE.chalkYellow;
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`開始まで ${countdown}秒`, BOARD_X + BOARD_W - 22, BOARD_Y + 13);
    }
  }

  private drawFootstepPuffs(ctx: CanvasRenderingContext2D) {
    for (const p of this.puffs) {
      const a = Math.max(0, 1 - p.life / p.maxLife) * 0.32;
      ctx.fillStyle = `rgba(241, 232, 214, ${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawYSortedWorld(ctx: CanvasRenderingContext2D) {
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];

    items.push({
      y: FLOOR_TOP + 62,
      draw: () => this.drawPodium(ctx, WORLD_W / 2, FLOOR_TOP + 40),
    });

    for (const d of LOBBY_DESKS) {
      items.push({
        y: d.y + d.h,
        draw: () => this.drawDesk(ctx, d),
      });
    }

    const now = Date.now();
    for (let i = 0; i < this.snap.players.length; i++) {
      const p = this.snap.players[i];
      const isLocal = p.id === this.snap.localPlayerId;
      const smooth = isLocal ? null : this.remoteSmooth.get(p.id);

      const drawX = isLocal ? this.localKin.x : smooth?.x ?? p.x;
      const drawY = isLocal ? this.localKin.y : smooth?.y ?? p.y;
      const facing = isLocal ? this.localKin.facing : smooth?.facing ?? p.facing;
      const moving = isLocal ? this.localKin.moving : smooth?.moving ?? p.moving;
      const speedRatio = isLocal ? this.localKin.speedRatio : moving ? 0.85 : 0;
      const walkPhase = isLocal ? this.localKin.walkPhase : smooth?.walkPhase;

      items.push({
        y: drawY,
        draw: () =>
          drawStudentCharacter(ctx, drawX, drawY, {
            appearance: p.appearance,
            facing,
            moving,
            speedRatio,
            walkPhase,
            elapsed: this.elapsed,
            blinkSeed: i * 1.37,
            editingBoard: p.editingBoard,
            isLocal,
            scale: 1,
            showRing: true,
            showShadow: true,
            nameLabel: p.name,
            isHost: p.isHost,
            bubbleText: p.bubbleText,
            bubbleActive: Boolean(p.bubbleText && p.bubbleUntil && p.bubbleUntil > now),
          }),
      });
    }

    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();
  }

  private drawPodium(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    const w = 128;
    const h = 44;
    ctx.fillStyle = 'rgba(42, 30, 20, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, w * 0.56, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(cx - w / 2, cy - 6, w, 34);
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(cx - w / 2 - 4, cy - h / 2, w + 8, 22);
    ctx.strokeStyle = '#604731';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - w / 2 - 4, cy - h / 2, w + 8, 22);
    ctx.fillStyle = PALETTE.sage;
    ctx.fillRect(cx - 20, cy - 16, 30, 14);
  }

  private drawDesk(ctx: CanvasRenderingContext2D, d: DeskSpec) {
    ctx.fillStyle = 'rgba(42, 30, 20, 0.2)';
    ctx.beginPath();
    ctx.roundRect(d.x + 6, d.y + 18, d.w - 4, d.h - 10, 6);
    ctx.fill();

    ctx.fillStyle = '#4B5563';
    ctx.fillRect(d.x + 10, d.y + d.h - 22, 5, 22);
    ctx.fillRect(d.x + d.w - 15, d.y + d.h - 22, 5, 22);

    ctx.fillStyle = '#6C737E';
    ctx.fillRect(d.x + 8, d.y + 10, d.w - 16, 12);

    ctx.fillStyle = PALETTE.woodLight;
    ctx.beginPath();
    ctx.roundRect(d.x, d.y - 6, d.w, 26, 4);
    ctx.fill();
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (d.hasBook) {
      ctx.fillStyle = d.bookColor ?? PALETTE.dustyBlue;
      ctx.fillRect(d.x + 22, d.y, 26, 14);
      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(d.x + 24, d.y + 11, 22, 2);
    }
  }

  private drawDustMotes(ctx: CanvasRenderingContext2D) {
    for (const m of this.dust) {
      const pulse = 0.55 + Math.sin(this.elapsed * 2 + m.phase) * 0.45;
      ctx.fillStyle = `rgba(255, 236, 204, ${m.a * pulse})`;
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
