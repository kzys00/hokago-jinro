/**
 * Pure decoupled rules, grid math, and phase evaluators for Common Task Batch C-2 (6–10 / 15).
 * Tested directly with node:test (zero DOM/Canvas dependency).
 */

// ── 6. cmn_trash ────────────────────────────────────────────────
export const TRASH_ITEM_COUNT = 22;

export function getTrashPhase(state: {
  lockUnlocked: boolean;
  remainingItems: number;
}): 'unlock' | 'pull_hold' | 'done' {
  if (!state.lockUnlocked) return 'unlock';
  if (state.remainingItems > 0) return 'pull_hold';
  return 'done';
}

export function isHatchOpen(lockUnlocked: boolean, leverPull: number, holding: boolean): boolean {
  return lockUnlocked && holding && leverPull >= 0.85;
}

// ── 7. cmn_chalk ────────────────────────────────────────────────
export const CHALK_GRID_COLS = 32;
export const CHALK_GRID_ROWS = 14;
export const CHALK_ERASE_THRESHOLD = 0.9; // >= 90%
export const CHALK_SMOKE_THRESHOLD = 0.9;
export const CHALK_CLUMP_COUNT = 3;

export function computeGridClearRatio(grid: Float32Array | number[], initialSum: number): number {
  if (initialSum <= 0) return 1;
  let rem = 0;
  for (let i = 0; i < grid.length; i++) {
    rem += Math.max(0, grid[i]);
  }
  return Math.max(0, Math.min(1, 1 - rem / initialSum));
}

export function getChalkTaskStage(state: {
  boardClearRatio: number;
  smokeClearRatio: number;
  clumpsTrashed: number;
}): 'erase_board' | 'fan_smoke' | 'trash_clumps' | 'done' {
  if (state.boardClearRatio < CHALK_ERASE_THRESHOLD) return 'erase_board';
  if (state.smokeClearRatio < CHALK_SMOKE_THRESHOLD) return 'fan_smoke';
  if (state.clumpsTrashed < CHALK_CLUMP_COUNT) return 'trash_clumps';
  return 'done';
}

// ── 8. cmn_window ───────────────────────────────────────────────
export const WINDOW_PANE_COUNT = 4;
export const WINDOW_SNAP_TOL_PX = 10;
export const CRESCENT_LOCK_DEG = 90;

export function getWindowStage(state: {
  panesClosed: boolean[];
  crescentDeg: number;
  curtainsSnapped: [boolean, boolean];
}): 'close_panes' | 'turn_lock' | 'tie_curtains' | 'done' {
  if (state.panesClosed.length < WINDOW_PANE_COUNT || !state.panesClosed.every(Boolean)) {
    return 'close_panes';
  }
  if (state.crescentDeg < CRESCENT_LOCK_DEG) return 'turn_lock';
  if (!state.curtainsSnapped[0] || !state.curtainsSnapped[1]) return 'tie_curtains';
  return 'done';
}

// ── 9. cmn_locker ───────────────────────────────────────────────
export const LOCKER_GRID_COLS = 6;
export const LOCKER_GRID_ROWS = 4;

export interface CellOffset {
  c: number;
  r: number;
}

export interface LockerToolSpec {
  id: 'broom' | 'mop' | 'dustpan' | 'bucket' | 'rag_box';
  label: string;
  color: string;
  cells: CellOffset[];
}

