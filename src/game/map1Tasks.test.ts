import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canPickCollatePage,
  checkLostItemTray,
  circularAngleDiffDeg,
  circularTickDiff,
  COLLATE_PAGE_COUNT,
  createExamSheets,
  generateGradingPaper,
  generateSafeCombo,
  getCollateStage,
  getFlyerDeliverStage,
  getFlyerPickupStage,
  getVentStage,
  isDeskAligned,
  isExamPickupComplete,
  isGradingPaperCorrect,
  isSafeTickAligned,
  isShoeTaskComplete,
  isTimingRingHit,
  LOST_ITEMS,
  SAFE_TICK_MAX,
  SHOE_PAIR_COUNT,
  SHOE_PLATE_NUMBERS,
} from './map1TasksLogic';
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

test('m1_carry_exams requires missing number selection and zero inverted sheets', () => {
  const { sheets, missingNo } = createExamSheets();
  assert.equal(sheets.length, 5);
  assert.equal(missingNo, 3);
  assert.equal(
    isExamPickupComplete({
      missingPicked: 2,
      missingNo,
      sheetsInverted: [false, false, false, false, false],
    }),
    false
  );
  assert.equal(
    isExamPickupComplete({
      missingPicked: 3,
      missingNo,
      sheetsInverted: [false, true, false, false, false],
    }),
    false
  );
  assert.equal(
    isExamPickupComplete({
      missingPicked: 3,
      missingNo,
      sheetsInverted: [false, false, false, false, false],
    }),
    true
  );
});

test('m1_grading validates all 5 marks and exact score * 20', () => {
  const paper = generateGradingPaper(seededRng(42));
  assert.equal(paper.expectedScore, paper.truthMarks.filter(Boolean).length * 20);
  assert.equal(
    isGradingPaperCorrect(paper, paper.truthMarks, String(paper.expectedScore)),
    true
  );
  assert.equal(
    isGradingPaperCorrect(paper, paper.truthMarks, String(paper.expectedScore + 20)),
    false
  );
  const wrongMarks = [...paper.truthMarks];
  wrongMarks[0] = !wrongMarks[0];
  assert.equal(
    isGradingPaperCorrect(paper, wrongMarks, String(paper.expectedScore)),
    false
  );
});

test('m1_collate enforces sequential 1..4 page pickup -> tap align -> staple hold', () => {
  assert.equal(canPickCollatePage(0, 1), true);
  assert.equal(canPickCollatePage(0, 2), false);
  assert.equal(
    getCollateStage({ collectedPages: [1, 2, 3], tappedAlignCount: 0, stapleHoldSec: 0 }),
    'pick_pages'
  );
  assert.equal(
    getCollateStage({
      collectedPages: Array.from({ length: COLLATE_PAGE_COUNT }, (_, i) => i + 1),
      tappedAlignCount: 1,
      stapleHoldSec: 0,
    }),
    'tap_align'
  );
  assert.equal(
    getCollateStage({ collectedPages: [1, 2, 3, 4], tappedAlignCount: 2, stapleHoldSec: 0.2 }),
    'staple'
  );
  assert.equal(
    getCollateStage({ collectedPages: [1, 2, 3, 4], tappedAlignCount: 2, stapleHoldSec: 0.55 }),
    'set_done'
  );
});

test('m1_desks enforces ±6px position and ±3° angle tolerance', () => {
  assert.equal(isDeskAligned(5, -6, 2.5), true);
  assert.equal(isDeskAligned(7, 0, 0), false);
  assert.equal(isDeskAligned(0, 0, 3.5), false);
});

test('m1_safe generates 3-step cw/ccw/cw combo and checks circular tick tolerance', () => {
  const combo = generateSafeCombo(seededRng(77));
  assert.equal(combo.length, 3);
  assert.deepEqual(
    combo.map((c) => c.dir),
    ['cw', 'ccw', 'cw']
  );
  assert.equal(circularTickDiff(0, SAFE_TICK_MAX - 1), 1);
  assert.equal(isSafeTickAligned(0, SAFE_TICK_MAX - 1), true);
  assert.equal(isSafeTickAligned(0, 3), false);
});

test('m1_timing checks circular angular window ±22°', () => {
  assert.equal(circularAngleDiffDeg(355, 10), 15);
  assert.equal(isTimingRingHit(350, 0), true);
  assert.equal(isTimingRingHit(25, 0), false);
});

test('m1_vent follows unscrew -> scrub -> dry -> remount -> tighten -> done', () => {
  assert.equal(
    getVentStage({
      screwsRemoved: [true, true, false, true],
      dirtRemainingRatio: 0.5,
      dryProgress: 0,
      filterMounted: false,
      screwsTightened: [false, false, false, false],
    }),
    'unscrew'
  );
  assert.equal(
    getVentStage({
      screwsRemoved: [true, true, true, true],
      dirtRemainingRatio: 0.05,
      dryProgress: 1,
      filterMounted: true,
      screwsTightened: [true, true, true, true],
    }),
    'done'
  );
});

test('m1_lostfound verifies all 8 items map strictly to their memo tray', () => {
  assert.equal(LOST_ITEMS.length, 8);
  const redBottle = LOST_ITEMS.find((i) => i.label === '赤水筒')!;
  assert.equal(checkLostItemTray(redBottle, '2a'), false);
  assert.equal(checkLostItemTray(redBottle, '2b'), true);
});

test('m1_shoes validates all 6 plates and 4 upright shoe pairs', () => {
  assert.equal(
    isShoeTaskComplete({
      platesCorrect: SHOE_PLATE_NUMBERS.map(() => true),
      shoesFlipped: Array.from({ length: SHOE_PAIR_COUNT }, () => false),
    }),
    true
  );
  assert.equal(
    isShoeTaskComplete({
      platesCorrect: SHOE_PLATE_NUMBERS.map(() => true),
      shoesFlipped: [false, true, false, false],
    }),
    false
  );
});

test('m1_carry_flyers progresses pickup and delivery stages accurately', () => {
  assert.equal(
    getFlyerPickupStage({ packedGood: 6, oldRejected: 3, oldTotal: 3, tapeCrossed: [true, false] }),
    'tape_box'
  );
  assert.equal(
    getFlyerPickupStage({ packedGood: 6, oldRejected: 3, oldTotal: 3, tapeCrossed: [true, true] }),
    'done'
  );
  assert.equal(
    getFlyerDeliverStage({ boxCutOpen: false, shelfCounts: [0, 0, 0] }),
    'cut_open'
  );
  assert.equal(
    getFlyerDeliverStage({ boxCutOpen: true, shelfCounts: [2, 2, 2] }),
    'done'
  );
});

test('All 15 common tasks and all 10 Map 1 tasks are registered uniquely and allocatable', () => {
  const commons = getTasksByFilter('common', TASK_REGISTRY);
  const m1s = getTasksByFilter('m1', TASK_REGISTRY);
  assert.equal(commons.length, 15);
  assert.equal(m1s.length, 10);
  const uniqueIds = new Set(TASK_REGISTRY.map((t) => t.id));
  assert.equal(uniqueIds.size, TASK_REGISTRY.length);
  for (const def of [...commons, ...m1s]) {
    assert.equal(isTaskAllocatable(def), true, `Task ${def.id} must be allocatable`);
  }
  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
});
