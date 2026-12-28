import { drawStudentCharacter } from './characterRenderer';
import { PlayerAppearance } from './types';
import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  adjustColumnCount,
  areAllWiresMatched,
  buildPrintTargets,
  COTTON_REQUIRED_TAPS,
  evaluateIdSwipe,
  findWireSnapIndex,
  FirstAidItemId,
  getColumnStatus,
  getFirstAidDeliverPhase,
  getFirstAidPickupPhase,
  getIdSwipeFeedback,
  ID_SWIPE_COMPLETE_PROGRESS,
  isBroomDeliveryComplete,
  isDistributionComplete,
  isPaperAligned,
  isWaterLevelInTarget,
  SCHOOL_WIRE_SPECS,
  STAIN_ERASE_THRESHOLD,
  WATER_TARGET_TOL,
  WIRE_SNAP_RADIUS,
  WRINGER_REQUIRED_PRESSES,
} from './commonTasksC1Logic';

const DEFAULT_ID_APPEARANCE: PlayerAppearance = {
  color: '#D4655A',
  genderPreset: 'neutral',
  hairStyle: 'bob',
  hairColor: '#3C322C',
  skinTone: '#F4DAC3',
  eyeColor: '#4A3A32',
  blazerOn: true,
  layerStyle: 'vest',
  layerColor: '#E5DCCB',
  bottomStyle: 'slacks',
  neckStyle: 'tie',
  neckColor: '#D4655A',
  sockLength: 'mid',
  accessory: 'none',
};

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function drawRoundedArrow(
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

function drawLedLamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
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
      ? 'rgba(107,163,141,0.55)'
      : state === 'amber'
      ? 'rgba(245,206,82,0.55)'
      : state === 'red'
      ? 'rgba(212,101,90,0.5)'
      : 'transparent';

  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius * (1.7 + pulse * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#1E2528';
  ctx.beginPath();
  ctx.arc(x, y, radius + 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  if (state !== 'off') {
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.3, y - radius * 0.3, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTinyChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg = 'rgba(30,45,39,0.88)',
  fg = '#F7F2E7'
) {
  ctx.save();
  ctx.font = 'bold 12px "Hiragino Sans", "Yu Gothic", sans-serif';
  const tw = ctx.measureText(label).width;
  const pw = tw + 18;
  const ph = 24;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 12);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

function spawnSparkles(
  list: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }>,
  x: number,
  y: number,
  color = '#F5CE52',
  count = 12
) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.35;
    const sp = 55 + Math.random() * 95;
    list.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 20,
      life: 0.45 + Math.random() * 0.35,
      color,
    });
  }
}

