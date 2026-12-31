import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  canPickCollatePage,
  COLLATE_PAGE_COUNT,
  COLLATE_SETS_REQUIRED,
  COLLATE_STAPLE_HOLD_SEC,
  createExamSheets,
  DESK_ALIGN_COUNT,
  generateGradingPaper,
  generateSafeCombo,
  getCollateStage,
  GRADING_PAPER_COUNT,
  GRADING_Q_COUNT,
  isDeskAligned,
  isExamPickupComplete,
  isGradingPaperCorrect,
  isSafeTickAligned,
  SAFE_HOLD_SEC,
  SAFE_TICK_MAX,
} from './map1TasksLogic';

// ── Shared UI Canvas Helpers ─────────────────────────────────────────────────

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
        ? 'rgba(107,163,141,0.48)'
        : state === 'amber'
        ? 'rgba(245,206,82,0.48)'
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
  if (state !== 'off') {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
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

function drawRotateVectorIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, cw = true) {
  ctx.save();
  ctx.translate(cx, cy);
  if (!cw) ctx.scale(-1, 1);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI * 0.25, Math.PI * 1.25, false);
  ctx.stroke();
  const tipA = Math.PI * 1.25;
  const tx = Math.cos(tipA) * r;
  const ty = Math.sin(tipA) * r;
  const dir = tipA + Math.PI * 0.5;
  ctx.beginPath();
  ctx.moveTo(tx + Math.cos(dir) * 4, ty + Math.sin(dir) * 4);
  ctx.lineTo(tx + Math.cos(dir + 2.3) * 4.5, ty + Math.sin(dir + 2.3) * 4.5);
  ctx.lineTo(tx + Math.cos(dir - 2.3) * 4.5, ty + Math.sin(dir - 2.3) * 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ── 1. m1_carry_exams (答案用紙の2教室回収→職員室金庫納品) ──────────────────────

export const mountCarryExamsTask: TaskMountFn = (container, ctxInfo, callbacks) => {
  const isDeliver = ctxInfo.stage === 'deliver';
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();
  let flashMsg = '';
  let flashTimer = 0;

  // Pickup state (Classroom A)
  const examData = createExamSheets();
  const sheetInverted = examData.sheets.map((s) => s.inverted);
  let missingPicked: number | null = null;

  // Deliver state (Classroom B seal -> Staff Safe quick dial)
  let deliverStage: 'seal' | 'dial' = 'seal';
  let sealed = false;
  const safeTarget = Math.floor(Math.random() * 6) + 1;
  let safeAngleDeg = 0;
  let safeHold = 0;
  let draggingSafe = false;
  let lastDialAng = 0;

  function getSheetRects(w: number, h: number) {
    const gap = 12;
    const sw = Math.min(92, Math.floor((w - 56 - gap * 4) / 5));
    const sh = 126;
    const totalW = sw * 5 + gap * 4;
    const sx = (w - totalW) / 2;
    const sy = Math.max(54, h * 0.22);
    return examData.sheets.map((sheet, i) => ({
      sheet,
      idx: i,
      x: sx + i * (sw + gap),
      y: sy,
      w: sw,
      h: sh,
    }));
  }

  function getNumPadRects(w: number, h: number) {
    const bw = 44;
    const bh = 38;
    const gap = 10;
    const totalW = bw * 6 + gap * 5;
    const sx = (w - totalW) / 2;
    const sy = h - 76;
    return [1, 2, 3, 4, 5, 6].map((num, i) => ({ num, x: sx + i * (bw + gap), y: sy, w: bw, h: bh }));
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      if (!isDeliver) {
        // Check exam sheets (tap upside-down sheet to flip 180°)
        for (const sr of getSheetRects(w, h)) {
          if (x >= sr.x && x <= sr.x + sr.w && y >= sr.y && y <= sr.y + sr.h) {
            sheetInverted[sr.idx] = !sheetInverted[sr.idx];
            callbacks.playSfx('rotate', sr.idx);
            const okCnt =
              sheetInverted.filter((v) => !v).length + (missingPicked === examData.missingNo ? 1 : 0);
            callbacks.onStep(okCnt, examData.sheets.length + 1);
            if (isExamPickupComplete({ missingPicked, missingNo: examData.missingNo, sheetsInverted: sheetInverted })) {
              done = true;
              doneTimer = 0.8;
              callbacks.playSfx('pickup');
            }
            return;
          }
        }
        // Check missing number keypad
        for (const btn of getNumPadRects(w, h)) {
          if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
            if (btn.num === examData.missingNo) {
              missingPicked = btn.num;
              callbacks.playSfx('beep_ok');
              const okCnt = sheetInverted.filter((v) => !v).length + 1;
              callbacks.onStep(okCnt, examData.sheets.length + 1);
              if (isExamPickupComplete({ missingPicked, missingNo: examData.missingNo, sheetsInverted: sheetInverted })) {
                done = true;
                doneTimer = 0.8;
                callbacks.playSfx('pickup');
              }
            } else {
              flashMsg = `${btn.num}番はあります`;
              flashTimer = 1.2;
              callbacks.playSfx('error');
            }
            return;
          }
        }
      } else {
        if (deliverStage === 'seal') {
          const sx = w / 2 - 58;
          const sy = h / 2 + 54;
          if (x >= sx && x <= sx + 116 && y >= sy && y <= sy + 42) {
            sealed = true;
            deliverStage = 'dial';
            callbacks.playSfx('snap', 2);
            callbacks.onStep(1, 2);
          }
        } else {
          const cx = w / 2;
          const cy = h / 2 + 12;
          if (Math.hypot(x - cx, y - cy) <= 95) {
            draggingSafe = true;
            lastDialAng = Math.atan2(y - cy, x - cx);
            callbacks.playSfx('tick', 1);
          }
        }
      }
    },
    onMove: (x, y) => {
      if (!isDeliver || deliverStage !== 'dial' || !draggingSafe || done) return;
      const { width: w, height: h } = surface.getSize();
      const cx = w / 2;
      const cy = h / 2 + 12;
      const a = Math.atan2(y - cy, x - cx);
      let da = a - lastDialAng;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      lastDialAng = a;
      safeAngleDeg = (safeAngleDeg + (da * 180) / Math.PI + 360) % 360;
    },
    onUp: () => {
      draggingSafe = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);

    if (isDeliver && deliverStage === 'dial' && !done) {
      const curTick = ((360 - safeAngleDeg) / 360) * SAFE_TICK_MAX;
      if (isSafeTickAligned(curTick, safeTarget)) {
        safeHold = Math.min(SAFE_HOLD_SEC, safeHold + dt);
        if (safeHold >= SAFE_HOLD_SEC) {
          done = true;
          doneTimer = 0.9;
          callbacks.onStep(2, 2);
          callbacks.playSfx('complete');
        }
      } else {
        safeHold = Math.max(0, safeHold - dt * 1.5);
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
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);

    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    if (!isDeliver) {
      drawChip(
        ctx,
        w / 2,
        24,
        flashTimer > 0 ? flashMsg : '教室A：逆さま答案をタップ回転 → 抜け番号を入力',
        flashTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      getSheetRects(w, h).forEach((sr) => {
        const inv = sheetInverted[sr.idx];
        ctx.save();
        ctx.translate(sr.x + sr.w / 2, sr.y + sr.h / 2);
        if (inv) ctx.rotate(Math.PI);
        ctx.fillStyle = inv ? '#F3DFDA' : ENGINE_COLORS.cream;
        ctx.shadowColor = 'rgba(0,0,0,0.26)';
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.roundRect(-sr.w / 2, -sr.h / 2, sr.w, sr.h, 4);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = inv ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
        ctx.lineWidth = inv ? 2.2 : 1.6;
        ctx.stroke();

        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`No.${sr.sheet.seatNo}`, 0, -sr.h / 2 + 20);
        ctx.fillStyle = 'rgba(38,46,61,0.28)';
        for (let l = 0; l < 4; l++) {
          ctx.fillRect(-sr.w / 2 + 12, -sr.h / 2 + 38 + l * 16, sr.w - 24, 3);
        }
        ctx.fillStyle = inv ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(inv ? '逆さま!' : 'OK', 0, sr.h / 2 - 16);
        ctx.restore();

        if (inv) {
          ctx.fillStyle = '#1E2528';
          ctx.beginPath();
          ctx.arc(sr.x + sr.w - 10, sr.y + 10, 10, 0, Math.PI * 2);
          ctx.fill();
          drawRotateVectorIcon(ctx, sr.x + sr.w - 10, sr.y + 10, 5, ENGINE_COLORS.yellow);
        }
      });

      drawChip(ctx, w / 2, h - 102, '抜けている番号を選択：', 'rgba(38,46,61,0.8)', ENGINE_COLORS.cream);
      getNumPadRects(w, h).forEach((btn) => {
        const picked = missingPicked === btn.num;
        ctx.fillStyle = picked ? ENGINE_COLORS.sage : ENGINE_COLORS.cream;
        ctx.beginPath();
        ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 7);
        ctx.fill();
        ctx.strokeStyle = picked ? '#E0FFF2' : '#73573E';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = picked ? '#FFFDF9' : ENGINE_COLORS.ink;
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(btn.num), btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);
      });

      if (done) drawStamp(ctx, w / 2, h / 2, '袋詰め完了', ENGINE_COLORS.sage);
    } else if (deliverStage === 'seal') {
      drawChip(ctx, w / 2, 26, '教室B：6枚揃い確認 → 封印シールを貼付', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      // Kraft exam bag center
      ctx.fillStyle = '#C9A87C';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h / 2 - 84, 180, 128, 6);
      ctx.fill();
      ctx.strokeStyle = '#6E4C2D';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#B38E5F';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 90, h / 2 - 84);
      ctx.lineTo(w / 2 + 90, h / 2 - 84);
      ctx.lineTo(w / 2 + 72, h / 2 - 36);
      ctx.lineTo(w / 2 - 72, h / 2 - 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2E2216';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('答案袋（計6枚）', w / 2, h / 2 + 6);

      // Seal button
      const bx = w / 2 - 58;
      const by = h / 2 + 54;
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(bx, by, 116, 42, 8);
      ctx.fill();
      ctx.strokeStyle = `rgba(245,206,82,${0.5 + 0.5 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('封印シール貼付', w / 2, by + 21);
      if (sealed) drawLed(ctx, w / 2, h / 2 - 36, 9, 'red');
    } else {
      drawChip(ctx, w / 2, 26, `職員室金庫：ダイヤルを「${safeTarget}」に合わせてキープ`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      const cx = w / 2;
      const cy = h / 2 + 12;
      const r = 82;

      ctx.fillStyle = '#25323D';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6D7E8A';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top pointer mark
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r - 4);
      ctx.lineTo(cx - 7, cy - r - 18);
      ctx.lineTo(cx + 7, cy - r - 18);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((safeAngleDeg * Math.PI) / 180);
      ctx.fillStyle = '#4A5B68';
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < SAFE_TICK_MAX; i++) {
        const a = (i / SAFE_TICK_MAX) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = i === safeTarget ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
        ctx.font = 'bold 15px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i), Math.cos(a) * (r - 22), Math.sin(a) * (r - 22));
      }
      ctx.restore();

      if (safeHold > 0) {
        ctx.strokeStyle = ENGINE_COLORS.sage;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 20, -Math.PI / 2, -Math.PI / 2 + (safeHold / SAFE_HOLD_SEC) * Math.PI * 2);
        ctx.stroke();
      }
      if (done) drawStamp(ctx, w / 2, h / 2, '納品完了', ENGINE_COLORS.sage);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, isDeliver ? 2 : examData.sheets.length + 1);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 2. m1_grading (テスト採点・丸付け＆合計点計算) ──────────────────────────────

export const mountGradingTask: TaskMountFn = (container, _ctx, callbacks) => {
  const papers = Array.from({ length: GRADING_PAPER_COUNT }, () => generateGradingPaper());
  let paperIdx = 0;
  let marks: Array<boolean | null> = Array.from({ length: GRADING_Q_COUNT }, () => null);
  let scoreInput = '';
  let errFlash = 0;
  let okFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const sheetW = Math.min(340, w - 210);
    const sheetX = 20;
    const sheetY = 44;
    const sheetH = h - 62;
    const padX = sheetX + sheetW + 16;
    const padW = w - padX - 18;
    return { sheetX, sheetY, sheetW, sheetH, padX, padW };
  }

  function getMarkButtons(sheetX: number, sheetY: number, sheetW: number) {
    return Array.from({ length: GRADING_Q_COUNT }, (_, i) => {
      const y = sheetY + 74 + i * 42;
      return {
        i,
        y,
        ok: { x: sheetX + sheetW - 94, y: y - 14, w: 38, h: 28 },
        ng: { x: sheetX + sheetW - 48, y: y - 14, w: 38, h: 28 },
      };
    });
  }

  function getKeypadRects(padX: number, padW: number, h: number) {
    const labels = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', 'C', '確定'];
    const cols = 3;
    const gap = 7;
    const bw = Math.floor((padW - gap * (cols - 1)) / cols);
    const bh = 40;
    const sy = Math.max(114, h - (bh * 4 + gap * 3 + 22));
    return labels.map((label, idx) => ({
      label,
      x: padX + (idx % cols) * (bw + gap),
      y: sy + Math.floor(idx / cols) * (bh + gap),
      w: bw,
      h: bh,
    }));
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const l = computeLayout(w, h);
      const paper = papers[paperIdx];

      for (const row of getMarkButtons(l.sheetX, l.sheetY, l.sheetW)) {
        if (x >= row.ok.x && x <= row.ok.x + row.ok.w && y >= row.ok.y && y <= row.ok.y + row.ok.h) {
          marks[row.i] = true;
          callbacks.playSfx('tap');
          return;
        }
        if (x >= row.ng.x && x <= row.ng.x + row.ng.w && y >= row.ng.y && y <= row.ng.y + row.ng.h) {
          marks[row.i] = false;
          callbacks.playSfx('tap');
          return;
        }
      }

      for (const key of getKeypadRects(l.padX, l.padW, h)) {
        if (x >= key.x && x <= key.x + key.w && y >= key.y && y <= key.y + key.h) {
          if (key.label === 'C') {
            scoreInput = '';
            callbacks.playSfx('tap');
          } else if (key.label === '確定') {
            if (isGradingPaperCorrect(paper, marks, scoreInput)) {
              okFlash = 0.55;
              callbacks.playSfx('beep_ok');
              paperIdx++;
              callbacks.onStep(paperIdx, GRADING_PAPER_COUNT);
              if (paperIdx >= GRADING_PAPER_COUNT) {
                done = true;
                doneTimer = 0.9;
                callbacks.playSfx('complete');
              } else {
                marks = Array.from({ length: GRADING_Q_COUNT }, () => null);
                scoreInput = '';
              }
            } else {
              errFlash = 0.7;
              callbacks.playSfx('error');
            }
          } else if (scoreInput.length < 3) {
            scoreInput += key.label;
            callbacks.playSfx('tick', Number(key.label));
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
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);
    if (okFlash > 0) okFlash = Math.max(0, okFlash - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    const l = computeLayout(w, h);
    const paper = papers[Math.min(paperIdx, GRADING_PAPER_COUNT - 1)];

    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    drawChip(
      ctx,
      w / 2,
      22,
      errFlash > 0 ? '採点か合計点に誤りがあります' : `テスト採点（${Math.min(paperIdx + 1, GRADING_PAPER_COUNT)}/${GRADING_PAPER_COUNT}枚目・各20点）`,
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Paper sheet
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.beginPath();
    ctx.roundRect(l.sheetX, l.sheetY, l.sheetW, l.sheetH, 6);
    ctx.fill();
    ctx.strokeStyle = okFlash > 0 ? ENGINE_COLORS.sage : errFlash > 0 ? ENGINE_COLORS.terra : '#B5AA97';
    ctx.lineWidth = okFlash > 0 || errFlash > 0 ? 3 : 1.5;
    ctx.stroke();

    // Model answer header strip
    ctx.fillStyle = ENGINE_COLORS.board;
    ctx.beginPath();
    ctx.roundRect(l.sheetX, l.sheetY, l.sheetW, 42, [6, 6, 0, 0]);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`模範解答：${paper.modelAnswers.map((a, i) => `${i + 1}:${a}`).join('  ')}`, l.sheetX + l.sheetW / 2, l.sheetY + 21);

    // 5 answer rows
    getMarkButtons(l.sheetX, l.sheetY, l.sheetW).forEach((row) => {
      const m = marks[row.i];
      ctx.fillStyle = '#EFE9DC';
      ctx.beginPath();
      ctx.roundRect(l.sheetX + 12, row.y - 17, l.sheetW - 24, 34, 4);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Q${row.i + 1}  生徒:「${paper.studentAnswers[row.i]}」`, l.sheetX + 22, row.y + 0.5);

      // 〇 button
      ctx.fillStyle = m === true ? ENGINE_COLORS.terra : '#FFFDF9';
      ctx.beginPath();
      ctx.roundRect(row.ok.x, row.ok.y, row.ok.w, row.ok.h, 5);
      ctx.fill();
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = m === true ? '#FFFDF9' : ENGINE_COLORS.terra;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('〇', row.ok.x + row.ok.w / 2, row.ok.y + row.ok.h / 2 + 0.5);

      // × button
      ctx.fillStyle = m === false ? ENGINE_COLORS.blue : '#FFFDF9';
      ctx.beginPath();
      ctx.roundRect(row.ng.x, row.ng.y, row.ng.w, row.ng.h, 5);
      ctx.fill();
      ctx.strokeStyle = ENGINE_COLORS.blue;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = m === false ? '#FFFDF9' : ENGINE_COLORS.blue;
      ctx.fillText('×', row.ng.x + row.ng.w / 2, row.ng.y + row.ng.h / 2 + 0.5);
    });

    // Score display box + keypad
    ctx.fillStyle = '#192227';
    ctx.beginPath();
    ctx.roundRect(l.padX, l.sheetY, l.padW, 56, 7);
    ctx.fill();
    ctx.strokeStyle = ENGINE_COLORS.terra;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(247,242,231,0.6)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('合計点', l.padX + 10, l.sheetY + 14);
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${scoreInput || '0'}点`, l.padX + l.padW - 12, l.sheetY + 34);

    getKeypadRects(l.padX, l.padW, h).forEach((k) => {
      const isOk = k.label === '確定';
      const isClr = k.label === 'C';
      ctx.fillStyle = isOk ? ENGINE_COLORS.terra : isClr ? '#5C6773' : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(k.x, k.y, k.w, k.h, 6);
      ctx.fill();
      ctx.fillStyle = isOk || isClr ? '#FFFDF9' : ENGINE_COLORS.ink;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(k.label, k.x + k.w / 2, k.y + k.h / 2 + 0.5);
    });

    if (done) drawStamp(ctx, w / 2, h / 2, '採点完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, GRADING_PAPER_COUNT);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 3. m1_collate (プリント丁合＆ホチキス留め) ────────────────────────────────

export const mountCollateTask: TaskMountFn = (container, _ctx, callbacks) => {
  let completedSets = 0;
  let collectedPages: number[] = [];
  let tappedAlignCount = 0;
  let stapleHoldSec = 0;
  let holdingStaple = false;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const pw = Math.min(82, Math.floor((w - 86) / 4));
    const ph = 94;
    const gap = 12;
    const sx = (w - (pw * 4 + gap * 3)) / 2;
    const piles = [1, 2, 3, 4].map((page, i) => ({
      page,
      x: sx + i * (pw + gap),
      y: 48,
      w: pw,
      h: ph,
    }));
    const deck = { x: w / 2 - 96, y: 174, w: 192, h: Math.min(148, h - 196) };
    const staple = { x: deck.x + 28, y: deck.y + 28, r: 24 };
    return { piles, deck, staple };
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const l = computeLayout(w, h);
      const stage = getCollateStage({ collectedPages, tappedAlignCount, stapleHoldSec });

      if (stage === 'pick_pages') {
        for (const pile of l.piles) {
          if (x >= pile.x && x <= pile.x + pile.w && y >= pile.y && y <= pile.y + pile.h) {
            if (canPickCollatePage(collectedPages.length, pile.page)) {
              collectedPages.push(pile.page);
              callbacks.playSfx('toss', pile.page);
            } else {
              errFlash = 0.45;
              callbacks.playSfx('error');
            }
            return;
          }
        }
      } else if (stage === 'tap_align') {
        if (x >= l.deck.x && x <= l.deck.x + l.deck.w && y >= l.deck.y && y <= l.deck.y + l.deck.h) {
          tappedAlignCount++;
          callbacks.playSfx('toss', 4);
        }
      } else if (stage === 'staple') {
        if (Math.hypot(x - l.staple.x, y - l.staple.y) <= l.staple.r + 16) {
          holdingStaple = true;
          callbacks.playSfx('tick', 2);
        }
      }
    },
    onMove: () => {},
    onUp: () => {
      holdingStaple = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);

    const stage = getCollateStage({ collectedPages, tappedAlignCount, stapleHoldSec });
    if (stage === 'staple' && !done) {
      if (holdingStaple) {
        stapleHoldSec = Math.min(COLLATE_STAPLE_HOLD_SEC, stapleHoldSec + dt);
        if (stapleHoldSec >= COLLATE_STAPLE_HOLD_SEC) {
          completedSets++;
          holdingStaple = false;
          callbacks.playSfx('click_lock');
          callbacks.onStep(completedSets, COLLATE_SETS_REQUIRED);
          if (completedSets >= COLLATE_SETS_REQUIRED) {
            done = true;
            doneTimer = 0.9;
            callbacks.playSfx('complete');
          } else {
            collectedPages = [];
            tappedAlignCount = 0;
            stapleHoldSec = 0;
          }
        }
      } else {
        stapleHoldSec = Math.max(0, stapleHoldSec - dt * 1.4);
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
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);

    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    const hint =
      stage === 'pick_pages'
        ? `① P${collectedPages.length + 1} の山をタップ (${completedSets}/${COLLATE_SETS_REQUIRED}部)`
        : stage === 'tap_align'
        ? `② 束をタップして整える (${tappedAlignCount}/2)`
        : '③ 左上の赤枠へホチキス0.5秒長押し';
    drawChip(ctx, w / 2, 24, errFlash > 0 ? '順番通りに1→2→3→4!' : hint, errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // 1..4 source piles
    l.piles.forEach((pile) => {
      const picked = collectedPages.includes(pile.page);
      const isNext = !picked && pile.page === collectedPages.length + 1 && stage === 'pick_pages';
      ctx.fillStyle = picked ? 'rgba(230,223,211,0.35)' : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(pile.x, pile.y, pile.w, pile.h, 5);
      ctx.fill();
      ctx.strokeStyle = isNext ? ENGINE_COLORS.yellow : picked ? ENGINE_COLORS.sage : '#A89E8E';
      ctx.lineWidth = isNext ? 3 : 1.5;
      ctx.stroke();

      ctx.fillStyle = picked ? 'rgba(38,46,61,0.35)' : ENGINE_COLORS.ink;
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`P${pile.page}`, pile.x + pile.w / 2, pile.y + pile.h / 2);
    });

    // Central collation deck
    const d = l.deck;
    ctx.fillStyle = 'rgba(30,45,39,0.22)';
    ctx.beginPath();
    ctx.roundRect(d.x - 10, d.y - 8, d.w + 20, d.h + 16, 8);
    ctx.fill();

    collectedPages.forEach((p, idx) => {
      const skew = tappedAlignCount >= 2 ? 0 : (idx - 1.5) * (tappedAlignCount === 1 ? 4 : 9);
      ctx.save();
      ctx.translate(d.x + d.w / 2 + skew, d.y + d.h / 2 - idx * 2);
      ctx.rotate(skew * 0.008);
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(-d.w / 2, -d.h / 2, d.w, d.h, 4);
      ctx.fill();
      ctx.strokeStyle = '#9C907D';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(38,46,61,0.2)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`P${p}`, d.w / 2 - 12, d.h / 2 - 14);
      ctx.restore();
    });

    if (stage === 'staple') {
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(l.staple.x, l.staple.y, l.staple.r * (0.9 + pulse * 0.12), 0, Math.PI * 2);
      ctx.stroke();
      if (stapleHoldSec > 0) {
        ctx.strokeStyle = ENGINE_COLORS.sage;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(l.staple.x, l.staple.y, l.staple.r + 4, -Math.PI / 2, -Math.PI / 2 + (stapleHoldSec / COLLATE_STAPLE_HOLD_SEC) * Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('長押し', l.staple.x, l.staple.y);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '丁合完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, COLLATE_SETS_REQUIRED);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 4. m1_desks (斜め机6台のレーザー基準線整列) ────────────────────────────────

interface LiveDesk {
  id: string;
  isPodium: boolean;
  tx: number;
  ty: number;
  x: number;
  y: number;
  angleDeg: number;
  locked: boolean;
}

export const mountDesksAlignTask: TaskMountFn = (container, _ctx, callbacks) => {
  const desks: LiveDesk[] = [];
  let layoutInit = false;
  let selectedIdx: number | null = null;
  let draggingIdx: number | null = null;
  let dragOffX = 0;
  let dragOffY = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, () => {
    layoutInit = false;
  }, 360);
  const { canvas, ctx } = surface;

  function initDesks(w: number, h: number) {
    desks.length = 0;
    const cols = 3;
    const gapX = Math.min(150, (w - 110) / 3);
    const startX = w / 2 - gapX;
    const rowY1 = 162;
    const rowY2 = 262;
    for (let i = 0; i < DESK_ALIGN_COUNT; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const tx = startX + c * gapX;
      const ty = r === 0 ? rowY1 : rowY2;
      const sx = (i % 2 === 0 ? -1 : 1) * (16 + (i % 3) * 6);
      const sy = (i % 2 === 0 ? 1 : -1) * 12;
      desks.push({
        id: `d_${i}`,
        isPodium: false,
        tx,
        ty,
        x: tx + sx,
        y: ty + sy,
        angleDeg: (i % 2 === 0 ? 1 : -1) * (12 + (i % 3) * 4),
        locked: false,
      });
    }
    desks.push({
      id: 'podium',
      isPodium: true,
      tx: w / 2,
      ty: 76,
      x: w / 2 + 116,
      y: 78,
      angleDeg: -12,
      locked: false,
    });
    layoutInit = true;
  }

  function tryLockDesk(d: LiveDesk) {
    if (isDeskAligned(d.x - d.tx, d.y - d.ty, d.angleDeg)) {
      d.x = d.tx;
      d.y = d.ty;
      d.angleDeg = 0;
      d.locked = true;
      selectedIdx = null;
      const lockedCnt = desks.filter((it) => it.locked).length;
      callbacks.playSfx('snap', lockedCnt);
      callbacks.onStep(lockedCnt, desks.length);
      if (lockedCnt === desks.length) {
        done = true;
        doneTimer = 0.9;
        callbacks.playSfx('complete');
      }
    }
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const rotLeft = { x: w / 2 - 122, y: h - 46, w: 72, h: 32 };
      const rotRight = { x: w / 2 + 50, y: h - 46, w: 72, h: 32 };

      if (selectedIdx !== null && !desks[selectedIdx].locked) {
        if (x >= rotLeft.x && x <= rotLeft.x + rotLeft.w && y >= rotLeft.y && y <= rotLeft.y + rotLeft.h) {
          desks[selectedIdx].angleDeg -= 3;
          callbacks.playSfx('rotate', 1);
          tryLockDesk(desks[selectedIdx]);
          return;
        }
        if (x >= rotRight.x && x <= rotRight.x + rotRight.w && y >= rotRight.y && y <= rotRight.y + rotRight.h) {
          desks[selectedIdx].angleDeg += 3;
          callbacks.playSfx('rotate', 2);
          tryLockDesk(desks[selectedIdx]);
          return;
        }
      }

      const regularAllLocked = desks.slice(0, DESK_ALIGN_COUNT).every((d) => d.locked);
      for (let i = desks.length - 1; i >= 0; i--) {
        const d = desks[i];
        if (d.locked) continue;
        if (d.isPodium && !regularAllLocked) continue;
        if (Math.abs(x - d.x) <= (d.isPodium ? 56 : 42) && Math.abs(y - d.y) <= 28) {
          selectedIdx = i;
          draggingIdx = i;
          dragOffX = x - d.x;
          dragOffY = y - d.y;
          callbacks.playSfx('tap');
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (draggingIdx === null) return;
      const d = desks[draggingIdx];
      d.x = x - dragOffX;
      d.y = y - dragOffY;
    },
    onUp: () => {
      if (draggingIdx !== null) {
        tryLockDesk(desks[draggingIdx]);
        draggingIdx = null;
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
    if (!layoutInit) initDesks(w, h);

    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const regularLocked = desks.slice(0, DESK_ALIGN_COUNT).filter((d) => d.locked).length;
    drawChip(
      ctx,
      w / 2,
      22,
      regularLocked < DESK_ALIGN_COUNT
        ? `机を緑レーザー枠へ整列 (${regularLocked}/${DESK_ALIGN_COUNT}) ±6px / ±3°`
        : '最後に教卓を中央マークへ！',
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Green laser reference guides
    ctx.save();
    ctx.strokeStyle = 'rgba(107,163,141,0.52)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    [76, 162, 262].forEach((gy) => {
      ctx.beginPath();
      ctx.moveTo(26, gy);
      ctx.lineTo(w - 26, gy);
      ctx.stroke();
    });
    ctx.restore();

    desks.forEach((d, idx) => {
      const dw = d.isPodium ? 96 : 74;
      const dh = d.isPodium ? 36 : 40;
      const isSelected = selectedIdx === idx;
      const activePodium = d.isPodium && regularLocked === DESK_ALIGN_COUNT;

      // Target laser slot outline
      ctx.save();
      ctx.strokeStyle = d.locked ? ENGINE_COLORS.sage : activePodium ? ENGINE_COLORS.yellow : 'rgba(107,163,141,0.68)';
      ctx.lineWidth = activePodium ? 2.5 : 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(d.tx - dw / 2, d.ty - dh / 2, dw, dh);
      ctx.restore();

      // Desk body
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate((d.angleDeg * Math.PI) / 180);
      ctx.fillStyle = d.locked ? '#83B39E' : d.isPodium ? '#73573E' : '#B79573';
      ctx.beginPath();
      ctx.roundRect(-dw / 2, -dh / 2, dw, dh, 4);
      ctx.fill();
      ctx.strokeStyle = isSelected ? ENGINE_COLORS.yellow : ENGINE_COLORS.woodDark;
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = d.isPodium ? '#F7F2E7' : '#2E2216';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.isPodium ? '教卓' : `机${idx + 1}`, 0, 0.5);
      ctx.restore();
    });

    // Bottom rotation buttons for selected desk
    const rotLeft = { x: w / 2 - 122, y: h - 46, w: 72, h: 32 };
    const rotRight = { x: w / 2 + 50, y: h - 46, w: 72, h: 32 };
    [
      { rc: rotLeft, txt: '-3°', cw: false },
      { rc: rotRight, txt: '+3°', cw: true },
    ].forEach(({ rc, txt, cw }) => {
      ctx.fillStyle = selectedIdx !== null ? '#283B33' : 'rgba(40,59,51,0.4)';
      ctx.beginPath();
      ctx.roundRect(rc.x, rc.y, rc.w, rc.h, 7);
      ctx.fill();
      ctx.strokeStyle = ENGINE_COLORS.yellow;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      drawRotateVectorIcon(ctx, rc.x + 19, rc.y + rc.h / 2, 6, ENGINE_COLORS.yellow, cw);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, rc.x + 32, rc.y + rc.h / 2 + 0.5);
    });
    if (selectedIdx !== null) {
      drawChip(ctx, w / 2, h - 30, `${desks[selectedIdx].angleDeg.toFixed(0)}°`, 'rgba(28,34,38,0.88)', ENGINE_COLORS.cream);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '整列完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, DESK_ALIGN_COUNT + 1);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 5. m1_safe (職員室金庫の3桁ダイヤル開錠) ─────────────────────────────────

export const mountSafeDialTask: TaskMountFn = (container, _ctx, callbacks) => {
  const combo = generateSafeCombo();
  let stepIdx = 0; // 0, 1, 2, then 3 = handle turn
  let angleDeg = 0;
  let holdSec = 0;
  let draggingDial = false;
  let lastAng = 0;
  let lastDir: 'cw' | 'ccw' | null = null;
  let handleDeg = 0;
  let draggingHandle = false;
  let handleStartY = 0;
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
      const dialCx = w / 2;
      const dialCy = h / 2 + 12;
      if (stepIdx < 3) {
        if (Math.hypot(x - dialCx, y - dialCy) <= 98) {
          draggingDial = true;
          lastAng = Math.atan2(y - dialCy, x - dialCx);
          callbacks.playSfx('tick', 1);
        }
      } else {
        const hx = w - 84;
        const hy = h / 2 + 12;
        if (Math.hypot(x - hx, y - hy) <= 64) {
          draggingHandle = true;
          handleStartY = y;
          callbacks.playSfx('tap');
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (draggingDial && stepIdx < 3) {
        const cx = w / 2;
        const cy = h / 2 + 12;
        const a = Math.atan2(y - cy, x - cx);
        let da = a - lastAng;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        lastAng = a;
        if (Math.abs(da) > 0.008) lastDir = da > 0 ? 'cw' : 'ccw';
        angleDeg = (angleDeg + (da * 180) / Math.PI + 360) % 360;
      } else if (draggingHandle && stepIdx >= 3) {
        handleDeg = Math.max(0, Math.min(95, ((y - handleStartY) / 86) * 95));
        if (handleDeg >= 90) {
          done = true;
          doneTimer = 0.9;
          callbacks.onStep(4, 4);
          callbacks.playSfx('click_lock');
          callbacks.playSfx('complete');
        }
      }
    },
    onUp: () => {
      draggingDial = false;
      draggingHandle = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (!done && stepIdx < 3) {
      const target = combo[stepIdx];
      const curTick = ((360 - angleDeg) / 360) * SAFE_TICK_MAX;
      const dirOk = lastDir === null || lastDir === target.dir;
      if (dirOk && isSafeTickAligned(curTick, target.target)) {
        holdSec = Math.min(SAFE_HOLD_SEC, holdSec + dt);
        if (holdSec >= SAFE_HOLD_SEC) {
          stepIdx++;
          holdSec = 0;
          lastDir = null;
          callbacks.playSfx('beep_ok');
          callbacks.onStep(stepIdx, 4);
        }
      } else {
        holdSec = Math.max(0, holdSec - dt * 1.4);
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
    ctx.fillStyle = '#2A343D';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#536270';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    // Sticky note memo
    ctx.save();
    ctx.translate(96, 94);
    ctx.rotate(-0.04);
    ctx.fillStyle = '#F7E397';
    ctx.fillRect(-74, -52, 148, 106);
    ctx.strokeStyle = 'rgba(59,47,29,0.22)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-74, -52, 148, 106);
    ctx.fillStyle = '#3B2F1D';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('金庫メモ', 0, -32);
    combo.forEach((step, idx) => {
      const col = idx < stepIdx ? ENGINE_COLORS.sage : ENGINE_COLORS.ink;
      const ry = -4 + idx * 24;
      drawRotateVectorIcon(ctx, -36, ry, 6.5, col, step.dir === 'cw');
      ctx.fillStyle = col;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${step.dir === 'cw' ? '右' : '左'} ${step.target}`, -20, ry + 0.5);
    });
    ctx.restore();

    // 3 status LEDs above dial
    for (let i = 0; i < 3; i++) {
      drawLed(ctx, w / 2 - 36 + i * 36, 44, 8, i < stepIdx ? 'green' : i === stepIdx ? 'amber' : 'off');
    }

    // Main metal dial
    const cx = w / 2;
    const cy = h / 2 + 12;
    const r = 82;
    ctx.fillStyle = '#182026';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r - 4);
    ctx.lineTo(cx - 8, cy - r - 18);
    ctx.lineTo(cx + 8, cy - r - 18);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.fillStyle = '#4B5B67';
    ctx.beginPath();
    ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92A4B2';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (let i = 0; i < SAFE_TICK_MAX; i++) {
      const a = (i / SAFE_TICK_MAX) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i), Math.cos(a) * (r - 22), Math.sin(a) * (r - 22));
    }
    ctx.restore();

    if (stepIdx < 3 && holdSec > 0) {
      ctx.strokeStyle = ENGINE_COLORS.sage;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 22, -Math.PI / 2, -Math.PI / 2 + (holdSec / SAFE_HOLD_SEC) * Math.PI * 2);
      ctx.stroke();
    }

    // Right brass lever handle
    const hx = w - 84;
    const hy = h / 2 + 12;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = '#1B2226';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate((handleDeg * Math.PI) / 180);
    ctx.fillStyle = stepIdx >= 3 ? ENGINE_COLORS.yellow : '#5A6773';
    ctx.beginPath();
    ctx.roundRect(-8, -8, 62, 16, 6);
    ctx.fill();
    ctx.restore();

    if (stepIdx >= 3 && !done) {
      drawChip(ctx, w / 2, h - 28, '右ハンドルを下へ90°回して開錠！', 'rgba(40,59,51,0.92)', ENGINE_COLORS.yellow);
    }
    if (done) drawStamp(ctx, w / 2, h / 2, '開錠完了', ENGINE_COLORS.sage);

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 4);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};
