import {
  ENGINE_COLORS,
  TaskCallbacks,
  TaskMountContext,
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 5. balanceHold — Press & hold to keep needle floating inside a drifting sage window. */
export function mountBalanceHoldEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  let needle = 0.25;
  let vel = 0;
  let holding = false;
  let t = 0;
  let progress = 0;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, 100);

  const render = () => {
    t += 0.016;
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    const zoneCenter = 0.5 + Math.sin(t * (0.7 + ctx.difficulty * 0.2)) * 0.2;
    const zoneHalf = ctx.difficulty === 3 ? 0.12 : 0.16;
    vel += (holding ? 1.55 : -1.25) * 0.016;
    vel *= 0.94;
    needle = clamp(needle + vel, 0.03, 0.97);

    const inside = Math.abs(needle - zoneCenter) <= zoneHalf;
    if (!completed) {
      if (inside) progress = Math.min(1, progress + 0.0085);
      else progress = Math.max(0, progress - 0.003);
      callbacks.onStep(Math.round(progress * 100), 100);
      if (progress >= 1) {
        completed = true;
        callbacks.playSfx('complete');
        window.setTimeout(() => callbacks.onComplete(), 200);
      }
    }

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('長押しで針を緑のゾーン内に保ってください', w / 2, 28);

    const barX = 48;
    const barW = w - 96;
    const barY = h / 2 - 26;
    const barH = 44;

    g.fillStyle = '#18241f';
    g.beginPath();
    g.roundRect(barX, barY, barW, barH, 10);
    g.fill();

    // Target drifting zone
    g.fillStyle = inside ? ENGINE_COLORS.sage : 'rgba(107, 163, 141, 0.55)';
    g.beginPath();
    g.roundRect(barX + (zoneCenter - zoneHalf) * barW, barY + 4, zoneHalf * 2 * barW, barH - 8, 6);
    g.fill();

    // Needle
    const nx = barX + needle * barW;
    g.fillStyle = ENGINE_COLORS.yellow;
    g.fillRect(nx - 4, barY - 8, 8, barH + 16);

    // Charge meter
    g.fillStyle = 'rgba(247,242,231,0.18)';
    g.fillRect(barX, barY + 76, barW, 12);
    g.fillStyle = ENGINE_COLORS.yellow;
    g.fillRect(barX, barY + 76, barW * progress, 12);

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: () => {
      holding = true;
      callbacks.playSfx('tick', 2);
    },
    onMove: () => {},
    onUp: () => {
      holding = false;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 6. waveSync — Dual sliders matching frequency and amplitude of a glowing target sine wave. */
export function mountWaveSyncEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const targetFreq = 3.2;
  const targetAmp = 0.72;
  let freq = 1.6;
  let amp = 0.35;
  let dragKnob: 'freq' | 'amp' | null = null;
  let matchHold = 0;
  let phase = 0;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, 100);

  const render = () => {
    phase += 0.04;
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('2本のスライダーで黄色い波形を緑の線に重ねてください', w / 2, 26);

    const plotX = 36;
    const plotY = 48;
    const plotW = w - 72;
    const plotH = Math.max(120, h - 160);
    const midY = plotY + plotH / 2;

    g.fillStyle = '#15211c';
    g.fillRect(plotX, plotY, plotW, plotH);

    // Target wave
    g.strokeStyle = ENGINE_COLORS.sage;
    g.lineWidth = 4;
    g.beginPath();
    for (let x = 0; x <= plotW; x += 4) {
      const y = midY + Math.sin((x / plotW) * Math.PI * 2 * targetFreq + phase) * (plotH * 0.42 * targetAmp);
      if (x === 0) g.moveTo(plotX + x, y);
      else g.lineTo(plotX + x, y);
    }
    g.stroke();

    // User wave
    const freqErr = Math.abs(freq - targetFreq);
    const ampErr = Math.abs(amp - targetAmp);
    const synced = freqErr < 0.24 && ampErr < 0.09;

    g.strokeStyle = synced ? ENGINE_COLORS.cream : ENGINE_COLORS.yellow;
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= plotW; x += 4) {
      const y = midY + Math.sin((x / plotW) * Math.PI * 2 * freq + phase) * (plotH * 0.42 * amp);
      if (x === 0) g.moveTo(plotX + x, y);
      else g.lineTo(plotX + x, y);
    }
    g.stroke();

    if (!completed) {
      if (synced) matchHold = Math.min(1, matchHold + 0.025);
      else matchHold = Math.max(0, matchHold - 0.03);
      callbacks.onStep(Math.round(matchHold * 100), 100);
      if (matchHold >= 1) {
        completed = true;
        callbacks.playSfx('complete');
        window.setTimeout(() => callbacks.onComplete(), 220);
      }
    }

    // Sliders
    const drawSlider = (y: number, label: string, norm: number) => {
      const sx = 86;
      const sw = w - 122;
      g.fillStyle = ENGINE_COLORS.cream;
      g.font = 'bold 12px sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(label, 34, y);

      g.fillStyle = 'rgba(241,239,234,0.2)';
      g.fillRect(sx, y - 4, sw, 8);
      g.fillStyle = ENGINE_COLORS.yellow;
      g.beginPath();
      g.arc(sx + norm * sw, y, 13, 0, Math.PI * 2);
      g.fill();
    };

    const s1Y = h - 76;
    const s2Y = h - 36;
    drawSlider(s1Y, '周波数', (freq - 1) / 4);
    drawSlider(s2Y, '振幅', (amp - 0.2) / 0.8);

    rafId = window.requestAnimationFrame(render);
  };

  const applyDrag = (x: number) => {
    const { width: w } = surface.getSize();
    const norm = clamp((x - 86) / Math.max(40, w - 122), 0, 1);
    if (dragKnob === 'freq') {
      freq = 1 + norm * 4;
    } else if (dragKnob === 'amp') {
      amp = 0.2 + norm * 0.8;
    }
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      const { height: h } = surface.getSize();
      if (Math.abs(y - (h - 76)) <= 22) {
        dragKnob = 'freq';
        applyDrag(x);
      } else if (Math.abs(y - (h - 36)) <= 22) {
        dragKnob = 'amp';
        applyDrag(x);
      }
    },
    onMove: (x) => {
      if (dragKnob && !completed) applyDrag(x);
    },
    onUp: () => {
      dragKnob = null;
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}

