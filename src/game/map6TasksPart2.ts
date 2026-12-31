import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  areAllCanistersOriented,
  areProjectorCornersAligned,
  DARKROOM_OK_MAX_SEC,
  DARKROOM_OK_MIN_SEC,
  FILM_CANISTER_COUNT,
  isBeatTimingOk,
  isCalibrationZeroOk,
  isProjectorFocusSharp,
  isTunerBpmOk,
  isTunerFreqOk,
  isWeatherLogCorrect,
  judgeDarkroomLift,
  Point2D,
  PROJECTOR_FOCUS_TARGET,
  TUNER_BEATS_REQUIRED,
  TUNER_BPM_TARGET,
  TUNER_HOLD_SEC,
  TUNER_TARGET_HZ,
  WEATHER_READINGS,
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

// ── 6. m6_projector (視聴覚プロジェクター台形＆ピント補正) ───────────────────

export const mountProjectorTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const getTargets = (w: number): Point2D[] => [
    { x: w / 2 - 140, y: 74 },
    { x: w / 2 + 140, y: 74 },
    { x: w / 2 + 140, y: 234 },
    { x: w / 2 - 140, y: 234 },
  ];

  // Skewed initial corners
  let corners: Point2D[] | null = null;
  let dragIdx: number | null = null;
  let draggingFocus = false;
  let focus = 0.22;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const ensureInit = (w: number) => {
    if (!corners) {
      corners = [
        { x: w / 2 - 108, y: 92 },
        { x: w / 2 + 174, y: 66 },
        { x: w / 2 + 106, y: 214 },
        { x: w / 2 - 172, y: 242 },
      ];
    }
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      ensureInit(w);
      for (let i = 0; i < 4; i++) {
        if (Math.hypot(x - corners![i].x, y - corners![i].y) <= 24) {
          dragIdx = i;
          callbacks.playSfx('pickup');
          return;
        }
      }
      const sx = w / 2 - 130;
      if (y >= 262 && y <= 296 && x >= sx && x <= sx + 260) {
        draggingFocus = true;
        focus = Math.max(0, Math.min(1, (x - sx) / 260));
        return;
      }
      if (x >= w / 2 - 74 && x <= w / 2 + 74 && y >= h - 48 && y <= h - 14) {
        const targets = getTargets(w);
        if (areProjectorCornersAligned(corners!, targets) && isProjectorFocusSharp(focus)) {
          done = true;
          doneTimer = 0.6;
          callbacks.onStep(2, 2);
          callbacks.playSfx('complete');
        } else {
          callbacks.playSfx('error');
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      if (dragIdx !== null && corners) {
        corners[dragIdx] = {
          x: Math.max(36, Math.min(w - 36, x)),
          y: Math.max(54, Math.min(252, y)),
        };
      } else if (draggingFocus) {
        focus = Math.max(0, Math.min(1, (x - (w / 2 - 130)) / 260));
      }
    },
    onUp: () => {
      dragIdx = null;
      draggingFocus = false;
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
    ensureInit(w);
    const targets = getTargets(w);
    const cornersOk = areProjectorCornersAligned(corners!, targets);
    const focusOk = isProjectorFocusSharp(focus);
    const allOk = cornersOk && focusOk;

    ctx.fillStyle = '#182220';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      allOk ? '台形＆ピント一致！下の「固定」を押そう' : '四隅を点線枠へ合わせ → フォーカスを緑帯へ',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Target black screen border
    ctx.strokeStyle = 'rgba(245,206,82,0.85)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(w / 2 - 140, 74, 280, 160);
    ctx.setLineDash([]);

    // Projected quadrilateral
    ctx.fillStyle = '#F1EFEA';
    ctx.strokeStyle = cornersOk ? ENGINE_COLORS.sage : '#94A3B8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(corners![0].x, corners![0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners![i].x, corners![i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sample projected text with focus blur simulation
    const midX = (corners![0].x + corners![1].x + corners![2].x + corners![3].x) / 4;
    const midY = (corners![0].y + corners![1].y + corners![2].y + corners![3].y) / 4;
    const blurAmt = Math.abs(focus - PROJECTOR_FOCUS_TARGET) * 10;
    ctx.save();
    ctx.filter = blurAmt > 0.35 ? `blur(${blurAmt.toFixed(1)}px)` : 'none';
    ctx.fillStyle = '#1E2D27';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('放課後 視聴覚室', midX, midY - 12);
    ctx.font = '13px sans-serif';
    ctx.fillText('ピント確認テスト', midX, midY + 14);
    ctx.restore();

    // Corner handles
    corners!.forEach((pt, i) => {
      const ok = Math.hypot(pt.x - targets[i].x, pt.y - targets[i].y) <= 10;
      ctx.fillStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Focus slider
    const sx = w / 2 - 130;
    ctx.fillStyle = '#283B33';
    ctx.beginPath();
    ctx.roundRect(sx, 270, 260, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(107,163,141,0.75)';
    ctx.fillRect(sx + (PROJECTOR_FOCUS_TARGET - 0.08) * 260, 272, 0.16 * 260, 14);
    ctx.fillStyle = ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.arc(sx + focus * 260, 279, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('ピント', sx - 12, 279);

    ctx.fillStyle = allOk ? ENGINE_COLORS.sage : '#334155';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 74, h - 48, 148, 34, 9);
    ctx.fill();
    ctx.fillStyle = allOk ? '#1E2D27' : ENGINE_COLORS.cream;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('固定', w / 2, h - 31);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m6_darkroom (写真部暗室・現像液タイム引き上げ) ────────────────────────

export const mountDarkroomTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let stage: 'develop' | 'stop' | 'fix' | 'hang' = 'develop';
  let devSec = 0;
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
      if (x >= w / 2 - 96 && x <= w / 2 + 96 && y >= h - 78 && y <= h - 30) {
        if (stage === 'develop') {
          const res = judgeDarkroomLift(devSec);
          if (res === 'ok') {
            stage = 'stop';
            callbacks.playSfx('snap');
            callbacks.onStep(1, 4);
          } else {
            notice = res === 'under' ? '早すぎ！（白飛び）やり直し' : '遅すぎ！（黒潰れ）やり直し';
            noticeTimer = 1.1;
            devSec = 0;
            callbacks.playSfx('error');
          }
        } else if (stage === 'stop') {
          stage = 'fix';
          callbacks.playSfx('snap');
          callbacks.onStep(2, 4);
        } else if (stage === 'fix') {
          stage = 'hang';
          callbacks.playSfx('snap');
          callbacks.onStep(3, 4);
        } else if (stage === 'hang') {
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(4, 4);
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
    if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - dt);
    if (stage === 'develop' && !done) {
      devSec += dt;
      if (devSec > 16.5) {
        notice = '黒潰れ！自動リセット';
        noticeTimer = 1.1;
        devSec = 0;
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
    // Red safelight darkroom ambiance
    ctx.fillStyle = '#2B0E0E';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#521C1C';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    const titles = {
      develop: `① 現像液で 10.0〜13.0秒 の間に引き上げ (${devSec.toFixed(1)}秒)`,
      stop: '② 停止液トレイへ浸ける',
      fix: '③ 定着液トレイへ浸ける',
      hang: '④ クリップへ吊り干して完了！',
    };

    drawChip(
      ctx,
      w / 2,
      24,
      noticeTimer > 0 ? notice : titles[stage],
      noticeTimer > 0 ? 'rgba(180,62,52,0.94)' : 'rgba(62,18,18,0.92)',
      ENGINE_COLORS.yellow
    );

    // Developing tray
    ctx.fillStyle = '#421616';
    ctx.strokeStyle = '#8A3A3A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 140, 74, 280, 168, 12);
    ctx.fill();
    ctx.stroke();

    // Emerging photo paper
    const darkness = stage === 'develop' ? Math.min(1, devSec / 13.5) : 0.85;
    ctx.fillStyle = '#EFE6E6';
    ctx.fillRect(w / 2 - 74, 96, 148, 122);
    ctx.fillStyle = `rgba(30, 8, 8, ${darkness.toFixed(2)})`;
    ctx.fillRect(w / 2 - 64, 108, 128, 84);

    // Subtle school roof silhouette emerging inside print
    if (darkness > 0.25 && darkness < 0.96) {
      ctx.fillStyle = `rgba(245, 206, 82, ${((1 - Math.abs(darkness - 0.78)) * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(w / 2, 134, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Optimal timing bar during develop
    if (stage === 'develop') {
      const bx = w / 2 - 130;
      ctx.fillStyle = '#1E1111';
      ctx.fillRect(bx, 254, 260, 14);
      ctx.fillStyle = 'rgba(107,163,141,0.7)';
      ctx.fillRect(bx + (DARKROOM_OK_MIN_SEC / 16) * 260, 254, ((DARKROOM_OK_MAX_SEC - DARKROOM_OK_MIN_SEC) / 16) * 260, 14);
      ctx.fillStyle = devSec >= DARKROOM_OK_MIN_SEC && devSec <= DARKROOM_OK_MAX_SEC ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.fillRect(bx, 256, Math.min(260, (devSec / 16) * 260), 10);
    }

    const btnLabels = {
      develop: '今すぐ引き上げ',
      stop: '停止液へ',
      fix: '定着液へ',
      hang: '吊り干し完了',
    };
    const isSweet = stage === 'develop' && devSec >= DARKROOM_OK_MIN_SEC && devSec <= DARKROOM_OK_MAX_SEC;
    ctx.fillStyle = isSweet || stage !== 'develop' ? ENGINE_COLORS.sage : '#334155';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 96, h - 78, 192, 48, 10);
    ctx.fill();
    ctx.fillStyle = isSweet || stage !== 'develop' ? '#1E2D27' : ENGINE_COLORS.cream;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(btnLabels[stage], w / 2, h - 54);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 8. m6_weather (屋上百葉箱の観測ログ転記＆較正) ───────────────────────────

export const mountWeatherTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const inputs = { wind: 0, pressure: 1008, temp: 14 };
  let calOffset = 0.62;
  let draggingCal = false;
  let elapsed = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      WEATHER_READINGS.forEach((wr, i) => {
        const cx = w / 2 - 165 + i * 165;
        const step = wr.id === 'pressure' ? 2 : 1;
        // Minus
        if (x >= cx - 58 && x <= cx - 22 && y >= 182 && y <= 218) {
          inputs[wr.id] = Math.max(wr.min, inputs[wr.id] - step);
          callbacks.playSfx('pickup');
        }
        // Plus
        if (x >= cx + 22 && x <= cx + 58 && y >= 182 && y <= 218) {
          inputs[wr.id] = Math.min(wr.max, inputs[wr.id] + step);
          callbacks.playSfx('pickup');
        }
      });
      // Calibration slider
      const sx = w / 2 - 130;
      if (y >= 246 && y <= 284 && x >= sx && x <= sx + 260) {
        draggingCal = true;
        calOffset = ((x - sx) / 260) * 2 - 1;
      }
      // Submit button
      if (x >= w / 2 - 80 && x <= w / 2 + 80 && y >= h - 52 && y <= h - 16) {
        if (isWeatherLogCorrect(inputs) && isCalibrationZeroOk(calOffset)) {
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(2, 2);
          callbacks.playSfx('complete');
        } else {
          callbacks.playSfx('error');
        }
      }
    },
    onMove: (x) => {
      if (!draggingCal || done) return;
      const sx = surface.getSize().width / 2 - 130;
      calOffset = Math.max(-1, Math.min(1, ((x - sx) / 260) * 2 - 1));
    },
    onUp: () => {
      draggingCal = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    const logOk = isWeatherLogCorrect(inputs);
    const calOk = isCalibrationZeroOk(calOffset);
    const allOk = logOk && calOk;

    drawChip(
      ctx,
      w / 2,
      24,
      allOk ? '記録＆0点較正OK！「記録確定」を押そう' : '3つの計器値と一致させ → 較正バーを中央0点へ',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    WEATHER_READINGS.forEach((wr, i) => {
      const cx = w / 2 - 165 + i * 165;
      const wobble = Math.sin(elapsed * 2.1 + i) * 0.05;
      const norm = (wr.target - wr.min) / (wr.max - wr.min) + wobble * 0.25;
      const ang = Math.PI + Math.max(0, Math.min(1, norm)) * Math.PI;

      // Gauge housing
      ctx.fillStyle = '#1E2D27';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, 128, 46, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Needle
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, 126);
      ctx.lineTo(cx + Math.cos(ang) * 36, 126 + Math.sin(ang) * 36);
      ctx.stroke();

      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 12.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${wr.label}: ${wr.target}${wr.unit}`, cx, 152);

      // Value readout & +/- controls
      const matched = inputs[wr.id] === wr.target;
      ctx.fillStyle = matched ? ENGINE_COLORS.sage : '#F7F2E7';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 58, 178, 116, 40, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`${inputs[wr.id]}`, cx, 198);

      [cx - 41, cx + 41].forEach((bx, bi) => {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(bx - 13, 184, 26, 28, 6);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 15px monospace';
        ctx.fillText(bi === 0 ? '−' : '+', bx, 198);
      });
    });

    // Zero calibration bar
    const sx = w / 2 - 130;
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(sx, 256, 260, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(107,163,141,0.7)';
    ctx.fillRect(sx + 116, 258, 28, 14);
    ctx.fillStyle = calOk ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
    ctx.beginPath();
    ctx.arc(sx + ((calOffset + 1) / 2) * 260, 265, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1E2D27';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('0点較正', sx - 12, 265);

    ctx.fillStyle = allOk ? ENGINE_COLORS.sage : '#334155';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 80, h - 52, 160, 36, 9);
    ctx.fill();
    ctx.fillStyle = allOk ? '#1E2D27' : ENGINE_COLORS.cream;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('記録確定', w / 2, h - 34);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 9. m6_tuner (メトロノーム＆440Hzチューナー2軸同期) ───────────────────────

export const mountTunerTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let hz = 428;
  let holdSec = 0;
  let bpm = 84;
  let phase: 'tune' | 'beat' = 'tune';
  let draggingSlider: 'hz' | 'bpm' | null = null;
  let beatClockMs = 0;
  let hitCount = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const sx = w / 2 - 140;
      if (phase === 'tune') {
        if (y >= 244 && y <= 284 && x >= sx && x <= sx + 280) {
          draggingSlider = 'hz';
          hz = Math.round(420 + ((x - sx) / 280) * 40);
        }
      } else {
        if (y >= 200 && y <= 236 && x >= sx && x <= sx + 280) {
          draggingSlider = 'bpm';
          bpm = Math.round(70 + ((x - sx) / 280) * 60);
          return;
        }
        // Beat tap button
        if (x >= w / 2 - 90 && x <= w / 2 + 90 && y >= h - 78 && y <= h - 26) {
          if (!isTunerBpmOk(bpm)) {
            callbacks.playSfx('error');
            return;
          }
          const periodMs = 60000 / bpm;
          const phaseMs = beatClockMs % periodMs;
          const errMs = Math.min(phaseMs, periodMs - phaseMs);
          if (isBeatTimingOk(errMs)) {
            hitCount++;
            callbacks.playSfx('snap');
            callbacks.onStep(hitCount, TUNER_BEATS_REQUIRED);
            if (hitCount >= TUNER_BEATS_REQUIRED) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            }
          } else {
            hitCount = 0;
            callbacks.playSfx('error');
          }
        }
      }
    },
    onMove: (x) => {
      if (!draggingSlider || done) return;
      const sx = surface.getSize().width / 2 - 140;
      const norm = Math.max(0, Math.min(1, (x - sx) / 280));
      if (draggingSlider === 'hz') hz = Math.round(420 + norm * 40);
      else bpm = Math.round(70 + norm * 60);
    },
    onUp: () => {
      draggingSlider = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    beatClockMs += dt * 1000;

    if (phase === 'tune' && !done) {
      if (isTunerFreqOk(hz)) {
        holdSec = Math.min(TUNER_HOLD_SEC, holdSec + dt);
        if (holdSec >= TUNER_HOLD_SEC) {
          phase = 'beat';
          callbacks.playSfx('snap');
          callbacks.onStep(1, 2);
        }
      } else {
        holdSec = Math.max(0, holdSec - dt * 0.6);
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

    const sx = w / 2 - 140;
    if (phase === 'tune') {
      const okHz = isTunerFreqOk(hz);
      drawChip(
        ctx,
        w / 2,
        24,
        `① ペグで ${TUNER_TARGET_HZ}Hz（±2Hz）を2秒キープ (${holdSec.toFixed(1)}s)`,
        'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );
      ctx.fillStyle = okHz ? ENGINE_COLORS.sage : ENGINE_COLORS.cream;
      ctx.font = 'bold 46px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${hz} Hz`, w / 2, 134);

      ctx.fillStyle = '#1E293B';
      ctx.fillRect(sx, 194, 280, 14);
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.fillRect(sx, 194, 280 * (holdSec / TUNER_HOLD_SEC), 14);

      ctx.fillStyle = '#16202A';
      ctx.strokeStyle = 'rgba(241,239,234,0.32)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(sx, 254, 280, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(107,163,141,0.75)';
      ctx.fillRect(sx + ((TUNER_TARGET_HZ - 2 - 420) / 40) * 280, 256, (4 / 40) * 280, 14);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(sx + ((hz - 420) / 40) * 280, 263, 12, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const bpmOk = isTunerBpmOk(bpm);
      drawChip(
        ctx,
        w / 2,
        24,
        `② おもりを ${TUNER_BPM_TARGET}BPM へ → 光る瞬間に4回タップ (${hitCount}/${TUNER_BEATS_REQUIRED})`,
        'rgba(30,45,39,0.92)',
        ENGINE_COLORS.yellow
      );
      const periodMs = 60000 / bpm;
      const phaseMs = beatClockMs % periodMs;
      const nearBeat = Math.min(phaseMs, periodMs - phaseMs) <= 130;

      // Glowing beat lamp
      ctx.fillStyle = nearBeat ? ENGINE_COLORS.yellow : '#334155';
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w / 2, 118, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = nearBeat ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${bpm} BPM`, w / 2, 118);

      // BPM slider
      ctx.fillStyle = '#16202A';
      ctx.strokeStyle = 'rgba(241,239,234,0.32)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(sx, 208, 280, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(107,163,141,0.75)';
      ctx.fillRect(sx + ((TUNER_BPM_TARGET - 4 - 70) / 60) * 280, 210, (8 / 60) * 280, 14);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(sx + ((bpm - 70) / 60) * 280, 217, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bpmOk ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h - 78, 180, 52, 12);
      ctx.fill();
      ctx.fillStyle = bpmOk ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bpmOk ? 'ビート TAP!' : '100 BPMに合わせて', w / 2, h - 52);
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

// ── 10. m6_carry_film (現像フィルムケース運搬→美術/展示室) ──────────────────

export const mountCarryFilmTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const angles = [90, 180, 270, 90];
  const checkedSlots = [false, false, false, false];
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (let i = 0; i < FILM_CANISTER_COUNT; i++) {
        const cx = w / 2 - 150 + i * 100;
        if (!isDeliver) {
          if (Math.hypot(x - cx, y - 186) <= 44) {
            angles[i] = (angles[i] + 90) % 360;
            callbacks.playSfx('rotate');
            const okCnt = angles.filter((a) => a === 0).length;
            callbacks.onStep(okCnt, FILM_CANISTER_COUNT);
            if (areAllCanistersOriented(angles)) {
              done = true;
              doneTimer = 0.6;
              callbacks.playSfx('complete');
            }
            return;
          }
        } else {
          if (Math.hypot(x - cx, y - 186) <= 46 && !checkedSlots[i]) {
            checkedSlots[i] = true;
            callbacks.playSfx('snap');
            const okCnt = checkedSlots.filter(Boolean).length;
            callbacks.onStep(okCnt, FILM_CANISTER_COUNT);
            if (okCnt >= FILM_CANISTER_COUNT) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            }
            return;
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (!isDeliver) {
      drawChip(ctx, w / 2, 24, `遮光パトローネ4本を「↑上向き」に揃えて収納 (${angles.filter((a) => a === 0).length}/4)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      // Aluminum case tray
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 210, 108, 420, 156, 14);
      ctx.fill();
      ctx.stroke();

      angles.forEach((deg, i) => {
        const cx = w / 2 - 150 + i * 100;
        const ok = deg === 0;
        ctx.save();
        ctx.translate(cx, 186);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.fillStyle = ok ? '#283B33' : '#1E293B';
        ctx.strokeStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-28, -42, 56, 84, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.fillRect(-20, -34, 40, 16);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('↑', 0, 14);
        ctx.restore();
      });
    } else {
      drawChip(ctx, w / 2, 24, `ライトボックスに4本を並べて確認チェック (${checkedSlots.filter(Boolean).length}/4)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      // Glowing lightbox
      ctx.fillStyle = '#FFFDF5';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 216, 100, 432, 174, 12);
      ctx.fill();
      ctx.stroke();

      checkedSlots.forEach((ok, i) => {
        const cx = w / 2 - 150 + i * 100;
        ctx.fillStyle = ok ? 'rgba(107,163,141,0.35)' : '#E2E8F0';
        ctx.strokeStyle = ok ? ENGINE_COLORS.sage : '#64748B';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(cx - 34, 134, 68, 106, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${i + 1}`, cx, 162);
        ctx.font = 'bold 24px sans-serif';
        ctx.fillStyle = ok ? '#166534' : '#64748B';
        ctx.fillText(ok ? '✓' : '□', cx, 200);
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
