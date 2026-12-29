import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlaceLockerTool,
  CHALK_CLUMP_COUNT,
  CHALK_GRID_COLS,
  CHALK_GRID_ROWS,
  circularMinuteDiff,
  computeGridClearRatio,
  formatClock12,
  getChalkTaskStage,
  getClockStage,
  getLockerStage,
  getTrashPhase,
  getWindowStage,
  isClockWithinTolerance,
  isHatchOpen,
  LOCKER_TOOLS,
  rotateCells90,
  TRASH_ITEM_COUNT,
} from './commonTasksC2Logic';

test('cmn_trash requires lock release and active hold at bottom for hatch', () => {
  assert.equal(TRASH_ITEM_COUNT, 22);
  assert.equal(getTrashPhase({ lockUnlocked: false, remainingItems: 22 }), 'unlock');
  assert.equal(getTrashPhase({ lockUnlocked: true, remainingItems: 5 }), 'pull_hold');
  assert.equal(getTrashPhase({ lockUnlocked: true, remainingItems: 0 }), 'done');

  assert.equal(isHatchOpen(false, 1.0, true), false);
  assert.equal(isHatchOpen(true, 0.5, true), false);
  assert.equal(isHatchOpen(true, 0.9, false), false);
  assert.equal(isHatchOpen(true, 0.9, true), true);
});

test('cmn_chalk tracks 32x14 grid clear ratio and 3-stage progression', () => {
  assert.equal(CHALK_GRID_COLS, 32);
  assert.equal(CHALK_GRID_ROWS, 14);
  const grid = new Float32Array(CHALK_GRID_COLS * CHALK_GRID_ROWS).fill(1);
  assert.equal(computeGridClearRatio(grid, grid.length), 0);

  for (let i = 0; i < Math.ceil(grid.length * 0.91); i++) grid[i] = 0;
  assert.ok(computeGridClearRatio(grid, grid.length) >= 0.9);

  assert.equal(getChalkTaskStage({ boardClearRatio: 0.5, smokeClearRatio: 0, clumpsTrashed: 0 }), 'erase_board');
  assert.equal(getChalkTaskStage({ boardClearRatio: 0.92, smokeClearRatio: 0.4, clumpsTrashed: 0 }), 'fan_smoke');
  assert.equal(getChalkTaskStage({ boardClearRatio: 0.92, smokeClearRatio: 0.95, clumpsTrashed: 2 }), 'trash_clumps');
  assert.equal(
    getChalkTaskStage({ boardClearRatio: 0.95, smokeClearRatio: 0.95, clumpsTrashed: CHALK_CLUMP_COUNT }),
    'done'
  );
});

test('cmn_window enforces panes -> 90 deg crescent -> 2 curtains order', () => {
  assert.equal(
    getWindowStage({ panesClosed: [true, true, false, true], crescentDeg: 100, curtainsSnapped: [true, true] }),
    'close_panes'
  );
  assert.equal(
    getWindowStage({ panesClosed: [true, true, true, true], crescentDeg: 80, curtainsSnapped: [true, true] }),
    'turn_lock'
  );
  assert.equal(
    getWindowStage({ panesClosed: [true, true, true, true], crescentDeg: 95, curtainsSnapped: [true, false] }),
    'tie_curtains'
  );
  assert.equal(
    getWindowStage({ panesClosed: [true, true, true, true], crescentDeg: 90, curtainsSnapped: [true, true] }),
    'done'
  );
});

test('cmn_locker rotates pieces, detects bounds/overlap, and stages door+latch', () => {
  const broom = LOCKER_TOOLS.find((t) => t.id === 'broom')!;
  const rotated = rotateCells90(broom.cells, 1);
  assert.equal(rotated.length, 4);
  assert.ok(rotated.every((p) => p.c === 0));
  assert.deepEqual(
    rotated.map((p) => p.r),
    [0, 1, 2, 3]
  );

  const occ = new Set(['1,0']);
  assert.equal(canPlaceLockerTool(broom.cells, 0, 0, occ), false);
  assert.equal(canPlaceLockerTool(broom.cells, 3, 0, new Set()), false);
  assert.equal(canPlaceLockerTool(broom.cells, 2, 0, new Set()), true);

  assert.equal(getLockerStage({ placedCount: 4, requiredCount: 5, doorProgress: 0, latched: false }), 'pack');
  assert.equal(getLockerStage({ placedCount: 5, requiredCount: 5, doorProgress: 0.5, latched: false }), 'close_door');
  assert.equal(getLockerStage({ placedCount: 5, requiredCount: 5, doorProgress: 0.96, latched: false }), 'lock_latch');
  assert.equal(getLockerStage({ placedCount: 5, requiredCount: 5, doorProgress: 1.0, latched: true }), 'done');
});

test('cmn_clock enforces unscrew -> battery -> cover -> set_time and ±2m circular diff', () => {
  assert.equal(circularMinuteDiff(719, 1), 2);
  assert.equal(isClockWithinTolerance(719, 1), true);
  assert.equal(isClockWithinTolerance(718, 1), false);
  assert.equal(formatClock12(0), '12:00');
  assert.equal(formatClock12(185), '03:05');

  assert.equal(
    getClockStage({
      screwsRemoved: [true, false],
      oldRemoved: [true, true],
      newInserted: [true, true],
      coverClosed: true,
      timeMatched: true,
    }),
    'unscrew'
  );
  assert.equal(
    getClockStage({
      screwsRemoved: [true, true],
      oldRemoved: [true, true],
      newInserted: [true, false],
      coverClosed: false,
      timeMatched: false,
    }),
    'replace_batteries'
  );
  assert.equal(
    getClockStage({
      screwsRemoved: [true, true],
      oldRemoved: [true, true],
      newInserted: [true, true],
      coverClosed: false,
      timeMatched: false,
    }),
    'close_cover'
  );
  assert.equal(
    getClockStage({
      screwsRemoved: [true, true],
      oldRemoved: [true, true],
      newInserted: [true, true],
      coverClosed: true,
      timeMatched: false,
    }),
    'set_time'
  );
  assert.equal(
    getClockStage({
      screwsRemoved: [true, true],
      oldRemoved: [true, true],
      newInserted: [true, true],
      coverClosed: true,
      timeMatched: true,
    }),
    'done'
  );
});
