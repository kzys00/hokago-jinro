import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCatchResult,
  applySandRake,
  areNetKnotsPair,
  BALL_SPECS,
  BASKET_SAFE_TILT_MAX,
  buildCurvedTrackPoints,
  computeSandFlatRatio,
  createSandHeightField,
  evaluateLineCarProgress,
  HOSE_TARGET_TURNS,
  HURDLE_TARGET_METERS,
  isBallSlotMatch,
  isHurdleAtTarget,
  isPatternSequenceMatch,
  isScoreboardConfigExact,
  isShedCodeMatch,
  isWaterLevelInGreenBand,
  LEAVES_REQUIRED_COUNT,
  NET_PAIR_COUNT,
  SAND_COLS,
  SAND_ROWS,
  SCOREBOARD_TARGET_PRESETS,
  SHED_LOCK_PUZZLES,
  stepBasketUnload,
  stepHoseWinding,
  WATER_BAND_MAX,
  WATER_BAND_MIN,
} from './map3TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('Map 3 registry integrity: 15 common + 10 m1 + 10 m2 + 10 m3 with unique IDs', () => {
  const ids = TASK_REGISTRY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'TASK_REGISTRY IDs must be unique');

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m2'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m3'), { implemented: 10, planned: 10 });

  const eligibleM3 = getEligibleTasksForMap('m3');
  assert.equal(eligibleM3.length, 25);
  assert.equal(eligibleM3.every((t) => isTaskAllocatable(t)), true);

  const carryBalls = TASK_REGISTRY.find((t) => t.id === 'm3_carry_balls');
  assert.ok(carryBalls);
  assert.equal(carryBalls.isCarry, true);
  assert.equal(carryBalls.carryVisual, 'ball_basket');
  assert.ok(carryBalls.targetZones && carryBalls.targetZones.length > 0);
});

test('m3_carry_balls: matching slots and tilt spill guard', () => {
  assert.equal(BALL_SPECS.length, 3);
  assert.equal(isBallSlotMatch('basket', 'basket'), true);
  assert.equal(isBallSlotMatch('basket', 'volley'), false);

  // Too steep -> spills and resets progress
  const spill = stepBasketUnload({ progress: 0.6, spilled: false }, BASKET_SAFE_TILT_MAX + 0.05, 0.2);
  assert.equal(spill.spilled, true);
  assert.equal(spill.progress, 0);
  assert.equal(spill.done, false);

  // Safe green band advances until done
  let state = { progress: 0, spilled: false };
  for (let i = 0; i < 20; i++) {
    state = stepBasketUnload(state, 0.55, 0.12);
  }
  assert.equal(state.spilled, false);
  assert.equal(state.progress, 1);
});

test('m3_line: curved track generation and coverage/deviation gate', () => {
  const pts = buildCurvedTrackPoints(60, 480, 180, 45, 40);
  assert.equal(pts.length, 40);
  assert.equal(pts[0].x, 60);
  assert.equal(pts[pts.length - 1].x, 540);

  assert.equal(evaluateLineCarProgress(36, 40, 2, 40).ok, true);
  assert.equal(evaluateLineCarProgress(30, 40, 0, 40).ok, false); // low coverage
  assert.equal(evaluateLineCarProgress(40, 40, 10, 40).ok, false); // high out ratio
});

test('m3_net & m3_hurdle: knot pairs and target meter tolerance', () => {
  assert.equal(areNetKnotsPair(0, NET_PAIR_COUNT), true);
  assert.equal(areNetKnotsPair(NET_PAIR_COUNT + 2, 2), true);
  assert.equal(areNetKnotsPair(0, 1), false);
  assert.equal(areNetKnotsPair(2, 2), false);

  assert.deepEqual([...HURDLE_TARGET_METERS], [8, 16, 24]);
  assert.equal(isHurdleAtTarget(205, 200), true);
  assert.equal(isHurdleAtTarget(230, 200), false);
});

test('m3_sand: rake flattens mounded height field above 90%', () => {
  let seed = 0.25;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const grid = createSandHeightField(SAND_COLS, SAND_ROWS, rng);
  const initialFlat = computeSandFlatRatio(grid);
  assert.ok(initialFlat < 0.7, `expected uneven initial sand, got ${initialFlat}`);

  for (let pass = 0; pass < 6; pass++) {
    for (let ny = 0; ny <= 1; ny += 0.14) {
      for (let nx = 0; nx <= 1; nx += 0.1) {
        applySandRake(grid, SAND_COLS, SAND_ROWS, nx, ny, 2.0, 0.5);
      }
    }
  }
  assert.ok(computeSandFlatRatio(grid) >= 0.9);
});

test('m3_leaves & m3_flower: catch scoring rules and green water band', () => {
  const leaf = applyCatchResult(0, 0, 'leaf');
  assert.deepEqual(leaf, { score: 1, combo: 1, pointsAdded: 1, comboReset: false });

  const sakura = applyCatchResult(1, 1, 'sakura');
  assert.deepEqual(sakura, { score: 3, combo: 2, pointsAdded: 2, comboReset: false });

  const bee = applyCatchResult(5, 4, 'bee');
  assert.deepEqual(bee, { score: 5, combo: 0, pointsAdded: 0, comboReset: true });

  const capped = applyCatchResult(LEAVES_REQUIRED_COUNT - 1, 2, 'sakura');
  assert.equal(capped.score, LEAVES_REQUIRED_COUNT);

  assert.equal(isWaterLevelInGreenBand((WATER_BAND_MIN + WATER_BAND_MAX) / 2), true);
  assert.equal(isWaterLevelInGreenBand(WATER_BAND_MIN - 0.1), false);
  assert.equal(isWaterLevelInGreenBand(WATER_BAND_MAX + 0.1), false);
});

test('m3_faucet, m3_scoreboard, m3_shedlock: hose kink guard, exact match, and unlock puzzles', () => {
  // Fast winding triggers kink
  const kink = stepHoseWinding(1.5, Math.PI, 0.05);
  assert.equal(kink.kinked, true);
  assert.ok(kink.turns < 1.5);

  // Steady winding completes turns
  let turns = 0;
  let done = false;
  for (let i = 0; i < 40; i++) {
    const res = stepHoseWinding(turns, Math.PI / 4, 0.15);
    assert.equal(res.kinked, false);
    turns = res.turns;
    done = res.done;
  }
  assert.equal(turns, HOSE_TARGET_TURNS);
  assert.equal(done, true);

  const preset = SCOREBOARD_TARGET_PRESETS[0];
  assert.equal(isScoreboardConfigExact(preset, { ...preset }), true);
  assert.equal(isScoreboardConfigExact(preset, { ...preset, red: preset.red + 1 }), false);

  for (const p of SHED_LOCK_PUZZLES) {
    assert.equal(isShedCodeMatch(p.code, p.code), true);
    assert.equal(isShedCodeMatch([0, 0, 0], p.code), false);
    assert.equal(isPatternSequenceMatch(p.pattern, p.pattern), true);
    assert.equal(isPatternSequenceMatch(p.pattern.slice(0, -1), p.pattern), false);
  }
});
