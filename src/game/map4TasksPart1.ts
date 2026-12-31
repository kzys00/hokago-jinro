import {
  bindCapturedPointer,
  createDprCanvasSurface,
  drawTaskTrayBackdrop,
  ENGINE_COLORS,
  TaskMountFn,
} from './taskEngines/types';
import {
  BOARD_EVENT_CARDS,
  BoardEventCard,
  BUDGET_ROWS,
  COLD_TEMP_TARGET,
  COIN_DENOMS,
  computeChange,
  computeTrayBalanceRatio,
  evaluateBudgetFixes,
  HOT_TEMP_TARGET,
  isNapkinAligned,
  isTimelineSorted,
  isVendingTempOk,
  REGISTER_ORDERS,
  stepTrayDeliverBalance,
  sumCoinTray,
  sumRegisterItems,
  TEMP_TOLERANCE,
  TRAY_ITEMS,
  TRAY_SAFE_TILT,
  VENDING_SLOTS,
} from './map4TasksLogic';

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

// ── 1. m4_carry_tray (購買・軽食トレー配膳) ───────────────────────────────────

export const mountCarryTrayTask: TaskMountFn = (container, taskCtx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;
  const isDeliver = taskCtx.stage === 'deliver';

  let rafId = 0;
  let lastTs = performance.now();
  let done = false;
  let doneTimer = 0;

  // Pickup stage: drag bread/soup/side onto balanced slots on tray
  const slotByItem: Record<string, number | null> = {
    item_bread: null,
    item_soup: null,
    item_side: null,
  };
  const itemPos: Record<string, { x: number; y: number }> = {
    item_bread: { x: 160, y: 288 },
    item_soup: { x: 280, y: 288 },
    item_side: { x: 400, y: 288 },
  };
  let draggingId: string | null = null;

  // Deliver stage: keep tilt bar centered while moving tray, then tap 4 lounge spots + straighten napkin
  let deliverPhase: 'carry' | 'place' = 'carry';
  let tilt = 0;
  let dragTilt = false;
  let driftPhase = 0;
  let balanceProg = 0;
  let lastProgPct = -1;
  let spillFlash = 0;
  const placedTables = [false, false, false, false];
  let napkinAngle = 22;

  const getSlots = (w: number) => [
    { idx: 0, x: w / 2 - 102, y: 156, label: '左：パン' },
    { idx: 1, x: w / 2, y: 156, label: '中：スープ' },
    { idx: 2, x: w / 2 + 102, y: 156, label: '右：小鉢' },
  ];

  const getItemHomes = (w: number, h: number) => ({
    item_bread: { x: w / 2 - 110, y: h - 72 },
    item_soup: { x: w / 2, y: h - 72 },
    item_side: { x: w / 2 + 110, y: h - 72 },
  });

  const syncHomes = () => {
    const { width: w, height: h } = surface.getSize();
    const homes = getItemHomes(w, h);
    for (const it of TRAY_ITEMS) {
      if (slotByItem[it.id] === null) {
        itemPos[it.id] = { ...homes[it.id as keyof typeof homes] };
      }
    }
  };
  syncHomes();

  const drawFood = (x: number, y: number, kind: 'bread' | 'soup' | 'side') => {
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'bread') {
      ctx.fillStyle = '#E09F5A';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 18, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFF3C4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, -8);
      ctx.lineTo(-4, 6);
      ctx.moveTo(2, -9);
      ctx.lineTo(10, 5);
      ctx.stroke();
    } else if (kind === 'soup') {
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E8B84A';
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6BA38D';
      ctx.beginPath();
      ctx.arc(-5, -3, 3, 0, Math.PI * 2);
      ctx.arc(6, 4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = ENGINE_COLORS.blue;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6BA38D';
      ctx.beginPath();
      ctx.arc(-5, 0, 9, 0, Math.PI * 2);
      ctx.arc(6, -3, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D4655A';
      ctx.beginPath();
      ctx.arc(4, 6, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver) {
        for (const it of TRAY_ITEMS) {
          const p = itemPos[it.id];
          if (Math.hypot(x - p.x, y - p.y) <= 32) {
            draggingId = it.id;
            slotByItem[it.id] = null;
            callbacks.playSfx('pickup');
            return;
          }
        }
      } else if (deliverPhase === 'carry') {
        const bx = w / 2 - 140;
        const by = h - 74;
        if (x >= bx - 20 && x <= bx + 300 && y >= by - 22 && y <= by + 34) {
          dragTilt = true;
          tilt = Math.max(-1, Math.min(1, (x - w / 2) / 140));
        }
      } else {
        // Place on 4 lounge tables
        const xs = [w / 2 - 135, w / 2 - 45, w / 2 + 45, w / 2 + 135];
        for (let i = 0; i < 4; i++) {
          if (!placedTables[i] && Math.hypot(x - xs[i], y - 146) <= 34) {
            placedTables[i] = true;
            callbacks.playSfx('snap');
            callbacks.onStep(placedTables.filter(Boolean).length, 5);
            return;
          }
        }
        // Tap/rotate napkin to straighten right angle
        if (Math.hypot(x - w / 2, y - 262) <= 58) {
          napkinAngle = isNapkinAligned(napkinAngle) ? 0 : Math.max(0, napkinAngle - 11);
          if (napkinAngle <= 6) napkinAngle = 0;
          callbacks.playSfx('rotate');
          if (placedTables.every(Boolean) && isNapkinAligned(napkinAngle)) {
            done = true;
            doneTimer = 0.6;
            callbacks.onStep(5, 5);
            callbacks.playSfx('complete');
          }
        }
      }
    },
    onMove: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!isDeliver && draggingId) {
        itemPos[draggingId] = {
          x: Math.max(36, Math.min(w - 36, x)),
          y: Math.max(54, Math.min(h - 36, y)),
        };
      } else if (isDeliver && deliverPhase === 'carry' && dragTilt) {
        tilt = Math.max(-1, Math.min(1, (x - w / 2) / 140));
      }
    },
    onUp: () => {
      if (!isDeliver && draggingId) {
        const id = draggingId;
        draggingId = null;
        const { width: w } = surface.getSize();
        const p = itemPos[id];
        const slots = getSlots(w);
        const spec = TRAY_ITEMS.find((t) => t.id === id)!;
        let matched = false;
        for (const s of slots) {
          if (Math.hypot(p.x - s.x, p.y - s.y) <= 44) {
            if (s.idx === spec.targetSlot) {
              slotByItem[id] = s.idx;
              itemPos[id] = { x: s.x, y: s.y };
              matched = true;
              callbacks.playSfx('snap');
              const placedCount = Object.values(slotByItem).filter((v) => v !== null).length;
              callbacks.onStep(placedCount, TRAY_ITEMS.length);
              if (computeTrayBalanceRatio(slotByItem) >= 1) {
                done = true;
                doneTimer = 0.55;
                callbacks.playSfx('complete');
              }
            } else {
              callbacks.playSfx('error');
            }
            break;
          }
        }
        if (!matched) syncHomes();
      }
      dragTilt = false;
    },
  });

  function render(ts: number) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (spillFlash > 0) spillFlash = Math.max(0, spillFlash - dt);

    if (isDeliver && deliverPhase === 'carry' && !done) {
      driftPhase += dt * 2.2;
      if (!dragTilt) {
        tilt += Math.sin(driftPhase) * dt * 0.55;
      }
      tilt = Math.max(-1, Math.min(1, tilt));
      const res = stepTrayDeliverBalance(balanceProg, tilt, dt);
      balanceProg = res.progress;
      if (res.spilled) {
        spillFlash = 0.7;
        tilt = 0;
        callbacks.playSfx('error');
      }
      const pct = Math.round(balanceProg * 100);
      if (pct !== lastProgPct) {
        lastProgPct = pct;
        callbacks.onStep(pct, 100);
      }
      if (res.done) {
        deliverPhase = 'place';
        callbacks.playSfx('snap');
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

    if (!isDeliver) {
      drawChip(ctx, w / 2, 24, '伝票通りにパン・スープ・小鉢をバランス配置', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);

      // Tray outline
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 168, 88, 336, 134, 14);
      ctx.fill();
      ctx.stroke();

      for (const s of getSlots(w)) {
        const occupied = Object.values(slotByItem).includes(s.idx);
        ctx.strokeStyle = occupied ? ENGINE_COLORS.sage : 'rgba(245,206,82,0.85)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash(occupied ? [] : [6, 4]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, s.x, 208);
      }

      for (const it of TRAY_ITEMS) {
        const p = itemPos[it.id];
        drawFood(p.x, p.y, it.kind);
        if (slotByItem[it.id] === null) {
          ctx.fillStyle = ENGINE_COLORS.cream;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(it.label, p.x, p.y + 38);
        }
      }
    } else if (deliverPhase === 'carry') {
      drawChip(
        ctx,
        w / 2,
        24,
        spillFlash > 0 ? 'こぼれた！中央へ戻して運び直そう' : '傾きバーを緑の中央へ保って配膳中',
        spillFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      // Progress bar
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 120, 62, 240, 14, 7);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 118, 64, Math.max(0, 236 * balanceProg), 10, 5);
      ctx.fill();

      // Tilting tray preview
      ctx.save();
      ctx.translate(w / 2, 174);
      ctx.rotate(tilt * 0.35);
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-126, -10, 252, 22, 8);
      ctx.fill();
      ctx.stroke();
      drawFood(-74, -22, 'bread');
      drawFood(0, -24, 'soup');
      drawFood(74, -22, 'side');
      ctx.restore();

      // Balance bar slider
      const bx = w / 2 - 140;
      const by = h - 72;
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(bx, by, 280, 24, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(107,163,141,0.8)';
      ctx.fillRect(bx + 140 * (1 - TRAY_SAFE_TILT), by + 3, 280 * TRAY_SAFE_TILT, 18);

      const kx = w / 2 + tilt * 140;
      ctx.fillStyle = Math.abs(tilt) > TRAY_SAFE_TILT ? ENGINE_COLORS.terra : ENGINE_COLORS.yellow;
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(kx, by + 12, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      drawChip(ctx, w / 2, 24, '卓4箇所をタップ配膳 → ナプキンを直角に揃える', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      const xs = [w / 2 - 135, w / 2 - 45, w / 2 + 45, w / 2 + 135];
      xs.forEach((tx, i) => {
        ctx.fillStyle = placedTables[i] ? ENGINE_COLORS.sage : 'rgba(247,242,231,0.22)';
        ctx.strokeStyle = placedTables[i] ? ENGINE_COLORS.cream : ENGINE_COLORS.yellow;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(tx, 146, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = placedTables[i] ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(placedTables[i] ? '済' : `卓${i + 1}`, tx, 146);
      });

      // Napkin rotate alignment target
      ctx.save();
      ctx.translate(w / 2, 262);
      ctx.strokeStyle = 'rgba(245,206,82,0.75)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(-40, -28, 80, 56);
      ctx.setLineDash([]);

      ctx.rotate((napkinAngle * Math.PI) / 180);
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.strokeStyle = isNapkinAligned(napkinAngle) ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
      ctx.lineWidth = 2.5;
      ctx.fillRect(-38, -26, 76, 52);
      ctx.strokeRect(-38, -26, 76, 52);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isNapkinAligned(napkinAngle) ? '直角OK' : 'タップ整列', 0, 0);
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

// ── 2. m4_register (購買レジの釣り銭計算＆硬貨出し) ───────────────────────────

export const mountRegisterTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let orderIdx = 0;
  let stage: 'input' | 'coins' = 'input';
  let typed = '';
  const coinCounts: Record<number, number> = { 500: 0, 100: 0, 50: 0, 10: 0 };
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'C', '0', 'OK'];

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      const order = REGISTER_ORDERS[orderIdx];
      const expected = computeChange(order);

      if (stage === 'input') {
        const kx0 = w / 2 + 24;
        const ky0 = 96;
        keys.forEach((k, idx) => {
          const r = Math.floor(idx / 3);
          const c = idx % 3;
          const bx = kx0 + c * 62;
          const by = ky0 + r * 52;
          if (x >= bx && x <= bx + 54 && y >= by && y <= by + 44) {
            if (k === 'C') {
              typed = '';
              callbacks.playSfx('tap');
            } else if (k === 'OK') {
              if (Number(typed) === expected) {
                stage = 'coins';
                typed = '';
                callbacks.playSfx('beep_ok');
              } else {
                errFlash = 0.85;
                typed = '';
                callbacks.playSfx('error');
              }
            } else if (typed.length < 4) {
              typed += k;
              callbacks.playSfx('tick');
            }
          }
        });
      } else {
        // Coin buttons (+1 coin per tap, right-side reset)
        COIN_DENOMS.forEach((d, idx) => {
          const cx = w / 2 - 120 + idx * 80;
          const cy = 204;
          if (Math.hypot(x - cx, y - cy) <= 34) {
            coinCounts[d] = (coinCounts[d] ?? 0) + 1;
            callbacks.playSfx('can_drop');
          }
        });
        // Reset button
        if (x >= w / 2 - 140 && x <= w / 2 - 20 && y >= h - 62 && y <= h - 22) {
          COIN_DENOMS.forEach((d) => (coinCounts[d] = 0));
          callbacks.playSfx('tap');
        }
        // Submit coins button
        if (x >= w / 2 + 12 && x <= w / 2 + 148 && y >= h - 62 && y <= h - 22) {
          if (sumCoinTray(coinCounts) === expected) {
            COIN_DENOMS.forEach((d) => (coinCounts[d] = 0));
            orderIdx++;
            callbacks.onStep(orderIdx, REGISTER_ORDERS.length);
            if (orderIdx >= REGISTER_ORDERS.length) {
              done = true;
              doneTimer = 0.65;
              callbacks.playSfx('complete');
            } else {
              stage = 'input';
              callbacks.playSfx('snap');
            }
          } else {
            errFlash = 0.85;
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
    const order = REGISTER_ORDERS[Math.min(orderIdx, REGISTER_ORDERS.length - 1)];
    const total = sumRegisterItems(order);

    drawChip(
      ctx,
      w / 2,
      24,
      errFlash > 0
        ? '金額が違います！再確認しよう'
        : stage === 'input'
        ? `客${orderIdx + 1}/2：① 釣り銭をテンキー入力`
        : `客${orderIdx + 1}/2：② 硬貨をタップ排出して渡す`,
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    if (stage === 'input') {
      // Receipt card on left
      ctx.fillStyle = '#FFFDF5';
      ctx.strokeStyle = ENGINE_COLORS.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 208, 62, 206, 238, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('購買レシート', w / 2 - 190, 88);
      ctx.font = '12px sans-serif';
      order.items.forEach((it, i) => {
        ctx.fillText(it.name, w / 2 - 190, 120 + i * 26);
        ctx.textAlign = 'right';
        ctx.fillText(`¥${it.price}`, w / 2 - 20, 120 + i * 26);
        ctx.textAlign = 'left';
      });
      ctx.strokeStyle = '#999';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 192, 196);
      ctx.lineTo(w / 2 - 18, 196);
      ctx.stroke();
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('預かり金', w / 2 - 190, 224);
      ctx.textAlign = 'right';
      ctx.fillText(`¥${order.paid}`, w / 2 - 20, 224);
      ctx.textAlign = 'left';
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.fillText('お釣り = ?', w / 2 - 190, 260);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = '11px sans-serif';
      ctx.fillText(`(合計 ¥${total})`, w / 2 - 102, 260);

      // Display screen
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(w / 2 + 24, 56, 178, 32, 6);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`¥${typed || '0'}`, w / 2 + 190, 72);

      // Keypad
      const kx0 = w / 2 + 24;
      const ky0 = 96;
      keys.forEach((k, idx) => {
        const r = Math.floor(idx / 3);
        const c = idx % 3;
        const bx = kx0 + c * 62;
        const by = ky0 + r * 52;
        ctx.fillStyle = k === 'OK' ? ENGINE_COLORS.sage : k === 'C' ? ENGINE_COLORS.terra : '#283B33';
        ctx.beginPath();
        ctx.roundRect(bx, by, 54, 44, 7);
        ctx.fill();
        ctx.fillStyle = k === 'OK' ? '#1E2D27' : ENGINE_COLORS.cream;
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k, bx + 27, by + 22);
      });
    } else {
      const traySum = sumCoinTray(coinCounts);
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 74, 280, 48, 10);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.yellow;
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`お釣り目標 ¥${computeChange(order)} / 現在 ¥${traySum}`, w / 2, 98);

      COIN_DENOMS.forEach((d, idx) => {
        const cx = w / 2 - 120 + idx * 80;
        const cy = 204;
        ctx.fillStyle = d === 500 ? '#D8C894' : d === 50 ? '#D8D8D8' : d === 10 ? '#C9895B' : '#E5E7EB';
        ctx.strokeStyle = ENGINE_COLORS.ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`¥${d}`, cx, cy);
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`×${coinCounts[d] ?? 0}`, cx, cy + 50);
      });

      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, h - 62, 120, 40, 9);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('リセット', w / 2 - 80, h - 42);

      ctx.fillStyle = ENGINE_COLORS.sage;
      ctx.beginPath();
      ctx.roundRect(w / 2 + 12, h - 62, 136, 40, 9);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.fillText('お釣り渡し', w / 2 + 80, h - 42);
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

