import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BALL_PSI_MAX,
  BALL_PSI_MIN,
  buildArmorPieces,
  buildFigureEightPoint,
  HOOP_TARGET_HEIGHT_M,
  isArmorSlotMatch,
  isBallPsiOk,
  isHoopHeightLockedOk,
  isKinkAngleTooSharp,
  isNextVaultTierValid,
  isPoolChemistryOk,
  isRopeTensionOk,
  isStageLightMatched,
  isSwimAlternateValid,
  isTatamiShugijikiValid,
  isVaultAligned,
  POOL_CL_MAX,
  POOL_CL_MIN,
  POOL_PH_MAX,
  POOL_PH_MIN,
  REEL_OVERWIND_SPEED,
  REEL_WIND_TARGET_TURNS,
  ROPE_TENSION_MAX,
  ROPE_TENSION_MIN,
  STAGE_LIGHT_TARGET,
  stepMicReelWind,
  TATAMI_TARGET_HORIZONTAL,
} from './map5TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('Map 5 registry integrity: 15 common + 10 each for m1..m5 with unique IDs', () => {
  const ids = TASK_REGISTRY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'TASK_REGISTRY IDs must be unique');

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m2'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m3'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m4'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m5'), { implemented: 10, planned: 10 });

  const eligibleM5 = getEligibleTasksForMap('m5');
  assert.equal(eligibleM5.length, 25);
  assert.equal(eligibleM5.every((t) => isTaskAllocatable(t)), true);

  const micTask = TASK_REGISTRY.find((t) => t.id === 'm5_carry_micreel');
  const towelsTask = TASK_REGISTRY.find((t) => t.id === 'm5_carry_towels');
  assert.ok(micTask);
  assert.ok(towelsTask);
  assert.equal(micTask.carryVisual, 'mic_reel');
  assert.equal(towelsTask.carryVisual, 'swim_basket');
  assert.equal(micTask.isCarry, true);
  assert.equal(towelsTask.isCarry, true);
});

test('m5_carry_micreel & m5_stage_light: winding tangle guard and spotlight match', () => {
  const smooth = stepMicReelWind(1.0, Math.PI, 0.5);
  assert.equal(smooth.tangled, false);
  assert.ok(smooth.turns > 1.0);

  const fastDelta = (REEL_OVERWIND_SPEED + 2) * Math.PI * 2 * 0.2;
  const tangled = stepMicReelWind(1.5, fastDelta, 0.2);
  assert.equal(tangled.tangled, true);
  assert.ok(tangled.turns < 1.5);

  const finished = stepMicReelWind(REEL_WIND_TARGET_TURNS - 0.1, Math.PI, 0.5);
  assert.equal(finished.done, true);

  const t1 = { x: 120, y: 140 };
  const t2 = { x: 300, y: 140 };
  assert.equal(
    isStageLightMatched(
      {
        spot1X: 124,
        spot1Y: 138,
        spot2X: 295,
        spot2Y: 142,
        warmth: STAGE_LIGHT_TARGET.warmth,
        iris: STAGE_LIGHT_TARGET.iris,
        faderOn: false,
      },
      t1,
      t2
    ),
    true
  );
  assert.equal(
    isStageLightMatched(
      {
        spot1X: 200,
        spot1Y: 140,
        spot2X: 300,
        spot2Y: 140,
        warmth: STAGE_LIGHT_TARGET.warmth,
        iris: STAGE_LIGHT_TARGET.iris,
        faderOn: false,
      },
      t1,
      t2
    ),
    false
  );
});

test('m5_cable, m5_vault, m5_hoop: figure-8 curve, kink check, stacking, height/PSI', () => {
  const p0 = buildFigureEightPoint(200, 150, 80, 50, 0);
  assert.equal(p0.x, 200);
  assert.equal(p0.y, 150);
  assert.equal(isKinkAngleTooSharp(0, Math.PI * 0.9), true);
  assert.equal(isKinkAngleTooSharp(0, 0.4), false);

  assert.equal(isNextVaultTierValid(0, 5), true);
  assert.equal(isNextVaultTierValid(0, 4), false);
  assert.equal(isNextVaultTierValid(4, 1), true);
  assert.equal(isVaultAligned(206, 200), true);
  assert.equal(isVaultAligned(230, 200), false);

  assert.equal(isHoopHeightLockedOk(HOOP_TARGET_HEIGHT_M), true);
  assert.equal(isHoopHeightLockedOk(HOOP_TARGET_HEIGHT_M + 0.05), false);
  assert.equal(isBallPsiOk((BALL_PSI_MIN + BALL_PSI_MAX) / 2), true);
  assert.equal(isBallPsiOk(BALL_PSI_MAX + 0.5), false);
});

test('m5_tatami, m5_armor, m5_pool_ph, m5_rope, m5_carry_towels', () => {
  const validCells = TATAMI_TARGET_HORIZONTAL.map((isHorizontal, id) => ({ id, isHorizontal }));
  assert.equal(isTatamiShugijikiValid(validCells), true);
  const invertedCells = TATAMI_TARGET_HORIZONTAL.map((h, id) => ({ id, isHorizontal: !h }));
  assert.equal(isTatamiShugijikiValid(invertedCells), true);
  const badCells = [...validCells];
  badCells[0] = { ...badCells[0], isHorizontal: !badCells[0].isHorizontal };
  assert.equal(isTatamiShugijikiValid(badCells), false);

  const pieces = buildArmorPieces();
  assert.equal(pieces.length, 6);
  assert.equal(isArmorSlotMatch(pieces[0], pieces[0].tagNo, pieces[0].part), true);
  assert.equal(isArmorSlotMatch(pieces[0], 103, 'kote'), false);

  assert.equal(
    isPoolChemistryOk((POOL_PH_MIN + POOL_PH_MAX) / 2, (POOL_CL_MIN + POOL_CL_MAX) / 2),
    true
  );
  assert.equal(isPoolChemistryOk(6.8, 0.7), false);

  assert.equal(isRopeTensionOk((ROPE_TENSION_MIN + ROPE_TENSION_MAX) / 2), true);
  assert.equal(isRopeTensionOk(0.95), false);

  assert.equal(isSwimAlternateValid(null, 'board_blue'), true);
  assert.equal(isSwimAlternateValid('board_blue', 'board_yellow'), true);
  assert.equal(isSwimAlternateValid('board_blue', 'board_blue'), false);
});
