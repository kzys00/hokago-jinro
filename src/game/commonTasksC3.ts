import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  ATTENDANCE_ERROR_COUNT,
  canStoreUmbrella,
  computeDownloadRate,
  computeWaveMatch,
  evaluateVendingPress,
  generateAttendancePuzzle,
  getDriftedTargetWave,
  getPosterStage,
  isAttendanceComplete,
  isPosterAligned,
  isUmbrellaTaskComplete,
  POSTER_HOLD_SEC,
  POSTER_PEEL_THRESHOLD_PX,
  POSTER_PIN_COUNT,
  POSTER_POS_TOL_PX,
  POSTER_TILT_TOL_DEG,
  shuffleVendingNumbers,
  UMBRELLA_COLOR_HEX,
  UMBRELLA_SPECS,
  UmbrellaSlotSpec,
  VENDING_BUTTON_COUNT,
  WAVE_MATCH_FAST_THRESHOLD,
} from './commonTasksC3Logic';

// ── Shared micro drawing helpers (matching Batch C-1 & C-2 palette) ──────────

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
      ? 'rgba(107,163,141,0.52)'
      : state === 'amber'
      ? 'rgba(245,206,82,0.52)'
      : state === 'red'
      ? 'rgba(212,101,90,0.48)'
      : 'transparent';
  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.75 + pulse * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#1C2226';
  ctx.beginPath();
  ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (state !== 'off') {
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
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

function drawStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1,
  angle = -0.14
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.fillStyle = 'rgba(247,242,231,0.92)';
  ctx.beginPath();
  ctx.roundRect(-52, -20, 104, 40, 6);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-47, -15, 94, 30, 4);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

// ── 11. cmn_attendance (出席簿＆時間割の誤記3箇所訂正) ─────────────────────────

