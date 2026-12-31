import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areAllCanistersOriented,
  areProjectorCornersAligned,
  areTimerPinsOk,
  DARKROOM_OK_MAX_SEC,
  DARKROOM_OK_MIN_SEC,
  isBeatTimingOk,
  isCalibrationZeroOk,
  isNextStandPartValid,
  isProjectorFocusSharp,
  isTelescopeAligned,
  isTrackInWindow,
  isTunerBpmOk,
  isTunerFreqOk,
  isValvePressureOk,
  isValveSequenceStepValid,
  isWeatherLogCorrect,
  isWindSafe,
  judgeDarkroomLift,
  PROJECTOR_FOCUS_TARGET,
  TELESCOPE_TARGET,
  TUNER_BPM_TARGET,
  TUNER_TARGET_HZ,
  WEATHER_READINGS,
  WIND_SAFE_THRESHOLD,
} from './map6TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('Map 6 registry integrity: 15 common + 10 each for m1..m6 with unique IDs', () => {
  const ids = TASK_REGISTRY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'TASK_REGISTRY IDs must be unique');

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  assert.deepEqual(getBlueprintCounts('m1'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m2'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m3'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m4'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m5'), { implemented: 10, planned: 10 });
  assert.deepEqual(getBlueprintCounts('m6'), { implemented: 10, planned: 10 });

  const eligibleM6 = getEligibleTasksForMap('m6');
  assert.equal(eligibleM6.length, 25);
  assert.equal(eligibleM6.every((t) => isTaskAllocatable(t)), true);

  const inst = TASK_REGISTRY.find((t) => t.id === 'm6_carry_instrument');
  const film = TASK_REGISTRY.find((t) => t.id === 'm6_carry_film');
  assert.ok(inst && film);
  assert.equal(inst.carryVisual, 'instrument_case');
  assert.equal(film.carryVisual, 'film_case');
  assert.equal(inst.isCarry, true);
  assert.equal(film.isCarry, true);
});

test('m6_carry_instrument, m6_valve, m6_telescope, m6_solar_timer, m6_fence_sign', () => {
  assert.equal(isNextStandPartValid(0, 'base'), true);
  assert.equal(isNextStandPartValid(0, 'desk'), false);
  assert.equal(isNextStandPartValid(2, 'desk'), true);

  assert.equal(isValveSequenceStepValid(0, 'main'), true);
  assert.equal(isValveSequenceStepValid(1, 'blue'), true);
  assert.equal(isValveSequenceStepValid(1, 'red'), false);
  assert.equal(isValvePressureOk(0.4), true);
  assert.equal(isValvePressureOk(0.1), false);
  assert.equal(isValvePressureOk(0.65), false);

  assert.equal(isTelescopeAligned(TELESCOPE_TARGET.ra, TELESCOPE_TARGET.dec), true);
  assert.equal(isTelescopeAligned(0.1, 0.9), false);
  assert.equal(isTrackInWindow(0.5, 0.55), true);
  assert.equal(isTrackInWindow(0.1, 0.9), false);

  assert.equal(areTimerPinsOk([7, 17]), true);
  assert.equal(areTimerPinsOk([7, 12]), false);

  assert.equal(isWindSafe(WIND_SAFE_THRESHOLD - 0.05), true);
  assert.equal(isWindSafe(WIND_SAFE_THRESHOLD + 0.1), false);
});

test('m6_projector, m6_darkroom, m6_weather, m6_tuner, m6_carry_film', () => {
  const tgt = [
    { x: 100, y: 100 },
    { x: 300, y: 100 },
    { x: 300, y: 200 },
    { x: 100, y: 200 },
  ];
  assert.equal(areProjectorCornersAligned(tgt, tgt), true);
  assert.equal(
    areProjectorCornersAligned([{ x: 130, y: 100 }, tgt[1], tgt[2], tgt[3]], tgt),
    false
  );
  assert.equal(isProjectorFocusSharp(PROJECTOR_FOCUS_TARGET), true);
  assert.equal(isProjectorFocusSharp(0.1), false);

  assert.equal(judgeDarkroomLift(DARKROOM_OK_MIN_SEC - 1), 'under');
  assert.equal(judgeDarkroomLift((DARKROOM_OK_MIN_SEC + DARKROOM_OK_MAX_SEC) / 2), 'ok');
  assert.equal(judgeDarkroomLift(DARKROOM_OK_MAX_SEC + 1), 'over');

  assert.equal(
    isWeatherLogCorrect({
      wind: WEATHER_READINGS[0].target,
      pressure: WEATHER_READINGS[1].target,
      temp: WEATHER_READINGS[2].target,
    }),
    true
  );
  assert.equal(isWeatherLogCorrect({ wind: 0, pressure: 1014, temp: 18 }), false);
  assert.equal(isCalibrationZeroOk(0.03), true);
  assert.equal(isCalibrationZeroOk(0.3), false);

  assert.equal(isTunerFreqOk(TUNER_TARGET_HZ + 1), true);
  assert.equal(isTunerFreqOk(TUNER_TARGET_HZ + 8), false);
  assert.equal(isTunerBpmOk(TUNER_BPM_TARGET), true);
  assert.equal(isTunerBpmOk(TUNER_BPM_TARGET + 20), false);
  assert.equal(isBeatTimingOk(95), true);
  assert.equal(isBeatTimingOk(200), false);

  assert.equal(areAllCanistersOriented([0, 0, 0, 0]), true);
  assert.equal(areAllCanistersOriented([0, 90, 0, 0]), false);
});
