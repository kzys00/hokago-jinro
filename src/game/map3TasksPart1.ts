import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  applySandRake,
  areNetKnotsPair,
  BALL_SPECS,
  BallKind,
  BASKET_SAFE_TILT_MAX,
  buildCurvedTrackPoints,
  computeSandFlatRatio,
  createSandHeightField,
  evaluateLineCarProgress,
  HURDLE_TARGET_METERS,
  isBallSlotMatch,
  isHurdleAtTarget,
  LINE_MAX_OUT_RATIO,
  LINE_MIN_COVERAGE,
  LINE_TRACK_TOLERANCE_PX,
  NET_PAIR_COUNT,
  NET_TIGHTEN_TAPS,
  SAND_COLS,
  SAND_FLAT_TOLERANCE,
  SAND_REQUIRED_FLAT_RATIO,
  SAND_ROWS,
  stepBasketUnload,
} from './map3TasksLogic';

// ── Shared Map 3 Canvas Helpers ──────────────────────────────────────────────

function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg = 'rgba(30,45,39,0.9)',
  fg: string = ENGINE_COLORS.yellow
) {
  ctx.save();
  ctx.font = 'bold 12px sans-serif';
  const tw = ctx.measureText(text).width;
  const pw = tw + 22;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - 13, pw, 26, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(247,242,231,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawGroundBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#C7B08A');
  g.addColorStop(0.55, '#B79573');
  g.addColorStop(1, '#9E7B5B');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle sun-warmed dirt track grain lines
  ctx.strokeStyle = 'rgba(247,242,231,0.14)';
  ctx.lineWidth = 1.2;
  for (let y = 26; y < h; y += 34) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(w - 12, y);
    ctx.stroke();
  }
  ctx.strokeStyle = ENGINE_COLORS.woodDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
}

function drawBallSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  kind: BallKind
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = kind === 'basket' ? '#D97B38' : kind === 'soccer' ? '#F5F2EA' : '#F2E7CF';
  ctx.strokeStyle = '#262E3D';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (kind === 'basket') {
    ctx.strokeStyle = '#3B281E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-r * 0.92, 0, r * 0.72, -0.82, 0.82);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.92, 0, r * 0.72, Math.PI - 0.82, Math.PI + 0.82);
    ctx.stroke();
  } else if (kind === 'soccer') {
    ctx.fillStyle = '#262E3D';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = '#5B82A6';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-r * 0.25, -r * 0.2, r * 0.78, -0.4, 1.5);
    ctx.stroke();
    ctx.strokeStyle = '#F5CE52';
    ctx.beginPath();
    ctx.arc(r * 0.28, r * 0.18, r * 0.76, Math.PI - 0.5, Math.PI + 1.4);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.arc(-r * 0.32, -r * 0.32, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ── 1. m3_carry_balls (ボールカゴ詰め＆ゴール前運搬) ─────────────────────────

export const mountCarryBallsTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  let rafId = 0;
  let lastTs = performance.now();
  let done = false;
  let doneTimer = 0;

  // Pickup state: 3 balls -> matching size slots inside wire basket
  const balls = BALL_SPECS.map((spec, i) => ({
    ...spec,
    x: 112 + i * 70,
    y: 296,
    homeX: 112 + i * 70,
    homeY: 296,
    placed: false,
  }));
  let draggingId: string | null = null;
  let feedbackMsg = '';
  let feedbackTimer = 0;

  // Deliver state: slow tilt slider (too fast spills!)
  let tilt = 0;
  let draggingTilt = false;
  let unload = { progress: 0, spilled: false, done: false };
  let lastUnloadPct = -1;
  let spillFlash = 0;

  const getBasketSlots = (w: number) => {
    const cx = w / 2;
    return [
      { kind: 'basket' as BallKind, x: cx - 104, y: 158, r: 34, label: 'バスケ(大)' },
      { kind: 'soccer' as BallKind, x: cx, y: 162, r: 30, label: 'サッカー(中)' },
      { kind: 'volley' as BallKind, x: cx + 96, y: 166, r: 26, label: 'バレー(小)' },
    ];
  };

  const getSliderGeom = (w: number, h: number) => ({
    x: 68,
    y: h - 72,
    w: w - 136,
    h: 22,
  });

  const initLayout = () => {
    const { width: w, height: h } = surface.getSize();
    const gap = Math.min(126, (w - 140) / 2);
    balls.forEach((b, i) => {
      b.homeX = w / 2 + (i - 1) * gap;
      b.homeY = h - 76;
      if (!b.placed) {
        b.x = b.homeX;
        b.y = b.homeY;
      }
    });
  };
  initLayout();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          if (b.placed) continue;
          if (Math.hypot(x - b.x, y - b.y) <= b.radius + 12) {
            draggingId = b.id;
            callbacks.playSfx('pickup');
            return;
          }
        }
      } else {
        const sg = getSliderGeom(w, h);
        if (x >= sg.x - 18 && x <= sg.x + sg.w + 18 && y >= sg.y - 22 && y <= sg.y + sg.h + 22) {
          draggingTilt = true;
          tilt = Math.max(0, Math.min(1, (x - sg.x) / sg.w));
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver && draggingId) {
        const b = balls.find((it) => it.id === draggingId);
        if (b) {
          b.x = Math.max(30, Math.min(w - 30, x));
          b.y = Math.max(54, Math.min(h - 30, y));
        }
      } else if (isDeliver && draggingTilt) {
        const sg = getSliderGeom(w, h);
        tilt = Math.max(0, Math.min(1, (x - sg.x) / sg.w));
      }
    },
    onUp: () => {
      if (!isDeliver && draggingId) {
        const b = balls.find((it) => it.id === draggingId);
        draggingId = null;
        if (!b) return;
        const slots = getBasketSlots(surface.getSize().width);
        let matched = false;
        for (const s of slots) {
          if (Math.hypot(b.x - s.x, b.y - s.y) <= s.r + 22) {
            if (isBallSlotMatch(b.kind, s.kind)) {
              b.placed = true;
              b.x = s.x;
              b.y = s.y;
              matched = true;
              callbacks.playSfx('snap');
              const count = balls.filter((it) => it.placed).length;
              callbacks.onStep(count, balls.length);
              if (count >= balls.length) {
                done = true;
                doneTimer = 0.55;
                callbacks.playSfx('complete');
              }
            } else {
              feedbackMsg = 'サイズが合いません！';
              feedbackTimer = 1.0;
              callbacks.playSfx('error');
            }
            break;
          }
        }
        if (!matched) {
          b.x = b.homeX;
          b.y = b.homeY;
        }
      }
      draggingTilt = false;
      if (isDeliver && !done) tilt = 0;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (feedbackTimer > 0) feedbackTimer = Math.max(0, feedbackTimer - dt);
    if (spillFlash > 0) spillFlash = Math.max(0, spillFlash - dt);

    if (isDeliver && !done) {
      const next = stepBasketUnload(unload, tilt, dt);
      if (next.spilled) {
        spillFlash = 1.0;
        tilt = 0;
        draggingTilt = false;
        callbacks.playSfx('error');
        if (lastUnloadPct !== 0) {
          lastUnloadPct = 0;
          callbacks.onStep(0, 100);
        }
      } else {
        const pct = Math.round(next.progress * 100);
        if (pct !== lastUnloadPct) {
          lastUnloadPct = pct;
          callbacks.onStep(pct, 100);
        }
      }
      unload = next;
      if (next.done) {
        done = true;
        doneTimer = 0.65;
        callbacks.playSfx('complete');
      }
    } else if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawGroundBackdrop(ctx, w, h);

    if (!isDeliver) {
      drawChip(
        ctx,
        w / 2,
        24,
        feedbackTimer > 0 ? feedbackMsg : '各ボールをサイズ一致の枠へ投入してカゴ詰め',
        feedbackTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Wire basket container
      const bx = w / 2 - 165;
      const by = 92;
      ctx.fillStyle = 'rgba(40,59,51,0.45)';
      ctx.beginPath();
      ctx.roundRect(bx, by, 330, 134, 14);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Wire mesh lines
      ctx.strokeStyle = 'rgba(235,243,247,0.22)';
      ctx.lineWidth = 1.2;
      for (let gx = bx + 22; gx < bx + 330; gx += 22) {
        ctx.beginPath();
        ctx.moveTo(gx, by + 6);
        ctx.lineTo(gx, by + 128);
        ctx.stroke();
      }

      for (const s of getBasketSlots(w)) {
        const occupied = balls.some((b) => b.placed && b.kind === s.kind);
        ctx.strokeStyle = occupied ? ENGINE_COLORS.sage : 'rgba(245,206,82,0.75)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash(occupied ? [] : [6, 4]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, s.x, by + 120);
      }

      for (const b of balls) {
        drawBallSprite(ctx, b.x, b.y, b.radius, b.kind);
        if (!b.placed) {
          ctx.fillStyle = ENGINE_COLORS.ink;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.label, b.x, b.y + b.radius + 14);
        }
      }
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        spillFlash > 0
          ? '傾けすぎ！ボールが転がり戻りました'
          : '緑帯の傾きでゆっくり降ろしてスタンド円枠へ設置',
        spillFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Stand circle target
      ctx.fillStyle = 'rgba(40,59,51,0.38)';
      ctx.beginPath();
      ctx.ellipse(w / 2 + 86, 214, 72, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = unload.progress >= 1 ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Tilting basket graphic
      ctx.save();
      ctx.translate(w / 2 - 74, 168);
      ctx.rotate(tilt * 0.92);
      ctx.fillStyle = 'rgba(75,102,128,0.8)';
      ctx.strokeStyle = '#262E3D';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-52, -40, 104, 78, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ボールカゴ', 0, 22);
      ctx.restore();

      // Balls resting side-by-side inside basket rim, sliding out toward stand circle based on unload progress
      BALL_SPECS.forEach((spec, idx) => {
        const startX = w / 2 - 74 + (idx - 1) * 28;
        const startY = 148 + (idx === 1 ? -4 : 2);
        const endX = w / 2 + 86 + (idx - 1) * 28;
        const endY = 208 + (idx === 1 ? -4 : 2);
        const t = unload.progress;
        const bx = startX + (endX - startX) * t;
        const by = startY + (endY - startY) * t - Math.sin(t * Math.PI) * 22;
        drawBallSprite(ctx, bx, by, 15, spec.kind);
      });

      // Progress bar
      ctx.fillStyle = 'rgba(30,45,39,0.82)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 120, 62, 240, 16, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 118, 64, Math.max(0, 236 * unload.progress), 12, 6);
      ctx.fill();

      // Tilt slider with green safe zone + red spill zone
      const sg = getSliderGeom(w, h);
      ctx.fillStyle = '#283B33';
      ctx.beginPath();
      ctx.roundRect(sg.x, sg.y, sg.w, sg.h, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.78)';
      ctx.fillRect(sg.x + sg.w * 0.25, sg.y + 3, sg.w * (BASKET_SAFE_TILT_MAX - 0.25), sg.h - 6);
      ctx.fillStyle = 'rgba(212,101,90,0.85)';
      ctx.fillRect(sg.x + sg.w * BASKET_SAFE_TILT_MAX, sg.y + 3, sg.w * (1 - BASKET_SAFE_TILT_MAX) - 3, sg.h - 6);

      const kx = sg.x + sg.w * tilt;
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(kx, sg.y + sg.h / 2, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('安全ゾーン（緑）をキープして傾ける →', w / 2, sg.y - 12);
    }

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 2. m3_line (長距離ラインカー白線引き) ───────────────────────────────────

export const mountLineCarTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let powderClicks = 0;
  let dragging = false;
  let done = false;
  let doneTimer = 0;
  let errFlash = 0;
  let rafId = 0;
  let lastTs = performance.now();

  let track = buildCurvedTrackPoints(64, 480, 198, 46, 40);
  let covered = new Array<boolean>(track.length).fill(false);
  let drawn: Array<{ x: number; y: number; ok: boolean }> = [];
  let totalSamples = 0;
  let outSamples = 0;

  const rebuildTrack = () => {
    const { width: w, height: h } = surface.getSize();
    track = buildCurvedTrackPoints(64, Math.max(260, w - 128), h / 2 + 12, 46, 40);
    covered = new Array<boolean>(track.length).fill(false);
    drawn = [];
    totalSamples = 0;
    outSamples = 0;
  };
  rebuildTrack();

  const handleSample = (x: number, y: number) => {
    let bestD = Infinity;
    for (let i = 0; i < track.length; i++) {
      const d = Math.hypot(x - track[i].x, y - track[i].y);
      if (d < bestD) bestD = d;
      if (d <= LINE_TRACK_TOLERANCE_PX) covered[i] = true;
    }
    const ok = bestD <= LINE_TRACK_TOLERANCE_PX + 4;
    totalSamples++;
    if (!ok) outSamples++;
    drawn.push({ x, y, ok });
    if (drawn.length > 420) drawn.shift();

    const coveredCount = covered.filter(Boolean).length;
    const evalRes = evaluateLineCarProgress(coveredCount, track.length, outSamples, totalSamples);
    callbacks.onStep(Math.round(evalRes.coverage * 100), 100);
    if (evalRes.ok && !done) {
      done = true;
      doneTimer = 0.65;
      callbacks.playSfx('complete');
    } else if (evalRes.coverage >= LINE_MIN_COVERAGE && evalRes.outRatio > LINE_MAX_OUT_RATIO) {
      errFlash = 1.0;
      callbacks.playSfx('error');
    }
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      // Reset button
      if (powderClicks >= 2 && x >= w - 104 && x <= w - 18 && y >= h - 46 && y <= h - 14) {
        rebuildTrack();
        callbacks.playSfx('tap');
        return;
      }
      if (powderClicks < 2) {
        // Click lime bag
        if (Math.hypot(x - w / 2, y - h / 2) <= 84) {
          powderClicks++;
          callbacks.playSfx('toss');
          callbacks.onStep(powderClicks, 2);
        }
        return;
      }
      dragging = true;
      handleSample(x, y);
    },
    onMove: (x, y) => {
      if (!dragging || done || powderClicks < 2) return;
      handleSample(x, y);
    },
    onUp: () => {
      dragging = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawGroundBackdrop(ctx, w, h);

    if (powderClicks < 2) {
      drawChip(ctx, w / 2, 24, `① 石灰粉袋を2回クリックして補充（${powderClicks}/2）`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = '#73573E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 58, h / 2 - 64, 116, 128, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.fillRect(w / 2 - 46, h / 2 - 20, 92, 34);
      ctx.fillStyle = '#F7F2E7';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('石灰粉', w / 2, h / 2 - 3);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('タップ補充', w / 2, h / 2 + 40);
    } else {
      const coveredCount = covered.filter(Boolean).length;
      const res = evaluateLineCarProgress(coveredCount, track.length, outSamples, totalSamples);
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0
          ? 'ハミ出し過多！やり直しで引き直そう'
          : `② 点線トラックに沿って白線引き（網羅${Math.round(res.coverage * 100)}% / 逸脱${Math.round(res.outRatio * 100)}%）`,
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Dashed guide lane
      ctx.strokeStyle = 'rgba(245,206,82,0.42)';
      ctx.lineWidth = LINE_TRACK_TOLERANCE_PX * 1.9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      track.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      track.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);

      // Painted chalk dots
      for (const d of drawn) {
        ctx.fillStyle = d.ok ? 'rgba(250,248,242,0.95)' : 'rgba(212,101,90,0.75)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.ok ? 8.5 : 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Line car indicator at cursor / start
      const last = drawn[drawn.length - 1] ?? track[0];
      ctx.fillStyle = '#5B82A6';
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(last.x - 14, last.y - 10, 28, 20, 4);
      ctx.fill();
      ctx.stroke();

      // Reset button
      ctx.fillStyle = 'rgba(30,45,39,0.86)';
      ctx.beginPath();
      ctx.roundRect(w - 104, h - 46, 86, 30, 7);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('やり直す', w - 61, h - 31);
    }

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 3. m3_net (サッカーゴールネット破れ修復) ────────────────────────────────

export const mountGoalNetTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const connected = new Array<boolean>(NET_PAIR_COUNT).fill(false);
  let activeKnot: number | null = null;
  let dragX = 0;
  let dragY = 0;
  let tightenCount = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getKnots = (w: number, h: number) => {
    const out: Array<{ idx: number; x: number; y: number; side: 'L' | 'R' }> = [];
    const top = 74;
    const stepY = Math.min(40, (h - 160) / (NET_PAIR_COUNT - 1));
    for (let i = 0; i < NET_PAIR_COUNT; i++) {
      out.push({ idx: i, x: w / 2 - 92 - (i % 2) * 14, y: top + i * stepY, side: 'L' });
    }
    for (let i = 0; i < NET_PAIR_COUNT; i++) {
      out.push({ idx: i + NET_PAIR_COUNT, x: w / 2 + 92 + (i % 2) * 14, y: top + i * stepY, side: 'R' });
    }
    return out;
  };

  const allPaired = () => connected.every(Boolean);

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (allPaired()) {
        if (Math.hypot(x - w / 2, y - (h - 52)) <= 64) {
          tightenCount++;
          callbacks.playSfx('click_lock');
          callbacks.onStep(NET_PAIR_COUNT + tightenCount, NET_PAIR_COUNT + NET_TIGHTEN_TAPS);
          if (tightenCount >= NET_TIGHTEN_TAPS) {
            done = true;
            doneTimer = 0.6;
            callbacks.playSfx('complete');
          }
        }
        return;
      }
      for (const k of getKnots(w, h)) {
        if (Math.hypot(x - k.x, y - k.y) <= 22) {
          activeKnot = k.idx;
          dragX = x;
          dragY = y;
          callbacks.playSfx('pickup');
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (activeKnot !== null) {
        dragX = x;
        dragY = y;
      }
    },
    onUp: (x, y) => {
      if (activeKnot === null) return;
      const fromIdx = activeKnot;
      activeKnot = null;
      const { width: w, height: h } = surface.getSize();
      for (const k of getKnots(w, h)) {
        if (Math.hypot(x - k.x, y - k.y) <= 26) {
          if (areNetKnotsPair(fromIdx, k.idx)) {
            const pairIdx = Math.min(fromIdx, k.idx);
            if (!connected[pairIdx]) {
              connected[pairIdx] = true;
              callbacks.playSfx('snap');
              callbacks.onStep(connected.filter(Boolean).length, NET_PAIR_COUNT + NET_TIGHTEN_TAPS);
            }
          } else {
            callbacks.playSfx('error');
          }
          break;
        }
      }
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'board');
    drawChip(
      ctx,
      w / 2,
      24,
      allPaired()
        ? `② 最終結び目を3回タップして引き締め（${tightenCount}/${NET_TIGHTEN_TAPS}）`
        : '① 破れ目の左右対角の結び目をロープでドラッグ接続',
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Goal net diamond mesh backdrop
    ctx.strokeStyle = 'rgba(247,242,231,0.18)';
    ctx.lineWidth = 1.5;
    for (let x = 24; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x + 42, h - 24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x - 42, h - 24);
      ctx.stroke();
    }

    const knots = getKnots(w, h);
    // Tear gap dark outline
    ctx.fillStyle = 'rgba(18,26,24,0.68)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2 - 6, 86, 128, 0, 0, Math.PI * 2);
    ctx.fill();

    // Connected ropes (zigzag!)
    for (let i = 0; i < NET_PAIR_COUNT; i++) {
      const l = knots[i];
      const r = knots[i + NET_PAIR_COUNT];
      if (connected[i]) {
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(l.x, l.y);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(245,206,82,0.3)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(l.x, l.y);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (activeKnot !== null) {
      const src = knots[activeKnot];
      ctx.strokeStyle = '#F5CE52';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(dragX, dragY);
      ctx.stroke();
    }

    for (const k of knots) {
      const pairIdx = k.idx % NET_PAIR_COUNT;
      const donePair = connected[pairIdx];
      ctx.fillStyle = donePair ? ENGINE_COLORS.sage : k.side === 'L' ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(k.x, k.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pairIdx + 1), k.x, k.y);
    }

    if (allPaired()) {
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 88, h - 70, 176, 38, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`引き締め (${tightenCount}/${NET_TIGHTEN_TAPS})`, w / 2, h - 51);
    }

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 4. m3_hurdle (ハードル間隔メジャー測定＆ロック) ─────────────────────────

export const mountHurdleTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let tapeRatio = 0.16;
  let draggingTape = false;
  let draggingHurdleIdx: number | null = null;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const hurdles = HURDLE_TARGET_METERS.map((m, i) => ({
    meter: m,
    xRatio: [0.22, 0.62, 0.72][i],
    upright: false,
    locked: false,
  }));

  const getTrackGeom = (w: number) => ({
    startX: 60,
    endX: w - 60,
    y: 196,
  });

  const getTargetX = (meter: number, w: number) => {
    const g = getTrackGeom(w);
    return g.startX + (meter / 28) * (g.endX - g.startX);
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const g = getTrackGeom(w);

      // Tape handle
      const tapeX = g.startX + (g.endX - g.startX) * tapeRatio;
      if (Math.hypot(x - tapeX, y - 270) <= 28) {
        draggingTape = true;
        callbacks.playSfx('pickup');
        return;
      }

      // Hurdles: drag if misaligned, tap to stand upright & lock once aligned
      for (let i = 0; i < hurdles.length; i++) {
        const hd = hurdles[i];
        const hx = g.startX + (g.endX - g.startX) * hd.xRatio;
        if (Math.hypot(x - hx, y - g.y) <= 32) {
          const tx = getTargetX(hd.meter, w);
          if (tapeRatio >= 0.88 && isHurdleAtTarget(hx, tx)) {
            if (!hd.upright) {
              hd.upright = true;
              callbacks.playSfx('snap');
            } else if (!hd.locked) {
              hd.locked = true;
              callbacks.playSfx('click_lock');
            }
            const lockedCount = hurdles.filter((h) => h.locked).length;
            callbacks.onStep(lockedCount, hurdles.length);
            if (lockedCount >= hurdles.length) {
              done = true;
              doneTimer = 0.6;
              callbacks.playSfx('complete');
            }
          } else {
            draggingHurdleIdx = i;
            callbacks.playSfx('pickup');
          }
          return;
        }
      }
    },
    onMove: (x) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const g = getTrackGeom(w);
      if (draggingTape) {
        tapeRatio = Math.max(0.1, Math.min(1, (x - g.startX) / (g.endX - g.startX)));
      } else if (draggingHurdleIdx !== null) {
        const hd = hurdles[draggingHurdleIdx];
        hd.xRatio = Math.max(0.08, Math.min(0.95, (x - g.startX) / (g.endX - g.startX)));
      }
    },
    onUp: () => {
      if (draggingHurdleIdx !== null) {
        const hd = hurdles[draggingHurdleIdx];
        const { width: w } = surface.getSize();
        const g = getTrackGeom(w);
        const hx = g.startX + (g.endX - g.startX) * hd.xRatio;
        const tx = getTargetX(hd.meter, w);
        if (isHurdleAtTarget(hx, tx)) {
          hd.xRatio = (tx - g.startX) / (g.endX - g.startX);
          callbacks.playSfx('snap');
        }
      }
      draggingTape = false;
      draggingHurdleIdx = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawGroundBackdrop(ctx, w, h);
    const g = getTrackGeom(w);
    const tapeReady = tapeRatio >= 0.88;

    drawChip(
      ctx,
      w / 2,
      24,
      !tapeReady
        ? '① 下の巻尺ハンドルを右端まで伸ばして8/16/24m印を確認'
        : '② ハードルを各印へドラッグ → タップで起こしてロック',
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Track lane stripe
    ctx.fillStyle = 'rgba(212,101,90,0.45)';
    ctx.fillRect(g.startX - 18, g.y - 46, g.endX - g.startX + 36, 92);
    ctx.strokeStyle = ENGINE_COLORS.cream;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(g.startX - 18, g.y - 46, g.endX - g.startX + 36, 92);

    // Target marks (visible once tape crosses them!)
    for (const m of HURDLE_TARGET_METERS) {
      const tx = getTargetX(m, w);
      const revealed = g.startX + (g.endX - g.startX) * tapeRatio >= tx - 6;
      if (!revealed) continue;
      ctx.strokeStyle = ENGINE_COLORS.yellow;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(tx, g.y - 52);
      ctx.lineTo(tx, g.y + 62);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${m}m`, tx, g.y - 58);
    }

    // Hurdles
    for (const hd of hurdles) {
      const hx = g.startX + (g.endX - g.startX) * hd.xRatio;
      const aligned = isHurdleAtTarget(hx, getTargetX(hd.meter, w));
      ctx.save();
      ctx.translate(hx, g.y);
      ctx.rotate(hd.upright ? 0 : 0.35);
      ctx.fillStyle = hd.locked ? ENGINE_COLORS.sage : aligned ? ENGINE_COLORS.yellow : '#E6DFD3';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -24, 32, 12);
      ctx.strokeRect(-16, -24, 32, 12);
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(-14, -12, 5, 36);
      ctx.fillRect(9, -12, 5, 36);
      ctx.restore();

      ctx.fillStyle = hd.locked ? ENGINE_COLORS.sage : ENGINE_COLORS.cream;
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(hd.locked ? 'ロック済' : hd.upright ? 'ロック押下' : aligned ? '起こす' : `${hd.meter}m台`, hx, g.y + 38);
    }

    // Measuring tape bar
    const tapeEnd = g.startX + (g.endX - g.startX) * tapeRatio;
    ctx.fillStyle = '#283B33';
    ctx.fillRect(g.startX, 265, g.endX - g.startX, 10);
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.fillRect(g.startX, 263, tapeEnd - g.startX, 14);
    ctx.fillStyle = ENGINE_COLORS.terra;
    ctx.strokeStyle = ENGINE_COLORS.cream;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tapeEnd, 270, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('巻尺ハンドル →', w / 2, 304);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 5. m3_sand (砂場トンボ均し) ─────────────────────────────────────────────

export const mountSandRakeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const grid = createSandHeightField(SAND_COLS, SAND_ROWS);
  let raking = false;
  let rakeX = 240;
  let rakeY = 180;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getPitRect = (w: number, h: number) => ({
    x: 48,
    y: 62,
    w: w - 96,
    h: h - 108,
  });

  const rakeAt = (x: number, y: number) => {
    const { width: w, height: h } = surface.getSize();
    const pit = getPitRect(w, h);
    if (x < pit.x - 16 || x > pit.x + pit.w + 16 || y < pit.y - 16 || y > pit.y + pit.h + 16) return;
    const nx = Math.max(0, Math.min(1, (x - pit.x) / pit.w));
    const ny = Math.max(0, Math.min(1, (y - pit.y) / pit.h));
    applySandRake(grid, SAND_COLS, SAND_ROWS, nx, ny, 1.8, 0.36);
    const ratio = computeSandFlatRatio(grid, SAND_FLAT_TOLERANCE);
    callbacks.onStep(Math.round(ratio * 100), 100);
    if (ratio >= SAND_REQUIRED_FLAT_RATIO && !done) {
      done = true;
      doneTimer = 0.65;
      callbacks.playSfx('complete');
    }
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      raking = true;
      rakeX = x;
      rakeY = y;
      rakeAt(x, y);
      callbacks.playSfx('scrub');
    },
    onMove: (x, y) => {
      rakeX = x;
      rakeY = y;
      if (raking && !done) rakeAt(x, y);
    },
    onUp: () => {
      raking = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawGroundBackdrop(ctx, w, h);
    const pit = getPitRect(w, h);
    const ratio = computeSandFlatRatio(grid, SAND_FLAT_TOLERANCE);

    drawChip(
      ctx,
      w / 2,
      24,
      `トンボで砂場を往復ドラッグして平準化（フラット率 ${Math.round(ratio * 100)}% / 目標90%）`,
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Wood border frame
    ctx.fillStyle = ENGINE_COLORS.woodDark;
    ctx.beginPath();
    ctx.roundRect(pit.x - 8, pit.y - 8, pit.w + 16, pit.h + 16, 10);
    ctx.fill();

    // Sand height heatmap cells
    const cw = pit.w / SAND_COLS;
    const ch = pit.h / SAND_ROWS;
    for (let r = 0; r < SAND_ROWS; r++) {
      for (let c = 0; c < SAND_COLS; c++) {
        const val = grid[r * SAND_COLS + c]; // -1..1
        const flat = Math.abs(val) <= SAND_FLAT_TOLERANCE;
        if (flat) {
          ctx.fillStyle = '#D9C8A9';
        } else if (val > 0) {
          const t = Math.min(1, val);
          ctx.fillStyle = `rgb(${Math.round(220 + t * 30)}, ${Math.round(196 + t * 14)}, ${Math.round(145 - t * 25)})`;
        } else {
          const t = Math.min(1, -val);
          ctx.fillStyle = `rgb(${Math.round(170 - t * 55)}, ${Math.round(142 - t * 48)}, ${Math.round(108 - t * 35)})`;
        }
        ctx.fillRect(pit.x + c * cw, pit.y + r * ch, cw + 0.6, ch + 0.6);
      }
    }

    // Wooden rake cursor
    ctx.save();
    ctx.translate(rakeX, rakeY);
    ctx.fillStyle = ENGINE_COLORS.woodLight;
    ctx.strokeStyle = ENGINE_COLORS.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(-34, -6, 68, 12);
    ctx.strokeRect(-34, -6, 68, 12);
    ctx.fillStyle = ENGINE_COLORS.woodDark;
    ctx.fillRect(-4, 6, 8, 34);
    ctx.restore();

    // Legend
    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('濃い茶＝くぼみ / 明るい砂＝盛り山 / なだらかなベージュ＝平坦', w / 2, h - 18);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};
