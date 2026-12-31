import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areEqBandsSafe,
  areGearsMatched,
  areSeminarBookingsResolved,
  BALANCE_TARGET_GRAMS,
  COFFEE_BAR_MIN,
  COFFEE_FILL_MIN,
  COFFEE_TARGET_TEMP,
  COUNTER_COLD_MAX,
  COUNTER_HOT_MIN,
  EQ_SAFE_LEVEL,
  isArtLightAligned,
  isAtrBookSortedAsc,
  isBalanceMatched,
  isCoffeeFillOk,
  isCoffeePressureOk,
  isCoffeeTempOk,
  isCounterTempOk,
  isTicketLayoutValid,
} from './map7TasksLogic';
import {
  getBlueprintCounts,
  getEligibleTasksForMap,
  isTaskAllocatable,
  TASK_REGISTRY,
} from './taskRegistry';

test('Full 85-task registry integrity: 15 common + 10 each for m1..m7 with unique IDs', () => {
  const ids = TASK_REGISTRY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'TASK_REGISTRY IDs must be unique');
  assert.equal(TASK_REGISTRY.length, 85, 'Expected 15 common + 70 map tasks = 85 total');

  assert.deepEqual(getBlueprintCounts('common'), { implemented: 15, planned: 15 });
  for (const m of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const) {
    assert.deepEqual(getBlueprintCounts(m), { implemented: 10, planned: 10 });
    const elig = getEligibleTasksForMap(m);
    assert.equal(elig.length, 25);
    assert.equal(elig.every((t) => isTaskAllocatable(t)), true);
  }

  const art = TASK_REGISTRY.find((t) => t.id === 'm7_carry_artset');
  const books = TASK_REGISTRY.find((t) => t.id === 'm7_carry_books_atr');
  assert.ok(art && books);
  assert.equal(art.carryVisual, 'art_crate');
  assert.equal(books.carryVisual, 'book_cart');
});

test('m7_carry_artset, m7_ticket, m7_counter, m7_coffee, m7_feedback', () => {
  assert.equal(isArtLightAligned(0), true);
  assert.equal(isArtLightAligned(355), true);
  assert.equal(isArtLightAligned(60), false);

  assert.equal(isTicketLayoutValid(['set', 'set', 'noodle', 'noodle', 'side', 'side']), true);
  assert.equal(isTicketLayoutValid(['side', 'set', 'noodle', 'noodle', 'set', 'side']), false);

  assert.equal(isCounterTempOk(COUNTER_HOT_MIN, COUNTER_COLD_MAX), true);
  assert.equal(isCounterTempOk(COUNTER_HOT_MIN - 5, COUNTER_COLD_MAX), false);

  assert.equal(isCoffeeTempOk(COFFEE_TARGET_TEMP), true);
  assert.equal(isCoffeeTempOk(COFFEE_TARGET_TEMP + 10), false);
  assert.equal(isCoffeePressureOk(COFFEE_BAR_MIN + 0.5), true);
  assert.equal(isCoffeeFillOk(COFFEE_FILL_MIN + 0.05), true);
  assert.equal(isCoffeeFillOk(0.4), false);

  assert.equal(areEqBandsSafe([0.3, 0.4, 0.5, 0.2, 0.4, EQ_SAFE_LEVEL]), true);
  assert.equal(areEqBandsSafe([0.3, 0.9, 0.5, 0.2, 0.4, 0.4]), false);
});

test('m7_clockgear, m7_seminar, m7_carry_books_atr, m7_balance', () => {
  assert.equal(areGearsMatched(['L', 'M', 'S', 'M', 'S']), true);
  assert.equal(areGearsMatched(['S', 'M', 'L', 'M', 'S']), false);

  assert.equal(areSeminarBookingsResolved({ bk1: 'A', bk2: 'B', bk3: 'C' }), true);
  assert.equal(areSeminarBookingsResolved({ bk1: 'B', bk2: 'A', bk3: 'C' }), false);
  assert.equal(areSeminarBookingsResolved({ bk1: 'A', bk2: 'A', bk3: 'C' }), false);

  assert.equal(isAtrBookSortedAsc([101, 204, 312, 401, 515, 620]), true);
  assert.equal(isAtrBookSortedAsc([204, 101, 312]), false);

  assert.equal(isBalanceMatched(BALANCE_TARGET_GRAMS), true);
  assert.equal(isBalanceMatched(BALANCE_TARGET_GRAMS - 1), false);
});
