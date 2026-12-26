import { LobbyRules, PlayerState } from './types';
import { PALETTE } from './palette';
import {
  cpuDifficultyLabel,
  killRangeLabel,
  taskBarModeLabel,
  validateRules,
} from './rules';
import { CachedPatterns, buildCachedPatterns } from './textures';

export interface LobbyCanvasSnapshot {
  rules: LobbyRules;
  players: PlayerState[];
  localPlayerId: string;
  editingBoard: boolean;
  countdown: number | null;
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

interface DeskProp {
  x: number;
  y: number;
  w: number;
  h: number;
  hasBook?: boolean;
  bookColor?: string;
}

const WORLD_W = 1480;
const WORLD_H = 920;
const WALL_LEFT = 110;
const WALL_RIGHT = 1370;
const WALL_TOP = 88;
const WALL_FRONT_H = 198; // 2.5D front face of north wall
const FLOOR_TOP = WALL_TOP + WALL_FRONT_H;
const FLOOR_BOTTOM = 845;
const WALL_CAP = 26;

// Chalkboard coordinates on north wall
const BOARD_X = 435;
const BOARD_Y = WALL_TOP + 42;
const BOARD_W = 610;
const BOARD_H = 136;

// Spacious perimeter desks so up to 20 students gather comfortably in the center
const DESKS: DeskProp[] = [
  { x: 175, y: 405, w: 96, h: 48, hasBook: true, bookColor: '#5B82A6' },
  { x: 175, y: 525, w: 96, h: 48 },
  { x: 175, y: 645, w: 96, h: 48, hasBook: true, bookColor: '#D4655A' },
  { x: 1205, y: 405, w: 96, h: 48 },
  { x: 1205, y: 525, w: 96, h: 48, hasBook: true, bookColor: '#6BA38D' },
  { x: 1205, y: 645, w: 96, h: 48 },
  { x: 255, y: 745, w: 96, h: 48 },
  { x: 425, y: 745, w: 96, h: 48, hasBook: true, bookColor: '#E5B94E' },
  { x: 960, y: 745, w: 96, h: 48 },
  { x: 1130, y: 745, w: 96, h: 48 },
];

export const LOBBY_ROOM_BOUNDS = {
  minX: WALL_LEFT + 44,
  maxX: WALL_RIGHT - 44,
  minY: FLOOR_TOP + 54,
  maxY: FLOOR_BOTTOM - 36,
};

/**
 * Isolated 2.5D Canvas 2D classroom lobby renderer.
 * - Full devicePixelRatio scaling
 * - Offscreen-cached procedural textures
 * - Smooth exponential camera pan/zoom onto the chalkboard when editing rules
 * - Live chalk summary on the 2.5D blackboard synced with LobbyRules
 * - Sunset light shafts, floating dust particles, and Y-sorted desks/avatars
 */
export class LobbyClassroomRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private patterns: CachedPatterns;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private width = 1440;
  private height = 900;
  private dpr = 1;
  private camX = WORLD_W / 2;
  private camY = WORLD_H / 2 + 28;
  private camZoom = 1;
  private dust: DustMote[] = [];
  private snap: LobbyCanvasSnapshot;
  private resizeObs: ResizeObserver;
  private onVisibilityChange: () => void;
  private staticWorldCanvas: HTMLCanvasElement;
  private sunsetLayerCanvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, initial: LobbyCanvasSnapshot) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.snap = initial;
    this.patterns = buildCachedPatterns(ctx);
    this.staticWorldCanvas = this.bakeStaticWorld();
    this.sunsetLayerCanvas = this.bakeSunsetLayer();

    for (let i = 0; i < 42; i++) {
      this.dust.push({
        x: WALL_LEFT + Math.random() * (WALL_RIGHT - WALL_LEFT),
        y: WALL_TOP + Math.random() * (FLOOR_BOTTOM - WALL_TOP),
        vx: 8 + Math.random() * 14,
        vy: -3 + Math.random() * 7,
        r: 1.2 + Math.random() * 2.2,
        a: 0.2 + Math.random() * 0.42,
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
    this.snap = next;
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
  }

  private loop = (ts: number) => {
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.updateCamera(dt);
    this.updateDust(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private updateCamera(dt: number) {
    const baseFit = Math.max(this.width / WORLD_W, this.height / WORLD_H) * 0.96;
    let targetX = WORLD_W / 2;
    let targetY = WORLD_H / 2 + 12;
    let targetZoom = Math.max(0.62, Math.min(1.18, baseFit));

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

  private updateDust(dt: number) {
    for (const m of this.dust) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(this.elapsed * 1.1 + m.phase) * 4) * dt;
      if (m.x > WALL_RIGHT + 20) m.x = WALL_LEFT - 10;
      if (m.y < WALL_TOP) m.y = FLOOR_BOTTOM - 20;
      if (m.y > FLOOR_BOTTOM) m.y = WALL_TOP + 20;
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

    // Outer midnight backdrop beyond school walls
    ctx.fillStyle = PALETTE.shadowMidnight;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    ctx.drawImage(this.staticWorldCanvas, 0, 0);
    this.drawChalkboardText(ctx);
    this.drawYSortedWorld(ctx);
    ctx.drawImage(this.sunsetLayerCanvas, 0, 0);
    this.drawDustMotes(ctx);

    ctx.restore();
  }

  private drawFloor(ctx: CanvasRenderingContext2D) {
    // Wood flooring with cached procedural plank pattern
    ctx.save();
    ctx.fillStyle = this.patterns.woodFloor ?? PALETTE.floorBase;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, FLOOR_BOTTOM - FLOOR_TOP);

    // Soft ambient occlusion strip along north wall baseboard
    const ao = ctx.createLinearGradient(0, FLOOR_TOP, 0, FLOOR_TOP + 34);
    ao.addColorStop(0, 'rgba(42, 30, 20, 0.28)');
    ao.addColorStop(1, 'rgba(42, 30, 20, 0)');
    ctx.fillStyle = ao;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, 34);

    // Subtle warm sunset window glow pools across floor
    const poolGrad = ctx.createLinearGradient(WALL_LEFT, FLOOR_TOP, WALL_LEFT + 720, FLOOR_BOTTOM);
    poolGrad.addColorStop(0, 'rgba(255, 206, 154, 0.22)');
    poolGrad.addColorStop(0.55, 'rgba(242, 166, 121, 0.08)');
    poolGrad.addColorStop(1, 'rgba(106, 93, 123, 0.08)');
    ctx.fillStyle = poolGrad;
    ctx.fillRect(WALL_LEFT, FLOOR_TOP, WALL_RIGHT - WALL_LEFT, FLOOR_BOTTOM - FLOOR_TOP);

    // Floor center subtle chalk emblem circle where students gather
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
    // Upper plaster face
    ctx.fillStyle = this.patterns.plaster ?? PALETTE.wallUpper;
    ctx.fillRect(WALL_LEFT, WALL_TOP, WALL_RIGHT - WALL_LEFT, WALL_FRONT_H - 68);

    // Wainscot lower wood/cream trim
    ctx.fillStyle = this.patterns.wainscot ?? PALETTE.wallLower;
    ctx.fillRect(WALL_LEFT, WALL_TOP + WALL_FRONT_H - 68, WALL_RIGHT - WALL_LEFT, 68);

    // Chair rail & baseboard
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(WALL_LEFT, WALL_TOP + WALL_FRONT_H - 72, WALL_RIGHT - WALL_LEFT, 6);
    ctx.fillRect(WALL_LEFT, FLOOR_TOP - 10, WALL_RIGHT - WALL_LEFT, 10);

    // Thick 2.5D top cap on north wall
    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP - WALL_CAP, WALL_RIGHT - WALL_LEFT + WALL_CAP * 2, WALL_CAP);
    ctx.fillStyle = '#6D6258';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP - 4, WALL_RIGHT - WALL_LEFT + WALL_CAP * 2, 4);

    // Framed school clock above chalkboard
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
    // Hour marks
    ctx.fillStyle = '#3B424D';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 12.5, cy + Math.sin(a) * 12.5, i % 3 === 0 ? 1.5 : 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    // Clock hands (16:45 after-school vibe!)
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

    // Framed calligraphy motto "自主自律" on left side of chalkboard
    this.drawFramedSign(ctx, 210, WALL_TOP + 46, 132, 48, '自主自律');

    // Hanging speaker & notice bulletin sheet on right of chalkboard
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

    // Small class sign near hallway door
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

    // Sliding wood door on right wall edge (back wall entrance)
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(1198, FLOOR_TOP - 122, 118, 122);
    ctx.fillStyle = '#B8946F';
    ctx.fillRect(1204, FLOOR_TOP - 116, 106, 112);
    // Frosted door glass panes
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
    // Tiny red hanko seal
    ctx.fillStyle = PALETTE.terra;
    ctx.fillRect(x + w - 18, y + h - 18, 7, 7);
  }

  private drawSideWallsAndProps(ctx: CanvasRenderingContext2D) {
    // Left wall thick cap with sunset windows glowing warmly
    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_LEFT - WALL_CAP, WALL_TOP, WALL_CAP, FLOOR_BOTTOM - WALL_TOP + WALL_CAP);
    for (let i = 0; i < 3; i++) {
      const wy = FLOOR_TOP + 54 + i * 168;
      ctx.fillStyle = '#F9D6B0';
      ctx.fillRect(WALL_LEFT - 14, wy, 14, 118);
      ctx.fillStyle = 'rgba(255, 245, 224, 0.9)';
      ctx.fillRect(WALL_LEFT - 8, wy + 2, 4, 114);
      // Window sill
      ctx.fillStyle = PALETTE.woodDark;
      ctx.fillRect(WALL_LEFT - 2, wy - 4, 8, 126);
    }

    // Right wall thick cap
    ctx.fillStyle = '#534A42';
    ctx.fillRect(WALL_RIGHT, WALL_TOP, WALL_CAP, FLOOR_BOTTOM - WALL_TOP + WALL_CAP);

    // Bottom wall thick cap (cuts cleanly as foreground frame)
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
    // Wooden outer frame
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(BOARD_X - 12, BOARD_Y - 12, BOARD_W + 24, BOARD_H + 24);
    ctx.fillStyle = PALETTE.woodMain;
    ctx.fillRect(BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16);

    // Slate green textured surface
    ctx.fillStyle = this.patterns.chalkboard ?? PALETTE.chalkboard;
    ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

    // Chalk ledge + tiny chalk sticks & eraser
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
    // Live synced rule summary in chalk!
    const { rules, countdown } = this.snap;
    const v = validateRules(rules);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.fillStyle = PALETTE.chalkWhite;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('放課後ホームルーム · 文化祭ルール', BOARD_X + 22, BOARD_Y + 14);

    // Subtle chalk divider line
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

    // Row 1
    drawChalkItem('人数', `${rules.maxPlayers}名`, BOARD_X + 22, BOARD_Y + 50, true);
    drawChalkItem('イタズラ屋', `${rules.pranksterCount}`, BOARD_X + 125, BOARD_Y + 50, true);
    drawChalkItem('新聞部', `${rules.newspaperCount}`, BOARD_X + 245, BOARD_Y + 50, rules.newspaperCount > 0);
    drawChalkItem('占い師', `${rules.seerCount}`, BOARD_X + 345, BOARD_Y + 50, rules.seerCount > 0);
    drawChalkItem('生徒', `${Math.max(0, v.studentCount)}`, BOARD_X + 448, BOARD_Y + 50, false);

    // Row 2
    drawChalkItem('タスク', `${rules.taskCount}個`, BOARD_X + 22, BOARD_Y + 78, true);
    drawChalkItem('反省文CD', `${rules.killCooldownSec}秒`, BOARD_X + 130, BOARD_Y + 78, true);
    drawChalkItem('射程', killRangeLabel(rules.killRange), BOARD_X + 265, BOARD_Y + 78, false);
    drawChalkItem('視界', `${rules.studentVision.toFixed(2)}/${rules.pranksterVision.toFixed(2)}`, BOARD_X + 348, BOARD_Y + 78, false);

    // Row 3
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

  private drawYSortedWorld(ctx: CanvasRenderingContext2D) {
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];

    // Teacher podium centered in front of blackboard
    items.push({
      y: FLOOR_TOP + 62,
      draw: () => this.drawPodium(ctx, WORLD_W / 2, FLOOR_TOP + 40),
    });

    // Perimeter classroom desks
    for (const d of DESKS) {
      items.push({
        y: d.y + d.h,
        draw: () => this.drawDesk(ctx, d),
      });
    }

    // Players (2.5D stylized students)
    const now = Date.now();
    for (let i = 0; i < this.snap.players.length; i++) {
      const p = this.snap.players[i];
      items.push({
        y: p.y,
        draw: () => this.drawAvatar(ctx, p, p.id === this.snap.localPlayerId, i, now),
      });
    }

    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();
  }

  private drawPodium(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    const w = 128;
    const h = 44;
    // Shadow
    ctx.fillStyle = 'rgba(42, 30, 20, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, w * 0.56, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // Front face
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(cx - w / 2, cy - 6, w, 34);
    // Top cap
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(cx - w / 2 - 4, cy - h / 2, w + 8, 22);
    ctx.strokeStyle = '#604731';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - w / 2 - 4, cy - h / 2, w + 8, 22);
    // Attendance book
    ctx.fillStyle = PALETTE.sage;
    ctx.fillRect(cx - 20, cy - 16, 30, 14);
  }

  private drawDesk(ctx: CanvasRenderingContext2D, d: DeskProp) {
    // Ground shadow
    ctx.fillStyle = 'rgba(42, 30, 20, 0.2)';
    ctx.beginPath();
    ctx.roundRect(d.x + 6, d.y + 18, d.w - 4, d.h - 10, 6);
    ctx.fill();

    // Steel legs
    ctx.fillStyle = '#4B5563';
    ctx.fillRect(d.x + 10, d.y + d.h - 22, 5, 22);
    ctx.fillRect(d.x + d.w - 15, d.y + d.h - 22, 5, 22);

    // Cubby shelf front
    ctx.fillStyle = '#6C737E';
    ctx.fillRect(d.x + 8, d.y + 10, d.w - 16, 12);

    // Wooden desk top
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

  /** Friendly 2.3-head stylized lobby avatar (upgraded further in Phase 2 mirror editor). */
  private drawAvatar(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    isLocal: boolean,
    idx: number,
    now: number
  ) {
    const a = p.appearance;
    const bob = p.moving
      ? Math.abs(Math.sin(this.elapsed * 10 + idx)) * 3.5
      : Math.sin(this.elapsed * 2.2 + idx * 1.1) * 1.3;
    const blink = Math.sin(this.elapsed * 1.35 + idx * 2.9) > 0.965;
    const x = p.x;
    const y = p.y;

    ctx.save();
    ctx.translate(x, y);

    // Personal color ring
    ctx.strokeStyle = a.color;
    ctx.globalAlpha = isLocal ? 0.92 : 0.62;
    ctx.lineWidth = isLocal ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 9.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Soft contact shadow
    ctx.fillStyle = 'rgba(26, 20, 14, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 18, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bob);

    // Loafers & socks
    ctx.fillStyle = '#3F2D24';
    ctx.beginPath();
    ctx.roundRect(-10, -7, 8, 7, 3);
    ctx.roundRect(2, -7, 8, 7, 3);
    ctx.fill();

    // Socks
    ctx.fillStyle = '#F1EFEA';
    ctx.fillRect(-9, -15, 6, 9);
    ctx.fillRect(3, -15, 6, 9);

    // Skirt or slacks
    ctx.fillStyle = '#334054';
    ctx.strokeStyle = '#232833';
    ctx.lineWidth = 1.6;
    if (a.bottomStyle === 'skirt') {
      ctx.beginPath();
      ctx.moveTo(-13, -24);
      ctx.lineTo(13, -24);
      ctx.lineTo(16, -11);
      ctx.lineTo(-16, -11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-10, -24, 8, 12);
      ctx.fillRect(2, -24, 8, 12);
      ctx.strokeRect(-10, -24, 8, 12);
      ctx.strokeRect(2, -24, 8, 12);
    }

    // Torso (blazer / sweater / shirt)
    ctx.fillStyle = a.blazerOn ? '#2D3A4F' : a.layerStyle !== 'none' ? a.layerColor : '#F1EFEA';
    ctx.beginPath();
    ctx.roundRect(-14, -46, 28, 25, 9);
    ctx.fill();
    ctx.stroke();

    // Collar V + tie/ribbon
    ctx.fillStyle = '#F7F4ED';
    ctx.beginPath();
    ctx.moveTo(-6, -45);
    ctx.lineTo(6, -45);
    ctx.lineTo(0, -34);
    ctx.closePath();
    ctx.fill();

    if (a.neckStyle === 'ribbon') {
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.arc(0, -39, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-7, -42);
      ctx.lineTo(0, -39);
      ctx.lineTo(-7, -36);
      ctx.moveTo(7, -42);
      ctx.lineTo(0, -39);
      ctx.lineTo(7, -36);
      ctx.fill();
    } else if (a.neckStyle === 'tie') {
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.moveTo(-2.5, -41);
      ctx.lineTo(2.5, -41);
      ctx.lineTo(3.5, -28);
      ctx.lineTo(0, -24);
      ctx.lineTo(-3.5, -28);
      ctx.closePath();
      ctx.fill();
    }

    // Arms (host holds yellow chalk up while editing the blackboard!)
    ctx.fillStyle = a.blazerOn ? '#2D3A4F' : '#F1EFEA';
    if (p.editingBoard) {
      ctx.beginPath();
      ctx.roundRect(-19, -43, 6, 18, 3);
      ctx.roundRect(12, -59, 6, 19, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.chalkYellow;
      ctx.fillRect(14, -64, 5, 4);
    } else {
      ctx.beginPath();
      ctx.roundRect(-19, -43, 6, 18, 3);
      ctx.roundRect(13, -43, 6, 18, 3);
      ctx.fill();
      ctx.stroke();
    }

    // Head base
    ctx.fillStyle = a.skinTone;
    ctx.beginPath();
    ctx.arc(0, -61, 18.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft blush cheeks
    ctx.fillStyle = 'rgba(218, 128, 122, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-9.5, -56, 3.8, 2.1, 0, 0, Math.PI * 2);
    ctx.ellipse(9.5, -56, 3.8, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes (soft blink!)
    if (blink) {
      ctx.strokeStyle = '#2B2B34';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, -59.5);
      ctx.lineTo(-4, -59.5);
      ctx.moveTo(4, -59.5);
      ctx.lineTo(9, -59.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = a.eyeColor;
      ctx.beginPath();
      ctx.ellipse(-6.5, -59.5, 2.6, 3.1, 0, 0, Math.PI * 2);
      ctx.ellipse(6.5, -59.5, 2.6, 3.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-5.6, -60.8, 1.0, 0, Math.PI * 2);
      ctx.arc(7.4, -60.8, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glasses accessory
    if (a.accessory === 'glasses') {
      ctx.strokeStyle = '#3C3530';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-6.5, -59.5, 5.2, 0, Math.PI * 2);
      ctx.arc(6.5, -59.5, 5.2, 0, Math.PI * 2);
      ctx.moveTo(-1.3, -59.5);
      ctx.lineTo(1.3, -59.5);
      ctx.stroke();
    }

    // Hair bangs & cap
    ctx.fillStyle = a.hairColor;
    ctx.beginPath();
    ctx.arc(0, -64, 19.6, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(18, -56, 12, -58);
    ctx.quadraticCurveTo(4, -66, -2, -62);
    ctx.quadraticCurveTo(-10, -67, -14, -58);
    ctx.closePath();
    ctx.fill();

    // Subtle hair clip if equipped
    if (a.accessory === 'hairpin') {
      ctx.strokeStyle = PALETTE.terra;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(6, -69);
      ctx.lineTo(13, -67);
      ctx.stroke();
    }

    // Overhead name tag (clean minimal label, zero giant bubble noise)
    ctx.font = 'bold 11.5px sans-serif';
    const label = p.isHost ? `★ ${p.name}` : p.name;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = isLocal ? 'rgba(22, 28, 40, 0.88)' : 'rgba(22, 28, 40, 0.72)';
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 7, -104, tw + 14, 19, 5);
    ctx.fill();
    ctx.fillStyle = isLocal ? PALETTE.chalkYellow : PALETTE.chalkWhite;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, -94.2);

    // Speech bubble above head if speaking
    if (p.bubbleText && p.bubbleUntil && p.bubbleUntil > now) {
      const txt = p.bubbleText.slice(0, 26);
      ctx.font = 'bold 11px sans-serif';
      const bw = Math.max(46, ctx.measureText(txt).width + 18);
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = PALETTE.woodDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -134, bw, 24, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.inkDark;
      ctx.fillText(txt, 0, -122);
    }

    ctx.restore();
  }

  private drawDustMotes(ctx: CanvasRenderingContext2D) {
    // Floating dust motes drifting softly in the sunset rays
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
