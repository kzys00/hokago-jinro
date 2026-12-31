import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  checkLostItemTray,
  FLYER_GOOD_REQUIRED,
  FLYER_PER_SHELF,
  getFlyerDeliverStage,
  getFlyerPickupStage,
  getVentStage,
  isShoeTaskComplete,
  isTimingRingHit,
  LOST_ITEMS,
  LOST_MEMO_RULES,
  LostTrayId,
  SHOE_PAIR_COUNT,
  SHOE_PLATE_NUMBERS,
  TIMING_RING_COUNT,
  TIMING_RING_SPEEDS_DEG_PER_SEC,
  TIMING_TOL_DEG,
  VENT_DIRT_CLEAN_MAX,
  VENT_DRY_HOLD_SEC,
  VENT_SCREW_COUNT,
} from './map1TasksLogic';

function drawLed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  state: 'off' | 'amber' | 'green' | 'red',
  pulse = 0
) {
  const base =
    state === 'green' ? '#6BA38D' : state === 'amber' ? '#F5CE52' : state === 'red' ? '#D4655A' : '#3B4248';
  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle =
      state === 'green'
        ? 'rgba(107,163,141,0.5)'
        : state === 'amber'
        ? 'rgba(245,206,82,0.5)'
        : 'rgba(212,101,90,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r * (1.7 + pulse * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#1B2226';
  ctx.beginPath();
  ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg = 'rgba(30,45,39,0.9)',
  fg = '#F7F2E7'
) {
  ctx.save();
  ctx.font = 'bold 11px sans-serif';
  const tw = ctx.measureText(label).width;
  const pw = tw + 16;
  const ph = 22;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(247,242,231,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

function drawStamp(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.14);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.fillStyle = 'rgba(247,242,231,0.94)';
  ctx.beginPath();
  ctx.roundRect(-56, -21, 112, 42, 6);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-51, -16, 102, 32);
  ctx.fillStyle = color;
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawRotateVectorIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.25, Math.PI * 1.25, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.1, cy - r * 0.5);
  ctx.lineTo(cx - r * 0.3, cy - r * 0.75);
  ctx.lineTo(cx - r * 0.9, cy + r * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ── 6. m1_timing (印刷機の3段回転ギアSTOP合わせ) ───────────────────────────────

export const mountTimingGearsTask: TaskMountFn = (container, _ctx, callbacks) => {
  const colors = [ENGINE_COLORS.yellow, ENGINE_COLORS.blue, ENGINE_COLORS.terra];
  const angles = [210, 120, 45];
  let activeIdx = 0;
  let errFlash = 0;
  let paperEject = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function getRowCenterY(i: number, h: number) {
    const startY = 86;
    const step = Math.min(88, (h - 140) / 3 + 12);
    return startY + i * step;
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done || activeIdx >= TIMING_RING_COUNT) return;
      const { width: w, height: h } = surface.getSize();
      const ry = getRowCenterY(activeIdx, h);
      const bx = w - 126;
      const by = ry - 22;
      if (x >= bx && x <= bx + 92 && y >= by && y <= by + 44) {
        if (isTimingRingHit(angles[activeIdx], 0, TIMING_TOL_DEG)) {
          angles[activeIdx] = 0;
          activeIdx++;
          callbacks.playSfx('beep_ok');
          callbacks.onStep(activeIdx, TIMING_RING_COUNT);
          if (activeIdx >= TIMING_RING_COUNT) {
            done = true;
            doneTimer = 1.1;
            callbacks.playSfx('complete');
          }
        } else {
          errFlash = 0.45;
          activeIdx = 0;
          callbacks.playSfx('error');
          callbacks.onStep(0, TIMING_RING_COUNT);
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);

    for (let i = 0; i < TIMING_RING_COUNT; i++) {
      if (i >= activeIdx && !done) {
        angles[i] = (angles[i] + TIMING_RING_SPEEDS_DEG_PER_SEC[i] * dt + 360) % 360;
      }
    }
    if (done) {
      paperEject = Math.min(1, paperEject + dt * 1.4);
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    ctx.fillStyle = '#222D36';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#536270';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      errFlash > 0 ? 'ズレました！1段目から再調整' : '右のセンサー端子に重なる瞬間に STOP',
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    const cx = Math.min(176, w * 0.34);
    for (let i = 0; i < TIMING_RING_COUNT; i++) {
      const cy = getRowCenterY(i, h);
      const r = 34;
      const locked = i < activeIdx;
      const isCur = i === activeIdx && !done;

      // Sensor connector bar on right side
      ctx.fillStyle = locked ? ENGINE_COLORS.sage : isCur ? ENGINE_COLORS.yellow : '#3D4B57';
      ctx.fillRect(cx + r - 2, cy - 8, 66, 16);

      // Ring dial
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((angles[i] * Math.PI) / 180);
      ctx.fillStyle = '#141B21';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      ctx.stroke();
      // Target contact notch pointing at 0 deg (right)
      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(r - 16, -4, 18, 8);
      ctx.restore();

      // Right STOP button
      const bx = w - 126;
      const by = cy - 22;
      ctx.fillStyle = locked ? ENGINE_COLORS.sage : isCur ? ENGINE_COLORS.terra : '#313E48';
      ctx.beginPath();
      ctx.roundRect(bx, by, 92, 44, 8);
      ctx.fill();
      ctx.strokeStyle = isCur ? ENGINE_COLORS.yellow : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = isCur ? 2.5 : 1;
      ctx.stroke();
      ctx.fillStyle = locked || isCur ? '#FFFDF9' : 'rgba(255,255,255,0.4)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(locked ? 'LOCKED' : 'STOP', bx + 46, by + 22);
    }

    // Output tray with ejecting printed sheet on completion
    ctx.fillStyle = '#12181D';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 90, h - 46, 180, 32, 6);
    ctx.fill();
    if (paperEject > 0) {
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.fillRect(w / 2 - 64, h - 44 + (1 - paperEject) * 8, 128, 22 * paperEject);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '排出完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, TIMING_RING_COUNT);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m1_vent (教室換気扇フィルター掃除) ────────────────────────────────────

export const mountVentCleanTask: TaskMountFn = (container, _ctx, callbacks) => {
  const screwsRemoved = [false, false, false, false];
  const screwsTightened = [false, false, false, false];
  const COLS = 12;
  const ROWS = 8;
  const dirt = new Float32Array(COLS * ROWS);
  let initialDirt = 0;
  for (let i = 0; i < dirt.length; i++) {
    dirt[i] = 0.6 + Math.random() * 0.4;
    initialDirt += dirt[i];
  }
  let dryProgress = 0;
  let holdingDryer = false;
  let filterMounted = false;
  let scrubbing = false;
  let lastScrubSfx = 0;
  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function dirtRatio() {
    let rem = 0;
    for (let i = 0; i < dirt.length; i++) rem += Math.max(0, dirt[i]);
    return initialDirt > 0 ? rem / initialDirt : 0;
  }

  function computeLayout(w: number, h: number) {
    const fw = Math.min(340, w - 96);
    const fh = Math.min(220, h - 122);
    const fx = (w - fw) / 2;
    const fy = 56;
    const corners = [
      { x: fx + 14, y: fy + 14 },
      { x: fx + fw - 14, y: fy + 14 },
      { x: fx + 14, y: fy + fh - 14 },
      { x: fx + fw - 14, y: fy + fh - 14 },
    ];
    const btn = { x: w / 2 - 96, y: h - 54, w: 192, h: 38 };
    return { fx, fy, fw, fh, corners, btn };
  }

  function scrubAt(x: number, y: number, w: number, h: number) {
    const l = computeLayout(w, h);
    if (x < l.fx || x > l.fx + l.fw || y < l.fy || y > l.fy + l.fh) return;
    const cw = l.fw / COLS;
    const ch = l.fh / ROWS;
    const gc = Math.floor((x - l.fx) / cw);
    const gr = Math.floor((y - l.fy) / ch);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = gc + dc;
        const r = gr + dr;
        if (c >= 0 && c < COLS && r >= 0 && r < ROWS) {
          const idx = r * COLS + c;
          dirt[idx] = Math.max(0, dirt[idx] - (dc === 0 && dr === 0 ? 0.55 : 0.25));
        }
      }
    }
    if (elapsed - lastScrubSfx > 0.08) {
      lastScrubSfx = elapsed;
      callbacks.playSfx('scrub');
    }
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const l = computeLayout(w, h);
      const st = getVentStage({
        screwsRemoved,
        dirtRemainingRatio: dirtRatio(),
        dryProgress,
        filterMounted,
        screwsTightened,
      });

      if (st === 'unscrew') {
        for (let i = 0; i < VENT_SCREW_COUNT; i++) {
          if (!screwsRemoved[i] && Math.hypot(x - l.corners[i].x, y - l.corners[i].y) <= 24) {
            screwsRemoved[i] = true;
            callbacks.playSfx('rotate', i);
            if (screwsRemoved.every(Boolean)) callbacks.onStep(1, 5);
            return;
          }
        }
      } else if (st === 'scrub') {
        scrubbing = true;
        scrubAt(x, y, w, h);
      } else if (st === 'dry') {
        if (x >= l.btn.x && x <= l.btn.x + l.btn.w && y >= l.btn.y && y <= l.btn.y + l.btn.h) {
          holdingDryer = true;
          callbacks.playSfx('water', 0.8);
        }
      } else if (st === 'remount') {
        if (x >= l.btn.x && x <= l.btn.x + l.btn.w && y >= l.btn.y && y <= l.btn.y + l.btn.h) {
          filterMounted = true;
          callbacks.playSfx('snap', 2);
          callbacks.onStep(4, 5);
        }
      } else if (st === 'tighten') {
        for (let i = 0; i < VENT_SCREW_COUNT; i++) {
          if (!screwsTightened[i] && Math.hypot(x - l.corners[i].x, y - l.corners[i].y) <= 24) {
            screwsTightened[i] = true;
            callbacks.playSfx('click_lock');
            if (screwsTightened.every(Boolean)) {
              done = true;
              doneTimer = 0.9;
              callbacks.onStep(5, 5);
              callbacks.playSfx('complete');
            }
            return;
          }
        }
      }
    },
    onMove: (x, y) => {
      if (!scrubbing || done) return;
      const { width: w, height: h } = surface.getSize();
      scrubAt(x, y, w, h);
      if (dirtRatio() <= VENT_DIRT_CLEAN_MAX) {
        scrubbing = false;
        callbacks.onStep(2, 5);
        callbacks.playSfx('beep_ok');
      }
    },
    onUp: () => {
      scrubbing = false;
      holdingDryer = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    const remDirt = dirtRatio();
    const st = getVentStage({
      screwsRemoved,
      dirtRemainingRatio: remDirt,
      dryProgress,
      filterMounted,
      screwsTightened,
    });

    if (st === 'dry' && holdingDryer && !done) {
      dryProgress = Math.min(1, dryProgress + dt / VENT_DRY_HOLD_SEC);
      if (dryProgress >= 1) {
        holdingDryer = false;
        callbacks.onStep(3, 5);
        callbacks.playSfx('beep_ok');
      }
    }
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    const l = computeLayout(w, h);
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const msg =
      st === 'unscrew'
        ? '① 四隅のネジ4本をタップで外す'
        : st === 'scrub'
        ? `② スポンジで擦る（残り汚れ ${Math.round(remDirt * 100)}% / 8%以下）`
        : st === 'dry'
        ? `③ 下のドライヤーを長押し乾燥 (${Math.round(dryProgress * 100)}%)`
        : st === 'remount'
        ? '④ 清潔なフィルター枠を戻す'
        : '⑤ 四隅のネジ4本を締め直す';
    drawChip(ctx, w / 2, 24, msg, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // Vent grill body
    ctx.fillStyle = '#3B464F';
    ctx.beginPath();
    ctx.roundRect(l.fx, l.fy, l.fw, l.fh, 8);
    ctx.fill();
    ctx.strokeStyle = filterMounted || st === 'unscrew' ? ENGINE_COLORS.cream : '#273038';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Mesh slats
    ctx.fillStyle = '#242D35';
    const cw = l.fw / COLS;
    const ch = l.fh / ROWS;
    for (let r = 0; r < ROWS; r++) {
      ctx.fillRect(l.fx + 8, l.fy + r * ch + 4, l.fw - 16, ch - 8);
    }

    // Grime cells
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const val = dirt[r * COLS + c];
        if (val <= 0.05) continue;
        ctx.fillStyle = `rgba(115, 92, 66, ${val * 0.88})`;
        ctx.fillRect(l.fx + c * cw, l.fy + r * ch, cw + 0.5, ch + 0.5);
      }
    }

    // Corner screws
    if (st === 'unscrew' || st === 'tighten' || done) {
      for (let i = 0; i < VENT_SCREW_COUNT; i++) {
        const c = l.corners[i];
        const ok = st === 'unscrew' ? screwsRemoved[i] : screwsTightened[i];
        ctx.fillStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1C2226';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.x - 5, c.y);
        ctx.lineTo(c.x + 5, c.y);
        ctx.stroke();
      }
    }

    // Action button for dry / remount
    if (st === 'dry' || st === 'remount') {
      ctx.fillStyle = st === 'dry' ? ENGINE_COLORS.blue : ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(l.btn.x, l.btn.y, l.btn.w, l.btn.h, 8);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st === 'dry' ? 'ドライヤー長押し乾燥' : 'フィルター枠を戻す', l.btn.x + l.btn.w / 2, l.btn.y + l.btn.h / 2);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '清掃完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 5);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 8. m1_lostfound (落とし物箱のメモ照合仕分け) ──────────────────────────────

export const mountLostFoundTask: TaskMountFn = (container, _ctx, callbacks) => {
  const placed = new Set<string>();
  const itemPos: Array<{ spec: (typeof LOST_ITEMS)[number]; x: number; y: number; homeX: number; homeY: number }> =
    LOST_ITEMS.map((spec) => ({ spec, x: 0, y: 0, homeX: 0, homeY: 0 }));
  let layoutInit = false;
  let draggingIdx: number | null = null;
  let errMsg = '';
  let errTimer = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, () => {
    layoutInit = false;
  }, 360);
  const { canvas, ctx } = surface;

  const trays: Array<{ id: LostTrayId; label: string; color: string }> = [
    { id: '2a', label: '2年A組', color: ENGINE_COLORS.blue },
    { id: '2b', label: '2年B組', color: ENGINE_COLORS.terra },
    { id: 'office', label: '職員室', color: ENGINE_COLORS.woodDark },
  ];

  function computeTrays(w: number, h: number) {
    const gap = 12;
    const tw = Math.floor((w - 40 - gap * 2) / 3);
    const ty = h - 102;
    const th = 84;
    return trays.map((t, i) => ({ ...t, x: 20 + i * (tw + gap), y: ty, w: tw, h: th }));
  }

  function initItems(w: number) {
    const cols = 4;
    const sx = 240;
    const areaW = w - sx - 20;
    const cw = areaW / cols;
    itemPos.forEach((it, idx) => {
      it.homeX = sx + cw * ((idx % cols) + 0.5);
      it.homeY = 82 + Math.floor(idx / cols) * 86;
      if (!placed.has(it.spec.id)) {
        it.x = it.homeX;
        it.y = it.homeY;
      }
    });
    layoutInit = true;
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      for (let i = itemPos.length - 1; i >= 0; i--) {
        const it = itemPos[i];
        if (placed.has(it.spec.id)) continue;
        if (Math.hypot(x - it.x, y - it.y) <= 32) {
          draggingIdx = i;
          callbacks.playSfx('tap');
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (draggingIdx === null) return;
      itemPos[draggingIdx].x = x;
      itemPos[draggingIdx].y = y;
    },
    onUp: (x, y) => {
      if (draggingIdx === null) return;
      const it = itemPos[draggingIdx];
      draggingIdx = null;
      const { width: w, height: h } = surface.getSize();
      for (const tr of computeTrays(w, h)) {
        if (x >= tr.x && x <= tr.x + tr.w && y >= tr.y && y <= tr.y + tr.h) {
          if (checkLostItemTray(it.spec, tr.id)) {
            placed.add(it.spec.id);
            callbacks.playSfx('snap', placed.size);
            callbacks.onStep(placed.size, LOST_ITEMS.length);
            if (placed.size >= LOST_ITEMS.length) {
              done = true;
              doneTimer = 0.9;
              callbacks.playSfx('complete');
            }
          } else {
            errMsg = `「${it.spec.label}」は ${tr.label} ではありません`;
            errTimer = 1.4;
            callbacks.playSfx('error');
            it.x = it.homeX;
            it.y = it.homeY;
          }
          return;
        }
      }
      it.x = it.homeX;
      it.y = it.homeY;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errTimer > 0) errTimer = Math.max(0, errTimer - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    if (!layoutInit) initItems(w);
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    drawChip(
      ctx,
      w / 2,
      22,
      errTimer > 0 ? errMsg : `落とし物メモ照合仕分け (${placed.size}/${LOST_ITEMS.length})`,
      errTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Sticky memo panel on left
    ctx.fillStyle = '#F7E397';
    ctx.beginPath();
    ctx.roundRect(18, 44, 206, h - 162, 5);
    ctx.fill();
    ctx.fillStyle = '#3B2F1D';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'left';
    let my = 66;
    (['2a', '2b', 'office'] as LostTrayId[]).forEach((tid) => {
      const label = tid === '2a' ? '2年A組' : tid === '2b' ? '2年B組' : '職員室';
      ctx.fillStyle = '#283B33';
      ctx.fillText(`■ ${label}`, 28, my);
      my += 16;
      ctx.fillStyle = '#3B2F1D';
      ctx.font = '10.5px sans-serif';
      LOST_MEMO_RULES[tid].forEach((nm) => {
        ctx.fillText(`・${nm}`, 32, my);
        my += 14;
      });
      ctx.font = 'bold 11.5px sans-serif';
      my += 6;
    });

    // 3 destination trays
    computeTrays(w, h).forEach((tr) => {
      ctx.fillStyle = 'rgba(247,242,231,0.88)';
      ctx.beginPath();
      ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 8);
      ctx.fill();
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = tr.color;
      ctx.beginPath();
      ctx.roundRect(tr.x, tr.y, tr.w, 26, [6, 6, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr.label, tr.x + tr.w / 2, tr.y + 13);
    });

    // Draggable items
    itemPos.forEach((it) => {
      if (placed.has(it.spec.id)) return;
      ctx.save();
      ctx.fillStyle = it.spec.colorHex;
      ctx.beginPath();
      ctx.roundRect(it.x - 36, it.y - 24, 72, 48, 8);
      ctx.fill();
      ctx.strokeStyle = '#1E2528';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.spec.label, it.x, it.y + 0.5);
      ctx.restore();
    });

    if (done) drawStamp(ctx, w / 2, h / 2, '仕分け完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, LOST_ITEMS.length);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 9. m1_shoes (昇降口・下駄箱の番号札＆上履き整理) ──────────────────────────

export const mountShoesTask: TaskMountFn = (container, _ctx, callbacks) => {
  const plateValues = [103, 101, 106, 102, 105, 104];
  let selectedPlateSlot: number | null = null;
  const shoesFlipped = [true, false, true, true];
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function checkAll() {
    const platesCorrect = plateValues.map((v, i) => v === SHOE_PLATE_NUMBERS[i]);
    const okCount =
      platesCorrect.filter(Boolean).length + shoesFlipped.filter((f) => !f).length;
    callbacks.onStep(okCount, SHOE_PLATE_NUMBERS.length + SHOE_PAIR_COUNT);
    if (isShoeTaskComplete({ platesCorrect, shoesFlipped })) {
      done = true;
      doneTimer = 0.9;
      callbacks.playSfx('complete');
    }
  }

  function getPlateRects(w: number) {
    const gap = 10;
    const bw = Math.min(78, Math.floor((w - 56 - gap * 5) / 6));
    const sx = (w - (bw * 6 + gap * 5)) / 2;
    return plateValues.map((val, i) => ({ val, i, x: sx + i * (bw + gap), y: 66, w: bw, h: 52 }));
  }

  function getShoeRects(w: number) {
    const gap = 18;
    const sw = Math.min(92, Math.floor((w - 92 - gap * 3) / 4));
    const sx = (w - (sw * 4 + gap * 3)) / 2;
    return shoesFlipped.map((flipped, i) => ({ flipped, i, x: sx + i * (sw + gap), y: 184, w: sw, h: 108 }));
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (const pr of getPlateRects(w)) {
        if (x >= pr.x && x <= pr.x + pr.w && y >= pr.y && y <= pr.y + pr.h) {
          if (selectedPlateSlot === null) {
            selectedPlateSlot = pr.i;
            callbacks.playSfx('tap');
          } else {
            const tmp = plateValues[selectedPlateSlot];
            plateValues[selectedPlateSlot] = plateValues[pr.i];
            plateValues[pr.i] = tmp;
            selectedPlateSlot = null;
            callbacks.playSfx('snap', 2);
            checkAll();
          }
          return;
        }
      }
      for (const sr of getShoeRects(w)) {
        if (x >= sr.x && x <= sr.x + sr.w && y >= sr.y && y <= sr.y + sr.h) {
          shoesFlipped[sr.i] = !shoesFlipped[sr.i];
          callbacks.playSfx('rotate', sr.i);
          checkAll();
          return;
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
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
    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    drawChip(ctx, w / 2, 24, '① 番号札2枚をタップ交換（101〜106） ② 上履きをタップして向き揃え', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    getPlateRects(w).forEach((pr) => {
      const ok = pr.val === SHOE_PLATE_NUMBERS[pr.i];
      const sel = selectedPlateSlot === pr.i;
      ctx.fillStyle = ok ? ENGINE_COLORS.sage : sel ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(pr.x, pr.y, pr.w, pr.h, 6);
      ctx.fill();
      ctx.strokeStyle = sel ? ENGINE_COLORS.terra : '#73573E';
      ctx.lineWidth = sel ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = ok ? '#FFFDF9' : ENGINE_COLORS.ink;
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pr.val), pr.x + pr.w / 2, pr.y + pr.h / 2);
      ctx.fillStyle = 'rgba(247,242,231,0.75)';
      ctx.font = '10px monospace';
      ctx.fillText(`枠${SHOE_PLATE_NUMBERS[pr.i]}`, pr.x + pr.w / 2, pr.y + pr.h + 14);
    });

    getShoeRects(w).forEach((sr) => {
      ctx.fillStyle = 'rgba(30,45,39,0.22)';
      ctx.beginPath();
      ctx.roundRect(sr.x, sr.y, sr.w, sr.h, 8);
      ctx.fill();

      ctx.save();
      ctx.translate(sr.x + sr.w / 2, sr.y + sr.h / 2);
      if (sr.flipped) ctx.rotate(Math.PI);
      // Pair of crisp indoor school shoes (toe cap blue)
      [-16, 16].forEach((ox) => {
        ctx.fillStyle = '#F7F2E7';
        ctx.beginPath();
        ctx.roundRect(ox - 11, -30, 22, 60, 10);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.blue;
        ctx.beginPath();
        ctx.arc(ox, -19, 10, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = '#3B4248';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(ox - 10, -2, 20, 4);
      });
      ctx.restore();

      if (sr.flipped) {
        ctx.fillStyle = '#1E2528';
        ctx.beginPath();
        ctx.arc(sr.x + sr.w - 14, sr.y + 14, 10, 0, Math.PI * 2);
        ctx.fill();
        drawRotateVectorIcon(ctx, sr.x + sr.w - 14, sr.y + 14, 5, ENGINE_COLORS.yellow);
      } else {
        drawLed(ctx, sr.x + sr.w - 14, sr.y + 14, 6, 'green');
      }
    });

    if (done) drawStamp(ctx, w / 2, h / 2, '整理完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  checkAll();
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 10. m1_carry_flyers (印刷室の配布チラシ箱→昇降口ラック) ──────────────────

export const mountCarryFlyersTask: TaskMountFn = (container, ctxInfo, callbacks) => {
  const isDeliver = ctxInfo.stage === 'deliver';
  const deck = [
    { id: 'f1', fresh: true, label: '本日号 文化祭' },
    { id: 'f2', fresh: false, label: '10/12 旧版' },
    { id: 'f3', fresh: true, label: '本日号 文化祭' },
    { id: 'f4', fresh: true, label: '本日号 文化祭' },
    { id: 'f5', fresh: false, label: '10/08 旧版' },
    { id: 'f6', fresh: true, label: '本日号 文化祭' },
    { id: 'f7', fresh: false, label: '09/30 旧版' },
    { id: 'f8', fresh: true, label: '本日号 文化祭' },
    { id: 'f9', fresh: true, label: '本日号 文化祭' },
  ];
  let idx = 0;
  let packedGood = 0;
  let oldRejected = 0;
  const oldTotal = deck.filter((d) => !d.fresh).length;
  const tapeCrossed: [boolean, boolean] = [false, false];

  let cardOffX = 0;
  let draggingCard = false;
  let dragStartX = 0;

  let boxCutOpen = false;
  const shelfCounts: [number, number, number] = [0, 0, 0];

  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        const st = getFlyerPickupStage({ packedGood, oldRejected, oldTotal, tapeCrossed });
        if (st === 'sort_pack') {
          if (Math.abs(x - w / 2) <= 95 && Math.abs(y - h / 2) <= 115) {
            draggingCard = true;
            dragStartX = x;
          }
        } else if (st === 'tape_box') {
          if (!tapeCrossed[0]) {
            tapeCrossed[0] = true;
            callbacks.playSfx('swipe', 1);
          } else if (!tapeCrossed[1]) {
            tapeCrossed[1] = true;
            callbacks.playSfx('swipe', 2);
            done = true;
            doneTimer = 0.85;
            callbacks.onStep(2, 2);
            callbacks.playSfx('pickup');
          }
        }
      } else {
        const st = getFlyerDeliverStage({ boxCutOpen, shelfCounts });
        if (st === 'cut_open') {
          boxCutOpen = true;
          callbacks.playSfx('paper_rip');
          callbacks.onStep(1, 7);
        } else if (st === 'fill_rack') {
          for (let s = 0; s < 3; s++) {
            const sy = 96 + s * 78;
            if (x >= w / 2 - 140 && x <= w / 2 + 140 && y >= sy && y <= sy + 58) {
              if (shelfCounts[s] < FLYER_PER_SHELF) {
                shelfCounts[s]++;
                callbacks.playSfx('toss', shelfCounts[s]);
                const total = shelfCounts[0] + shelfCounts[1] + shelfCounts[2];
                callbacks.onStep(1 + total, 7);
                if (shelfCounts.every((c) => c >= FLYER_PER_SHELF)) {
                  done = true;
                  doneTimer = 0.9;
                  callbacks.playSfx('complete');
                }
              }
              return;
            }
          }
        }
      }
    },
    onMove: (x) => {
      if (!draggingCard) return;
      cardOffX = x - dragStartX;
    },
    onUp: () => {
      if (!draggingCard) return;
      draggingCard = false;
      const item = deck[idx];
      if (!item) {
        cardOffX = 0;
        return;
      }
      if (cardOffX < -60 && !item.fresh) {
        oldRejected++;
        idx++;
        callbacks.playSfx('toss', 1);
      } else if (cardOffX > 60 && item.fresh) {
        packedGood++;
        idx++;
        callbacks.playSfx('snap', packedGood);
      } else {
        callbacks.playSfx('error');
      }
      cardOffX = 0;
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
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    if (!isDeliver) {
      const st = getFlyerPickupStage({ packedGood, oldRejected, oldTotal, tapeCrossed });
      if (st === 'sort_pack') {
        drawChip(ctx, w / 2, 24, `← 古い版を破棄 / 最新号を箱へ → (${packedGood}/${FLYER_GOOD_REQUIRED})`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        const cur = deck[idx];
        if (cur) {
          ctx.save();
          ctx.translate(w / 2 + cardOffX, h / 2 + 8);
          ctx.rotate(cardOffX * 0.0018);
          ctx.fillStyle = cur.fresh ? ENGINE_COLORS.cream : '#C8C0B2';
          ctx.beginPath();
          ctx.roundRect(-84, -104, 168, 208, 7);
          ctx.fill();
          ctx.strokeStyle = cur.fresh ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = cur.fresh ? ENGINE_COLORS.board : '#6E6659';
          ctx.fillRect(-72, -88, 144, 42);
          ctx.fillStyle = cur.fresh ? ENGINE_COLORS.yellow : '#E6DFD3';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cur.label, 0, -67);
          ctx.fillStyle = ENGINE_COLORS.ink;
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText(cur.fresh ? '右スワイプで収納 →' : '← 左スワイプで破棄', 0, 26);
          ctx.restore();
        }
      } else {
        drawChip(ctx, w / 2, 24, '箱をタップしてガムテープ十字貼り（2回）', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        ctx.fillStyle = '#B79573';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 110, h / 2 - 80, 220, 160, 8);
        ctx.fill();
        ctx.strokeStyle = '#73573E';
        ctx.lineWidth = 3;
        ctx.stroke();
        if (tapeCrossed[0]) {
          ctx.fillStyle = '#E8D59C';
          ctx.fillRect(w / 2 - 110, h / 2 - 12, 220, 24);
        }
        if (tapeCrossed[1]) {
          ctx.fillStyle = '#E8D59C';
          ctx.fillRect(w / 2 - 12, h / 2 - 80, 24, 160);
        }
        if (done) drawStamp(ctx, w / 2, h / 2, '梱包完了', ENGINE_COLORS.sage);
      }
    } else {
      const st = getFlyerDeliverStage({ boxCutOpen, shelfCounts });
      if (st === 'cut_open') {
        drawChip(ctx, w / 2, 24, '段ボールをタップしてカッター開封', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        ctx.fillStyle = '#B79573';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 120, h / 2 - 82, 240, 164, 8);
        ctx.fill();
        ctx.strokeStyle = ENGINE_COLORS.terra;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(w / 2 - 105, h / 2);
        ctx.lineTo(w / 2 + 105, h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点線をタップして開封', w / 2, h / 2 + 26);
      } else {
        drawChip(ctx, w / 2, 24, '3段ラックを各2回タップして補充！', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        for (let s = 0; s < 3; s++) {
          const sy = 96 + s * 78;
          ctx.fillStyle = shelfCounts[s] >= FLYER_PER_SHELF ? '#4D7D69' : '#283B33';
          ctx.beginPath();
          ctx.roundRect(w / 2 - 140, sy, 280, 58, 8);
          ctx.fill();
          ctx.strokeStyle = ENGINE_COLORS.yellow;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`ラック ${s + 1}段目（${shelfCounts[s]}/${FLYER_PER_SHELF}）`, w / 2, sy + 29);
        }
        if (done) drawStamp(ctx, w / 2, h / 2, '補充完了', ENGINE_COLORS.sage);
      }
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, isDeliver ? 7 : 2);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};