/** 7. sequenceMemory — Audio/visual chime pad pattern memory challenge. */
export function mountSequenceMemoryEngine(
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const len = Math.min(5, Math.max(3, ctx.difficulty + 2));
  const seq = Array.from({ length: len }, (_, i) => (i * 3 + 1) % 4);
  const padColors = [ENGINE_COLORS.terra, ENGINE_COLORS.blue, ENGINE_COLORS.sage, ENGINE_COLORS.yellow];
  let userStep = 0;
  let playingDemo = true;
  let litPad = -1;
  let completed = false;
  let rafId = 0;
  const timers: number[] = [];

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, len);

  const playDemo = () => {
    playingDemo = true;
    userStep = 0;
    seq.forEach((pad, idx) => {
      timers.push(
        window.setTimeout(() => {
          litPad = pad;
          callbacks.playSfx('tone', pad);
        }, 420 + idx * 540)
      );
      timers.push(
        window.setTimeout(() => {
          litPad = -1;
        }, 720 + idx * 540)
      );
    });
    timers.push(
      window.setTimeout(() => {
        playingDemo = false;
      }, 860 + seq.length * 540)
    );
  };

  const getPadRect = (i: number, w: number, h: number) => {
    const bw = Math.min(118, (w - 96) / 2);
    const bh = Math.min(96, (h - 110) / 2);
    const cx = w / 2;
    const cy = h / 2 + 12;
    const col = i % 2;
    const row = Math.floor(i / 2);
    return {
      x: cx + (col === 0 ? -bw - 10 : 10),
      y: cy + (row === 0 ? -bh - 10 : 10),
      w: bw,
      h: bh,
    };
  };

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'board');

    g.fillStyle = ENGINE_COLORS.cream;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText(
      playingDemo ? '光る順番を覚えてください…' : `同じ順番でタップ (${userStep}/${len})`,
      w / 2,
      26
    );

    for (let i = 0; i < 4; i++) {
      const r = getPadRect(i, w, h);
      g.fillStyle = litPad === i ? '#FFF6CE' : padColors[i];
      g.globalAlpha = litPad === i ? 1 : 0.72;
      g.strokeStyle = ENGINE_COLORS.cream;
      g.lineWidth = litPad === i ? 4 : 2;
      g.beginPath();
      g.roundRect(r.x, r.y, r.w, r.h, 12);
      g.fill();
      g.stroke();
      g.globalAlpha = 1;
    }

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (playingDemo || completed) return;
      const { width: w, height: h } = surface.getSize();
      for (let i = 0; i < 4; i++) {
        const r = getPadRect(i, w, h);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          litPad = i;
          callbacks.playSfx('tone', i);
          timers.push(window.setTimeout(() => { if (litPad === i) litPad = -1; }, 170));
          if (seq[userStep] === i) {
            userStep += 1;
            callbacks.onStep(userStep, len);
            if (userStep >= len) {
              completed = true;
              callbacks.playSfx('complete');
              timers.push(window.setTimeout(() => callbacks.onComplete(), 220));
            }
          } else {
            callbacks.playSfx('error');
            callbacks.onStep(0, len);
            timers.push(window.setTimeout(playDemo, 550));
          }
          return;
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  playDemo();
  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    timers.forEach((id) => window.clearTimeout(id));
    unbind();
    surface.dispose();
  };
}

