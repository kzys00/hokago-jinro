import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  ARCHIVE_FILES,
  areChimesConfigured,
  areKeysAllMatched,
  CHIME_SLOTS,
  FOUNTAIN_PRESSURE_MAX,
  FOUNTAIN_PRESSURE_MIN,
  isArchiveOrderValid,
  isFountainPressureOptimal,
  isShelfInsertLevel,
  judgeStampHold,
  KEY_HOOK_SPECS,
  STAMP_BOOK_COUNT,
  STAMP_PRESS_MAX_SEC,
  STAMP_PRESS_MIN_SEC,
} from './map4TasksLogic';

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

// ── 6. m4_stamp (連絡帳・朱肉適圧＆枠内スタンプ押し) ──────────────────────────

export const mountStampTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let inked = false;
  let stampedCount = 0;
  let holding = false;
  let holdSec = 0;
  let feedback = '';
  let feedbackTimer = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      // Ink pad on left
      if (Math.hypot(x - (w / 2 - 122), y - 178) <= 46) {
        inked = true;
        callbacks.playSfx('tap');
        return;
      }
      // Stamp target frame on right book
      if (Math.hypot(x - (w / 2 + 54), y - 178) <= 48) {
        if (!inked) {
          feedback = '先に左の朱肉を1回タップ！';
          feedbackTimer = 1.0;
          callbacks.playSfx('error');
          return;
        }
        holding = true;
        holdSec = 0;
      }
    },
    onMove: () => {},
    onUp: () => {
      if (!holding || done) return;
      holding = false;
      const verdict = judgeStampHold(holdSec, 0, 0);
      inked = false;
      if (verdict === 'ok') {
        stampedCount++;
        callbacks.playSfx('snap');
        callbacks.onStep(stampedCount, STAMP_BOOK_COUNT);
        feedback = `ナイス押印！ (${stampedCount}/${STAMP_BOOK_COUNT})`;
        feedbackTimer = 0.7;
        if (stampedCount >= STAMP_BOOK_COUNT) {
          done = true;
          doneTimer = 0.65;
          callbacks.playSfx('complete');
        }
      } else {
        feedback = verdict === 'light' ? '押しが軽すぎます（もう少し長押し）' : '押しすぎ滲み！緑帯で離そう';
        feedbackTimer = 1.0;
        callbacks.playSfx('error');
      }
      holdSec = 0;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (holding) holdSec += dt;
    if (feedbackTimer > 0) feedbackTimer = Math.max(0, feedbackTimer - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    drawChip(
      ctx,
      w / 2,
      24,
      feedbackTimer > 0
        ? feedback
        : `① 朱肉1タップ → ② 連絡帳の確認枠を緑帯（0.4〜0.8秒）長押し (${stampedCount}/${STAMP_BOOK_COUNT})`,
      feedbackTimer > 0 && feedback.includes('すぎ') ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Ink pad
    const ix = w / 2 - 122;
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(ix - 48, 130, 96, 96, 12);
    ctx.fill();
    ctx.fillStyle = inked ? '#E05348' : '#C84B41';
    ctx.beginPath();
    ctx.arc(ix, 178, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(inked ? 'インクOK' : '朱肉', ix, 246);

    // Notebook page & target stamp circle
    const bx = w / 2 + 54;
    ctx.fillStyle = '#FFFDF5';
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx - 82, 98, 164, 164, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`連絡帳 ${Math.min(stampedCount + 1, STAMP_BOOK_COUNT)}/${STAMP_BOOK_COUNT}`, bx, 120);

    ctx.strokeStyle = inked ? ENGINE_COLORS.terra : '#9CA3AF';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(bx, 180, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.fillText(holding ? '押印中…' : '確認枠', bx, 184);

    // Hold pressure gauge bar (0..1.2s)
    const gx = w / 2 - 140;
    const gy = h - 54;
    ctx.fillStyle = '#1E2D27';
    ctx.beginPath();
    ctx.roundRect(gx, gy, 280, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(107,163,141,0.85)';
    ctx.fillRect(
      gx + (STAMP_PRESS_MIN_SEC / 1.2) * 280,
      gy + 2,
      ((STAMP_PRESS_MAX_SEC - STAMP_PRESS_MIN_SEC) / 1.2) * 280,
      14
    );
    const fillW = Math.min(1, holdSec / 1.2) * 276;
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.roundRect(gx + 2, gy + 4, fillW, 10, 5);
    ctx.fill();

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m4_lockerkey (鍵マスター照合＆掛け直し) ────────────────────────────────

export const mountLockerKeyTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // Shuffled key hook placement (values are hookNo 1..5)
  const placement = [3, 5, 1, 2, 4];
  let selectedIdx: number | null = null;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getHookX = (i: number, w: number) => w / 2 + (i - 2) * 92;

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (let i = 0; i < KEY_HOOK_SPECS.length; i++) {
        const hx = getHookX(i, w);
        if (Math.abs(x - hx) <= 36 && y >= 158 && y <= 270) {
          if (selectedIdx === null) {
            selectedIdx = i;
            callbacks.playSfx('pickup');
          } else {
            const tmp = placement[selectedIdx];
            placement[selectedIdx] = placement[i];
            placement[i] = tmp;
            selectedIdx = null;
            callbacks.playSfx('snap');
            const matched = KEY_HOOK_SPECS.filter((s, idx) => placement[idx] === s.hookNo).length;
            callbacks.onStep(matched, KEY_HOOK_SPECS.length);
            if (areKeysAllMatched(placement)) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            }
          }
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
    drawTaskTrayBackdrop(ctx, w, h, 'board');
    drawChip(ctx, w / 2, 24, '名簿のギザ形と一致するように2つの鍵をタップ交換', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // Master roster strip
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 230, 56, 460, 74, 8);
    ctx.fill();
    KEY_HOOK_SPECS.forEach((s, i) => {
      const hx = getHookX(i, w);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${s.hookNo} ${s.label}`, hx, 78);
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(s.teethCode, hx, 102);
      ctx.fillStyle = s.status === '交換' ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(s.status, hx, 120);
    });

    // Hanging key hooks
    KEY_HOOK_SPECS.forEach((s, i) => {
      const hx = getHookX(i, w);
      const keyHookNo = placement[i];
      const keySpec = KEY_HOOK_SPECS.find((k) => k.hookNo === keyHookNo)!;
      const rightSpot = keyHookNo === s.hookNo;
      const isSel = selectedIdx === i;

      // Hook peg
      ctx.fillStyle = rightSpot ? ENGINE_COLORS.sage : '#9CA3AF';
      ctx.beginPath();
      ctx.arc(hx, 168, 8, 0, Math.PI * 2);
      ctx.fill();

      // Key tag card
      ctx.fillStyle = isSel ? ENGINE_COLORS.yellow : rightSpot ? '#6BA38D' : '#E6DFD3';
      ctx.strokeStyle = isSel ? ENGINE_COLORS.blue : ENGINE_COLORS.ink;
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.beginPath();
      ctx.roundRect(hx - 32, 182, 64, 78, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(keySpec.teethCode, hx, 212);
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(rightSpot ? '一致✓' : `鍵#${keySpec.hookNo}`, hx, 240);
    });

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 8. m4_fountain (中庭噴水フィルタ交換＆水流調整) ───────────────────────────

export const mountFountainTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let drainClosed = false;
  let leavesLeft = 4;
  let filterInserted = false;
  let pressure = 0.2;
  let draggingValve = false;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getValveGeom = (w: number, h: number) => ({
    x: w / 2 - 130,
    y: h - 56,
    w: 260,
    h: 22,
  });

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!drainClosed) {
        if (Math.hypot(x - w / 2, y - 180) <= 68) {
          drainClosed = true;
          callbacks.playSfx('latch');
          callbacks.onStep(1, 4);
        }
        return;
      }
      if (leavesLeft > 0) {
        if (Math.hypot(x - w / 2, y - 180) <= 78) {
          leavesLeft--;
          callbacks.playSfx('scrub');
          if (leavesLeft === 0) callbacks.onStep(2, 4);
        }
        return;
      }
      if (!filterInserted) {
        if (Math.hypot(x - w / 2, y - 180) <= 76) {
          filterInserted = true;
          callbacks.playSfx('snap');
          callbacks.onStep(3, 4);
        }
        return;
      }
      const vg = getValveGeom(w, h);
      if (x >= vg.x - 16 && x <= vg.x + vg.w + 16 && y >= vg.y - 20 && y <= vg.y + vg.h + 20) {
        draggingValve = true;
        pressure = Math.max(0, Math.min(1, (x - vg.x) / vg.w));
      }
    },
    onMove: (x) => {
      if (!draggingValve || done) return;
      const { width: w, height: h } = surface.getSize();
      const vg = getValveGeom(w, h);
      pressure = Math.max(0, Math.min(1, (x - vg.x) / vg.w));
    },
    onUp: () => {
      if (!draggingValve) return;
      draggingValve = false;
      if (filterInserted && isFountainPressureOptimal(pressure)) {
        done = true;
        doneTimer = 0.7;
        callbacks.onStep(4, 4);
        callbacks.playSfx('complete');
      } else if (filterInserted) {
        callbacks.playSfx('error');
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const title = !drainClosed
      ? '① ドレンコックをタップして閉鎖'
      : leavesLeft > 0
      ? `② 詰まった落ち葉を連打洗浄（残り${leavesLeft}枚）`
      : !filterInserted
      ? '③ 新品フィルタをタップして装着'
      : '④ 水圧バーを緑帯（適正放物線）で離す';
    drawChip(ctx, w / 2, 24, title, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // Fountain basin visual
    ctx.fillStyle = '#5B82A6';
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(w / 2, 214, 148, 52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!drainClosed) {
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 46, 144, 92, 54, 10);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('閉鎖コック', w / 2, 171);
    } else if (leavesLeft > 0) {
      for (let i = 0; i < leavesLeft; i++) {
        ctx.fillStyle = '#B85D32';
        ctx.beginPath();
        ctx.ellipse(w / 2 + (i - 1.5) * 28, 176 + (i % 2) * 14, 16, 9, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('タップ洗浄', w / 2, 232);
    } else if (!filterInserted) {
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 52, 142, 104, 58, 10);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('新品フィルタ装着', w / 2, 171);
    } else {
      // Dynamic parabolic water jet arcs driven by pressure!
      const arcH = 40 + pressure * 115;
      const spread = 35 + pressure * 82;
      ctx.strokeStyle = isFountainPressureOptimal(pressure) ? '#AEE2FF' : '#E0F2FE';
      ctx.lineWidth = 4;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w / 2, 198);
        ctx.quadraticCurveTo(w / 2 + dir * (spread * 0.5), 198 - arcH, w / 2 + dir * spread, 214);
        ctx.stroke();
      }

      const vg = getValveGeom(w, h);
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(vg.x, vg.y, vg.w, vg.h, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.85)';
      ctx.fillRect(vg.x + vg.w * FOUNTAIN_PRESSURE_MIN, vg.y + 3, vg.w * (FOUNTAIN_PRESSURE_MAX - FOUNTAIN_PRESSURE_MIN), vg.h - 6);
      const kx = vg.x + vg.w * pressure;
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(kx, vg.y + vg.h / 2, 14, 0, Math.PI * 2);
      ctx.fill();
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

// ── 9. m4_chime_prog (校内チャイム時刻プログラミング) ─────────────────────────

export const mountChimeProgTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const entries = [
    { hour: 8, min: 30, pinned: false },
    { hour: 8, min: 30, pinned: false },
    { hour: 9, min: 30, pinned: false },
  ];
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getColX = (i: number, w: number) => w / 2 + (i - 1) * 144;

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      for (let i = 0; i < 3; i++) {
        const cx = getColX(i, w);
        // Hour +/-
        if (Math.abs(y - 144) <= 18) {
          if (Math.abs(x - (cx - 38)) <= 20) {
            entries[i].hour = (entries[i].hour + 23) % 24;
            callbacks.playSfx('tick');
          } else if (Math.abs(x - (cx + 38)) <= 20) {
            entries[i].hour = (entries[i].hour + 1) % 24;
            callbacks.playSfx('tick');
          }
        }
        // Min -5/+5
        if (Math.abs(y - 188) <= 18) {
          if (Math.abs(x - (cx - 38)) <= 20) {
            entries[i].min = (entries[i].min + 55) % 60;
            callbacks.playSfx('tick');
          } else if (Math.abs(x - (cx + 38)) <= 20) {
            entries[i].min = (entries[i].min + 5) % 60;
            callbacks.playSfx('tick');
          }
        }
        // Pin toggle
        if (Math.abs(x - cx) <= 46 && y >= 224 && y <= 258) {
          entries[i].pinned = !entries[i].pinned;
          callbacks.playSfx('pin_pop');
        }
      }
      // Test bell button
      if (x >= w / 2 - 86 && x <= w / 2 + 86 && y >= h - 56 && y <= h - 18) {
        if (areChimesConfigured(entries)) {
          done = true;
          doneTimer = 0.7;
          callbacks.onStep(3, 3);
          callbacks.playSfx('complete');
        } else {
          errFlash = 0.9;
          callbacks.playSfx('error');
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
      errFlash > 0 ? '時刻またはピン設定が一致していません' : '時間割通りに3枠を設定してピン留め → 試聴ベルテスト',
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Schedule card
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 210, 52, 420, 36, 8);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('予鈴 08:45　｜　本鈴 08:50　｜　終了 09:40', w / 2, 70);

    CHIME_SLOTS.forEach((slot, i) => {
      const cx = getColX(i, w);
      const e = entries[i];
      ctx.fillStyle = '#1E2D27';
      ctx.strokeStyle = e.pinned ? ENGINE_COLORS.sage : 'rgba(245,206,82,0.6)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(cx - 60, 102, 120, 162, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(slot.label, cx, 120);

      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`−  ${String(e.hour).padStart(2, '0')}時  ＋`, cx, 146);
      ctx.fillText(`−  ${String(e.min).padStart(2, '0')}分  ＋`, cx, 190);

      ctx.fillStyle = e.pinned ? ENGINE_COLORS.sage : '#4B5563';
      ctx.beginPath();
      ctx.roundRect(cx - 46, 224, 92, 30, 8);
      ctx.fill();
      ctx.fillStyle = e.pinned ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(e.pinned ? 'ピン済✓' : 'ピン留め', cx, 239);
    });

    ctx.fillStyle = ENGINE_COLORS.sage;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 86, h - 56, 172, 38, 10);
    ctx.fill();
    ctx.fillStyle = '#1E2D27';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('試聴ベル鳴動', w / 2, h - 37);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 10. m4_carry_archive (事務室・書類箱→生徒会室棚) ──────────────────────────

export const mountCarryArchiveTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const placedIds: string[] = [];
  let taped = false;
  let shelfAngle = 14;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  // Scrambled display order so player reads year/dept labels to pack chronologically
  const displayOrder = [3, 0, 5, 2, 4, 1];
  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        if (placedIds.length < ARCHIVE_FILES.length) {
          displayOrder.forEach((fileIdx, slotIdx) => {
            const f = ARCHIVE_FILES[fileIdx];
            if (placedIds.includes(f.id)) return;
            const col = slotIdx % 3;
            const row = Math.floor(slotIdx / 3);
            const fx = w / 2 - 156 + col * 112;
            const fy = 198 + row * 62;
            if (x >= fx && x <= fx + 92 && y >= fy && y <= fy + 48) {
              const expected = ARCHIVE_FILES[placedIds.length];
              if (f.id === expected.id) {
                placedIds.push(f.id);
                callbacks.playSfx('snap');
                callbacks.onStep(placedIds.length, ARCHIVE_FILES.length + 1);
              } else {
                callbacks.playSfx('error');
              }
            }
          });
        } else if (!taped && x >= w / 2 - 140 && x <= w / 2 + 140 && y >= 78 && y <= 162) {
          taped = true;
          callbacks.playSfx('swipe');
          if (isArchiveOrderValid(placedIds)) {
            done = true;
            doneTimer = 0.6;
            callbacks.onStep(ARCHIVE_FILES.length + 1, ARCHIVE_FILES.length + 1);
            callbacks.playSfx('complete');
          }
        }
      } else {
        // Deliver: tap left/right to level box ±4°, then tap insert button
        if (x >= w / 2 - 140 && x <= w / 2 - 36 && y >= h - 62 && y <= h - 22) {
          shelfAngle -= 4;
          callbacks.playSfx('tick');
        } else if (x >= w / 2 + 36 && x <= w / 2 + 140 && y >= h - 62 && y <= h - 22) {
          shelfAngle += 4;
          callbacks.playSfx('tick');
        } else if (Math.abs(x - w / 2) <= 34 && y >= h - 62 && y <= h - 22) {
          if (isShelfInsertLevel(shelfAngle)) {
            done = true;
            doneTimer = 0.65;
            callbacks.onStep(1, 1);
            callbacks.playSfx('complete');
          } else {
            callbacks.playSfx('error');
          }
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

    if (!isDeliver) {
      drawChip(
        ctx,
        w / 2,
        24,
        placedIds.length < ARCHIVE_FILES.length
          ? `年度順（2023→2026）にファイルを箱詰め (${placedIds.length}/6)`
          : 'ダンボール箱をタップしてガムテープ留め',
        'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Archive box target
      ctx.fillStyle = '#C9A87C';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 148, 76, 296, 86, 10);
      ctx.fill();
      ctx.stroke();

      placedIds.forEach((id, i) => {
        const f = ARCHIVE_FILES.find((it) => it.id === id)!;
        ctx.fillStyle = f.color;
        ctx.fillRect(w / 2 - 126 + i * 44, 92, 34, 54);
      });
      if (taped) {
        ctx.fillStyle = 'rgba(245,206,82,0.88)';
        ctx.fillRect(w / 2 - 148, 108, 296, 20);
      }

      // Remaining files (scrambled display order)
      displayOrder.forEach((fileIdx, slotIdx) => {
        const f = ARCHIVE_FILES[fileIdx];
        if (placedIds.includes(f.id)) return;
        const col = slotIdx % 3;
        const row = Math.floor(slotIdx / 3);
        const fx = w / 2 - 156 + col * 112;
        const fy = 198 + row * 62;
        ctx.fillStyle = f.color;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(fx, fy, 92, 48, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${f.year} ${f.dept}`, fx + 46, fy + 24);
      });
    } else {
      const level = isShelfInsertLevel(shelfAngle);
      drawChip(ctx, w / 2, 24, `水平 ±4°以内に調整して生徒会室棚へ挿入（現在 ${shelfAngle}°）`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

      // Shelf horizontal guide
      ctx.strokeStyle = level ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2.5;
      ctx.strokeRect(w / 2 - 130, 128, 260, 106);
      ctx.setLineDash([]);

      ctx.save();
      ctx.translate(w / 2, 181);
      ctx.rotate((shelfAngle * Math.PI) / 180);
      ctx.fillStyle = '#C9A87C';
      ctx.strokeStyle = level ? ENGINE_COLORS.sage : ENGINE_COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-108, -42, 216, 84, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.fillRect(-108, -8, 216, 16);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2023-2026 書類箱', 0, 0);
      ctx.restore();

      // Buttons: left rotate, insert, right rotate
      ctx.fillStyle = '#283B33';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, h - 62, 104, 40, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⟲ 左回転', w / 2 - 88, h - 42);

      ctx.fillStyle = level ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 30, h - 62, 60, 40, 8);
      ctx.fill();
      ctx.fillStyle = level ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.fillText('挿入', w / 2, h - 42);

      ctx.fillStyle = '#283B33';
      ctx.beginPath();
      ctx.roundRect(w / 2 + 36, h - 62, 104, 40, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.fillText('右回転 ⟳', w / 2 + 88, h - 42);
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
