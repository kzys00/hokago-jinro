import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  areTimerPinsOk,
  computeWindStrength,
  FENCE_BAND_COUNT,
  INSTRUMENT_HOLD_SEC,
  INSTRUMENT_LATCH_COUNT,
  isNextStandPartValid,
  isTelescopeAligned,
  isTrackInWindow,
  isValvePressureOk,
  isValveSequenceStepValid,
  isWindSafe,
  SOLAR_TERMINALS,
  STAND_PART_LABELS,
  STAND_PARTS,
  StandPartId,
  TELESCOPE_TARGET,
  VALVE_PRESSURE_BURST,
  VALVE_PRESSURE_MAX,
  VALVE_PRESSURE_MIN,
  VALVE_SPECS,
  WIND_SAFE_THRESHOLD,
} from './map6TasksLogic';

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

// ── 1. m6_carry_instrument (楽器ケース運搬→第2音楽室で譜面台組立) ───────────

export const mountCarryInstrumentTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const latches = [false, false, false];
  let holdingBalance = false;
  let holdSec = 0;

  let placedCount = 0;
  let screwTightness = 0; // 0..1
  let holdingScrew = false;
  let done = false;
  let doneTimer = 0;
  let errorFlash = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const partOrderDisplay: StandPartId[] = ['desk', 'base', 'pole'];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        if (latches.some((l) => !l)) {
          latches.forEach((locked, i) => {
            if (locked) return;
            const lx = w / 2 - 110 + i * 110;
            if (x >= lx - 36 && x <= lx + 36 && y >= 158 && y <= 232) {
              latches[i] = true;
              callbacks.playSfx('snap');
              callbacks.onStep(latches.filter(Boolean).length, INSTRUMENT_LATCH_COUNT + 1);
            }
          });
        } else {
          if (x >= w / 2 - 96 && x <= w / 2 + 96 && y >= h - 88 && y <= h - 38) {
            holdingBalance = true;
            callbacks.playSfx('pickup');
          }
        }
      } else {
        if (placedCount < STAND_PARTS.length) {
          partOrderDisplay.forEach((pid, idx) => {
            if (STAND_PARTS.indexOf(pid) < placedCount) return;
            const bx = w / 2 - 178 + idx * 124;
            if (x >= bx && x <= bx + 110 && y >= 264 && y <= 316) {
              if (isNextStandPartValid(placedCount, pid)) {
                placedCount++;
                callbacks.playSfx('snap');
                callbacks.onStep(placedCount, 4);
              } else {
                errorFlash = 0.55;
                callbacks.playSfx('error');
              }
            }
          });
        } else {
          if (x >= w / 2 - 96 && x <= w / 2 + 96 && y >= h - 88 && y <= h - 38) {
            holdingScrew = true;
            callbacks.playSfx('pickup');
          }
        }
      }
    },
    onMove: () => {},
    onUp: () => {
      holdingBalance = false;
      holdingScrew = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errorFlash > 0) errorFlash = Math.max(0, errorFlash - dt);

    if (!isDeliver && holdingBalance && !done) {
      holdSec = Math.min(INSTRUMENT_HOLD_SEC, holdSec + dt);
      if (holdSec >= INSTRUMENT_HOLD_SEC) {
        done = true;
        doneTimer = 0.6;
        callbacks.onStep(4, 4);
        callbacks.playSfx('complete');
      }
    } else if (!isDeliver && !holdingBalance && holdSec > 0 && !done) {
      holdSec = Math.max(0, holdSec - dt * 0.8);
    }

    if (isDeliver && holdingScrew && placedCount >= STAND_PARTS.length && !done) {
      screwTightness = Math.min(1, screwTightness + dt * 1.15);
      if (screwTightness >= 1) {
        done = true;
        doneTimer = 0.65;
        callbacks.onStep(4, 4);
        callbacks.playSfx('complete');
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
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    if (!isDeliver) {
      const latchedAll = latches.every(Boolean);
      drawChip(
        ctx,
        w / 2,
        24,
        latchedAll
          ? `② バランス確認ボタンを長押し (${holdSec.toFixed(1)}/${INSTRUMENT_HOLD_SEC.toFixed(1)}秒)`
          : `① 楽器ケースの留め具3箇所をロック (${latches.filter(Boolean).length}/3)`,
        'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );

      // Hardshell charcoal instrument case
      ctx.fillStyle = '#2B303A';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 176, 86, 352, 162, 16);
      ctx.fill();
      ctx.stroke();

      // Molded seam line
      ctx.strokeStyle = '#4B5563';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 164, 152);
      ctx.lineTo(w / 2 + 164, 152);
      ctx.stroke();

      // Handle
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 46, 62, 92, 32, 12);
      ctx.stroke();

      // 3 latches
      latches.forEach((locked, i) => {
        const lx = w / 2 - 110 + i * 110;
        ctx.fillStyle = locked ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(lx - 30, 168, 60, 56, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(locked ? '施錠済' : 'タップ', lx, 196);
      });

      // Balance hold button
      const pct = holdSec / INSTRUMENT_HOLD_SEC;
      ctx.fillStyle = latchedAll ? '#334155' : '#28323D';
      ctx.strokeStyle = latchedAll ? ENGINE_COLORS.yellow : 'rgba(241,239,234,0.28)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 96, h - 84, 192, 44, 10);
      ctx.fill();
      ctx.stroke();
      if (pct > 0) {
        ctx.fillStyle = ENGINE_COLORS.sage;
        ctx.beginPath();
        ctx.roundRect(w / 2 - 94, h - 82, 188 * pct, 40, 8);
        ctx.fill();
      }
      ctx.fillStyle = latchedAll ? ENGINE_COLORS.cream : 'rgba(241,239,234,0.82)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(latchedAll ? '長押しで持ち上げ確認' : '留め具を先にロック', w / 2, h - 62);
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        errorFlash > 0
          ? '下から順番（脚→支柱→譜面プレート）に組立！'
          : placedCount < STAND_PARTS.length
          ? `① 下から順に譜面台を組立て (${placedCount}/3)`
          : `② 固定ネジを長押しで締め込み (${Math.round(screwTightness * 100)}%)`,
        errorFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );

      // Stand preview stage
      ctx.fillStyle = '#2B3A33';
      ctx.strokeStyle = 'rgba(241,239,234,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 64, 280, 178, 12);
      ctx.fill();
      ctx.stroke();

      // Ghost guide silhouettes
      ctx.strokeStyle = 'rgba(245,206,82,0.45)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(w / 2 - 58, 86, 116, 46);
      ctx.strokeRect(w / 2 - 8, 132, 16, 70);
      ctx.strokeRect(w / 2 - 64, 202, 128, 16);
      ctx.setLineDash([]);

      if (placedCount >= 1) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(w / 2 - 64, 202, 128, 16);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(w / 2 - 68, 214, 24, 12);
        ctx.fillRect(w / 2 + 44, 214, 24, 12);
      }
      if (placedCount >= 2) {
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(w / 2 - 6, 132, 12, 72);
      }
      if (placedCount >= 3) {
        ctx.fillStyle = '#1F2937';
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(w / 2 - 58, 84, 116, 50, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.fillRect(w / 2 - 42, 94, 84, 30);
      }

      if (placedCount < STAND_PARTS.length) {
        partOrderDisplay.forEach((pid, idx) => {
          const placed = STAND_PARTS.indexOf(pid) < placedCount;
          const bx = w / 2 - 178 + idx * 124;
          ctx.fillStyle = placed ? '#23312B' : '#334155';
          ctx.strokeStyle = placed ? 'rgba(107,163,141,0.5)' : ENGINE_COLORS.yellow;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(bx, 266, 110, 48, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = placed ? 'rgba(241,239,234,0.45)' : ENGINE_COLORS.cream;
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(STAND_PART_LABELS[pid], bx + 55, 290);
        });
      } else {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(w / 2 - 96, h - 84, 192, 44, 10);
        ctx.fill();
        ctx.stroke();
        if (screwTightness > 0) {
          ctx.fillStyle = ENGINE_COLORS.sage;
          ctx.beginPath();
          ctx.roundRect(w / 2 - 94, h - 82, 188 * screwTightness, 40, 8);
          ctx.fill();
        }
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('長押しでネジ締め完了', w / 2, h - 62);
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

// ── 2. m6_valve (屋上給水タンク圧力バルブ順次調整) ────────────────────────────

export const mountValveTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const pressures = [0.05, 0.08, 0.06, 0.04];
  const locked = [false, false, false, false];
  let steamFlash = 0;
  let noticeText = '';
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getValvePos = (i: number, w: number) => ({
    x: w / 2 - 195 + i * 130,
    y: 168,
  });

  const resetAll = (msg: string) => {
    for (let i = 0; i < 4; i++) {
      pressures[i] = 0.05;
      locked[i] = false;
    }
    steamFlash = 0.85;
    noticeText = msg;
    callbacks.playSfx('error');
    callbacks.onStep(0, 4);
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const lockedCount = locked.filter(Boolean).length;
      VALVE_SPECS.forEach((vs, i) => {
        const pos = getValvePos(i, w);
        // "+" turn button under each valve
        if (x >= pos.x - 42 && x <= pos.x + 42 && y >= 244 && y <= 284) {
          if (locked[i]) return;
          if (!isValveSequenceStepValid(lockedCount, vs.id)) {
            resetAll('順序違い！蒸気漏れで圧リセット');
            return;
          }
          pressures[i] = Math.round((pressures[i] + 0.12) * 100) / 100;
          callbacks.playSfx('rotate');
          if (pressures[i] >= VALVE_PRESSURE_BURST) {
            resetAll('圧力超過！蒸気漏れで圧リセット');
          }
        }
        // "確定" button
        if (x >= pos.x - 42 && x <= pos.x + 42 && y >= 294 && y <= 328) {
          if (locked[i]) return;
          if (!isValveSequenceStepValid(lockedCount, vs.id)) {
            resetAll('順序違い！主弁→青→赤→補助弁の順');
            return;
          }
          if (isValvePressureOk(pressures[i])) {
            locked[i] = true;
            callbacks.playSfx('snap');
            const cnt = locked.filter(Boolean).length;
            callbacks.onStep(cnt, 4);
            if (cnt >= 4) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            }
          } else {
            resetAll('0.3〜0.5 MPa 緑帯で確定してください');
          }
        }
      });
    },
    onMove: () => {},
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (steamFlash > 0) steamFlash = Math.max(0, steamFlash - dt);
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
      steamFlash > 0 && noticeText
        ? noticeText
        : '順序「主弁→青→赤→補助弁」で 0.30〜0.50 MPa へ調整',
      steamFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Pipe bar connecting all 4 valves
    ctx.fillStyle = '#475569';
    ctx.fillRect(w / 2 - 220, 160, 440, 16);

    VALVE_SPECS.forEach((vs, i) => {
      const pos = getValvePos(i, w);
      const isOk = isValvePressureOk(pressures[i]);
      const isNext = !locked[i] && isValveSequenceStepValid(locked.filter(Boolean).length, vs.id);

      // Order badge above
      ctx.fillStyle = locked[i] ? ENGINE_COLORS.sage : isNext ? ENGINE_COLORS.yellow : '#334155';
      ctx.beginPath();
      ctx.roundRect(pos.x - 34, 62, 68, 24, 6);
      ctx.fill();
      ctx.fillStyle = locked[i] || isNext ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${i + 1}. ${vs.label}`, pos.x, 74);

      // Pressure readout bar
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.roundRect(pos.x - 38, 96, 76, 18, 5);
      ctx.fill();
      const targetStart = (VALVE_PRESSURE_MIN / VALVE_PRESSURE_BURST) * 72;
      const targetW = ((VALVE_PRESSURE_MAX - VALVE_PRESSURE_MIN) / VALVE_PRESSURE_BURST) * 72;
      ctx.fillStyle = 'rgba(107,163,141,0.55)';
      ctx.fillRect(pos.x - 36 + targetStart, 98, targetW, 14);
      const curW = Math.min(72, (pressures[i] / VALVE_PRESSURE_BURST) * 72);
      ctx.fillStyle = isOk ? ENGINE_COLORS.sage : pressures[i] > VALVE_PRESSURE_MAX ? '#D4655A' : ENGINE_COLORS.yellow;
      ctx.fillRect(pos.x - 36, 100, curW, 10);

      // Valve wheel
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(pressures[i] * 8);
      ctx.strokeStyle = vs.color;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(0, -30);
      ctx.lineTo(0, 30);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${pressures[i].toFixed(2)}`, pos.x, 224);

      // Buttons: 回す & 確定
      ctx.fillStyle = locked[i] ? '#23312B' : '#334155';
      ctx.strokeStyle = isNext ? ENGINE_COLORS.yellow : 'rgba(241,239,234,0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pos.x - 42, 246, 84, 34, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = locked[i] ? 'rgba(241,239,234,0.45)' : ENGINE_COLORS.cream;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.fillText('↻ +圧', pos.x, 263);

      ctx.fillStyle = locked[i] ? ENGINE_COLORS.sage : isOk && isNext ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(pos.x - 42, 294, 84, 32, 7);
      ctx.fill();
      ctx.fillStyle = locked[i] || (isOk && isNext) ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.fillText(locked[i] ? '固定済' : '確定', pos.x, 310);
    });

    if (steamFlash > 0) {
      ctx.fillStyle = `rgba(241,239,234,${steamFlash * 0.28})`;
      ctx.fillRect(0, 0, w, h);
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

// ── 3. m6_telescope (天体望遠鏡の座標追尾ロック) ─────────────────────────────

export const mountTelescopeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let ra = 0.22;
  let dec = 0.72;
  let trackVal = 0.5;
  let starTrack = 0.5;
  let phase: 'align' | 'track' = 'align';
  let holdSec = 0;
  let dragSlider: 'ra' | 'dec' | 'track' | null = null;
  let elapsed = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const updateSlider = (kind: 'ra' | 'dec' | 'track', x: number, w: number) => {
    const sx = w / 2 - 140;
    const norm = Math.max(0, Math.min(1, (x - sx) / 280));
    if (kind === 'ra') ra = norm;
    else if (kind === 'dec') dec = norm;
    else trackVal = norm;
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const sx = w / 2 - 140;
      if (phase === 'align') {
        if (y >= 244 && y <= 274 && x >= sx && x <= sx + 280) {
          dragSlider = 'ra';
          updateSlider('ra', x, w);
        } else if (y >= 286 && y <= 316 && x >= sx && x <= sx + 280) {
          dragSlider = 'dec';
          updateSlider('dec', x, w);
        }
      } else {
        if (y >= 266 && y <= 306 && x >= sx && x <= sx + 280) {
          dragSlider = 'track';
          updateSlider('track', x, w);
        }
      }
    },
    onMove: (x) => {
      if (!dragSlider || done) return;
      updateSlider(dragSlider, x, surface.getSize().width);
    },
    onUp: () => {
      dragSlider = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;

    if (phase === 'align' && isTelescopeAligned(ra, dec)) {
      phase = 'track';
      callbacks.playSfx('snap');
      callbacks.onStep(1, 2);
    }

    if (phase === 'track' && !done) {
      starTrack = 0.5 + 0.34 * Math.sin(elapsed * 1.15);
      if (isTrackInWindow(trackVal, starTrack)) {
        holdSec = Math.min(TELESCOPE_TARGET.holdSec, holdSec + dt);
        if (holdSec >= TELESCOPE_TARGET.holdSec) {
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(2, 2);
          callbacks.playSfx('complete');
        }
      } else {
        holdSec = Math.max(0, holdSec - dt * 0.7);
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
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      phase === 'align'
        ? `① 赤経${(TELESCOPE_TARGET.ra * 100).toFixed(0)} / 赤緯${(TELESCOPE_TARGET.dec * 100).toFixed(0)} へ星を十字線導入`
        : `② 追尾スライダーで星を枠内キープ (${holdSec.toFixed(1)}/${TELESCOPE_TARGET.holdSec.toFixed(1)}秒)`,
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Circular eyepiece
    const cx = w / 2;
    const cy = 148;
    const rad = 84;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#090D16';
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

    // Background stars
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(241,239,234,0.35)';
      const sx = cx - rad + ((i * 53) % (rad * 2));
      const sy = cy - rad + ((i * 37) % (rad * 2));
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Crosshairs
    ctx.strokeStyle = 'rgba(107,163,141,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - rad, cy);
    ctx.lineTo(cx + rad, cy);
    ctx.moveTo(cx, cy - rad);
    ctx.lineTo(cx, cy + rad);
    ctx.stroke();

    // Target star position
    const starX =
      phase === 'align'
        ? cx + (TELESCOPE_TARGET.ra - ra) * 140
        : cx + (starTrack - trackVal) * 150;
    const starY = phase === 'align' ? cy + (TELESCOPE_TARGET.dec - dec) * 140 : cy;

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(starX, starY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = phase === 'track' && isTrackInWindow(trackVal, starTrack) ? ENGINE_COLORS.sage : '#64748B';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    const sx = w / 2 - 140;
    if (phase === 'align') {
      const drawAxis = (y: number, label: string, val: number, target: number) => {
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.roundRect(sx, y, 280, 18, 9);
        ctx.fill();
        ctx.fillStyle = 'rgba(107,163,141,0.55)';
        ctx.fillRect(sx + (target - TELESCOPE_TARGET.tol) * 280, y + 2, TELESCOPE_TARGET.tol * 2 * 280, 14);
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(sx + val * 280, y + 9, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx - 12, y + 9);
      };
      drawAxis(250, '赤経', ra, TELESCOPE_TARGET.ra);
      drawAxis(292, '赤緯', dec, TELESCOPE_TARGET.dec);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.roundRect(sx, 274, 280, 22, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.65)';
      ctx.fillRect(
        sx + Math.max(0, starTrack - TELESCOPE_TARGET.trackTol) * 280,
        276,
        TELESCOPE_TARGET.trackTol * 2 * 280,
        18
      );
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(sx + trackVal * 280, 285, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('追尾', sx - 12, 285);

      // Hold progress bar
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(sx, 316, 280, 12);
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.fillRect(sx, 316, 280 * (holdSec / TELESCOPE_TARGET.holdSec), 12);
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

// ── 4. m6_solar_timer (屋上緑化ソーラー散水タイマー配線) ─────────────────────

export const mountSolarTimerTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const connected = new Set<string>();
  let activeWireId: string | null = null;
  let dragX = 0;
  let dragY = 0;
  const selectedHours = new Set<number>();
  const dialHours = [5, 7, 10, 12, 15, 17, 20, 22];
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getTermY = (i: number) => 92 + i * 56;

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (connected.size < SOLAR_TERMINALS.length) {
        const lx = w / 2 - 150;
        SOLAR_TERMINALS.forEach((st, i) => {
          if (connected.has(st.id)) return;
          if (Math.hypot(x - lx, y - getTermY(i)) <= 22) {
            activeWireId = st.id;
            dragX = x;
            dragY = y;
            callbacks.playSfx('pickup');
          }
        });
      } else {
        // Hour pin toggles
        dialHours.forEach((hr, idx) => {
          const col = idx % 4;
          const row = Math.floor(idx / 4);
          const bx = w / 2 - 166 + col * 86;
          const by = 104 + row * 68;
          if (x >= bx && x <= bx + 74 && y >= by && y <= by + 48) {
            if (selectedHours.has(hr)) selectedHours.delete(hr);
            else selectedHours.add(hr);
            callbacks.playSfx('snap');
          }
        });
        // Test spray button
        if (x >= w / 2 - 90 && x <= w / 2 + 90 && y >= h - 68 && y <= h - 24) {
          if (areTimerPinsOk(Array.from(selectedHours))) {
            done = true;
            doneTimer = 0.65;
            callbacks.onStep(2, 2);
            callbacks.playSfx('complete');
          } else {
            callbacks.playSfx('error');
          }
        }
      }
    },
    onMove: (x, y) => {
      if (activeWireId) {
        dragX = x;
        dragY = y;
      }
    },
    onUp: (x, y) => {
      if (!activeWireId) return;
      const wid = activeWireId;
      activeWireId = null;
      const { width: w } = surface.getSize();
      const rx = w / 2 + 150;
      const src = SOLAR_TERMINALS.find((t) => t.id === wid)!;
      const rightIdx = SOLAR_TERMINALS.findIndex((t) => t.id === wid);
      if (rightIdx >= 0 && Math.hypot(x - rx, y - getTermY(rightIdx)) <= 26) {
        connected.add(src.id);
        callbacks.playSfx('snap');
        if (connected.size === SOLAR_TERMINALS.length) {
          callbacks.onStep(1, 2);
        }
      } else {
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
    drawTaskTrayBackdrop(ctx, w, h, 'board');

    if (connected.size < SOLAR_TERMINALS.length) {
      drawChip(ctx, w / 2, 24, `① 極性（＋/−）通りに配線 (${connected.size}/4)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      const lx = w / 2 - 150;
      const rx = w / 2 + 150;
      SOLAR_TERMINALS.forEach((st, i) => {
        const y = getTermY(i);
        if (connected.has(st.id)) {
          ctx.strokeStyle = st.color;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(lx, y);
          ctx.lineTo(rx, y);
          ctx.stroke();
        }
        [lx, rx].forEach((px) => {
          ctx.fillStyle = st.color;
          ctx.strokeStyle = ENGINE_COLORS.cream;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.font = 'bold 14px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(st.polarity, px, y);
        });
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(st.label, lx - 24, y + 1);
        ctx.textAlign = 'left';
        ctx.fillText(`接続(${st.polarity})`, rx + 24, y + 1);
      });
      if (activeWireId) {
        const i = SOLAR_TERMINALS.findIndex((t) => t.id === activeWireId);
        ctx.strokeStyle = SOLAR_TERMINALS[i].color;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(lx, getTermY(i));
        ctx.lineTo(dragX, dragY);
        ctx.stroke();
      }
    } else {
      const okPins = areTimerPinsOk(Array.from(selectedHours));
      drawChip(ctx, w / 2, 24, '② 朝7時と夕17時の2ピンを選択 → テスト散水', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      dialHours.forEach((hr, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const bx = w / 2 - 166 + col * 86;
        const by = 104 + row * 68;
        const sel = selectedHours.has(hr);
        ctx.fillStyle = sel ? ENGINE_COLORS.yellow : '#334155';
        ctx.strokeStyle = sel ? ENGINE_COLORS.ink : 'rgba(241,239,234,0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, 74, 48, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sel ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${hr}:00`, bx + 37, by + 24);
      });

      ctx.fillStyle = okPins ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h - 68, 180, 44, 10);
      ctx.fill();
      ctx.fillStyle = okPins ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('テスト散水 ON', w / 2, h - 46);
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

// ── 5. m6_fence_sign (強風タイミング回避の警告札固定) ────────────────────────

export const mountFenceSignTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let signPlaced = false;
  let draggingSign = false;
  let signX = 122;
  let signY = 185;
  const bands = [false, false, false, false];
  let elapsed = 0;
  let windFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getBandCoords = (w: number) => [
    { x: w / 2 - 96, y: 128 },
    { x: w / 2 + 96, y: 128 },
    { x: w / 2 - 96, y: 248 },
    { x: w / 2 + 96, y: 248 },
  ];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const wind = computeWindStrength(elapsed);
      if (!signPlaced) {
        if (Math.hypot(x - signX, y - signY) <= 68) {
          draggingSign = true;
          callbacks.playSfx('pickup');
        }
      } else {
        const coords = getBandCoords(w);
        coords.forEach((pt, i) => {
          if (bands[i]) return;
          if (Math.hypot(x - pt.x, y - pt.y) <= 28) {
            if (isWindSafe(wind)) {
              bands[i] = true;
              callbacks.playSfx('snap');
              const cnt = bands.filter(Boolean).length;
              callbacks.onStep(cnt, FENCE_BAND_COUNT);
              if (cnt >= FENCE_BAND_COUNT) {
                done = true;
                doneTimer = 0.65;
                callbacks.playSfx('complete');
              }
            } else {
              windFlash = 0.55;
              callbacks.playSfx('error');
            }
          }
        });
      }
    },
    onMove: (x, y) => {
      if (!draggingSign || signPlaced || done) return;
      const wind = computeWindStrength(elapsed);
      const jitter = isWindSafe(wind) ? 0 : (Math.random() - 0.5) * 18;
      signX = x + jitter;
      signY = y + jitter * 0.4;
    },
    onUp: () => {
      if (!draggingSign) return;
      draggingSign = false;
      const { width: w } = surface.getSize();
      const wind = computeWindStrength(elapsed);
      if (Math.hypot(signX - w / 2, signY - 188) <= 64 && isWindSafe(wind)) {
        signPlaced = true;
        signX = w / 2;
        signY = 188;
        callbacks.playSfx('snap');
      } else if (!isWindSafe(wind)) {
        windFlash = 0.55;
        signX = 122;
        signY = 188;
        callbacks.playSfx('error');
      }
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (windFlash > 0) windFlash = Math.max(0, windFlash - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const wind = computeWindStrength(elapsed);
    const safe = isWindSafe(wind);
    const { width: w, height: h } = surface.getSize();

    // Rooftop sky + chain-link fence
    ctx.fillStyle = '#5B82A6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(30,45,39,0.28)';
    ctx.lineWidth = 2;
    for (let gx = -h; gx < w + h; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + h, h);
      ctx.moveTo(gx + h, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      !signPlaced
        ? '① 風メーターが緑（弱風）の隙に札を中央枠へドラッグ'
        : `② 弱風の間に四隅の結束バンド4本を固定 (${bands.filter(Boolean).length}/4)`,
      windFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Wind meter bar
    const mx = w / 2 - 140;
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(mx, 54, 280, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(107,163,141,0.55)';
    ctx.fillRect(mx + 2, 56, 276 * WIND_SAFE_THRESHOLD, 14);
    ctx.fillStyle = safe ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
    ctx.beginPath();
    ctx.roundRect(mx + 2, 57, Math.min(276, wind * 276), 12, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,28,36,0.85)';
    ctx.lineWidth = 3;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const windLabel = safe ? '弱風（固定OK）' : '強風（注意！）';
    ctx.strokeText(windLabel, w / 2, 63);
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.fillText(windLabel, w / 2, 63);

    // Target fence frame
    ctx.strokeStyle = 'rgba(245,206,82,0.85)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(w / 2 - 96, 128, 192, 120);
    ctx.setLineDash([]);

    // Signboard
    ctx.save();
    ctx.translate(signX, signY);
    if (!signPlaced && !safe) ctx.rotate((Math.sin(elapsed * 22) * 5 * Math.PI) / 180);
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.strokeStyle = '#1E2D27';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-90, -56, 180, 112, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ENGINE_COLORS.terra;
    ctx.fillRect(-84, -50, 168, 22);
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('立入禁止・強風注意', 0, -39);
    ctx.fillStyle = '#1E2D27';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('屋上フェンス', 0, 10);
    ctx.restore();

    if (signPlaced) {
      getBandCoords(w).forEach((pt, i) => {
        ctx.fillStyle = bands[i] ? ENGINE_COLORS.sage : safe ? ENGINE_COLORS.yellow : '#D4655A';
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bands[i] ? '✓' : '止', pt.x, pt.y);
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
