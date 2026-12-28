import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustColumnCount,
  areAllWiresMatched,
  buildPrintTargets,
  canFlipMainBreaker,
  computeStainClearRatio,
  COTTON_REQUIRED_TAPS,
  evaluateIdSwipe,
  findWireSnapIndex,
  getColumnStatus,
  getFirstAidDeliverPhase,
  getFirstAidPickupPhase,
  ID_SWIPE_MAX_SEC,
  ID_SWIPE_MIN_SEC,
  isBroomDeliveryComplete,
  isDistributionComplete,
  isPaperAligned,
  isWaterLevelInTarget,
  SCHOOL_WIRE_SPECS,
  WATER_TARGET_TOL,
  WIRE_SNAP_RADIUS,
} from './commonTasksC1Logic';

test('cmn_carry_prints: alignment tolerance strictly enforces ±8px and ±4°', () => {
  assert.equal(isPaperAligned(0, 0, 0), true);
  assert.equal(isPaperAligned(8, -8, 4), true);
  assert.equal(isPaperAligned(-8, 8, -4), true);
  assert.equal(isPaperAligned(8.1, 0, 0), false);
  assert.equal(isPaperAligned(0, -8.5, 0), false);
  assert.equal(isPaperAligned(0, 0, 4.1), false);
  assert.equal(isPaperAligned(0, 0, 357), true); // wrapped -3°
});

test('cmn_carry_prints: column distribution handles add, excess return, and exact completion', () => {
  const targets = buildPrintTargets(1, 0); // [6, 5, 6, 5]
  assert.equal(targets.length, 4);
  let counts = [0, 0, 0, 0];
  counts = adjustColumnCount(counts, 0, 7);
  assert.equal(getColumnStatus(counts[0], targets[0]), 'over');
  counts = adjustColumnCount(counts, 0, -1); // return excess
  assert.equal(getColumnStatus(counts[0], targets[0]), 'exact');
  assert.equal(isDistributionComplete(counts, targets), false);

  counts = adjustColumnCount(counts, 1, -3); // clamped at 0
  assert.equal(counts[1], 0);
  counts = [6, 5, 6, 5];
  assert.equal(isDistributionComplete(counts, targets), true);
});

test('cmn_carry_firstaid: pickup and delivery phases follow strict order', () => {
  assert.equal(
    getFirstAidPickupPhase({ packedCount: 2, requiredCount: 3, lidClosed: false, bucklesLocked: [false, false] }),
    'pack'
  );
  assert.equal(
    getFirstAidPickupPhase({ packedCount: 3, requiredCount: 3, lidClosed: false, bucklesLocked: [false, false] }),
    'close_lid'
  );
  assert.equal(
    getFirstAidPickupPhase({ packedCount: 3, requiredCount: 3, lidClosed: true, bucklesLocked: [true, false] }),
    'lock_buckles'
  );
  assert.equal(
    getFirstAidPickupPhase({ packedCount: 3, requiredCount: 3, lidClosed: true, bucklesLocked: [true, true] }),
    'done'
  );

  assert.equal(
    getFirstAidDeliverPhase({ bucklesUnlocked: [true, false], cottonTaps: 3, gauzeSnapped: true, tapeLeft: 1, tapeRight: 1 }),
    'unlock'
  );
  assert.equal(
    getFirstAidDeliverPhase({ bucklesUnlocked: [true, true], cottonTaps: COTTON_REQUIRED_TAPS - 1, gauzeSnapped: false, tapeLeft: 0, tapeRight: 0 }),
    'cotton'
  );
  assert.equal(
    getFirstAidDeliverPhase({ bucklesUnlocked: [true, true], cottonTaps: COTTON_REQUIRED_TAPS, gauzeSnapped: false, tapeLeft: 0, tapeRight: 0 }),
    'gauze'
  );
  assert.equal(
    getFirstAidDeliverPhase({ bucklesUnlocked: [true, true], cottonTaps: COTTON_REQUIRED_TAPS, gauzeSnapped: true, tapeLeft: 1, tapeRight: 0 }),
    'tape'
  );
  assert.equal(
    getFirstAidDeliverPhase({ bucklesUnlocked: [true, true], cottonTaps: COTTON_REQUIRED_TAPS, gauzeSnapped: true, tapeLeft: 1, tapeRight: 1 }),
    'done'
  );
});

test('cmn_carry_broom: water ±6% band and >=92% erase + 3x wringer completion', () => {
  assert.equal(isWaterLevelInTarget(0.72, 0.72), true);
  assert.equal(isWaterLevelInTarget(0.72 + WATER_TARGET_TOL, 0.72), true);
  assert.equal(isWaterLevelInTarget(0.72 - 0.065, 0.72), false);

  const ratio92 = computeStainClearRatio([0.08], 1.0);
  assert.ok(ratio92 >= 0.9199);
  assert.equal(isBroomDeliveryComplete(0.91, 3), false);
  assert.equal(isBroomDeliveryComplete(0.92, 2), false);
  assert.equal(isBroomDeliveryComplete(0.92, 3), true);
});

test('cmn_idcard: swipe duration strictly validates 0.50s–1.05s window', () => {
  assert.equal(evaluateIdSwipe(0.8, 0.75), 'short');
  assert.equal(evaluateIdSwipe(1.0, ID_SWIPE_MIN_SEC - 0.01), 'too_fast');
  assert.equal(evaluateIdSwipe(1.0, ID_SWIPE_MIN_SEC), 'ok');
  assert.equal(evaluateIdSwipe(1.0, 0.78), 'ok');
  assert.equal(evaluateIdSwipe(1.0, ID_SWIPE_MAX_SEC), 'ok');
  assert.equal(evaluateIdSwipe(1.0, ID_SWIPE_MAX_SEC + 0.01), 'too_slow');
});

test('cmn_wires: 5 unique colorblind symbols, ±24px magnet snap, breaker locked until all match', () => {
  assert.equal(SCHOOL_WIRE_SPECS.length, 5);
  const symbols = new Set(SCHOOL_WIRE_SPECS.map((s) => s.symbol));
  assert.deepEqual(symbols, new Set(['△', '○', '□', '◇', '＋']));

  const targets = [
    { x: 100, y: 100 },
    { x: 100, y: 160 },
  ];
  assert.equal(findWireSnapIndex(100 + WIRE_SNAP_RADIUS, 100, targets), 0);
  assert.equal(findWireSnapIndex(100 + WIRE_SNAP_RADIUS + 1, 100, targets), -1);

  const rightOrder = [2, 0, 4, 1, 3];
  const partial = [1, 3, 0, 4, null];
  assert.equal(areAllWiresMatched(partial, rightOrder), false);
  assert.equal(canFlipMainBreaker(partial, rightOrder), false);

  const solved = [1, 3, 0, 4, 2];
  assert.equal(areAllWiresMatched(solved, rightOrder), true);
  assert.equal(canFlipMainBreaker(solved, rightOrder), true);
});
