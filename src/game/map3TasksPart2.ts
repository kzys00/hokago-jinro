import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  applyCatchResult,
  FAUCET_TIGHTEN_TARGET_DEG,
  FLOWER_HOLE_COUNT,
  FLOWER_SEEDS_PER_HOLE,
  FlyingItemKind,
  HOSE_TARGET_TURNS,
  isPatternSequenceMatch,
  isScoreboardConfigExact,
  isShedCodeMatch,
  isWaterLevelInGreenBand,
  LEAVES_REQUIRED_COUNT,
  SCOREBOARD_TARGET_PRESETS,
  SCOREBOARD_WIRE_COLORS,
  SHED_LOCK_PUZZLES,
  stepHoseWinding,
  WATER_BAND_MAX,
  WATER_BAND_MIN,
} from './map3TasksLogic';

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

// ── 6. m3_leaves (落ち葉＆紙ヒコーキ網キャッチ) ─────────────────────────────

interface FlyingEntity {
  id: number;
  kind: FlyingItemKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  r: number;
}

export const mountLeavesCatchTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let nextId = 1;
  let score = 0;
  let combo = 0;
  let netX = 280;
  let netY = 180;
  let spawnTimer = 0.25;
  let beeFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const items: FlyingEntity[] = [];

  const spawnItem = (w: number, h: number) => {
    const roll = Math.random();
    const kind: FlyingItemKind =
      roll < 0.16 ? 'bee' : roll < 0.34 ? 'sakura' : roll < 0.56 ? 'plane' : 'leaf';
    const fromLeft = Math.random() < 0.5;
    items.push({
      id: nextId++,
      kind,
      x: fromLeft ? -24 : w + 24,
      y: 66 + Math.random() * Math.max(120, h - 132),
      vx: (fromLeft ? 1 : -1) * (58 + Math.random() * 68),
      vy: (Math.random() - 0.5) * 24,
      phase: Math.random() * Math.PI * 2,
      r: kind === 'bee' ? 16 : kind === 'sakura' ? 15 : 19,
    });
  };

  for (let i = 0; i < 6; i++) {
    const { width: w, height: h } = surface.getSize();
    spawnItem(w, h);
    items[items.length - 1].x = 70 + Math.random() * Math.max(160, w - 140);
  }

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      netX = x;
      netY = y;
      const catchR = 44;
      let caughtAny = false;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (Math.hypot(it.x - x, it.y - y) <= catchR) {
          items.splice(i, 1);
          const next = applyCatchResult(score, combo, it.kind);
          score = next.score;
          combo = next.combo;
          caughtAny = true;
          if (next.comboReset) {
            beeFlash = 0.8;
            callbacks.playSfx('error');
          } else {
            callbacks.playSfx('scale_note', Math.min(9, combo));
          }
          callbacks.onStep(score, LEAVES_REQUIRED_COUNT);
          if (score >= LEAVES_REQUIRED_COUNT) {
            done = true;
            doneTimer = 0.6;
            callbacks.playSfx('complete');
            break;
          }
        }
      }
      if (!caughtAny) callbacks.playSfx('swipe');
    },
    onMove: (x, y) => {
      netX = x;
      netY = y;
    },
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    const { width: w, height: h } = surface.getSize();
    if (beeFlash > 0) beeFlash = Math.max(0, beeFlash - dt);

    if (!done) {
      spawnTimer -= dt;
      if (spawnTimer <= 0 && items.length < 10) {
        spawnItem(w, h);
        spawnTimer = 0.52;
      }
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.phase += dt * 3.4;
        it.x += it.vx * dt;
        it.y += (it.vy + Math.sin(it.phase) * 28) * dt;
        if (it.x < -60 || it.x > w + 60) {
          items.splice(i, 1);
        }
      }
    } else {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    // Sunset sky backdrop
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#5B82A6');
    sky.addColorStop(0.58, '#C88D6B');
    sky.addColorStop(1, '#E2B47D');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      beeFlash > 0
        ? '赤いハチ！コンボリセット（回収数は維持）'
        : `網でタップ回収 ${score}/${LEAVES_REQUIRED_COUNT}　コンボ ${combo}（桜=+2）`,
      beeFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.88)',
      ENGINE_COLORS.yellow
    );

    for (const it of items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(Math.sin(it.phase) * 0.28);
      if (it.kind === 'leaf') {
        ctx.fillStyle = '#C96F3B';
        ctx.strokeStyle = '#5C2F18';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 9, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (it.kind === 'plane') {
        ctx.fillStyle = '#F7F2E7';
        ctx.strokeStyle = '#262E3D';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-14, -11);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-14, 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (it.kind === 'sakura') {
        ctx.fillStyle = '#F9C5D1';
        ctx.strokeStyle = '#B85F78';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(-5, 0, 7, 0, Math.PI * 2);
        ctx.arc(5, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#B85F78';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+2', 0, -13);
      } else {
        // Red bee hazard
        ctx.fillStyle = '#D4655A';
        ctx.strokeStyle = '#262E3D';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#262E3D';
        ctx.fillRect(-4, -8, 4, 16);
        ctx.fillRect(4, -7, 3, 14);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(-2, -10, 7, 4, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Bug-net circle cursor
    ctx.save();
    ctx.translate(netX, netY);
    ctx.strokeStyle = '#F7F2E7';
    ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(247,242,231,0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#9E7B5B';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(26, 26);
    ctx.lineTo(58, 58);
    ctx.stroke();
    ctx.restore();

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m3_flower (花壇の穴掘り・種まき・精密水やり) ─────────────────────────

export const mountFlowerBedTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  type Stage = 'dig' | 'seed' | 'cover' | 'water';
  let stage: Stage = 'dig';
  const digProg = [0, 0, 0];
  const seeds = [0, 0, 0];
  const coverProg = [0, 0, 0];
  let waterLevel = 0;
  let pouring = false;
  let draggingSwipe = false;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getHoleCenters = (w: number) => {
    const gap = Math.min(138, (w - 140) / 2);
    return [0, 1, 2].map((i) => ({ x: w / 2 + (i - 1) * gap, y: 176 }));
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const holes = getHoleCenters(w);
      if (stage === 'dig' || stage === 'cover') {
        draggingSwipe = true;
        return;
      }
      if (stage === 'seed') {
        holes.forEach((hc, idx) => {
          if (Math.hypot(x - hc.x, y - hc.y) <= 44 && seeds[idx] < FLOWER_SEEDS_PER_HOLE) {
            seeds[idx]++;
            callbacks.playSfx('tap');
            const totalSeeds = seeds.reduce((a, b) => a + b, 0);
            callbacks.onStep(totalSeeds, FLOWER_HOLE_COUNT * FLOWER_SEEDS_PER_HOLE);
            if (seeds.every((s) => s >= FLOWER_SEEDS_PER_HOLE)) {
              stage = 'cover';
              callbacks.playSfx('snap');
            }
          }
        });
        return;
      }
      if (stage === 'water') {
        if (Math.hypot(x - w / 2, y - (h - 54)) <= 84) {
          pouring = true;
          callbacks.playSfx('water');
        }
      }
    },
    onMove: (x, y) => {
      if (done || !draggingSwipe) return;
      const holes = getHoleCenters(surface.getSize().width);
      holes.forEach((hc, idx) => {
        if (Math.hypot(x - hc.x, y - hc.y) <= 46) {
          if (stage === 'dig' && digProg[idx] < 1) {
            digProg[idx] = Math.min(1, digProg[idx] + 0.08);
            if (digProg.every((p) => p >= 1)) {
              stage = 'seed';
              callbacks.playSfx('snap');
              callbacks.onStep(1, 4);
            }
          } else if (stage === 'cover' && coverProg[idx] < 1) {
            coverProg[idx] = Math.min(1, coverProg[idx] + 0.08);
            if (coverProg.every((p) => p >= 1)) {
              stage = 'water';
              callbacks.playSfx('snap');
              callbacks.onStep(3, 4);
            }
          }
        }
      });
    },
    onUp: () => {
      draggingSwipe = false;
      if (stage === 'water' && pouring && !done) {
        pouring = false;
        if (isWaterLevelInGreenBand(waterLevel)) {
          done = true;
          doneTimer = 0.7;
          callbacks.onStep(4, 4);
          callbacks.playSfx('complete');
        } else {
          errFlash = 0.9;
          waterLevel = 0;
          callbacks.playSfx('error');
        }
      }
      pouring = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);
    if (stage === 'water' && pouring && !done) {
      waterLevel = Math.min(1, waterLevel + dt * 0.48);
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

    const title =
      stage === 'dig'
        ? '① スコップで3箇所の土を往復スワイプして穴掘り'
        : stage === 'seed'
        ? '② 各穴を2回タップして種まき'
        : stage === 'cover'
        ? '③ 3箇所をスワイプして土をかぶせる'
        : errFlash > 0
        ? '水位が緑帯から外れました！もう一度調整しよう'
        : '④ ジョウロを長押しして緑帯で離す';
    drawChip(ctx, w / 2, 24, title, errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    // Rich flowerbed soil strip
    ctx.fillStyle = '#5E422E';
    ctx.beginPath();
    ctx.roundRect(42, 92, w - 84, 166, 14);
    ctx.fill();
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 4;
    ctx.stroke();

    const holes = getHoleCenters(w);
    holes.forEach((hc, i) => {
      const r = 38;
      if (stage === 'dig') {
        ctx.fillStyle = digProg[i] > 0 ? '#382519' : '#7A583E';
        ctx.beginPath();
        ctx.arc(hc.x, hc.y, r * (0.45 + 0.55 * digProg[i]), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = digProg[i] >= 1 ? ENGINE_COLORS.sage : 'rgba(245,206,82,0.75)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(digProg[i] * 100)}%`, hc.x, hc.y + 4);
      } else if (stage === 'seed') {
        ctx.fillStyle = '#382519';
        ctx.beginPath();
        ctx.arc(hc.x, hc.y, r, 0, Math.PI * 2);
        ctx.fill();
        for (let s = 0; s < seeds[i]; s++) {
          ctx.fillStyle = ENGINE_COLORS.yellow;
          ctx.beginPath();
          ctx.ellipse(hc.x - 10 + s * 20, hc.y, 7, 4.5, 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`種 ${seeds[i]}/${FLOWER_SEEDS_PER_HOLE}`, hc.x, hc.y + 52);
      } else if (stage === 'cover') {
        ctx.fillStyle = coverProg[i] >= 1 ? '#70503A' : '#382519';
        ctx.beginPath();
        ctx.arc(hc.x, hc.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = coverProg[i] >= 1 ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`覆土 ${Math.round(coverProg[i] * 100)}%`, hc.x, hc.y + 52);
      } else {
        ctx.fillStyle = '#70503A';
        ctx.beginPath();
        ctx.arc(hc.x, hc.y, r, 0, Math.PI * 2);
        ctx.fill();
        // Cute tiny sprout popping up when watered in band!
        if (done || isWaterLevelInGreenBand(waterLevel)) {
          ctx.fillStyle = ENGINE_COLORS.sage;
          ctx.beginPath();
          ctx.ellipse(hc.x - 8, hc.y - 12, 9, 5, -0.5, 0, Math.PI * 2);
          ctx.ellipse(hc.x + 8, hc.y - 12, 9, 5, 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });

    if (stage === 'water') {
      // Water gauge bar with green zone
      const gx = w / 2 - 140;
      const gy = h - 98;
      ctx.fillStyle = '#262E3D';
      ctx.beginPath();
      ctx.roundRect(gx, gy, 280, 20, 10);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.85)';
      ctx.fillRect(gx + 280 * WATER_BAND_MIN, gy + 2, 280 * (WATER_BAND_MAX - WATER_BAND_MIN), 16);
      ctx.fillStyle = '#8CC2E0';
      ctx.beginPath();
      ctx.roundRect(gx + 2, gy + 4, Math.max(0, 276 * waterLevel), 12, 6);
      ctx.fill();

      // Pour hold button
      ctx.fillStyle = pouring ? ENGINE_COLORS.sage : ENGINE_COLORS.blue;
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 86, h - 68, 172, 38, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F2E7';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pouring ? '緑帯で指を離す！' : '長押しで水やり', w / 2, h - 49);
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

// ── 8. m3_faucet (外水道パッキン締め＆ホース巻取り) ─────────────────────────

export const mountFaucetHoseTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let stage: 'nuts' | 'reel' = 'nuts';
  const nutDeg = [0, 0];
  let activeNut: number | null = null;
  let lastAng = 0;

  let turns = 0;
  let reelAngle = 0;
  let draggingReel = false;
  let lastReelTs = performance.now();
  let lastReelPct = -1;
  let kinkFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getNutCenters = (w: number, h: number) => [
    { x: w / 2 - 96, y: h / 2 - 4 },
    { x: w / 2 + 96, y: h / 2 - 4 },
  ];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (stage === 'nuts') {
        getNutCenters(w, h).forEach((nc, i) => {
          if (Math.hypot(x - nc.x, y - nc.y) <= 56 && nutDeg[i] < FAUCET_TIGHTEN_TARGET_DEG) {
            activeNut = i;
            lastAng = Math.atan2(y - nc.y, x - nc.x);
          }
        });
      } else {
        if (Math.hypot(x - w / 2, y - (h / 2 + 12)) <= 84) {
          draggingReel = true;
          lastReelTs = performance.now();
          lastAng = Math.atan2(y - (h / 2 + 12), x - w / 2);
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (stage === 'nuts' && activeNut !== null) {
        const nc = getNutCenters(w, h)[activeNut];
        const ang = Math.atan2(y - nc.y, x - nc.x);
        let diff = ang - lastAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        lastAng = ang;
        if (diff > 0) {
          nutDeg[activeNut] = Math.min(FAUCET_TIGHTEN_TARGET_DEG, nutDeg[activeNut] + (diff * 180) / Math.PI);
          if (nutDeg.every((d) => d >= FAUCET_TIGHTEN_TARGET_DEG)) {
            stage = 'reel';
            callbacks.playSfx('click_lock');
            callbacks.onStep(1, 2);
          }
        }
      } else if (stage === 'reel' && draggingReel) {
        const ang = Math.atan2(y - (h / 2 + 12), x - w / 2);
        let diff = ang - lastAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        lastAng = ang;
        if (diff > 0) {
          const now = performance.now();
          const moveDt = Math.max(0.008, Math.min(0.25, (now - lastReelTs) / 1000));
          lastReelTs = now;
          const step = stepHoseWinding(turns, diff, moveDt);
          turns = step.turns;
          reelAngle += diff;
          if (step.kinked) {
            kinkFlash = 0.85;
            callbacks.playSfx('warn_alarm');
          }
          const pct = Math.round((turns / HOSE_TARGET_TURNS) * 100);
          if (pct !== lastReelPct) {
            lastReelPct = pct;
            callbacks.onStep(pct, 100);
          }
          if (step.done) {
            done = true;
            doneTimer = 0.6;
            callbacks.playSfx('complete');
          }
        }
      }
    },
    onUp: () => {
      activeNut = null;
      draggingReel = false;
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (stage === 'nuts') {
      drawChip(ctx, w / 2, 24, '① 2つの水漏れナットを時計回りに回して締め切る', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      getNutCenters(w, h).forEach((nc, i) => {
        const tightened = nutDeg[i] >= FAUCET_TIGHTEN_TARGET_DEG;
        // Pipe & dripping water
        ctx.fillStyle = '#6B7280';
        ctx.fillRect(nc.x - 16, nc.y - 68, 32, 68);
        if (!tightened) {
          const dropY = nc.y + 38 + ((ts * 0.14 + i * 25) % 44);
          ctx.fillStyle = '#5B82A6';
          ctx.beginPath();
          ctx.arc(nc.x, dropY, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        // Hex nut
        ctx.save();
        ctx.translate(nc.x, nc.y);
        ctx.rotate((nutDeg[i] * Math.PI) / 180);
        ctx.fillStyle = tightened ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * Math.PI * 2;
          const px = Math.cos(a) * 32;
          const py = Math.sin(a) * 32;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.fillRect(-3, -24, 6, 14);
        ctx.restore();

        ctx.fillStyle = tightened ? ENGINE_COLORS.sage : ENGINE_COLORS.ink;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tightened ? '止水OK' : `${Math.round((nutDeg[i] / FAUCET_TIGHTEN_TARGET_DEG) * 100)}%`, nc.x, nc.y + 98);
        if (!tightened) {
          ctx.fillStyle = '#5B82A6';
          ctx.font = 'bold 16px sans-serif';
          ctx.fillText('↻', nc.x + 42, nc.y - 26);
        }
      });
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        kinkFlash > 0
          ? '速すぎ！ホースがよじれました（ゆっくり回そう）'
          : `② リールを時計回りにゆっくり巻取り（${turns.toFixed(1)}/${HOSE_TARGET_TURNS}周）`,
        kinkFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      const cx = w / 2;
      const cy = h / 2 + 12;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 0, 76, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ENGINE_COLORS.sage;
      ctx.lineWidth = 10 + (turns / HOSE_TARGET_TURNS) * 14;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2 * Math.min(1, turns / HOSE_TARGET_TURNS));
      ctx.stroke();

      ctx.rotate(reelAngle);
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(66, 0);
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.arc(66, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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

// ── 9. m3_scoreboard (スコアボード配線＆得点セット) ─────────────────────────

export const mountScoreboardTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const target = SCOREBOARD_TARGET_PRESETS[Math.floor(Math.random() * SCOREBOARD_TARGET_PRESETS.length)];
  const current = { red: 0, white: 0, minutes: 0, seconds: 0 };
  const connectedWires = new Set<string>();
  const rightOrder = ['yellow', 'sage', 'red', 'blue'];
  let stage: 'back' | 'front' = 'back';
  let activeWireId: string | null = null;
  let dragX = 0;
  let dragY = 0;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getWireGeom = (w: number) => ({
    leftX: 112,
    rightX: w - 112,
    ys: [98, 152, 206, 260],
  });

  const getDialRects = (w: number) => {
    const cx = w / 2;
    return [
      { key: 'red' as const, label: '赤チーム', x: cx - 150, y: 158, val: current.red, step: 1, max: 20 },
      { key: 'white' as const, label: '白チーム', x: cx - 50, y: 158, val: current.white, step: 1, max: 20 },
      { key: 'minutes' as const, label: '残(分)', x: cx + 50, y: 158, val: current.minutes, step: 1, max: 9 },
      { key: 'seconds' as const, label: '残(秒)', x: cx + 150, y: 158, val: current.seconds, step: 15, max: 45 },
    ];
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (stage === 'back') {
        const g = getWireGeom(w);
        SCOREBOARD_WIRE_COLORS.forEach((wc, idx) => {
          if (connectedWires.has(wc.id)) return;
          if (Math.hypot(x - g.leftX, y - g.ys[idx]) <= 24) {
            activeWireId = wc.id;
            dragX = x;
            dragY = y;
            callbacks.playSfx('pickup');
          }
        });
      } else {
        for (const d of getDialRects(w)) {
          if (Math.abs(x - d.x) <= 38 && y >= d.y - 44 && y <= d.y - 10) {
            current[d.key] = (current[d.key] + d.step) > d.max ? 0 : current[d.key] + d.step;
            callbacks.playSfx('tick');
            return;
          }
          if (Math.abs(x - d.x) <= 38 && y >= d.y + 18 && y <= d.y + 52) {
            current[d.key] = current[d.key] - d.step < 0 ? d.max : current[d.key] - d.step;
            callbacks.playSfx('tick');
            return;
          }
        }
        // Confirm button
        if (x >= w / 2 - 84 && x <= w / 2 + 84 && y >= h - 62 && y <= h - 22) {
          if (isScoreboardConfigExact(current, target)) {
            done = true;
            doneTimer = 0.65;
            callbacks.onStep(2, 2);
            callbacks.playSfx('complete');
          } else {
            errFlash = 0.9;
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
      if (stage !== 'back' || !activeWireId) return;
      const g = getWireGeom(surface.getSize().width);
      const wid = activeWireId;
      activeWireId = null;
      const targetIdx = rightOrder.indexOf(wid);
      if (targetIdx >= 0 && Math.hypot(x - g.rightX, y - g.ys[targetIdx]) <= 30) {
        connectedWires.add(wid);
        callbacks.playSfx('snap');
        if (connectedWires.size >= SCOREBOARD_WIRE_COLORS.length) {
          stage = 'front';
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

    if (stage === 'back') {
      drawChip(ctx, w / 2, 24, `① 背面パネル：4色の信号線を同じ色端子へ接続 (${connectedWires.size}/4)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      const g = getWireGeom(w);
      SCOREBOARD_WIRE_COLORS.forEach((wc, idx) => {
        if (connectedWires.has(wc.id)) {
          const rIdx = rightOrder.indexOf(wc.id);
          ctx.strokeStyle = wc.hex;
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(g.leftX, g.ys[idx]);
          ctx.lineTo(g.rightX, g.ys[rIdx]);
          ctx.stroke();
        }
        ctx.fillStyle = wc.hex;
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(g.leftX, g.ys[idx], 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      rightOrder.forEach((id, rIdx) => {
        const wc = SCOREBOARD_WIRE_COLORS.find((c) => c.id === id)!;
        ctx.fillStyle = wc.hex;
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(g.rightX, g.ys[rIdx], 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      if (activeWireId) {
        const sIdx = SCOREBOARD_WIRE_COLORS.findIndex((c) => c.id === activeWireId);
        const wc = SCOREBOARD_WIRE_COLORS[sIdx];
        ctx.strokeStyle = wc.hex;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(g.leftX, g.ys[sIdx]);
        ctx.lineTo(dragX, dragY);
        ctx.stroke();
      }
    } else {
      const mm = String(target.minutes).padStart(2, '0');
      const ss = String(target.seconds).padStart(2, '0');
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0 ? 'メモの数値と一致していません' : `② メモ通りに設定：赤${target.red}・白${target.white}・残${mm}:${ss}`,
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );
      for (const d of getDialRects(w)) {
        ctx.fillStyle = '#182420';
        ctx.beginPath();
        ctx.roundRect(d.x - 38, d.y - 44, 76, 98, 8);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▲', d.x, d.y - 26);
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.font = 'bold 22px monospace';
        ctx.fillText(String(d.val).padStart(d.key === 'seconds' ? 2 : 1, '0'), d.x, d.y + 4);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('▼', d.x, d.y + 36);
        ctx.fillText(d.label, d.x, d.y + 68);
      }
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 84, h - 62, 168, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('確定セット', w / 2, h - 42);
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

// ── 10. m3_shedlock (体育倉庫3桁ダイヤル＋パターン開錠) ─────────────────────

export const mountShedLockTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const puzzle = SHED_LOCK_PUZZLES[Math.floor(Math.random() * SHED_LOCK_PUZZLES.length)];
  const dial: [number, number, number] = [0, 0, 0];
  let stage: 'dial' | 'pattern' = 'dial';
  let path: number[] = [];
  let drawingPattern = false;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getDots = (w: number, h: number) => {
    const out: Array<{ idx: number; x: number; y: number }> = [];
    const gap = 64;
    const sx = w / 2 - gap;
    const sy = h / 2 - 44;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        out.push({ idx: r * 3 + c, x: sx + c * gap, y: sy + r * gap });
      }
    }
    return out;
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (stage === 'dial') {
        for (let i = 0; i < 3; i++) {
          const dx = w / 2 + (i - 1) * 96;
          if (Math.abs(x - dx) <= 34 && y >= 158 && y <= 194) {
            dial[i] = (dial[i] + 1) % 10;
            callbacks.playSfx('tick');
            return;
          }
          if (Math.abs(x - dx) <= 34 && y >= 232 && y <= 268) {
            dial[i] = (dial[i] + 9) % 10;
            callbacks.playSfx('tick');
            return;
          }
        }
        if (x >= w / 2 - 78 && x <= w / 2 + 78 && y >= h - 58 && y <= h - 20) {
          if (isShedCodeMatch(dial, puzzle.code)) {
            stage = 'pattern';
            callbacks.playSfx('click_lock');
            callbacks.onStep(1, 2);
          } else {
            errFlash = 0.85;
            callbacks.playSfx('error');
          }
        }
      } else {
        drawingPattern = true;
        path = [];
        for (const d of getDots(w, h)) {
          if (Math.hypot(x - d.x, y - d.y) <= 24) {
            path.push(d.idx);
            callbacks.playSfx('tap');
            break;
          }
        }
      }
    },
    onMove: (x, y) => {
      if (stage !== 'pattern' || !drawingPattern || done) return;
      const { width: w, height: h } = surface.getSize();
      for (const d of getDots(w, h)) {
        if (!path.includes(d.idx) && Math.hypot(x - d.x, y - d.y) <= 22) {
          path.push(d.idx);
          callbacks.playSfx('scale_note', path.length);
        }
      }
    },
    onUp: () => {
      if (stage !== 'pattern' || !drawingPattern) return;
      drawingPattern = false;
      if (isPatternSequenceMatch(path, puzzle.pattern)) {
        done = true;
        doneTimer = 0.65;
        callbacks.onStep(2, 2);
        callbacks.playSfx('complete');
      } else if (path.length > 0) {
        errFlash = 0.9;
        path = [];
        callbacks.playSfx('error');
      }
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (stage === 'dial') {
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0 ? '数字が違います！メモの計算を再確認' : '① メモ計算ヒントから3桁ダイヤルを解除',
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );
      // Sticky clue note
      ctx.fillStyle = '#FFF3C4';
      ctx.strokeStyle = '#C9A84C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 150, 52, 300, 86, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      puzzle.clues.forEach((line, i) => ctx.fillText(line, w / 2 - 134, 76 + i * 24));

      for (let i = 0; i < 3; i++) {
        const dx = w / 2 + (i - 1) * 96;
        ctx.fillStyle = '#283B33';
        ctx.beginPath();
        ctx.roundRect(dx - 34, 158, 68, 108, 10);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▲', dx, 180);
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.font = 'bold 28px monospace';
        ctx.fillText(String(dial[i]), dx, 218);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('▼', dx, 254);
      }

      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 78, h - 58, 156, 38, 10);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('開錠チェック', w / 2, h - 39);
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0 ? '順番が違います！ガイドに沿って一筆書き' : `② 一筆書きパターン：${puzzle.patternHint}`,
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );
      const dots = getDots(w, h);
      // Faint dotted hint path
      ctx.strokeStyle = 'rgba(245,206,82,0.48)';
      ctx.lineWidth = 4;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      puzzle.pattern.forEach((idx, i) => {
        const pt = dots[idx];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Active drawn stroke
      if (path.length > 0) {
        ctx.strokeStyle = ENGINE_COLORS.sage;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        path.forEach((idx, i) => {
          const pt = dots[idx];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }

      for (const d of dots) {
        const active = path.includes(d.idx);
        const isStart = d.idx === puzzle.pattern[0];
        ctx.fillStyle = active ? ENGINE_COLORS.sage : isStart ? ENGINE_COLORS.yellow : '#283B33';
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (isStart && !active) {
          ctx.fillStyle = ENGINE_COLORS.ink;
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('始', d.x, d.y);
        }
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