/** 8. ruleSort — Drag cards into matching category bins (with spring-back on wrong bin). */
export function mountRuleSortEngine(
  container: HTMLElement,
  _ctx: TaskMountContext,
  callbacks: TaskCallbacks
): () => void {
  const deck = [
    { id: 0, label: '赤ペン', bin: 0, color: ENGINE_COLORS.terra },
    { id: 1, label: '試験管', bin: 1, color: ENGINE_COLORS.blue },
    { id: 2, label: '赤チョーク', bin: 0, color: ENGINE_COLORS.terra },
    { id: 3, label: 'ビーカー', bin: 1, color: ENGINE_COLORS.blue },
  ];
  let idx = 0;
  let cardX = 0;
  let cardY = 0;
  let dragging = false;
  let completed = false;
  let rafId = 0;

  const surface = createDprCanvasSurface(container);
  callbacks.onStep(0, deck.length);

  const resetCardPos = () => {
    const { width: w, height: h } = surface.getSize();
    cardX = w / 2;
    cardY = h * 0.42;
  };
  resetCardPos();

  const render = () => {
    const { width: w, height: h } = surface.getSize();
    const g = surface.ctx;
    drawTaskTrayBackdrop(g, w, h, 'plaster');

    g.fillStyle = ENGINE_COLORS.ink;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.fillText('カードを左右の正しい分類箱へドラッグ', w / 2, 26);

    const drawBin = (x: number, title: string, color: string) => {
      g.fillStyle = color;
      g.globalAlpha = 0.2;
      g.beginPath();
      g.roundRect(x - 74, h - 104, 148, 76, 12);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = color;
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = ENGINE_COLORS.ink;
      g.font = 'bold 13px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(title, x, h - 66);
    };

    drawBin(w * 0.25, '文房具ボックス', ENGINE_COLORS.terra);
    drawBin(w * 0.75, '実験器具ボックス', ENGINE_COLORS.blue);

    if (!dragging && !completed) {
      cardX += (w / 2 - cardX) * 0.16;
      cardY += (h * 0.42 - cardY) * 0.16;
    }

    if (idx < deck.length) {
      const c = deck[idx];
      g.save();
      g.translate(cardX, cardY);
      g.fillStyle = ENGINE_COLORS.cream;
      g.strokeStyle = c.color;
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(-72, -30, 144, 60, 10);
      g.fill();
      g.stroke();
      g.fillStyle = ENGINE_COLORS.ink;
      g.font = 'bold 15px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(c.label, 0, 0);
      g.restore();
    }

    rafId = window.requestAnimationFrame(render);
  };

  const unbind = bindCapturedPointer(surface.canvas, {
    onDown: (x, y) => {
      if (completed || idx >= deck.length) return;
      if (Math.abs(x - cardX) <= 80 && Math.abs(y - cardY) <= 40) {
        dragging = true;
        callbacks.playSfx('pickup');
      }
    },
    onMove: (x, y) => {
      if (!dragging) return;
      cardX = x;
      cardY = y;
    },
    onUp: (x, y) => {
      if (!dragging || completed) return;
      dragging = false;
      const { width: w, height: h } = surface.getSize();
      if (y > h - 130) {
        const chosenBin = x < w / 2 ? 0 : 1;
        if (chosenBin === deck[idx].bin) {
          idx += 1;
          callbacks.playSfx('snap', idx);
          callbacks.onStep(idx, deck.length);
          resetCardPos();
          if (idx >= deck.length) {
            completed = true;
            callbacks.playSfx('complete');
            window.setTimeout(() => callbacks.onComplete(), 220);
          }
          return;
        }
        callbacks.playSfx('error');
      } else {
        callbacks.playSfx('drop');
      }
    },
  });

  render();
  return () => {
    window.cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
}
