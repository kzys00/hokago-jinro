import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blendPaintCounts,
  canPackReturnBook,
  checkPianoInputPrefix,
  compareCallNumbers,
  computeColorMatchPct,
  computeMicroscopeBlur,
  computeMixerMatchRatio,
  createShelfInsertPuzzle,
  DDC_SORTED_BOOKS,
  evaluateSketchTrace,
  generatePianoSequence,
  getBarcodeScanFeedback,
  hasMixerClipping,
  isBarcodeScanSpeedValid,
  isCallNumberBetween,
  isDdcListSorted,
  isFrameLevel,
  isMicroscopeFocused,
  isScoreSlotCorrect,
  isSketchFrameAligned,
  PAINT_TARGETS,
  REAGENT_SLOW_DURATION_SEC,
  RETURN_BOOKS_POOL,
  SCORE_SLOTS,
  shuffleDdcBooks,
  stepReagentSway,
} from './map2TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  getTasksByFilter,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('m2_carry_books packs thickest-first and validates ascending shelf gap insertion', () => {
  const pile = [...RETURN_BOOKS_POOL];
  assert.equal(canPackReturnBook(pile, 'b1'), false);
  assert.equal(canPackReturnBook(pile, 'b5'), true);
  pile.shift();
  assert.equal(canPackReturnBook(pile, 'b4'), true);

  const puzzle = createShelfInsertPuzzle();
  assert.equal(isCallNumberBetween(puzzle.leftCall, '410-ク', puzzle.rightCall), true);
  assert.equal(isCallNumberBetween(puzzle.leftCall, '390-ア', puzzle.rightCall), false);
  assert.equal(isCallNumberBetween(puzzle.leftCall, '480-ナ', puzzle.rightCall), false);
});

test('m2_ddc compares numeric code then gojuon order and detects sorted state', () => {
  assert.ok(compareCallNumbers('410-ア', '410-キ') < 0);
  assert.ok(compareCallNumbers('410-サ', '520-イ') < 0);
  assert.equal(isDdcListSorted(DDC_SORTED_BOOKS), true);

  const shuffled = shuffleDdcBooks(() => 0.37);
  assert.equal(shuffled.length, 7);
  assert.equal(isDdcListSorted(shuffled), false);
});

test('m2_barcode enforces scan duration window for ok/fast/slow', () => {
  assert.equal(getBarcodeScanFeedback(0.1), 'fast');
  assert.equal(getBarcodeScanFeedback(1.8), 'slow');
  assert.equal(getBarcodeScanFeedback(0.6), 'ok');
  assert.equal(isBarcodeScanSpeedValid(0.55), true);
});

test('m2_microscope focuses strictly when blur < 1.0px', () => {
  assert.equal(isMicroscopeFocused(computeMicroscopeBlur(0.5, 0.5, 0.5, 0.5)), true);
  assert.equal(isMicroscopeFocused(computeMicroscopeBlur(0.2, 0.5, 0.5, 0.5)), false);
});

test('m2_mix blends RGB paint counts toward target and checks ±2° level tolerance', () => {
  const blended = blendPaintCounts({ r: 0, y: 1, b: 1, w: 1 });
  const pct = computeColorMatchPct(blended, PAINT_TARGETS[0].target);
  assert.ok(pct >= 85);
  assert.equal(isFrameLevel(1.8), true);
  assert.equal(isFrameLevel(2.5), false);
});

test('m2_sketch checks frame alignment and trace coverage/deviation thresholds', () => {
  assert.equal(isSketchFrameAligned(10, 8), true);
  assert.equal(isSketchFrameAligned(22, 10), false);
  assert.equal(evaluateSketchTrace(26, 28, 2, 40).ok, true);
  assert.equal(evaluateSketchTrace(20, 28, 2, 40).ok, false);
  assert.equal(evaluateSketchTrace(26, 28, 12, 40).ok, false);
});

test('m2_piano generates non-repeating adjacent notes and evaluates prefix/round/wrong', () => {
  const seq = generatePianoSequence(5, () => 0.42);
  assert.equal(seq.length, 5);
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1]);
  assert.equal(checkPianoInputPrefix([1, 3, 5], [1, 3]), 'pending');
  assert.equal(checkPianoInputPrefix([1, 3, 5], [1, 3, 5]), 'round_ok');
  assert.equal(checkPianoInputPrefix([1, 3, 5], [1, 4]), 'wrong');
});

test('m2_score validates 4/4 beats, symbol kind, and pitch per missing measure', () => {
  assert.equal(
    isScoreSlotCorrect(SCORE_SLOTS[0], { id: 'q', kind: 'quarter', beats: 1, pitch: 2, label: '' }),
    true
  );
  assert.equal(
    isScoreSlotCorrect(SCORE_SLOTS[1], { id: 'h', kind: 'half', beats: 2, pitch: 4, label: '' }),
    true
  );
  assert.equal(
    isScoreSlotCorrect(SCORE_SLOTS[2], { id: 'r', kind: 'rest', beats: 1, pitch: 0, label: '' }),
    true
  );
  assert.equal(
    isScoreSlotCorrect(SCORE_SLOTS[0], { id: 'w', kind: 'half', beats: 2, pitch: 2, label: '' }),
    false
  );
});

test('m2_mixer computes waveform match ratio and detects red clipping above 0.92', () => {
  const p = { mic: 0.5, bgm: 0.4, se: 0.3, master: 0.7, eqLow: 0.4, eqHigh: 0.5 };
  assert.equal(computeMixerMatchRatio(p, p), 1);
  assert.equal(hasMixerClipping(p), false);
  assert.equal(hasMixerClipping({ ...p, mic: 0.96 }), true);
});

test('m2_carry_reagents sway gauge hits 100%, warns, and triggers 1.2s slowdown', () => {
  let state = { pct: 0, slowTimerSec: 0, warned: false };
  let warnedOnce = false;
  for (let i = 0; i < 60; i++) {
    state = stepReagentSway(state, 1.0, 0.1);
    if (state.warned) {
      warnedOnce = true;
      assert.equal(state.slowTimerSec, REAGENT_SLOW_DURATION_SEC);
      break;
    }
  }
  assert.equal(warnedOnce, true);

  const cooled = stepReagentSway({ pct: 50, slowTimerSec: 0, warned: false }, 0, 0.5);
  assert.ok(cooled.pct < 50);
});

test('All 15 common, 10 Map 1, and 10 Map 2 tasks are registered uniquely and allocatable', () => {
  const ids = new Set(TASK_REGISTRY.map((t) => t.id));
  assert.equal(ids.size, TASK_REGISTRY.length, 'No duplicate task IDs allowed');

  const common = getTasksByFilter('common');
  const m1 = getTasksByFilter('m1');
  const m2 = getTasksByFilter('m2');
  assert.equal(common.length, 15);
  assert.equal(m1.length, 10);
  assert.equal(m2.length, 10);
  for (const t of [...common, ...m1, ...m2]) {
    assert.equal(isTaskAllocatable(t), true, `Task ${t.id} should be allocatable`);
  }

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m2'), { implemented: 10, planned: 10 });
  assert.equal(getEligibleTasksForMap('m2').length, 25);
});
