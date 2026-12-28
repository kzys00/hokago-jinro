import {
  ENGINE_COLORS,
  TaskCallbacks,
  TaskMountContext,
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normAngleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** 1. dragSnap — Magnetic drag-and-drop pieces with soft rotation snap correction. */
export function mountDragSnapEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const count = Math.min(4, Math.max(2, ctx.difficulty + 1));
  interface Piece {
    id: number;
    x: number;
    y: number;
    tx: number;
    ty: number;
    angle: number;
    color: string;
    label: string;
    snapped: boolean;
  }

  const colors = [ENGINE_COLORS.blue, ENGINE_COLORS.sage, ENGINE_COLORS.terra, ENGINE_COLORS.yellow];
  const labels = ['国語', '数学', '理科', '社会'];
  const pieces: Piece[] = Array.from({ length: count }, (_, i) => ({
    id: i,
    x: 110 + (i % 2) * 120,
    y: 120 + Math.floor(i / 2) * 110,
    tx: 0,
    ty: 0,
    angle: (i % 2 === 0 ? -0.18 : 0.22),
    color: colors[i % colors.length],
    label: labels[i % labels.length],
    snapped: false,
  }));

  let activeId: number | null = null;
  let dragOx = 0;
  let dragOy = 0;
  let completed = false;
  let rafId = 0;

  const layoutSlots = (w: number, h: number) => {
    const startY = h * 0.24;
    const gap = Math.min(96, (h * 0.56) / Math.max(1, count - 1));
    pieces.forEach((p, i) => {
      p.tx = w * 0.7;
      p.ty = count === 1 ? h / 2 : startY + i * gap;
      if (p.snapped) {
        p.x = p.tx;
        p.y = p.ty;
        p.angle = 0;
      } else if (p.x > w * 0.55) {
        p.x = Math.min(p.x, w * 0.42);
      }
    });
  };

  const surface = createDprCanvasSurface(container, (w, h) => layoutSlots(w, h));
  layoutSlots(surface.getSize().width, surface.getSize().height);
  callbacks.onStep(0, count);

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'plaster');

    // Instruction ribbon
    g.fillStyle = ENGINE_COLORS.ink;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('右の枠へドラッグして揃えてください', w / 2, 26);

    // Target slots
    for (const p of pieces) {
      g.save();
      g.translate(p.tx, p.ty);
      g.strokeStyle = p.snapped ? ENGINE_COLORS.sage : ENGINE_COLORS.woodDark;
      g.lineWidth = p.snapped ? 3 : 2;
      g.setLineDash(p.snapped ? [] : [6, 5]);
      g.beginPath();
      g.roundRect(-62, -24, 124, 48, 8);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(38, 46, 61, 0.35)';
      g.font = 'bold 11px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (!p.snapped) g.fillText(`${p.label}の枠`, 0, 0);
      g.restore();
    }

    // Pieces (draw active last)
    const ordered = [...pieces].sort((a, b) => (a.id === activeId ? 1 : b.id === activeId ? -1 : 0));
    for (const p of ordered) {
      if (p.id !== activeId && !p.snapped) {
        p.angle += ((p.id % 2 === 0 ? -0.14 : 0.16) - p.angle) * 0.1;
      } else if (p.id === activeId) {
        p.angle += (0 - p.angle) * 0.25;
      }
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      if (p.id === activeId) {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.beginPath();
        g.roundRect(-56, -18, 120, 44, 8);
        g.fill();
      }
      g.fillStyle = ENGINE_COLORS.cream;
      g.strokeStyle = p.snapped ? ENGINE_COLORS.sage : ENGINE_COLORS.ink;
      g.lineWidth = p.snapped ? 3 : 2;
      g.beginPath();
      g.roundRect(-60, -22, 120, 44, 8);
      g.fill();
      g.stroke();
      g.fillStyle = p.color;
      g.fillRect(-52, -16, 12, 32);
      g.fillStyle = ENGINE_COLORS.ink;
      g.font = 'bold 13px sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(p.label, -30, 0);
      g.restore();
    }

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (completed) return;
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        if (p.snapped) continue;
        if (Math.abs(x - p.x) <= 64 && Math.abs(y - p.y) <= 28) {
          activeId = p.id;
          dragOx = x - p.x;
          dragOy = y - p.y;
          callbacks.playSfx('pickup');
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (activeId === null || completed) return;
      const p = pieces.find((item) => item.id === activeId);
      if (!p) return;
      const { width: w, height: h } = surface.getSize();
      p.x = clamp(x - dragOx, 62, w - 62);
      p.y = clamp(y - dragOy, 44, h - 32);
    },
    onUp: () => {
      if (activeId === null || completed) return;
      const p = pieces.find((item) => item.id === activeId);
      activeId = null;
      if (!p) return;
      const dist = Math.hypot(p.x - p.tx, p.y - p.ty);
      if (dist <= 52 && normAngleDiff(p.angle, 0) < 0.45) {
        p.x = p.tx;
        p.y = p.ty;
        p.angle = 0;
        p.snapped = true;
        const doneCount = pieces.filter((item) => item.snapped).length;
        callbacks.playSfx('snap', doneCount);
        callbacks.onStep(doneCount, count);
        if (doneCount === count) {
          completed = true;
          callbacks.playSfx('complete');
          window.setTimeout(() => callbacks.onComplete(), 220);
        }
      } else {
        callbacks.playSfx('drop');
      }
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 2. scrubErase — Grid-based chalk/dirt density wiping with brush particles. */
export function mountScrubEraseEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const cols = 14;
  const rows = 8;
  const dirt = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const distCenter = Math.hypot((c - (cols - 1) / 2) / cols, (r - (rows - 1) / 2) / rows);
      dirt[r * cols + c] = distCenter < 0.56 ? 0.65 + ((r * 7 + c * 11) % 5) * 0.08 : 0;
    }
  }
  const initialTotal = dirt.reduce((acc, v) => acc + v, 0);
  const particles: Array<{ x: number; y: number; vx: number; vy: number; life: number }> = [];
  let scrubbing = false;
  let lastPos: { x: number; y: number } | null = null;
  let lastSfxMs = 0;
  let completed = false;
  let rafId = 0;
  let lastPct = -1;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, 100);

  const eraseAt = (px: number, py: number) => {
    const { width: w, height: h } = surface.getSize();
    const padX = 28;
    const padY = 48;
    const bw = Math.max(80, w - padX * 2);
    const bh = Math.max(80, h - padY - 26);
    const cw = bw / cols;
    const ch = bh / rows;

    let erased = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (dirt[idx] <= 0.02) continue;
        const cx = padX + (c + 0.5) * cw;
        const cy = padY + (r + 0.5) * ch;
        const d = Math.hypot(cx - px, cy - py);
        if (d < Math.max(cw, ch) * 1.15) {
          dirt[idx] = Math.max(0, dirt[idx] - 0.36);
          erased = true;
        }
      }
    }

    if (erased) {
      particles.push({
        x: px + (Math.random() - 0.5) * 20,
        y: py + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 40,
        vy: 18 + Math.random() * 28,
        life: 0.45,
      });
      const now = performance.now();
      if (now - lastSfxMs > 95) {
        lastSfxMs = now;
        callbacks.playSfx('scrub');
      }
    }

    const rem = dirt.reduce((acc, v) => acc + v, 0);
    const pct = Math.min(100, Math.round(((initialTotal - rem) / Math.max(0.01, initialTotal)) * 100));
    if (pct !== lastPct) {
      lastPct = pct;
      callbacks.onStep(pct, 100);
    }
    const threshold = ctx.difficulty === 1 ? 82 : ctx.difficulty === 3 ? 92 : 86;
    if (!completed && pct >= threshold) {
      completed = true;
      dirt.fill(0);
      callbacks.onStep(100, 100);
      callbacks.playSfx('complete');
      window.setTimeout(() => callbacks.onComplete(), 220);
    }
  };

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('こすってチョーク汚れを拭き取ってください', w / 2, 28);

    const padX = 28;
    const padY = 48;
    const bw = Math.max(80, w - padX * 2);
    const bh = Math.max(80, h - padY - 26);
    const cw = bw / cols;
    const ch = bh / rows;

    // Faint clean classroom motto beneath chalk dust
    g.fillStyle = 'rgba(245, 206, 82, 0.24)';
    g.font = 'bold 26px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('放課後 掃除当番', w / 2, padY + bh / 2);

    // Dirt density cloud
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const val = dirt[r * cols + c];
        if (val <= 0.02) continue;
        g.fillStyle = `rgba(230, 223, 211, ${Math.min(0.86, val * 0.85)})`;
        g.beginPath();
        g.ellipse(
          padX + (c + 0.5) * cw,
          padY + (r + 0.5) * ch,
          cw * 0.72,
          ch * 0.78,
          0,
          0,
          Math.PI * 2
        );
        g.fill();
      }
    }

    // Floating dust puffs
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * 0.016;
      pt.y += pt.vy * 0.016;
      pt.life -= 0.016;
      if (pt.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      g.fillStyle = `rgba(241, 239, 234, ${pt.life * 0.9})`;
      g.beginPath();
      g.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      g.fill();
    }

    // Virtual chalkboard eraser following pointer
    if (lastPos) {
      g.save();
      g.translate(lastPos.x, lastPos.y);
      g.fillStyle = ENGINE_COLORS.woodLight;
      g.strokeStyle = ENGINE_COLORS.woodDark;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(-24, -14, 48, 28, 5);
      g.fill();
      g.stroke();
      g.fillStyle = ENGINE_COLORS.terra;
      g.fillRect(-20, -4, 40, 8);
      g.restore();
    }

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      scrubbing = true;
      lastPos = { x, y };
      eraseAt(x, y);
    },
    onMove: (x, y) => {
      lastPos = { x, y };
      if (scrubbing && !completed) eraseAt(x, y);
    },
    onUp: () => {
      scrubbing = false;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 3. precisionDial — Tactile rotary dial with detent clicks and target alignment hold. */
export function mountPrecisionDialEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const targetNotch = ctx.difficulty === 1 ? 4 : ctx.difficulty === 3 ? 9 : 7;
  const notches = 12;
  let angle = 0;
  let lastNotch = 0;
  let dragging = false;
  let prevPtrAngle = 0;
  let holdProgress = 0;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, 100);

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'wood');

    const cx = w / 2;
    const cy = h / 2 + 12;
    const r = Math.min(w, h) * 0.3;

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText(`ダイヤルを回し「${targetNotch}」の位置に合わせてキープ`, cx, 26);

    // Outer dial ring & notches
    for (let i = 0; i < notches; i++) {
      const a = (i / notches) * Math.PI * 2 - Math.PI / 2;
      const nx = cx + Math.cos(a) * (r + 18);
      const ny = cy + Math.sin(a) * (r + 18);
      g.fillStyle = i === targetNotch ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
      g.font = i === targetNotch ? 'bold 16px monospace' : 'bold 12px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(i), nx, ny);
    }

    // Hold gauge arc
    const targetAngle = (targetNotch / notches) * Math.PI * 2 - Math.PI / 2;
    const curNotch = ((Math.round((angle / (Math.PI * 2)) * notches) % notches) + notches) % notches;
    const aligned = curNotch === targetNotch;

    if (aligned && !completed) {
      holdProgress = Math.min(1, holdProgress + 0.025);
      callbacks.onStep(Math.round(holdProgress * 100), 100);
      if (holdProgress >= 1) {
        completed = true;
        callbacks.playSfx('complete');
        window.setTimeout(() => callbacks.onComplete(), 200);
      }
    } else if (!completed) {
      holdProgress = Math.max(0, holdProgress - 0.04);
    }

    g.strokeStyle = 'rgba(247, 242, 231, 0.25)';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(cx, cy, r + 4, 0, Math.PI * 2);
    g.stroke();

    if (holdProgress > 0) {
      g.strokeStyle = ENGINE_COLORS.sage;
      g.lineWidth = 8;
      g.beginPath();
      g.arc(cx, cy, r + 4, targetAngle, targetAngle + holdProgress * Math.PI * 2);
      g.stroke();
    }

    // Rotary brass knob
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    g.fillStyle = ENGINE_COLORS.board;
    g.strokeStyle = aligned ? ENGINE_COLORS.yellow : ENGINE_COLORS.woodDark;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Pointer indicator needle
    g.fillStyle = ENGINE_COLORS.yellow;
    g.beginPath();
    g.roundRect(-5, -r * 0.8, 10, r * 0.44, 4);
    g.fill();
    g.restore();

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 20px monospace';
    g.fillText(String(curNotch), cx, cy + 2);

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      const { width: w, height: h } = surface.getSize();
      dragging = true;
      prevPtrAngle = Math.atan2(y - (h / 2 + 12), x - w / 2);
    },
    onMove: (x, y) => {
      if (!dragging || completed) return;
      const { width: w, height: h } = surface.getSize();
      const a = Math.atan2(y - (h / 2 + 12), x - w / 2);
      let delta = a - prevPtrAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      prevPtrAngle = a;
      // Slight tactile resistance
      angle += delta * 0.82;
      const curNotch = ((Math.round((angle / (Math.PI * 2)) * notches) % notches) + notches) % notches;
      if (curNotch !== lastNotch) {
        lastNotch = curNotch;
        callbacks.playSfx('tick', curNotch);
      }
    },
    onUp: () => {
      dragging = false;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 4. circuitWire — Smooth sagging cubic Bezier cable wiring between colored terminals. */
export function mountCircuitWireEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const palette = [
    { id: 'r', color: ENGINE_COLORS.terra, name: '赤' },
    { id: 'b', color: ENGINE_COLORS.blue, name: '青' },
    { id: 'y', color: ENGINE_COLORS.yellow, name: '黄' },
    { id: 'g', color: ENGINE_COLORS.sage, name: '緑' },
  ];
  const rightOrder = [2, 0, 3, 1];
  const connected = new Map<number, number>();
  let draggingFrom: number | null = null;
  let ptrX = 0;
  let ptrY = 0;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, palette.length);

  const getPortPos = (side: 'left' | 'right', idx: number, w: number, h: number) => {
    const startY = 78;
    const gap = (h - 122) / (palette.length - 1);
    return {
      x: side === 'left' ? 58 : w - 58,
      y: startY + idx * gap,
    };
  };

  const drawSagWire = (
    g: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    color: string
  ) => {
    const sag = Math.min(48, Math.abs(bx - ax) * 0.14);
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(ax, ay + 4);
    g.bezierCurveTo(ax + 70, ay + sag, bx - 70, by + sag, bx, by + 4);
    g.stroke();

    g.strokeStyle = color;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(ax, ay);
    g.bezierCurveTo(ax + 70, ay + sag, bx - 70, by + sag, bx, by);
    g.stroke();
  };

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('同じ色の端子同士をケーブルで接続してください', w / 2, 28);

    // Completed cables
    for (const [li, ri] of connected.entries()) {
      const a = getPortPos('left', li, w, h);
      const b = getPortPos('right', ri, w, h);
      drawSagWire(g, a.x, a.y, b.x, b.y, palette[li].color);
    }

    // Active dragged cable
    if (draggingFrom !== null) {
      const a = getPortPos('left', draggingFrom, w, h);
      drawSagWire(g, a.x, a.y, ptrX, ptrY, palette[draggingFrom].color);
    }

    // Draw left and right terminals
    palette.forEach((item, i) => {
      const lp = getPortPos('left', i, w, h);
      g.fillStyle = item.color;
      g.strokeStyle = ENGINE_COLORS.cream;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(lp.x, lp.y, 16, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      const rColorIdx = rightOrder[i];
      const rp = getPortPos('right', i, w, h);
      g.fillStyle = palette[rColorIdx].color;
      g.beginPath();
      g.arc(rp.x, rp.y, 16, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    });

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (completed) return;
      const { width: w, height: h } = surface.getSize();
      for (let i = 0; i < palette.length; i++) {
        if (connected.has(i)) continue;
        const p = getPortPos('left', i, w, h);
        if (Math.hypot(x - p.x, y - p.y) <= 28) {
          draggingFrom = i;
          ptrX = x;
          ptrY = y;
          callbacks.playSfx('pickup');
          return;
        }
      }
    },
    onMove: (x, y) => {
      ptrX = x;
      ptrY = y;
    },
    onUp: (x, y) => {
      if (draggingFrom === null || completed) return;
      const { width: w, height: h } = surface.getSize();
      let matched = false;
      for (let ri = 0; ri < palette.length; ri++) {
        const rp = getPortPos('right', ri, w, h);
        if (Math.hypot(x - rp.x, y - rp.y) <= 32) {
          if (rightOrder[ri] === draggingFrom) {
            connected.set(draggingFrom, ri);
            matched = true;
            callbacks.playSfx('snap', connected.size);
            callbacks.onStep(connected.size, palette.length);
            if (connected.size === palette.length) {
              completed = true;
              callbacks.playSfx('complete');
              window.setTimeout(() => callbacks.onComplete(), 240);
            }
          } else {
            callbacks.playSfx('error');
          }
          break;
        }
      }
      if (!matched) callbacks.playSfx('drop');
      draggingFrom = null;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}
