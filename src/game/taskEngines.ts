import { TaskDifficulty, MapId } from './types';
import { getDifficultyMultiplier } from './rules';
import { schoolAudio } from './audio';

/** Unified context passed to every reusable tactile task engine. */
export interface TaskMountContext {
  difficulty: TaskDifficulty;
  accentColor?: string;
  sound?: typeof schoolAudio;
  mapId?: MapId;
}

/** Standard task descriptor shared by Part B-1..B-4 mini-games. */
export interface ReusableTaskDescriptor {
  id: string;
  title: string;
  category: string;
  mapTags: MapId[];
  difficulty: TaskDifficulty;
  isCarry: boolean;
  steps: number;
  mount: (
    container: HTMLElement,
    ctx: TaskMountContext,
    onProgress: (ratio: number, label?: string) => void,
    onComplete: () => void,
    onFail?: (reason: string) => void
  ) => () => void;
}

function makeHiDpiCanvas(container: HTMLElement, width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = '100%';
  canvas.style.maxWidth = `${width}px`;
  canvas.style.height = 'auto';
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.touchAction = 'none';
  canvas.style.borderRadius = '8px';
  canvas.style.display = 'block';
  canvas.style.margin = '0 auto';
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  container.innerHTML = '';
  container.appendChild(canvas);
  return { canvas, ctx };
}

function canvasPos(canvas: HTMLCanvasElement, e: PointerEvent, logicalW: number, logicalH: number) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / Math.max(1, r.width)) * logicalW,
    y: ((e.clientY - r.top) / Math.max(1, r.height)) * logicalH,
  };
}

function makeNoteLabel(text: string): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText =
    'font-size:12px;color:#e8e3d9;text-align:center;margin-bottom:8px;line-height:1.45;';
  return el;
}

// =========================================================================
// 1. enginePrecisionDial — ドラッグ回転ノブ・抵抗感・目盛りスナップ・音
// =========================================================================
export function enginePrecisionDial(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    targets: number[]; // e.g. [35, 72, 18] out of 0..99
    onProgress: (ratio: number, label?: string) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const tol = Math.max(2, Math.round(4 * mult.tolerance));
  const W = 320;
  const H = 220;
  const cx = W / 2;
  const cy = 122;
  const R = 74;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);

  let stepIdx = 0;
  let value = 0; // 0..99 continuous
  let lastTickInt = 0;
  let dragging = false;
  let lastAngle = 0;
  let shake = 0;
  let rafId = 0;
  let holdTimer = 0;
  let destroyed = false;

  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#181e29';
    g.fillRect(0, 0, W, H);

    // Subtle graph paper lines
    g.strokeStyle = 'rgba(241,239,234,0.06)';
    g.lineWidth = 1;
    for (let x = 20; x < W; x += 20) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    for (let y = 20; y < H; y += 20) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    const sx = shake > 0 ? Math.sin(performance.now() * 0.08) * shake : 0;
    g.save();
    g.translate(cx + sx, cy);

    // Outer scale ring
    const target = opts.targets[Math.min(stepIdx, opts.targets.length - 1)];
    const dirRight = stepIdx % 2 === 0;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 - Math.PI / 2;
      const isMajor = i % 5 === 0;
      g.strokeStyle = isMajor ? 'rgba(245,206,82,0.75)' : 'rgba(241,239,234,0.28)';
      g.lineWidth = isMajor ? 2.2 : 1;
      g.beginPath();
      g.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4));
      g.lineTo(Math.cos(a) * (R + (isMajor ? 14 : 9)), Math.sin(a) * (R + (isMajor ? 14 : 9)));
      g.stroke();
    }

    // Target wedge arc
    const tA = (target / 100) * Math.PI * 2 - Math.PI / 2;
    const arcSpan = (tol / 100) * Math.PI * 2;
    g.strokeStyle = '#6ba38d';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, R - 4, tA - arcSpan, tA + arcSpan);
    g.stroke();

    // Brushed dial body
    const vA = (value / 100) * Math.PI * 2 - Math.PI / 2;
    const grad = g.createRadialGradient(-16, -20, 8, 0, 0, R - 10);
    grad.addColorStop(0, '#5a6372');
    grad.addColorStop(1, '#262d3a');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, R - 12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f1efea33';
    g.lineWidth = 2;
    g.stroke();

    // Pointer notch
    g.strokeStyle = '#f5ce52';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(Math.cos(vA) * 18, Math.sin(vA) * 18);
    g.lineTo(Math.cos(vA) * (R - 14), Math.sin(vA) * (R - 14));
    g.stroke();

    // Center digital readout
    g.fillStyle = '#f1efea';
    g.font = '700 22px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(Math.round(value) % 100).padStart(2, '0'), 0, 0);
    g.restore();

    // Header
    g.fillStyle = '#f5ce52';
    g.font = '700 12px "Zen Kaku Gothic New", sans-serif';
    g.textAlign = 'center';
    g.fillText(
      `${opts.prompt}  [手順 ${Math.min(stepIdx + 1, opts.targets.length)}/${opts.targets.length}: ${dirRight ? '右回し→' : '←左回し'} ${String(target).padStart(2, '0')}]`,
      cx,
      20
    );

    if (holdTimer > 0) {
      g.fillStyle = '#6ba38d';
      g.fillRect(cx - 50, H - 14, Math.min(100, holdTimer * 180), 6);
    }
  };

  const loop = () => {
    if (destroyed) return;
    if (shake > 0) shake = Math.max(0, shake - 0.35);
    const target = opts.targets[stepIdx];
    const diff = Math.min(Math.abs(value - target), 100 - Math.abs(value - target));
    if (stepIdx < opts.targets.length && diff <= tol && !dragging) {
      holdTimer += 0.016;
      if (holdTimer >= 0.45) {
        holdTimer = 0;
        schoolAudio.playSnap();
        stepIdx++;
        opts.onProgress(stepIdx / opts.targets.length);
        if (stepIdx >= opts.targets.length) {
          draw();
          opts.onComplete();
          return;
        }
      }
    } else if (!dragging && diff > tol) {
      holdTimer = Math.max(0, holdTimer - 0.04);
    }
    draw();
    rafId = requestAnimationFrame(loop);
  };

  const onDown = (e: PointerEvent) => {
    const p = canvasPos(canvas, e, W, H);
    dragging = true;
    lastAngle = Math.atan2(p.y - cy, p.x - cx);
    canvas.setPointerCapture(e.pointerId);
    schoolAudio.playClick();
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const p = canvasPos(canvas, e, W, H);
    const a = Math.atan2(p.y - cy, p.x - cx);
    let da = a - lastAngle;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    lastAngle = a;
    // Slight tactile resistance
    value = (value + (da / (Math.PI * 2)) * 92 + 100) % 100;
    const tickInt = Math.floor(value / 2.5);
    if (tickInt !== lastTickInt) {
      lastTickInt = tickInt;
      const target = opts.targets[stepIdx] ?? 0;
      const near = Math.min(Math.abs(value - target), 100 - Math.abs(value - target)) <= tol;
      if (near) {
        shake = 1.4;
        schoolAudio.playDialTick(1);
      } else {
        schoolAudio.playDialTick(0);
      }
    }
  };
  const onUp = () => {
    dragging = false;
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  rafId = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
  };
}