export const mountAttendanceFixTask: TaskMountFn = (container, _ctx, callbacks) => {
  const puzzle = generateAttendancePuzzle();
  const selectedValues: Record<string, string> = {};
  const wrongMarks = new Set<string>();
  const rowFlash: Record<string, { color: string; t: number; mark?: 'x' | 'ok' }> = {};
  let activeRowId: string | null = null;
  let missCount = 0;
  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();
  let bannerText = '';
  let bannerColor: string = ENGINE_COLORS.terra;
  let bannerTimer = 0;

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const compact = w < 520;
    const pad = compact ? 14 : 22;
    const memoW = compact ? w - pad * 2 : Math.min(208, Math.floor(w * 0.33));
    const memoX = pad;
    const memoY = pad + 26;
    const memoH = compact ? 110 : h - pad * 2 - 36;

    const ledgerX = compact ? pad : memoX + memoW + 18;
    const ledgerY = compact ? memoY + memoH + 12 : pad + 26;
    const ledgerW = compact ? w - pad * 2 : w - ledgerX - pad;
    const ledgerH = compact ? h - ledgerY - pad - 12 : h - pad * 2 - 36;

    const headerH = 28;
    const pickerH = 42;
    const rowCount = puzzle.rows.length;
    const availForRows = ledgerH - headerH - pickerH - 20;
    const rowH = Math.max(22, Math.min(31, Math.floor((availForRows - (rowCount - 1) * 3) / rowCount)));
    const rowStartY = ledgerY + headerH + 6;

    const rowRects = puzzle.rows.map((row, idx) => ({
      row,
      x: ledgerX + 18,
      y: rowStartY + idx * (rowH + 3),
      w: ledgerW - 30,
      h: rowH,
    }));

    const pickerY = Math.min(ledgerY + ledgerH - pickerH - 6, h - pickerH - 12);
    const pickerRect = {
      x: ledgerX + 16,
      y: pickerY,
      w: ledgerW - 28,
      h: pickerH,
    };

    return {
      compact,
      memoRect: { x: memoX, y: memoY, w: memoW, h: memoH },
      ledgerRect: { x: ledgerX, y: ledgerY, w: ledgerW, h: ledgerH },
      rowRects,
      pickerRect,
    };
  }

  function getOptionRects(pickerRect: { x: number; y: number; w: number; h: number }, count: number) {
    const gap = 8;
    const btnW = Math.floor((pickerRect.w - gap * (count - 1) - 16) / count);
    return Array.from({ length: count }, (_, i) => ({
      x: pickerRect.x + 8 + i * (btnW + gap),
      y: pickerRect.y + 8,
      w: btnW,
      h: pickerRect.h - 16,
    }));
  }

  function countStats() {
    let fixed = 0;
    let activeWrong = 0;
    for (const row of puzzle.rows) {
      const val = selectedValues[row.id] ?? row.currentText;
      if (row.hasError && val === row.correctText) fixed++;
      if (!row.hasError && val !== row.correctText) activeWrong++;
      if (row.hasError && selectedValues[row.id] && val !== row.correctText) activeWrong++;
    }
    return { fixed, activeWrong };
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);

      // 1. Check active choice stamp buttons first
      if (activeRowId) {
        const activeRow = puzzle.rows.find((r) => r.id === activeRowId);
        if (activeRow) {
          const optRects = getOptionRects(layout.pickerRect, activeRow.options.length);
          for (let i = 0; i < optRects.length; i++) {
            const rc = optRects[i];
            if (x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h) {
              const choice = activeRow.options[i];
              selectedValues[activeRow.id] = choice;
              if (choice === activeRow.correctText) {
                wrongMarks.delete(activeRow.id);
                rowFlash[activeRow.id] = { color: ENGINE_COLORS.sage, t: 0.7, mark: 'ok' };
                callbacks.playSfx('beep_ok');
                bannerText = activeRow.hasError ? '誤記を訂正！' : '元の記載で正しいです';
                bannerColor = ENGINE_COLORS.sage;
                bannerTimer = 1.1;
                activeRowId = null;
              } else {
                wrongMarks.add(activeRow.id);
                rowFlash[activeRow.id] = { color: ENGINE_COLORS.terra, t: 0.9, mark: 'x' };
                missCount++;
                callbacks.playSfx('error');
                bannerText = '赤ペン誤記！メモを確認';
                bannerColor = ENGINE_COLORS.terra;
                bannerTimer = 1.3;
              }

              const stats = countStats();
              callbacks.onStep(stats.fixed, ATTENDANCE_ERROR_COUNT);

              if (
                isAttendanceComplete({
                  rows: puzzle.rows,
                  selectedValues,
                  activeWrongCount: stats.activeWrong,
                })
              ) {
                done = true;
                doneTimer = 0.95;
                callbacks.playSfx('complete');
              }
              return;
            }
          }
        }
      }

      // 2. Check ledger row click
      for (const rr of layout.rowRects) {
        if (x >= rr.x && x <= rr.x + rr.w && y >= rr.y && y <= rr.y + rr.h) {
          activeRowId = rr.row.id;
          callbacks.playSfx('tap');
          // Subtle visual cue when tapping an already correct row (doesn't lock out)
          if (!rr.row.hasError && !wrongMarks.has(rr.row.id)) {
            rowFlash[rr.row.id] = { color: ENGINE_COLORS.yellow, t: 0.35 };
          }
          return;
        }
      }

      // Clicking outside clears selection
      activeRowId = null;
    },
    onMove: () => {},
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    for (const k of Object.keys(rowFlash)) {
      rowFlash[k].t -= dt;
      if (rowFlash[k].t <= 0) delete rowFlash[k];
    }

    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    const layout = computeLayout(w, h);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
    const stats = countStats();

    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    // Top HUD chips
    drawLed(ctx, 28, 22, 6, done ? 'green' : stats.activeWrong > 0 ? 'red' : 'amber', pulse);
    drawChip(ctx, 118, 22, `誤記訂正 ${stats.fixed}/${ATTENDANCE_ERROR_COUNT}`, 'rgba(40,59,51,0.9)', ENGINE_COLORS.yellow);
    if (stats.activeWrong > 0 || missCount > 0) {
      drawChip(
        ctx,
        w - 86,
        22,
        stats.activeWrong > 0 ? `誤訂正 ${stats.activeWrong}件!` : `赤ペン ${missCount}`,
        stats.activeWrong > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(62,40,36,0.82)',
        '#FFE4DF'
      );
    }

    // Left sticky yellow contact memo ("連絡メモ")
    const m = layout.memoRect;
    ctx.save();
    ctx.translate(m.x + m.w / 2, m.y + m.h / 2);
    ctx.rotate(-0.022);
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#F7E397';
    ctx.beginPath();
    ctx.roundRect(-m.w / 2, -m.h / 2, m.w, m.h, 4);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // Red masking tape on top
    ctx.fillStyle = 'rgba(212,101,90,0.78)';
    ctx.fillRect(-32, -m.h / 2 - 8, 64, 16);

    ctx.fillStyle = '#4A3820';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('連絡メモ（正）', -m.w / 2 + 12, -m.h / 2 + 24);
    ctx.strokeStyle = 'rgba(122,92,46,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-m.w / 2 + 10, -m.h / 2 + 32);
    ctx.lineTo(m.w / 2 - 10, -m.h / 2 + 32);
    ctx.stroke();

    ctx.font = layout.compact ? 'bold 10.5px sans-serif' : 'bold 12px sans-serif';
    ctx.fillStyle = '#2E2518';
    const lineStep = layout.compact ? 14 : 26;
    puzzle.memoLines.forEach((line, idx) => {
      ctx.fillText(line, -m.w / 2 + 12, -m.h / 2 + 52 + idx * lineStep);
    });
    ctx.restore();

    // Right ledger card ("時間割・出席簿")
    const l = layout.ledgerRect;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.32)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.beginPath();
    ctx.roundRect(l.x, l.y, l.w, l.h, 6);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#B8AD9B';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Ledger dark-green header
    ctx.fillStyle = ENGINE_COLORS.board;
    ctx.beginPath();
    ctx.roundRect(l.x, l.y, l.w, 28, [6, 6, 0, 0]);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('時間割・出席簿（誤記3箇所をタップ訂正）', l.x + 18, l.y + 14);

    // Binder punch holes
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#73573E';
      ctx.beginPath();
      ctx.arc(l.x + 8, l.y + 44 + i * ((l.h - 60) / 5), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ledger rows
    layout.rowRects.forEach(({ row, x, y, w: rw, h: rh }) => {
      const val = selectedValues[row.id] ?? row.currentText;
      const isSelected = activeRowId === row.id;
      const isFixed = row.hasError && val === row.correctText;
      const isWrong = wrongMarks.has(row.id);
      const flash = rowFlash[row.id];

      ctx.fillStyle = isSelected
        ? 'rgba(245,206,82,0.34)'
        : isWrong
        ? 'rgba(212,101,90,0.22)'
        : isFixed
        ? 'rgba(107,163,141,0.2)'
        : row.section === 'timetable'
        ? '#EFE9DC'
        : '#F7F2E7';
      ctx.beginPath();
      ctx.roundRect(x, y, rw, rh, 5);
      ctx.fill();

      ctx.strokeStyle = isSelected
        ? '#D9A720'
        : isWrong
        ? ENGINE_COLORS.terra
        : isFixed
        ? ENGINE_COLORS.sage
        : '#D1C7B7';
      ctx.lineWidth = isSelected || isWrong || isFixed ? 2 : 1;
      ctx.stroke();

      // Section pill dot
      ctx.fillStyle = row.section === 'timetable' ? ENGINE_COLORS.blue : '#8E739B';
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 6, 40, rh - 12, 3);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(row.section === 'timetable' ? '時間割' : '出席', x + 26, y + rh / 2 + 0.5);

      // Label
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, x + 56, y + rh / 2 + 0.5);

      // Value
      ctx.fillStyle = isWrong
        ? '#B3372C'
        : isFixed
        ? '#2F6C57'
        : '#1E2528';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val, x + rw - 42, y + rh / 2 + 0.5);

      // Right hanko / red pen badge
      const bx = x + rw - 20;
      const by = y + rh / 2;
      if (isFixed) {
        ctx.strokeStyle = ENGINE_COLORS.sage;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.sage;
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('済', bx, by + 0.5);
      } else if (isWrong || flash?.mark === 'x') {
        ctx.strokeStyle = ENGINE_COLORS.terra;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(bx - 7, by - 7);
        ctx.lineTo(bx + 7, by + 7);
        ctx.moveTo(bx + 7, by - 7);
        ctx.lineTo(bx - 7, by + 7);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(38,46,61,0.22)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('›', bx, by + 0.5);
      }
    });

    // Bottom stamp picker bar when a row is active
    const pr = layout.pickerRect;
    if (activeRowId) {
      const row = puzzle.rows.find((r) => r.id === activeRowId);
      if (row) {
        ctx.fillStyle = 'rgba(30,45,39,0.94)';
        ctx.beginPath();
        ctx.roundRect(pr.x, pr.y, pr.w, pr.h, 8);
        ctx.fill();
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        const optRects = getOptionRects(pr, row.options.length);
        optRects.forEach((rc, i) => {
          const opt = row.options[i];
          const isCurrent = (selectedValues[row.id] ?? row.currentText) === opt;
          ctx.fillStyle = isCurrent ? ENGINE_COLORS.yellow : '#F7F2E7';
          ctx.beginPath();
          ctx.roundRect(rc.x, rc.y, rc.w, rc.h, 6);
          ctx.fill();
          ctx.fillStyle = ENGINE_COLORS.ink;
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(opt, rc.x + rc.w / 2, rc.y + rc.h / 2 + 0.5);
        });
      }
    } else if (!done) {
      drawChip(
        ctx,
        l.x + l.w / 2,
        pr.y + pr.h / 2,
        bannerTimer > 0 ? bannerText : 'メモと違う行をタップして訂正印を選択',
        bannerTimer > 0 ? bannerColor : 'rgba(38,46,61,0.78)',
        '#FFFDF9'
      );
    }

    ctx.restore();

    if (done) {
      drawStamp(ctx, w / 2, h / 2, '訂正完了', ENGINE_COLORS.sage, 1.25);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, ATTENDANCE_ERROR_COUNT);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 12. cmn_vending (自販機1〜10番号順テスト) ─────────────────────────────────

