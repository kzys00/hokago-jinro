import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  ARMOR_SET_TAGS,
  buildArmorPieces,
  isArmorSlotMatch,
  isPoolChemistryOk,
  isRopeTensionOk,
  isSwimAlternateValid,
  isTatamiShugijikiValid,
  POOL_CL_MAX,
  POOL_CL_MIN,
  POOL_DROPS_REQUIRED,
  POOL_HOLD_SEC,
  POOL_PH_MAX,
  POOL_PH_MIN,
  ROPE_TENSION_MAX,
  ROPE_TENSION_MIN,
  SWIM_ITEMS,
  TATAMI_TARGET_HORIZONTAL,
  TatamiCell,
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

// ── 6. m5_tatami (武道場・畳の向き＆祝儀敷き揃え) ──────────────────────────────

export const mountTatamiTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // Start with mismatched orientations
  const cells: TatamiCell[] = TATAMI_TARGET_HORIZONTAL.map((t, i) => ({
    id: i,
    isHorizontal: i % 2 === 0 ? !t : t,
  }));
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getCellRect = (i: number, w: number) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cw = 128;
    const ch = 104;
    const gap = 8;
    const sx = w / 2 - (cw * 3 + gap * 2) / 2;
    return { x: sx + col * (cw + gap), y: 80 + row * (ch + gap), w: cw, h: ch };
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (let i = 0; i < cells.length; i++) {
        const r = getCellRect(i, w);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          cells[i].isHorizontal = !cells[i].isHorizontal;
          callbacks.playSfx('rotate');
          const matches = cells.filter((c, idx) => c.isHorizontal === TATAMI_TARGET_HORIZONTAL[idx]).length;
          callbacks.onStep(Math.max(matches, 6 - matches), 6);
          if (isTatamiShugijikiValid(cells)) {
            done = true;
            doneTimer = 0.65;
            callbacks.playSfx('complete');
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
    drawTaskTrayBackdrop(ctx, w, h, 'wood');
    drawChip(ctx, w / 2, 24, '畳をタップ90°回転して縦横交互の「祝儀敷き」に揃える', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    cells.forEach((cell, i) => {
      const r = getCellRect(i, w);
      const ok = cell.isHorizontal === TATAMI_TARGET_HORIZONTAL[i];
      ctx.fillStyle = ok ? '#B9BE8A' : '#A9B07F';
      ctx.strokeStyle = '#283B33';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 6);
      ctx.fill();
      ctx.stroke();

      // Tatami igusa weave lines showing orientation clearly
      ctx.strokeStyle = 'rgba(40,59,51,0.38)';
      ctx.lineWidth = 2;
      if (cell.isHorizontal) {
        for (let gy = r.y + 18; gy < r.y + r.h - 10; gy += 16) {
          ctx.beginPath();
          ctx.moveTo(r.x + 12, gy);
          ctx.lineTo(r.x + r.w - 12, gy);
          ctx.stroke();
        }
      } else {
        for (let gx = r.x + 18; gx < r.x + r.w - 10; gx += 16) {
          ctx.beginPath();
          ctx.moveTo(gx, r.y + 12);
          ctx.lineTo(gx, r.y + r.h - 12);
          ctx.stroke();
        }
      }

      ctx.fillStyle = 'rgba(241,239,234,0.88)';
      ctx.beginPath();
      ctx.roundRect(r.x + r.w / 2 - 34, r.y + r.h / 2 - 12, 68, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cell.isHorizontal ? '横目 ↔' : '縦目 ↕', r.x + r.w / 2, r.y + r.h / 2 + 0.5);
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

// ── 7. m5_armor (剣道防具棚のセット収納) ──────────────────────────────────────

export const mountArmorRackTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const pieces = buildArmorPieces();
  const displayOrder = [3, 0, 5, 2, 4, 1];
  const placedIds = new Set<string>();
  let selectedId: string | null = null;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      // Pick piece card
      displayOrder.forEach((pi, slotIdx) => {
        const p = pieces[pi];
        if (placedIds.has(p.id)) return;
        const col = slotIdx % 3;
        const row = Math.floor(slotIdx / 3);
        const px = w / 2 - 156 + col * 112;
        const py = 198 + row * 60;
        if (x >= px && x <= px + 96 && y >= py && y <= py + 46) {
          selectedId = p.id;
          callbacks.playSfx('pickup');
        }
      });
      // Place into matching tag rack (#101 / #102 / #103)
      if (selectedId) {
        const piece = pieces.find((p) => p.id === selectedId)!;
        ARMOR_SET_TAGS.forEach((tag, ti) => {
          const rx = w / 2 - 170 + ti * 124;
          if (x >= rx && x <= rx + 100 && y >= 72 && y <= 156) {
            if (isArmorSlotMatch(piece, tag, piece.part)) {
              placedIds.add(piece.id);
              selectedId = null;
              callbacks.playSfx('snap');
              callbacks.onStep(placedIds.size, pieces.length);
              if (placedIds.size >= pieces.length) {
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
    drawChip(ctx, w / 2, 24, `防具を選択 → 同じ名札番号の段へ収納 (${placedIds.size}/${pieces.length})`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

    ARMOR_SET_TAGS.forEach((tag, ti) => {
      const rx = w / 2 - 170 + ti * 124;
      const doneCount = pieces.filter((p) => p.tagNo === tag && placedIds.has(p.id)).length;
      ctx.fillStyle = doneCount === 2 ? ENGINE_COLORS.sage : '#334155';
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(rx, 72, 100, 84, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${tag}`, rx + 50, 102);
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`${doneCount}/2 収納`, rx + 50, 130);
    });

    displayOrder.forEach((pi, slotIdx) => {
      const p = pieces[pi];
      if (placedIds.has(p.id)) return;
      const col = slotIdx % 3;
      const row = Math.floor(slotIdx / 3);
      const px = w / 2 - 156 + col * 112;
      const py = 198 + row * 60;
      const isSel = selectedId === p.id;
      ctx.fillStyle = isSel ? ENGINE_COLORS.yellow : '#E6DFD3';
      ctx.strokeStyle = isSel ? ENGINE_COLORS.blue : ENGINE_COLORS.ink;
      ctx.lineWidth = isSel ? 3.2 : 2;
      ctx.beginPath();
      ctx.roundRect(px, py, 96, 46, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.label, px + 48, py + 23);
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

// ── 8. m5_pool_ph (プール塩素・pH比色調整) ────────────────────────────────────

export const mountPoolPhTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let drops = 0;
  let ph = 6.6;
  let cl = 0.1;
  let holdGreenSec = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      if (drops < POOL_DROPS_REQUIRED) {
        if (Math.hypot(x - w / 2, y - 178) <= 72) {
          drops++;
          callbacks.playSfx('water');
          callbacks.onStep(drops, POOL_DROPS_REQUIRED + 1);
        }
        return;
      }
      if (Math.abs(y - 216) <= 18) {
        if (Math.abs(x - (w / 2 - 140)) <= 24) {
          ph = Math.max(6.2, +(ph - 0.2).toFixed(1));
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 - 44)) <= 24) {
          ph = Math.min(8.4, +(ph + 0.2).toFixed(1));
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 + 44)) <= 24) {
          cl = Math.max(0.0, +(cl - 0.2).toFixed(1));
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 + 140)) <= 24) {
          cl = Math.min(1.6, +(cl + 0.2).toFixed(1));
          callbacks.playSfx('tick');
        }
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (drops >= POOL_DROPS_REQUIRED && !done) {
      if (isPoolChemistryOk(ph, cl)) {
        holdGreenSec += dt;
        if (holdGreenSec >= POOL_HOLD_SEC) {
          done = true;
          doneTimer = 0.6;
          callbacks.onStep(POOL_DROPS_REQUIRED + 1, POOL_DROPS_REQUIRED + 1);
          callbacks.playSfx('complete');
        }
      } else {
        holdGreenSec = 0;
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (drops < POOL_DROPS_REQUIRED) {
      drawChip(ctx, w / 2, 24, `① 試薬スポイトをタップして3滴投入 (${drops}/${POOL_DROPS_REQUIRED})`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      ctx.fillStyle = '#5B82A6';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 58, 128, 116, 108, 14);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('試薬スポイト', w / 2, 182);
    } else {
      const ok = isPoolChemistryOk(ph, cl);
      drawChip(
        ctx,
        w / 2,
        24,
        `② pH ${POOL_PH_MIN}〜${POOL_PH_MAX} / 塩素 ${POOL_CL_MIN}〜${POOL_CL_MAX} を2秒維持`,
        'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );
      // Color comparator swatches
      const phCol = ph >= POOL_PH_MIN && ph <= POOL_PH_MAX ? ENGINE_COLORS.sage : ph < POOL_PH_MIN ? '#EAB308' : '#D4655A';
      const clCol = cl >= POOL_CL_MIN && cl <= POOL_CL_MAX ? ENGINE_COLORS.sage : '#93C5FD';
      [
        { cx: w / 2 - 92, label: `pH ${ph.toFixed(1)}`, col: phCol },
        { cx: w / 2 + 92, label: `塩素 ${cl.toFixed(1)}`, col: clCol },
      ].forEach((b) => {
        ctx.fillStyle = b.col;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(b.cx - 56, 78, 112, 86, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, b.cx, 121);
      });

      // Dial buttons
      const drawAdjust = (cx: number, lbl: string) => {
        ctx.fillStyle = '#283B33';
        ctx.beginPath();
        ctx.roundRect(cx - 72, 198, 144, 36, 8);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('−', cx - 48, 216);
        ctx.fillText(lbl, cx, 216);
        ctx.fillText('＋', cx + 48, 216);
      };
      drawAdjust(w / 2 - 92, 'pH');
      drawAdjust(w / 2 + 92, 'Cl');

      // Hold stability bar
      const gx = w / 2 - 140;
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(gx, h - 54, 280, 18, 9);
      ctx.fill();
      ctx.fillStyle = ok ? ENGINE_COLORS.sage : '#4B5563';
      ctx.beginPath();
      ctx.roundRect(gx + 2, h - 52, Math.min(1, holdGreenSec / POOL_HOLD_SEC) * 276, 14, 7);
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

// ── 9. m5_rope (コースロープの張り直し) ───────────────────────────────────────

export const mountCourseRopeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let hooked = false;
  let tension = 0.25;
  let dragging = false;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getSliderGeom = (w: number, h: number) => ({
    x: w / 2 - 140,
    y: h - 72,
    w: 280,
    h: 22,
  });

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!hooked) {
        if (Math.hypot(x - w / 2, y - 168) <= 78) {
          hooked = true;
          callbacks.playSfx('click_lock');
          callbacks.onStep(1, 2);
        }
        return;
      }
      const sg = getSliderGeom(w, h);
      if (x >= sg.x - 16 && x <= sg.x + sg.w + 16 && y >= sg.y - 20 && y <= sg.y + sg.h + 20) {
        dragging = true;
        tension = Math.max(0, Math.min(1, (x - sg.x) / sg.w));
      }
    },
    onMove: (x) => {
      if (!dragging || done) return;
      const sg = getSliderGeom(surface.getSize().width, surface.getSize().height);
      tension = Math.max(0, Math.min(1, (x - sg.x) / sg.w));
    },
    onUp: () => {
      if (!dragging) return;
      dragging = false;
      if (isRopeTensionOk(tension)) {
        done = true;
        doneTimer = 0.65;
        callbacks.onStep(2, 2);
        callbacks.playSfx('complete');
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
    ctx.fillStyle = '#4B799E';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    drawChip(
      ctx,
      w / 2,
      24,
      !hooked ? '① 外れたフックをタップして壁金具へ安全ロック' : '② ウィンチを緑の適正テンション帯で止める',
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    if (!hooked) {
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 64, 138, 128, 60, 12);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('フック安全ロック', w / 2, 168);
    } else {
      // Dynamic saggy -> taut floating rope line
      const sag = (1 - tension) * 62;
      ctx.strokeStyle = ENGINE_COLORS.cream;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(46, 152);
      ctx.quadraticCurveTo(w / 2, 152 + sag, w - 46, 152);
      ctx.stroke();

      for (let i = 1; i <= 7; i++) {
        const t = i / 8;
        const bx = 46 + (w - 92) * t;
        const by = 152 + 2 * (1 - t) * t * sag;
        ctx.fillStyle = i % 2 === 0 ? '#D4655A' : '#F5CE52';
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      const sg = getSliderGeom(w, h);
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(sg.x, sg.y, sg.w, sg.h, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.85)';
      ctx.fillRect(sg.x + sg.w * ROPE_TENSION_MIN, sg.y + 3, sg.w * (ROPE_TENSION_MAX - ROPE_TENSION_MIN), sg.h - 6);
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(sg.x + sg.w * tension, sg.y + sg.h / 2, 15, 0, Math.PI * 2);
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

// ── 10. m5_carry_towels (更衣室・ビート板＆水泳用具カゴ運搬) ──────────────────

export const mountCarryTowelsTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const stacked: string[] = [];
  let prevKind: (typeof SWIM_ITEMS)[number]['kind'] | null = null;
  let selectedId: string | null = null;
  const hungIds = new Set<string>();
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      if (!isDeliver) {
        SWIM_ITEMS.forEach((it, idx) => {
          if (stacked.includes(it.id)) return;
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const ix = w / 2 - 156 + col * 112;
          const iy = 198 + row * 60;
          if (x >= ix && x <= ix + 96 && y >= iy && y <= iy + 46) {
            if (isSwimAlternateValid(prevKind, it.kind)) {
              stacked.push(it.id);
              prevKind = it.kind;
              callbacks.playSfx('snap');
              callbacks.onStep(stacked.length, SWIM_ITEMS.length);
              if (stacked.length >= SWIM_ITEMS.length) {
                done = true;
                doneTimer = 0.6;
                callbacks.playSfx('complete');
              }
            } else {
              callbacks.playSfx('error');
            }
          }
        });
      } else {
        // Select item then tap matching rack color
        SWIM_ITEMS.forEach((it, idx) => {
          if (hungIds.has(it.id)) return;
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const ix = w / 2 - 156 + col * 112;
          const iy = 198 + row * 60;
          if (x >= ix && x <= ix + 96 && y >= iy && y <= iy + 46) {
            selectedId = it.id;
            callbacks.playSfx('pickup');
          }
        });
        if (selectedId) {
          const item = SWIM_ITEMS.find((i) => i.id === selectedId)!;
          const zones: Array<{ id: 'blue' | 'yellow' | 'green'; label: string }> = [
            { id: 'blue', label: '青ラック' },
            { id: 'yellow', label: '黄ラック' },
            { id: 'green', label: '緑ラック' },
          ];
          zones.forEach((z, zi) => {
            const rx = w / 2 - 166 + zi * 120;
            if (x >= rx && x <= rx + 96 && y >= 76 && y <= 152) {
              if (item.rackZone === z.id) {
                hungIds.add(item.id);
                selectedId = null;
                callbacks.playSfx('snap');
                callbacks.onStep(hungIds.size, SWIM_ITEMS.length);
                if (hungIds.size >= SWIM_ITEMS.length) {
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
      drawChip(ctx, w / 2, 24, `同色が連続しないよう交互にカゴ積み (${stacked.length}/6)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      ctx.fillStyle = 'rgba(140,194,224,0.35)';
      ctx.strokeStyle = ENGINE_COLORS.blue;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 150, 72, 300, 96, 12);
      ctx.fill();
      ctx.stroke();

      stacked.forEach((id, i) => {
        const it = SWIM_ITEMS.find((s) => s.id === id)!;
        ctx.fillStyle = it.color;
        ctx.fillRect(w / 2 - 130 + i * 44, 92, 34, 56);
      });
    } else {
      drawChip(ctx, w / 2, 24, `用具を選択 → 同色の乾燥ラックへ掛置 (${hungIds.size}/6)`, 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      [
        { id: 'blue', label: '青ラック', col: '#5B82A6' },
        { id: 'yellow', label: '黄ラック', col: '#F5CE52' },
        { id: 'green', label: '緑ラック', col: '#6BA38D' },
      ].forEach((z, zi) => {
        const rx = w / 2 - 166 + zi * 120;
        const cnt = SWIM_ITEMS.filter((it) => it.rackZone === z.id && hungIds.has(it.id)).length;
        ctx.fillStyle = z.col;
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(rx, 76, 96, 76, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = z.id === 'yellow' ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(z.label, rx + 48, 102);
        ctx.fillText(`${cnt}/2`, rx + 48, 126);
      });
    }

    SWIM_ITEMS.forEach((it, idx) => {
      if (!isDeliver ? stacked.includes(it.id) : hungIds.has(it.id)) return;
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const ix = w / 2 - 156 + col * 112;
      const iy = 198 + row * 60;
      const isSel = isDeliver && selectedId === it.id;
      ctx.fillStyle = it.color;
      ctx.strokeStyle = isSel ? ENGINE_COLORS.terra : ENGINE_COLORS.ink;
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.beginPath();
      ctx.roundRect(ix, iy, 96, 46, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = it.kind === 'board_yellow' ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, ix + 48, iy + 23);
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
