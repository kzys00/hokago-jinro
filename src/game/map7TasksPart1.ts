import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  areEqBandsSafe,
  ART_TUBE_COUNT,
  ART_WRAP_COUNT,
  COFFEE_BAR_MAX,
  COFFEE_BAR_MIN,
  COFFEE_FILL_MAX,
  COFFEE_FILL_MIN,
  COFFEE_TARGET_TEMP,
  COUNTER_COLD_MAX,
  COUNTER_DISH_QUEUE,
  COUNTER_HOT_MIN,
  DISH_KINDS,
  EQ_BAND_COUNT,
  EQ_HOLD_SEC,
  EQ_SAFE_LEVEL,
  isArtLightAligned,
  isCoffeeFillOk,
  isCoffeePressureOk,
  isCoffeeTempOk,
  isCounterTempOk,
  isTicketLayoutValid,
  TICKET_BUTTONS,
} from './map7TasksLogic';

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

// ── 1. m7_carry_artset (絵の具＆石膏セット運搬→アトリウム展示台) ─────────────

export const mountCarryArtsetTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const capsClosed = [false, false, false, false];
  let wrapCount = 0;

  let clothSmoothed = false;
  let lightAngleDeg = 120;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const tubeColors = ['#D4655A', '#F5CE52', '#5B82A6', '#6BA38D'];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        if (capsClosed.some((c) => !c)) {
          capsClosed.forEach((closed, i) => {
            if (closed) return;
            const tx = w / 2 - 150 + i * 100;
            if (x >= tx - 28 && x <= tx + 28 && y >= 102 && y <= 236) {
              capsClosed[i] = true;
              callbacks.playSfx('rotate');
              callbacks.onStep(capsClosed.filter(Boolean).length, ART_TUBE_COUNT + ART_WRAP_COUNT);
            }
          });
        } else {
          if (Math.hypot(x - w / 2, y - 186) <= 78) {
            wrapCount = Math.min(ART_WRAP_COUNT, wrapCount + 1);
            callbacks.playSfx('snap');
            callbacks.onStep(ART_TUBE_COUNT + wrapCount, ART_TUBE_COUNT + ART_WRAP_COUNT);
            if (wrapCount >= ART_WRAP_COUNT) {
              done = true;
              doneTimer = 0.6;
              callbacks.playSfx('complete');
            }
          }
        }
      } else {
        if (!clothSmoothed) {
          if (x >= w / 2 - 140 && x <= w / 2 + 140 && y >= 106 && y <= 232) {
            clothSmoothed = true;
            callbacks.playSfx('scrub');
            callbacks.onStep(1, 2);
          }
        } else {
          if (x >= w / 2 - 80 && x <= w / 2 + 80 && y >= h - 78 && y <= h - 30) {
            lightAngleDeg = (lightAngleDeg + 30) % 360;
            callbacks.playSfx('rotate');
            if (isArtLightAligned(lightAngleDeg)) {
              done = true;
              doneTimer = 0.65;
              callbacks.onStep(2, 2);
              callbacks.playSfx('complete');
            }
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
      if (capsClosed.some((c) => !c)) {
        drawChip(ctx, w / 2, 24, `① 絵の具チューブ4本のフタをタップ締め (${capsClosed.filter(Boolean).length}/4)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
        capsClosed.forEach((closed, i) => {
          const tx = w / 2 - 150 + i * 100;
          ctx.fillStyle = tubeColors[i];
          ctx.strokeStyle = ENGINE_COLORS.ink;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(tx - 24, 146, 48, 86, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = closed ? ENGINE_COLORS.sage : '#F1EFEA';
          ctx.strokeStyle = '#1E2D27';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(tx - 15, closed ? 124 : 106, 30, 22, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#1E2D27';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(closed ? '締済' : '緩', tx, closed ? 135 : 117);
        });
      } else {
        drawChip(ctx, w / 2, 24, `② 石膏像をタップして緩衝材を巻く (${wrapCount}/${ART_WRAP_COUNT})`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
        // Plaster bust
        ctx.fillStyle = '#EFECE4';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w / 2, 154, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(w / 2 - 42, 186, 84, 58, 16);
        ctx.fill();
        ctx.stroke();

        // Bubble wrap bands
        for (let b = 0; b < wrapCount; b++) {
          ctx.fillStyle = 'rgba(140, 194, 224, 0.55)';
          ctx.strokeStyle = '#F1EFEA';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(w / 2 - 48, 224 - b * 24, 96, 18, 6);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        !clothSmoothed
          ? '① 展示布のしわをタップして伸ばす'
          : `② 石膏像の向きを照明矢印（→）へ合わせる (${lightAngleDeg}°)`,
        'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );

      // Display cloth
      ctx.fillStyle = clothSmoothed ? '#F7F2E7' : '#D6CFC0';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 106, 280, 126, 10);
      ctx.fill();
      ctx.stroke();
      if (!clothSmoothed) {
        ctx.strokeStyle = '#9C9482';
        ctx.lineWidth = 2.5;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(w / 2 - 104 + k * 70, 124);
          ctx.quadraticCurveTo(w / 2 - 84 + k * 70, 168, w / 2 - 112 + k * 70, 214);
          ctx.stroke();
        }
      }

      // Target arrow (right)
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('照明 →', w / 2 + 88, 168);

      // Rotating bust indicator
      if (clothSmoothed) {
        ctx.save();
        ctx.translate(w / 2 - 22, 168);
        ctx.rotate((lightAngleDeg * Math.PI) / 180);
        ctx.fillStyle = '#EFECE4';
        ctx.strokeStyle = isArtLightAligned(lightAngleDeg) ? ENGINE_COLORS.sage : '#1E2D27';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('→', 14, 0);
        ctx.restore();

        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 80, h - 78, 160, 44, 10);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('↻ 30° 回転', w / 2, h - 56);
      }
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

// ── 2. m7_ticket (食券機の配列修正＆硬貨補充) ────────────────────────────────

export const mountTicketTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // Deliberately mixed initial layout
  const slots = [
    TICKET_BUTTONS[4], // side
    TICKET_BUTTONS[2], // noodle
    TICKET_BUTTONS[0], // set
    TICKET_BUTTONS[5], // side
    TICKET_BUTTONS[3], // noodle
    TICKET_BUTTONS[1], // set
  ];
  let selectedIdx: number | null = null;
  let phase: 'sort' | 'coins' | 'close' = 'sort';
  const coinsRefilled = [false, false]; // 500, 100
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getBtnRect = (i: number, w: number) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    return { x: w / 2 - 148 + col * 156, y: 76 + row * 66, w: 140, h: 52 };
  };

  const catColor = { set: '#D4655A', noodle: '#D97B38', side: '#6BA38D' };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (phase === 'sort') {
        for (let i = 0; i < 6; i++) {
          const r = getBtnRect(i, w);
          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
            if (selectedIdx === null) {
              selectedIdx = i;
              callbacks.playSfx('pickup');
            } else {
              const tmp = slots[selectedIdx];
              slots[selectedIdx] = slots[i];
              slots[i] = tmp;
              selectedIdx = null;
              callbacks.playSfx('snap');
              if (isTicketLayoutValid(slots.map((s) => s.category))) {
                phase = 'coins';
                callbacks.onStep(1, 3);
              }
            }
            return;
          }
        }
      } else if (phase === 'coins') {
        [0, 1].forEach((ci) => {
          const bx = w / 2 - 120 + ci * 140;
          if (x >= bx && x <= bx + 100 && y >= 136 && y <= 236 && !coinsRefilled[ci]) {
            coinsRefilled[ci] = true;
            callbacks.playSfx('snap');
            if (coinsRefilled.every(Boolean)) {
              phase = 'close';
              callbacks.onStep(2, 3);
            }
          }
        });
      } else if (phase === 'close') {
        if (x >= w / 2 - 90 && x <= w / 2 + 90 && y >= h - 180 && y <= h - 110) {
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(3, 3);
          callbacks.playSfx('complete');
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (phase === 'sort') {
      drawChip(ctx, w / 2, 24, '① 2枚タップ入替で「上=定食 / 中=麺 / 下=サイド」に整列', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      ['上段: 定食', '中段: 麺', '下段: サイド'].forEach((lbl, r) => {
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, w / 2 - 160, 102 + r * 66);
      });
      slots.forEach((btn, i) => {
        const r = getBtnRect(i, w);
        ctx.fillStyle = catColor[btn.category];
        ctx.strokeStyle = selectedIdx === i ? ENGINE_COLORS.yellow : '#1E2D27';
        ctx.lineWidth = selectedIdx === i ? 4 : 2;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(btn.label, r.x + r.w / 2, r.y + r.h / 2);
      });
    } else if (phase === 'coins') {
      drawChip(ctx, w / 2, 24, `② 不足の500円・100円チューブをタップ補充 (${coinsRefilled.filter(Boolean).length}/2)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      ['500円', '100円'].forEach((lbl, ci) => {
        const bx = w / 2 - 120 + ci * 140;
        const ok = coinsRefilled[ci];
        ctx.fillStyle = ok ? ENGINE_COLORS.sage : '#334155';
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(bx, 136, 100, 100, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ok ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, bx + 50, 174);
        ctx.font = 'bold 11.5px sans-serif';
        ctx.fillText(ok ? '補充済' : 'タップ補充', bx + 50, 204);
      });
    } else {
      drawChip(ctx, w / 2, 24, '③ 前面カバーを閉じて施錠', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h - 180, 180, 70, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('カバー閉鎖', w / 2, h - 145);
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

// ── 3. m7_counter (配膳カウンター温度管理＆皿仕分け) ─────────────────────────

export const mountCounterTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let hotC = 54;
  let coldC = 14;
  let dragging: 'hot' | 'cold' | null = null;
  let sortedCount = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const sx = w / 2 - 120;
      if (!isCounterTempOk(hotC, coldC)) {
        if (y >= 88 && y <= 118 && x >= sx && x <= sx + 240) {
          dragging = 'hot';
          hotC = Math.round(45 + ((x - sx) / 240) * 35);
        } else if (y >= 134 && y <= 164 && x >= sx && x <= sx + 240) {
          dragging = 'cold';
          coldC = Math.round(2 + ((x - sx) / 240) * 18);
        }
      } else {
        const curKind = COUNTER_DISH_QUEUE[sortedCount];
        DISH_KINDS.forEach((dk, i) => {
          const rx = w / 2 - 208 + i * 108;
          if (x >= rx && x <= rx + 94 && y >= 242 && y <= 316) {
            if (dk.id === curKind) {
              sortedCount++;
              callbacks.playSfx('snap');
              callbacks.onStep(sortedCount, COUNTER_DISH_QUEUE.length);
              if (sortedCount >= COUNTER_DISH_QUEUE.length) {
                done = true;
                doneTimer = 0.65;
                callbacks.playSfx('complete');
              }
            } else {
              callbacks.playSfx('error');
            }
          }
        });
      }
    },
    onMove: (x) => {
      if (!dragging || done) return;
      const sx = surface.getSize().width / 2 - 120;
      const norm = Math.max(0, Math.min(1, (x - sx) / 240));
      if (dragging === 'hot') hotC = Math.round(45 + norm * 35);
      else coldC = Math.round(2 + norm * 18);
    },
    onUp: () => {
      dragging = null;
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

    const tempOk = isCounterTempOk(hotC, coldC);
    const sx = w / 2 - 120;
    if (!tempOk) {
      drawChip(ctx, w / 2, 24, '① 保温 65°C以上 / 保冷 8°C以下 へダイヤル調整', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);

      const drawTempSlider = (y: number, label: string, norm: number, ok: boolean, txt: string, minG: number, maxG: number) => {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(sx, y, 240, 18, 9);
        ctx.fillStyle = '#334155';
        ctx.fill();
        ctx.clip();
        ctx.fillStyle = 'rgba(107,163,141,0.78)';
        ctx.fillRect(sx + minG * 240, y, (maxG - minG) * 240, 18);
        ctx.restore();
        ctx.fillStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx + norm * 240, y + 9, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx - 12, y + 9);
        ctx.textAlign = 'left';
        ctx.fillText(txt, sx + 254, y + 9);
      };
      drawTempSlider(94, '保温', (hotC - 45) / 35, hotC >= COUNTER_HOT_MIN, `${hotC}°C`, (65 - 45) / 35, 1);
      drawTempSlider(140, '保冷', (coldC - 2) / 18, coldC <= COUNTER_COLD_MAX, `${coldC}°C`, 0, (8 - 2) / 18);
    } else {
      drawChip(ctx, w / 2, 24, `② 届いた食器を種類別ラックへ仕分け (${sortedCount}/8)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      if (sortedCount < COUNTER_DISH_QUEUE.length) {
        const spec = DISH_KINDS.find((d) => d.id === COUNTER_DISH_QUEUE[sortedCount])!;
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(w / 2 - 74, 108, 148, 72, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.id === 'bowl' ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(spec.label, w / 2, 144);
      }

      DISH_KINDS.forEach((dk, i) => {
        const rx = w / 2 - 208 + i * 108;
        ctx.fillStyle = dk.color;
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(rx, 242, 94, 74, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = dk.id === 'bowl' ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dk.label, rx + 47, 279);
      });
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

// ── 4. m7_coffee (給茶/コーヒー機の92℃＆9気圧抽出) ──────────────────────────

export const mountCoffeeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let tankSeated = false;
  let tempC = 78;
  let draggingTemp = false;
  let brewing = false;
  let bar = 0;
  let fillRatio = 0;
  let notice = '';
  let noticeTimer = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!tankSeated) {
        if (Math.hypot(x - w / 2, y - 180) <= 72) {
          tankSeated = true;
          callbacks.playSfx('snap');
          callbacks.onStep(1, 3);
        }
      } else if (!isCoffeeTempOk(tempC)) {
        const sx = w / 2 - 120;
        if (y >= 170 && y <= 210 && x >= sx && x <= sx + 240) {
          draggingTemp = true;
          tempC = Math.round(70 + ((x - sx) / 240) * 35);
        }
      } else {
        if (x >= w / 2 - 90 && x <= w / 2 + 90 && y >= h - 80 && y <= h - 28) {
          brewing = true;
          callbacks.playSfx('pickup');
        }
      }
    },
    onMove: (x) => {
      if (!draggingTemp || done) return;
      const sx = surface.getSize().width / 2 - 120;
      tempC = Math.round(70 + Math.max(0, Math.min(1, (x - sx) / 240)) * 35);
    },
    onUp: () => {
      if (brewing) {
        brewing = false;
        if (isCoffeeFillOk(fillRatio) && isCoffeePressureOk(bar)) {
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(3, 3);
          callbacks.playSfx('complete');
        } else if (fillRatio > 0.1) {
          notice = '85〜95%の緑帯で離してください！';
          noticeTimer = 1.0;
          fillRatio = 0;
          bar = 0;
          callbacks.playSfx('error');
        }
      }
      draggingTemp = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - dt);
    if (brewing && !done) {
      bar = Math.min(9.2, bar + dt * 9.5);
      fillRatio = Math.min(1.05, fillRatio + dt * 0.42);
      if (fillRatio >= 1.05) {
        brewing = false;
        notice = '溢れました！やり直し';
        noticeTimer = 1.0;
        fillRatio = 0;
        bar = 0;
        callbacks.playSfx('error');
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
    drawTaskTrayBackdrop(ctx, w, h, 'board');

    if (!tankSeated) {
      drawChip(ctx, w / 2, 24, '① 給水タンクをタップして本体へ装着', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      ctx.fillStyle = '#5B82A6';
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 58, 120, 116, 124, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('給水タンク', w / 2, 182);
    } else if (!isCoffeeTempOk(tempC)) {
      drawChip(ctx, w / 2, 24, `② 温度を ${COFFEE_TARGET_TEMP}°C（±2°C）に調整 (現在 ${tempC}°C)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      const sx = w / 2 - 120;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(sx, 180, 240, 20, 10);
      ctx.fillStyle = '#16202A';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = 'rgba(107,163,141,0.8)';
      ctx.fillRect(sx + ((90 - 70) / 35) * 240, 180, (4 / 35) * 240, 20);
      ctx.restore();
      ctx.strokeStyle = 'rgba(241,239,234,0.3)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(sx, 180, 240, 20, 10);
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx + ((tempC - 70) / 35) * 240, 190, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        noticeTimer > 0
          ? notice
          : `③ 長押し抽出：圧力${bar.toFixed(1)}bar / 抽出量 ${Math.round(fillRatio * 100)}%`,
        noticeTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );
      // Cup fill meter
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 54, 88, 108, 134, 10);
      ctx.fill();
      ctx.stroke();

      // Green target band (85..95%)
      ctx.fillStyle = 'rgba(107,163,141,0.55)';
      ctx.fillRect(w / 2 - 52, 88 + (1 - COFFEE_FILL_MAX) * 130, 104, (COFFEE_FILL_MAX - COFFEE_FILL_MIN) * 130);

      // Espresso liquid
      ctx.fillStyle = '#6F4E37';
      const fh = Math.min(130, fillRatio * 130);
      ctx.fillRect(w / 2 - 50, 220 - fh, 100, fh);

      // Pressure readout
      ctx.fillStyle = bar >= COFFEE_BAR_MIN && bar <= COFFEE_BAR_MAX ? ENGINE_COLORS.sage : ENGINE_COLORS.cream;
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`圧力: ${bar.toFixed(1)} / 9.0 bar`, w / 2, 248);

      ctx.fillStyle = isCoffeeFillOk(fillRatio) ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h - 80, 180, 50, 12);
      ctx.fill();
      ctx.fillStyle = isCoffeeFillOk(fillRatio) ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('長押し抽出', w / 2, h - 55);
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

// ── 5. m7_feedback (大講堂マイクハウリング周波数カット) ──────────────────────

export const mountFeedbackTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // 3 high feedback spikes to attenuate below 0.55
  const levels = [0.42, 0.88, 0.35, 0.94, 0.38, 0.84];
  let dragIdx: number | null = null;
  let holdSec = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  // Gentle optional Web Audio feedback sine that attenuates cleanly as peaks drop
  let audioCtx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  let gainNode: GainNode | null = null;

  const ensureAudio = () => {
    if (audioCtx) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      osc = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1850;
      gainNode.gain.value = 0.0;
      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      osc.start();
    } catch {
      // Ignore autoplay errors gracefully
    }
  };

  const stopAudio = () => {
    try {
      osc?.stop();
      osc?.disconnect();
      gainNode?.disconnect();
      void audioCtx?.close();
    } catch {
      // Ignore cleanup errors
    }
    audioCtx = null;
    osc = null;
    gainNode = null;
  };

  const getBarX = (i: number, w: number) => w / 2 - 175 + i * 70;

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      ensureAudio();
      const { width: w } = surface.getSize();
      for (let i = 0; i < EQ_BAND_COUNT; i++) {
        const bx = getBarX(i, w);
        if (Math.abs(x - bx) <= 24 && y >= 78 && y <= 262) {
          dragIdx = i;
          levels[i] = Math.max(0.08, Math.min(1, (254 - y) / 168));
          return;
        }
      }
    },
    onMove: (_x, y) => {
      if (dragIdx === null || done) return;
      levels[dragIdx] = Math.max(0.08, Math.min(1, (254 - y) / 168));
    },
    onUp: () => {
      dragIdx = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    const safe = areEqBandsSafe(levels);
    const excess = Math.max(0, Math.max(...levels) - EQ_SAFE_LEVEL);
    if (gainNode && audioCtx) {
      gainNode.gain.setTargetAtTime(done ? 0 : Math.min(0.025, excess * 0.055), audioCtx.currentTime, 0.05);
    }

    if (safe && !done) {
      holdSec = Math.min(EQ_HOLD_SEC, holdSec + dt);
      if (holdSec >= EQ_HOLD_SEC) {
        done = true;
        doneTimer = 0.6;
        callbacks.onStep(2, 2);
        callbacks.playSfx('complete');
        stopAudio();
      }
    } else if (!safe && holdSec > 0 && !done) {
      holdSec = Math.max(0, holdSec - dt);
    }

    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    ctx.fillStyle = '#151E23';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      safe
        ? `安全ライン未満維持中 (${holdSec.toFixed(1)}/${EQ_HOLD_SEC.toFixed(1)}秒)`
        : '赤いハウリング帯をドラッグで緑ライン未満へ下げる',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Safe threshold line
    const safeY = 254 - EQ_SAFE_LEVEL * 168;
    ctx.strokeStyle = ENGINE_COLORS.sage;
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 210, safeY);
    ctx.lineTo(w / 2 + 210, safeY);
    ctx.stroke();
    ctx.setLineDash([]);

    const freqLabels = ['250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz'];
    levels.forEach((v, i) => {
      const bx = getBarX(i, w);
      const bh = v * 168;
      ctx.fillStyle = '#243038';
      ctx.fillRect(bx - 16, 86, 32, 168);
      ctx.fillStyle = v > EQ_SAFE_LEVEL ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
      ctx.fillRect(bx - 16, 254 - bh, 32, bh);
      // Knob
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(bx, 254 - bh, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 10.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(freqLabels[i], bx, 276);
    });

    // Stability bar
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(w / 2 - 140, h - 46, 280, 18, 9);
    ctx.fillStyle = '#243038';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = ENGINE_COLORS.sage;
    ctx.fillRect(w / 2 - 140, h - 46, 280 * (holdSec / EQ_HOLD_SEC), 18);
    ctx.restore();
    ctx.strokeStyle = 'rgba(241,239,234,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 140, h - 46, 280, 18, 9);
    ctx.stroke();
    ctx.fillStyle = safe && holdSec > 0.35 ? '#1E2D27' : ENGINE_COLORS.cream;
    ctx.font = 'bold 10.5px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`安定キープ ${holdSec.toFixed(1)} / ${EQ_HOLD_SEC.toFixed(1)}s`, w / 2, h - 37);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    stopAudio();
    unbind();
    surface.dispose();
  };
};