// ── 3. m4_vending_refill (自販機HOT/COLD補充＆温度設定) ──────────────────────

export const mountVendingRefillTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  let doorOpen = false;
  const filled = new Array<boolean>(VENDING_SLOTS.length).fill(false);
  let selectedZone: 'HOT' | 'COLD' = 'HOT';
  let hotTemp = 32;
  let coldTemp = 18;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const allFilled = () => filled.every(Boolean);

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();
      if (!doorOpen) {
        if (Math.hypot(x - w / 2, y - h / 2) <= 95) {
          doorOpen = true;
          callbacks.playSfx('latch');
        }
        return;
      }

      // Zone selector buttons (pick HOT or COLD bottle)
      if (x >= w / 2 - 140 && x <= w / 2 - 12 && y >= 198 && y <= 232) {
        selectedZone = 'HOT';
        callbacks.playSfx('pickup');
        return;
      }
      if (x >= w / 2 + 12 && x <= w / 2 + 140 && y >= 198 && y <= 232) {
        selectedZone = 'COLD';
        callbacks.playSfx('pickup');
        return;
      }

      // Refill slots
      const sx0 = w / 2 - 170;
      for (let i = 0; i < VENDING_SLOTS.length; i++) {
        const slot = VENDING_SLOTS[i];
        const col = i % 3;
        const row = Math.floor(i / 3);
        const rx = sx0 + col * 120;
        const ry = 58 + row * 64;
        if (!filled[i] && x >= rx && x <= rx + 98 && y >= ry && y <= ry + 52) {
          if (selectedZone === slot.zone) {
            filled[i] = true;
            callbacks.playSfx('can_drop');
            callbacks.onStep(filled.filter(Boolean).length, VENDING_SLOTS.length + 1);
          } else {
            callbacks.playSfx('error');
          }
          return;
        }
      }

      // Temp dials (- / +)
      if (Math.abs(y - 268) <= 20) {
        if (Math.abs(x - (w / 2 - 135)) <= 22) {
          hotTemp = Math.max(20, hotTemp - 5);
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 - 40)) <= 22) {
          hotTemp = Math.min(75, hotTemp + 5);
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 + 40)) <= 22) {
          coldTemp = Math.max(0, coldTemp - 3);
          callbacks.playSfx('tick');
        } else if (Math.abs(x - (w / 2 + 135)) <= 22) {
          coldTemp = Math.min(25, coldTemp + 3);
          callbacks.playSfx('tick');
        }
      }

      // Close door / finish button
      if (x >= w / 2 - 78 && x <= w / 2 + 78 && y >= h - 48 && y <= h - 14) {
        if (allFilled() && isVendingTempOk(hotTemp, coldTemp)) {
          done = true;
          doneTimer = 0.6;
          callbacks.onStep(VENDING_SLOTS.length + 1, VENDING_SLOTS.length + 1);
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
    if (done) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        callbacks.onComplete();
        return;
      }
    }

    const { width: w, height: h } = surface.getSize();
    drawTaskTrayBackdrop(ctx, w, h, 'board');

    if (!doorOpen) {
      drawChip(ctx, w / 2, 24, '自販機扉をタップして補充モードを開く', 'rgba(30,45,39,0.9)', ENGINE_COLORS.yellow);
      ctx.fillStyle = '#E6DFD3';
      ctx.strokeStyle = ENGINE_COLORS.ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 96, 76, 192, 224, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ENGINE_COLORS.terra;
      ctx.fillRect(w / 2 - 74, 110, 148, 36);
      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.fillRect(w / 2 - 74, 160, 148, 36);
      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('タップで開扉', w / 2, 244);
    } else {
      const okTemp = isVendingTempOk(hotTemp, coldTemp);
      drawChip(
        ctx,
        w / 2,
        24,
        allFilled() && okTemp
          ? '準備完了！「閉扉して完了」を押そう'
          : `赤HOT/青COLDを6本補充 ＋ HOT≈${HOT_TEMP_TARGET}℃ / COLD≈${COLD_TEMP_TARGET}℃`,
        'rgba(30,45,39,0.9)',
        ENGINE_COLORS.yellow
      );

      const sx0 = w / 2 - 170;
      for (let i = 0; i < VENDING_SLOTS.length; i++) {
        const slot = VENDING_SLOTS[i];
        const col = i % 3;
        const row = Math.floor(i / 3);
        const rx = sx0 + col * 120;
        const ry = 58 + row * 64;
        const isHot = slot.zone === 'HOT';
        ctx.fillStyle = filled[i] ? (isHot ? '#D4655A' : '#5B82A6') : 'rgba(247,242,231,0.12)';
        ctx.strokeStyle = isHot ? ENGINE_COLORS.terra : '#8CC2E0';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(rx, ry, 98, 52, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(filled[i] ? `${slot.zone} 満タン` : slot.label, rx + 49, ry + 26);
      }

      // Pick zone toggles
      ctx.fillStyle = selectedZone === 'HOT' ? ENGINE_COLORS.terra : 'rgba(212,101,90,0.35)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 140, 198, 128, 34, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('赤HOT缶を選択', w / 2 - 76, 215);

      ctx.fillStyle = selectedZone === 'COLD' ? ENGINE_COLORS.blue : 'rgba(91,130,166,0.35)';
      ctx.beginPath();
      ctx.roundRect(w / 2 + 12, 198, 128, 34, 8);
      ctx.fill();
      ctx.fillStyle = ENGINE_COLORS.cream;
      ctx.fillText('青COLD缶を選択', w / 2 + 76, 215);

      // Temp adjust row
      const drawDial = (cx: number, label: string, val: number, target: number) => {
        const hit = Math.abs(val - target) <= TEMP_TOLERANCE;
        ctx.fillStyle = '#1E2D27';
        ctx.beginPath();
        ctx.roundRect(cx - 72, 250, 144, 34, 8);
        ctx.fill();
        ctx.fillStyle = ENGINE_COLORS.cream;
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText('−', cx - 50, 267);
        ctx.fillText('＋', cx + 50, 267);
        ctx.fillStyle = hit ? ENGINE_COLORS.sage : ENGINE_COLORS.yellow;
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`${label}:${val}℃`, cx, 267);
      };
      drawDial(w / 2 - 88, 'H', hotTemp, HOT_TEMP_TARGET);
      drawDial(w / 2 + 88, 'C', coldTemp, COLD_TEMP_TARGET);

      const ready = allFilled() && okTemp;
      ctx.fillStyle = ready ? ENGINE_COLORS.sage : '#334155';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 78, h - 50, 156, 34, 9);
      ctx.fill();
      ctx.fillStyle = ready ? '#1E2D27' : ENGINE_COLORS.cream;
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('閉扉して完了', w / 2, h - 33);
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

