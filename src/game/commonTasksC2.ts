import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  canPlaceLockerTool,
  CHALK_CLUMP_COUNT,
  CHALK_ERASE_THRESHOLD,
  CHALK_GRID_COLS,
  CHALK_GRID_ROWS,
  CHALK_SMOKE_THRESHOLD,
  CLOCK_SCREW_TURN_DEG,
  computeGridClearRatio,
  CRESCENT_LOCK_DEG,
  formatClock12,
  getChalkTaskStage,
  getClockStage,
  getLockerStage,
  getTrashPhase,
  getWindowStage,
  isClockWithinTolerance,
  isHatchOpen,
  LOCKER_GRID_COLS,
  LOCKER_GRID_ROWS,
  LOCKER_TOOLS,
  rotateCells90,
  TRASH_ITEM_COUNT,
  WINDOW_PANE_COUNT,
  WINDOW_SNAP_TOL_PX,
} from './commonTasksC2Logic';

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 3,
  pulse = 1
) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.55 + 0.45 * pulse;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const head = 8 + width;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang - 0.52) * head, y2 - Math.sin(ang - 0.52) * head);
  ctx.lineTo(x2 - Math.cos(ang + 0.52) * head, y2 - Math.sin(ang + 0.52) * head);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  state: 'off' | 'amber' | 'green' | 'red',
  pulse = 0
) {
  const base =
    state === 'green'
      ? '#6BA38D'
      : state === 'amber'
      ? '#F5CE52'
      : state === 'red'
      ? '#D4655A'
      : '#3B4248';
  const glow =
    state === 'green'
      ? 'rgba(107,163,141,0.5)'
      : state === 'amber'
      ? 'rgba(245,206,82,0.5)'
      : state === 'red'
      ? 'rgba(212,101,90,0.45)'
      : 'transparent';
  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.7 + pulse * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#1E2528';
  ctx.beginPath();
  ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (state !== 'off') {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg = 'rgba(30,45,39,0.88)',
  fg = '#F7F2E7'
) {
  ctx.save();
  ctx.font = 'bold 12px "Hiragino Sans", "Yu Gothic", sans-serif';
  const w = ctx.measureText(label).width + 18;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 12, w, 24, 12);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

// =========================================================================
// 6. [cmn_trash] ゴミシュート排出 (22 2D physics objects)
// =========================================================================
interface TrashItem {
  kind: 'paper' | 'bottle' | 'chalk' | 'wrapper';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  color: string;
  removed: boolean;
}

export const mountTrashChuteTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;

  // Build 22 varied 2D trash objects inside the observation window
  const items: TrashItem[] = Array.from({ length: TRASH_ITEM_COUNT }, (_, i) => {
    const kind: TrashItem['kind'] =
      i % 4 === 0 ? 'bottle' : i % 4 === 1 ? 'paper' : i % 4 === 2 ? 'chalk' : 'wrapper';
    const colors = {
      paper: '#F7F2E7',
      bottle: '#8CC2E0',
      chalk: i % 8 === 2 ? '#F5CE52' : '#E6DFD3',
      wrapper: '#D4655A',
    };
    const r = kind === 'bottle' ? 14 : kind === 'paper' ? 13 : kind === 'wrapper' ? 11 : 8;
    const col = i % 6;
    const row = Math.floor(i / 6);
    return {
      kind,
      x: 44 + col * 42 + (Math.random() - 0.5) * 14,
      y: 120 + row * 28 + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 20,
      vy: 0,
      r,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 3,
      color: colors[kind],
      removed: false,
    };
  });

  let lockSlide = 0; // 0 locked → 1 unlocked
  let lockUnlocked = false;
  let draggingLock = false;
  let leverPull = 0; // 0 top → 1 bottom
  let holdingLever = false;
  let hatchOpenAmt = 0;
  let rumbleAccum = 0;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const winX = Math.max(28, w * 0.1);
    const winY = 64;
    const winW = Math.min(340, w - 210);
    const winH = h - 112;
    const railX = winX + winW + 84;
    const railTop = 132;
    const railH = h - 192;
    const lockPin = { x: railX - 54, y: 86, w: 72 };
    return { w, h, winX, winY, winW, winH, railX, railTop, railH, lockPin };
  };

  const syncStep = () => {
    const rem = items.filter((it) => !it.removed).length;
    const dumped = TRASH_ITEM_COUNT - rem;
    callbacks.onStep((lockUnlocked ? 1 : 0) + Math.min(5, Math.floor((dumped / TRASH_ITEM_COUNT) * 5)), 6);
    if (!done && rem === 0) {
      done = true;
      callbacks.playSfx('complete');
      callbacks.onComplete();
    }
  };
  syncStep();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      if (!lockUnlocked && Math.abs(y - l.lockPin.y) < 30 && x >= l.lockPin.x - 16 && x <= l.lockPin.x + l.lockPin.w + 24) {
        draggingLock = true;
        callbacks.playSfx('tick', 2);
        return;
      }
      const knobY = l.railTop + leverPull * l.railH;
      if (lockUnlocked && Math.abs(x - l.railX) < 52 && Math.abs(y - knobY) < 48) {
        holdingLever = true;
        callbacks.playSfx('latch', 0);
      }
    },
    onMove: (x, y) => {
      const l = getLayout();
      if (draggingLock) {
        lockSlide = Math.max(0, Math.min(1, (x - l.lockPin.x) / (l.lockPin.w - 18)));
        if (lockSlide >= 0.88) {
          lockSlide = 1;
          lockUnlocked = true;
          draggingLock = false;
          callbacks.playSfx('click_lock', 1);
          syncStep();
        }
      }
      if (holdingLever) {
        leverPull = Math.max(0, Math.min(1, (y - l.railTop) / l.railH));
      }
    },
    onUp: () => {
      draggingLock = false;
      holdingLever = false;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.04, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    if (!holdingLever && leverPull > 0) {
      leverPull = Math.max(0, leverPull - dt * 3.8);
    }
    const open = isHatchOpen(lockUnlocked, leverPull, holdingLever);
    hatchOpenAmt += ((open ? 1 : 0) - hatchOpenAmt) * Math.min(1, dt * 14);

    if (open && !done) {
      rumbleAccum += dt;
      if (rumbleAccum >= 0.11) {
        rumbleAccum = 0;
        callbacks.playSfx('rumble', 0.8);
      }
    }

    // Physics update for 22 trash items
    const floorY = l.winH - 8;
    for (const it of items) {
      if (it.removed) continue;
      it.vy += 680 * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.rot += it.vrot * dt;

      if (it.x - it.r < 6) {
        it.x = 6 + it.r;
        it.vx = Math.abs(it.vx) * 0.45;
      } else if (it.x + it.r > l.winW - 6) {
        it.x = l.winW - 6 - it.r;
        it.vx = -Math.abs(it.vx) * 0.45;
      }

      if (!open || hatchOpenAmt < 0.55) {
        if (it.y + it.r > floorY) {
          it.y = floorY - it.r;
          it.vy = -Math.abs(it.vy) * 0.22;
          it.vx *= 0.86;
          it.vrot *= 0.8;
        }
      } else {
        // Gentle pull toward center chute opening
        it.vx += ((l.winW / 2 - it.x) * 1.4 + (Math.random() - 0.5) * 40) * dt;
        if (it.y - it.r > l.winH + 26) {
          it.removed = true;
          syncStep();
        }
      }
    }

    // Light item-to-item separation so pile stacks naturally inside the window
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (a.removed) continue;
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (b.removed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minD = (a.r + b.r) * 0.82;
        if (dist > 0.01 && dist < minD) {
          const push = (minD - dist) * 0.42;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    const remCount = items.filter((it) => !it.removed).length;
    const phase = getTrashPhase({ lockUnlocked, remainingItems: remCount });

    ctx.fillStyle = '#384048';
    ctx.fillRect(0, 0, l.w, l.h);
    ctx.save();
    if (open && remCount > 0) {
      ctx.translate(Math.sin(time * 65) * 2.5, Math.cos(time * 58) * 1.8);
    }

    drawChip(
      ctx,
      l.w / 2,
      30,
      phase === 'unlock'
        ? '① 右上ロックピンを右へスライド'
        : phase === 'pull_hold'
        ? `② レバーを下端まで長押し排出（残 ${remCount}）`
        : '排出完了！'
    );

    // Observation chute window
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(l.winX, l.winY, l.winW, l.winH, 10);
    ctx.fillStyle = '#1E282F';
    ctx.fill();
    ctx.clip();

    // Vertical chute background ribs
    ctx.strokeStyle = 'rgba(230,223,211,0.08)';
    ctx.lineWidth = 2;
    for (let x = l.winX + 28; x < l.winX + l.winW; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, l.winY);
      ctx.lineTo(x, l.winY + l.winH);
      ctx.stroke();
    }

    // Draw trash objects
    for (const it of items) {
      if (it.removed) continue;
      ctx.save();
      ctx.translate(l.winX + it.x, l.winY + it.y);
      ctx.rotate(it.rot);
      ctx.fillStyle = it.color;
      ctx.strokeStyle = '#252B30';
      ctx.lineWidth = 1.4;
      if (it.kind === 'bottle') {
        ctx.beginPath();
        ctx.roundRect(-7, -14, 14, 28, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5B82A6';
        ctx.fillRect(-4, -17, 8, 5);
      } else if (it.kind === 'chalk') {
        ctx.fillRect(-8, -3.5, 16, 7);
        ctx.strokeRect(-8, -3.5, 16, 7);
      } else if (it.kind === 'wrapper') {
        ctx.beginPath();
        ctx.moveTo(-10, -5);
        ctx.lineTo(10, -6);
        ctx.lineTo(7, 6);
        ctx.lineTo(-9, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, it.r - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Sliding bottom hatch doors
    const doorHalfW = (l.winW / 2) * (1 - hatchOpenAmt * 0.92);
    ctx.fillStyle = '#73573E';
    ctx.strokeStyle = '#252B30';
    ctx.lineWidth = 2;
    ctx.fillRect(l.winX, l.winY + l.winH - 12, doorHalfW, 12);
    ctx.strokeRect(l.winX, l.winY + l.winH - 12, doorHalfW, 12);
    ctx.fillRect(l.winX + l.winW - doorHalfW, l.winY + l.winH - 12, doorHalfW, 12);
    ctx.strokeRect(l.winX + l.winW - doorHalfW, l.winY + l.winH - 12, doorHalfW, 12);
    ctx.restore();

    ctx.strokeStyle = '#9E7B5B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(l.winX, l.winY, l.winW, l.winH, 10);
    ctx.stroke();

    // ① Lock pin slide (top-right)
    ctx.fillStyle = '#252B30';
    ctx.beginPath();
    ctx.roundRect(l.lockPin.x, l.lockPin.y - 12, l.lockPin.w, 24, 12);
    ctx.fill();
    const px = l.lockPin.x + 12 + lockSlide * (l.lockPin.w - 24);
    ctx.fillStyle = lockUnlocked ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.arc(px, l.lockPin.y, 13, 0, Math.PI * 2);
    ctx.fill();
    if (!lockUnlocked) {
      drawArrow(ctx, px + 14, l.lockPin.y, l.lockPin.x + l.lockPin.w - 4, l.lockPin.y, ENGINE_COLORS.yellow, 2.5, pulse);
    }

    // ② Metal chute lever rail
    ctx.fillStyle = '#252B30';
    ctx.beginPath();
    ctx.roundRect(l.railX - 10, l.railTop, 20, l.railH, 10);
    ctx.fill();
    const knobY = l.railTop + leverPull * l.railH;
    ctx.fillStyle = lockUnlocked ? (open ? ENGINE_COLORS.sage : ENGINE_COLORS.terra) : '#5C656E';
    ctx.strokeStyle = '#E6DFD3';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(l.railX - 34, knobY - 14, 68, 28, 8);
    ctx.fill();
    ctx.stroke();

    if (lockUnlocked && !open && !done) {
      drawArrow(ctx, l.railX, knobY + 22, l.railX, l.railTop + l.railH + 10, ENGINE_COLORS.yellow, 3.2, pulse);
    }

    // Completion LED cleanly spaced right of the lock-pin slider track
    drawLed(ctx, l.lockPin.x + l.lockPin.w + 30, l.lockPin.y, 9, done ? 'green' : lockUnlocked ? 'amber' : 'red', pulse);
    raf = requestAnimationFrame(render);
  };

  render(performance.now());
  raf = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(raf);
    unbind();
    surface.dispose();
  };
};

// =========================================================================
// 7. [cmn_chalk] 多段階黒板消し＆粉受け清掃 (32×14 density grid)
// =========================================================================
export const mountChalkCleanTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;

  const totalCells = CHALK_GRID_COLS * CHALK_GRID_ROWS;
  const chalkGrid = new Float32Array(totalCells);
  let initialChalkSum = 0;
  for (let r = 0; r < CHALK_GRID_ROWS; r++) {
    for (let c = 0; c < CHALK_GRID_COLS; c++) {
      // Structured chalkboard writing pattern (rows + doodles)
      const inBand =
        (r >= 2 && r <= 4 && c >= 3 && c <= 28) ||
        (r >= 6 && r <= 8 && c >= 5 && c <= 26) ||
        (r >= 10 && r <= 12 && c >= 8 && c <= 24);
      const val = inBand && (c + r) % 3 !== 0 ? 1 : 0;
      chalkGrid[r * CHALK_GRID_COLS + c] = val;
      initialChalkSum += val;
    }
  }

  const dustParticles: Array<{ x: number; y: number; vx: number; vy: number; life: number }> = [];
  const smokeClouds = Array.from({ length: 8 }, (_, i) => ({
    x: 0.18 + (i % 4) * 0.21,
    y: 0.34 + Math.floor(i / 4) * 0.2,
    r: 42 + (i % 3) * 10,
    alpha: 0.85,
  }));
  const clumps = [
    { x: 0.22, trashed: false },
    { x: 0.42, trashed: false },
    { x: 0.62, trashed: false },
  ];

  let pointerDown = false;
  let px = 0;
  let py = 0;
  let prevX = 0;
  let prevY = 0;
  let activeClump = -1;
  let lastScrubSfx = 0;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    return {
      w,
      h,
      bx: 34,
      by: 54,
      bw: w - 68,
      bh: h - 134,
      trayY: h - 72,
      bin: { x: w - 108, y: h - 74, w: 66, h: 46 },
    };
  };

  const getRatios = () => {
    const boardClearRatio = computeGridClearRatio(chalkGrid, initialChalkSum);
    const smokeClearRatio = 1 - smokeClouds.reduce((a, s) => a + s.alpha, 0) / (smokeClouds.length * 0.85);
    const clumpsTrashed = clumps.filter((c) => c.trashed).length;
    return { boardClearRatio, smokeClearRatio, clumpsTrashed };
  };

  const syncStep = () => {
    const r = getRatios();
    const stage = getChalkTaskStage(r);
    const step =
      (r.boardClearRatio >= CHALK_ERASE_THRESHOLD ? 1 : 0) +
      (r.smokeClearRatio >= CHALK_SMOKE_THRESHOLD ? 1 : 0) +
      r.clumpsTrashed;
    callbacks.onStep(step, 2 + CHALK_CLUMP_COUNT);
    if (!done && stage === 'done') {
      done = true;
      callbacks.playSfx('complete');
      callbacks.onComplete();
    }
  };
  syncStep();

  const applyChalkSwipe = (x: number, y: number, vx: number) => {
    const l = getLayout();
    const r = getRatios();
    const stage = getChalkTaskStage(r);
    if (stage === 'erase_board') {
      if (x < l.bx || x > l.bx + l.bw || y < l.by || y > l.by + l.bh) return;
      const cellW = l.bw / CHALK_GRID_COLS;
      const cellH = l.bh / CHALK_GRID_ROWS;
      const cc = (x - l.bx) / cellW;
      const rr = (y - l.by) / cellH;
      let hit = false;
      for (let ri = Math.max(0, Math.floor(rr - 2)); ri <= Math.min(CHALK_GRID_ROWS - 1, Math.ceil(rr + 2)); ri++) {
        for (let ci = Math.max(0, Math.floor(cc - 3)); ci <= Math.min(CHALK_GRID_COLS - 1, Math.ceil(cc + 3)); ci++) {
          const idx = ri * CHALK_GRID_COLS + ci;
          if (chalkGrid[idx] > 0) {
            chalkGrid[idx] = Math.max(0, chalkGrid[idx] - 0.52);
            hit = true;
          }
        }
      }
      if (hit) {
        const sp = Math.min(3, Math.max(0.5, Math.abs(vx) / 140));
        for (let k = 0; k < Math.ceil(sp * 2); k++) {
          dustParticles.push({
            x: x + (Math.random() - 0.5) * 28,
            y: y + (Math.random() - 0.5) * 16,
            vx: vx * 0.12 + (Math.random() - 0.5) * 40,
            vy: -18 - Math.random() * 24,
            life: 0.45 + Math.random() * 0.35,
          });
        }
        if (performance.now() - lastScrubSfx > 80) {
          lastScrubSfx = performance.now();
          callbacks.playSfx('scrub');
        }
        syncStep();
      }
    } else if (stage === 'fan_smoke') {
      if (Math.abs(vx) < 4) return;
      let hit = false;
      for (const s of smokeClouds) {
        if (s.alpha <= 0) continue;
        const sx = l.bx + s.x * l.bw;
        const sy = l.by + s.y * l.bh;
        if (Math.hypot(x - sx, y - sy) < s.r + 36) {
          s.alpha = Math.max(0, s.alpha - 0.14);
          s.x += Math.sign(vx) * 0.015;
          hit = true;
        }
      }
      if (hit && performance.now() - lastScrubSfx > 90) {
        lastScrubSfx = performance.now();
        callbacks.playSfx('swipe', 0.6);
        syncStep();
      }
    }
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      pointerDown = true;
      px = prevX = x;
      py = prevY = y;
      const l = getLayout();
      const stage = getChalkTaskStage(getRatios());
      if (stage === 'trash_clumps') {
        for (let i = 0; i < clumps.length; i++) {
          if (clumps[i].trashed) continue;
          const cx = l.bx + clumps[i].x * (l.bw - 80);
          if (Math.hypot(x - cx, y - (l.trayY + 18)) < 36) {
            activeClump = i;
            callbacks.playSfx('tick', i);
            break;
          }
        }
      } else {
        applyChalkSwipe(x, y, 60);
      }
    },
    onMove: (x, y) => {
      if (!pointerDown || done) return;
      const vx = x - prevX;
      prevX = x;
      prevY = y;
      px = x;
      py = y;
      const l = getLayout();
      if (activeClump >= 0) {
        const clamped = Math.max(0.08, Math.min(1.08, (x - l.bx) / (l.bw - 80)));
        clumps[activeClump].x = clamped;
        if (x >= l.bin.x - 6) {
          clumps[activeClump].trashed = true;
          activeClump = -1;
          callbacks.playSfx('drop');
          syncStep();
        }
        return;
      }
      applyChalkSwipe(x, y, vx);
    },
    onUp: () => {
      pointerDown = false;
      activeClump = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const r = getRatios();
    const stage = getChalkTaskStage(r);
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'board');
    drawChip(
      ctx,
      l.w / 2,
      28,
      stage === 'erase_board'
        ? `① 黒板消しで擦る (${Math.round(r.boardClearRatio * 100)}% / 90%)`
        : stage === 'fan_smoke'
        ? `② 粉スモークを左右スワイプ (${Math.round(r.smokeClearRatio * 100)}%)`
        : stage === 'trash_clumps'
        ? `③ チョーク屑を右ゴミ箱へ (${r.clumpsTrashed}/3)`
        : '清掃完了！'
    );

    // Inner chalk writing area
    ctx.fillStyle = '#22352D';
    ctx.strokeStyle = 'rgba(230,223,211,0.16)';
    ctx.lineWidth = 2;
    ctx.fillRect(l.bx, l.by, l.bw, l.bh);
    ctx.strokeRect(l.bx, l.by, l.bw, l.bh);

    // 32×14 density grid strokes (soft rounded chalk marks)
    const cellW = l.bw / CHALK_GRID_COLS;
    const cellH = l.bh / CHALK_GRID_ROWS;
    for (let ri = 0; ri < CHALK_GRID_ROWS; ri++) {
      for (let ci = 0; ci < CHALK_GRID_COLS; ci++) {
        const val = chalkGrid[ri * CHALK_GRID_COLS + ci];
        if (val <= 0.04) continue;
        ctx.fillStyle = (ri + ci) % 7 === 0 ? `rgba(245,206,82,${val * 0.85})` : `rgba(244,240,232,${val * 0.85})`;
        ctx.beginPath();
        ctx.roundRect(l.bx + ci * cellW + 1.5, l.by + ri * cellH + 1.5, cellW - 2.5, cellH - 3, 2.5);
        ctx.fill();
      }
    }

    // Floating dust smoke puffs (Stage 2)
    if (stage === 'fan_smoke' || stage === 'erase_board') {
      const visScale = stage === 'fan_smoke' ? 1 : 0;
      if (visScale > 0) {
        smokeClouds.forEach((s) => {
          if (s.alpha <= 0.02) return;
          ctx.fillStyle = `rgba(238,234,225,${s.alpha * 0.72})`;
          ctx.beginPath();
          ctx.arc(l.bx + s.x * l.bw, l.by + s.y * l.bh, s.r, 0, Math.PI * 2);
          ctx.fill();
        });
        drawArrow(ctx, l.bx + 90, l.by + l.bh / 2, l.bx + l.bw - 90, l.by + l.bh / 2, ENGINE_COLORS.yellow, 3, pulse);
      }
    }

    // Lower wooden chalk tray & right trash bin (clean gap)
    ctx.fillStyle = ENGINE_COLORS.wood;
    ctx.fillRect(l.bx, l.trayY, l.bw - 88, 34);
    ctx.fillStyle = ENGINE_COLORS.woodDark;
    ctx.fillRect(l.bx, l.trayY + 30, l.bw - 88, 8);

    // Trash bin on right
    ctx.fillStyle = stage === 'trash_clumps' ? '#466156' : '#3B4248';
    ctx.strokeStyle = stage === 'trash_clumps' ? ENGINE_COLORS.yellow : '#22282D';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(l.bin.x, l.bin.y, l.bin.w, l.bin.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F7F2E7';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ゴミ箱', l.bin.x + l.bin.w / 2, l.bin.y + 27);

    // 3 Chalk dust clumps
    clumps.forEach((cl) => {
      if (cl.trashed) return;
      const cx = l.bx + cl.x * (l.bw - 80);
      ctx.fillStyle = '#E6DFD3';
      ctx.strokeStyle = stage === 'trash_clumps' ? ENGINE_COLORS.yellow : '#9D9385';
      ctx.lineWidth = stage === 'trash_clumps' ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, l.trayY + 18, 22, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (stage === 'trash_clumps' && activeClump === -1) {
        drawArrow(ctx, cx + 24, l.trayY + 18, l.bin.x - 10, l.trayY + 18, ENGINE_COLORS.yellow, 2.2, pulse);
      }
    });

    // Blackboard eraser tool while in stage 1
    if (stage === 'erase_board') {
      const ex = pointerDown ? px : l.bx + 96;
      const ey = pointerDown ? py : l.by + l.bh / 2;
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.strokeStyle = '#1E2528';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ex - 26, ey - 14, 52, 20, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2B2B30';
      ctx.fillRect(ex - 26, ey + 6, 52, 8);
    }

    // Chalk dust particles
    for (let i = dustParticles.length - 1; i >= 0; i--) {
      const d = dustParticles[i];
      d.life -= dt;
      if (d.life <= 0) {
        dustParticles.splice(i, 1);
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      ctx.fillStyle = `rgba(244,240,232,${Math.min(1, d.life * 2)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    updateLedStrip();
    raf = requestAnimationFrame(render);
  };

  const updateLedStrip = () => {
    const l = getLayout();
    const r = getRatios();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    drawLed(ctx, l.w / 2 - 24, l.h - 20, 5.5, r.boardClearRatio >= CHALK_ERASE_THRESHOLD ? 'green' : 'amber', pulse);
    drawLed(ctx, l.w / 2, l.h - 20, 5.5, r.smokeClearRatio >= CHALK_SMOKE_THRESHOLD ? 'green' : 'off', pulse);
    drawLed(ctx, l.w / 2 + 24, l.h - 20, 5.5, r.clumpsTrashed >= CHALK_CLUMP_COUNT ? 'green' : 'off', pulse);
  };

  render(performance.now());
  raf = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(raf);
    unbind();
    surface.dispose();
  };
};

// =========================================================================
// 8. [cmn_window] 引き違い窓密着＆クレセント錠
// =========================================================================
export const mountWindowLatchTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;

  // 4 sliding panes: target offsets are 0 (sealed to frame center/edges)
  const panes = [
    { offset: 48, closed: false, dir: -1 },
    { offset: -54, closed: false, dir: 1 },
    { offset: 52, closed: false, dir: -1 },
    { offset: -46, closed: false, dir: 1 },
  ];
  let dragPane = -1;
  let dragStartX = 0;
  let dragOrigOffset = 0;

  let crescentDeg = 0;
  let draggingLock = false;
  const curtains = [
    { amt: 0, snapped: false }, // 0 = loose center, 1 = tied to outer tassel
    { amt: 0, snapped: false },
  ];
  let dragCurtain = -1;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const wx = 58;
    const wy = 62;
    const ww = w - 116;
    const wh = h - 108;
    const paneW = ww / WINDOW_PANE_COUNT;
    return { w, h, wx, wy, ww, wh, paneW, lock: { x: wx + ww / 2, y: wy + wh / 2 } };
  };

  const syncStep = () => {
    const closedCount = panes.filter((p) => p.closed).length;
    const step = closedCount + (crescentDeg >= CRESCENT_LOCK_DEG ? 1 : 0) + (curtains[0].snapped ? 1 : 0) + (curtains[1].snapped ? 1 : 0);
    callbacks.onStep(step, WINDOW_PANE_COUNT + 3);
    const stage = getWindowStage({
      panesClosed: panes.map((p) => p.closed),
      crescentDeg,
      curtainsSnapped: [curtains[0].snapped, curtains[1].snapped],
    });
    if (!done && stage === 'done') {
      done = true;
      callbacks.playSfx('complete');
      callbacks.onComplete();
    }
  };
  syncStep();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      const stage = getWindowStage({
        panesClosed: panes.map((p) => p.closed),
        crescentDeg,
        curtainsSnapped: [curtains[0].snapped, curtains[1].snapped],
      });

      if (stage === 'close_panes') {
        for (let i = 0; i < panes.length; i++) {
          if (panes[i].closed) continue;
          const px = l.wx + i * l.paneW + panes[i].offset;
          if (x >= px && x <= px + l.paneW && y >= l.wy && y <= l.wy + l.wh) {
            dragPane = i;
            dragStartX = x;
            dragOrigOffset = panes[i].offset;
            callbacks.playSfx('tick', i);
            break;
          }
        }
        return;
      }

      if (stage === 'turn_lock') {
        if (Math.hypot(x - l.lock.x, y - l.lock.y) < 58) {
          draggingLock = true;
          callbacks.playSfx('tick', 4);
        }
        return;
      }

      if (stage === 'tie_curtains') {
        if (!curtains[0].snapped && x < l.wx + l.ww * 0.45) {
          dragCurtain = 0;
          callbacks.playSfx('tick', 1);
        } else if (!curtains[1].snapped && x > l.wx + l.ww * 0.55) {
          dragCurtain = 1;
          callbacks.playSfx('tick', 2);
        }
      }
    },
    onMove: (x, y) => {
      const l = getLayout();
      if (dragPane >= 0) {
        panes[dragPane].offset = Math.max(-72, Math.min(72, dragOrigOffset + (x - dragStartX)));
        if (Math.abs(panes[dragPane].offset) <= WINDOW_SNAP_TOL_PX) {
          panes[dragPane].offset = 0;
          panes[dragPane].closed = true;
          dragPane = -1;
          callbacks.playSfx('click_lock', 0);
          syncStep();
        }
        return;
      }
      if (draggingLock) {
        const ang = (Math.atan2(y - l.lock.y, x - l.lock.x) * 180) / Math.PI;
        const mapped = Math.max(0, Math.min(120, ang + 90));
        crescentDeg = Math.max(crescentDeg, mapped);
        if (crescentDeg >= CRESCENT_LOCK_DEG) {
          crescentDeg = 96;
          draggingLock = false;
          callbacks.playSfx('latch', 1);
          syncStep();
        }
        return;
      }
      if (dragCurtain === 0) {
        curtains[0].amt = Math.max(0, Math.min(1, 1 - (x - l.wx) / 140));
        if (curtains[0].amt >= 0.85) {
          curtains[0].amt = 1;
          curtains[0].snapped = true;
          dragCurtain = -1;
          callbacks.playSfx('snap', 1);
          syncStep();
        }
      } else if (dragCurtain === 1) {
        curtains[1].amt = Math.max(0, Math.min(1, (x - (l.wx + l.ww - 140)) / 140));
        if (curtains[1].amt >= 0.85) {
          curtains[1].amt = 1;
          curtains[1].snapped = true;
          dragCurtain = -1;
          callbacks.playSfx('snap', 2);
          syncStep();
        }
      }
    },
    onUp: () => {
      dragPane = -1;
      draggingLock = false;
      dragCurtain = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const stage = getWindowStage({
      panesClosed: panes.map((p) => p.closed),
      crescentDeg,
      curtainsSnapped: [curtains[0].snapped, curtains[1].snapped],
    });
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'plaster');
    drawChip(
      ctx,
      l.w / 2,
      28,
      stage === 'close_panes'
        ? `① 4枚の窓を枠へスライド密着 (${panes.filter((p) => p.closed).length}/4)`
        : stage === 'turn_lock'
        ? '② クレセント錠を90°回転ロック'
        : stage === 'tie_curtains'
        ? '③ カーテン2枚を外側タッセルへ固定'
        : '施錠完了！'
    );

    // Evening school sky backdrop inside window bay
    const grad = ctx.createLinearGradient(0, l.wy, 0, l.wy + l.wh);
    grad.addColorStop(0, '#4E6B8C');
    grad.addColorStop(0.55, '#E4A879');
    grad.addColorStop(1, '#F3CFA2');
    ctx.fillStyle = grad;
    ctx.fillRect(l.wx, l.wy, l.ww, l.wh);

    // Subtle target frame slot grooves so snapping alignment is obvious
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    for (let i = 1; i < WINDOW_PANE_COUNT; i++) {
      const gx = l.wx + i * l.paneW;
      ctx.beginPath();
      ctx.moveTo(gx, l.wy + 4);
      ctx.lineTo(gx, l.wy + l.wh - 4);
      ctx.stroke();
    }
    ctx.restore();

    // 4 sliding glass panes
    panes.forEach((p, i) => {
      const px = l.wx + i * l.paneW + p.offset;
      ctx.fillStyle = 'rgba(235, 244, 248, 0.34)';
      ctx.strokeStyle = p.closed ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.lineWidth = p.closed ? 4 : 3;
      ctx.fillRect(px + 2, l.wy + 4, l.paneW - 4, l.wh - 8);
      ctx.strokeRect(px + 2, l.wy + 4, l.paneW - 4, l.wh - 8);
      // Glass diagonal sheen
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(px + 18, l.wy + 28);
      ctx.lineTo(px + 42, l.wy + 12);
      ctx.stroke();

      if (!p.closed && dragPane === -1) {
        const ax = px + l.paneW / 2;
        const ay = l.wy + l.wh / 2;
        drawArrow(ctx, ax, ay, ax - p.offset * 0.9, ay, ENGINE_COLORS.yellow, 3, pulse);
      }
    });

    // Outer wooden window frame
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(l.wx - 2, l.wy - 2, l.ww + 4, l.wh + 4);

    // ② Crescent metallic latch at center mullion
    ctx.save();
    ctx.translate(l.lock.x, l.lock.y);
    ctx.fillStyle = '#B8C0C8';
    ctx.strokeStyle = stage === 'turn_lock' ? ENGINE_COLORS.yellow : '#2B3136';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.rotate((crescentDeg * Math.PI) / 180);
    ctx.fillStyle = crescentDeg >= CRESCENT_LOCK_DEG ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
    ctx.beginPath();
    ctx.roundRect(-6, -34, 12, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    if (stage === 'turn_lock') {
      ctx.save();
      ctx.strokeStyle = ENGINE_COLORS.yellow;
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(l.lock.x, l.lock.y, 44, -Math.PI / 2, 0);
      ctx.stroke();
      ctx.restore();
    }

    // ③ Two curtains + brass tassel anchors
    if (stage === 'tie_curtains' || stage === 'done') {
      const c0W = 112 - curtains[0].amt * 64;
      const c1W = 112 - curtains[1].amt * 64;
      ctx.fillStyle = '#E6DFD3';
      ctx.strokeStyle = curtains[0].snapped ? ENGINE_COLORS.sage : ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.fillRect(l.wx - 10, l.wy - 4, c0W, l.wh + 8);
      ctx.strokeRect(l.wx - 10, l.wy - 4, c0W, l.wh + 8);

      ctx.strokeStyle = curtains[1].snapped ? ENGINE_COLORS.sage : ENGINE_COLORS.woodDark;
      ctx.fillRect(l.wx + l.ww + 10 - c1W, l.wy - 4, c1W, l.wh + 8);
      ctx.strokeRect(l.wx + l.ww + 10 - c1W, l.wy - 4, c1W, l.wh + 8);

      // Brass tassel ties
      [l.wx + 12, l.wx + l.ww - 12].forEach((tx, idx) => {
        ctx.fillStyle = curtains[idx].snapped ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(tx, l.wy + l.wh * 0.58, 9, 0, Math.PI * 2);
        ctx.fill();
      });
      if (!curtains[0].snapped) {
        drawArrow(ctx, l.wx + c0W, l.wy + l.wh * 0.58, l.wx + 24, l.wy + l.wh * 0.58, ENGINE_COLORS.yellow, 3, pulse);
      }
      if (!curtains[1].snapped) {
        drawArrow(ctx, l.wx + l.ww - c1W, l.wy + l.wh * 0.58, l.wx + l.ww - 24, l.wy + l.wh * 0.58, ENGINE_COLORS.yellow, 3, pulse);
      }
    }

    raf = requestAnimationFrame(render);
  };

  render(performance.now());
  raf = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(raf);
    unbind();
    surface.dispose();
  };
};

// =========================================================================
// 9. [cmn_locker] ロッカー用具テトリス収納 (R key / tap rotate)
// =========================================================================
export const mountLockerTetrisTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;

  const placed = LOCKER_TOOLS.map(() => null as { c: number; r: number; turns: number } | null);
  const turns = LOCKER_TOOLS.map(() => 0);
  let selectedIdx = 0;
  let dragIdx = -1;
  let dragX = 0;
  let dragY = 0;
  let doorProgress = 0;
  let draggingDoor = false;
  let latched = false;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const cell = Math.max(24, Math.min(46, Math.floor((w - 220) / LOCKER_GRID_COLS)));
    const gx = 32;
    const gy = 76;
    const gw = LOCKER_GRID_COLS * cell;
    const gh = LOCKER_GRID_ROWS * cell;
    const trayX = gx + gw + 26;
    const rotBtn = { x: trayX, y: h - 54, w: Math.max(120, w - trayX - 24), h: 36 };
    return { w, h, cell, gx, gy, gw, gh, trayX, rotBtn };
  };

  const occupiedKeysExcluding = (skipIdx: number) => {
    const set = new Set<string>();
    placed.forEach((p, i) => {
      if (!p || i === skipIdx) return;
      const cells = rotateCells90(LOCKER_TOOLS[i].cells, p.turns);
      for (const off of cells) {
        set.add(`${p.c + off.c},${p.r + off.r}`);
      }
    });
    return set;
  };

  const syncStep = () => {
    const placedCount = placed.filter(Boolean).length;
    callbacks.onStep(placedCount + (doorProgress >= 0.92 ? 1 : 0) + (latched ? 1 : 0), LOCKER_TOOLS.length + 2);
    const stage = getLockerStage({
      placedCount,
      requiredCount: LOCKER_TOOLS.length,
      doorProgress,
      latched,
    });
    if (!done && stage === 'done') {
      done = true;
      callbacks.playSfx('complete');
      callbacks.onComplete();
    }
  };
  syncStep();

  const rotateSelected = () => {
    if (done) return;
    const idx = dragIdx >= 0 ? dragIdx : selectedIdx;
    if (idx < 0 || placed[idx] !== null) return;
    turns[idx] = (turns[idx] + 1) % 4;
    callbacks.playSfx('rotate', idx);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'r' || e.key === 'R') {
      rotateSelected();
    }
  };
  window.addEventListener('keydown', onKey);

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      const placedCount = placed.filter(Boolean).length;
      const stage = getLockerStage({ placedCount, requiredCount: LOCKER_TOOLS.length, doorProgress, latched });

      if (stage === 'close_door') {
        if (x >= l.gx - 12 && x <= l.gx + l.gw + 16 && y >= l.gy && y <= l.gy + l.gh) {
          draggingDoor = true;
          callbacks.playSfx('tick', 2);
        }
        return;
      }

      if (stage === 'lock_latch') {
        if (Math.hypot(x - (l.gx + l.gw - 32), y - (l.gy + l.gh / 2)) < 44) {
          latched = true;
          callbacks.playSfx('latch', 1);
          syncStep();
        }
        return;
      }

      // Rotate button tap (mobile friendly!)
      if (x >= l.rotBtn.x && x <= l.rotBtn.x + l.rotBtn.w && y >= l.rotBtn.y && y <= l.rotBtn.y + l.rotBtn.h) {
        rotateSelected();
        return;
      }

      // Pick placed tool back up
      for (let i = 0; i < LOCKER_TOOLS.length; i++) {
        const p = placed[i];
        if (!p) continue;
        const cells = rotateCells90(LOCKER_TOOLS[i].cells, p.turns);
        const hit = cells.some(
          (off) =>
            x >= l.gx + (p.c + off.c) * l.cell &&
            x <= l.gx + (p.c + off.c + 1) * l.cell &&
            y >= l.gy + (p.r + off.r) * l.cell &&
            y <= l.gy + (p.r + off.r + 1) * l.cell
        );
        if (hit) {
          turns[i] = p.turns;
          placed[i] = null;
          selectedIdx = i;
          dragIdx = i;
          dragX = x;
          dragY = y;
          callbacks.playSfx('tick', i);
          syncStep();
          return;
        }
      }

      // Pick unplaced tool from right tray
      const unplaced = LOCKER_TOOLS.map((t, idx) => ({ t, idx })).filter((item) => !placed[item.idx]);
      for (let u = 0; u < unplaced.length; u++) {
        const rowY = l.gy + u * 44;
        if (x >= l.trayX && x <= l.w - 20 && y >= rowY && y <= rowY + 40) {
          selectedIdx = unplaced[u].idx;
          dragIdx = unplaced[u].idx;
          dragX = x;
          dragY = y;
          callbacks.playSfx('tick', selectedIdx);
          return;
        }
      }
    },
    onMove: (x, y) => {
      const l = getLayout();
      if (draggingDoor) {
        doorProgress = Math.max(0, Math.min(1, 1 - (x - l.gx) / l.gw));
        if (doorProgress >= 0.92) {
          doorProgress = 1;
          draggingDoor = false;
          callbacks.playSfx('click_lock', 0);
          syncStep();
        }
        return;
      }
      if (dragIdx >= 0) {
        dragX = x;
        dragY = y;
      }
    },
    onUp: (x, y) => {
      draggingDoor = false;
      if (dragIdx < 0) return;
      const l = getLayout();
      const cells = rotateCells90(LOCKER_TOOLS[dragIdx].cells, turns[dragIdx]);
      const originC = Math.round((x - l.gx - l.cell * 0.5) / l.cell);
      const originR = Math.round((y - l.gy - l.cell * 0.5) / l.cell);
      const occ = occupiedKeysExcluding(dragIdx);
      if (canPlaceLockerTool(cells, originC, originR, occ)) {
        placed[dragIdx] = { c: originC, r: originR, turns: turns[dragIdx] };
        callbacks.playSfx('snap', dragIdx);
        const nextUnplaced = placed.findIndex((p) => p === null);
        if (nextUnplaced >= 0) selectedIdx = nextUnplaced;
        syncStep();
      } else {
        callbacks.playSfx('error');
      }
      dragIdx = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const placedCount = placed.filter(Boolean).length;
    const stage = getLockerStage({ placedCount, requiredCount: LOCKER_TOOLS.length, doorProgress, latched });
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'wood');
    drawChip(
      ctx,
      l.w / 2,
      28,
      stage === 'pack'
        ? `掃除用具を枠へ収納（R / ボタンで回転） ${placedCount}/${LOCKER_TOOLS.length}`
        : stage === 'close_door'
        ? '扉を左へスライドして閉じる'
        : stage === 'lock_latch'
        ? '掛け金ロックをタップ'
        : '収納完了！'
    );

    // Locker interior grid (6×4)
    ctx.fillStyle = '#2A333B';
    ctx.strokeStyle = '#191F24';
    ctx.lineWidth = 4;
    ctx.fillRect(l.gx, l.gy, l.gw, l.gh);
    ctx.strokeRect(l.gx, l.gy, l.gw, l.gh);

    for (let r = 0; r < LOCKER_GRID_ROWS; r++) {
      for (let c = 0; c < LOCKER_GRID_COLS; c++) {
        ctx.strokeStyle = 'rgba(230,223,211,0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(l.gx + c * l.cell, l.gy + r * l.cell, l.cell, l.cell);
      }
    }

    // Placed pieces
    placed.forEach((p, idx) => {
      if (!p) return;
      const spec = LOCKER_TOOLS[idx];
      const cells = rotateCells90(spec.cells, p.turns);
      ctx.fillStyle = spec.color;
      ctx.strokeStyle = '#1E2528';
      ctx.lineWidth = 2;
      cells.forEach((off) => {
        ctx.beginPath();
        ctx.roundRect(l.gx + (p.c + off.c) * l.cell + 2, l.gy + (p.r + off.r) * l.cell + 2, l.cell - 4, l.cell - 4, 5);
        ctx.fill();
        ctx.stroke();
      });
    });

    // Right tray with unplaced tools
    const unplaced = LOCKER_TOOLS.map((t, idx) => ({ t, idx })).filter((item) => !placed[item.idx]);
    unplaced.forEach((item, u) => {
      const rowY = l.gy + u * 44;
      const active = item.idx === selectedIdx;
      ctx.fillStyle = active ? 'rgba(34,42,36,0.88)' : 'rgba(24,30,36,0.68)';
      ctx.strokeStyle = active ? ENGINE_COLORS.yellow : 'rgba(230,223,211,0.22)';
      ctx.lineWidth = active ? 2.4 : 1;
      ctx.beginPath();
      ctx.roundRect(l.trayX, rowY, Math.max(120, l.w - l.trayX - 24), 38, 6);
      ctx.fill();
      ctx.stroke();
      // Tiny shape preview with crisp dark border so brown broom stands out cleanly
      const previewCells = rotateCells90(item.t.cells, turns[item.idx]);
      previewCells.forEach((off) => {
        ctx.fillStyle = item.t.color;
        ctx.strokeStyle = '#14191D';
        ctx.lineWidth = 1;
        ctx.fillRect(l.trayX + 10 + off.c * 8, rowY + 8 + off.r * 8, 7, 7);
        ctx.strokeRect(l.trayX + 10 + off.c * 8, rowY + 8 + off.r * 8, 7, 7);
      });
      ctx.fillStyle = '#F7F2E7';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.t.label, l.trayX + 54, rowY + 19);
    });

    // Rotate button
    if (stage === 'pack') {
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(l.rotBtn.x, l.rotBtn.y, l.rotBtn.w, l.rotBtn.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('↻ 90° 回転 (R)', l.rotBtn.x + l.rotBtn.w / 2, l.rotBtn.y + l.rotBtn.h / 2 + 1);
    }

    // Active drag ghost preview + snap validity highlight
    if (dragIdx >= 0) {
      const spec = LOCKER_TOOLS[dragIdx];
      const cells = rotateCells90(spec.cells, turns[dragIdx]);
      const originC = Math.round((dragX - l.gx - l.cell * 0.5) / l.cell);
      const originR = Math.round((dragY - l.gy - l.cell * 0.5) / l.cell);
      const valid = canPlaceLockerTool(cells, originC, originR, occupiedKeysExcluding(dragIdx));
      cells.forEach((off) => {
        ctx.fillStyle = valid ? 'rgba(107,163,141,0.45)' : 'rgba(212,101,90,0.45)';
        ctx.strokeStyle = valid ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
        ctx.lineWidth = 2;
        ctx.fillRect(l.gx + (originC + off.c) * l.cell + 2, l.gy + (originR + off.r) * l.cell + 2, l.cell - 4, l.cell - 4);
        ctx.strokeRect(l.gx + (originC + off.c) * l.cell + 2, l.gy + (originR + off.r) * l.cell + 2, l.cell - 4, l.cell - 4);
      });
    }

    // Sliding steel locker door & latch
    if (stage === 'close_door' || stage === 'lock_latch' || stage === 'done') {
      const doorW = Math.max(22, l.gw * doorProgress);
      ctx.fillStyle = '#505B65';
      ctx.strokeStyle = '#1D2226';
      ctx.lineWidth = 3;
      ctx.fillRect(l.gx + l.gw - doorW, l.gy, doorW, l.gh);
      ctx.strokeRect(l.gx + l.gw - doorW, l.gy, doorW, l.gh);
      if (stage === 'close_door') {
        drawArrow(ctx, l.gx + l.gw - 24, l.gy + l.gh / 2, l.gx + 24, l.gy + l.gh / 2, ENGINE_COLORS.yellow, 4, pulse);
      }
      if (stage === 'lock_latch' || stage === 'done') {
        ctx.fillStyle = latched ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.roundRect(l.gx + l.gw - 46, l.gy + l.gh / 2 - 18, 28, 36, 6);
        ctx.fill();
        ctx.stroke();
      }
    }

    raf = requestAnimationFrame(render);
  };

  render(performance.now());
  raf = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    unbind();
    surface.dispose();
  };
};

// =========================================================================
// 10. [cmn_clock] 壁時計の電池交換＆時刻合わせ (Hard)
// =========================================================================
export const mountClockBatteryTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;

  const targetMin = [275, 510, 620, 195][Math.floor(Math.random() * 4)]; // e.g. 04:35, 08:30, 10:20, 03:15
  let currentMin = (targetMin + 135) % 720;

  const screwDeg = [0, 0];
  const screwsRemoved: [boolean, boolean] = [false, false];
  const oldRemoved: [boolean, boolean] = [false, false];
  const newInserted: [boolean, boolean] = [false, false];
  let coverClosed = false;
  let timeMatched = false;

  let dragScrew = -1;
  let prevAng = 0;
  let dragBat = -1; // 0,1 = new battery index
  let dragBatX = 0;
  let dragBatY = 0;
  let draggingDial = false;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    return {
      w,
      h,
      cx: w / 2,
      cy: h / 2 + 10,
      screws: [
        { x: w / 2 - 96, y: h / 2 + 10 },
        { x: w / 2 + 96, y: h / 2 + 10 },
      ],
      slots: [
        { x: w / 2, y: h / 2 - 16, polarityRight: true }, // left -, right +
        { x: w / 2, y: h / 2 + 32, polarityRight: false }, // left +, right -
      ],
      dial: { x: w / 2 + 165, y: h / 2 + 12, r: 44 },
    };
  };

  const syncStep = () => {
    const step =
      (screwsRemoved[0] ? 1 : 0) +
      (screwsRemoved[1] ? 1 : 0) +
      (oldRemoved[0] ? 1 : 0) +
      (oldRemoved[1] ? 1 : 0) +
      (newInserted[0] ? 1 : 0) +
      (newInserted[1] ? 1 : 0) +
      (coverClosed ? 1 : 0) +
      (timeMatched ? 1 : 0);
    callbacks.onStep(step, 8);
    const stage = getClockStage({ screwsRemoved, oldRemoved, newInserted, coverClosed, timeMatched });
    if (!done && stage === 'done') {
      done = true;
      callbacks.playSfx('complete');
      callbacks.onComplete();
    }
  };
  syncStep();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      const stage = getClockStage({ screwsRemoved, oldRemoved, newInserted, coverClosed, timeMatched });

      if (stage === 'unscrew') {
        for (let i = 0; i < 2; i++) {
          if (screwsRemoved[i]) continue;
          if (Math.hypot(x - l.screws[i].x, y - l.screws[i].y) < 36) {
            dragScrew = i;
            prevAng = Math.atan2(y - l.screws[i].y, x - l.screws[i].x);
            callbacks.playSfx('tick', i);
            return;
          }
        }
        return;
      }

      if (stage === 'replace_batteries') {
        // First pull out old batteries
        for (let i = 0; i < 2; i++) {
          if (!oldRemoved[i] && Math.abs(x - l.slots[i].x) < 62 && Math.abs(y - l.slots[i].y) < 20) {
            oldRemoved[i] = true;
            callbacks.playSfx('drop');
            syncStep();
            return;
          }
        }
        // Pick up new battery from bottom tray
        for (let b = 0; b < 2; b++) {
          if (newInserted[b]) continue;
          const bx = l.cx - 72 + b * 144;
          const by = l.h - 46;
          if (Math.abs(x - bx) < 58 && Math.abs(y - by) < 24) {
            dragBat = b;
            dragBatX = x;
            dragBatY = y;
            callbacks.playSfx('tick', 2);
            return;
          }
        }
        return;
      }

      if (stage === 'close_cover') {
        if (Math.hypot(x - l.cx, y - l.cy) < 120) {
          coverClosed = true;
          callbacks.playSfx('click_lock', 1);
          syncStep();
        }
        return;
      }

      if (stage === 'set_time') {
        if (Math.hypot(x - l.dial.x, y - l.dial.y) < l.dial.r + 18) {
          draggingDial = true;
          prevAng = Math.atan2(y - l.dial.y, x - l.dial.x);
          callbacks.playSfx('tick', 4);
        }
      }
    },
    onMove: (x, y) => {
      const l = getLayout();
      if (dragScrew >= 0) {
        const s = l.screws[dragScrew];
        const ang = Math.atan2(y - s.y, x - s.x);
        let delta = ang - prevAng;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        prevAng = ang;
        // Encourage counter-clockwise turning (accept smooth drag either direction if CCW dominant)
        if (delta < 0) {
          screwDeg[dragScrew] += Math.abs((delta * 180) / Math.PI) * 1.45;
          if (Math.random() < 0.2) callbacks.playSfx('rotate', dragScrew);
          if (screwDeg[dragScrew] >= CLOCK_SCREW_TURN_DEG) {
            screwsRemoved[dragScrew] = true;
            dragScrew = -1;
            callbacks.playSfx('latch', 0);
            syncStep();
          }
        }
        return;
      }
      if (dragBat >= 0) {
        dragBatX = x;
        dragBatY = y;
        return;
      }
      if (draggingDial) {
        const ang = Math.atan2(y - l.dial.y, x - l.dial.x);
        let delta = ang - prevAng;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        prevAng = ang;
        currentMin = (currentMin + (delta * 60) / (Math.PI * 2) * 3 + 720) % 720;
        if (Math.random() < 0.16) callbacks.playSfx('tick', Math.round(currentMin));
      }
    },
    onUp: (x, y) => {
      const l = getLayout();
      if (dragBat >= 0) {
        const targetSlot = l.slots[dragBat];
        if (oldRemoved[dragBat] && Math.hypot(x - targetSlot.x, y - targetSlot.y) < 48) {
          newInserted[dragBat] = true;
          callbacks.playSfx('snap', dragBat);
          syncStep();
        } else {
          callbacks.playSfx('error');
        }
        dragBat = -1;
      }
      if (draggingDial) {
        draggingDial = false;
        if (isClockWithinTolerance(currentMin, targetMin)) {
          currentMin = targetMin;
          timeMatched = true;
          callbacks.playSfx('beep_ok');
          syncStep();
        }
      }
      dragScrew = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const stage = getClockStage({ screwsRemoved, oldRemoved, newInserted, coverClosed, timeMatched });
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'board');
    drawChip(
      ctx,
      l.w / 2,
      28,
      stage === 'unscrew'
        ? '① ネジ2本を反時計回りで外す'
        : stage === 'replace_batteries'
        ? '② 古い電池を抜き新品を＋/−一致で挿入'
        : stage === 'close_cover'
        ? '③ フタをタップして閉じる'
        : stage === 'set_time'
        ? `④ ダイヤルで ${formatClock12(targetMin)} に合わせる`
        : '調整完了！'
    );

    if (stage === 'set_time' || stage === 'done') {
      // Front clock face + target readout + rear tuning dial
      ctx.save();
      ctx.translate(l.cx - 42, l.cy);
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (let h = 0; h < 12; h++) {
        const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = h % 3 === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 84, Math.sin(a) * 84);
        ctx.lineTo(Math.cos(a) * 96, Math.sin(a) * 96);
        ctx.stroke();
      }
      // Hour & minute hands
      const hAng = ((currentMin / 720) * Math.PI * 2) - Math.PI / 2;
      const mAng = (((currentMin % 60) / 60) * Math.PI * 2) - Math.PI / 2;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(hAng) * 52, Math.sin(hAng) * 52);
      ctx.stroke();
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(mAng) * 80, Math.sin(mAng) * 80);
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawChip(ctx, l.cx - 42, l.h - 26, `現在 ${formatClock12(currentMin)}`, isClockWithinTolerance(currentMin, targetMin) ? ENGINE_COLORS.sage : 'rgba(30,45,39,0.9)');

      // Rear tuning dial
      ctx.fillStyle = '#9E7B5B';
      ctx.strokeStyle = isClockWithinTolerance(currentMin, targetMin) ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(l.dial.x, l.dial.y, l.dial.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const knobA = ((currentMin % 60) / 60) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = '#F7F2E7';
      ctx.beginPath();
      ctx.arc(l.dial.x + Math.cos(knobA) * 26, l.dial.y + Math.sin(knobA) * 26, 7, 0, Math.PI * 2);
      ctx.fill();
      drawChip(ctx, l.dial.x, l.dial.y + 62, '裏ダイヤル');
    } else {
      // Back housing view (unscrew → replace batteries → close cover)
      ctx.fillStyle = '#505860';
      ctx.strokeStyle = '#252B30';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(l.cx, l.cy, 128, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (stage === 'unscrew') {
        // Recessed battery cover panel seam & polarity emblem
        ctx.save();
        ctx.fillStyle = '#444C54';
        ctx.strokeStyle = 'rgba(230,223,211,0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(l.cx - 72, l.cy - 54, 144, 108, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(230,223,211,0.48)';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BATTERY COVER', l.cx, l.cy - 10);
        ctx.fillText('AA × 2', l.cx, l.cy + 12);
        ctx.restore();

        l.screws.forEach((s, i) => {
          const prog = Math.min(1, screwDeg[i] / CLOCK_SCREW_TURN_DEG);
          // Dashed CCW rotation hint arc
          if (!screwsRemoved[i]) {
            ctx.save();
            ctx.strokeStyle = `rgba(245,206,82,${0.4 + pulse * 0.45})`;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(s.x, s.y, 30, Math.PI * 0.15, Math.PI * 1.45, true);
            ctx.stroke();
            ctx.restore();
          }
          ctx.strokeStyle = screwsRemoved[i] ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 24, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
          ctx.stroke();
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate((-screwDeg[i] * Math.PI) / 180);
          ctx.fillStyle = screwsRemoved[i] ? '#394048' : '#B8C0C8';
          ctx.beginPath();
          ctx.arc(0, 0, 14, 0, Math.PI * 2);
          ctx.fill();
          if (!screwsRemoved[i]) {
            ctx.strokeStyle = '#252B30';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-8, 0);
            ctx.lineTo(8, 0);
            ctx.moveTo(0, -8);
            ctx.lineTo(0, 8);
            ctx.stroke();
          }
          ctx.restore();
        });
      } else {
        // Polarized AA battery bay
        l.slots.forEach((sl, i) => {
          ctx.fillStyle = '#2B3136';
          ctx.strokeStyle = newInserted[i] ? ENGINE_COLORS.sage : 'rgba(230,223,211,0.4)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(sl.x - 62, sl.y - 18, 124, 36, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#F5CE52';
          ctx.font = 'bold 14px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(sl.polarityRight ? '−' : '＋', sl.x - 48, sl.y);
          ctx.fillText(sl.polarityRight ? '＋' : '−', sl.x + 48, sl.y);

          if (!oldRemoved[i]) {
            ctx.fillStyle = '#8C7A6B';
            ctx.beginPath();
            ctx.roundRect(sl.x - 42, sl.y - 13, 84, 26, 4);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.font = 'bold 10px sans-serif';
            ctx.fillText('旧電池（抜）', sl.x, sl.y);
          } else if (newInserted[i]) {
            ctx.fillStyle = ENGINE_COLORS.sage;
            ctx.beginPath();
            ctx.roundRect(sl.x - 42, sl.y - 13, 84, 26, 4);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.font = 'bold 10px sans-serif';
            ctx.fillText(sl.polarityRight ? '−  NEW  ＋' : '＋  NEW  −', sl.x, sl.y);
          }
        });

        // New battery tray at bottom
        if (stage === 'replace_batteries') {
          [0, 1].forEach((b) => {
            if (newInserted[b]) return;
            const bx = dragBat === b ? dragBatX : l.cx - 72 + b * 144;
            const by = dragBat === b ? dragBatY : l.h - 46;
            const rightPlus = l.slots[b].polarityRight;
            ctx.fillStyle = ENGINE_COLORS.sage;
            ctx.strokeStyle = ENGINE_COLORS.yellow;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(bx - 48, by - 14, 96, 28, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFF';
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(rightPlus ? '− NEW ＋' : '＋ NEW −', bx, by);
          });
        }
        if (stage === 'close_cover') {
          drawArrow(ctx, l.cx, l.cy - 108, l.cx, l.cy - 64, ENGINE_COLORS.yellow, 4, pulse);
        }
      }
    }

    raf = requestAnimationFrame(render);
  };

  render(performance.now());
  raf = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(raf);
    unbind();
    surface.dispose();
  };
};