// =========================================================================
// 2. engineDragSnap — 複数パーツドラッグ・回転補正・順序磁石スナップ
// =========================================================================
export function engineDragSnap(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    parts: Array<{ id: string; label: string; color: string; w: number; h: number; slotX: number; slotY: number }>;
    ordered?: boolean;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const snapDist = 28 * mult.tolerance;
  const W = 340;
  const H = 220;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);

  const items = opts.parts.map((p, i) => ({
    ...p,
    x: 46 + (i % 3) * 112 + (i % 2) * 14,
    y: H - 36 - Math.floor(i / 3) * 32,
    snapped: false,
    orderIdx: i,
  }));
  let activeId: string | null = null;
  let offX = 0;
  let offY = 0;
  let nextOrder = 0;

  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#19202c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5ce52';
    g.font = '700 12px "Zen Kaku Gothic New", sans-serif';
    g.textAlign = 'center';
    g.fillText(opts.prompt, W / 2, 18);

    // Slots
    items.forEach((it, idx) => {
      g.save();
      g.setLineDash([4, 3]);
      g.strokeStyle = opts.ordered && idx === nextOrder ? '#f5ce52' : 'rgba(241,239,234,0.34)';
      g.lineWidth = opts.ordered && idx === nextOrder ? 2.2 : 1.3;
      g.strokeRect(it.slotX - it.w / 2, it.slotY - it.h / 2, it.w, it.h);
      g.setLineDash([]);
      g.fillStyle = 'rgba(241,239,234,0.45)';
      g.font = '600 10px sans-serif';
      g.fillText(opts.ordered ? `${idx + 1}. ${it.label}` : it.label, it.slotX, it.slotY + 3);
      g.restore();
    });

    // Draggable parts
    items.forEach((it) => {
      g.save();
      g.fillStyle = it.color;
      g.strokeStyle = it.snapped ? '#6ba38d' : '#f1efea99';
      g.lineWidth = it.snapped ? 2.5 : 1.5;
      g.beginPath();
      g.roundRect(it.x - it.w / 2, it.y - it.h / 2, it.w, it.h, 5);
      g.fill();
      g.stroke();
      g.fillStyle = '#1a202c';
      g.font = '700 11px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(it.label, it.x, it.y);
      g.restore();
    });
  };

  const onDown = (e: PointerEvent) => {
    const p = canvasPos(canvas, e, W, H);
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.snapped) continue;
      if (Math.abs(p.x - it.x) <= it.w / 2 + 8 && Math.abs(p.y - it.y) <= it.h / 2 + 8) {
        activeId = it.id;
        offX = p.x - it.x;
        offY = p.y - it.y;
        canvas.setPointerCapture(e.pointerId);
        schoolAudio.playClick();
        return;
      }
    }
  };
  const onMove = (e: PointerEvent) => {
    if (!activeId) return;
    const it = items.find((i) => i.id === activeId);
    if (!it) return;
    const p = canvasPos(canvas, e, W, H);
    it.x = Math.max(it.w / 2, Math.min(W - it.w / 2, p.x - offX));
    it.y = Math.max(28, Math.min(H - it.h / 2, p.y - offY));
    draw();
  };
  const onUp = () => {
    if (!activeId) return;
    const it = items.find((i) => i.id === activeId);
    activeId = null;
    if (!it) return;
    const d = Math.hypot(it.x - it.slotX, it.y - it.slotY);
    if (d <= snapDist) {
      if (opts.ordered && it.orderIdx !== nextOrder) {
        schoolAudio.playErrorBuzz();
        it.y = Math.min(H - 28, it.y + 42);
      } else {
        it.x = it.slotX;
        it.y = it.slotY;
        it.snapped = true;
        nextOrder++;
        schoolAudio.playSnap();
        const doneCount = items.filter((x) => x.snapped).length;
        opts.onProgress(doneCount / items.length);
        if (doneCount === items.length) {
          draw();
          opts.onComplete();
          return;
        }
      }
    }
    draw();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  draw();

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
  };
}

