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

/** 9. orderPuzzle — Reorder shuffled tiles into ascending numeric sequence via tap-or-drag swap. */
export function mountOrderPuzzleEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const tiles = [3, 1, 4, 2];
  let selectedIdx: number | null = null;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, tiles.length);

  const slotCenter = (i: number, w: number, h: number) => {
    const gap = Math.min(108, (w - 80) / tiles.length);
    const startX = w / 2 - ((tiles.length - 1) * gap) / 2;
    return { x: startX + i * gap, y: h / 2 + 12 };
  };

  const countSorted = () => tiles.filter((val, i) => val === i + 1).length;

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'wood');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('2枚の札をタップして入れ替え「1 → 2 → 3 → 4」順に並べる', w / 2, 26);

    tiles.forEach((val, i) => {
      const p = slotCenter(i, w, h);
      const isSelected = selectedIdx === i;
      const inPlace = val === i + 1;
      g.fillStyle = isSelected ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
      g.strokeStyle = inPlace ? ENGINE_COLORS.sage : ENGINE_COLORS.woodDark;
      g.lineWidth = isSelected || inPlace ? 4 : 2;
      g.beginPath();
      g.roundRect(p.x - 38, p.y - 54, 76, 108, 10);
      g.fill();
      g.stroke();

      g.fillStyle = ENGINE_COLORS.ink;
      g.font = 'bold 34px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(val), p.x, p.y);
    });

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (completed) return;
      const { width: w, height: h } = surface.getSize();
      for (let i = 0; i < tiles.length; i++) {
        const p = slotCenter(i, w, h);
        if (Math.abs(x - p.x) <= 42 && Math.abs(y - p.y) <= 58) {
          if (selectedIdx === null) {
            selectedIdx = i;
            callbacks.playSfx('pickup');
          } else if (selectedIdx === i) {
            selectedIdx = null;
          } else {
            const tmp = tiles[selectedIdx];
            tiles[selectedIdx] = tiles[i];
            tiles[i] = tmp;
            selectedIdx = null;
            const okCount = countSorted();
            callbacks.playSfx('snap', okCount);
            callbacks.onStep(okCount, tiles.length);
            if (okCount === tiles.length) {
              completed = true;
              callbacks.playSfx('complete');
              window.setTimeout(() => callbacks.onComplete(), 220);
            }
          }
          return;
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  callbacks.onStep(countSorted(), tiles.length);
  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 10. codeDecode — Sticky-note clue + tactile brass keypad entry. */
export function mountCodeDecodeEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const secret = '274';
  let entered = '';
  let status: 'idle' | 'wrong' | 'ok' = 'idle';
  let completed = false;
  let rafId = 0;

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '↵'];
  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, secret.length);

  const keyRect = (idx: number, w: number, h: number) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const kw = 58;
    const kh = 42;
    const gx = w * 0.64 - 96 + col * 66;
    const gy = h * 0.34 + row * 50;
    return { x: gx, y: gy, w: kw, h: kh };
  };

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    // Sticky note clue
    g.save();
    g.translate(w * 0.24, h * 0.54);
    g.rotate(-0.06);
    g.fillStyle = '#F5E49C';
    g.fillRect(-58, -52, 116, 104);
    g.fillStyle = ENGINE_COLORS.ink;
    g.font = 'bold 11px sans-serif';
    g.textAlign = 'center';
    g.fillText('メモの番号', 0, -24);
    g.font = 'bold 30px monospace';
    g.fillText(secret, 0, 14);
    g.restore();

    // LED Display
    const dispX = w * 0.64 - 96;
    g.fillStyle = '#121916';
    g.beginPath();
    g.roundRect(dispX, 42, 190, 48, 8);
    g.fill();
    g.fillStyle =
      status === 'ok'
        ? ENGINE_COLORS.sage
        : status === 'wrong'
        ? ENGINE_COLORS.terra
        : ENGINE_COLORS.yellow;
    g.font = 'bold 28px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(entered.padEnd(3, '_'), dispX + 95, 66);

    keys.forEach((lbl, idx) => {
      const r = keyRect(idx, w, h);
      g.fillStyle = lbl === '↵' ? ENGINE_COLORS.sage : lbl === 'C' ? ENGINE_COLORS.terra : ENGINE_COLORS.cream;
      g.beginPath();
      g.roundRect(r.x, r.y, r.w, r.h, 8);
      g.fill();
      g.fillStyle = lbl === '↵' || lbl === 'C' ? '#FFFFFF' : ENGINE_COLORS.ink;
      g.font = 'bold 16px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(lbl, r.x + r.w / 2, r.y + r.h / 2);
    });

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (completed) return;
      const { width: w, height: h } = surface.getSize();
      for (let i = 0; i < keys.length; i++) {
        const r = keyRect(i, w, h);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          const lbl = keys[i];
          if (lbl === 'C') {
            entered = '';
            status = 'idle';
            callbacks.playSfx('tick', 0);
          } else if (lbl === '↵') {
            if (entered === secret) {
              status = 'ok';
              completed = true;
              callbacks.onStep(secret.length, secret.length);
              callbacks.playSfx('complete');
              window.setTimeout(() => callbacks.onComplete(), 240);
            } else {
              status = 'wrong';
              entered = '';
              callbacks.playSfx('error');
            }
          } else if (entered.length < 3) {
            entered += lbl;
            status = 'idle';
            callbacks.playSfx('tick', Number(lbl));
            callbacks.onStep(entered.length, secret.length);
          }
          return;
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 11. timingStop — Tap when the rotating marker sweeps inside the golden zone. */
export function mountTimingStopEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const goal = Math.min(4, Math.max(2, ctx.difficulty + 1));
  let hits = 0;
  let angle = 0;
  let targetStart = 0.6;
  const arcLen = ctx.difficulty === 3 ? 0.58 : 0.78;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, goal);

  const render = () => {
    angle = (angle + 0.042 + ctx.difficulty * 0.008) % (Math.PI * 2);
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    const cx = w / 2;
    const cy = h / 2 + 12;
    const r = Math.min(w, h) * 0.3;

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText(`黄色の範囲に針が来たらタップ (${hits}/${goal})`, cx, 26);

    g.strokeStyle = 'rgba(241,239,234,0.22)';
    g.lineWidth = 14;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = ENGINE_COLORS.yellow;
    g.lineWidth = 14;
    g.beginPath();
    g.arc(cx, cy, r, targetStart, targetStart + arcLen);
    g.stroke();

    // Moving marker dot
    const mx = cx + Math.cos(angle) * r;
    const my = cy + Math.sin(angle) * r;
    g.fillStyle = ENGINE_COLORS.terra;
    g.strokeStyle = ENGINE_COLORS.cream;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(mx, my, 12, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: () => {
      if (completed) return;
      let delta = (angle - targetStart) % (Math.PI * 2);
      if (delta < 0) delta += Math.PI * 2;
      if (delta <= arcLen) {
        hits += 1;
        targetStart = (targetStart + 1.9 + hits * 0.5) % (Math.PI * 2);
        callbacks.playSfx('snap', hits);
        callbacks.onStep(hits, goal);
        if (hits >= goal) {
          completed = true;
          callbacks.playSfx('complete');
          window.setTimeout(() => callbacks.onComplete(), 220);
        }
      } else {
        callbacks.playSfx('error');
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 12. tiltPhysics — Pointer-tilted tray physics rolling a ball into the pocket. */
export function mountTiltPhysicsEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  let bx = 0.2;
  let by = 0.28;
  let vx = 0;
  let vy = 0;
  let tiltX = 0;
  let tiltY = 0;
  let dragging = false;
  let pocketDwell = 0;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, 100);

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'wood');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('盤面をドラッグして傾け、玉を右下のゴールへ運んでください', w / 2, 26);

    const tx = 44;
    const ty = 48;
    const tw = w - 88;
    const th = h - 76;

    // Tray floor
    g.fillStyle = ENGINE_COLORS.plaster;
    g.strokeStyle = ENGINE_COLORS.woodDark;
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(tx, ty, tw, th, 12);
    g.fill();
    g.stroke();

    // Goal pocket
    const gx = 0.82;
    const gy = 0.72;
    g.fillStyle = ENGINE_COLORS.sage;
    g.beginPath();
    g.arc(tx + gx * tw, ty + gy * th, 26, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.font = 'bold 10px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('GOAL', tx + gx * tw, ty + gy * th);

    // Damped rolling physics
    vx = (vx + tiltX * 0.0022) * 0.94;
    vy = (vy + tiltY * 0.0022) * 0.94;
    bx += vx;
    by += vy;
    if (bx < 0.06 || bx > 0.94) { bx = clamp(bx, 0.06, 0.94); vx *= -0.5; }
    if (by < 0.08 || by > 0.92) { by = clamp(by, 0.08, 0.92); vy *= -0.5; }

    const distGoal = Math.hypot((bx - gx) * tw, (by - gy) * th);
    if (!completed) {
      if (distGoal <= 26) pocketDwell = Math.min(1, pocketDwell + 0.032);
      else pocketDwell = Math.max(0, pocketDwell - 0.03);
      callbacks.onStep(Math.round(pocketDwell * 100), 100);
      if (pocketDwell >= 1) {
        completed = true;
        callbacks.playSfx('complete');
        window.setTimeout(() => callbacks.onComplete(), 220);
      }
    }

    // Wooden ball
    g.fillStyle = ENGINE_COLORS.terra;
    g.strokeStyle = ENGINE_COLORS.ink;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(tx + bx * tw, ty + by * th, 15, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    rafId = window.requestAnimationFrame(render);
  };

  const updateTilt = (x: number, y: number) => {
    const { width: w, height: h } = surface.getSize();
    tiltX = clamp((x - w / 2) / (w * 0.4), -1, 1);
    tiltY = clamp((y - h / 2) / (h * 0.4), -1, 1);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      dragging = true;
      updateTilt(x, y);
    },
    onMove: (x, y) => {
      if (dragging) updateTilt(x, y);
    },
    onUp: () => {
      dragging = false;
      tiltX = 0;
      tiltY = 0;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}