// ── 4. m4_budget (生徒会予算表のエラー2行特定) ────────────────────────────────

export const mountBudgetTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  const flagged = new Set<number>();
  const fixedVals: Record<number, number> = {};
  for (const r of BUDGET_ROWS) fixedVals[r.id] = r.shownTotal;

  let stamped = false;
  let stampX = 500;
  let stampY = 294;
  let draggingStamp = false;
  let errFlash = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w, height: h } = surface.getSize();

      // Check seal drag handle
      if (Math.hypot(x - stampX, y - stampY) <= 32 && !stamped) {
        draggingStamp = true;
        callbacks.playSfx('pickup');
        return;
      }

      // Row click to toggle red marker, or adjust buttons on flagged row
      BUDGET_ROWS.forEach((r, idx) => {
        const ry = 68 + idx * 42;
        if (y >= ry && y <= ry + 34 && x >= 44 && x <= w - 44) {
          if (x >= w - 156 && x <= w - 118 && flagged.has(r.id)) {
            fixedVals[r.id] = Math.max(0, fixedVals[r.id] - 100);
            callbacks.playSfx('tick');
          } else if (x >= w - 78 && x <= w - 44 && flagged.has(r.id)) {
            fixedVals[r.id] = fixedVals[r.id] + 100;
            callbacks.playSfx('tick');
          } else {
            if (flagged.has(r.id)) flagged.delete(r.id);
            else flagged.add(r.id);
            callbacks.playSfx('tap');
            callbacks.onStep(flagged.size, 2);
          }
        }
      });

      // Fallback reposition stamp reset
      if (y > h - 20) draggingStamp = false;
    },
    onMove: (x, y) => {
      if (draggingStamp && !done) {
        stampX = x;
        stampY = y;
      }
    },
    onUp: (x, y) => {
      if (!draggingStamp) return;
      draggingStamp = false;
      const { width: w, height: h } = surface.getSize();
      const boxX = w / 2 + 128;
      const boxY = h - 46;
      if (Math.hypot(x - boxX, y - boxY) <= 46) {
        const res = evaluateBudgetFixes(Array.from(flagged), fixedVals);
        if (res.ok) {
          stamped = true;
          stampX = boxX;
          stampY = boxY;
          done = true;
          doneTimer = 0.65;
          callbacks.onStep(3, 3);
          callbacks.playSfx('complete');
        } else {
          errFlash = 0.9;
          stampX = w / 2 - 128;
          stampY = h - 46;
          callbacks.playSfx('error');
        }
      } else {
        stampX = w / 2 - 128;
        stampY = h - 46;
      }
    },
  });

  // Init stamp position cleanly
  {
    const { width: w, height: h } = surface.getSize();
    stampX = w / 2 - 128;
    stampY = h - 46;
  }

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
    drawChip(
      ctx,
      w / 2,
      24,
      errFlash > 0
        ? '誤り行または修正金額を確認してください'
        : '誤計算の2行をタップ→±100修正→決裁印を右枠へ',
      errFlash > 0 ? 'rgba(180,62,52,0.92)' : 'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    BUDGET_ROWS.forEach((r, idx) => {
      const ry = 68 + idx * 42;
      const isFlagged = flagged.has(r.id);
      ctx.fillStyle = isFlagged ? 'rgba(212,101,90,0.22)' : '#FFFDF5';
      ctx.strokeStyle = isFlagged ? ENGINE_COLORS.terra : '#B79573';
      ctx.lineWidth = isFlagged ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.roundRect(44, ry, w - 88, 34, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${r.item}　¥${r.unit} × ${r.qty}`, 58, ry + 17);

      if (isFlagged) {
        ctx.fillStyle = ENGINE_COLORS.terra;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('−', w - 137, ry + 17);
        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.font = 'bold 13px monospace';
        ctx.fillText(`¥${fixedVals[r.id]}`, w - 98, ry + 17);
        ctx.fillStyle = ENGINE_COLORS.sage;
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('＋', w - 61, ry + 17);
      } else {
        ctx.fillStyle = ENGINE_COLORS.ink;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`¥${fixedVals[r.id]}`, w - 58, ry + 17);
      }
    });

    // Approval seal target box
    const bx = w / 2 + 128;
    const by = h - 46;
    ctx.strokeStyle = stamped ? ENGINE_COLORS.sage : ENGINE_COLORS.terra;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2.4;
    ctx.strokeRect(bx - 42, by - 22, 84, 44);
    ctx.setLineDash([]);
    ctx.fillStyle = ENGINE_COLORS.ink;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('決裁印枠', bx, by + 3);

    // Draggable red approval stamp
    ctx.fillStyle = ENGINE_COLORS.terra;
    ctx.strokeStyle = '#6E2B25';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(stampX, stampY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('決裁', stampX, stampY + 1);

    rafId = requestAnimationFrame(render);
  }

  rafId = requestAnimationFrame(render);
  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    surface.dispose();
  };
};

// ── 5. m4_board (掲示板イベント日程タイムライン) ──────────────────────────────

export const mountBoardTimelineTask: TaskMountFn = (container, _ctx, callbacks) => {
  const surface = createDprCanvasSurface(container, undefined, 360);
  const { canvas, ctx } = surface;

  // Deliberately shuffled initial order
  const cards: BoardEventCard[] = [
    BOARD_EVENT_CARDS[3],
    BOARD_EVENT_CARDS[0],
    BOARD_EVENT_CARDS[5],
    BOARD_EVENT_CARDS[2],
    BOARD_EVENT_CARDS[4],
    BOARD_EVENT_CARDS[1],
  ];
  let selectedIdx: number | null = null;
  let stage: 'sort' | 'pin' = 'sort';
  let pinnedCount = 0;
  let done = false;
  let doneTimer = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const getCardRect = (idx: number, w: number) => {
    const gap = 10;
    const cw = Math.min(84, (w - 92 - gap * 5) / 6);
    const totalW = cw * 6 + gap * 5;
    const sx = (w - totalW) / 2;
    return { x: sx + idx * (cw + gap), y: 120, w: cw, h: 126 };
  };

  const unbind = bindCapturedPointer(canvas, {
    onDown: (x, y) => {
      if (done) return;
      const { width: w } = surface.getSize();
      for (let i = 0; i < cards.length; i++) {
        const r = getCardRect(i, w);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          if (stage === 'sort') {
            if (selectedIdx === null) {
              selectedIdx = i;
              callbacks.playSfx('pickup');
            } else {
              const tmp = cards[selectedIdx];
              cards[selectedIdx] = cards[i];
              cards[i] = tmp;
              selectedIdx = null;
              callbacks.playSfx('snap');
              if (isTimelineSorted(cards)) {
                stage = 'pin';
                callbacks.onStep(1, 2);
                callbacks.playSfx('beep_ok');
              }
            }
          } else {
            if (i === pinnedCount) {
              pinnedCount++;
              callbacks.playSfx('pin_pop');
              callbacks.onStep(1 + pinnedCount, 1 + cards.length);
              if (pinnedCount >= cards.length) {
                done = true;
                doneTimer = 0.65;
                callbacks.playSfx('complete');
              }
            } else {
              callbacks.playSfx('error');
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
      stage === 'sort'
        ? '① 付箋を2枚タップ入替で日付順（左→右）に並べる'
        : `② 左から順に赤ピンをタップして糸を連結 (${pinnedCount}/6)`,
      'rgba(30,45,39,0.9)',
      ENGINE_COLORS.yellow
    );

    // Connecting red string between pinned cards
    if (stage === 'pin' && pinnedCount > 1) {
      ctx.strokeStyle = ENGINE_COLORS.terra;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < pinnedCount; i++) {
        const r = getCardRect(i, w);
        const px = r.x + r.w / 2;
        const py = r.y + 12;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    cards.forEach((card, i) => {
      const r = getCardRect(i, w);
      const isSel = selectedIdx === i;
      ctx.fillStyle = isSel ? '#FFF8B8' : '#FFF3C4';
      ctx.strokeStyle = isSel ? ENGINE_COLORS.blue : stage === 'pin' ? ENGINE_COLORS.sage : '#C9A84C';
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 8);
      ctx.fill();
      ctx.stroke();

      // Pin dot
      const pinned = i < pinnedCount;
      ctx.fillStyle = pinned ? ENGINE_COLORS.terra : stage === 'pin' && i === pinnedCount ? ENGINE_COLORS.yellow : '#9CA3AF';
      ctx.beginPath();
      ctx.arc(r.x + r.w / 2, r.y + 14, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ENGINE_COLORS.blue;
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(card.dateLabel, r.x + r.w / 2, r.y + 52);

      ctx.fillStyle = ENGINE_COLORS.ink;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(card.title, r.x + r.w / 2, r.y + 84);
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