function updateAndDrawSparkles(
  ctx: CanvasRenderingContext2D,
  list: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }>,
  dt: number
) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 150 * dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2 + p.life * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// =========================================================================
// 1. [cmn_carry_prints] プリント束の回収＆配布
// =========================================================================
export const mountCarryPrintsTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;
  const sparkles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];

  if (taskCtx.stage === 'deliver') {
    // ── DELIVERY: 4–5 column sticky-note allocation (tap/drag sheets, tap excess to return) ──
    const targets = buildPrintTargets(taskCtx.difficulty, Math.floor(Math.random() * 10));
    let counts = targets.map(() => 0);
    const colCount = targets.length;
    let draggingSheet = false;
    let dragX = 0;
    let dragY = 0;
    let hoverCol = -1;
    let completedOnce = false;

    const getLayout = (w: number, h: number) => {
      const marginX = 36;
      const usableW = w - marginX * 2;
      const gap = 14;
      const colW = Math.min(108, (usableW - gap * (colCount - 1)) / colCount);
      const totalW = colW * colCount + gap * (colCount - 1);
      const startX = (w - totalW) / 2;
      const pileY = h - 78;
      const slotY = 92;
      const slotH = h - 208;
      const cols = targets.map((_, i) => ({
        x: startX + i * (colW + gap),
        y: slotY,
        w: colW,
        h: slotH,
      }));
      return { cols, source: { x: w / 2, y: pileY, w: 120, h: 52 } };
    };

    const syncProgress = () => {
      const exact = targets.filter((t, i) => counts[i] === t).length;
      callbacks.onStep(exact, colCount);
      if (!completedOnce && isDistributionComplete(counts, targets)) {
        completedOnce = true;
        done = true;
        const { width, height } = surface.getSize();
        spawnSparkles(sparkles, width / 2, height * 0.45, ENGINE_COLORS.sage, 18);
        callbacks.playSfx('complete');
        callbacks.onComplete();
      }
    };
    syncProgress();

    const hitCol = (x: number, y: number, cols: ReturnType<typeof getLayout>['cols']) =>
      cols.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y - 24 && y <= c.y + c.h + 12);

    const addSheet = (colIdx: number, x: number, y: number) => {
      if (done || colIdx < 0) return;
      counts = adjustColumnCount(counts, colIdx, 1);
      const status = getColumnStatus(counts[colIdx], targets[colIdx]);
      if (status === 'exact') {
        callbacks.playSfx('toss', 2);
        spawnSparkles(sparkles, x, y, ENGINE_COLORS.sage, 10);
      } else if (status === 'over') {
        callbacks.playSfx('error');
      } else {
        callbacks.playSfx('tap', counts[colIdx]);
      }
      syncProgress();
    };

    const unbind = bindCapturedPointer(canvas, {
      onDown: (x, y) => {
        if (done) return;
        const { width, height } = surface.getSize();
        const layout = getLayout(width, height);
        const s = layout.source;
        if (Math.abs(x - s.x) <= s.w * 0.6 && Math.abs(y - s.y) <= s.h * 0.7) {
          draggingSheet = true;
          dragX = x;
          dragY = y;
          callbacks.playSfx('tick', 2);
          return;
        }
        const ci = hitCol(x, y, layout.cols);
        if (ci >= 0) {
          const st = getColumnStatus(counts[ci], targets[ci]);
          if (st === 'over') {
            counts = adjustColumnCount(counts, ci, -1);
            callbacks.playSfx('swipe', 0.4);
            syncProgress();
          } else {
            addSheet(ci, layout.cols[ci].x + layout.cols[ci].w / 2, layout.cols[ci].y + layout.cols[ci].h / 2);
          }
        }
      },
      onMove: (x, y) => {
        if (!draggingSheet) return;
        dragX = x;
        dragY = y;
        const { width, height } = surface.getSize();
        hoverCol = hitCol(x, y, getLayout(width, height).cols);
      },
      onUp: (x, y) => {
        if (!draggingSheet) return;
        draggingSheet = false;
        const { width, height } = surface.getSize();
        const cols = getLayout(width, height).cols;
        const ci = hitCol(x, y, cols);
        hoverCol = -1;
        if (ci >= 0) {
          addSheet(ci, cols[ci].x + cols[ci].w / 2, cols[ci].y + cols[ci].h / 2);
        }
      },
    });

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      time += dt;
      const { width: w, height: h } = surface.getSize();
      const layout = getLayout(w, h);
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);

      drawTaskTrayBackdrop(ctx, w, h, 'wood');
      drawTinyChip(ctx, w / 2, 32, '付箋の数どおりに分配（超過はタップ返却）');

      layout.cols.forEach((c, i) => {
        const count = counts[i];
        const target = targets[i];
        const status = getColumnStatus(count, target);
        const isHover = hoverCol === i;

        // Desk slot mat
        ctx.fillStyle = isHover ? 'rgba(245,206,82,0.22)' : 'rgba(28,42,36,0.34)';
        ctx.strokeStyle =
          status === 'exact'
            ? ENGINE_COLORS.sage
            : status === 'over'
            ? ENGINE_COLORS.terra
            : isHover
            ? ENGINE_COLORS.yellow
            : 'rgba(230,223,211,0.35)';
        ctx.lineWidth = status === 'exact' || isHover ? 3 : 1.8;
        ctx.beginPath();
        ctx.roundRect(c.x, c.y, c.w, c.h, 8);
        ctx.fill();
        ctx.stroke();

        // LED lamp above sticky note
        drawLedLamp(
          ctx,
          c.x + c.w / 2,
          c.y - 22,
          6,
          status === 'exact' ? 'green' : status === 'over' ? 'red' : 'amber',
          pulse
        );

        // Sticky note with target number
        ctx.fillStyle = status === 'exact' ? '#D6EFE3' : ENGINE_COLORS.yellow;
        ctx.strokeStyle = ENGINE_COLORS.woodDark;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(c.x + c.w * 0.18, c.y - 10, c.w * 0.64, 30, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(target), c.x + c.w / 2, c.y + 5.5);

        // Stacked sheets visual
        const showN = Math.min(count, 9);
        for (let s = 0; s < showN; s++) {
          const sy = c.y + c.h - 24 - s * 10;
          const jitter = ((i * 7 + s * 3) % 5) - 2;
          ctx.fillStyle = status === 'over' && s >= target ? '#FAD7D3' : ENGINE_COLORS.cream;
          ctx.strokeStyle = '#6E6356';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(c.x + 12 + jitter * 0.6, sy, c.w - 24, 18, 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = 'rgba(38,46,61,0.22)';
          ctx.fillRect(c.x + 20, sy + 6, c.w - 40, 2);
        }

        // Current count badge
        ctx.fillStyle =
          status === 'exact'
            ? ENGINE_COLORS.sage
            : status === 'over'
            ? ENGINE_COLORS.terra
            : ENGINE_COLORS.ink;
        ctx.beginPath();
        ctx.roundRect(c.x + c.w / 2 - 22, c.y + c.h - 14, 44, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`${count}/${target}`, c.x + c.w / 2, c.y + c.h - 2.5);

        if (status === 'over') {
          drawTinyChip(ctx, c.x + c.w / 2, c.y + c.h / 2, '−1', ENGINE_COLORS.terra, '#FFF');
        }
      });

      // Bottom source pile
      const src = layout.source;
      ctx.fillStyle = '#CFC6B8';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(src.x - src.w / 2, src.y - src.h / 2 + 6, src.w, src.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(src.x - src.w / 2, src.y - src.h / 2, src.w, src.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px "Hiragino Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('プリント山（引く）', src.x, src.y + 3);

      // Animated arrow pointing to first incomplete column
      const firstUnder = targets.findIndex((t, i) => counts[i] < t);
      if (firstUnder >= 0 && !draggingSheet && !done) {
        const fc = layout.cols[firstUnder];
        drawRoundedArrow(ctx, src.x, src.y - 30, fc.x + fc.w / 2, fc.y + fc.h + 10, ENGINE_COLORS.yellow, 3, pulse);
      }

      if (draggingSheet) {
        ctx.save();
        ctx.translate(dragX, dragY);
        ctx.rotate(-0.08);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-34, -22, 68, 44, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      updateAndDrawSparkles(ctx, sparkles, dt);
      raf = requestAnimationFrame(render);
    };

    render(performance.now());
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      unbind();
      surface.dispose();
    };
  }

  // ── PICKUP: Align 3 skewed paper stacks (±8px, ±4°) → swipe red twine across ──
  const stacks = [
    { ox: -135, oy: 24, angle: -24, aligned: false, snapFlash: 0 },
    { ox: 14, oy: -48, angle: 19, aligned: false, snapFlash: 0 },
    { ox: 138, oy: 28, angle: -17, aligned: false, snapFlash: 0 },
  ];
  let dragIdx = -1;
  let dragOffX = 0;
  let dragOffY = 0;
  let twineProgress = 0;
  let swipingTwine = false;
  let twineStartX = 0;
  let statusText = '';
  let statusTimer = 0;

  const getCenter = () => {
    const { width: w, height: h } = surface.getSize();
    return { cx: w / 2, cy: h / 2 + 12, w, h };
  };

  const syncStep = () => {
    const alignedCount = stacks.filter((s) => s.aligned).length;
    const total = stacks.length + 1;
    callbacks.onStep(alignedCount + (twineProgress >= 1 ? 1 : 0), total);
  };
  syncStep();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { cx, cy } = getCenter();
      const allAligned = stacks.every((s) => s.aligned);
      if (allAligned) {
        if (Math.abs(y - cy) <= 58 && x <= cx + 10) {
          swipingTwine = true;
          twineStartX = x;
          callbacks.playSfx('tick', 4);
        }
        return;
      }
      for (let i = stacks.length - 1; i >= 0; i--) {
        const s = stacks[i];
        if (s.aligned) continue;
        if (Math.hypot(x - (cx + s.ox), y - (cy + s.oy)) <= 66) {
          dragIdx = i;
          dragOffX = cx + s.ox - x;
          dragOffY = cy + s.oy - y;
          // Auto-straighten gently as player grabs it to stay tactile & frustration-free
          callbacks.playSfx('tick', i);
          break;
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { cx, cy } = getCenter();
      if (swipingTwine) {
        const span = 220;
        const p = Math.max(0, Math.min(1, (x - Math.min(twineStartX, cx - 105)) / span));
        if (p > twineProgress) {
          twineProgress = p;
          if (Math.random() < 0.25) callbacks.playSfx('swipe', twineProgress);
        }
        return;
      }
      if (dragIdx < 0) return;
      const s = stacks[dragIdx];
      s.ox = x + dragOffX - cx;
      s.oy = y + dragOffY - cy;
      // Rotate smoothly toward 0° proportional to proximity to frame center
      const dist = Math.hypot(s.ox, s.oy);
      const targetAngle = dist < 110 ? (s.angle * dist) / 110 : s.angle;
      s.angle += (targetAngle - s.angle) * 0.28;
      if (dist < 26) {
        s.angle *= 0.65;
      }
    },
    onUp: () => {
      if (swipingTwine) {
        swipingTwine = false;
        if (twineProgress >= 0.88) {
          twineProgress = 1;
          done = true;
          const { cx, cy } = getCenter();
          spawnSparkles(sparkles, cx, cy, ENGINE_COLORS.yellow, 20);
          callbacks.playSfx('swipe', 1);
          callbacks.playSfx('pickup');
          syncStep();
          callbacks.onComplete();
        } else {
          twineProgress *= 0.4;
          callbacks.playSfx('error');
        }
        return;
      }
      if (dragIdx < 0) return;
      const s = stacks[dragIdx];
      // Slight magnetic assist when dropped right near ±8px / ±4°
      const nearCenter = Math.abs(s.ox) <= 22 && Math.abs(s.oy) <= 22;
      if (nearCenter && Math.abs(s.angle) <= 10) {
        s.ox *= 0.2;
        s.oy *= 0.2;
        s.angle *= 0.2;
      }
      if (isPaperAligned(s.ox, s.oy, s.angle)) {
        s.ox = 0;
        s.oy = 0;
        s.angle = 0;
        s.aligned = true;
        s.snapFlash = 1;
        const { cx, cy } = getCenter();
        spawnSparkles(sparkles, cx, cy, ENGINE_COLORS.sage, 12);
        statusText = 'トスッ！';
        statusTimer = 0.7;
        callbacks.playSfx('toss', dragIdx);
        syncStep();
      } else {
        callbacks.playSfx('drop');
      }
      dragIdx = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    if (statusTimer > 0) statusTimer = Math.max(0, statusTimer - dt);
    const { cx, cy, w, h } = getCenter();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
    const allAligned = stacks.every((s) => s.aligned);

    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    drawTinyChip(
      ctx,
      w / 2,
      32,
      allAligned ? '赤い荷紐を右へスワイプ' : '3つの用紙束を中央枠へ揃える'
    );

    // Alignment target frame
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = allAligned ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
    ctx.lineWidth = allAligned ? 3.5 : 2.5;
    ctx.setLineDash(allAligned ? [] : [8, 6]);
    ctx.fillStyle = 'rgba(40,59,51,0.34)';
    ctx.beginPath();
    ctx.roundRect(-84, -56, 168, 112, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Draw stacks (aligned underneath, active on top)
    const order = stacks
      .map((s, idx) => ({ s, idx }))
      .sort((a, b) => (a.idx === dragIdx ? 1 : b.idx === dragIdx ? -1 : a.s.aligned ? -1 : 1));

    for (const { s, idx } of order) {
      if (s.snapFlash > 0) s.snapFlash = Math.max(0, s.snapFlash - dt * 2.5);
      const stackOffset = s.aligned ? idx * -3 : 0;
      ctx.save();
      ctx.translate(cx + s.ox, cy + s.oy + stackOffset);
      ctx.rotate((s.angle * Math.PI) / 180);
      // Drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.roundRect(-72, -45, 148, 96, 4);
      ctx.fill();
      // Cream paper block
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.strokeStyle =
        s.aligned && s.snapFlash > 0
          ? ENGINE_COLORS.yellow
          : s.aligned
          ? ENGINE_COLORS.sage
          : idx === dragIdx
          ? ENGINE_COLORS.yellow
          : '#6E6356';
      ctx.lineWidth = idx === dragIdx || s.snapFlash > 0 ? 3 : 1.8;
      ctx.beginPath();
      ctx.roundRect(-74, -48, 148, 96, 3);
      ctx.fill();
      ctx.stroke();
      // Printed worksheet lines
      ctx.fillStyle = 'rgba(38,46,61,0.22)';
      for (let ly = -30; ly <= 26; ly += 14) {
        ctx.fillRect(-56, ly, ly === -30 ? 64 : 112, 3);
      }
      ctx.restore();

      if (!s.aligned && dragIdx === -1) {
        drawRoundedArrow(ctx, cx + s.ox * 0.65, cy + s.oy * 0.65, cx + s.ox * 0.25, cy + s.oy * 0.25, ENGINE_COLORS.yellow, 2.5, pulse);
      }
    }

    // Red twine swipe bar when aligned
    if (allAligned) {
      ctx.save();
      const yLine = cy;
      ctx.strokeStyle = 'rgba(212,101,90,0.38)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 108, yLine);
      ctx.lineTo(cx + 108, yLine);
      ctx.stroke();

      // Active twine fill
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx - 108, yLine);
      ctx.lineTo(cx - 108 + 216 * twineProgress, yLine);
      ctx.stroke();

      // Twine knot handle
      const hx = cx - 108 + 216 * twineProgress;
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.strokeStyle = '#FFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hx, yLine, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (twineProgress < 0.95) {
        drawRoundedArrow(ctx, hx + 24, yLine, cx + 116, yLine, ENGINE_COLORS.yellow, 3.5, pulse);
      }
      ctx.restore();
    }

    if (statusTimer > 0 && statusText) {
      drawTinyChip(ctx, cx, cy - 78, statusText, ENGINE_COLORS.sage, '#FFFFFF');
    }

    // Bottom step LEDs
    for (let i = 0; i < 4; i++) {
      const lit = i < 3 ? stacks[i].aligned : twineProgress >= 1;
      drawLedLamp(ctx, cx - 42 + i * 28, h - 28, 6, lit ? 'green' : 'off', pulse);
    }

    updateAndDrawSparkles(ctx, sparkles, dt);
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
// 2. [cmn_carry_firstaid] 救急箱の急送
// =========================================================================
export const mountCarryFirstAidTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;
  const sparkles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];

  if (taskCtx.stage === 'deliver') {
    // ── DELIVERY: unlock 2 buckles → ① cotton 3x → ② gauze snap → ③ left/right tape pull ──
    const bucklesUnlocked: [boolean, boolean] = [false, false];
    let cottonTaps = 0;
    let gauzeSnapped = false;
    let draggingGauze = false;
    let gauzeX = 0;
    let gauzeY = 0;
    let tapeLeft = 0;
    let tapeRight = 0;
    let dragTape: 'left' | 'right' | null = null;
    let shake = 0;

    const getLayout = (w: number, h: number) => ({
      cx: w / 2,
      cy: h / 2 + 12,
      w,
      h,
      buckleL: { x: w / 2 - 90, y: 74 },
      buckleR: { x: w / 2 + 90, y: 74 },
      cotton: { x: w / 2 - 165, y: h / 2 + 10 },
      gauzeHome: { x: w / 2 + 165, y: h / 2 + 10 },
      wound: { x: w / 2, y: h / 2 + 16 },
    });

    const syncProgress = () => {
      const step =
        (bucklesUnlocked[0] && bucklesUnlocked[1] ? 1 : 0) +
        (cottonTaps >= COTTON_REQUIRED_TAPS ? 1 : 0) +
        (gauzeSnapped ? 1 : 0) +
        (tapeLeft >= 1 && tapeRight >= 1 ? 1 : 0);
      callbacks.onStep(step, 4);
      const phase = getFirstAidDeliverPhase({ bucklesUnlocked, cottonTaps, gauzeSnapped, tapeLeft, tapeRight });
      if (!done && phase === 'done') {
        done = true;
        const l = getLayout(surface.getSize().width, surface.getSize().height);
        spawnSparkles(sparkles, l.wound.x, l.wound.y, ENGINE_COLORS.sage, 22);
        callbacks.playSfx('complete');
        callbacks.onComplete();
      }
    };
    syncProgress();

    const unbind = bindCapturedPointer(canvas, {
      onDown: (x, y) => {
        if (done) return;
        const { width, height } = surface.getSize();
        const l = getLayout(width, height);
        const phase = getFirstAidDeliverPhase({ bucklesUnlocked, cottonTaps, gauzeSnapped, tapeLeft, tapeRight });

        if (phase === 'unlock') {
          if (!bucklesUnlocked[0] && Math.hypot(x - l.buckleL.x, y - l.buckleL.y) < 34) {
            bucklesUnlocked[0] = true;
            callbacks.playSfx('latch', 1);
            syncProgress();
            return;
          }
          if (!bucklesUnlocked[1] && Math.hypot(x - l.buckleR.x, y - l.buckleR.y) < 34) {
            bucklesUnlocked[1] = true;
            callbacks.playSfx('latch', 1);
            syncProgress();
            return;
          }
          shake = 0.2;
          callbacks.playSfx('error');
          return;
        }

        if (phase === 'cotton') {
          if (Math.hypot(x - l.cotton.x, y - l.cotton.y) < 46 || Math.hypot(x - l.wound.x, y - l.wound.y) < 52) {
            cottonTaps = Math.min(COTTON_REQUIRED_TAPS, cottonTaps + 1);
            callbacks.playSfx('scrub', cottonTaps);
            spawnSparkles(sparkles, l.wound.x, l.wound.y, '#8CC2E0', 7);
            syncProgress();
          } else {
            shake = 0.16;
            callbacks.playSfx('error');
          }
          return;
        }

        if (phase === 'gauze') {
          if (Math.hypot(x - l.gauzeHome.x, y - l.gauzeHome.y) < 54) {
            draggingGauze = true;
            gauzeX = x;
            gauzeY = y;
            callbacks.playSfx('tick', 3);
          } else {
            shake = 0.16;
            callbacks.playSfx('error');
          }
          return;
        }

        if (phase === 'tape') {
          if (tapeLeft < 1 && x >= l.wound.x - 108 && x <= l.wound.x + 12 && Math.abs(y - l.wound.y) < 40) {
            dragTape = 'left';
            callbacks.playSfx('tick', 1);
          } else if (tapeRight < 1 && x >= l.wound.x - 12 && x <= l.wound.x + 108 && Math.abs(y - l.wound.y) < 40) {
            dragTape = 'right';
            callbacks.playSfx('tick', 1);
          }
        }
      },
      onMove: (x, y) => {
        if (done) return;
        const { width, height } = surface.getSize();
        const l = getLayout(width, height);
        if (draggingGauze) {
          gauzeX = x;
          gauzeY = y;
          return;
        }
        if (dragTape === 'left') {
          tapeLeft = Math.max(tapeLeft, Math.min(1, (l.wound.x - 18 - x) / 76));
        } else if (dragTape === 'right') {
          tapeRight = Math.max(tapeRight, Math.min(1, (x - (l.wound.x + 18)) / 76));
        }
      },
      onUp: (x, y) => {
        const { width, height } = surface.getSize();
        const l = getLayout(width, height);
        if (draggingGauze) {
          draggingGauze = false;
          if (Math.hypot(x - l.wound.x, y - l.wound.y) < 58) {
            gauzeSnapped = true;
            callbacks.playSfx('snap', 2);
            spawnSparkles(sparkles, l.wound.x, l.wound.y, ENGINE_COLORS.cream, 10);
            syncProgress();
          } else {
            callbacks.playSfx('drop');
          }
        }
        if (dragTape) {
          if (dragTape === 'left' && tapeLeft >= 0.78) {
            tapeLeft = 1;
            callbacks.playSfx('swipe', 0.8);
            syncProgress();
          } else if (dragTape === 'right' && tapeRight >= 0.78) {
            tapeRight = 1;
            callbacks.playSfx('swipe', 0.8);
            syncProgress();
          }
          dragTape = null;
        }
      },
    });

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      time += dt;
      if (shake > 0) shake = Math.max(0, shake - dt);
      const { width: w, height: h } = surface.getSize();
      const l = getLayout(w, h);
      const phase = getFirstAidDeliverPhase({ bucklesUnlocked, cottonTaps, gauzeSnapped, tapeLeft, tapeRight });
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

      drawTaskTrayBackdrop(ctx, w, h, 'plaster');
      ctx.save();
      if (shake > 0) ctx.translate(Math.sin(time * 75) * 5, 0);

      const phaseChip =
        phase === 'unlock'
          ? 'バックルを2つタップして解除'
          : phase === 'cotton'
          ? `① 消毒コットン (${cottonTaps}/3)`
          : phase === 'gauze'
          ? '② ガーゼを中央へスナップ'
          : phase === 'tape'
          ? '③ テープを左右に引いて固定'
          : '処置完了！';
      drawTinyChip(ctx, w / 2, 30, phaseChip);

      // Top buckle strip (medical kit rim)
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 52, 280, 44, 8);
      ctx.fill();
      ctx.stroke();
      [l.buckleL, l.buckleR].forEach((b, i) => {
        const unlocked = bucklesUnlocked[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(unlocked ? (i === 0 ? -0.6 : 0.6) : 0);
        ctx.fillStyle = unlocked ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-20, -11, 40, 22, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFF';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(unlocked ? '開' : '鍵', 0, 1);
        ctx.restore();
      });

      // Green rescue mat + center target band
      ctx.fillStyle = '#DCEAE3';
      ctx.strokeStyle = ENGINE_COLORS.sage;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 110, l.wound.y - 68, 220, 136, 14);
      ctx.fill();
      ctx.stroke();

      // Wound spot / clean red mark (becomes covered by gauze)
      ctx.fillStyle = cottonTaps >= 3 ? '#E9A7A0' : '#D4655A';
      ctx.beginPath();
      ctx.ellipse(l.wound.x, l.wound.y, 26, 13, -0.15, 0, Math.PI * 2);
      ctx.fill();
      if (cottonTaps > 0 && cottonTaps < 3) {
        ctx.strokeStyle = '#8CC2E0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(l.wound.x, l.wound.y, 34, 0, (Math.PI * 2 * cottonTaps) / 3);
        ctx.stroke();
      }

      // ① Antiseptic cotton button (left)
      ctx.save();
      ctx.globalAlpha = phase === 'cotton' ? 1 : 0.52;
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = phase === 'cotton' ? ENGINE_COLORS.yellow : '#9BA3A8';
      ctx.lineWidth = phase === 'cotton' ? 3.5 : 1.6;
      ctx.beginPath();
      ctx.arc(l.cotton.x, l.cotton.y, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8CC2E0';
      ctx.beginPath();
      ctx.arc(l.cotton.x, l.cotton.y, 12, 0, Math.PI * 2);
      ctx.fill();
      drawTinyChip(ctx, l.cotton.x, l.cotton.y + 46, '① 消毒');
      ctx.restore();
      if (phase === 'cotton') {
        drawRoundedArrow(ctx, l.cotton.x + 36, l.cotton.y, l.wound.x - 40, l.wound.y, ENGINE_COLORS.yellow, 3, pulse);
      }

      // ② Gauze pad (right → center)
      if (!gauzeSnapped) {
        const gx = draggingGauze ? gauzeX : l.gauzeHome.x;
        const gy = draggingGauze ? gauzeY : l.gauzeHome.y;
        ctx.save();
        ctx.globalAlpha = phase === 'gauze' || draggingGauze ? 1 : 0.52;
        ctx.fillStyle = '#FFFDF9';
        ctx.strokeStyle = phase === 'gauze' ? ENGINE_COLORS.yellow : '#9BA3A8';
        ctx.lineWidth = phase === 'gauze' ? 3.5 : 1.6;
        ctx.beginPath();
        ctx.roundRect(gx - 30, gy - 26, 60, 52, 6);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#E0DAD0';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(gx - 22, gy - 18, 44, 36);
        drawTinyChip(ctx, l.gauzeHome.x, l.gauzeHome.y + 46, '② ガーゼ');
        ctx.restore();
        if (phase === 'gauze' && !draggingGauze) {
          drawRoundedArrow(ctx, l.gauzeHome.x - 38, l.gauzeHome.y, l.wound.x + 40, l.wound.y, ENGINE_COLORS.yellow, 3, pulse);
        }
      } else {
        // Snapped gauze pad over wound
        ctx.fillStyle = '#FFFDF9';
        ctx.strokeStyle = '#BFB8AB';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(l.wound.x - 34, l.wound.y - 28, 68, 56, 6);
        ctx.fill();
        ctx.stroke();

        // ③ Tape strips left/right
        const lLen = 14 + tapeLeft * 64;
        const rLen = 14 + tapeRight * 64;
        ctx.fillStyle = tapeLeft >= 1 ? ENGINE_COLORS.sage : '#F5CE52';
        ctx.strokeStyle = ENGINE_COLORS.woodDark;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(l.wound.x - 24 - lLen, l.wound.y - 10, lLen, 20, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = tapeRight >= 1 ? ENGINE_COLORS.sage : '#F5CE52';
        ctx.beginPath();
        ctx.roundRect(l.wound.x + 24, l.wound.y - 10, rLen, 20, 4);
        ctx.fill();
        ctx.stroke();

        if (phase === 'tape') {
          if (tapeLeft < 1) {
            drawRoundedArrow(ctx, l.wound.x - 42, l.wound.y, l.wound.x - 104, l.wound.y, ENGINE_COLORS.yellow, 3, pulse);
          }
          if (tapeRight < 1) {
            drawRoundedArrow(ctx, l.wound.x + 42, l.wound.y, l.wound.x + 104, l.wound.y, ENGINE_COLORS.yellow, 3, pulse);
          }
        }
      }

      ctx.restore();
      updateAndDrawSparkles(ctx, sparkles, dt);
      raf = requestAnimationFrame(render);
    };

    render(performance.now());
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      unbind();
      surface.dispose();
    };
  }

  // ── PICKUP: Snap 3 missing items into silhouettes → close lid → rotate 2 buckles ──
  const items: Array<{ id: FirstAidItemId; label: string; slotX: number; x: number; y: number; homeX: number; homeY: number; snapped: boolean; color: string }> = [
    { id: 'bandage', label: '包帯', slotX: -92, x: -130, y: 102, homeX: -130, homeY: 102, snapped: false, color: '#F7F2E7' },
    { id: 'antiseptic', label: '消毒液', slotX: 0, x: 0, y: 102, homeX: 0, homeY: 102, snapped: false, color: '#5B82A6' },
    { id: 'icepack', label: '冷却材', slotX: 92, x: 130, y: 102, homeX: 130, homeY: 102, snapped: false, color: '#8CC2E0' },
  ];
  let dragItemIdx = -1;
  let lidClosed = false;
  const bucklesLocked: [boolean, boolean] = [false, false];

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    return { w, h, cx: w / 2, cy: h / 2 - 6 };
  };

  const syncProgress = () => {
    const packedCount = items.filter((it) => it.snapped).length;
    const total = items.length + 3;
    const cur = packedCount + (lidClosed ? 1 : 0) + (bucklesLocked[0] ? 1 : 0) + (bucklesLocked[1] ? 1 : 0);
    callbacks.onStep(cur, total);
    const phase = getFirstAidPickupPhase({
      packedCount,
      requiredCount: items.length,
      lidClosed,
      bucklesLocked,
    });
    if (!done && phase === 'done') {
      done = true;
      const { cx, cy } = getLayout();
      spawnSparkles(sparkles, cx, cy, ENGINE_COLORS.sage, 20);
      callbacks.playSfx('pickup');
      callbacks.onComplete();
    }
  };
  syncProgress();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { cx, cy } = getLayout();
      const packedCount = items.filter((it) => it.snapped).length;
      const phase = getFirstAidPickupPhase({ packedCount, requiredCount: items.length, lidClosed, bucklesLocked });

      if (phase === 'pack') {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.snapped) continue;
          if (Math.hypot(x - (cx + it.x), y - (cy + it.y)) < 44) {
            dragItemIdx = i;
            callbacks.playSfx('tick', i);
            break;
          }
        }
        return;
      }

      if (phase === 'close_lid') {
        if (Math.abs(x - cx) < 150 && Math.abs(y - cy) < 100) {
          lidClosed = true;
          callbacks.playSfx('drop');
          syncProgress();
        }
        return;
      }

      if (phase === 'lock_buckles') {
        if (!bucklesLocked[0] && Math.hypot(x - (cx - 88), y - (cy + 58)) < 38) {
          bucklesLocked[0] = true;
          callbacks.playSfx('latch', 0);
          syncProgress();
        } else if (!bucklesLocked[1] && Math.hypot(x - (cx + 88), y - (cy + 58)) < 38) {
          bucklesLocked[1] = true;
          callbacks.playSfx('latch', 0);
          syncProgress();
        }
      }
    },
    onMove: (x, y) => {
      if (dragItemIdx < 0) return;
      const { cx, cy } = getLayout();
      items[dragItemIdx].x = x - cx;
      items[dragItemIdx].y = y - cy;
    },
    onUp: () => {
      if (dragItemIdx < 0) return;
      const it = items[dragItemIdx];
      const { cx, cy } = getLayout();
      if (Math.hypot(it.x - it.slotX, it.y - (-18)) < 54) {
        it.x = it.slotX;
        it.y = -18;
        it.snapped = true;
        spawnSparkles(sparkles, cx + it.slotX, cy - 18, ENGINE_COLORS.sage, 9);
        callbacks.playSfx('snap', dragItemIdx);
        syncProgress();
      } else {
        it.x = it.homeX;
        it.y = it.homeY;
        callbacks.playSfx('drop');
      }
      dragItemIdx = -1;
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const { w, h, cx, cy } = getLayout();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const packedCount = items.filter((it) => it.snapped).length;
    const phase = getFirstAidPickupPhase({ packedCount, requiredCount: items.length, lidClosed, bucklesLocked });

    drawTaskTrayBackdrop(ctx, w, h, 'plaster');
    drawTinyChip(
      ctx,
      w / 2,
      30,
      phase === 'pack'
        ? '不足品3点を救急箱へ収納'
        : phase === 'close_lid'
        ? 'フタをタップして閉じる'
        : phase === 'lock_buckles'
        ? '左右バックルを回転ロック'
        : '準備完了！'
    );

    // Open or closed white medical box
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = lidClosed ? '#F7F2E7' : '#E8ECEA';
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-150, -82, 300, 146, 12);
    ctx.fill();
    ctx.stroke();

    if (!lidClosed) {
      // Silhouette compartments inside open kit
      items.forEach((it) => {
        ctx.fillStyle = it.snapped ? 'rgba(107,163,141,0.18)' : 'rgba(38,46,61,0.12)';
        ctx.strokeStyle = it.snapped ? ENGINE_COLORS.sage : 'rgba(38,46,61,0.38)';
        ctx.setLineDash(it.snapped ? [] : [5, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(it.slotX - 36, -54, 72, 72, 8);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      });
    } else {
      // Red cross on closed lid
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.fillRect(-10, -48, 20, 62);
      ctx.fillRect(-31, -27, 62, 20);
      // Two rotating latch buckles
      [-88, 88].forEach((bx, idx) => {
        const locked = bucklesLocked[idx];
        ctx.save();
        ctx.translate(bx, 58);
        ctx.rotate(locked ? 0 : idx === 0 ? -0.65 : 0.65);
        ctx.fillStyle = locked ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-24, -13, 48, 26, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = locked ? '#FFF' : ENGINE_COLORS.ink;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(locked ? '施錠' : '回す', 0, 1);
        ctx.restore();
      });
    }

    // Draw movable supplies while lid is open
    if (!lidClosed) {
      items.forEach((it, idx) => {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.fillStyle = it.color;
        ctx.strokeStyle = idx === dragItemIdx ? ENGINE_COLORS.yellow : ENGINE_COLORS.ink;
        ctx.lineWidth = idx === dragItemIdx ? 3 : 1.8;
        if (it.id === 'bandage') {
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#D6CFC4';
          ctx.beginPath();
          ctx.arc(0, 0, 8, 0, Math.PI * 2);
          ctx.fill();
        } else if (it.id === 'antiseptic') {
          ctx.beginPath();
          ctx.roundRect(-14, -22, 28, 44, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#F7F2E7';
          ctx.fillRect(-10, -4, 20, 14);
        } else {
          ctx.beginPath();
          ctx.roundRect(-24, -16, 48, 32, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFF';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('❄', 0, 1);
        }
        if (!it.snapped) {
          drawTinyChip(ctx, 0, 36, it.label, 'rgba(38,46,61,0.8)', '#FFF');
        }
        ctx.restore();
        if (!it.snapped && dragItemIdx === -1) {
          drawRoundedArrow(ctx, it.x, it.y - 26, it.slotX, 16, ENGINE_COLORS.yellow, 2.5, pulse);
        }
      });
    }

    if (phase === 'close_lid') {
      drawRoundedArrow(ctx, 0, -108, 0, -64, ENGINE_COLORS.yellow, 4, pulse);
    }

    ctx.restore();
    updateAndDrawSparkles(ctx, sparkles, dt);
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
// 3. [cmn_carry_broom] 掃除用具＆バケツ運搬
// =========================================================================
export const mountCarryBroomTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;
  const sparkles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];

  if (taskCtx.stage === 'deliver') {
    // ── DELIVERY: Scrub 7 mud/spill stains (>=92% erased) → press wringer lever 3 times ──
    const stains = [
      { x: -140, y: -34, r: 28, w: 1 },
      { x: -72, y: 26, r: 32, w: 1 },
      { x: -18, y: -42, r: 26, w: 1 },
      { x: 46, y: 12, r: 34, w: 1 },
      { x: 112, y: -28, r: 28, w: 1 },
      { x: 146, y: 38, r: 24, w: 1 },
      { x: -118, y: 54, r: 22, w: 1 },
    ];
    let mopX = 0;
    let mopY = 0;
    let scrubbing = false;
    let wringerPresses = 0;
    let leverBounce = 0;
    let lastScrubSfx = 0;

    const getClearRatio = () => 1 - stains.reduce((a, s) => a + s.w, 0) / stains.length;

    const syncProgress = () => {
      const ratio = getClearRatio();
      const step = Math.min(3, Math.floor(ratio * 3)) + wringerPresses;
      callbacks.onStep(step, 3 + WRINGER_REQUIRED_PRESSES);
      if (!done && isBroomDeliveryComplete(ratio, wringerPresses)) {
        done = true;
        const { width, height } = surface.getSize();
        spawnSparkles(sparkles, width / 2, height / 2, ENGINE_COLORS.sage, 22);
        callbacks.playSfx('complete');
        callbacks.onComplete();
      }
    };
    syncProgress();

    const getLayout = () => {
      const { width: w, height: h } = surface.getSize();
      return { w, h, cx: w / 2, cy: h / 2 + 12, lever: { x: w - 82, y: h / 2 + 14 } };
    };

    const scrubAt = (x: number, y: number) => {
      const { cx, cy } = getLayout();
      let hit = false;
      for (const s of stains) {
        if (s.w <= 0) continue;
        const d = Math.hypot(x - (cx + s.x - 24), y - (cy + s.y));
        if (d < s.r + 34) {
          s.w = Math.max(0, s.w - 0.14);
          hit = true;
        }
      }
      if (hit && performance.now() - lastScrubSfx > 85) {
        lastScrubSfx = performance.now();
        callbacks.playSfx('scrub');
        spawnSparkles(sparkles, x, y, '#8CC2E0', 2);
      }
      syncProgress();
    };

    const unbind = bindCapturedPointer(canvas, {
      onDown: (x, y) => {
        if (done) return;
        const l = getLayout();
        const ratio = getClearRatio();
        if (ratio >= STAIN_ERASE_THRESHOLD) {
          if (Math.hypot(x - l.lever.x, y - l.lever.y) < 58) {
            wringerPresses = Math.min(WRINGER_REQUIRED_PRESSES, wringerPresses + 1);
            leverBounce = 1;
            callbacks.playSfx('latch', 0);
            spawnSparkles(sparkles, l.lever.x, l.lever.y, ENGINE_COLORS.yellow, 6);
            syncProgress();
          }
          return;
        }
        scrubbing = true;
        mopX = x;
        mopY = y;
        scrubAt(x, y);
      },
      onMove: (x, y) => {
        if (!scrubbing || done) return;
        mopX = x;
        mopY = y;
        scrubAt(x, y);
      },
      onUp: () => {
        scrubbing = false;
      },
    });

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      time += dt;
      if (leverBounce > 0) leverBounce = Math.max(0, leverBounce - dt * 4.5);
      const l = getLayout();
      const ratio = getClearRatio();
      const cleanDone = ratio >= STAIN_ERASE_THRESHOLD;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

      drawTaskTrayBackdrop(ctx, l.w, l.h, 'plaster');
      drawTinyChip(
        ctx,
        l.w / 2,
        30,
        cleanDone
          ? `絞りレバーを押し下げ (${wringerPresses}/${WRINGER_REQUIRED_PRESSES})`
          : `モップで床を擦り消し (${Math.round(ratio * 100)}% / 92%)`
      );

      // Floor tile zone
      ctx.fillStyle = '#D7CFC1';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(36, 56, l.w - 166, l.h - 90, 10);
      ctx.fill();
      ctx.stroke();

      // Mud / spill stains
      stains.forEach((s) => {
        if (s.w <= 0.02) return;
        ctx.save();
        ctx.globalAlpha = Math.min(0.9, s.w * 0.92);
        ctx.fillStyle = '#6E533B';
        ctx.beginPath();
        ctx.ellipse(l.cx + s.x - 24, l.cy + s.y, s.r * (0.7 + s.w * 0.3), s.r * 0.72, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8A6B4F';
        ctx.beginPath();
        ctx.ellipse(l.cx + s.x - 16, l.cy + s.y - 6, s.r * 0.45, s.r * 0.3, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Right-side wringer lever unit
      ctx.fillStyle = '#5B82A6';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(l.lever.x - 36, l.lever.y - 46, 72, 118, 10);
      ctx.fill();
      ctx.stroke();
      const handleY = l.lever.y - 26 + leverBounce * 42;
      ctx.strokeStyle = '#E6DFD3';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(l.lever.x, l.lever.y + 38);
      ctx.lineTo(l.lever.x, handleY);
      ctx.stroke();
      ctx.fillStyle = cleanDone ? ENGINE_COLORS.yellow : '#9BA3A8';
      ctx.beginPath();
      ctx.roundRect(l.lever.x - 24, handleY - 11, 48, 22, 10);
      ctx.fill();
      ctx.stroke();
      if (cleanDone && !done) {
        drawRoundedArrow(ctx, l.lever.x, handleY - 38, l.lever.x, handleY - 14, ENGINE_COLORS.yellow, 3.5, pulse);
      }

      // LED indicators for wringer presses
      for (let i = 0; i < WRINGER_REQUIRED_PRESSES; i++) {
        drawLedLamp(ctx, l.lever.x - 20 + i * 20, l.lever.y + 58, 5, i < wringerPresses ? 'green' : 'off', pulse);
      }

      // Mop head resting on floor (follows pointer while scrubbing)
      if (!cleanDone) {
        const mx = scrubbing ? mopX : l.cx - 110;
        const my = scrubbing ? mopY : l.cy + 78;
        ctx.save();
        ctx.translate(mx, my);
        ctx.fillStyle = '#F7F2E7';
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-24, -10, 48, 20, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.wood;
        ctx.fillRect(-4, -52, 8, 44);
        ctx.restore();
      }

      updateAndDrawSparkles(ctx, sparkles, dt);
      raf = requestAnimationFrame(render);
    };

    render(performance.now());
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      unbind();
      surface.dispose();
    };
  }

  // ── PICKUP: Faucet water fill to blue band (±6%) → tilt & pour 1 detergent cap ──
  const targetWater = 0.72;
  let waterLevel = 0.1;
  let faucetOpen = false;
  let waterStoppedOk = false;
  let detergentPoured = 0;
  let pouring = false;
  let waterSfxTick = 0;

  const syncProgress = () => {
    callbacks.onStep((waterStoppedOk ? 1 : 0) + (detergentPoured >= 1 ? 1 : 0), 2);
    if (!done && waterStoppedOk && detergentPoured >= 1) {
      done = true;
      const { width, height } = surface.getSize();
      spawnSparkles(sparkles, width / 2, height / 2, '#8CC2E0', 20);
      callbacks.playSfx('pickup');
      callbacks.onComplete();
    }
  };
  syncProgress();

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    return { w, h, cx: w / 2, cy: h / 2 + 24, faucet: { x: w / 2 - 125, y: 112 }, cap: { x: w / 2 + 135, y: 145 } };
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      if (!waterStoppedOk) {
        if (Math.hypot(x - l.faucet.x, y - l.faucet.y) < 58 || Math.abs(x - l.cx) < 90) {
          faucetOpen = true;
          callbacks.playSfx('latch', 1);
        }
        return;
      }
      if (Math.hypot(x - l.cap.x, y - l.cap.y) < 62) {
        pouring = true;
        callbacks.playSfx('tick', 2);
      }
    },
    onMove: () => {},
    onUp: () => {
      if (faucetOpen) {
        faucetOpen = false;
        if (isWaterLevelInTarget(waterLevel, targetWater)) {
          waterStoppedOk = true;
          callbacks.playSfx('snap', 3);
          const l = getLayout();
          spawnSparkles(sparkles, l.cx, l.cy, '#8CC2E0', 12);
          syncProgress();
        } else {
          callbacks.playSfx('error');
          if (waterLevel > targetWater + WATER_TARGET_TOL) {
            waterLevel = 0.2;
          }
        }
      }
      if (pouring) {
        pouring = false;
      }
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    if (faucetOpen && !waterStoppedOk) {
      waterLevel = Math.min(1, waterLevel + dt * 0.44);
      waterSfxTick += dt;
      if (waterSfxTick > 0.08) {
        waterSfxTick = 0;
        callbacks.playSfx('water', waterLevel);
      }
    }
    if (pouring && waterStoppedOk && !done) {
      detergentPoured = Math.min(1, detergentPoured + dt * 0.95);
      waterSfxTick += dt;
      if (waterSfxTick > 0.09) {
        waterSfxTick = 0;
        callbacks.playSfx('water', 0.85);
      }
      if (detergentPoured >= 1) syncProgress();
    }

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'plaster');
    drawTinyChip(
      ctx,
      l.w / 2,
      30,
      waterStoppedOk
        ? '洗剤キャップを長押しで注ぐ'
        : '蛇口を長押し→青いラインで止める'
    );

    // Faucet lever (left)
    ctx.save();
    ctx.fillStyle = '#8C969E';
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(l.faucet.x - 28, l.faucet.y - 16, 128, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(l.faucet.x + 84, l.faucet.y, 18, 26);
    // Turning knob
    ctx.translate(l.faucet.x, l.faucet.y - 18);
    ctx.rotate(faucetOpen ? 0.65 : 0);
    ctx.fillStyle = !waterStoppedOk ? ENGINE_COLORS.yellow : ENGINE_COLORS.sage;
    ctx.beginPath();
    ctx.roundRect(-24, -8, 48, 16, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Water stream
    if (faucetOpen) {
      ctx.fillStyle = 'rgba(110,186,232,0.78)';
      ctx.fillRect(l.faucet.x + 88, l.faucet.y + 24, 10, l.cy + 50 - l.faucet.y);
    }

    // Bucket body
    const bw = 152;
    const bh = 154;
    const bx = l.cx - bw / 2;
    const by = l.cy - bh / 2;
    ctx.fillStyle = '#283640';
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    // Filled water
    const fillH = Math.max(4, bh * waterLevel);
    const inBand = isWaterLevelInTarget(waterLevel, targetWater);
    ctx.fillStyle = detergentPoured > 0.1 ? '#6BA38D' : inBand ? '#66B7DF' : '#4E8FBD';
    ctx.beginPath();
    ctx.roundRect(bx + 4, by + bh - fillH, bw - 8, fillH - 4, [0, 0, 8, 8]);
    ctx.fill();

    // Blue target band (±6%)
    const bandTop = by + bh * (1 - (targetWater + WATER_TARGET_TOL));
    const bandH = bh * WATER_TARGET_TOL * 2;
    ctx.fillStyle = inBand ? 'rgba(245,206,82,0.34)' : 'rgba(140,194,224,0.25)';
    ctx.strokeStyle = inBand ? ENGINE_COLORS.yellow : '#8CC2E0';
    ctx.lineWidth = 2.5;
    ctx.fillRect(bx - 10, bandTop, bw + 20, bandH);
    ctx.strokeRect(bx - 10, bandTop, bw + 20, bandH);

    // Detergent cap (right)
    ctx.save();
    ctx.translate(l.cap.x, l.cap.y);
    ctx.rotate(pouring ? -1.05 : 0);
    ctx.globalAlpha = waterStoppedOk ? 1 : 0.45;
    ctx.fillStyle = '#F5CE52';
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-24, -18, 48, 36, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6BA38D';
    ctx.fillRect(-16, -6, 32, 12);
    ctx.restore();
    if (waterStoppedOk && !done && !pouring) {
      drawRoundedArrow(ctx, l.cap.x - 28, l.cap.y, l.cx + 76, l.cy - 30, ENGINE_COLORS.yellow, 3, pulse);
    }
    if (pouring && waterStoppedOk) {
      ctx.fillStyle = '#6BA38D';
      ctx.fillRect(l.cap.x - 36, l.cap.y + 8, 8, 82);
    }

    drawLedLamp(ctx, l.cx - 18, l.h - 26, 6, waterStoppedOk ? 'green' : 'amber', pulse);
    drawLedLamp(ctx, l.cx + 18, l.h - 26, 6, detergentPoured >= 1 ? 'green' : 'off', pulse);

    updateAndDrawSparkles(ctx, sparkles, dt);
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
// 4. [cmn_idcard] 生徒証スワイプ
// =========================================================================
export const mountIdCardSwipeTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;
  const sparkles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];

  const appearance = taskCtx.playerAppearance ?? DEFAULT_ID_APPEARANCE;
  const studentName = taskCtx.playerName || '生徒';

  let cardInSlot = false;
  let swiping = false;
  let swipeProgress = 0; // 0..1 across reader slot
  let swipeStartMs = 0;
  let springReturn = false;
  let ledState: 'off' | 'amber' | 'green' = 'off';
  let statusMsg = '生徒証をスロット左端へ装着';
  let msgTimer = 0;
  let cardFloatX = 0;
  let cardFloatY = 0;
  let draggingFromWallet = false;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const slotW = Math.min(440, w - 80);
    const slotX = (w - slotW) / 2;
    const slotY = 104;
    const walletX = w / 2;
    const walletY = h - 76;
    return { w, h, slotX, slotY, slotW, slotH: 52, walletX, walletY };
  };

  callbacks.onStep(0, 2);

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      if (!cardInSlot) {
        if (Math.hypot(x - l.walletX, y - l.walletY) < 95) {
          draggingFromWallet = true;
          cardFloatX = x;
          cardFloatY = y;
          callbacks.playSfx('tick', 2);
        }
        return;
      }
      const cardCenterX = l.slotX + 54 + swipeProgress * (l.slotW - 108);
      if (Math.abs(x - cardCenterX) < 88 && Math.abs(y - (l.slotY + 62)) < 76) {
        swiping = true;
        springReturn = false;
        swipeProgress = Math.min(swipeProgress, 0.08);
        swipeStartMs = performance.now();
        ledState = 'off';
        callbacks.playSfx('tick', 4);
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const l = getLayout();
      if (draggingFromWallet) {
        cardFloatX = x;
        cardFloatY = y;
        return;
      }
      if (!swiping) return;
      const travel = Math.max(120, l.slotW - 108);
      swipeProgress = Math.max(0, Math.min(1, (x - (l.slotX + 54)) / travel));
    },
    onUp: () => {
      if (draggingFromWallet) {
        draggingFromWallet = false;
        const l = getLayout();
        if (cardFloatY < l.slotY + 135) {
          cardInSlot = true;
          swipeProgress = 0;
          statusMsg = '0.50〜1.05秒で右へスワイプ';
          callbacks.playSfx('snap', 1);
          callbacks.onStep(1, 2);
        } else {
          callbacks.playSfx('drop');
        }
        return;
      }
      if (!swiping) return;
      swiping = false;
      const durationSec = (performance.now() - swipeStartMs) / 1000;
      const res = evaluateIdSwipe(swipeProgress, durationSec);
      const fb = getIdSwipeFeedback(res);
      statusMsg = `${fb.label} (${durationSec.toFixed(2)}s)`;
      msgTimer = 2.0;

      if (res === 'ok') {
        ledState = 'green';
        swipeProgress = 1;
        done = true;
        const l = getLayout();
        spawnSparkles(sparkles, l.slotX + l.slotW - 32, l.slotY + 26, ENGINE_COLORS.sage, 24);
        callbacks.playSfx('beep_ok');
        callbacks.onStep(2, 2);
        callbacks.onComplete();
      } else {
        ledState = 'amber';
        springReturn = true;
        callbacks.playSfx('error');
      }
    },
  });

  const drawIdCard = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.translate(x, y);
    // Card shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 2, -h / 2 + 4, w, h, 8);
    ctx.fill();
    // Base card
    ctx.fillStyle = '#F7F2E7';
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Custom player color header stripe
    ctx.fillStyle = appearance.color;
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, 20, [7, 7, 0, 0]);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('生徒証 / STUDENT ID', -w / 2 + 10, -h / 2 + 11);

    // Mini portrait box rendering the actual customized student character head
    const px = -w / 2 + 10;
    const py = -h / 2 + 28;
    const pw = 44;
    const ph = 48;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 5);
    ctx.fillStyle = '#E6DFD3';
    ctx.fill();
    ctx.clip();
    drawStudentCharacter(ctx, px + pw / 2, py + ph / 2 + 45, {
      appearance,
      facing: 1,
      moving: false,
      elapsed: time,
      scale: 0.72,
      showRing: false,
      showShadow: false,
    });
    ctx.restore();
    ctx.strokeStyle = '#BFB5A6';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(px, py, pw, ph);

    // Name & barcode
    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 13px "Hiragino Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(studentName.slice(0, 8), px + pw + 9, -h / 2 + 40);
    ctx.fillStyle = '#6E6356';
    ctx.font = '9px monospace';
    ctx.fillText('ID-2A-01', px + pw + 9, -h / 2 + 56);
    // Mini magnetic/barcode lines
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 3 === 0 ? ENGINE_COLORS.ink : '#4A4E55';
      ctx.fillRect(px + pw + 9 + i * 4.5, -h / 2 + 65, i % 2 === 0 ? 2 : 1, 9);
    }
    ctx.restore();
  };

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    if (msgTimer > 0) msgTimer = Math.max(0, msgTimer - dt);
    if (springReturn) {
      swipeProgress = Math.max(0, swipeProgress - dt * 2.8);
      if (swipeProgress <= 0.001) {
        swipeProgress = 0;
        springReturn = false;
      }
    }

    const l = getLayout();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    drawTaskTrayBackdrop(ctx, l.w, l.h, 'board');

    // Reader housing
    ctx.fillStyle = '#384148';
    ctx.strokeStyle = '#1E2528';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(l.slotX - 18, l.slotY - 38, l.slotW + 36, 98, 12);
    ctx.fill();
    ctx.stroke();

    // Digital readout strip
    ctx.fillStyle = '#151E1B';
    ctx.beginPath();
    ctx.roundRect(l.slotX, l.slotY - 26, l.slotW - 64, 28, 5);
    ctx.fill();
    ctx.fillStyle = ledState === 'green' ? '#8BE0B8' : ledState === 'amber' ? '#F5CE52' : '#E6DFD3';
    ctx.font = 'bold 12px "Hiragino Sans", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusMsg, l.slotX + 12, l.slotY - 12);

    // Status LEDs (Yellow / Green)
    drawLedLamp(ctx, l.slotX + l.slotW - 42, l.slotY - 12, 7.5, ledState === 'amber' ? 'amber' : 'off', pulse);
    drawLedLamp(ctx, l.slotX + l.slotW - 18, l.slotY - 12, 7.5, ledState === 'green' ? 'green' : 'off', pulse);

    // Magnetic swipe groove
    ctx.fillStyle = '#1A2024';
    ctx.beginPath();
    ctx.roundRect(l.slotX, l.slotY + 14, l.slotW, 24, 6);
    ctx.fill();

    // Progress arrow inside groove
    if (cardInSlot && !done) {
      drawRoundedArrow(
        ctx,
        l.slotX + 90,
        l.slotY + 26,
        l.slotX + l.slotW - 24,
        l.slotY + 26,
        swipeProgress >= ID_SWIPE_COMPLETE_PROGRESS ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow,
        3.5,
        pulse
      );
    }

    // Wallet pocket at bottom
    ctx.fillStyle = '#73573E';
    ctx.strokeStyle = '#473423';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(l.walletX - 96, l.walletY - 40, 192, 82, 12);
    ctx.fill();
    ctx.stroke();

    if (!cardInSlot && !draggingFromWallet) {
      drawIdCard(l.walletX, l.walletY - 6, 146, 86);
      drawRoundedArrow(ctx, l.walletX, l.walletY - 58, l.slotX + 60, l.slotY + 54, ENGINE_COLORS.yellow, 3.5, pulse);
    } else if (draggingFromWallet) {
      drawIdCard(cardFloatX, cardFloatY, 146, 86);
    } else {
      const cardX = l.slotX + 54 + swipeProgress * (l.slotW - 108);
      drawIdCard(cardX, l.slotY + 62, 146, 86);
    }

    updateAndDrawSparkles(ctx, sparkles, dt);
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
// 5. [cmn_wires] 分電盤・配電ワイヤーつなぎ
// =========================================================================
export const mountSchoolWiresTask: TaskMountFn = (container, _taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 340);
  const { canvas, ctx } = surface;
  let raf = 0;
  let lastT = performance.now();
  let time = 0;
  let done = false;
  const sparkles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];

  const totalPairs = SCHOOL_WIRE_SPECS.length; // 5 pairs (△ ○ □ ◇ ＋)
  const rightOrder = shuffle([0, 1, 2, 3, 4]);
  const connections: Array<number | null> = Array(totalPairs).fill(null);
  let activeLeft = -1;
  let dragX = 0;
  let dragY = 0;
  let breakerSlide = 0; // 0 = down (OFF), 1 = up (ON)
  let slidingBreaker = false;

  const getLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const panelX = 28;
    const panelY = 26;
    const panelW = w - 56;
    const panelH = h - 52;
    const leftX = panelX + 58;
    const rightX = panelX + panelW - 126;
    const topY = panelY + 52;
    const spacing = Math.min(54, (panelH - 96) / Math.max(1, totalPairs - 1));
    const leftNodes = SCHOOL_WIRE_SPECS.map((_, i) => ({ x: leftX, y: topY + i * spacing }));
    const rightNodes = SCHOOL_WIRE_SPECS.map((_, i) => ({ x: rightX, y: topY + i * spacing }));
    const breaker = {
      x: panelX + panelW - 46,
      y: panelY + panelH - 118,
      h: 64,
    };
    return { w, h, panelX, panelY, panelW, panelH, leftNodes, rightNodes, breaker };
  };

  const syncProgress = () => {
    let matched = 0;
    for (let i = 0; i < totalPairs; i++) {
      const rSlot = connections[i];
      if (rSlot !== null && rightOrder[rSlot] === i) matched++;
    }
    callbacks.onStep(matched + (breakerSlide >= 1 ? 1 : 0), totalPairs + 1);
  };
  syncProgress();

  const drawSagWire = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    matched: boolean
  ) => {
    const midX = (x1 + x2) / 2;
    const sag = Math.min(48, Math.hypot(x2 - x1, y2 - y1) * 0.16);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1 + 4);
    ctx.bezierCurveTo(midX, y1 + sag + 4, midX, y2 + sag + 4, x2, y2 + 4);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = matched ? 8 : 7;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(midX, y1 + sag, midX, y2 + sag, x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 2);
    ctx.bezierCurveTo(midX, y1 + sag - 2, midX, y2 + sag - 2, x2, y2 - 2);
    ctx.stroke();
    ctx.restore();
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const l = getLayout();
      const allWiresOk = areAllWiresMatched(connections, rightOrder, totalPairs);

      // Breaker switch at bottom-right
      if (allWiresOk && Math.abs(x - l.breaker.x) < 34 && y >= l.breaker.y - 24 && y <= l.breaker.y + l.breaker.h + 24) {
        slidingBreaker = true;
        callbacks.playSfx('tick', 4);
        return;
      }

      // Grab a left terminal
      for (let i = 0; i < totalPairs; i++) {
        const n = l.leftNodes[i];
        if (Math.hypot(x - n.x, y - n.y) < 28) {
          if (connections[i] !== null && rightOrder[connections[i]!] === i) {
            continue;
          }
          activeLeft = i;
          dragX = x;
          dragY = y;
          connections[i] = null;
          callbacks.playSfx('tick', i);
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const l = getLayout();
      if (slidingBreaker) {
        breakerSlide = Math.max(0, Math.min(1, 1 - (y - l.breaker.y) / l.breaker.h));
        return;
      }
      if (activeLeft >= 0) {
        dragX = x;
        dragY = y;
      }
    },
    onUp: (x, y) => {
      const l = getLayout();
      if (slidingBreaker) {
        slidingBreaker = false;
        if (breakerSlide >= 0.78) {
          breakerSlide = 1;
          done = true;
          spawnSparkles(sparkles, l.breaker.x, l.breaker.y, ENGINE_COLORS.sage, 24);
          callbacks.playSfx('latch', 1);
          callbacks.playSfx('complete');
          syncProgress();
          callbacks.onComplete();
        } else {
          breakerSlide = 0;
          callbacks.playSfx('error');
        }
        return;
      }
      if (activeLeft < 0) return;
      const snappedSlot = findWireSnapIndex(x, y, l.rightNodes, WIRE_SNAP_RADIUS);
      if (snappedSlot >= 0 && rightOrder[snappedSlot] === activeLeft) {
        connections[activeLeft] = snappedSlot;
        const rn = l.rightNodes[snappedSlot];
        spawnSparkles(sparkles, rn.x, rn.y, SCHOOL_WIRE_SPECS[activeLeft].color, 12);
        callbacks.playSfx('snap', activeLeft);
      } else if (snappedSlot >= 0) {
        callbacks.playSfx('error');
      } else {
        callbacks.playSfx('drop');
      }
      activeLeft = -1;
      syncProgress();
    },
  });

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;
    const l = getLayout();
    const allWiresOk = areAllWiresMatched(connections, rightOrder, totalPairs);
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);

    // Metallic school breaker box background
    ctx.fillStyle = '#3C434A';
    ctx.fillRect(0, 0, l.w, l.h);
    ctx.fillStyle = '#505860';
    ctx.strokeStyle = '#252B30';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(l.panelX, l.panelY, l.panelW, l.panelH, 10);
    ctx.fill();
    ctx.stroke();

    // Four corner screws
    const corners = [
      [l.panelX + 16, l.panelY + 16],
      [l.panelX + l.panelW - 16, l.panelY + 16],
      [l.panelX + 16, l.panelY + l.panelH - 16],
      [l.panelX + l.panelW - 16, l.panelY + l.panelH - 16],
    ];
    corners.forEach(([sx, sy]) => {
      ctx.fillStyle = '#8C949C';
      ctx.strokeStyle = '#252B30';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#252B30';
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy - 3);
      ctx.lineTo(sx + 4, sy + 3);
      ctx.stroke();
    });

    // Connected wires
    for (let i = 0; i < totalPairs; i++) {
      const rSlot = connections[i];
      if (rSlot === null) continue;
      const ln = l.leftNodes[i];
      const rn = l.rightNodes[rSlot];
      drawSagWire(ln.x, ln.y, rn.x, rn.y, SCHOOL_WIRE_SPECS[i].color, true);
    }

    // Active dragging wire
    if (activeLeft >= 0) {
      const ln = l.leftNodes[activeLeft];
      drawSagWire(ln.x, ln.y, dragX, dragY, SCHOOL_WIRE_SPECS[activeLeft].color, false);
    }

    // Draw Left & Right terminals with colorblind-friendly symbols (△ ○ □ ◇ ＋)
    for (let i = 0; i < totalPairs; i++) {
      const spec = SCHOOL_WIRE_SPECS[i];
      const ln = l.leftNodes[i];
      const connected = connections[i] !== null;

      ctx.fillStyle = spec.color;
      ctx.strokeStyle = connected ? ENGINE_COLORS.sage : '#1D2226';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(ln.x - 24, ln.y - 16, 48, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = i === 1 || i === 4 ? ENGINE_COLORS.ink : '#FFFFFF';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.symbol, ln.x, ln.y + 1);

      // Right terminal (shuffled)
      const rSpec = SCHOOL_WIRE_SPECS[rightOrder[i]];
      const rn = l.rightNodes[i];
      const rMatched = connections[rightOrder[i]] === i;
      ctx.fillStyle = rSpec.color;
      ctx.strokeStyle = rMatched ? ENGINE_COLORS.sage : '#1D2226';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(rn.x - 24, rn.y - 16, 48, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = rightOrder[i] === 1 || rightOrder[i] === 4 ? ENGINE_COLORS.ink : '#FFFFFF';
      ctx.fillText(rSpec.symbol, rn.x, rn.y + 1);

      // Lamp next to right terminal
      drawLedLamp(ctx, rn.x + 38, rn.y, 6, done ? 'green' : rMatched ? 'amber' : 'off', pulse);
    }

    // Main Breaker Switch (bottom-right, slide UP after all 5 connected)
    ctx.fillStyle = '#2B3136';
    ctx.strokeStyle = allWiresOk ? ENGINE_COLORS.yellow : '#1D2226';
    ctx.lineWidth = allWiresOk ? 2.8 : 2;
    ctx.beginPath();
    ctx.roundRect(l.breaker.x - 22, l.breaker.y - 12, 44, l.breaker.h + 24, 8);
    ctx.fill();
    ctx.stroke();
    const knobY = l.breaker.y + l.breaker.h * (1 - breakerSlide);
    ctx.fillStyle = done ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
    ctx.strokeStyle = '#FFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(l.breaker.x - 18, knobY - 12, 36, 24, 6);
    ctx.fill();
    ctx.stroke();
    drawLedLamp(ctx, l.breaker.x, l.breaker.y - 30, 7.5, done ? 'green' : allWiresOk ? 'amber' : 'off', pulse);

    if (allWiresOk && !done) {
      drawRoundedArrow(ctx, l.breaker.x, knobY - 18, l.breaker.x, l.breaker.y - 4, ENGINE_COLORS.yellow, 3, pulse);
    }

    updateAndDrawSparkles(ctx, sparkles, dt);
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
