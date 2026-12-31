import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  BALL_PSI_MAX,
  BALL_PSI_MIN,
  buildFigureEightPoint,
  CABLE_REQUIRED_LAPS,
  HOOP_TARGET_HEIGHT_M,
  isBallPsiOk,
  isHoopHeightLockedOk,
  isKinkAngleTooSharp,
  isNextVaultTierValid,
  isStageLightMatched,
  isVaultAligned,
  MIC_TERMINAL_COLORS,
  REEL_GREEN_HOLD_SEC,
  REEL_PULL_TARGET_RATIO,
  REEL_WIND_TARGET_TURNS,
  STAGE_LIGHT_TARGET,
  stepMicReelWind,
  VAULT_TIER_COUNT,
} from './map5TasksLogic';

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

// ── 1. m5_carry_micreel (マイク＆コードリール運搬→ステージ) ────────────────────

export const mountCarryMicReelTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  // Pickup state
  let turns = 0;
  let reelAngle = 0;
  let draggingReel = false;
  let lastAng = 0;
  let lastReelTs = performance.now();
  let lastReelPct = -1;
  let tangleFlash = 0;
  const micsStored = [false, false];

  // Deliver state
  let pullRatio = 0.14;
  let draggingPull = false;
  const connected = new Set<string>();
  const rightOrder = ['blue', 'red', 'yellow'];
  let activeWire: string | null = null;
  let dragX = 0;
  let dragY = 0;
  let holdGreen = false;
  let holdSec = 0;

  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getWireGeom = (w: number) => ({
    leftX: w / 2 - 120,
    rightX: w / 2 + 120,
    ys: [128, 178, 228],
  });

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        if (turns < REEL_WIND_TARGET_TURNS) {
          if (Math.hypot(x - w / 2, y - 186) <= 84) {
            draggingReel = true;
            lastReelTs = performance.now();
            lastAng = Math.atan2(y - 186, x - w / 2);
          }
          return;
        }
        // Store 2 microphones
        [0, 1].forEach((idx) => {
          const mx = w / 2 + (idx === 0 ? -96 : 96);
          if (!micsStored[idx] && Math.hypot(x - mx, y - 190) <= 44) {
            micsStored[idx] = true;
            callbacks.playSfx('snap');
            callbacks.onStep(micsStored.filter(Boolean).length, 2);
            if (micsStored.every(Boolean)) {
              done = true;
              doneTimer = 0.6;
              callbacks.playSfx('complete');
            }
          }
        });
      } else {
        if (pullRatio < REEL_PULL_TARGET_RATIO) {
          const gx = w / 2 - 150;
          if (x >= gx - 20 && x <= gx + 320 && y >= 152 && y <= 212) {
            draggingPull = true;
            pullRatio = Math.max(0.1, Math.min(1, (x - gx) / 300));
          }
          return;
        }
        if (connected.size < 3) {
          const g = getWireGeom(w);
          MIC_TERMINAL_COLORS.forEach((tc, i) => {
            if (!connected.has(tc.id) && Math.hypot(x - g.leftX, y - g.ys[i]) <= 24) {
              activeWire = tc.id;
              dragX = x;
              dragY = y;
              callbacks.playSfx('pickup');
            }
          });
          return;
        }
        // Hold green lamp button
        if (Math.hypot(x - w / 2, y - (h - 90)) <= 56) {
          holdGreen = true;
          holdSec = 0;
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      if (!isDeliver && draggingReel) {
        const ang = Math.atan2(y - 186, x - w / 2);
        let diff = ang - lastAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        lastAng = ang;
        if (diff > 0) {
          const now = performance.now();
          const dtMove = Math.max(0.01, Math.min(0.25, (now - lastReelTs) / 1000));
          lastReelTs = now;
          const res = stepMicReelWind(turns, diff, dtMove);
          turns = res.turns;
          reelAngle += diff;
          if (res.tangled) {
            tangleFlash = 0.85;
            callbacks.playSfx('warn_alarm');
          }
          const pct = Math.round((turns / REEL_WIND_TARGET_TURNS) * 100);
          if (pct !== lastReelPct) {
            lastReelPct = pct;
            callbacks.onStep(pct, 100);
          }
          if (res.done) callbacks.playSfx('snap');
        }
      } else if (isDeliver && draggingPull) {
        pullRatio = Math.max(0.1, Math.min(1, (x - (w / 2 - 150)) / 300));
      } else if (isDeliver && activeWire) {
        dragX = x;
        dragY = y;
      }
    },
    onUp: (x, y) => {
      draggingReel = false;
      draggingPull = false;
      holdGreen = false;
      holdSec = 0;
      if (isDeliver && activeWire) {
        const wid = activeWire;
        activeWire = null;
        const g = getWireGeom(surface.getSize().width);
        const targetIdx = rightOrder.indexOf(wid);
        if (targetIdx >= 0 && Math.hypot(x - g.rightX, y - g.ys[targetIdx]) <= 28) {
          connected.add(wid);
          callbacks.playSfx('snap');
          callbacks.onStep(connected.size, 4);
        } else {
          callbacks.playSfx('error');
        }
      }
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (tangleFlash > 0) tangleFlash = Math.max(0, tangleFlash - dt);
    if (isDeliver && holdGreen && !done) {
      holdSec += dt;
      if (holdSec >= REEL_GREEN_HOLD_SEC) {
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
    drawTaskTrayBackdrop(ctx, w, h, 'board');

    if (!isDeliver) {
      if (turns < REEL_WIND_TARGET_TURNS) {
        drawChip(
          ctx,
          w / 2,
          24,
          tangleFlash > 0
            ? '速すぎ！コードが絡まりました'
            : `① クランクをゆっくり時計回り巻取り (${turns.toFixed(1)}/${REEL_WIND_TARGET_TURNS}周)`,
          tangleFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
          ENGINE_COLORS.yellow
        );
        ctx.save();
        ctx.translate(w / 2, 186);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(241,239,234,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 58, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#D97B38';
        ctx.lineWidth = 10 + (turns / REEL_WIND_TARGET_TURNS) * 12;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2 * (turns / REEL_WIND_TARGET_TURNS));
        ctx.stroke();
        ctx.fillStyle = 'rgba(241,239,234,0.65)';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('↻', 0, -56);
        ctx.rotate(reelAngle);
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(62, 0);
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(62, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        drawChip(ctx, w / 2, 24, `② マイク2本をタップして収納 (${micsStored.filter(Boolean).length}/2)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        [0, 1].forEach((idx) => {
          const mx = w / 2 + (idx === 0 ? -96 : 96);
          ctx.fillStyle = micsStored[idx] ? ENGINE_COLORS.sage : '#334155';
          ctx.strokeStyle = ENGINE_COLORS.cream;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(mx - 42, 142, 84, 96, 12);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.beginPath();
          ctx.arc(mx, 174, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1E2D27';
          ctx.fillRect(mx - 6, 188, 12, 32);
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(micsStored[idx] ? '収納OK' : `マイク${idx + 1}`, mx, 254);
        });
      }
    } else {
      if (pullRatio < REEL_PULL_TARGET_RATIO) {
        drawChip(ctx, w / 2, 24, '① ケーブルを右の赤テープ印まで引き出す →', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        const gx = w / 2 - 150;
        ctx.fillStyle = '#1E2D27';
        ctx.beginPath();
        ctx.roundRect(gx, 172, 300, 18, 9);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.terra;
        ctx.fillRect(gx + 300 * REEL_PULL_TARGET_RATIO, 152, 8, 58);
        ctx.fillStyle = '#F28B82';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('赤テープ印', gx + 300 * REEL_PULL_TARGET_RATIO + 4, 146);
        ctx.fillStyle = '#D97B38';
        ctx.fillRect(gx, 175, 300 * pullRatio, 12);
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.beginPath();
        ctx.arc(gx + 300 * pullRatio, 181, 15, 0, Math.PI * 2);
        ctx.fill();
      } else if (connected.size < 3) {
        drawChip(ctx, w / 2, 24, `② 色端子3本を同色ソケットへドラッグ接続 (${connected.size}/3)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        const g = getWireGeom(w);
        MIC_TERMINAL_COLORS.forEach((tc, i) => {
          if (connected.has(tc.id)) {
            const ri = rightOrder.indexOf(tc.id);
            ctx.strokeStyle = tc.hex;
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(g.leftX, g.ys[i]);
            ctx.lineTo(g.rightX, g.ys[ri]);
            ctx.stroke();
          }
          ctx.fillStyle = tc.hex;
          ctx.strokeStyle = ENGINE_COLORS.cream;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(g.leftX, g.ys[i], 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        rightOrder.forEach((id, ri) => {
          const tc = MIC_TERMINAL_COLORS.find((c) => c.id === id)!;
          ctx.fillStyle = tc.hex;
          ctx.strokeStyle = ENGINE_COLORS.cream;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(g.rightX, g.ys[ri], 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        if (activeWire) {
          const si = MIC_TERMINAL_COLORS.findIndex((c) => c.id === activeWire);
          ctx.strokeStyle = MIC_TERMINAL_COLORS[si].hex;
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(g.leftX, g.ys[si]);
          ctx.lineTo(dragX, dragY);
          ctx.stroke();
        }
      } else {
        drawChip(ctx, w / 2, 24, '③ 緑ランプボタンを0.6秒長押しして通電確認', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        const pct = Math.min(1, holdSec / REEL_GREEN_HOLD_SEC);
        ctx.fillStyle = holdGreen ? ENGINE_COLORS.sage : '#3A6B58';
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w / 2, h - 90, 50, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(w / 2, h - 90, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(holdGreen ? '確認中…' : '長押し確認', w / 2, h - 90);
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

// ── 2. m5_stage_light (ステージ照明パネル角度＆色合わせ) ───────────────────────

export const mountStageLightTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const state = {
    spot1X: 112,
    spot1Y: 130,
    spot2X: 488,
    spot2Y: 126,
    warmth: 0.25,
    iris: 0.9,
    faderOn: false,
  };
  let dragTarget: 's1' | 's2' | 'warm' | 'iris' | null = null;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getTargets = (w: number) => ({
    t1: { x: w / 2 - 74, y: 128 },
    t2: { x: w / 2 + 64, y: 138 },
  });

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (Math.hypot(x - state.spot1X, y - state.spot1Y) <= 34) {
        dragTarget = 's1';
        callbacks.playSfx('pickup');
      } else if (Math.hypot(x - state.spot2X, y - state.spot2Y) <= 34) {
        dragTarget = 's2';
        callbacks.playSfx('pickup');
      } else if (y >= 224 && y <= 254 && x >= w / 2 - 140 && x <= w / 2 + 140) {
        dragTarget = 'warm';
        state.warmth = Math.max(0, Math.min(1, (x - (w / 2 - 140)) / 280));
      } else if (y >= 264 && y <= 294 && x >= w / 2 - 140 && x <= w / 2 + 140) {
        dragTarget = 'iris';
        state.iris = Math.max(0.3, Math.min(1, 0.3 + ((x - (w / 2 - 140)) / 280) * 0.7));
      } else if (x >= w / 2 - 76 && x <= w / 2 + 76 && y >= h - 48 && y <= h - 14) {
        const { t1, t2 } = getTargets(w);
        if (isStageLightMatched(state, t1, t2)) {
          state.faderOn = true;
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(2, 2);
          callbacks.playSfx('complete');
        } else {
          callbacks.playSfx('error');
        }
      }
    },
    onMove: (x, y) => {
      if (!dragTarget || done) return;
      const { width: w } = surface.getSize();
      if (dragTarget === 's1') {
        state.spot1X = Math.max(44, Math.min(w - 44, x));
        state.spot1Y = Math.max(66, Math.min(198, y));
      } else if (dragTarget === 's2') {
        state.spot2X = Math.max(44, Math.min(w - 44, x));
        state.spot2Y = Math.max(66, Math.min(198, y));
      } else if (dragTarget === 'warm') {
        state.warmth = Math.max(0, Math.min(1, (x - (w / 2 - 140)) / 280));
      } else if (dragTarget === 'iris') {
        state.iris = Math.max(0.3, Math.min(1, 0.3 + ((x - (w / 2 - 140)) / 280) * 0.7));
      }
    },
    onUp: () => {
      dragTarget = null;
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
    ctx.fillStyle = '#182220';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    const { t1, t2 } = getTargets(w);
    const matched = isStageLightMatched(state, t1, t2);
    drawChip(
      ctx,
      w / 2,
      24,
      matched ? '照準＆色一致！下の「フェーダーON」を押そう' : '2灯を点線枠へドラッグ → 色温度・絞りを緑帯へ',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Stage floor backdrop
    ctx.fillStyle = '#3B2C22';
    ctx.fillRect(36, 58, w - 72, 154);

    // Target circles
    [
      { pt: t1, label: '演台' },
      { pt: t2, label: '中央' },
    ].forEach((tg) => {
      ctx.strokeStyle = 'rgba(245,206,82,0.8)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(tg.pt.x, tg.pt.y, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tg.label, tg.pt.x, tg.pt.y + 40);
    });

    // Dynamic beam color from warmth slider
    const rCol = Math.round(140 + state.warmth * 115);
    const gCol = Math.round(195 + state.warmth * 25);
    const bCol = Math.round(250 - state.warmth * 135);
    const beamR = 20 + state.iris * 26;
    [
      { x: state.spot1X, y: state.spot1Y },
      { x: state.spot2X, y: state.spot2Y },
    ].forEach((sp) => {
      ctx.fillStyle = `rgba(${rCol},${gCol},${bCol},0.55)`;
      ctx.strokeStyle = `rgb(${rCol},${gCol},${bCol})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, beamR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Sliders: warmth & iris
    const drawSlider = (y: number, label: string, normVal: number, targetNorm: number) => {
      const sx = w / 2 - 140;
      ctx.fillStyle = '#283B33';
      ctx.beginPath();
      ctx.roundRect(sx, y, 280, 18, 9);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.85)';
      ctx.fillRect(sx + (targetNorm - 0.1) * 280, y + 2, 0.2 * 280, 14);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(sx + normVal * 280, y + 9, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(label, sx - 12, y + 13);
    };
    drawSlider(230, '色温度', state.warmth, STAGE_LIGHT_TARGET.warmth);
    drawSlider(270, '絞り', (state.iris - 0.3) / 0.7, (STAGE_LIGHT_TARGET.iris - 0.3) / 0.7);

    ctx.fillStyle = matched ? ENGINE_COLORS.sage : '#334155';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 76, h - 48, 152, 34, 9);
    ctx.fill();
    ctx.fillStyle = matched ? '#1E2D27' : ENGINE_COLORS.cream;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('フェーダーON', w / 2, h - 31);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 3. m5_cable (マイクケーブル8の字巻き収納) ─────────────────────────────────

export const mountCableFigure8Task: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let progressLaps = 0;
  let tracing = false;
  let prevAng: number | null = null;
  let kinkFlash = 0;
  let strapped = false;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (progressLaps >= CABLE_REQUIRED_LAPS) {
        if (Math.hypot(x - w / 2, y - h / 2) <= 78) {
          strapped = true;
          done = true;
          doneTimer = 0.6;
          callbacks.onStep(CABLE_REQUIRED_LAPS + 1, CABLE_REQUIRED_LAPS + 1);
          callbacks.playSfx('complete');
        }
        return;
      }
      tracing = true;
      prevAng = Math.atan2(y - (h / 2 + 6), x - w / 2);
    },
    onMove: (x, y) => {
      if (!tracing || done || progressLaps >= CABLE_REQUIRED_LAPS) return;
      const { width: w, height: h } = surface.getSize();
      const ang = Math.atan2(y - (h / 2 + 6), x - w / 2);
      if (prevAng !== null) {
        if (isKinkAngleTooSharp(prevAng, ang)) {
          kinkFlash = 0.7;
          callbacks.playSfx('error');
        } else {
          let diff = Math.abs(ang - prevAng);
          while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
          progressLaps = Math.min(CABLE_REQUIRED_LAPS, progressLaps + diff / (Math.PI * 2));
          callbacks.onStep(Math.floor(progressLaps), CABLE_REQUIRED_LAPS + 1);
        }
      }
      prevAng = ang;
    },
    onUp: () => {
      tracing = false;
      prevAng = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (kinkFlash > 0) kinkFlash = Math.max(0, kinkFlash - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    const lapsDone = progressLaps >= CABLE_REQUIRED_LAPS;
    drawChip(
      ctx,
      w / 2,
      24,
      kinkFlash > 0
        ? '折れ警告！滑らかに8の字を描こう'
        : lapsDone
        ? '② 中央をタップしてマジックテープ結束'
        : `① 8の字ルートを滑らかに5周なぞる (${Math.floor(progressLaps)}/${CABLE_REQUIRED_LAPS})`,
      kinkFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    const cx = w / 2;
    const cy = h / 2 + 8;
    // Dashed figure-8 guide
    ctx.strokeStyle = 'rgba(245,206,82,0.75)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const p = buildFigureEightPoint(cx, cy, 152, 130, (i / 80) * Math.PI * 2);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Active coiled black cable progress
    const totalPts = Math.round((progressLaps / CABLE_REQUIRED_LAPS) * 80);
    if (totalPts > 1) {
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= totalPts; i++) {
        const p = buildFigureEightPoint(cx, cy, 152, 130, (i / 80) * Math.PI * 2);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    if (lapsDone) {
      ctx.fillStyle = strapped ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(cx - 26, cy - 42, 52, 84, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(strapped ? '結束済' : '結束', cx, cy);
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

// ── 4. m5_vault (跳び箱5段の積上げ＆安全マット敷き) ───────────────────────────

export const mountVaultBoxTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let matPlaced = false;
  let stacked = 0;
  // Scrambled order buttons representing tier numbers 5 (widest) down to 1 (top)
  const tierOrder = [3, 5, 1, 4, 2];
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!matPlaced) {
        if (Math.hypot(x - w / 2, y - 224) <= 120) {
          matPlaced = true;
          callbacks.playSfx('snap');
          callbacks.onStep(1, VAULT_TIER_COUNT + 1);
        }
        return;
      }
      // Tap tier buttons widest (5) -> narrowest (1)
      tierOrder.forEach((tierNo, idx) => {
        if (tierNo > VAULT_TIER_COUNT - stacked) return;
        const bx = w / 2 - 170 + idx * 85;
        const by = h - 54;
        if (x >= bx - 36 && x <= bx + 36 && y >= by - 22 && y <= by + 22) {
          if (isNextVaultTierValid(stacked, tierNo) && isVaultAligned(w / 2, w / 2)) {
            stacked++;
            callbacks.playSfx('drop');
            callbacks.onStep(1 + stacked, VAULT_TIER_COUNT + 1);
            if (stacked >= VAULT_TIER_COUNT) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            }
          } else {
            errFlash = 0.85;
            callbacks.playSfx('error');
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
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);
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
      errFlash > 0
        ? '順番違い！幅の広い5段目から下へ積もう'
        : !matPlaced
        ? '① 安全マット＆踏切板のマーク位置をタップ設置'
        : `② 広い順（5→4→3→2→1）に積上げ (${stacked}/5)`,
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Safety mat spot
    ctx.fillStyle = matPlaced ? '#6BA38D' : 'rgba(107,163,141,0.28)';
    ctx.strokeStyle = matPlaced ? ENGINE_COLORS.cream : ENGINE_COLORS.yellow;
    ctx.setLineDash(matPlaced ? [] : [6, 4]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 140, 214, 280, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (!matPlaced) {
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('タップで安全マット設置', w / 2, 236);
    }

    // Stacked vault box tiers
    for (let i = 0; i < stacked; i++) {
      const tierNo = VAULT_TIER_COUNT - i;
      const tw = 96 + tierNo * 26;
      const ty = 190 - i * 26;
      ctx.fillStyle = tierNo === 1 ? '#D4655A' : i % 2 === 0 ? '#E6CFA0' : '#D4B47A';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - tw / 2, ty, tw, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${tierNo}段目`, w / 2, ty + 12);
    }

    // Remaining tier picker buttons
    if (matPlaced) {
      tierOrder.forEach((tierNo, idx) => {
        const already = tierNo > VAULT_TIER_COUNT - stacked;
        if (already) return;
        const bx = w / 2 - 170 + idx * 85;
        const by = h - 54;
        ctx.fillStyle = '#283B33';
        ctx.strokeStyle = ENGINE_COLORS.yellow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx - 36, by - 22, 72, 44, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${tierNo}段`, bx, by);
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

// ── 5. m5_hoop (バスケリング3.05m昇降＆空気圧調整) ────────────────────────────

export const mountHoopTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let heightM = 2.65;
  let pinLocked = false;
  let psi = 5.4;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!pinLocked) {
        if (y >= 200 && y <= 240) {
          if (Math.abs(x - (w / 2 - 90)) <= 46) {
            heightM = Math.max(2.5, +(heightM - 0.05).toFixed(2));
            callbacks.playSfx('tick');
          } else if (Math.abs(x - (w / 2 + 90)) <= 46) {
            heightM = Math.min(3.3, +(heightM + 0.05).toFixed(2));
            callbacks.playSfx('tick');
          }
        } else if (x >= w / 2 - 74 && x <= w / 2 + 74 && y >= h - 56 && y <= h - 18) {
          if (isHoopHeightLockedOk(heightM)) {
            pinLocked = true;
            callbacks.playSfx('click_lock');
            callbacks.onStep(1, 2);
          } else {
            callbacks.playSfx('error');
          }
        }
      } else {
        // Pump button (+0.8 PSI) & bleed button (-0.5 PSI)
        if (x >= w / 2 - 140 && x <= w / 2 - 10 && y >= 210 && y <= 254) {
          psi = Math.min(11.0, +(psi + 0.8).toFixed(1));
          callbacks.playSfx('swipe');
        } else if (x >= w / 2 + 10 && x <= w / 2 + 140 && y >= 210 && y <= 254) {
          psi = Math.max(4.0, +(psi - 0.5).toFixed(1));
          callbacks.playSfx('tap');
        } else if (x >= w / 2 - 74 && x <= w / 2 + 74 && y >= h - 56 && y <= h - 18) {
          if (isBallPsiOk(psi)) {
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

    if (!pinLocked) {
      const okH = isHoopHeightLockedOk(heightM);
      drawChip(ctx, w / 2, 24, '① バスケリングを3.05mに調整してピン固定', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      // Simple hoop elevation visual
      const rimY = 178 - (heightM - 2.5) * 90;
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(w / 2 - 6, rimY, 12, 185 - rimY);
      ctx.fillStyle = '#FFFDF5';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2.5;
      ctx.fillRect(w / 2 - 42, rimY - 34, 84, 42);
      ctx.strokeRect(w / 2 - 42, rimY - 34, 84, 42);
      ctx.strokeStyle = '#D97B38';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 18, rimY + 6);
      ctx.lineTo(w / 2 + 18, rimY + 6);
      ctx.stroke();

      ctx.fillStyle = okH ? ENGINE_COLORS.sage : ENGINE_COLORS.ink;
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${heightM.toFixed(2)} m`, w / 2, 224);

      ctx.fillStyle = '#283B33';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 136, 200, 92, 40, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(w / 2 + 44, 200, 92, 40, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('− 0.05m', w / 2 - 90, 220);
      ctx.fillText('＋ 0.05m', w / 2 + 90, 220);

      ctx.fillStyle = okH ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 74, h - 56, 148, 38, 10);
      ctx.fill();
      ctx.fillStyle = okH ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.fillText('ピン固定', w / 2, h - 37);
    } else {
      const okP = isBallPsiOk(psi);
      drawChip(ctx, w / 2, 24, `② ボール空気圧を7.5〜8.5 PSI緑帯へ（現在 ${psi.toFixed(1)} PSI）`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      // Gauge bar 4..11
      const gx = w / 2 - 140;
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(gx, 118, 280, 24, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.85)';
      ctx.fillRect(
        gx + ((BALL_PSI_MIN - 4) / 7) * 280,
        121,
        ((BALL_PSI_MAX - BALL_PSI_MIN) / 7) * 280,
        18
      );
      const kx = gx + ((psi - 4) / 7) * 280;
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(kx, 130, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 210, 130, 44, 9);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(w / 2 + 10, 210, 130, 44, 9);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ポンプ注入 +0.8', w / 2 - 75, 232);
      ctx.fillText('空気抜き −0.5', w / 2 + 75, 232);

      ctx.fillStyle = okP ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 74, h - 56, 148, 38, 10);
      ctx.fill();
      ctx.fillStyle = okP ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.fillText('調整完了', w / 2, h - 37);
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