export const mountVendingOrderTask: TaskMountFn = (container, _ctx, callbacks) => {
  const layoutNums = shuffleVendingNumbers(); // layout stays fixed on error reset
  let nextExpected = 1;
  const pressedSet = new Set<number>();
  let errorFlash = 0;
  let shakeTimer = 0;
  let done = false;
  let doneTimer = 0;
  let canY = 0;
  let canVy = 0;
  let canDropped = false;
  let canBounce = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const machW = Math.min(540, w - 32);
    const machH = Math.min(350, h - 22);
    const machX = (w - machW) / 2;
    const machY = (h - machH) / 2;

    const gridPadX = 24;
    const gap = 10;
    const cols = 5;
    const rows = 2;
    const btnW = Math.floor((machW - gridPadX * 2 - gap * (cols - 1)) / cols);
    const btnH = Math.min(82, Math.floor((machH - 156) / rows));
    const gridStartY = machY + 66;

    const buttons = layoutNums.map((num, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return {
        num,
        x: machX + gridPadX + col * (btnW + gap),
        y: gridStartY + row * (btnH + gap),
        w: btnW,
        h: btnH,
      };
    });

    const chute = {
      x: machX + 34,
      y: machY + machH - 68,
      w: machW - 68,
      h: 52,
    };

    return { machX, machY, machW, machH, buttons, chute };
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done || errorFlash > 0.15) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);
      for (const btn of layout.buttons) {
        if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
          const res = evaluateVendingPress(nextExpected, btn.num);
          if (res.ok) {
            pressedSet.add(btn.num);
            nextExpected = res.nextExpected;
            callbacks.playSfx('scale_note', res.noteIndex);
            callbacks.onStep(pressedSet.size, VENDING_BUTTON_COUNT);
            if (res.completed) {
              done = true;
              doneTimer = 1.25;
              canY = layout.machY + 40;
              canVy = 80;
              callbacks.playSfx('can_drop');
              callbacks.playSfx('complete');
            }
          } else {
            errorFlash = 0.45;
            shakeTimer = 0.35;
            nextExpected = 1;
            pressedSet.clear();
            callbacks.playSfx('error');
            callbacks.onStep(0, VENDING_BUTTON_COUNT);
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
    elapsed += dt;
    if (errorFlash > 0) errorFlash = Math.max(0, errorFlash - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    const { width: w, height: h } = surface.getSize();
    const layout = computeLayout(w, h);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);

    if (done) {
      canVy += 980 * dt;
      canY += canVy * dt;
      const floorY = layout.chute.y + layout.chute.h - 24;
      if (canY >= floorY) {
        canY = floorY;
        if (!canDropped) {
          canDropped = true;
          canVy = -200;
        } else if (Math.abs(canVy) > 45) {
          canVy = -canVy * 0.35;
          canBounce++;
        } else {
          canVy = 0;
        }
      }
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const sx = shakeTimer > 0 ? Math.sin(elapsed * 75) * 6 * (shakeTimer / 0.35) : 0;
    ctx.save();
    ctx.translate(sx, 0);

    // Vending chassis
    ctx.fillStyle = '#25323D';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.roundRect(layout.machX, layout.machY, layout.machW, layout.machH, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#6D7E8A';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top fluorescent display bar
    ctx.fillStyle = '#151E24';
    ctx.beginPath();
    ctx.roundRect(layout.machX + 22, layout.machY + 14, layout.machW - 44, 38, 6);
    ctx.fill();
    ctx.strokeStyle = '#3B4D59';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawLed(
      ctx,
      layout.machX + 42,
      layout.machY + 33,
      6,
      errorFlash > 0 ? 'red' : done ? 'green' : 'amber',
      pulse
    );

    ctx.fillStyle = errorFlash > 0 ? '#FF9D94' : done ? '#8EF0C6' : ENGINE_COLORS.yellow;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      errorFlash > 0 ? 'RESET -> 1' : done ? 'DISPENSED! OK' : `NEXT: ${nextExpected} / 10`,
      layout.machX + 60,
      layout.machY + 33.5
    );

    // 10 miniature sequence lamps
    const lampStartX = layout.machX + layout.machW - 186;
    for (let i = 0; i < VENDING_BUTTON_COUNT; i++) {
      const lit = i + 1 <= pressedSet.size;
      ctx.fillStyle = errorFlash > 0 ? ENGINE_COLORS.terra : lit ? ENGINE_COLORS.sage : '#2F3D46';
      ctx.beginPath();
      ctx.roundRect(lampStartX + i * 15, layout.machY + 26, 10, 14, 2);
      ctx.fill();
    }

    // 5x2 drink buttons (color-coded tops + clear number)
    const canAccents = ['#5B82A6', '#6BA38D', '#D4655A', '#E5B94E', '#8E739B'];
    layout.buttons.forEach((btn, idx) => {
      const isLit = pressedSet.has(btn.num);
      const isErr = errorFlash > 0;
      const fill = isErr
        ? '#B8443B'
        : isLit
        ? ENGINE_COLORS.sage
        : '#E6DFD3';
      const topStrip = isErr
        ? '#E37D72'
        : isLit
        ? '#8ED1B6'
        : canAccents[(btn.num - 1) % canAccents.length];

      ctx.save();
      ctx.shadowColor = isLit ? 'rgba(107,163,141,0.55)' : 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = isLit ? 12 : 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 8);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      // Drink-cap strip at top of button
      ctx.fillStyle = topStrip;
      ctx.beginPath();
      ctx.roundRect(btn.x + 4, btn.y + 4, btn.w - 8, 12, [5, 5, 2, 2]);
      ctx.fill();

      // Subtle rim
      ctx.strokeStyle = isLit ? '#E0FFF2' : '#73573E';
      ctx.lineWidth = isLit ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 8);
      ctx.stroke();

      // Big crisp number
      ctx.fillStyle = isErr || isLit ? '#FFFDF9' : ENGINE_COLORS.ink;
      ctx.font = `bold ${Math.min(30, Math.floor(btn.h * 0.44))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(btn.num), btn.x + btn.w / 2, btn.y + btn.h / 2 + 5);

      // Tiny LED bar under number
      ctx.fillStyle = isErr ? '#FFDAD4' : isLit ? '#F5CE52' : 'rgba(38,46,61,0.18)';
      ctx.beginPath();
      ctx.roundRect(btn.x + btn.w * 0.25, btn.y + btn.h - 11, btn.w * 0.5, 4, 2);
      ctx.fill();

      // Hint dot for button 1 when just started
      if (nextExpected === 1 && !done && idx >= 0 && btn.num === 1 && errorFlash <= 0) {
        ctx.strokeStyle = `rgba(245,206,82,${0.4 + 0.55 * pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(btn.x - 2, btn.y - 2, btn.w + 4, btn.h + 4, 10);
        ctx.stroke();
      }
      ctx.restore();
    });

    // Bottom pickup chute
    ctx.fillStyle = '#0F161B';
    ctx.beginPath();
    ctx.roundRect(layout.chute.x, layout.chute.y, layout.chute.w, layout.chute.h, 8);
    ctx.fill();
    ctx.strokeStyle = '#4B5D69';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Pickup flap text
    if (!done) {
      ctx.fillStyle = 'rgba(230,223,211,0.34)';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('とりだし口（PUSH）', layout.chute.x + layout.chute.w / 2, layout.chute.y + layout.chute.h / 2);
    }

    // Falling soda/tea can animation upon completing 10
    if (done) {
      const cx = layout.chute.x + layout.chute.w / 2;
      ctx.save();
      ctx.translate(cx, canY);
      ctx.rotate(canDropped ? 0.12 + canBounce * 0.04 : 0.35);
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(-24, -15, 48, 30, 6);
      ctx.fill();
      ctx.fillStyle = '#DCE3E8';
      ctx.fillRect(-24, -15, 6, 30);
      ctx.fillRect(18, -15, 6, 30);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.fillRect(-10, -15, 20, 30);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('茶', 0, 1);
      ctx.restore();

      drawStamp(ctx, w / 2, layout.machY + layout.machH * 0.45, '完了！', ENGINE_COLORS.sage, 1.2);
    }

    ctx.restore();
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, VENDING_BUTTON_COUNT);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 13. cmn_download (校内データ波形転送) ────────────────────────────────────

export const mountDataWaveDownloadTask: TaskMountFn = (container, _ctx, callbacks) => {
  const driftSeed = Math.floor(Math.random() * 6) + 1;
  const baseTarget = {
    freq: 2.0 + Math.random() * 1.4,
    amp: 0.42 + Math.random() * 0.28,
  };
  let freq = 3.9 - (baseTarget.freq - 2.0) * 0.6;
  freq = Math.max(1.5, Math.min(4.5, freq));
  let amp = baseTarget.amp > 0.56 ? 0.3 : 0.8;

  let progress = 0; // 0..1
  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let lastPing = 0;
  let lastStepPct = -1;
  let draggingDial: 'freq' | 'amp' | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartVal = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const padX = Math.max(18, Math.min(40, w * 0.05));
    const monX = padX;
    const monY = 20;
    const monW = w - padX * 2;
    const monH = Math.min(186, Math.max(136, h * 0.46));

    const barY = monY + monH + 18;
    const barH = 22;

    const dialY = Math.min(h - 62, barY + barH + 74);
    const dialR = Math.min(36, Math.max(26, (h - barY - barH) * 0.28));
    const freqDial = { x: w * 0.32, y: dialY, r: dialR };
    const ampDial = { x: w * 0.68, y: dialY, r: dialR };

    return {
      mon: { x: monX, y: monY, w: monW, h: monH },
      bar: { x: monX, y: barY, w: monW, h: barH },
      freqDial,
      ampDial,
    };
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);
      if (Math.hypot(x - layout.freqDial.x, y - layout.freqDial.y) <= layout.freqDial.r + 22) {
        draggingDial = 'freq';
        dragStartX = x;
        dragStartY = y;
        dragStartVal = freq;
        callbacks.playSfx('tick', 2);
        return;
      }
      if (Math.hypot(x - layout.ampDial.x, y - layout.ampDial.y) <= layout.ampDial.r + 22) {
        draggingDial = 'amp';
        dragStartX = x;
        dragStartY = y;
        dragStartVal = amp;
        callbacks.playSfx('tick', 5);
      }
    },
    onMove: (x, y) => {
      if (!draggingDial || done) return;
      // Combining horizontal & vertical drag makes knobs effortless on desktop + mobile
      const delta = (x - dragStartX) * 0.011 - (y - dragStartY) * 0.011;
      if (draggingDial === 'freq') {
        freq = Math.max(1.5, Math.min(4.5, dragStartVal + delta * 1.4));
      } else {
        amp = Math.max(0.24, Math.min(0.9, dragStartVal + delta * 0.36));
      }
    },
    onUp: () => {
      draggingDial = null;
    },
  });

  function drawDial(
    cx: number,
    cy: number,
    r: number,
    norm: number,
    label: string,
    valText: string,
    active: boolean,
    good: boolean
  ) {
    ctx.save();
    // Outer arc gauge
    const startA = Math.PI * 0.78;
    const endA = Math.PI * 2.22;
    const curA = startA + (endA - startA) * Math.max(0, Math.min(1, norm));

    ctx.strokeStyle = 'rgba(247,242,231,0.16)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 9, startA, endA);
    ctx.stroke();

    ctx.strokeStyle = good ? ENGINE_COLORS.sage : active ? ENGINE_COLORS.yellow : '#C8B06B';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 9, startA, curA);
    ctx.stroke();

    // Metal knob body
    ctx.fillStyle = active ? '#3E4B56' : '#2E3840';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = good ? ENGINE_COLORS.sage : active ? ENGINE_COLORS.yellow : '#7C8A94';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Pointer notch
    ctx.strokeStyle = ENGINE_COLORS.yellow;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(curA) * (r * 0.35), cy + Math.sin(curA) * (r * 0.35));
    ctx.lineTo(cx + Math.cos(curA) * (r * 0.85), cy + Math.sin(curA) * (r * 0.85));
    ctx.stroke();

    // Label below
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, cx, cy + r + 18);

    ctx.fillStyle = good ? '#9EE6C8' : ENGINE_COLORS.yellow;
    ctx.font = 'bold 10.5px monospace';
    ctx.fillText(valText, cx, cy - 6);
    ctx.restore();
  }

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;

    const target = getDriftedTargetWave(baseTarget, progress, driftSeed);
    const match = computeWaveMatch({ freq, amp }, target);
    const rate = computeDownloadRate(match);

    if (!done) {
      progress = Math.min(1, progress + rate * dt);
      const pctStep = Math.floor(progress * 10);
      if (pctStep !== lastStepPct) {
        lastStepPct = pctStep;
        callbacks.onStep(pctStep, 10);
      }
      if (elapsed - lastPing >= 0.28) {
        lastPing = elapsed;
        callbacks.playSfx('wave_ping', match);
      }
      if (progress >= 1) {
        done = true;
        doneTimer = 1.0;
        callbacks.onStep(10, 10);
        callbacks.playSfx('complete');
      }
    } else {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    const layout = computeLayout(w, h);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6);
    const goodMatch = match >= WAVE_MATCH_FAST_THRESHOLD;

    // Dark brushed monitor frame
    ctx.fillStyle = '#243038';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Green CRT monitor
    const m = layout.mon;
    ctx.save();
    ctx.fillStyle = '#132620';
    ctx.beginPath();
    ctx.roundRect(m.x, m.y, m.w, m.h, 8);
    ctx.fill();
    ctx.strokeStyle = goodMatch ? ENGINE_COLORS.sage : '#455F56';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Subtle oscilloscope grid
    ctx.strokeStyle = 'rgba(107,163,141,0.18)';
    ctx.lineWidth = 1;
    for (let gx = m.x + 28; gx < m.x + m.w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, m.y + 4);
      ctx.lineTo(gx, m.y + m.h - 4);
      ctx.stroke();
    }
    for (let gy = m.y + 24; gy < m.y + m.h; gy += 28) {
      ctx.beginPath();
      ctx.moveTo(m.x + 4, gy);
      ctx.lineTo(m.x + m.w - 4, gy);
      ctx.stroke();
    }

    // Center baseline
    const midY = m.y + m.h / 2;
    const maxAmpPx = m.h * 0.4;
    ctx.strokeStyle = 'rgba(138,232,195,0.28)';
    ctx.beginPath();
    ctx.moveTo(m.x + 8, midY);
    ctx.lineTo(m.x + m.w - 8, midY);
    ctx.stroke();

    // Target dashed green wave
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(m.x + 4, m.y + 4, m.w - 8, m.h - 8, 6);
    ctx.clip();

    ctx.strokeStyle = 'rgba(138,232,195,0.88)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      const px = m.x + 8 + u * (m.w - 16);
      const py = midY - Math.sin(u * Math.PI * 2 * target.freq + elapsed * 2.2) * (target.amp * maxAmpPx);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Player solid yellow wave (with slight noise jitter when misaligned)
    const jitter = (1 - match) * 4.5;
    ctx.strokeStyle = goodMatch ? '#7EF2BD' : ENGINE_COLORS.yellow;
    ctx.lineWidth = goodMatch ? 4 : 3;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      const px = m.x + 8 + u * (m.w - 16);
      const noise = jitter > 0.3 ? Math.sin(i * 19 + elapsed * 42) * jitter : 0;
      const py = midY - Math.sin(u * Math.PI * 2 * freq + elapsed * 2.2) * (amp * maxAmpPx) + noise;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Monitor corner HUD labels
    drawLed(ctx, m.x + 18, m.y + 18, 5.5, done ? 'green' : goodMatch ? 'green' : 'amber', pulse);
    ctx.fillStyle = '#A8EAD0';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      progress > 0.32 && progress < 0.78 ? 'DRIFT DETECTED' : 'SIGNAL MONITOR',
      m.x + 30,
      m.y + 18
    );

    ctx.fillStyle = goodMatch ? '#8EF0C6' : ENGINE_COLORS.yellow;
    ctx.textAlign = 'right';
    ctx.fillText(`一致 ${Math.round(match * 100)}%`, m.x + m.w - 12, m.y + 18);
    ctx.restore();

    // Transfer progress bar
    const b = layout.bar;
    ctx.fillStyle = '#141C21';
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 6);
    ctx.fill();
    ctx.strokeStyle = '#4B5D69';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const fillW = Math.max(0, (b.w - 4) * progress);
    if (fillW > 2) {
      ctx.fillStyle = goodMatch || done ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.roundRect(b.x + 2, b.y + 2, fillW, b.h - 4, 4);
      ctx.fill();
    }

    ctx.fillStyle = progress > 0.52 ? '#16211C' : ENGINE_COLORS.cream;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pct = Math.round(progress * 100);
    const speedLabel = goodMatch ? '高速' : match > 0.5 ? '通常' : '低速';
    ctx.fillText(`データ転送 ${pct}%（${speedLabel}）`, b.x + b.w / 2, b.y + b.h / 2 + 0.5);

    // Rotary dials
    drawDial(
      layout.freqDial.x,
      layout.freqDial.y,
      layout.freqDial.r,
      (freq - 1.5) / 3.0,
      '周波数（左右ドラッグ）',
      freq.toFixed(1),
      draggingDial === 'freq',
      Math.abs(freq - target.freq) < 0.25
    );
    drawDial(
      layout.ampDial.x,
      layout.ampDial.y,
      layout.ampDial.r,
      (amp - 0.24) / 0.66,
      '振幅（左右ドラッグ）',
      `${Math.round(amp * 100)}%`,
      draggingDial === 'amp',
      Math.abs(amp - target.amp) < 0.07
    );

    if (done) {
      drawStamp(ctx, w / 2, m.y + m.h / 2, '送信完了', ENGINE_COLORS.sage, 1.25);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 10);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 14. cmn_poster (掲示ポスター張り替え＆四隅画鋲) ──────────────────────────