// =========================================================================
// 3. engineBalanceHold — 揺れるターゲットゾーン内にN秒キープ
// =========================================================================
export function engineBalanceHold(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    holdSeconds?: number;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const needSec = opts.holdSeconds ?? 2.4;
  const W = 320;
  const H = 180;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);
  let holding = false;
  let barPos = 0.5;
  let targetPos = 0.5;
  let targetVel = 0.22 * mult.speed;
  const zoneW = Math.min(0.36, 0.24 * mult.tolerance);
  let filled = 0;
  let rafId = 0;
  let lastT = performance.now();
  let destroyed = false;

  const loop = (now: number) => {
    if (destroyed) return;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    targetPos += targetVel * dt;
    if (targetPos < 0.16 || targetPos > 0.84) targetVel = -targetVel;
    targetVel += Math.sin(now * 0.0023) * 0.06 * dt * mult.speed;

    barPos += (holding ? 0.58 : -0.44) * dt;
    barPos = Math.max(0.03, Math.min(0.97, barPos));
    const inside = Math.abs(barPos - targetPos) <= zoneW / 2;
    if (inside) {
      filled = Math.min(1, filled + dt / needSec);
      opts.onProgress(filled);
    } else {
      filled = Math.max(0, filled - dt * 0.12);
    }

    g.clearRect(0, 0, W, H);
    g.fillStyle = '#181e29';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5ce52';
    g.font = '700 12px sans-serif';
    g.textAlign = 'center';
    g.fillText(opts.prompt, W / 2, 24);

    // Track
    const tx = 30;
    const ty = 64;
    const tw = W - 60;
    g.fillStyle = '#2a3342';
    g.fillRect(tx, ty, tw, 36);
    g.fillStyle = inside ? 'rgba(107,163,141,0.75)' : 'rgba(245,206,82,0.42)';
    g.fillRect(tx + (targetPos - zoneW / 2) * tw, ty, zoneW * tw, 36);
    g.fillStyle = inside ? '#f1efea' : '#d4655a';
    g.fillRect(tx + barPos * tw - 4, ty - 6, 8, 48);

    // Fill progress bar
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(tx, 128, tw, 18);
    g.fillStyle = '#6ba38d';
    g.fillRect(tx, 128, tw * filled, 18);
    g.fillStyle = '#f1efea';
    g.font = '700 11px "IBM Plex Mono", monospace';
    g.fillText(`安定度 ${Math.round(filled * 100)}%（画面を長押し）`, W / 2, 162);

    if (filled >= 1) {
      schoolAudio.playSnap();
      opts.onComplete();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };

  const down = (e: PointerEvent) => { holding = true; canvas.setPointerCapture(e.pointerId); schoolAudio.playClick(); };
  const up = () => { holding = false; };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  rafId = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

// =========================================================================
// 4. engineScrubErase — 低解像度汚れ密度グリッド＋端の消し残り判定
// =========================================================================
export function engineScrubErase(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    baseBg: string;
    dirtColor: string;
    thresholdPct?: number;
    spots?: number;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const threshold = Math.min(96, (opts.thresholdPct ?? 88) - (mult.id === 'easy' ? 8 : mult.id === 'hard' ? -4 : 0));
  const W = 340;
  const H = 190;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);
  const gw = 17;
  const gh = 10;
  const grid = new Float32Array(gw * gh);
  const spotCount = opts.spots ?? 7;

  // Populate organic dirt clusters
  let initialDirt = 0;
  for (let s = 0; s < spotCount; s++) {
    const sx = 2 + Math.floor(Math.random() * (gw - 4));
    const sy = 1 + Math.floor(Math.random() * (gh - 2));
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const d = Math.hypot(x - sx, y - sy);
        if (d < 2.2) {
          grid[y * gw + x] = Math.min(1, grid[y * gw + x] + (2.2 - d) * 0.55);
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] > 0.1) initialDirt += grid[i];
  if (initialDirt < 1) initialDirt = 1;

  let wiping = false;
  let lastSfx = 0;

  const draw = () => {
    g.fillStyle = opts.baseBg;
    g.fillRect(0, 0, W, H);
    const cw = W / gw;
    const ch = H / gh;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const amt = grid[y * gw + x];
        if (amt > 0.05) {
          g.globalAlpha = Math.min(0.9, amt);
          g.fillStyle = opts.dirtColor;
          g.beginPath();
          g.ellipse(x * cw + cw / 2, y * ch + ch / 2, cw * 0.62, ch * 0.62, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
    let remaining = 0;
    for (let i = 0; i < grid.length; i++) remaining += grid[i];
    const pct = Math.min(100, Math.round((1 - remaining / initialDirt) * 100));
    g.fillStyle = 'rgba(20,24,32,0.72)';
    g.fillRect(0, 0, W, 24);
    g.fillStyle = '#f5ce52';
    g.font = '700 11.5px sans-serif';
    g.textAlign = 'center';
    g.fillText(`${opts.prompt}（消去率 ${pct}% / 目標 ${threshold}%）`, W / 2, 16);
    opts.onProgress(Math.min(1, pct / threshold));
    if (pct >= threshold) {
      schoolAudio.playSnap();
      opts.onComplete();
    }
  };

  const scrub = (e: PointerEvent) => {
    const p = canvasPos(canvas, e, W, H);
    const gx = (p.x / W) * gw;
    const gy = (p.y / H) * gh;
    let hit = false;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const d = Math.hypot(x + 0.5 - gx, y + 0.5 - gy);
        if (d < 1.9 && grid[y * gw + x] > 0) {
          grid[y * gw + x] = Math.max(0, grid[y * gw + x] - 0.52);
          hit = true;
        }
      }
    }
    if (hit && performance.now() - lastSfx > 95) {
      lastSfx = performance.now();
      schoolAudio.playScrub();
    }
    draw();
  };

  const down = (e: PointerEvent) => { wiping = true; canvas.setPointerCapture(e.pointerId); scrub(e); };
  const move = (e: PointerEvent) => { if (wiping) scrub(e); };
  const up = () => { wiping = false; };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  draw();

  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

// =========================================================================
// 5. engineCircuitWire — 端子接続・通電LED連動
// =========================================================================
export function engineCircuitWire(
  container: HTMLElement,
  _ctx: TaskMountContext,
  opts: {
    prompt: string;
    colors: string[];
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const W = 320;
  const H = 200;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);
  const leftNodes = opts.colors.map((c, i) => ({ color: c, y: 54 + i * 38, id: i }));
  const shuffled = [...opts.colors.map((_, i) => i)].sort(() => Math.random() - 0.5);
  const rightNodes = shuffled.map((colorIdx, i) => ({ color: opts.colors[colorIdx], colorIdx, y: 54 + i * 38 }));
  const links: Record<number, number> = {};
  let dragFrom: number | null = null;
  let dragPos = { x: 0, y: 0 };

  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#181f2c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5ce52';
    g.font = '700 12px sans-serif';
    g.textAlign = 'center';
    g.fillText(opts.prompt, W / 2, 22);

    // Completed wires
    Object.entries(links).forEach(([li, ri]) => {
      const l = leftNodes[Number(li)];
      const r = rightNodes[Number(ri)];
      g.strokeStyle = l.color;
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(46, l.y);
      g.bezierCurveTo(130, l.y, 190, r.y, W - 46, r.y);
      g.stroke();
    });

    if (dragFrom !== null) {
      const l = leftNodes[dragFrom];
      g.strokeStyle = l.color;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(46, l.y);
      g.lineTo(dragPos.x, dragPos.y);
      g.stroke();
    }

    leftNodes.forEach((n) => {
      g.fillStyle = n.color;
      g.beginPath(); g.arc(46, n.y, 12, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f1efea'; g.lineWidth = 2; g.stroke();
    });
    rightNodes.forEach((n, idx) => {
      const linked = Object.values(links).includes(idx);
      g.fillStyle = n.color;
      g.beginPath(); g.arc(W - 46, n.y, 12, 0, Math.PI * 2); g.fill();
      g.strokeStyle = linked ? '#6ba38d' : '#f1efea'; g.lineWidth = linked ? 3.5 : 2; g.stroke();
      // LED indicator
      g.fillStyle = linked ? '#6cf0a8' : '#3a4250';
      g.beginPath(); g.arc(W - 18, n.y, 4.5, 0, Math.PI * 2); g.fill();
    });
  };

  const down = (e: PointerEvent) => {
    const p = canvasPos(canvas, e, W, H);
    const hit = leftNodes.find((n) => Math.hypot(p.x - 46, p.y - n.y) < 22 && links[n.id] === undefined);
    if (hit) {
      dragFrom = hit.id;
      dragPos = p;
      canvas.setPointerCapture(e.pointerId);
      schoolAudio.playClick();
    }
  };
  const move = (e: PointerEvent) => {
    if (dragFrom === null) return;
    dragPos = canvasPos(canvas, e, W, H);
    draw();
  };
  const up = (e: PointerEvent) => {
    if (dragFrom === null) return;
    const p = canvasPos(canvas, e, W, H);
    const hitIdx = rightNodes.findIndex((n) => Math.hypot(p.x - (W - 46), p.y - n.y) < 26);
    if (hitIdx >= 0 && rightNodes[hitIdx].colorIdx === dragFrom) {
      links[dragFrom] = hitIdx;
      schoolAudio.playSnap();
      opts.onProgress(Object.keys(links).length / opts.colors.length);
      if (Object.keys(links).length === opts.colors.length) {
        dragFrom = null;
        draw();
        opts.onComplete();
        return;
      }
    } else if (hitIdx >= 0) {
      schoolAudio.playErrorBuzz();
    }
    dragFrom = null;
    draw();
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  draw();

  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

// =========================================================================
// 6. engineSequenceMemory — 光＋音シーケンス記憶＆複数ラウンド入力
// =========================================================================
export function engineSequenceMemory(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    rounds?: number;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const totalLen = Math.max(3, (opts.rounds ?? 4) + mult.stepDelta);
  const freqs = [392, 493.88, 587.33, 659.25];
  const labels = ['ド', 'ミ', 'ソ', 'ラ'];
  const colors = ['#d4655a', '#e5b94e', '#6ba38d', '#5b82a6'];
  const seq = Array.from({ length: totalLen }, () => Math.floor(Math.random() * 4));
  let step = 0;
  let playing = false;
  let lit = -1;
  let round = 2;
  let destroyed = false;

  container.innerHTML = '';
  container.appendChild(makeNoteLabel(`${opts.prompt}（${totalLen}音）`));
  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;max-width:300px;margin:0 auto;';
  const btns: HTMLButtonElement[] = [];

  const refresh = () => {
    btns.forEach((b, i) => {
      b.style.opacity = lit === i ? '1' : '0.68';
      b.style.transform = lit === i ? 'scale(0.95)' : 'scale(1)';
      b.style.boxShadow = lit === i ? `0 0 18px ${colors[i]}` : 'none';
    });
  };

  const playPreview = () => {
    playing = true;
    step = 0;
    for (let k = 0; k < round; k++) {
      window.setTimeout(() => {
        if (destroyed) return;
        lit = seq[k];
        schoolAudio.playBeep(freqs[lit]);
        refresh();
        window.setTimeout(() => {
          if (destroyed) return;
          lit = -1;
          refresh();
          if (k === round - 1) playing = false;
        }, 260);
      }, 360 + k * 420);
    }
  };

  colors.forEach((col, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = labels[i];
    b.style.cssText = `height:64px;border-radius:8px;background:${col};color:#161b24;font-weight:700;cursor:pointer;border:2px solid rgba(255,255,255,0.28);transition:all .1s;touch-action:none;`;
    b.addEventListener('pointerdown', () => {
      if (playing) return;
      lit = i;
      schoolAudio.playBeep(freqs[i]);
      refresh();
      window.setTimeout(() => { lit = -1; refresh(); }, 160);
      if (seq[step] === i) {
        step++;
        if (step >= round) {
          opts.onProgress(round / totalLen);
          if (round >= totalLen) {
            schoolAudio.playSnap();
            opts.onComplete();
          } else {
            round++;
            window.setTimeout(playPreview, 320);
          }
        }
      } else {
        schoolAudio.playErrorBuzz();
        window.setTimeout(playPreview, 420);
      }
    });
    btns.push(b);
    grid.appendChild(b);
  });
  container.appendChild(grid);
  playPreview();
  return () => { destroyed = true; };
}

// =========================================================================
// 7. engineRuleSort — 条件メモ付きトレイ仕分け（誤分類弾かれ音）
// =========================================================================
export function engineRuleSort(
  container: HTMLElement,
  _ctx: TaskMountContext,
  opts: {
    prompt: string;
    buckets: Array<{ id: string; label: string; color: string }>;
    items: Array<{ id: string; label: string; bucketId: string }>;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  let idx = 0;
  container.innerHTML = '';
  container.appendChild(makeNoteLabel(opts.prompt));

  const card = document.createElement('div');
  card.style.cssText = 'text-align:center;padding:16px 12px;margin:0 auto 12px;max-width:260px;border-radius:8px;background:#f4efe4;color:#232a36;font-weight:700;font-size:15px;border:2px solid #c9b99b;';
  container.appendChild(card);

  const row = document.createElement('div');
  row.style.cssText = `display:grid;grid-template-columns:repeat(${opts.buckets.length},1fr);gap:8px;`;
  container.appendChild(row);

  const updateCard = () => {
    if (idx >= opts.items.length) return;
    card.textContent = `${opts.items[idx].label}  (${idx + 1}/${opts.items.length})`;
  };

  opts.buckets.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = b.label;
    btn.style.cssText = `padding:12px 6px;border-radius:6px;background:${b.color};color:#fff;font-weight:700;font-size:12px;cursor:pointer;border:1px solid rgba(255,255,255,0.25);touch-action:none;`;
    btn.addEventListener('pointerdown', () => {
      const cur = opts.items[idx];
      if (!cur) return;
      if (cur.bucketId === b.id) {
        schoolAudio.playSnap();
        idx++;
        opts.onProgress(idx / opts.items.length);
        if (idx >= opts.items.length) {
          opts.onComplete();
        } else {
          updateCard();
        }
      } else {
        schoolAudio.playErrorBuzz();
        card.style.transform = 'translateX(6px)';
        window.setTimeout(() => { card.style.transform = 'translateX(-6px)'; }, 60);
        window.setTimeout(() => { card.style.transform = 'none'; }, 120);
      }
    });
    row.appendChild(btn);
  });
  updateCard();
  return () => {};
}

// =========================================================================
// 8. engineWaveSync — 周波数/位相オシロスコープ波形同期
// =========================================================================
export function engineWaveSync(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const W = 320;
  const H = 130;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);
  const targetF = 2.2 + Math.floor(Math.random() * 20) / 10;
  const targetP = Math.round(Math.random() * 30) / 10;
  let freq = 1.4;
  let phase = 0;

  const controls = document.createElement('div');
  controls.style.cssText = 'max-width:320px;margin:10px auto 0;display:grid;gap:8px;font-size:12px;';
  container.appendChild(controls);

  const mkSlider = (label: string, min: number, max: number, step: number, val: number, onCh: (v: number) => void) => {
    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:grid;grid-template-columns:64px 1fr;align-items:center;gap:8px;';
    wrap.innerHTML = `<span>${label}</span>`;
    const inp = document.createElement('input');
    inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
    inp.style.accentColor = '#f5ce52';
    inp.addEventListener('input', () => { onCh(parseFloat(inp.value)); schoolAudio.playDialTick(0.4); draw(); });
    wrap.appendChild(inp);
    controls.appendChild(wrap);
  };

  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#121922';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(107,163,141,0.55)';
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const y = H / 2 + Math.sin((x / W) * Math.PI * 2 * targetF + targetP) * 38;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();

    const err = Math.abs(freq - targetF) + Math.abs(phase - targetP) * 0.45;
    const synced = err <= 0.35 * mult.tolerance;
    g.strokeStyle = synced ? '#6cf0a8' : '#f5ce52';
    g.lineWidth = 2.5;
    g.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const y = H / 2 + Math.sin((x / W) * Math.PI * 2 * freq + phase) * 38;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = '#f1efea';
    g.font = '700 11px sans-serif';
    g.textAlign = 'center';
    g.fillText(`${opts.prompt} ${synced ? '✓ 一致！' : ''}`, W / 2, 16);
    opts.onProgress(Math.max(0, Math.min(1, 1 - err / 2.2)));
    if (synced) {
      schoolAudio.playSnap();
      opts.onComplete();
    }
  };

  mkSlider('周波数', 1.0, 4.5, 0.1, freq, (v) => { freq = v; });
  mkSlider('位相', 0, 3.2, 0.1, phase, (v) => { phase = v; });
  draw();
  return () => {};
}

