import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARCHIVE_FILES,
  areChimesConfigured,
  areKeysAllMatched,
  BOARD_EVENT_CARDS,
  CHIME_SLOTS,
  COLD_TEMP_TARGET,
  computeChange,
  computeTrayBalanceRatio,
  evaluateBudgetFixes,
  FOUNTAIN_PRESSURE_MAX,
  FOUNTAIN_PRESSURE_MIN,
  HOT_TEMP_TARGET,
  isArchiveOrderValid,
  isFountainPressureOptimal,
  isNapkinAligned,
  isShelfInsertLevel,
  isTimelineSorted,
  isVendingTempOk,
  judgeStampHold,
  KEY_HOOK_SPECS,
  REGISTER_ORDERS,
  stepTrayDeliverBalance,
  sumCoinTray,
  sumRegisterItems,
  TRAY_SAFE_TILT,
} from './map4TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('Map 4 registry integrity: 15 common + 10 each for m1/m2/m3/m4 with unique IDs', () => {
  const ids = TASK_REGISTRY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'TASK_REGISTRY IDs must be unique');

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m2'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m3'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m4'), { implemented: 10, planned: 10 });

  const eligibleM4 = getEligibleTasksForMap('m4');
  assert.equal(eligibleM4.length, 25);
  assert.equal(eligibleM4.every((t) => isTaskAllocatable(t)), true);

  const archiveTask = TASK_REGISTRY.find((t) => t.id === 'm4_carry_archive');
  assert.ok(archiveTask);
  assert.equal(archiveTask.carryVisual, 'archive_box');
  assert.equal(archiveTask.isCarry, true);
});

test('m4_carry_tray: balance placement, tilt spill guard, and napkin alignment', () => {
  assert.equal(computeTrayBalanceRatio({ item_bread: 0, item_soup: 1, item_side: 2 }), 1);
  assert.equal(computeTrayBalanceRatio({ item_bread: 0, item_soup: null, item_side: 2 }), 0);

  const spill = stepTrayDeliverBalance(0.5, TRAY_SAFE_TILT + 0.1, 0.2);
  assert.equal(spill.spilled, true);
  assert.ok(spill.progress < 0.5);

  const ok = stepTrayDeliverBalance(0.5, 0.2, 0.5);
  assert.equal(ok.spilled, false);
  assert.ok(ok.progress > 0.5);

  assert.equal(isNapkinAligned(0), true);
  assert.equal(isNapkinAligned(89), true);
  assert.equal(isNapkinAligned(25), false);
});

test('m4_register & m4_vending_refill: arithmetic change & temperature bands', () => {
  for (const order of REGISTER_ORDERS) {
    assert.equal(order.paid - sumRegisterItems(order), computeChange(order));
    assert.equal(computeChange(order), order.change);
  }
  assert.equal(sumCoinTray({ 500: 1, 100: 0, 50: 1, 10: 0 }), 550);
  assert.equal(isVendingTempOk(HOT_TEMP_TARGET, COLD_TEMP_TARGET), true);
  assert.equal(isVendingTempOk(HOT_TEMP_TARGET + 10, COLD_TEMP_TARGET), false);
  assert.equal(isVendingTempOk(HOT_TEMP_TARGET, COLD_TEMP_TARGET + 10), false);
});

test('m4_budget & m4_board: error line detection and timeline sorting', () => {
  assert.equal(evaluateBudgetFixes([1, 3], { 1: 900, 3: 900 }).ok, true);
  assert.equal(evaluateBudgetFixes([1, 2], { 1: 900, 3: 900 }).ok, false);
  assert.equal(evaluateBudgetFixes([1, 3], { 1: 1000, 3: 900 }).ok, false);

  assert.equal(isTimelineSorted(BOARD_EVENT_CARDS), true);
  const swapped = [...BOARD_EVENT_CARDS];
  [swapped[0], swapped[2]] = [swapped[2], swapped[0]];
  assert.equal(isTimelineSorted(swapped), false);
});

test('m4_stamp, m4_lockerkey, m4_fountain, m4_chime_prog, m4_carry_archive', () => {
  assert.equal(judgeStampHold(0.55, 0, 0), 'ok');
  assert.equal(judgeStampHold(0.15, 0, 0), 'light');
  assert.equal(judgeStampHold(1.1, 0, 0), 'smudge');
  assert.equal(judgeStampHold(0.55, 30, 0), 'misaligned');

  assert.equal(areKeysAllMatched(KEY_HOOK_SPECS.map((s) => s.hookNo)), true);
  assert.equal(areKeysAllMatched([2, 1, 3, 4, 5]), false);

  assert.equal(isFountainPressureOptimal((FOUNTAIN_PRESSURE_MIN + FOUNTAIN_PRESSURE_MAX) / 2), true);
  assert.equal(isFountainPressureOptimal(0.2), false);

  assert.equal(
    areChimesConfigured(CHIME_SLOTS.map((s) => ({ hour: s.targetHour, min: s.targetMin, pinned: true }))),
    true
  );
  assert.equal(
    areChimesConfigured(CHIME_SLOTS.map((s) => ({ hour: s.targetHour, min: s.targetMin, pinned: false }))),
    false
  );

  assert.equal(isArchiveOrderValid(ARCHIVE_FILES.map((f) => f.id)), true);
  assert.equal(isArchiveOrderValid([...ARCHIVE_FILES].reverse().map((f) => f.id)), false);
  assert.equal(isShelfInsertLevel(2), true);
  assert.equal(isShelfInsertLevel(10), false);
});
