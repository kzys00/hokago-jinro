import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  BARCODE_REQUIRED_COUNT,
  blendPaintCounts,
  canPackReturnBook,
  computeColorMatchPct,
  computeMicroscopeBlur,
  createShelfInsertPuzzle,
  DdcBook,
  FRAME_LEVEL_HOLD_SEC,
  getBarcodeScanFeedback,
  isCallNumberBetween,
  isDdcListSorted,
  isFrameLevel,
  isMicroscopeFocused,
  MICROSCOPE_CELL_COUNT,
  PAINT_TARGETS,
  PAINT_TUBES,
  RETURN_BOOKS_POOL,
  ReturnBook,
  shuffleDdcBooks,
} from './map2TasksLogic';

// ── Shared Canvas UI Helpers ─────────────────────────────────────────────────

function drawLed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  state: 'off' | 'amber' | 'green' | 'red',
  pulse = 0
) {
  const base =
    state === 'green' ? '#6BA38D' : state === 'amber' ? '#F5CE52' : state === 'red' ? '#D4655A' : '#3B4248';
  ctx.save();
  if (state !== 'off') {
    ctx.fillStyle =
      state === 'green'
        ? 'rgba(107,163,141,0.48)'
        : state === 'amber'
        ? 'rgba(245,206,82,0.48)'
        : 'rgba(212,101,90,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r * (1.7 + pulse * 0.25), 0, Math.PI * 2);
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
  if (state !== 'off') {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.26, 0, Math.PI * 2);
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

// ── 1. m2_carry_books (図書返却箱運搬＆昇順棚戻し) ─────────────────────────────

export const mountCarryBooksTask: TaskMountFn = (container, ctxInfo, callbacks) => {
  const isDeliver = ctxInfo.stage === 'deliver';
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let done = false;
  let doneTimer = 0;
  let elapsed = 0;
  let errFlash = 0;
  let errMsg = '';
  let rafId = 0;
  let lastTs = performance.now();

  // Pickup state: open hatch -> pack 5 books thickest-first
  let postOpen = false;
  const remaining: ReturnBook[] = [...RETURN_BOOKS_POOL].sort(() => Math.random() - 0.5);
  const packed: ReturnBook[] = [];

  // Deliver state: choose ascending book for shelf gap -> tighten bookend
  const puzzle = createShelfInsertPuzzle();
  let insertedId: string | null = null;
  let bookendOffset = 58; // slides down to 0
  let draggingBookend = false;

  const getPileRects = (w: number, h: number) => {
    const gap = 10;
    const bw = 76;
    const sx = w / 2 - 220;
    return remaining.map((b, i) => ({
      book: b,
      x: Math.max(24, sx + (i % 3) * (bw + gap)),
      y: 96 + Math.floor(i / 3) * 76,
      w: bw,
      h: Math.max(28, b.thickness + 18),
    }));
  };

  const getCandidateRects = (w: number, h: number) => {
    const cw = 84;
    const ch = 48;
    const gap = 16;
    const sx = (w - (cw * 3 + gap * 2)) / 2;
    return puzzle.candidates.map((c, i) => ({
      cand: c,
      x: sx + i * (cw + gap),
      y: h - 92,
      w: cw,
      h: ch,
    }));
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      if (!isDeliver) {
        if (!postOpen) {
          if (x >= w / 2 - 120 && x <= w / 2 + 120 && y >= h / 2 - 70 && y <= h / 2 + 70) {
            postOpen = true;
            callbacks.playSfx('latch', 1);
            callbacks.onStep(1, 6);
          }
          return;
        }
        for (const r of getPileRects(w, h)) {
          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
            if (canPackReturnBook(remaining, r.book.id)) {
              const idx = remaining.findIndex((b) => b.id === r.book.id);
              if (idx >= 0) {
                packed.push(remaining.splice(idx, 1)[0]);
                callbacks.playSfx('toss', packed.length);
                callbacks.onStep(1 + packed.length, 6);
                if (remaining.length === 0) {
                  done = true;
                  doneTimer = 0.8;
                  callbacks.playSfx('pickup');
                }
              }
            } else {
              errFlash = 0.85;
              errMsg = '太い本から順に下へ詰めてください';
              callbacks.playSfx('error');
            }
            return;
          }
        }
      } else {
        if (!insertedId) {
          for (const rc of getCandidateRects(w, h)) {
            if (x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h) {
              if (isCallNumberBetween(puzzle.leftCall, rc.cand.callNo, puzzle.rightCall)) {
                insertedId = rc.cand.id;
                callbacks.playSfx('snap', 2);
                callbacks.onStep(1, 2);
              } else {
                errFlash = 0.85;
                errMsg = `${puzzle.leftCall} と ${puzzle.rightCall} の間を選んでください`;
                callbacks.playSfx('error');
              }
              return;
            }
          }
        } else {
          const beX = w / 2 + 122 + bookendOffset;
          const beY = 128;
          if (Math.abs(x - beX) <= 36 && Math.abs(y - beY) <= 78) {
            draggingBookend = true;
            callbacks.playSfx('tap');
          }
        }
      }
    },
    onMove: (x) => {
      if (!isDeliver || !insertedId || !draggingBookend || done) return;
      const { width: w } = surface.getSize();
      bookendOffset = Math.max(0, Math.min(72, x - (w / 2 + 122)));
      if (bookendOffset <= 6) {
        bookendOffset = 0;
        draggingBookend = false;
        done = true;
        doneTimer = 0.85;
        callbacks.onStep(2, 2);
        callbacks.playSfx('click_lock');
        callbacks.playSfx('complete');
      }
    },
    onUp: () => {
      draggingBookend = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    if (!isDeliver) {
      if (!postOpen) {
        drawChip(ctx, w / 2, 26, '① 返却ポストをタップして開ける', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
        ctx.fillStyle = '#536270';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 120, h / 2 - 64, 240, 128, 10);
        ctx.fill();
        ctx.strokeStyle = `rgba(245,206,82,${0.55 + 0.45 * pulse})`;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#1E2D27';
        ctx.fillRect(w / 2 - 86, h / 2 - 22, 172, 20);
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('図書返却ポスト（タップ）', w / 2, h / 2 + 28);
      } else {
        drawChip(
          ctx,
          w / 2,
          24,
          errFlash > 0 ? errMsg : `② 太い本から下へ箱詰め (${packed.length}/5)`,
          errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
          ENGINE_COLORS.yellow
        );

        // Source pile
        for (const r of getPileRects(w, h)) {
          ctx.fillStyle = r.book.color;
          ctx.beginPath();
          ctx.roundRect(r.x, r.y, r.w, r.h, 5);
          ctx.fill();
          ctx.strokeStyle = '#262E3D';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#FFFDF9';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${r.book.label} (${r.book.thickness}mm)`, r.x + r.w / 2, r.y + r.h / 2);
        }

        // Right box container
        const bx = w - 210;
        const by = 82;
        const bw = 166;
        const bh = 212;
        ctx.fillStyle = '#C9A87C';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#6E4C2D';
        ctx.lineWidth = 4;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = 'rgba(46,34,22,0.55)';
        ctx.font = 'bold 10.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('運搬箱（下：太 → 上：薄）', bx + bw / 2, by + bh + 18);

        let curY = by + bh - 6;
        for (const b of packed) {
          curY -= b.thickness;
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.roundRect(bx + 12, curY, bw - 24, b.thickness - 2, 4);
          ctx.fill();
          ctx.strokeStyle = '#262E3D';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.fillStyle = '#FFFDF9';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${b.label} ${b.thickness}mm`, bx + bw / 2, curY + (b.thickness - 2) / 2);
        }
        if (done) drawStamp(ctx, w / 2, h / 2, '箱詰め完了', ENGINE_COLORS.sage);
      }
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        errFlash > 0
          ? errMsg
          : !insertedId
          ? `① 請求記号の昇順で空きへ挿入（${puzzle.leftCall} → ? → ${puzzle.rightCall}）`
          : '② 右のブックエンドを左へスライド固定！',
        errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Shelf plank
      const sy = 198;
      ctx.fillStyle = '#6E4C2D';
      ctx.fillRect(36, sy, w - 72, 16);

      // Left fixed book + gap + right fixed book
      const cx = w / 2;
      const drawSpine = (x: number, callNo: string, color: string, dashed = false) => {
        ctx.save();
        if (dashed) {
          ctx.strokeStyle = ENGINE_COLORS.yellow;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(x, 76, 66, 122);
          ctx.fillStyle = 'rgba(245,206,82,0.14)';
          ctx.fillRect(x, 76, 66, 122);
          ctx.fillStyle = ENGINE_COLORS.yellow;
          ctx.font = 'bold 18px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', x + 33, 137);
        } else {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.roundRect(x, 76, 66, 122, 4);
          ctx.fill();
          ctx.strokeStyle = '#262E3D';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.fillRect(x + 8, 152, 50, 28);
          ctx.fillStyle = ENGINE_COLORS.ink;
          ctx.font = 'bold 11.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(callNo, x + 33, 166);
        }
        ctx.restore();
      };

      drawSpine(cx - 114, puzzle.leftCall, '#5B82A6');
      if (insertedId) {
        drawSpine(cx - 33, puzzle.candidates.find((c) => c.id === insertedId)?.callNo ?? '', '#6BA38D');
      } else {
        drawSpine(cx - 33, '', '#6BA38D', true);
      }
      drawSpine(cx + 48, puzzle.rightCall, '#8E739B');

      // Right bookend
      const beX = cx + 122 + bookendOffset;
      ctx.fillStyle = insertedId ? ENGINE_COLORS.terra : '#5C6773';
      ctx.beginPath();
      ctx.roundRect(beX, 118, 22, 80, 4);
      ctx.fill();
      ctx.fillRect(beX - 18, 190, 40, 8);
      if (insertedId && !done) {
        ctx.fillStyle = ENGINE_COLORS.yellow;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('← 締める', beX + 11, 102);
      }

      if (!insertedId) {
        for (const rc of getCandidateRects(w, h)) {
          ctx.fillStyle = rc.cand.color;
          ctx.beginPath();
          ctx.roundRect(rc.x, rc.y, rc.w, rc.h, 7);
          ctx.fill();
          ctx.strokeStyle = ENGINE_COLORS.cream;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#FFFDF9';
          ctx.font = 'bold 13.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(rc.cand.callNo, rc.x + rc.w / 2, rc.y + rc.h / 2);
        }
      }
      if (done) drawStamp(ctx, w / 2, h / 2, '棚戻し完了', ENGINE_COLORS.sage);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, isDeliver ? 2 : 6);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 2. m2_ddc (十進分類法ベース背表紙7冊整列) ─────────────────────────────────

export const mountDdcSortTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let books: DdcBook[] = shuffleDdcBooks();
  let selectedIdx: number | null = null;
  let bookendXOffset = -64; // starts left, slides right to 0
  let draggingBookend = false;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getLayout = (w: number) => {
    const bw = Math.min(62, Math.floor((w - 140) / books.length));
    const gap = 7;
    const totalW = bw * books.length + gap * (books.length - 1);
    const sx = (w - totalW) / 2 + 12;
    return { bw, gap, sx, shelfY: 256 };
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      const l = getLayout(w);
      const sorted = isDdcListSorted(books);

      if (sorted) {
        const beX = l.sx - 24 + bookendXOffset;
        if (Math.abs(x - beX) <= 36 && y >= 130 && y <= 270) {
          draggingBookend = true;
          callbacks.playSfx('tap');
          return;
        }
      }

      for (let i = 0; i < books.length; i++) {
        const bx = l.sx + i * (l.bw + l.gap);
        const bh = books[i].height;
        if (x >= bx && x <= bx + l.bw && y >= l.shelfY - bh && y <= l.shelfY) {
          if (selectedIdx === null) {
            selectedIdx = i;
            callbacks.playSfx('tap');
          } else if (selectedIdx === i) {
            selectedIdx = null;
          } else {
            const tmp = books[selectedIdx];
            books[selectedIdx] = books[i];
            books[i] = tmp;
            selectedIdx = null;
            callbacks.playSfx('toss', i);
            const nowSorted = isDdcListSorted(books);
            callbacks.onStep(nowSorted ? 1 : 0, 2);
            if (nowSorted) callbacks.playSfx('beep_ok');
          }
          return;
        }
      }
    },
    onMove: (x) => {
      if (!draggingBookend || done) return;
      const { width: w } = surface.getSize();
      const l = getLayout(w);
      bookendXOffset = Math.max(-72, Math.min(0, x - (l.sx - 24)));
      if (bookendXOffset >= -6) {
        bookendXOffset = 0;
        draggingBookend = false;
        done = true;
        doneTimer = 0.85;
        callbacks.onStep(2, 2);
        callbacks.playSfx('click_lock');
        callbacks.playSfx('complete');
      }
    },
    onUp: () => {
      draggingBookend = false;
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
    const l = getLayout(w);
    const sorted = isDdcListSorted(books);
    drawTaskTrayBackdrop(ctx, w, h, 'wood');

    drawChip(
      ctx,
      w / 2,
      24,
      sorted ? '② 左端ブックエンドを右へ押し込んで固定！' : '① 2冊をタップ入替：数字昇順 → 五十音順',
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Shelf base
    ctx.fillStyle = '#5D3F24';
    ctx.fillRect(28, l.shelfY, w - 56, 18);

    // Left movable bookend
    const beX = l.sx - 24 + bookendXOffset;
    ctx.fillStyle = sorted ? ENGINE_COLORS.terra : '#5C6773';
    ctx.beginPath();
    ctx.roundRect(beX, l.shelfY - 88, 18, 88, 4);
    ctx.fill();
    ctx.fillRect(beX, l.shelfY - 8, 36, 8);
    if (sorted && !done) {
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('押す →', beX + 9, l.shelfY - 102);
    }

    books.forEach((b, i) => {
      const bx = l.sx + i * (l.bw + l.gap);
      const lift = selectedIdx === i ? -18 : 0;
      const by = l.shelfY - b.height + lift;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(bx, by, l.bw, b.height, 4);
      ctx.fill();
      ctx.strokeStyle = selectedIdx === i ? ENGINE_COLORS.yellow : sorted ? '#E0FFF2' : '#262E3D';
      ctx.lineWidth = selectedIdx === i ? 3.5 : 1.6;
      ctx.stroke();

      // Call label near bottom spine
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(bx + 5, by + b.height - 40, l.bw - 10, 28, 3);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.callNo, bx + l.bw / 2, by + b.height - 26);

      // Decorative bands
      ctx.fillStyle = 'rgba(247,242,231,0.35)';
      ctx.fillRect(bx + 6, by + 18, l.bw - 12, 4);
      ctx.fillRect(bx + 6, by + 28, l.bw - 12, 2);
    });

    // Small footer hint showing rule
    drawChip(ctx, w / 2, h - 28, '例：410-ア ＜ 410-キ ＜ 410-サ ＜ 520-イ ＜ 720-ス ＜ 720-ノ ＜ 913-ハ', 'rgba(38,46,61,0.78)', ENGINE_COLORS.cream);
    if (done) drawStamp(ctx, w / 2, h / 2, '配架完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 2);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 3. m2_barcode (貸出機ロール紙交換＆バーコード読取) ────────────────────────

export const mountBarcodeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let stage: 'remove_core' | 'install_roll' | 'scan' = 'remove_core';
  let rollFlipped = false; // false = correct glossy side UP, true = wrong upside-down
  let scannedCount = 0;
  let bookX = 110;
  let draggingBook = false;
  let enterScanAt: number | null = null;
  let feedbackMsg = '';
  let feedbackColor: string = ENGINE_COLORS.yellow;
  let feedbackTimer = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const BOOK_TITLES = ['銀河鉄道', '化学基礎', '西洋美術', '日本史表'];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      if (stage === 'remove_core') {
        if (Math.hypot(x - w / 2, y - (h / 2 - 12)) <= 68) {
          stage = 'install_roll';
          rollFlipped = Math.random() < 0.65;
          callbacks.playSfx('pin_pop');
          callbacks.onStep(1, 6);
        }
      } else if (stage === 'install_roll') {
        // Flip orientation button
        if (x >= w / 2 - 135 && x <= w / 2 - 15 && y >= h - 76 && y <= h - 32) {
          rollFlipped = !rollFlipped;
          callbacks.playSfx('rotate', rollFlipped ? 0 : 1);
          return;
        }
        // Install button
        if (x >= w / 2 + 15 && x <= w / 2 + 135 && y >= h - 76 && y <= h - 32) {
          if (!rollFlipped) {
            stage = 'scan';
            bookX = 96;
            callbacks.playSfx('click_lock');
            callbacks.onStep(2, 6);
          } else {
            feedbackMsg = '裏返しです！印字面を上にしてください';
            feedbackColor = ENGINE_COLORS.terra;
            feedbackTimer = 1.2;
            callbacks.playSfx('error');
          }
        }
      } else if (stage === 'scan') {
        if (Math.abs(x - bookX) <= 58 && Math.abs(y - (h / 2 + 18)) <= 68) {
          draggingBook = true;
          enterScanAt = null;
          callbacks.playSfx('tap');
        }
      }
    },
    onMove: (x) => {
      if (stage !== 'scan' || !draggingBook || done) return;
      const { width: w } = surface.getSize();
      const prevX = bookX;
      bookX = Math.max(70, Math.min(w - 70, x));
      const scanLeft = w / 2 - 75;
      const scanRight = w / 2 + 75;
      const now = performance.now() / 1000;

      if (prevX < scanLeft && bookX >= scanLeft) {
        enterScanAt = now;
      }
      if (enterScanAt !== null && bookX >= scanRight) {
        const dur = now - enterScanAt;
        enterScanAt = null;
        const fb = getBarcodeScanFeedback(dur);
        if (fb === 'ok') {
          scannedCount++;
          draggingBook = false;
          bookX = 96;
          feedbackMsg = `ピッ！読取成功 (${scannedCount}/${BARCODE_REQUIRED_COUNT})`;
          feedbackColor = ENGINE_COLORS.sage;
          feedbackTimer = 0.85;
          callbacks.playSfx('barcode_beep');
          callbacks.onStep(2 + scannedCount, 6);
          if (scannedCount >= BARCODE_REQUIRED_COUNT) {
            done = true;
            doneTimer = 0.85;
            callbacks.playSfx('complete');
          }
        } else {
          draggingBook = false;
          bookX = 96;
          feedbackMsg = fb === 'fast' ? '速すぎます！ゆっくり通してください' : '遅すぎます！一定の速さで通してください';
          feedbackColor = ENGINE_COLORS.terra;
          feedbackTimer = 1.1;
          callbacks.playSfx('error');
        }
      }
    },
    onUp: () => {
      draggingBook = false;
      enterScanAt = null;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (feedbackTimer > 0) feedbackTimer = Math.max(0, feedbackTimer - dt);
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'plaster');

    if (stage === 'remove_core') {
      drawChip(ctx, w / 2, 24, '① 空のロール芯をタップして引き抜く', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      ctx.fillStyle = '#2B3740';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 120, h / 2 - 86, 240, 156, 12);
      ctx.fill();
      ctx.fillStyle = '#B89B72';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 14, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2B3740';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 14, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('空芯（タップで抜く）', w / 2, h / 2 + 50);
    } else if (stage === 'install_roll') {
      drawChip(
        ctx,
        w / 2,
        24,
        feedbackTimer > 0 ? feedbackMsg : '② 新品ロールを「印字面が上」の向きで装着',
        feedbackTimer > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );
      ctx.fillStyle = '#2B3740';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 150, h / 2 - 96, 300, 152, 12);
      ctx.fill();

      // Roll side-view diagram
      const rx = w / 2 - 36;
      const ry = h / 2 - 16;
      ctx.fillStyle = '#F7F2E7';
      ctx.beginPath();
      ctx.arc(rx, ry, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7C8B96';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Paper tail direction
      ctx.fillStyle = rollFlipped ? '#CFC6B8' : '#FFFFFF';
      ctx.fillRect(rx, rollFlipped ? ry + 32 : ry - 42, 108, 10);
      ctx.fillStyle = rollFlipped ? ENGINE_COLORS.terra : ENGINE_COLORS.sage;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(rollFlipped ? '× 裏巻き（下出し）' : '〇 印字面・上出し', rx + 6, rollFlipped ? ry + 58 : ry - 52);

      // Buttons
      [
        { x: w / 2 - 135, label: '向き反転', bg: ENGINE_COLORS.blue },
        { x: w / 2 + 15, label: '装着する', bg: ENGINE_COLORS.sage },
      ].forEach((b) => {
        ctx.fillStyle = b.bg;
        ctx.beginPath();
        ctx.roundRect(b.x, h - 76, 120, 44, 8);
        ctx.fill();
        ctx.fillStyle = '#FFFDF9';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, b.x + 60, h - 54);
      });
    } else {
      drawChip(
        ctx,
        w / 2,
        24,
        feedbackTimer > 0 ? feedbackMsg : `③ 本を赤スキャン線へ右に滑らせる (${scannedCount}/${BARCODE_REQUIRED_COUNT})`,
        feedbackTimer > 0 ? 'rgba(30,45,39,0.94)' : 'rgba(30,45,39,0.9)',
        feedbackColor
      );

      // Red laser scan gate
      ctx.fillStyle = 'rgba(212,101,90,0.12)';
      ctx.fillRect(w / 2 - 75, 58, 150, h - 98);
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w / 2, 58);
      ctx.lineTo(w / 2, h - 40);
      ctx.stroke();

      // Track arrow
      ctx.fillStyle = 'rgba(38,46,61,0.45)';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('適正速度で左 → 右へドラッグ ────▶', w / 2, h - 22);

      // Draggable book card with barcode
      const title = BOOK_TITLES[Math.min(scannedCount, BOOK_TITLES.length - 1)];
      ctx.fillStyle = ['#5B82A6', '#6BA38D', '#8E739B', '#9E7B5B'][scannedCount % 4];
      ctx.beginPath();
      ctx.roundRect(bookX - 48, h / 2 - 48, 96, 128, 6);
      ctx.fill();
      ctx.strokeStyle = '#1E2D27';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 12.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, bookX, h / 2 - 22);
      // Barcode sticker
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bookX - 32, h / 2 + 12, 64, 34);
      ctx.fillStyle = '#18181B';
      for (let bx = 0; bx < 52; bx += 5) {
        ctx.fillRect(bookX - 26 + bx, h / 2 + 17, bx % 10 === 0 ? 3 : 1.5, 22);
      }

      if (done) drawStamp(ctx, w / 2, h / 2, '貸出準備完了', ENGINE_COLORS.sage);
    }

    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 6);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 4. m2_microscope (理科室・顕微鏡ピント＆異常サンプル発見) ──────────────────

interface LiveCell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  isAnomaly: boolean;
}

export const mountMicroscopeTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const targetCoarse = 0.25 + Math.random() * 0.5;
  const targetFine = 0.25 + Math.random() * 0.5;
  let coarse = targetCoarse > 0.5 ? 0.1 : 0.9;
  let fine = targetFine > 0.5 ? 0.1 : 0.9;
  let focusLocked = false;
  let activeKnob: 'coarse' | 'fine' | null = null;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const anomalyIdx = Math.floor(Math.random() * MICROSCOPE_CELL_COUNT);
  const cells: LiveCell[] = Array.from({ length: MICROSCOPE_CELL_COUNT }, (_, i) => {
    const a = (i / MICROSCOPE_CELL_COUNT) * Math.PI * 2;
    const rad = 28 + (i % 3) * 26;
    return {
      x: Math.cos(a) * rad,
      y: Math.sin(a) * rad,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 18,
      isAnomaly: i === anomalyIdx,
    };
  });

  const getSliderRects = (w: number) => ({
    coarse: { x: w - 148, y: 74, w: 34, h: 210 },
    fine: { x: w - 82, y: 74, w: 34, h: 210 },
  });

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const s = getSliderRects(w);

      if (!focusLocked) {
        if (x >= s.coarse.x - 10 && x <= s.coarse.x + s.coarse.w + 10 && y >= s.coarse.y - 10 && y <= s.coarse.y + s.coarse.h + 10) {
          activeKnob = 'coarse';
          coarse = Math.max(0, Math.min(1, 1 - (y - s.coarse.y) / s.coarse.h));
          callbacks.playSfx('tick', Math.round(coarse * 10));
          return;
        }
        if (x >= s.fine.x - 10 && x <= s.fine.x + s.fine.w + 10 && y >= s.fine.y - 10 && y <= s.fine.y + s.fine.h + 10) {
          activeKnob = 'fine';
          fine = Math.max(0, Math.min(1, 1 - (y - s.fine.y) / s.fine.h));
          callbacks.playSfx('tick', Math.round(fine * 10));
        }
      } else {
        const cx = w / 2 - 58;
        const cy = h / 2 + 10;
        for (const c of cells) {
          if (Math.hypot(x - (cx + c.x), y - (cy + c.y)) <= 22) {
            if (c.isAnomaly) {
              done = true;
              doneTimer = 0.9;
              callbacks.onStep(2, 2);
              callbacks.playSfx('beep_ok');
              callbacks.playSfx('complete');
            } else {
              errFlash = 0.6;
              callbacks.playSfx('error');
            }
            return;
          }
        }
      }
    },
    onMove: (_x, y) => {
      if (!activeKnob || focusLocked || done) return;
      const { width: w } = surface.getSize();
      const r = getSliderRects(w)[activeKnob];
      const val = Math.max(0, Math.min(1, 1 - (y - r.y) / r.h));
      if (activeKnob === 'coarse') coarse = val;
      else fine = val;
    },
    onUp: () => {
      activeKnob = null;
      if (!focusLocked) {
        const blur = computeMicroscopeBlur(coarse, fine, targetCoarse, targetFine);
        if (isMicroscopeFocused(blur)) {
          focusLocked = true;
          callbacks.playSfx('click_lock');
          callbacks.onStep(1, 2);
        }
      }
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (errFlash > 0) errFlash = Math.max(0, errFlash - dt);

    const blur = focusLocked ? 0 : computeMicroscopeBlur(coarse, fine, targetCoarse, targetFine);
    if (!focusLocked && isMicroscopeFocused(blur)) {
      focusLocked = true;
      callbacks.playSfx('click_lock');
      callbacks.onStep(1, 2);
    }

    for (const c of cells) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (Math.hypot(c.x, c.y) > 92) {
        c.vx *= -1;
        c.vy *= -1;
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
    ctx.fillStyle = '#1E252B';
    ctx.fillRect(0, 0, w, h);

    drawChip(
      ctx,
      w / 2,
      24,
      errFlash > 0
        ? '正常な細胞です！形・核色が違う1個をタップ'
        : focusLocked
        ? '② 異常細胞1個（赤核・楕円）をタップして記録！'
        : `① 粗動・微動ネジでぼかし1px未満に（現在 ${blur.toFixed(1)}px）`,
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.92)',
      focusLocked ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow
    );

    const cx = w / 2 - 58;
    const cy = h / 2 + 10;
    const viewR = 122;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, viewR, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#DCECE4';
    ctx.fillRect(cx - viewR, cy - viewR, viewR * 2, viewR * 2);

    // Subtle reticle
    ctx.strokeStyle = 'rgba(40,59,51,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - viewR, cy);
    ctx.lineTo(cx + viewR, cy);
    ctx.moveTo(cx, cy - viewR);
    ctx.lineTo(cx, cy + viewR);
    ctx.stroke();

    if (blur > 0.2) {
      ctx.filter = `blur(${Math.min(14, blur).toFixed(1)}px)`;
    }
    for (const c of cells) {
      ctx.save();
      ctx.translate(cx + c.x, cy + c.y);
      ctx.fillStyle = c.isAnomaly ? 'rgba(212,101,90,0.38)' : 'rgba(107,163,141,0.42)';
      ctx.strokeStyle = c.isAnomaly ? '#A63A30' : '#2C5C4A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (c.isAnomaly) ctx.ellipse(0, 0, 17, 10, 0.5, 0, Math.PI * 2);
      else ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = c.isAnomaly ? '#D4655A' : '#3E7A64';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.filter = 'none';
    ctx.restore();

    // Lens brass ring
    ctx.strokeStyle = focusLocked ? ENGINE_COLORS.sage : '#8B9AA6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, viewR, 0, Math.PI * 2);
    ctx.stroke();

    // Knobs (sliders)
    const s = getSliderRects(w);
    [
      { rect: s.coarse, val: coarse, label: '粗動' },
      { rect: s.fine, val: fine, label: '微動' },
    ].forEach(({ rect, val, label }) => {
      ctx.fillStyle = '#33414D';
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
      ctx.fill();
      const ky = rect.y + (1 - val) * rect.h;
      ctx.fillStyle = focusLocked ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.roundRect(rect.x - 6, ky - 11, rect.w + 12, 22, 6);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h + 22);
    });

    drawLed(ctx, cx + viewR - 18, cy - viewR + 18, 9, focusLocked ? 'green' : 'amber');
    if (done) drawStamp(ctx, w / 2, h / 2, '記録完了', ENGINE_COLORS.sage);
    rafId = requestAnimationFrame(render);
  }

  callbacks.onStep(0, 2);
  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 5. m2_mix (美術室・3色絵の具混色＆額縁水平固定) ──────────────────────────

export const mountPaintMixTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let phase: 'mix' | 'level' = 'mix';
  const targets = [...PAINT_TARGETS].sort(() => Math.random() - 0.5).slice(0, 2);
  let colorIdx = 0;
  let counts: Record<'r' | 'y' | 'b' | 'w', number> = { r: 0, y: 0, b: 0, w: 0 };
  let swirlAngle = 0;
  let swirlProgress = 0; // 0..1 required mixing blend
  let stirring = false;
  let lastStirAng = 0;

  // Frame level state
  let frameAngle = (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8);
  let draggingFrame = false;
  let frameLastAng = 0;
  let levelHold = 0;
  let holdingLock = false;

  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getTubeRects = () =>
    PAINT_TUBES.map((t, i) => ({
      tube: t,
      x: 28,
      y: 66 + i * 54,
      w: 96,
      h: 42,
    }));

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      if (phase === 'mix') {
        // Reset water button
        if (x >= 28 && x <= 124 && y >= h - 58 && y <= h - 22) {
          counts = { r: 0, y: 0, b: 0, w: 0 };
          swirlProgress = 0;
          callbacks.playSfx('water', 0.4);
          return;
        }
        // Tubes
        for (const tr of getTubeRects()) {
          if (x >= tr.x && x <= tr.x + tr.w && y >= tr.y && y <= tr.y + tr.h) {
            counts[tr.tube.id] += 1;
            swirlProgress = Math.max(0.15, swirlProgress * 0.7);
            callbacks.playSfx('drop', 2);
            return;
          }
        }
        // Mixing well
        if (Math.hypot(x - (w / 2 + 12), y - (h / 2 + 18)) <= 78) {
          stirring = true;
          lastStirAng = Math.atan2(y - (h / 2 + 18), x - (w / 2 + 12));
          callbacks.playSfx('scrub');
        }
      } else {
        // Lock hold button
        if (x >= w / 2 - 74 && x <= w / 2 + 74 && y >= h - 62 && y <= h - 20) {
          holdingLock = true;
          callbacks.playSfx('tap');
          return;
        }
        draggingFrame = true;
        frameLastAng = Math.atan2(y - (h / 2 - 6), x - w / 2);
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (phase === 'mix' && stirring) {
        const cx = w / 2 + 12;
        const cy = h / 2 + 18;
        const a = Math.atan2(y - cy, x - cx);
        let da = a - lastStirAng;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        lastStirAng = a;
        swirlAngle += da;
        swirlProgress = Math.min(1, swirlProgress + Math.abs(da) * 0.16);
      } else if (phase === 'level' && draggingFrame) {
        const a = Math.atan2(y - (h / 2 - 6), x - w / 2);
        let da = a - frameLastAng;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        frameLastAng = a;
        frameAngle = Math.max(-24, Math.min(24, frameAngle + (da * 180) / Math.PI));
      }
    },
    onUp: () => {
      stirring = false;
      draggingFrame = false;
      holdingLock = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (phase === 'mix' && !done) {
      const target = targets[colorIdx];
      const blended = blendPaintCounts(counts);
      const match = computeColorMatchPct(blended, target.target);
      if (match >= 90 && swirlProgress >= 0.7) {
        colorIdx++;
        callbacks.playSfx('beep_ok');
        callbacks.onStep(colorIdx, 3);
        if (colorIdx >= targets.length) {
          phase = 'level';
        } else {
          counts = { r: 0, y: 0, b: 0, w: 0 };
          swirlProgress = 0;
        }
      }
    } else if (phase === 'level' && !done) {
      if (holdingLock && isFrameLevel(frameAngle)) {
        levelHold = Math.min(FRAME_LEVEL_HOLD_SEC, levelHold + dt);
        if (levelHold >= FRAME_LEVEL_HOLD_SEC) {
          done = true;
          doneTimer = 0.9;
          callbacks.onStep(3, 3);
          callbacks.playSfx('click_lock');
          callbacks.playSfx('complete');
        }
      } else {
        levelHold = Math.max(0, levelHold - dt * 1.4);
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

    if (phase === 'mix') {
      const target = targets[colorIdx];
      const blended = blendPaintCounts(counts);
      const match = computeColorMatchPct(blended, target.target);

      drawChip(
        ctx,
        w / 2,
        24,
        `① 混色 ${colorIdx + 1}/2「${target.name}」一致 ${match}%（目標90%＋筆で混ぜる）`,
        'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Left tubes
      for (const tr of getTubeRects()) {
        ctx.fillStyle = `rgb(${tr.tube.color.r},${tr.tube.color.g},${tr.tube.color.b})`;
        ctx.beginPath();
        ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#262E3D';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = tr.tube.id === 'y' || tr.tube.id === 'w' ? ENGINE_COLORS.ink : '#FFFDF9';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${tr.tube.label} +${counts[tr.tube.id]}`, tr.x + tr.w / 2, tr.y + tr.h / 2);
      }

      // Reset water button
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.beginPath();
      ctx.roundRect(28, h - 58, 96, 36, 7);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('水でリセット', 76, h - 40);

      // Palette mixing well
      const wx = w / 2 + 12;
      const wy = h / 2 + 18;
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.arc(wx, wy, 82, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#73573E';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = `rgb(${blended.r},${blended.g},${blended.b})`;
      ctx.beginPath();
      ctx.arc(wx, wy, 64, 0, Math.PI * 2);
      ctx.fill();
      // Swirl ring
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(wx, wy, 40, swirlAngle, swirlAngle + Math.PI * 1.1);
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`混ぜ ${Math.round(swirlProgress * 100)}%`, wx, wy + 96);

      // Target swatch card (right)
      const tx = w - 138;
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.beginPath();
      ctx.roundRect(tx, 74, 112, 134, 8);
      ctx.fill();
      ctx.fillStyle = `rgb(${target.target.r},${target.target.g},${target.target.b})`;
      ctx.beginPath();
      ctx.roundRect(tx + 12, 86, 88, 72, 6);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('目標色', tx + 56, 174);
      ctx.fillStyle = '#5B6770';
      ctx.font = '10px sans-serif';
      ctx.fillText(target.recipeHint, tx + 56, 192);
    } else {
      const ok = isFrameLevel(frameAngle);
      drawChip(
        ctx,
        w / 2,
        24,
        `② 額縁を水平±2°へ（現在 ${frameAngle.toFixed(1)}°）→ 下ボタン0.5秒長押し`,
        'rgba(30,45,39,0.9)',
        ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow
      );

      ctx.save();
      ctx.translate(w / 2, h / 2 - 6);
      ctx.rotate((frameAngle * Math.PI) / 180);
      ctx.fillStyle = '#6E4C2D';
      ctx.fillRect(-130, -82, 260, 164);
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.fillRect(-112, -64, 224, 128);
      // Simple landscape painting
      ctx.fillStyle = '#A8C3C8';
      ctx.fillRect(-112, -64, 224, 72);
      ctx.fillStyle = '#6BA38D';
      ctx.beginPath();
      ctx.moveTo(-112, 64);
      ctx.lineTo(-40, -18);
      ctx.lineTo(42, 64);
      ctx.fill();
      ctx.fillStyle = '#F5CE52';
      ctx.beginPath();
      ctx.arc(62, -26, 20, 0, Math.PI * 2);
      ctx.fill();
      // Spirit level on top bar
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(-52, -77, 104, 16, 8);
      ctx.fill();
      const bx = Math.max(-36, Math.min(36, frameAngle * 2.4));
      ctx.fillStyle = ok ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(bx, -69, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Hold lock button
      ctx.fillStyle = ok ? ENGINE_COLORS.sage : '#5B6770';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 74, h - 62, 148, 42, 8);
      ctx.fill();
      if (levelHold > 0) {
        ctx.fillStyle = 'rgba(245,206,82,0.5)';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 74, h - 62, 148 * (levelHold / FRAME_LEVEL_HOLD_SEC), 42, 8);
        ctx.fill();
      }
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'bold 13.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('水平固定（長押し）', w / 2, h - 41);

      if (done) drawStamp(ctx, w / 2, h / 2, '展示完了', ENGINE_COLORS.sage);
    }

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