// =========================================================================
// 9. engineCodeDecode — ヒントメモ付きテンキー解除
// =========================================================================
export function engineCodeDecode(
  container: HTMLElement,
  _ctx: TaskMountContext,
  opts: {
    prompt: string;
    code: string;
    clue: string;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  let entered = '';
  container.innerHTML = '';
  container.appendChild(makeNoteLabel(opts.prompt));
  const memo = document.createElement('div');
  memo.textContent = opts.clue;
  memo.style.cssText = 'text-align:center;font-family:"IBM Plex Mono",monospace;font-size:13px;padding:6px 10px;border-radius:6px;background:#f5e6b3;color:#2c261d;font-weight:700;margin-bottom:8px;';
  container.appendChild(memo);

  const disp = document.createElement('div');
  disp.style.cssText = 'text-align:center;font-family:"IBM Plex Mono",monospace;font-size:20px;letter-spacing:0.3em;padding:8px;border-radius:6px;background:#141a24;border:1px solid rgba(255,255,255,0.2);color:#f5ce52;margin-bottom:10px;';
  disp.textContent = '----';
  container.appendChild(disp);

  const pad = document.createElement('div');
  pad.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-width:210px;margin:0 auto;';
  ['1','2','3','4','5','6','7','8','9','C','0','OK'].forEach((k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = k;
    b.style.cssText = `height:40px;border-radius:6px;font-weight:700;cursor:pointer;touch-action:none;background:${k === 'OK' ? '#6ba38d' : k === 'C' ? '#8c4b44' : '#263042'};color:#f1efea;border:1px solid rgba(255,255,255,0.18);`;
    b.addEventListener('pointerdown', () => {
      if (k === 'C') { entered = ''; schoolAudio.playClick(); }
      else if (k === 'OK') {
        if (entered === opts.code) {
          schoolAudio.playSnap();
          opts.onProgress(1);
          opts.onComplete();
          return;
        }
        schoolAudio.playErrorBuzz();
        entered = '';
      } else if (entered.length < opts.code.length) {
        entered += k;
        schoolAudio.playBeep(560 + Number(k) * 35);
      }
      disp.textContent = entered.padEnd(opts.code.length, '_');
      opts.onProgress(entered.length / opts.code.length * 0.85);
    });
    pad.appendChild(b);
  });
  container.appendChild(pad);
  return () => {};
}

// =========================================================================
// 10. engineTiltPhysics — 傾き・重心バランス注ぎ/下ろし
// =========================================================================
export function engineTiltPhysics(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    targetMinPct: number;
    targetMaxPct: number;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  const W = 320;
  const H = 160;
  const { canvas, ctx: g } = makeHiDpiCanvas(container, W, H);
  let tilt = 0;
  let fill = 0;
  let spilled = false;
  let rafId = 0;
  let destroyed = false;

  const slider = document.createElement('input');
  slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = '0';
  slider.style.cssText = 'width:100%;max-width:300px;display:block;margin:10px auto 0;accent-color:#f5ce52;';
  slider.addEventListener('input', () => { tilt = Number(slider.value); });
  container.appendChild(slider);

  const loop = () => {
    if (destroyed) return;
    if (tilt > 84 && !spilled) {
      spilled = true;
      fill = Math.max(0, fill - 24);
      schoolAudio.playShockWarn();
      slider.value = '30';
      tilt = 30;
      window.setTimeout(() => { spilled = false; }, 350);
    } else if (tilt > 22) {
      fill = Math.min(100, fill + (tilt - 18) * 0.015 * mult.speed);
    }

    g.clearRect(0, 0, W, H);
    g.fillStyle = '#181e29';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5ce52';
    g.font = '700 11.5px sans-serif';
    g.textAlign = 'center';
    g.fillText(`${opts.prompt}（傾き ${tilt}%）`, W / 2, 18);

    // Beaker / Basket fill bar
    g.fillStyle = '#283244';
    g.fillRect(110, 36, 100, 96);
    const ty1 = 132 - (opts.targetMaxPct / 100) * 96;
    const ty2 = 132 - (opts.targetMinPct / 100) * 96;
    g.fillStyle = 'rgba(107,163,141,0.38)';
    g.fillRect(110, ty1, 100, ty2 - ty1);
    const fh = (fill / 100) * 96;
    g.fillStyle = tilt > 78 ? '#d4655a' : '#66a9d4';
    g.fillRect(114, 132 - fh, 92, fh);

    opts.onProgress(Math.min(1, fill / opts.targetMinPct));
    if (fill >= opts.targetMinPct && fill <= opts.targetMaxPct && tilt < 28) {
      schoolAudio.playSnap();
      opts.onComplete();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
  return () => { destroyed = true; cancelAnimationFrame(rafId); };
}

// =========================================================================
// 11. engineOrderPuzzle — スロット並べ替え確定
// =========================================================================
export function engineOrderPuzzle(
  container: HTMLElement,
  _ctx: TaskMountContext,
  opts: {
    prompt: string;
    items: string[]; // correct order
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const cur = [...opts.items].sort(() => Math.random() - 0.5);
  if (cur.every((x, i) => x === opts.items[i]) && cur.length > 1) {
    [cur[0], cur[1]] = [cur[1], cur[0]];
  }
  let sel: number | null = null;
  container.innerHTML = '';
  container.appendChild(makeNoteLabel(opts.prompt));
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;gap:6px;max-width:300px;margin:0 auto;';
  container.appendChild(row);

  const render = () => {
    row.innerHTML = '';
    cur.forEach((label, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `${idx + 1}.  ${label}`;
      b.style.cssText = `padding:10px;border-radius:6px;font-weight:700;font-size:13px;cursor:pointer;text-align:left;background:${sel === idx ? '#e5b94e' : '#263042'};color:${sel === idx ? '#1a202c' : '#f1efea'};border:1px solid rgba(255,255,255,0.2);`;
      b.addEventListener('pointerdown', () => {
        schoolAudio.playClick();
        if (sel === null) {
          sel = idx;
        } else {
          [cur[sel], cur[idx]] = [cur[idx], cur[sel]];
          sel = null;
          const okCount = cur.filter((x, i) => x === opts.items[i]).length;
          opts.onProgress(okCount / opts.items.length);
          if (okCount === opts.items.length) {
            schoolAudio.playSnap();
            opts.onComplete();
            return;
          }
        }
        render();
      });
      row.appendChild(b);
    });
  };
  render();
  return () => {};
}

// =========================================================================
// 12. engineHeatBrake — 巻取り/連打＋過熱ブレーキ制御
// =========================================================================
export function engineHeatBrake(
  container: HTMLElement,
  ctx: TaskMountContext,
  opts: {
    prompt: string;
    actionLabel: string;
    onProgress: (ratio: number) => void;
    onComplete: () => void;
  }
): () => void {
  const mult = getDifficultyMultiplier(ctx.difficulty);
  let progress = 0;
  let heat = 0;
  let overheated = false;
  let destroyed = false;

  container.innerHTML = '';
  container.appendChild(makeNoteLabel(opts.prompt));

  const bars = document.createElement('div');
  bars.style.cssText = 'display:grid;gap:8px;max-width:300px;margin:0 auto 12px;font-size:11px;';
  const pWrap = document.createElement('div');
  pWrap.innerHTML = `<div>進行度</div><div style="height:12px;background:#263042;border-radius:6px;overflow:hidden;"><div class="pf" style="height:100%;width:0%;background:#6ba38d;"></div></div>`;
  const hWrap = document.createElement('div');
  hWrap.innerHTML = `<div>負荷・過熱ゲージ（赤前でブレーキ）</div><div style="height:12px;background:#263042;border-radius:6px;overflow:hidden;"><div class="hf" style="height:100%;width:0%;background:#e5b94e;"></div></div>`;
  bars.append(pWrap, hWrap);
  container.appendChild(bars);

  const btnRow = document.createElement('div');
  btnRow.style.cssText = 'display:flex;gap:8px;justify-content:center;';
  const pump = document.createElement('button');
  pump.type = 'button';
  pump.textContent = opts.actionLabel;
  pump.style.cssText = 'padding:12px 20px;border-radius:8px;background:#f5ce52;color:#1a202c;font-weight:700;cursor:pointer;touch-action:none;';
  const brake = document.createElement('button');
  brake.type = 'button';
  brake.textContent = '冷却ブレーキ';
  brake.style.cssText = 'padding:12px 16px;border-radius:8px;background:#486985;color:#fff;font-weight:700;cursor:pointer;touch-action:none;';
  btnRow.append(pump, brake);
  container.appendChild(btnRow);

  const pf = pWrap.querySelector('.pf') as HTMLDivElement;
  const hf = hWrap.querySelector('.hf') as HTMLDivElement;

  const paint = () => {
    pf.style.width = `${Math.min(100, progress)}%`;
    hf.style.width = `${Math.min(100, heat)}%`;
    hf.style.background = overheated ? '#d4655a' : heat > 72 ? '#e58e4e' : '#e5b94e';
  };

  pump.addEventListener('pointerdown', () => {
    if (overheated) { schoolAudio.playErrorBuzz(); return; }
    progress = Math.min(100, progress + 12 / mult.speed * 0.9);
    heat = Math.min(100, heat + 18 * mult.speed);
    schoolAudio.playDialTick(heat / 100);
    if (heat >= 98) {
      overheated = true;
      schoolAudio.playShockWarn();
      window.setTimeout(() => { overheated = false; heat = 45; paint(); }, 650);
    }
    opts.onProgress(progress / 100);
    paint();
    if (progress >= 100) {
      schoolAudio.playSnap();
      opts.onComplete();
    }
  });
  brake.addEventListener('pointerdown', () => {
    heat = Math.max(0, heat - 30);
    overheated = false;
    schoolAudio.playClick();
    paint();
  });

  const iv = window.setInterval(() => {
    if (destroyed) return;
    heat = Math.max(0, heat - 5);
    paint();
  }, 180);
  paint();
  return () => { destroyed = true; window.clearInterval(iv); };
}
