import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTENDANCE_ERROR_COUNT,
  canStoreUmbrella,
  computeDownloadRate,
  computeWaveMatch,
  evaluateVendingPress,
  generateAttendancePuzzle,
  getDriftedTargetWave,
  getPosterStage,
  isAttendanceComplete,
  isPosterAligned,
  isUmbrellaTaskComplete,
  shuffleVendingNumbers,
  UMBRELLA_SPECS,
  VENDING_BUTTON_COUNT,
} from './commonTasksC3Logic';
import {
  getBlueprintCounts,
  getTasksByFilter,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

test('cmn_attendance generates exactly 3 errors and requires zero active mistakes', () => {
  const puzzle = generateAttendancePuzzle(seededRng(123));
  const errs = puzzle.rows.filter((r) => r.hasError);
  assert.equal(errs.length, ATTENDANCE_ERROR_COUNT);
  assert.equal(puzzle.errorRowIds.length, ATTENDANCE_ERROR_COUNT);
  for (const r of errs) {
    assert.notEqual(r.currentText, r.correctText);
    assert.ok(r.options.includes(r.correctText));
  }

  assert.equal(
    isAttendanceComplete({ rows: puzzle.rows, selectedValues: {}, activeWrongCount: 0 }),
    false
  );

  const fixes: Record<string, string> = {};
  for (const r of errs) fixes[r.id] = r.correctText;

  assert.equal(
    isAttendanceComplete({ rows: puzzle.rows, selectedValues: fixes, activeWrongCount: 1 }),
    false
  );
  assert.equal(
    isAttendanceComplete({ rows: puzzle.rows, selectedValues: fixes, activeWrongCount: 0 }),
    true
  );
});

test('cmn_vending shuffles 1..10 uniquely, steps ascending, and resets on error', () => {
  const arr = shuffleVendingNumbers(seededRng(99));
  assert.equal(arr.length, VENDING_BUTTON_COUNT);
  assert.equal(new Set(arr).size, VENDING_BUTTON_COUNT);

  const step1 = evaluateVendingPress(1, 1);
  assert.equal(step1.ok, true);
  assert.equal(step1.nextExpected, 2);
  assert.equal(step1.noteIndex, 0);

  const miss = evaluateVendingPress(2, 5);
  assert.equal(miss.ok, false);
  assert.equal(miss.nextExpected, 1);
  assert.equal(miss.completed, false);

  const final = evaluateVendingPress(10, 10);
  assert.equal(final.ok, true);
  assert.equal(final.completed, true);
  assert.equal(final.noteIndex, 9);
});

test('cmn_download computes match accuracy, speed boost, and gentle mid-drift', () => {
  const base = { freq: 2.8, amp: 0.6 };
  const exact = computeWaveMatch(base, base);
  assert.ok(exact > 0.99);
  const off = computeWaveMatch({ freq: 1.5, amp: 0.25 }, base);
  assert.ok(off < 0.35);
  assert.ok(computeDownloadRate(exact) > computeDownloadRate(off) * 5);

  const early = getDriftedTargetWave(base, 0.1, 1);
  assert.deepEqual(early, base);
  const mid = getDriftedTargetWave(base, 0.6, 1);
  assert.notEqual(mid.freq, base.freq);
});

test('cmn_poster enforces pin removal -> peel -> align (±2°) -> pin lock', () => {
  assert.equal(
    getPosterStage({
      oldPinsRemoved: [true, true, false, true],
      oldPosterPeeled: false,
      newPosterAligned: false,
      newPinsLocked: [false, false, false, false],
    }),
    'remove_old_pins'
  );
  assert.equal(
    getPosterStage({
      oldPinsRemoved: [true, true, true, true],
      oldPosterPeeled: false,
      newPosterAligned: false,
      newPinsLocked: [false, false, false, false],
    }),
    'peel_old'
  );
  assert.equal(isPosterAligned(10, 10, 1.5), true);
  assert.equal(isPosterAligned(10, 10, 3.2), false);
  assert.equal(isPosterAligned(30, 0, 0), false);
  assert.equal(
    getPosterStage({
      oldPinsRemoved: [true, true, true, true],
      oldPosterPeeled: true,
      newPosterAligned: true,
      newPinsLocked: [true, true, true, true],
    }),
    'done'
  );
});

test('cmn_umbrella validates orientation, kind, and color slot rules', () => {
  assert.equal(
    canStoreUmbrella({ kind: 'long', color: 'blue' }, true, { kind: 'long', color: 'blue' }).reason,
    'orientation'
  );
  assert.equal(
    canStoreUmbrella({ kind: 'long', color: 'blue' }, false, { kind: 'folding' }).reason,
    'kind'
  );
  assert.equal(
    canStoreUmbrella({ kind: 'long', color: 'blue' }, false, { kind: 'long', color: 'terra' }).reason,
    'color'
  );
  assert.equal(
    canStoreUmbrella({ kind: 'long', color: 'sage' }, false, { kind: 'long', color: 'sage' }).ok,
    true
  );
  assert.equal(
    canStoreUmbrella({ kind: 'folding', color: 'terra' }, false, { kind: 'folding' }).ok,
    true
  );
  assert.equal(isUmbrellaTaskComplete(UMBRELLA_SPECS.length), true);
});

test('All 15 common tasks are registered with unique IDs and valid allocation metadata', () => {
  const commons = getTasksByFilter('common', TASK_REGISTRY);
  assert.equal(commons.length, 15);
  const uniqueIds = new Set(TASK_REGISTRY.map((t) => t.id));
  assert.equal(uniqueIds.size, TASK_REGISTRY.length);
  for (const def of commons) {
    assert.equal(def.scope, 'common');
    assert.equal(isTaskAllocatable(def), true, `Task ${def.id} must be allocatable`);
  }
  const counts = getBlueprintCounts('common');
  assert.deepEqual(counts, { implemented: 15, planned: 15 });
});
