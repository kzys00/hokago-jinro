import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  checkPianoInputPrefix,
  computeMixerMatchRatio,
  evaluateSketchTrace,
  evalMixerWaveform,
  generatePianoSequence,
  hasMixerClipping,
  isScoreSlotCorrect,
  isSketchFrameAligned,
  MIXER_CLIP_LIMIT,
  MIXER_MATCH_THRESHOLD,
  MIXER_SYNC_HOLD_SEC,
  MixerParams,
  PIANO_KEY_LABELS,
  PIANO_ROUND_LENGTHS,
  REAGENT_VIALS,
  SCORE_SLOTS,
  ScoreSymbol,
  SKETCH_SHADE_MIN_RATIO,
} from './map2TasksLogic';

// ── Shared Canvas UI Helpers ─────────────────────────────────────────────────

function drawLed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  state: 'off' | 'amber' | 'green' | 'red'
) {
  const base =
    state === 'green' ? '#6BA38D' : state === 'amber' ? '#F5CE52' : state === 'red' ? '#D4655A' : '#3B4248';
  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle =
      state === 'green'
        ? 'rgba(107,163,141,0.45)'
        : state === 'amber'
        ? 'rgba(245,206,82,0.45)'
        : 'rgba(212,101,90,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.75, 0, Math.PI * 2);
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

// ── 6. m2_sketch (木炭デッサン構図枠取り＆輪郭トレース) ───────────────────────

export const mountCharcoalSketchTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let stage: 'frame' | 'trace' | 'shade' = 'frame';
  let frameOffX = 48;
  let frameOffY = -28;
  let dragging = false;
  let dragPrevX = 0;
  let dragPrevY = 0;

  // Outline ring nodes around apple still life
  const NODE_COUNT = 28;
  const covered = new Set<number>();
  const tracePts: Array<{ x: number; y: number; ok: boolean }> = [];
  let totalSamples = 0;
  let outSamples = 0;
  let shadeCells = new Set<string>();
  let errFlash = 0;

  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getGuideNode = (idx: number, cx: number, cy: number) => {
    const a = (idx / NODE_COUNT) * Math.PI * 2;
    const rx = 74 + Math.sin(a * 2) * 5;
    const ry = 66 + Math.cos(a * 3) * 4;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      dragging = true;
      dragPrevX = x;
      dragPrevY = y;
      if (stage === 'trace') {
        tracePts.length = 0;
        covered.clear();
        totalSamples = 0;
        outSamples = 0;
      }
      callbacks.playSfx('scrub');
    },
    onMove: (x, y) => {
      if (!dragging || done) return;
      const { width: w, height: h } = surface.getSize();
      const cx = w / 2;
      const cy = h / 2 + 12;

      if (stage === 'frame') {
        frameOffX = Math.max(-90, Math.min(90, frameOffX + (x - dragPrevX)));
        frameOffY = Math.max(-60, Math.min(60, frameOffY + (y - dragPrevY)));
        dragPrevX = x;
        dragPrevY = y;
      } else if (stage === 'trace') {
        let minDist = Infinity;
        for (let i = 0; i < NODE_COUNT; i++) {
          const pt = getGuideNode(i, cx, cy);
          const d = Math.hypot(x - pt.x, y - pt.y);
          if (d < minDist) minDist = d;
          if (d <= 22) covered.add(i);
        }
        const ok = minDist <= 26;
        totalSamples++;
        if (!ok) outSamples++;
        tracePts.push({ x, y, ok });
      } else if (stage === 'shade') {
        // Right lower crescent shadow zone on the apple
        const dx = x - cx;
        const dy = y - cy;
        if (Math.hypot(dx, dy) <= 72 && dx > -4 && dy > -26) {
          const gx = Math.floor(dx / 12);
          const gy = Math.floor(dy / 12);
          shadeCells.add(`${gx},${gy}`);
          if (Math.random() < 0.25) callbacks.playSfx('scrub');
        }
      }
    },
    onUp: () => {
      if (!dragging || done) return;
      dragging = false;
      if (stage === 'frame') {
        if (isSketchFrameAligned(frameOffX, frameOffY)) {
          frameOffX = 0;
          frameOffY = 0;
          stage = 'trace';
          callbacks.playSfx('snap', 1);
          callbacks.onStep(1, 3);
        }
      } else if (stage === 'trace') {
        const res = evaluateSketchTrace(covered.size, NODE_COUNT, outSamples, totalSamples);
        if (res.ok) {
          stage = 'shade';
          callbacks.playSfx('beep_ok');
          callbacks.onStep(2, 3);
        } else {
          errFlash = 0.85;
          callbacks.playSfx('error');
        }
      } else if (stage === 'shade') {
        const ratio = Math.min(1, shadeCells.size / 18);
        if (ratio >= SKETCH_SHADE_MIN_RATIO) {
          done = true;
          doneTimer = 0.9;
          callbacks.onStep(3, 3);
          callbacks.playSfx('complete');
        }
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
    const cx = w / 2;
    const cy = h / 2 + 12;
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    // Sketch paper sheet
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(cx - 170, cy - 122, 340, 244);
    ctx.strokeStyle = '#B8AD9B';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 170, cy - 122, 340, 244);

    // Subtle still-life apple silhouette
    ctx.fillStyle = stage === 'shade' ? 'rgba(130,126,118,0.18)' : 'rgba(130,126,118,0.1)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74, 66, 0, 0, Math.PI * 2);
    ctx.fill();
    // Stem
    ctx.strokeStyle = '#6A5B4C';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 62);
    ctx.quadraticCurveTo(cx + 8, cy - 86, cx + 18, cy - 88);
    ctx.stroke();

    if (stage === 'frame') {
      drawChip(ctx, w / 2, 24, '① 構図枠を中央の緑ガイド枠へドラッグ合わせ', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      // Target rule-of-thirds frame
      ctx.save();
      ctx.strokeStyle = ENGINE_COLORS.sage;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(cx - 110, cy - 86, 220, 172);
      ctx.restore();
      // Draggable frame
      ctx.save();
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 3;
      const fx = cx - 110 + frameOffX;
      const fy = cy - 86 + frameOffY;
      ctx.strokeRect(fx, fy, 220, 172);
      ctx.strokeStyle = 'rgba(212,101,90,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx + 73, fy);
      ctx.lineTo(fx + 73, fy + 172);
      ctx.moveTo(fx + 146, fy);
      ctx.lineTo(fx + 146, fy + 172);
      ctx.moveTo(fx, fy + 57);
      ctx.lineTo(fx + 220, fy + 57);
      ctx.moveTo(fx, fy + 114);
      ctx.lineTo(fx + 220, fy + 114);
      ctx.stroke();
      ctx.restore();
    } else {
      // Guide dots
      ctx.save();
      ctx.strokeStyle = 'rgba(60,55,48,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      for (let i = 0; i <= NODE_COUNT; i++) {
        const pt = getGuideNode(i % NODE_COUNT, cx, cy);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();

      // Charcoal trace stroke
      if (tracePts.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 4;
        for (let i = 1; i < tracePts.length; i++) {
          ctx.strokeStyle = tracePts[i].ok ? '#2B2B2D' : 'rgba(212,101,90,0.75)';
          ctx.beginPath();
          ctx.moveTo(tracePts[i - 1].x, tracePts[i - 1].y);
          ctx.lineTo(tracePts[i].x, tracePts[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (stage === 'trace') {
        const covPct = Math.round((covered.size / NODE_COUNT) * 100);
        const devPct = totalSamples > 0 ? Math.round((outSamples / totalSamples) * 100) : 0;
        drawChip(
          ctx,
          w / 2,
          24,
          errFlash > 0
            ? `ズレ ${devPct}% / 網羅 ${covPct}%（網羅88%以上・ズレ20%未満で一筆書き！）`
            : `② 点線の輪郭を一筆トレース（網羅 ${covPct}% / ズレ ${devPct}%）`,
          errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
          ENGINE_COLORS.yellow
        );
      } else {
        // Shade shadow area
        const ratioPct = Math.min(100, Math.round((shadeCells.size / 18) * 100));
        drawChip(ctx, w / 2, 24, `③ 右下の影面を軽く擦って陰影付け (${ratioPct}%)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        ctx.save();
        ctx.strokeStyle = 'rgba(245,206,82,0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx + 22, cy + 16, 46, -0.4, Math.PI * 0.72);
        ctx.stroke();
        ctx.restore();
        for (const key of shadeCells) {
          const [gx, gy] = key.split(',').map(Number);
          ctx.fillStyle = 'rgba(42,40,38,0.42)';
          ctx.beginPath();
          ctx.arc(cx + gx * 12 + 6, cy + gy * 12 + 6, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '完成！', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 3);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m2_piano (音楽室・3ラウンド記憶鍵盤) ───────────────────────────────────

export const mountPianoMemoryTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let round = 0; // 0, 1, 2
  const sequences = PIANO_ROUND_LENGTHS.map((len) => generatePianoSequence(len));
  let playerInput: number[] = [];
  let mode: 'showing' | 'input' | 'error' = 'showing';
  let litKey: number | null = null;
  let showIdx = 0;
  let showTimer = 0.5;
  let pauseTimer = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getKeyRects = (w: number, h: number) => {
    const gap = 8;
    const kw = Math.min(64, Math.floor((w - 84 - gap * 6) / 7));
    const kh = 186;
    const totalW = kw * 7 + gap * 6;
    const sx = (w - totalW) / 2;
    const sy = Math.max(96, h - kh - 38);
    return PIANO_KEY_LABELS.map((label, i) => ({
      idx: i,
      label,
      x: sx + i * (kw + gap),
      y: sy,
      w: kw,
      h: kh,
    }));
  };

  const replayRound = () => {
    mode = 'showing';
    playerInput = [];
    showIdx = 0;
    showTimer = 0.45;
    litKey = null;
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      // Replay button top-right
      if (x >= w - 104 && x <= w - 20 && y >= 48 && y <= 80 && mode === 'input') {
        replayRound();
        callbacks.playSfx('tap');
        return;
      }
      if (mode !== 'input') return;
      for (const k of getKeyRects(w, h)) {
        if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) {
          litKey = k.idx;
          pauseTimer = 0.22;
          callbacks.playSfx('piano_note', k.idx);
          playerInput.push(k.idx);
          const check = checkPianoInputPrefix(sequences[round], playerInput);
          if (check === 'wrong') {
            mode = 'error';
            pauseTimer = 0.75;
            callbacks.playSfx('error');
          } else if (check === 'round_ok') {
            round++;
            callbacks.onStep(round, PIANO_ROUND_LENGTHS.length);
            if (round >= PIANO_ROUND_LENGTHS.length) {
              done = true;
              doneTimer = 0.9;
              callbacks.playSfx('complete');
            } else {
              callbacks.playSfx('beep_ok');
              mode = 'showing';
              playerInput = [];
              showIdx = 0;
              showTimer = 0.65;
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

    if (!done) {
      if (pauseTimer > 0) {
        pauseTimer -= dt;
        if (pauseTimer <= 0) {
          if (mode === 'error') {
            replayRound();
          } else if (mode === 'input') {
            litKey = null;
          }
        }
      }
      if (mode === 'showing') {
        showTimer -= dt;
        if (showTimer <= 0) {
          const seq = sequences[round];
          if (showIdx < seq.length) {
            litKey = seq[showIdx];
            callbacks.playSfx('piano_note', litKey);
            showIdx++;
            showTimer = 0.56;
          } else {
            litKey = null;
            mode = 'input';
          }
        }
      }
    } else {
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
      mode === 'error'
        ? 'ミス！現行ラウンドをもう一度再生します'
        : mode === 'showing'
        ? `R${Math.min(round + 1, 3)}/3（${PIANO_ROUND_LENGTHS[Math.min(round, 2)]}音）お手本を記憶…`
        : `R${Math.min(round + 1, 3)}/3 同じ順に弾いてください (${playerInput.length}/${sequences[Math.min(round, 2)].length})`,
      mode === 'error' ? 'rgba(180,62,52,0.92)' : 'rgba(20,30,26,0.92)',
      ENGINE_COLORS.yellow
    );

    // 3 round LEDs
    for (let i = 0; i < 3; i++) {
      drawLed(ctx, w / 2 - 36 + i * 36, 62, 8, i < round ? 'green' : i === round ? 'amber' : 'off');
    }

    // Replay button
    if (mode === 'input') {
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.beginPath();
      ctx.roundRect(w - 104, 48, 84, 30, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('もう一度聴く', w - 62, 63);
    }

    // 7 White keys
    for (const k of getKeyRects(w, h)) {
      const active = litKey === k.idx;
      ctx.fillStyle =
        active && mode === 'error'
          ? ENGINE_COLORS.terra
          : active
          ? ENGINE_COLORS.yellow
          : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(k.x, k.y, k.w, k.h, [4, 4, 9, 9]);
      ctx.fill();
      ctx.strokeStyle = active ? '#FFFDF9' : '#262E3D';
      ctx.lineWidth = active ? 3 : 2;
      ctx.stroke();

      ctx.fillStyle = active ? '#1E2D27' : ENGINE_COLORS.ink;
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(k.label, k.x + k.w / 2, k.y + k.h - 28);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '演奏完了！', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, PIANO_ROUND_LENGTHS.length);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 8. m2_score (五線譜の欠損音符配置＆再生検証) ──────────────────────────────

const SCORE_PALETTE: ScoreSymbol[] = [
  { id: 'sym_q_e', kind: 'quarter', beats: 1, pitch: 2, label: 'ミ ♩(1)' },
  { id: 'sym_h_g', kind: 'half', beats: 2, pitch: 4, label: 'ソ 2拍' },
  { id: 'sym_r_1', kind: 'rest', beats: 1, pitch: 2, label: '休符(1)' },
  { id: 'sym_q_c', kind: 'quarter', beats: 1, pitch: 0, label: 'ド ♩(1)' },
];

export const mountScoreNotesTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let selectedSymId: string = SCORE_PALETTE[0].id;
  const placed: Array<ScoreSymbol | null> = SCORE_SLOTS.map(() => null);
  let playing = false;
  let playIdx = 0;
  let playTimer = 0;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getSlotRects = (w: number) => {
    const gap = 16;
    const sw = Math.min(138, Math.floor((w - 88 - gap * 2) / 3));
    const sx = (w - (sw * 3 + gap * 2)) / 2;
    return SCORE_SLOTS.map((slot, i) => ({
      slot,
      idx: i,
      x: sx + i * (sw + gap),
      y: 78,
      w: sw,
      h: 138,
    }));
  };

  const getPaletteRects = (w: number, h: number) => {
    const gap = 10;
    const pw = 96;
    const sx = (w - (pw * SCORE_PALETTE.length + gap * (SCORE_PALETTE.length - 1))) / 2;
    return SCORE_PALETTE.map((sym, i) => ({
      sym,
      x: sx + i * (pw + gap),
      y: h - 102,
      w: pw,
      h: 40,
    }));
  };

  const allCorrect = () => SCORE_SLOTS.every((sl, i) => isScoreSlotCorrect(sl, placed[i]));

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done || playing) return;
      const { width: w, height: h } = surface.getSize();

      // Palette select
      for (const p of getPaletteRects(w, h)) {
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
          selectedSymId = p.sym.id;
          callbacks.playSfx('tap');
          return;
        }
      }

      // Slot place
      for (const s of getSlotRects(w)) {
        if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
          const sym = SCORE_PALETTE.find((it) => it.id === selectedSymId) ?? null;
          if (!sym) return;
          placed[s.idx] = sym;
          callbacks.playSfx(sym.kind === 'rest' ? 'tap' : 'piano_note', sym.pitch);
          const okCount = SCORE_SLOTS.filter((sl, i) => isScoreSlotCorrect(sl, placed[i])).length;
          callbacks.onStep(okCount, SCORE_SLOTS.length + 1);
          return;
        }
      }

      // Play button
      if (x >= w / 2 - 84 && x <= w / 2 + 84 && y >= h - 50 && y <= h - 14) {
        if (allCorrect()) {
          playing = true;
          playIdx = 0;
          playTimer = 0.05;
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

    if (playing && !done) {
      playTimer -= dt;
      if (playTimer <= 0) {
        const melody = [0, 2, 4, 2, 4, 2];
        if (playIdx < melody.length) {
          callbacks.playSfx('piano_note', melody[playIdx]);
          playIdx++;
          playTimer = 0.34;
        } else {
          playing = false;
          done = true;
          doneTimer = 0.7;
          callbacks.onStep(SCORE_SLOTS.length + 1, SCORE_SLOTS.length + 1);
          callbacks.playSfx('complete');
        }
      }
    } else if (done) {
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
      errFlash > 0 ? '4/4拍・音高の不一致があります' : '欠損小節へ正しい音符・休符を配置 → 再生で確認',
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // 3 Measures on cream sheet
    for (const s of getSlotRects(w)) {
      const sym = placed[s.idx];
      const ok = isScoreSlotCorrect(s.slot, sym);
      ctx.fillStyle = '#FBF7EE';
      ctx.beginPath();
      ctx.roundRect(s.x, s.y, s.w, s.h, 6);
      ctx.fill();
      ctx.strokeStyle = ok ? ENGINE_COLORS.sage : sym ? ENGINE_COLORS.terra : '#B5AA97';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // 5 Staff lines
      ctx.strokeStyle = 'rgba(38,46,61,0.38)';
      ctx.lineWidth = 1.2;
      for (let l = 0; l < 5; l++) {
        const ly = s.y + 42 + l * 14;
        ctx.beginPath();
        ctx.moveTo(s.x + 10, ly);
        ctx.lineTo(s.x + s.w - 10, ly);
        ctx.stroke();
      }

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`第${s.idx + 1}小節 (既${s.slot.fixedBeats}/4拍)`, s.x + s.w / 2, s.y + 20);

      // Hint badge
      const hint =
        s.slot.expectedKind === 'quarter'
          ? '不足: ミ ♩(1)'
          : s.slot.expectedKind === 'half'
          ? '不足: ソ 2拍'
          : '不足: 休符(1)';
      ctx.fillStyle = '#536068';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.fillText(hint, s.x + s.w / 2, s.y + s.h - 14);

      if (sym) {
        ctx.fillStyle = '#FBF7EE';
        ctx.beginPath();
        ctx.roundRect(s.x + 14, s.y + 58, s.w - 28, 28, 6);
        ctx.fill();
        ctx.fillStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
        ctx.font = 'bold 14px sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(sym.label, s.x + s.w / 2, s.y + 72);
        if (sym.kind === 'half') {
          // Crisp drawn open half-note glyph accent
          ctx.strokeStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(s.x + s.w / 2 + 28, s.y + 75, 5, 3.6, -0.25, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(s.x + s.w / 2 + 32.5, s.y + 74);
          ctx.lineTo(s.x + s.w / 2 + 32.5, s.y + 62);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = 'rgba(245,206,82,0.28)';
        ctx.strokeStyle = 'rgba(138,101,24,0.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.roundRect(s.x + 16, s.y + 58, s.w - 32, 28, 6);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#735110';
        ctx.font = 'bold 12px sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('ここをタップ', s.x + s.w / 2, s.y + 72);
      }
    }

    // Palette buttons
    for (const p of getPaletteRects(w, h)) {
      const sel = p.sym.id === selectedSymId;
      ctx.fillStyle = sel ? ENGINE_COLORS.yellow : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 7);
      ctx.fill();
      ctx.strokeStyle = sel ? '#1E2D27' : '#73573E';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.sym.label, p.x + p.w / 2, p.y + p.h / 2);
    }

    // Play verify button
    const ready = allCorrect();
    ctx.fillStyle = ready ? ENGINE_COLORS.sage : '#5C6773';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 84, h - 50, 168, 36, 7);
    ctx.fill();
    ctx.fillStyle = '#FFFDF9';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(playing ? '♪ 再生中…' : '▶ 再生して確認', w / 2, h - 32);

    if (done) drawStamp(ctx, w / 2, h / 2, '楽譜完成！', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, SCORE_SLOTS.length + 1);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 9. m2_mixer (放送室・4ch音響ミキサー波形同期) ─────────────────────────────

export const mountMixerSyncTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const target: MixerParams = {
    mic: 0.45 + Math.random() * 0.3,
    bgm: 0.35 + Math.random() * 0.35,
    se: 0.35 + Math.random() * 0.35,
    master: 0.65 + Math.random() * 0.18,
    eqLow: 0.3 + Math.random() * 0.4,
    eqHigh: 0.3 + Math.random() * 0.4,
  };
  const cur: MixerParams = { mic: 0.2, bgm: 0.8, se: 0.75, master: 0.4, eqLow: 0.5, eqHigh: 0.5 };
  let activeKey: keyof MixerParams | null = null;
  let holdSec = 0;
  let phase = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const CHANNELS: Array<{ key: keyof MixerParams; label: string }> = [
    { key: 'mic', label: 'MIC' },
    { key: 'bgm', label: 'BGM' },
    { key: 'se', label: 'SE' },
    { key: 'master', label: 'MST' },
    { key: 'eqLow', label: 'LOW' },
    { key: 'eqHigh', label: 'HI' },
  ];

  const getFaderRects = (w: number) => {
    const gap = 18;
    const fw = 42;
    const sx = (w - (fw * CHANNELS.length + gap * (CHANNELS.length - 1))) / 2;
    return CHANNELS.map((ch, i) => ({
      ...ch,
      x: sx + i * (fw + gap),
      y: 162,
      w: fw,
      h: 146,
    }));
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (const f of getFaderRects(w)) {
        if (x >= f.x - 8 && x <= f.x + f.w + 8 && y >= f.y - 12 && y <= f.y + f.h + 12) {
          activeKey = f.key;
          cur[f.key] = Math.max(0, Math.min(1, 1 - (y - f.y) / f.h));
          callbacks.playSfx('tick', Math.round(cur[f.key] * 10));
          return;
        }
      }
    },
    onMove: (_x, y) => {
      if (!activeKey || done) return;
      const { width: w } = surface.getSize();
      const f = getFaderRects(w).find((it) => it.key === activeKey);
      if (!f) return;
      cur[activeKey] = Math.max(0, Math.min(1, 1 - (y - f.y) / f.h));
    },
    onUp: () => {
      activeKey = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    phase += dt * 3.8;

    const match = computeMixerMatchRatio(cur, target);
    const clip = hasMixerClipping(cur);
    if (!done) {
      if (match >= MIXER_MATCH_THRESHOLD && !clip) {
        holdSec = Math.min(MIXER_SYNC_HOLD_SEC, holdSec + dt);
        callbacks.onStep(Math.min(1, holdSec / MIXER_SYNC_HOLD_SEC), 1);
        if (holdSec >= MIXER_SYNC_HOLD_SEC) {
          done = true;
          doneTimer = 0.9;
          callbacks.onStep(1, 1);
          callbacks.playSfx('complete');
        }
      } else {
        holdSec = Math.max(0, holdSec - dt * 1.4);
      }
    } else {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    ctx.fillStyle = '#1B242B';
    ctx.fillRect(0, 0, w, h);

    drawChip(
      ctx,
      w / 2,
      22,
      clip
        ? '警告：赤クリップ発生中！フェーダーを下げてください'
        : `波形一致 ${Math.round(match * 100)}%（90%以上を1.5秒キープ）`,
      clip ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      clip ? '#FFFDF9' : ENGINE_COLORS.yellow
    );

    // Oscilloscope monitor
    const mx = 36;
    const my = 44;
    const mw = w - 72;
    const mh = 96;
    ctx.fillStyle = '#0F1B18';
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 8);
    ctx.fill();
    ctx.strokeStyle = clip ? ENGINE_COLORS.terra : '#4A6B5D';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Target dashed cyan waveform
    ctx.save();
    ctx.strokeStyle = 'rgba(124,209,214,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const px = mx + 8 + ((mw - 16) * i) / 80;
      const py = my + mh / 2 + evalMixerWaveform(target, (i / 80) * Math.PI * 2 + phase) * (mh * 0.42);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Live yellow waveform
    ctx.strokeStyle = clip ? ENGINE_COLORS.terra : match >= MIXER_MATCH_THRESHOLD ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const px = mx + 8 + ((mw - 16) * i) / 80;
      const py = my + mh / 2 + evalMixerWaveform(cur, (i / 80) * Math.PI * 2 + phase) * (mh * 0.42);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Hold progress bar
    ctx.fillStyle = '#2B3640';
    ctx.fillRect(mx, my + mh + 6, mw, 6);
    ctx.fillStyle = ENGINE_COLORS.sage;
    ctx.fillRect(mx, my + mh + 6, mw * (holdSec / MIXER_SYNC_HOLD_SEC), 6);

    // 4 Faders + 2 EQ
    for (const f of getFaderRects(w)) {
      const val = cur[f.key];
      const tgt = target[f.key];
      const isClip = val > MIXER_CLIP_LIMIT && f.key !== 'eqLow' && f.key !== 'eqHigh';
      drawLed(ctx, f.x + f.w / 2, f.y - 10, 4.5, isClip ? 'red' : Math.abs(val - tgt) < 0.09 ? 'green' : 'off');
      ctx.fillStyle = '#2A3640';
      ctx.beginPath();
      ctx.roundRect(f.x + f.w / 2 - 5, f.y, 10, f.h, 5);
      ctx.fill();
      // Target subtle tick line on rail
      const ty = f.y + (1 - tgt) * f.h;
      ctx.fillStyle = 'rgba(124,209,214,0.75)';
      ctx.fillRect(f.x + 6, ty - 1.5, f.w - 12, 3);
      // Knob
      const ky = f.y + (1 - val) * f.h;
      ctx.fillStyle = isClip ? ENGINE_COLORS.terra : ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(f.x + 4, ky - 10, f.w - 8, 20, 4);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.label, f.x + f.w / 2, f.y + f.h + 20);
    }

    if (done) drawStamp(ctx, w / 2, h / 2, '放送同期OK', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 1);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 10. m2_carry_reagents (理科室・試薬ケース衝撃注意運搬) ─────────────────────

export const mountCarryReagentsTask: TaskMountFn = (container, ctxInfo, callbacks) => {
  const isDeliver = ctxInfo.stage === 'deliver';
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let done = false;
  let doneTimer = 0;
  let errFlash = 0;
  let rafId = 0;
  let lastTs = performance.now();

  // Pickup state: 4 vials inserted into matching color/hazard slots
  const inserted = new Set<string>();
  let selectedVial: string | null = null;

  // Deliver state: slide case onto horizontal level line -> lock both pins
  let caseOffY = -58;
  let draggingCase = false;
  let levelLocked = false;
  let leftPinLocked = false;
  let rightPinLocked = false;

  const getSlots = (w: number) => {
    const gap = 16;
    const sw = 74;
    const sx = (w - (sw * 4 + gap * 3)) / 2;
    return REAGENT_VIALS.map((v, i) => ({
      vial: v,
      x: sx + i * (sw + gap),
      y: 74,
      w: sw,
      h: 112,
    }));
  };

  const getTrayVials = (w: number, h: number) => {
    const shuffled = [...REAGENT_VIALS].reverse();
    const gap = 16;
    const sw = 74;
    const sx = (w - (sw * 4 + gap * 3)) / 2;
    return shuffled.map((v, i) => ({
      vial: v,
      x: sx + i * (sw + gap),
      y: h - 102,
      w: sw,
      h: 72,
    }));
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      if (!isDeliver) {
        // Pick vial from bottom tray
        for (const tv of getTrayVials(w, h)) {
          if (inserted.has(tv.vial.id)) continue;
          if (x >= tv.x && x <= tv.x + tv.w && y >= tv.y && y <= tv.y + tv.h) {
            selectedVial = tv.vial.id;
            callbacks.playSfx('tap');
            return;
          }
        }
        // Drop into matching top slot
        if (selectedVial) {
          for (const sl of getSlots(w)) {
            if (x >= sl.x && x <= sl.x + sl.w && y >= sl.y && y <= sl.y + sl.h) {
              if (sl.vial.id === selectedVial) {
                inserted.add(sl.vial.id);
                selectedVial = null;
                callbacks.playSfx('snap', inserted.size);
                callbacks.onStep(inserted.size, 4);
                if (inserted.size === 4) {
                  done = true;
                  doneTimer = 0.85;
                  callbacks.playSfx('pickup');
                }
              } else {
                errFlash = 0.7;
                callbacks.playSfx('error');
              }
              return;
            }
          }
        }
      } else {
        if (!levelLocked) {
          if (Math.abs(x - w / 2) <= 130 && Math.abs(y - (h / 2 + caseOffY)) <= 60) {
            draggingCase = true;
            callbacks.playSfx('tap');
          }
        } else {
          // Left & right locking pins
          if (!leftPinLocked && Math.hypot(x - (w / 2 - 148), y - (h / 2 + 4)) <= 32) {
            leftPinLocked = true;
            callbacks.playSfx('click_lock');
          } else if (!rightPinLocked && Math.hypot(x - (w / 2 + 148), y - (h / 2 + 4)) <= 32) {
            rightPinLocked = true;
            callbacks.playSfx('click_lock');
          }
          if (leftPinLocked && rightPinLocked) {
            done = true;
            doneTimer = 0.9;
            callbacks.onStep(3, 3);
            callbacks.playSfx('complete');
          } else {
            callbacks.onStep(1 + (leftPinLocked ? 1 : 0) + (rightPinLocked ? 1 : 0), 3);
          }
        }
      }
    },
    onMove: (_x, y) => {
      if (!isDeliver || levelLocked || !draggingCase || done) return;
      const { height: h } = surface.getSize();
      caseOffY = Math.max(-96, Math.min(40, y - h / 2));
      if (Math.abs(caseOffY) <= 8) {
        caseOffY = 0;
        levelLocked = true;
        draggingCase = false;
        callbacks.playSfx('snap', 2);
        callbacks.onStep(1, 3);
      }
    },
    onUp: () => {
      draggingCase = false;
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
    ctx.fillStyle = '#253139';
    ctx.fillRect(0, 0, w, h);

    if (!isDeliver) {
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0 ? '色・危険度ラベルが一致しません！' : `下の試薬瓶を選択 → 同じ色/ラベル枠へ垂直挿入 (${inserted.size}/4)`,
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(20,30,26,0.9)',
        ENGINE_COLORS.yellow
      );

      // Aluminum case slots
      for (const sl of getSlots(w)) {
        const filled = inserted.has(sl.vial.id);
        ctx.fillStyle = filled ? '#3A4A54' : '#1A232A';
        ctx.beginPath();
        ctx.roundRect(sl.x, sl.y, sl.w, sl.h, 8);
        ctx.fill();
        ctx.strokeStyle = sl.vial.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = sl.vial.color;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sl.vial.hazard, sl.x + sl.w / 2, sl.y + 18);
        if (filled) {
          ctx.fillStyle = sl.vial.color;
          ctx.beginPath();
          ctx.roundRect(sl.x + 18, sl.y + 34, sl.w - 36, 62, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFDF9';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(sl.vial.label, sl.x + sl.w / 2, sl.y + 68);
        }
      }

      // Bottom tray vials
      for (const tv of getTrayVials(w, h)) {
        if (inserted.has(tv.vial.id)) continue;
        const sel = selectedVial === tv.vial.id;
        ctx.fillStyle = tv.vial.color;
        ctx.beginPath();
        ctx.roundRect(tv.x + 10, tv.y, tv.w - 20, tv.h, 8);
        ctx.fill();
        ctx.strokeStyle = sel ? ENGINE_COLORS.yellow : '#FFFDF9';
        ctx.lineWidth = sel ? 3.5 : 1.5;
        ctx.stroke();
        ctx.fillStyle = '#1E252B';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tv.vial.hazard, tv.x + tv.w / 2, tv.y + tv.h / 2 - 6);
        ctx.fillText(tv.vial.label, tv.x + tv.w / 2, tv.y + tv.h / 2 + 10);
      }

      if (done) drawStamp(ctx, w / 2, h / 2, '収納完了', ENGINE_COLORS.sage);
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        levelLocked ? '② 左右のロックピンをタップして固定！' : '① 試薬ケースを緑の水平線へ差し込む',
        'rgba(20,30,26,0.9)',
        ENGINE_COLORS.yellow
      );

      // Green horizontal level guide
      ctx.save();
      ctx.strokeStyle = ENGINE_COLORS.sage;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(48, h / 2 + 4);
      ctx.lineTo(w - 48, h / 2 + 4);
      ctx.stroke();
      ctx.restore();

      // Aluminum case body
      const cy = h / 2 + caseOffY;
      ctx.fillStyle = '#C8D0D6';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 122, cy - 42, 244, 92, 10);
      ctx.fill();
      ctx.strokeStyle = levelLocked ? ENGINE_COLORS.sage : '#4B5563';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#253139';
      ctx.fillRect(w / 2 - 96, cy - 22, 192, 34);
      REAGENT_VIALS.forEach((v, i) => {
        ctx.fillStyle = v.color;
        ctx.fillRect(w / 2 - 78 + i * 44, cy - 16, 26, 22);
      });
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.fillRect(w / 2 - 110, cy + 26, 220, 8);

      // Left / right locking pins
      [
        { px: w / 2 - 148, locked: leftPinLocked, label: '左ピン' },
        { px: w / 2 + 148, locked: rightPinLocked, label: '右ピン' },
      ].forEach(({ px, locked, label }) => {
        ctx.fillStyle = locked ? ENGINE_COLORS.sage : levelLocked ? ENGINE_COLORS.terra : '#5B6770';
        ctx.beginPath();
        ctx.arc(px, h / 2 + 4, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFDF9';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#FFFDF9';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(locked ? 'OK' : label, px, h / 2 + 4);
      });

      if (done) drawStamp(ctx, w / 2, h / 2, '保管完了', ENGINE_COLORS.sage);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, isDeliver ? 3 : 4);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};