export const mountPosterSwapTask: TaskMountFn = (container, _ctx, callbacks) => {
  const oldPinsRemoved = [false, false, false, false];
  const oldPinPop: Array<{ x: number; y: number; vx: number; vy: number; rot: number; active: boolean }> = [
    { x: 0, y: 0, vx: 0, vy: 0, rot: 0, active: false },
    { x: 0, y: 0, vx: 0, vy: 0, rot: 0, active: false },
    { x: 0, y: 0, vx: 0, vy: 0, rot: 0, active: false },
    { x: 0, y: 0, vx: 0, vy: 0, rot: 0, active: false },
  ];
  let oldPosterOffsetY = 0;
  let oldPosterPeeled = false;
  let draggingOld = false;
  let oldDragStartY = 0;

  let newPosterOffsetX = 0;
  let newPosterOffsetY = -12;
  let newPosterAngleDeg = Math.random() < 0.5 ? -13 : 13;
  let newPosterAligned = false;
  let draggingNew = false;
  let newDragOffsetX = 0;
  let newDragOffsetY = 0;
  let draggingTiltSlider = false;

  const newPinsLocked = [false, false, false, false];
  const newPinHold = [0, 0, 0, 0];
  let holdingPinIdx: number | null = null;

  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let lastStageKey = '';
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const pw = Math.min(264, Math.max(196, Math.floor(w * 0.44)));
    const ph = Math.min(260, Math.max(192, Math.floor(h * 0.65)));
    const px = (w - pw) / 2;
    const py = Math.max(38, (h - ph) / 2 - 14);
    const pinInset = 18;
    const corners = [
      { x: px + pinInset, y: py + pinInset },
      { x: px + pw - pinInset, y: py + pinInset },
      { x: px + pinInset, y: py + ph - pinInset },
      { x: px + pw - pinInset, y: py + ph - pinInset },
    ];
    const slider = {
      x: px - 12,
      y: py + ph + 28,
      w: pw + 24,
      h: 22,
    };
    return { pw, ph, px, py, corners, slider };
  }

  function updateProgress() {
    const oldCnt = oldPinsRemoved.filter(Boolean).length;
    const newCnt = newPinsLocked.filter(Boolean).length;
    const step = oldCnt + (oldPosterPeeled ? 1 : 0) + (newPosterAligned ? 1 : 0) + newCnt;
    callbacks.onStep(step, 10);
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);
      const stage = getPosterStage({ oldPinsRemoved, oldPosterPeeled, newPosterAligned, newPinsLocked });

      if (stage === 'remove_old_pins') {
        for (let i = 0; i < POSTER_PIN_COUNT; i++) {
          if (oldPinsRemoved[i]) continue;
          const c = layout.corners[i];
          if (Math.hypot(x - c.x, y - c.y) <= 26) {
            oldPinsRemoved[i] = true;
            oldPinPop[i] = {
              x: c.x,
              y: c.y,
              vx: (i % 2 === 0 ? -1 : 1) * (90 + Math.random() * 50),
              vy: -170 - Math.random() * 50,
              rot: 0,
              active: true,
            };
            callbacks.playSfx('pin_pop');
            updateProgress();
            return;
          }
        }
        return;
      }

      if (stage === 'peel_old') {
        if (
          x >= layout.px &&
          x <= layout.px + layout.pw &&
          y >= layout.py + oldPosterOffsetY &&
          y <= layout.py + oldPosterOffsetY + layout.ph
        ) {
          draggingOld = true;
          oldDragStartY = y - oldPosterOffsetY;
          callbacks.playSfx('tap');
        }
        return;
      }

      if (stage === 'align_new') {
        // Tilt slider bar
        const s = layout.slider;
        if (x >= s.x - 12 && x <= s.x + s.w + 12 && y >= s.y - 14 && y <= s.y + s.h + 14) {
          draggingTiltSlider = true;
          const u = Math.max(0, Math.min(1, (x - s.x) / s.w));
          newPosterAngleDeg = (u - 0.5) * 40;
          callbacks.playSfx('tick', 3);
          return;
        }
        // Poster drag body
        const cx = layout.px + layout.pw / 2 + newPosterOffsetX;
        const cy = layout.py + layout.ph / 2 + newPosterOffsetY;
        if (Math.abs(x - cx) <= layout.pw * 0.55 && Math.abs(y - cy) <= layout.ph * 0.55) {
          draggingNew = true;
          newDragOffsetX = x - newPosterOffsetX;
          newDragOffsetY = y - newPosterOffsetY;
          callbacks.playSfx('tap');
        }
        return;
      }

      if (stage === 'pin_new') {
        for (let i = 0; i < POSTER_PIN_COUNT; i++) {
          if (newPinsLocked[i]) continue;
          const c = layout.corners[i];
          if (Math.hypot(x - c.x, y - c.y) <= 28) {
            holdingPinIdx = i;
            callbacks.playSfx('tick', i);
            return;
          }
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);

      if (draggingOld) {
        oldPosterOffsetY = Math.max(0, y - oldDragStartY);
        if (oldPosterOffsetY >= POSTER_PEEL_THRESHOLD_PX) {
          oldPosterPeeled = true;
          draggingOld = false;
          callbacks.playSfx('paper_rip');
          newPosterOffsetX = Math.random() < 0.5 ? -36 : 36;
          newPosterOffsetY = 12;
          updateProgress();
        }
        return;
      }

      if (draggingTiltSlider) {
        const s = layout.slider;
        const u = Math.max(0, Math.min(1, (x - s.x) / s.w));
        newPosterAngleDeg = (u - 0.5) * 40;
        return;
      }

      if (draggingNew) {
        newPosterOffsetX = Math.max(-140, Math.min(140, x - newDragOffsetX));
        newPosterOffsetY = Math.max(-70, Math.min(70, y - newDragOffsetY));
      }
    },
    onUp: () => {
      draggingOld = false;
      draggingNew = false;
      draggingTiltSlider = false;
      holdingPinIdx = null;

      if (!newPosterAligned && oldPosterPeeled) {
        if (isPosterAligned(newPosterOffsetX, newPosterOffsetY, newPosterAngleDeg, POSTER_POS_TOL_PX, POSTER_TILT_TOL_DEG)) {
          newPosterOffsetX = 0;
          newPosterOffsetY = 0;
          newPosterAngleDeg = 0;
          newPosterAligned = true;
          callbacks.playSfx('snap', 2);
          updateProgress();
        }
      }
    },
  });

  function drawThumbtack(x: number, y: number, color: string, pressed = false) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, pressed ? 7 : 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, pressed ? 7.5 : 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(x - 2.5, y - 2.5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;

    // Pop animation for removed old pins
    for (const p of oldPinPop) {
      if (!p.active) continue;
      p.vy += 680 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += 7 * dt;
      if (p.y > 600) p.active = false;
    }

    // Long-press hold timer for new corner pins (0.4s each)
    const stage = getPosterStage({ oldPinsRemoved, oldPosterPeeled, newPosterAligned, newPinsLocked });
    if (stage !== lastStageKey) {
      lastStageKey = stage;
    }

    if (stage === 'pin_new') {
      for (let i = 0; i < POSTER_PIN_COUNT; i++) {
        if (newPinsLocked[i]) continue;
        if (holdingPinIdx === i) {
          newPinHold[i] = Math.min(POSTER_HOLD_SEC, newPinHold[i] + dt);
          if (newPinHold[i] >= POSTER_HOLD_SEC) {
            newPinsLocked[i] = true;
            holdingPinIdx = null;
            callbacks.playSfx('click_lock');
            updateProgress();
            if (newPinsLocked.every(Boolean)) {
              done = true;
              doneTimer = 0.95;
              callbacks.playSfx('complete');
            }
          }
        } else {
          newPinHold[i] = Math.max(0, newPinHold[i] - dt * 1.4);
        }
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
    const layout = computeLayout(w, h);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);

    // Cork noticeboard backdrop
    ctx.fillStyle = '#B89268';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(115,87,62,0.16)';
    for (let i = 0; i < 60; i++) {
      const gx = ((i * 73) % w);
      const gy = ((i * 41) % h);
      ctx.fillRect(gx, gy, 3, 2);
    }
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    // Guide header chip
    const hintText =
      stage === 'remove_old_pins'
        ? '① 古い画鋲4本をタップして抜く'
        : stage === 'peel_old'
        ? '② 古いポスターを下へ剥がす'
        : stage === 'align_new'
        ? '③ 枠へ移動＆水平（±2°）に合わせる'
        : stage === 'pin_new'
        ? '④ 四隅の画鋲を各0.4秒長押し固定'
        : '掲示完了！';
    drawChip(ctx, w / 2, 22, hintText, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // Target dashed frame
    ctx.save();
    ctx.strokeStyle =
      stage === 'align_new' && isPosterAligned(newPosterOffsetX, newPosterOffsetY, newPosterAngleDeg)
        ? '#7EF2BD'
        : 'rgba(247,242,231,0.72)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(layout.px, layout.py, layout.pw, layout.ph);
    ctx.restore();

    // Old poster (stages 1 & 2)
    if (!oldPosterPeeled) {
      ctx.save();
      const oy = layout.py + oldPosterOffsetY;
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = '#D9D0BE';
      ctx.beginPath();
      ctx.roundRect(layout.px, oy, layout.pw, layout.ph, 3);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#9C907D';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#736B5E';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('昨年度 文化祭', layout.px + layout.pw / 2, oy + 62);
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('終了しました', layout.px + layout.pw / 2, oy + layout.ph / 2);
      ctx.font = '11px sans-serif';
      ctx.fillText('（掲示期限切れ）', layout.px + layout.pw / 2, oy + layout.ph - 52);

      // Subtle peeled curl on top corners when pins removed
      if (stage === 'peel_old') {
        drawArrow(
          ctx,
          layout.px + layout.pw / 2,
          oy + 40,
          layout.px + layout.pw / 2,
          oy + layout.ph - 26,
          ENGINE_COLORS.yellow,
          5,
          pulse
        );
      }
      ctx.restore();

      // Remaining old thumbtacks
      for (let i = 0; i < POSTER_PIN_COUNT; i++) {
        if (oldPinsRemoved[i]) continue;
        const c = layout.corners[i];
        ctx.strokeStyle = `rgba(245,206,82,${0.45 + 0.5 * pulse})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 14 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        drawThumbtack(c.x, c.y, ENGINE_COLORS.terra);
      }
    }

    // Popping pin physics sprites
    for (const p of oldPinPop) {
      if (!p.active) continue;
      drawThumbtack(p.x, p.y, ENGINE_COLORS.terra);
    }

    // New poster (stages 3, 4, done)
    if (oldPosterPeeled) {
      const cx = layout.px + layout.pw / 2 + newPosterOffsetX;
      const cy = layout.py + layout.ph / 2 + newPosterOffsetY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((newPosterAngleDeg * Math.PI) / 180);
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = '#FBF7EE';
      ctx.beginPath();
      ctx.roundRect(-layout.pw / 2, -layout.ph / 2, layout.pw, layout.ph, 3);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = newPosterAligned ? ENGINE_COLORS.sage : ENGINE_COLORS.blue;
      ctx.lineWidth = newPosterAligned ? 3 : 2;
      ctx.stroke();

      // Poster artwork (school festival banner)
      ctx.fillStyle = ENGINE_COLORS.board;
      ctx.fillRect(-layout.pw / 2 + 12, -layout.ph / 2 + 16, layout.pw - 24, 48);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('放課後 文化祭', 0, -layout.ph / 2 + 40);

      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.arc(0, 6, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('開催案内', 0, 6);

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('16:00〜 中庭時計広場', 0, layout.ph / 2 - 40);
      ctx.restore();

      // Stage 3 tilt slider
      if (stage === 'align_new') {
        const s = layout.slider;
        const angleOk = Math.abs(newPosterAngleDeg) <= POSTER_TILT_TOL_DEG;
        ctx.fillStyle = 'rgba(28,34,38,0.86)';
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, 11);
        ctx.fill();
        // Green center ±2° safe band
        const safeW = (POSTER_TILT_TOL_DEG * 2 / 40) * s.w;
        ctx.fillStyle = 'rgba(107,163,141,0.55)';
        ctx.fillRect(s.x + s.w / 2 - safeW / 2, s.y + 3, safeW, s.h - 6);

        const knobU = (newPosterAngleDeg + 20) / 40;
        const kx = s.x + knobU * s.w;
        ctx.fillStyle = angleOk ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(kx, s.y + s.h / 2, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1E2528';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = angleOk ? '#8EF0C6' : ENGINE_COLORS.cream;
        ctx.font = 'bold 10.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          `水平角 ${newPosterAngleDeg >= 0 ? '+' : ''}${newPosterAngleDeg.toFixed(1)}°`,
          s.x + s.w / 2,
          s.y + s.h + 15
        );
      }

      // Stage 4 corner long-press thumbtacks
      if (stage === 'pin_new' || done) {
        for (let i = 0; i < POSTER_PIN_COUNT; i++) {
          const c = layout.corners[i];
          if (newPinsLocked[i]) {
            drawThumbtack(c.x, c.y, ENGINE_COLORS.sage, true);
          } else {
            const pct = newPinHold[i] / POSTER_HOLD_SEC;
            ctx.fillStyle = 'rgba(245,206,82,0.22)';
            ctx.beginPath();
            ctx.arc(c.x, c.y, 16 + pulse * 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(245,206,82,0.75)';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(c.x, c.y, 15, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);

            if (pct > 0) {
              ctx.strokeStyle = ENGINE_COLORS.sage;
              ctx.lineWidth = 4;
              ctx.beginPath();
              ctx.arc(c.x, c.y, 17, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
              ctx.stroke();
            }
          }
        }
      }
    }

    if (done) {
      drawStamp(ctx, w / 2, h / 2, '掲示完了', ENGINE_COLORS.sage, 1.25);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 10);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 15. cmn_umbrella (傘立て整理：色・長さ分類＆向き揃え) ───────────────────────

interface LiveUmbrella {
  spec: (typeof UMBRELLA_SPECS)[number];
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  flipped: boolean;
  visualRot: number; // animated radians toward flipped ? PI : 0
  storedSlotId: string | null;
}

export const mountUmbrellaSortTask: TaskMountFn = (container, _ctx, callbacks) => {
  const umbrellas: LiveUmbrella[] = UMBRELLA_SPECS.map((spec) => ({
    spec,
    homeX: 0,
    homeY: 0,
    x: 0,
    y: 0,
    flipped: spec.initialFlipped,
    visualRot: spec.initialFlipped ? Math.PI : 0,
    storedSlotId: null,
  }));

  const slots: UmbrellaSlotSpec[] = [
    { id: 'slot_fold', kind: 'folding', label: '折りたたみ（上段トレイ）' },
    { id: 'slot_blue', kind: 'long', color: 'blue', label: '青' },
    { id: 'slot_terra', kind: 'long', color: 'terra', label: '赤' },
    { id: 'slot_sage', kind: 'long', color: 'sage', label: '緑' },
  ];

  let layoutReady = false;
  let selectedId: string | null = null;
  let draggingId: string | null = null;
  let downX = 0;
  let downY = 0;
  let movedFar = false;
  let rejectMsg = '';
  let rejectTimer = 0;
  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const surface = createDprCanvasSurface(container, () => {
    layoutReady = false;
  }, 360);
  const { canvas, ctx } = surface;

  function computeLayout(w: number, h: number) {
    const pad = 16;
    const rackX = Math.floor(w * 0.48);
    const rackW = w - rackX - pad;

    const foldRect = {
      id: 'slot_fold',
      x: rackX,
      y: 44,
      w: rackW,
      h: 76,
    };

    const longGap = 10;
    const longW = Math.floor((rackW - longGap * 2) / 3);
    const longY = foldRect.y + foldRect.h + 18;
    const longH = Math.max(150, h - longY - 56);

    const slotRects = [
      { spec: slots[0], ...foldRect },
      { spec: slots[1], x: rackX, y: longY, w: longW, h: longH },
      { spec: slots[2], x: rackX + longW + longGap, y: longY, w: longW, h: longH },
      { spec: slots[3], x: rackX + (longW + longGap) * 2, y: longY, w: longW, h: longH },
    ];

    const pileRect = {
      x: pad,
      y: 44,
      w: rackX - pad - 18,
      h: h - 106,
    };

    const rotateBtn = {
      x: pad,
      y: h - 48,
      w: Math.min(200, pileRect.w),
      h: 34,
    };

    return { slotRects, pileRect, rotateBtn };
  }

  function initHomePositions(w: number, h: number) {
    const { pileRect } = computeLayout(w, h);
    const cols = 4;
    const rows = 2;
    const cellW = pileRect.w / cols;
    const cellH = pileRect.h / rows;
    umbrellas.forEach((u, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      u.homeX = pileRect.x + cellW * (c + 0.5);
      u.homeY = pileRect.y + cellH * (r + 0.5);
      if (!u.storedSlotId) {
        u.x = u.homeX;
        u.y = u.homeY;
      }
    });
    layoutReady = true;
  }

  function flipUmbrella(id: string | null) {
    if (!id) return;
    const u = umbrellas.find((item) => item.spec.id === id);
    if (!u || u.storedSlotId) return;
    u.flipped = !u.flipped;
    callbacks.playSfx('rotate', u.flipped ? 1 : 3);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (done) return;
    if (e.key === 'r' || e.key === 'R') {
      flipUmbrella(selectedId ?? umbrellas.find((u) => !u.storedSlotId && u.flipped)?.spec.id ?? null);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);

      // Rotate button click
      const rb = layout.rotateBtn;
      if (x >= rb.x && x <= rb.x + rb.w && y >= rb.y && y <= rb.y + rb.h) {
        flipUmbrella(selectedId ?? umbrellas.find((u) => !u.storedSlotId && u.flipped)?.spec.id ?? null);
        return;
      }

      // Hit test unstored umbrellas (top-most first)
      for (let i = umbrellas.length - 1; i >= 0; i--) {
        const u = umbrellas[i];
        if (u.storedSlotId) continue;
        const hitH = u.spec.kind === 'long' ? 56 : 34;
        if (Math.abs(x - u.x) <= 28 && Math.abs(y - u.y) <= hitH) {
          selectedId = u.spec.id;
          draggingId = u.spec.id;
          downX = x;
          downY = y;
          movedFar = false;
          // Bring to front
          umbrellas.splice(i, 1);
          umbrellas.push(u);
          callbacks.playSfx('tap');
          return;
        }
      }
    },
    onMove: (x, y) => {
      if (!draggingId) return;
      const u = umbrellas.find((item) => item.spec.id === draggingId);
      if (!u) return;
      if (Math.hypot(x - downX, y - downY) > 10) movedFar = true;
      u.x = x;
      u.y = y;
    },
    onUp: (x, y) => {
      if (!draggingId) return;
      const u = umbrellas.find((item) => item.spec.id === draggingId);
      draggingId = null;
      if (!u) return;

      // Short tap flips orientation 180°!
      if (!movedFar) {
        flipUmbrella(u.spec.id);
        u.x = u.homeX;
        u.y = u.homeY;
        return;
      }

      const { width: w, height: h } = surface.getSize();
      const layout = computeLayout(w, h);
      for (const sRect of layout.slotRects) {
        if (x >= sRect.x && x <= sRect.x + sRect.w && y >= sRect.y && y <= sRect.y + sRect.h) {
          const check = canStoreUmbrella(u.spec, u.flipped, sRect.spec);
          if (check.ok) {
            u.storedSlotId = sRect.spec.id;
            const occupants = umbrellas.filter((it) => it.storedSlotId === sRect.spec.id);
            const idx = occupants.indexOf(u);
            if (sRect.spec.kind === 'folding') {
              u.x = sRect.x + sRect.w * (idx === 0 ? 0.34 : 0.66);
              u.y = sRect.y + sRect.h * 0.56;
            } else {
              u.x = sRect.x + sRect.w * (idx === 0 ? 0.34 : 0.66);
              u.y = sRect.y + sRect.h * 0.56;
            }
            selectedId = null;
            const storedCount = umbrellas.filter((it) => it.storedSlotId !== null).length;
            callbacks.playSfx('snap', storedCount);
            callbacks.onStep(storedCount, UMBRELLA_SPECS.length);
            if (isUmbrellaTaskComplete(storedCount)) {
              done = true;
              doneTimer = 0.95;
              callbacks.playSfx('complete');
            }
            return;
          } else {
            rejectMsg =
              check.reason === 'orientation'
                ? '持ち手が逆！タップかRで180°回転'
                : check.reason === 'kind'
                ? u.spec.kind === 'folding'
                  ? '折りたたみは上段トレイへ'
                  : '長傘は下の色別区画へ'
                : '色が違う区画です';
            rejectTimer = 1.6;
            callbacks.playSfx('error');
            u.x = u.homeX;
            u.y = u.homeY;
            return;
          }
        }
      }

      // Snap back to pile if dropped outside slots
      u.x = u.homeX;
      u.y = u.homeY;
    },
  });

  function drawUmbrellaGraphic(u: LiveUmbrella, isSelected: boolean, pulse: number) {
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.rotate(u.visualRot);

    if (isSelected && !u.storedSlotId) {
      ctx.strokeStyle = `rgba(245,206,82,${0.55 + 0.4 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-18, u.spec.kind === 'long' ? -48 : -28, 36, u.spec.kind === 'long' ? 96 : 56, 8);
      ctx.stroke();
    }

    if (u.spec.kind === 'long') {
      // Curved J-handle at top (clearly indicates upright orientation!)
      ctx.strokeStyle = '#5C4028';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(0, -36);
      ctx.arc(7, -36, 7, Math.PI, 0, false);
      ctx.stroke();

      // Umbrella fabric shaft body
      ctx.fillStyle = u.spec.hex;
      ctx.beginPath();
      ctx.moveTo(-10, -18);
      ctx.lineTo(10, -18);
      ctx.lineTo(5, 32);
      ctx.lineTo(-5, 32);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,25,29,0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Strap band
      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(-7.5, 4, 15, 4);

      // Tip ferrule pointing down
      ctx.fillStyle = '#4A525A';
      ctx.fillRect(-2, 32, 4, 12);
    } else {
      // Folding umbrella (compact stub + wrist strap on top)
      ctx.strokeStyle = '#5C4028';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -22);
      ctx.stroke();
      ctx.fillStyle = '#5C4028';
      ctx.beginPath();
      ctx.arc(0, -23, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = u.spec.hex;
      ctx.beginPath();
      ctx.roundRect(-12, -14, 24, 34, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,25,29,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(-12, 2, 24, 4);
    }

    ctx.restore();

    // Orientation warning glyph (crisp vector circular arrow) when upside down
    if (u.flipped && !u.storedSlotId) {
      ctx.save();
      const bx = u.x + 17;
      const by = u.y - 26;
      ctx.fillStyle = '#1E2528';
      ctx.beginPath();
      ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ENGINE_COLORS.yellow;
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(bx, by, 4.6, -Math.PI * 0.25, Math.PI * 1.25, false);
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.moveTo(bx - 5.2, by - 2.6);
      ctx.lineTo(bx - 1.4, by - 3.6);
      ctx.lineTo(bx - 4.2, by + 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (rejectTimer > 0) rejectTimer = Math.max(0, rejectTimer - dt);

    const { width: w, height: h } = surface.getSize();
    if (!layoutReady) initHomePositions(w, h);
    const layout = computeLayout(w, h);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);

    // Smooth flip spring animation
    for (const u of umbrellas) {
      const targetRot = u.flipped ? Math.PI : 0;
      u.visualRot += (targetRot - u.visualRot) * Math.min(1, dt * 14);
    }

    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    // Entrance tile backdrop
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const storedCount = umbrellas.filter((it) => it.storedSlotId !== null).length;
    drawLed(ctx, 26, 22, 6, done ? 'green' : rejectTimer > 0 ? 'red' : 'amber', pulse);
    drawChip(
      ctx,
      w / 2,
      22,
      rejectTimer > 0 ? rejectMsg : `傘立て整理 ${storedCount}/${UMBRELLA_SPECS.length}（逆向きはタップ回転）`,
      rejectTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      rejectTimer > 0 ? '#FFE8E4' : ENGINE_COLORS.yellow
    );

    // Left staging mat
    const pr = layout.pileRect;
    ctx.fillStyle = 'rgba(158,123,91,0.22)';
    ctx.beginPath();
    ctx.roundRect(pr.x, pr.y, pr.w, pr.h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(115,87,62,0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Right racks
    layout.slotRects.forEach((sRect) => {
      const spec = sRect.spec;
      const borderCol =
        spec.kind === 'folding'
          ? ENGINE_COLORS.yellow
          : UMBRELLA_COLOR_HEX[spec.color ?? 'blue'];

      ctx.fillStyle =
        spec.kind === 'folding'
          ? 'rgba(245,206,82,0.16)'
          : `${borderCol}28`;
      ctx.beginPath();
      ctx.roundRect(sRect.x, sRect.y, sRect.w, sRect.h, 8);
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Header band inside slot
      ctx.fillStyle = borderCol;
      ctx.beginPath();
      ctx.roundRect(sRect.x, sRect.y, sRect.w, 22, [6, 6, 0, 0]);
      ctx.fill();
      ctx.fillStyle = spec.kind === 'folding' ? ENGINE_COLORS.ink : '#FFFDF9';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.label, sRect.x + sRect.w / 2, sRect.y + 11.5);
    });

    // Draw umbrellas
    for (const u of umbrellas) {
      drawUmbrellaGraphic(u, u.spec.id === selectedId, pulse);
    }

    // Bottom rotate button for touch & mouse clarity (vector icon + crisp label)
    const rb = layout.rotateBtn;
    ctx.fillStyle = '#283B33';
    ctx.beginPath();
    ctx.roundRect(rb.x, rb.y, rb.w, rb.h, 8);
    ctx.fill();
    ctx.strokeStyle = ENGINE_COLORS.yellow;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.save();
    const icx = rb.x + rb.w / 2 - 72;
    const icy = rb.y + rb.h / 2;
    ctx.strokeStyle = ENGINE_COLORS.yellow;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(icx, icy, 5.5, -Math.PI * 0.2, Math.PI * 1.25, false);
    ctx.stroke();
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.moveTo(icx - 6, icy - 3);
    ctx.lineTo(icx - 1.5, icy - 4.2);
    ctx.lineTo(icx - 4.8, icy + 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('180°回転（R / タップ）', rb.x + rb.w / 2 + 10, rb.y + rb.h / 2 + 0.5);

    if (done) {
      drawStamp(ctx, w / 2, h / 2, '整理完了', ENGINE_COLORS.sage, 1.25);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, UMBRELLA_SPECS.length);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown);
    unbind();
    surface.dispose();
  };
};
