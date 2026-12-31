import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  areGearsMatched,
  areSeminarBookingsResolved,
  ATR_BOOKS,
  BALANCE_HOLD_SEC,
  BALANCE_TARGET_GRAMS,
  BALANCE_WEIGHTS,
  EL_FAULTY_RELAY_INDEX,
  EL_RELAY_WIRES,
  GEAR_PINS,
  GearSize,
  isAtrBookSortedAsc,
  isBalanceMatched,
  SEMINAR_BOOKINGS,
  SEMINAR_ROOMS,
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

// ── 6. m7_clockgear (アトリウム大時計の歯車噛み合わせ) ───────────────────────

export const mountClockGearTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const placed: Array<GearSize | null> = [null, null, null, null, null];
  let selectedSize: GearSize | null = null;
  let running = false;
  let angle = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const sizePool: Array<{ size: GearSize; label: string; r: number }> = [
    { size: 'L', label: '大歯車', r: 30 },
    { size: 'M', label: '中歯車', r: 24 },
    { size: 'S', label: '小歯車', r: 18 },
  ];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done || running) return;
      const { width: w, height: h } = surface.getSize();
      // Select size from bottom tray
      sizePool.forEach((sp, i) => {
        const bx = w / 2 - 150 + i * 150;
        if (Math.hypot(x - bx, y - 246) <= 36) {
          selectedSize = sp.size;
          callbacks.playSfx('pickup');
        }
      });
      // Place into pin
      if (selectedSize) {
        GEAR_PINS.forEach((pin, i) => {
          const px = w / 2 - 180 + i * 90;
          if (Math.hypot(x - px, y - 134) <= 34) {
            if (pin.requiredSize === selectedSize) {
              placed[i] = selectedSize;
              callbacks.playSfx('snap');
              callbacks.onStep(placed.filter(Boolean).length, GEAR_PINS.length);
            } else {
              callbacks.playSfx('error');
            }
          }
        });
      }
      // Power ON button
      if (x >= w / 2 - 78 && x <= w / 2 + 78 && y >= h - 56 && y <= h - 18) {
        if (areGearsMatched(placed)) {
          running = true;
          done = true;
          doneTimer = 0.85;
          callbacks.playSfx('complete');
        } else {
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
    if (running) angle += dt * 3.2;
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    const ready = areGearsMatched(placed);
    drawChip(
      ctx,
      w / 2,
      24,
      ready ? '全5歯車OK！「時計始動 ON」を押そう' : '下の歯車サイズを選択 → 同サイズの軸ピンへ設置',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // 5 gear pins
    GEAR_PINS.forEach((pin, i) => {
      const px = w / 2 - 180 + i * 90;
      const py = 134;
      const pSize = placed[i];
      const radForSize = (s: GearSize) => (s === 'L' ? 30 : s === 'M' ? 24 : 18);
      const rad = radForSize(pSize ?? pin.requiredSize);

      ctx.save();
      ctx.translate(px, py);
      if (pSize) ctx.rotate(i % 2 === 0 ? angle : -angle);
      ctx.fillStyle = pSize ? '#D99B38' : '#283B33';
      ctx.strokeStyle = pSize ? '#1E2D27' : 'rgba(245,206,82,0.75)';
      ctx.lineWidth = pSize ? 2.5 : 2;
      if (!pSize) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (pSize) {
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-rad + 4, 0);
        ctx.lineTo(rad - 4, 0);
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pin.label, px, 180);
    });

    // Size selector pool
    sizePool.forEach((sp, i) => {
      const bx = w / 2 - 150 + i * 150;
      const sel = selectedSize === sp.size;
      ctx.fillStyle = sel ? ENGINE_COLORS.yellow : '#334155';
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(bx - 48, 218, 96, 56, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = sel ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, bx, 246);
    });

    ctx.fillStyle = ready ? ENGINE_COLORS.sage : '#334155';
    ctx.strokeStyle = ready ? '#1E2D27' : 'rgba(241,239,234,0.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 78, h - 56, 156, 38, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ready ? '#1E2D27' : 'rgba(241,239,234,0.82)';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('時計始動 ON', w / 2, h - 37);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 7. m7_seminar (ゼミ予約表ダブルブッキング3組解消) ───────────────────────

export const mountSeminarTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // All 3 start colliding in Room A!
  const assignments: Record<string, 'A' | 'B' | 'C'> = {
    bk1: 'B',
    bk2: 'A',
    bk3: 'A',
  };
  const roomIds: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      SEMINAR_BOOKINGS.forEach((bk, bi) => {
        const ry = 92 + bi * 74;
        roomIds.forEach((rid, ri) => {
          const bx = w / 2 - 20 + ri * 88;
          if (x >= bx && x <= bx + 78 && y >= ry && y <= ry + 48) {
            assignments[bk.id] = rid;
            callbacks.playSfx('snap');
            if (areSeminarBookingsResolved(assignments)) {
              done = true;
              doneTimer = 0.7;
              callbacks.onStep(3, 3);
              callbacks.playSfx('complete');
            }
          }
        });
      });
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
    drawChip(ctx, w / 2, 24, '人数・PJ条件に合う部屋へ割当てて衝突を0件に', 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);

    // Room legend
    SEMINAR_ROOMS.forEach((rm, ri) => {
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(rm.label, w / 2 + 19 + ri * 88, 68);
    });

    SEMINAR_BOOKINGS.forEach((bk, bi) => {
      const ry = 92 + bi * 74;
      const curRoom = SEMINAR_ROOMS.find((r) => r.id === assignments[bk.id])!;
      const dupCount = Object.values(assignments).filter((r) => r === assignments[bk.id]).length;
      const conflict = dupCount > 1 || bk.size > curRoom.capacity || (bk.needsProjector && !curRoom.hasProjector);

      ctx.fillStyle = conflict ? '#FDE8E6' : '#E6F4EE';
      ctx.strokeStyle = conflict ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 252, ry, 218, 48, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(bk.title, w / 2 - 238, ry + 24);

      roomIds.forEach((rid, ri) => {
        const bx = w / 2 - 20 + ri * 88;
        const sel = assignments[bk.id] === rid;
        ctx.fillStyle = sel ? (conflict ? ENGINE_COLORS.terra : ENGINE_COLORS.sage) : '#334155';
        ctx.beginPath();
        ctx.roundRect(bx, ry + 4, 78, 40, 8);
        ctx.fill();
        ctx.fillStyle = sel && !conflict ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${rid}室`, bx + 39, ry + 24);
      });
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

// ── 8. m7_carry_books_atr (図書アトリウム返却カート→ゼミ室棚) ────────────────

export const mountCarryBooksAtrTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  const placedTop: string[] = [];
  const placedBot: string[] = [];
  let selectedId: string | null = null;
  let deliverInserted = [false, false, false, false, false, false];
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const shuffled = [ATR_BOOKS[3], ATR_BOOKS[0], ATR_BOOKS[4], ATR_BOOKS[2], ATR_BOOKS[5], ATR_BOOKS[1]];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      if (!isDeliver) {
        // Select book
        shuffled.forEach((bk, idx) => {
          if (placedTop.includes(bk.id) || placedBot.includes(bk.id)) return;
          const bx = w / 2 - 220 + idx * 74;
          if (x >= bx && x <= bx + 64 && y >= 244 && y <= 308) {
            selectedId = bk.id;
            callbacks.playSfx('pickup');
          }
        });
        if (selectedId) {
          const bk = ATR_BOOKS.find((b) => b.id === selectedId)!;
          if (y >= 74 && y <= 136 && x >= w / 2 - 180 && x <= w / 2 + 180) {
            if (bk.shelf === 'top') {
              placedTop.push(bk.id);
              selectedId = null;
              callbacks.playSfx('snap');
            } else {
              callbacks.playSfx('error');
            }
          } else if (y >= 152 && y <= 214 && x >= w / 2 - 180 && x <= w / 2 + 180) {
            if (bk.shelf === 'bottom') {
              placedBot.push(bk.id);
              selectedId = null;
              callbacks.playSfx('snap');
            } else {
              callbacks.playSfx('error');
            }
          }
          const total = placedTop.length + placedBot.length;
          callbacks.onStep(total, ATR_BOOKS.length);
          if (total >= ATR_BOOKS.length) {
            done = true;
            doneTimer = 0.6;
            callbacks.playSfx('complete');
          }
        }
      } else {
        ATR_BOOKS.forEach((bk, i) => {
          if (deliverInserted[i]) return;
          const bx = w / 2 - 220 + i * 74;
          if (x >= bx && x <= bx + 64 && y >= 132 && y <= 232) {
            const expectedIdx = deliverInserted.filter(Boolean).length;
            if (i === expectedIdx && isAtrBookSortedAsc(ATR_BOOKS.slice(0, i + 1).map((b) => b.code))) {
              deliverInserted[i] = true;
              callbacks.playSfx('snap');
              callbacks.onStep(expectedIdx + 1, ATR_BOOKS.length);
              if (expectedIdx + 1 >= ATR_BOOKS.length) {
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
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    if (!isDeliver) {
      drawChip(ctx, w / 2, 24, `本を選択 →「上=文学 / 下=理工」段へ仕分け (${placedTop.length + placedBot.length}/6)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      [
        { y: 74, label: '上段: 文学 (文)', items: placedTop },
        { y: 152, label: '下段: 理工 (理)', items: placedBot },
      ].forEach((sh) => {
        ctx.fillStyle = '#283B33';
        ctx.strokeStyle = ENGINE_COLORS.cream;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(w / 2 - 180, sh.y, 360, 62, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(sh.label, w / 2 - 166, sh.y + 18);
        sh.items.forEach((id, k) => {
          const bk = ATR_BOOKS.find((b) => b.id === id)!;
          ctx.fillStyle = bk.color;
          ctx.fillRect(w / 2 - 16 + k * 58, sh.y + 12, 50, 38);
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.font = 'bold 10.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(bk.label, w / 2 + 9 + k * 58, sh.y + 34);
        });
      });

      shuffled.forEach((bk, idx) => {
        if (placedTop.includes(bk.id) || placedBot.includes(bk.id)) return;
        const bx = w / 2 - 220 + idx * 74;
        ctx.fillStyle = bk.color;
        ctx.strokeStyle = selectedId === bk.id ? ENGINE_COLORS.yellow : '#1E2D27';
        ctx.lineWidth = selectedId === bk.id ? 3.5 : 2;
        ctx.beginPath();
        ctx.roundRect(bx, 244, 64, 64, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bk.label, bx + 32, 276);
      });
    } else {
      drawChip(ctx, w / 2, 24, `請求番号の昇順（左から文101→理620）で棚へ挿入 (${deliverInserted.filter(Boolean).length}/6)`, 'rgba(30,45,39,0.92)', ENGINE_COLORS.yellow);
      ATR_BOOKS.forEach((bk, i) => {
        const bx = w / 2 - 220 + i * 74;
        const ok = deliverInserted[i];
        ctx.fillStyle = ok ? ENGINE_COLORS.sage : bk.color;
        ctx.strokeStyle = '#1E2D27';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(bx, 132, 64, 100, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ok ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bk.label, bx + 32, 174);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(ok ? '挿入済' : 'タップ', bx + 32, 204);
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

// ── 9. m7_el_panel (別館エレベーター操作盤・配線診断) ────────────────────────

export const mountElPanelTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let faultyFound = false;
  const connected = [false, false, false];
  let testRunning = false;
  let testFloor = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done || testRunning) return;
      const { width: w, height: h } = surface.getSize();
      if (!faultyFound) {
        EL_RELAY_WIRES.forEach((_rw, i) => {
          const ry = 98 + i * 62;
          if (x >= w / 2 - 150 && x <= w / 2 + 150 && y >= ry && y <= ry + 46) {
            if (i === EL_FAULTY_RELAY_INDEX) {
              faultyFound = true;
              callbacks.playSfx('snap');
              callbacks.onStep(1, 3);
            } else {
              callbacks.playSfx('error');
            }
          }
        });
      } else if (connected.some((c) => !c)) {
        EL_RELAY_WIRES.forEach((_rw, i) => {
          const ry = 98 + i * 62;
          if (x >= w / 2 - 150 && x <= w / 2 + 150 && y >= ry && y <= ry + 46 && !connected[i]) {
            connected[i] = true;
            callbacks.playSfx('snap');
            if (connected.every(Boolean)) callbacks.onStep(2, 3);
          }
        });
      } else {
        if (x >= w / 2 - 90 && x <= w / 2 + 90 && y >= h - 76 && y <= h - 28) {
          testRunning = true;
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
    if (testRunning && !done) {
      testFloor += dt * 3.0;
      if (testFloor >= 3.2) {
        done = true;
        doneTimer = 0.4;
        callbacks.onStep(3, 3);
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

    drawChip(
      ctx,
      w / 2,
      24,
      !faultyFound
        ? '① 通電チェッカーで断線している2Fリレーをタップ特定'
        : connected.some((c) => !c)
        ? `② 階数リレー配線3本を繋ぎ直し (${connected.filter(Boolean).length}/3)`
        : '③ テスト上昇ボタンで全階灯を確認！',
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    EL_RELAY_WIRES.forEach((rw, i) => {
      const ry = 98 + i * 62;
      const isBroken = i === EL_FAULTY_RELAY_INDEX && !faultyFound;
      const lit = testRunning && Math.floor(testFloor) >= i;
      ctx.fillStyle = lit ? ENGINE_COLORS.sage : connected[i] ? '#283B33' : '#334155';
      ctx.strokeStyle = !faultyFound
        ? isBroken
          ? ENGINE_COLORS.terra
          : ENGINE_COLORS.sage
        : rw.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 150, ry, 300, 46, 10);
      ctx.fill();
      ctx.stroke();

      // Wire color swatch dot so floor identity stays visible without mimicking fault borders
      ctx.fillStyle = rw.color;
      ctx.strokeStyle = 'rgba(241,239,234,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(w / 2 - 126, ry + 23, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = lit ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(rw.label, w / 2 - 110, ry + 23);

      ctx.textAlign = 'right';
      const statusTxt = !faultyFound
        ? i === EL_FAULTY_RELAY_INDEX
          ? '断線!'
          : '導通OK'
        : connected[i]
        ? '接続済'
        : 'タップ接続';
      ctx.fillStyle = isBroken
        ? '#F28B82'
        : lit
        ? '#1E2D27'
        : !faultyFound
        ? ENGINE_COLORS.sage
        : ENGINE_COLORS.yellow;
      ctx.fillText(statusTxt, w / 2 + 130, ry + 23);
    });

    if (faultyFound && connected.every(Boolean)) {
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, h - 76, 180, 46, 10);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(testRunning ? 'テスト上昇中...' : 'テスト上昇 ON', w / 2, h - 53);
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

// ── 10. m7_balance (理科ゼミ室・精密天秤の分銅釣り合い) ──────────────────────

export const mountBalanceTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let currentGrams = 0;
  let holdSec = 0;
  let tiltAngle = -0.25;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      BALANCE_WEIGHTS.forEach((wg, i) => {
        const bx = w / 2 - 196 + i * 82;
        if (x >= bx && x <= bx + 68 && y >= 242 && y <= 290) {
          currentGrams += wg;
          callbacks.playSfx('snap');
        }
      });
      if (x >= w / 2 - 76 && x <= w / 2 + 76 && y >= h - 52 && y <= h - 18) {
        currentGrams = 0;
        holdSec = 0;
        callbacks.playSfx('pickup');
      }
    },
    onMove: () => {},
    onUp: () => {},
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    const targetTilt = Math.max(-0.28, Math.min(0.28, (currentGrams - BALANCE_TARGET_GRAMS) * 0.015));
    tiltAngle += (targetTilt - tiltAngle) * Math.min(1, dt * 6);

    const matched = isBalanceMatched(currentGrams);
    if (matched && !done) {
      holdSec = Math.min(BALANCE_HOLD_SEC, holdSec + dt);
      if (holdSec >= BALANCE_HOLD_SEC) {
        done = true;
        doneTimer = 0.6;
        callbacks.onStep(2, 2);
        callbacks.playSfx('complete');
      }
    } else if (!matched) {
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
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');
    drawChip(
      ctx,
      w / 2,
      24,
      matched
        ? `釣り合い中！そのまま2秒キープ (${holdSec.toFixed(1)}/${BALANCE_HOLD_SEC.toFixed(1)}s)`
        : `左皿サンプル ${BALANCE_TARGET_GRAMS}g と同じ重さ（現在 ${currentGrams}g）に分銅を乗せる`,
      'rgba(30,45,39,0.92)',
      ENGINE_COLORS.yellow
    );

    // Balance stand, beam, and level hanging pans
    ctx.fillStyle = '#334155';
    ctx.fillRect(w / 2 - 6, 118, 12, 92);
    ctx.fillRect(w / 2 - 48, 202, 96, 12);

    const beamCx = w / 2;
    const beamCy = 126;
    const armLen = 118;
    const panDrop = 46;
    ctx.save();
    ctx.translate(beamCx, beamCy);
    ctx.rotate(tiltAngle);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(-130, -5, 260, 10);
    ctx.restore();

    const drawHangingPan = (endX: number, endY: number, color: string, label: string) => {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - 30, endY + panDrop);
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX + 30, endY + panDrop);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(endX - 38, endY + panDrop, 76, 12, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E2D27';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, endX, endY + panDrop - 4);
    };

    const lx = beamCx - armLen * Math.cos(tiltAngle);
    const ly = beamCy - armLen * Math.sin(tiltAngle);
    const rx = beamCx + armLen * Math.cos(tiltAngle);
    const ry = beamCy + armLen * Math.sin(tiltAngle);
    drawHangingPan(lx, ly, '#5B82A6', `${BALANCE_TARGET_GRAMS}g`);
    drawHangingPan(rx, ry, matched ? ENGINE_COLORS.sage : '#D97B38', `${currentGrams}g`);

    // Weight buttons
    BALANCE_WEIGHTS.forEach((wg, i) => {
      const bx = w / 2 - 196 + i * 82;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, 242, 68, 48, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${wg}g`, bx + 34, 266);
    });

    // Hold bar / Clear button
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 76, h - 52, 152, 34, 8);
    ctx.fill();
    ctx.fillStyle = ENGINE_COLORS.cream;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('分銅を0gにリセット', w / 2, h - 35);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};