export const LOCKER_TOOLS: LockerToolSpec[] = [
  {
    id: 'broom',
    label: 'ホウキ',
    color: '#9E7B5B',
    cells: [
      { c: 0, r: 0 },
      { c: 1, r: 0 },
      { c: 2, r: 0 },
      { c: 3, r: 0 },
    ],
  },
  {
    id: 'mop',
    label: 'モップ',
    color: '#6BA38D',
    cells: [
      { c: 0, r: 0 },
      { c: 1, r: 0 },
      { c: 2, r: 0 },
      { c: 2, r: 1 },
    ],
  },
  {
    id: 'dustpan',
    label: 'ちりとり',
    color: '#D4655A',
    cells: [
      { c: 0, r: 0 },
      { c: 1, r: 0 },
      { c: 0, r: 1 },
    ],
  },
  {
    id: 'bucket',
    label: 'バケツ',
    color: '#5B82A6',
    cells: [
      { c: 0, r: 0 },
      { c: 1, r: 0 },
      { c: 0, r: 1 },
      { c: 1, r: 1 },
    ],
  },
  {
    id: 'rag_box',
    label: '雑巾箱',
    color: '#F5CE52',
    cells: [
      { c: 0, r: 0 },
      { c: 1, r: 0 },
    ],
  },
];

/** Rotates cell offsets by 90° steps clockwise, normalized so min(c)=0 and min(r)=0. */
export function rotateCells90(cells: CellOffset[], quarterTurns: number): CellOffset[] {
  const turns = ((quarterTurns % 4) + 4) % 4;
  let out = cells.map((p) => ({ c: p.c, r: p.r }));
  for (let t = 0; t < turns; t++) {
    out = out.map((p) => ({ c: -p.r, r: p.c }));
  }
  const minC = Math.min(...out.map((p) => p.c));
  const minR = Math.min(...out.map((p) => p.r));
  return out.map((p) => ({ c: p.c - minC, r: p.r - minR }));
}

export function canPlaceLockerTool(
  toolCells: CellOffset[],
  originC: number,
  originR: number,
  occupiedKeys: Set<string>,
  cols = LOCKER_GRID_COLS,
  rows = LOCKER_GRID_ROWS
): boolean {
  for (const off of toolCells) {
    const c = originC + off.c;
    const r = originR + off.r;
    if (c < 0 || c >= cols || r < 0 || r >= rows) return false;
    if (occupiedKeys.has(`${c},${r}`)) return false;
  }
  return true;
}

export function getLockerStage(state: {
  placedCount: number;
  requiredCount: number;
  doorProgress: number;
  latched: boolean;
}): 'pack' | 'close_door' | 'lock_latch' | 'done' {
  if (state.placedCount < state.requiredCount) return 'pack';
  if (state.doorProgress < 0.92) return 'close_door';
  if (!state.latched) return 'lock_latch';
  return 'done';
}

// ── 10. cmn_clock ───────────────────────────────────────────────
export const CLOCK_SCREW_TURN_DEG = 360;
export const CLOCK_TIME_TOL_MIN = 2; // ±2 min

export function getClockStage(state: {
  screwsRemoved: [boolean, boolean];
  oldRemoved: [boolean, boolean];
  newInserted: [boolean, boolean];
  coverClosed: boolean;
  timeMatched: boolean;
}): 'unscrew' | 'replace_batteries' | 'close_cover' | 'set_time' | 'done' {
  if (!state.screwsRemoved[0] || !state.screwsRemoved[1]) return 'unscrew';
  if (!state.oldRemoved[0] || !state.oldRemoved[1] || !state.newInserted[0] || !state.newInserted[1]) {
    return 'replace_batteries';
  }
  if (!state.coverClosed) return 'close_cover';
  if (!state.timeMatched) return 'set_time';
  return 'done';
}

/** Circular 12-hour minute distance (0..360). */
export function circularMinuteDiff(aMin: number, bMin: number): number {
  const normA = ((aMin % 720) + 720) % 720;
  const normB = ((bMin % 720) + 720) % 720;
  const raw = Math.abs(normA - normB);
  return Math.min(raw, 720 - raw);
}

export function isClockWithinTolerance(
  currentMin: number,
  targetMin: number,
  tolMin = CLOCK_TIME_TOL_MIN
): boolean {
  return circularMinuteDiff(currentMin, targetMin) <= tolMin + 1e-6;
}

export function formatClock12(totalMin: number): string {
  const norm = ((Math.round(totalMin) % 720) + 720) % 720;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  const displayH = h === 0 ? 12 : h;
  return `${String(displayH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
