/**
 * Pure game rules & numeric evaluators for Common Task Batch C-1 (1–5 / 15).
 * Decoupled from Canvas/DOM so every threshold is directly unit-tested with node:test.
 */

// ── 1. cmn_carry_prints ─────────────────────────────────────────
export const PAPER_ALIGN_POS_TOL = 8; // ±8px
export const PAPER_ALIGN_DEG_TOL = 4; // ±4°

export function isPaperAligned(dx: number, dy: number, angleDeg: number): boolean {
  const normDeg = Math.abs((((angleDeg % 360) + 540) % 360) - 180);
  return (
    Math.abs(dx) <= PAPER_ALIGN_POS_TOL &&
    Math.abs(dy) <= PAPER_ALIGN_POS_TOL &&
    normDeg <= PAPER_ALIGN_DEG_TOL
  );
}

export function adjustColumnCount(counts: number[], colIdx: number, delta: number): number[] {
  if (colIdx < 0 || colIdx >= counts.length) return counts;
  const next = counts.slice();
  next[colIdx] = Math.max(0, next[colIdx] + delta);
  return next;
}

export function getColumnStatus(count: number, target: number): 'under' | 'exact' | 'over' {
  if (count === target) return 'exact';
  return count < target ? 'under' : 'over';
}

export function isDistributionComplete(counts: number[], targets: number[]): boolean {
  if (counts.length !== targets.length || counts.length === 0) return false;
  return targets.every((t, i) => counts[i] === t);
}

export function buildPrintTargets(difficulty: 1 | 2 | 3, seed = 0): number[] {
  const presets =
    difficulty === 1
      ? [
          [6, 5, 6, 5],
          [5, 6, 4, 5],
        ]
      : [
          [6, 5, 6, 5, 4],
          [5, 7, 5, 6, 5],
        ];
  return presets[Math.abs(seed) % presets.length].slice();
}

// ── 2. cmn_carry_firstaid ───────────────────────────────────────
export type FirstAidItemId = 'bandage' | 'antiseptic' | 'icepack';

export type FirstAidPickupPhase = 'pack' | 'close_lid' | 'lock_buckles' | 'done';

export function getFirstAidPickupPhase(state: {
  packedCount: number;
  requiredCount: number;
  lidClosed: boolean;
  bucklesLocked: [boolean, boolean];
}): FirstAidPickupPhase {
  if (state.packedCount < state.requiredCount) return 'pack';
  if (!state.lidClosed) return 'close_lid';
  if (!state.bucklesLocked[0] || !state.bucklesLocked[1]) return 'lock_buckles';
  return 'done';
}

export type FirstAidDeliverPhase = 'unlock' | 'cotton' | 'gauze' | 'tape' | 'done';

export const COTTON_REQUIRED_TAPS = 3;

export function getFirstAidDeliverPhase(state: {
  bucklesUnlocked: [boolean, boolean];
  cottonTaps: number;
  gauzeSnapped: boolean;
  tapeLeft: number;
  tapeRight: number;
}): FirstAidDeliverPhase {
  if (!state.bucklesUnlocked[0] || !state.bucklesUnlocked[1]) return 'unlock';
  if (state.cottonTaps < COTTON_REQUIRED_TAPS) return 'cotton';
  if (!state.gauzeSnapped) return 'gauze';
  if (state.tapeLeft < 1 || state.tapeRight < 1) return 'tape';
  return 'done';
}

// ── 3. cmn_carry_broom ──────────────────────────────────────────
export const WATER_TARGET_TOL = 0.06; // ±6%
export const STAIN_ERASE_THRESHOLD = 0.92; // >= 92%
export const WRINGER_REQUIRED_PRESSES = 3;

export function isWaterLevelInTarget(level: number, target: number, tol = WATER_TARGET_TOL): boolean {
  return Math.abs(level - target) <= tol + 1e-9;
}

export function computeStainClearRatio(remainingWeights: number[], initialTotal: number): number {
  if (initialTotal <= 0) return 1;
  const rem = remainingWeights.reduce((acc, v) => acc + Math.max(0, v), 0);
  return Math.max(0, Math.min(1, 1 - rem / initialTotal));
}

export function isBroomDeliveryComplete(clearRatio: number, wringerPresses: number): boolean {
  return clearRatio >= STAIN_ERASE_THRESHOLD && wringerPresses >= WRINGER_REQUIRED_PRESSES;
}

// ── 4. cmn_idcard ───────────────────────────────────────────────
export const ID_SWIPE_MIN_SEC = 0.5;
export const ID_SWIPE_MAX_SEC = 1.05;
export const ID_SWIPE_COMPLETE_PROGRESS = 0.96;

export type IdSwipeResult = 'ok' | 'too_fast' | 'too_slow' | 'short';

export function evaluateIdSwipe(progress: number, durationSec: number): IdSwipeResult {
  if (progress < ID_SWIPE_COMPLETE_PROGRESS) return 'short';
  if (durationSec < ID_SWIPE_MIN_SEC) return 'too_fast';
  if (durationSec > ID_SWIPE_MAX_SEC) return 'too_slow';
  return 'ok';
}

export function getIdSwipeFeedback(result: IdSwipeResult): { label: string; color: string } {
  switch (result) {
    case 'ok':
      return { label: 'OK! 認証完了', color: '#6BA38D' };
    case 'too_fast':
      return { label: '速すぎます', color: '#F5CE52' };
    case 'too_slow':
      return { label: '遅すぎます', color: '#F5CE52' };
    case 'short':
      return { label: '最後まで通して', color: '#F5CE52' };
  }
}

// ── 5. cmn_wires ────────────────────────────────────────────────
export const WIRE_SNAP_RADIUS = 24; // ±24px

export type WireSymbol = '△' | '○' | '□' | '◇' | '＋';

export interface WireColorSpec {
  id: number;
  color: string;
  symbol: WireSymbol;
}

export const SCHOOL_WIRE_SPECS: WireColorSpec[] = [
  { id: 0, color: '#D4655A', symbol: '△' }, // テラコッタ赤
  { id: 1, color: '#F5CE52', symbol: '○' }, // 山吹黄
  { id: 2, color: '#5B82A6', symbol: '□' }, // ダスティブルー
  { id: 3, color: '#6BA38D', symbol: '◇' }, // セージ緑
  { id: 4, color: '#E6DFD3', symbol: '＋' }, // 漆喰白
];

export function findWireSnapIndex(
  x: number,
  y: number,
  rightNodes: Array<{ x: number; y: number }>,
  snapRadius = WIRE_SNAP_RADIUS
): number {
  let bestIdx = -1;
  let bestDist = snapRadius;
  for (let i = 0; i < rightNodes.length; i++) {
    const d = Math.hypot(x - rightNodes[i].x, y - rightNodes[i].y);
    if (d <= bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function areAllWiresMatched(
  connections: Array<number | null>,
  rightOrder: number[],
  totalPairs = SCHOOL_WIRE_SPECS.length
): boolean {
  if (connections.length < totalPairs) return false;
  for (let leftIdx = 0; leftIdx < totalPairs; leftIdx++) {
    const rSlot = connections[leftIdx];
    if (rSlot === null || rSlot === undefined || rSlot < 0 || rSlot >= rightOrder.length) {
      return false;
    }
    if (rightOrder[rSlot] !== leftIdx) {
      return false;
    }
  }
  return true;
}

export function canFlipMainBreaker(
  connections: Array<number | null>,
  rightOrder: number[],
  totalPairs = SCHOOL_WIRE_SPECS.length
): boolean {
  return areAllWiresMatched(connections, rightOrder, totalPairs);
}
