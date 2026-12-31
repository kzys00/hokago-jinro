// Pure DOM-free logic for Map 3 (校庭・総合グラウンド) 10 unique tasks.

// ── 1. m3_carry_balls (ボールカゴ詰め＆ゴール前運搬) ─────────────────────────

export type BallKind = 'basket' | 'volley' | 'soccer';

export interface BallSpec {
  id: string;
  kind: BallKind;
  label: string;
  color: string;
  radius: number;
}

export const BALL_SPECS: BallSpec[] = [
  { id: 'ball_b1', kind: 'basket', label: 'バスケ', color: '#D97B38', radius: 28 },
  { id: 'ball_s1', kind: 'soccer', label: 'サッカー', color: '#F5F2EA', radius: 24 },
  { id: 'ball_v1', kind: 'volley', label: 'バレー', color: '#F2E7CF', radius: 20 },
];

export function isBallSlotMatch(ballKind: BallKind, slotKind: BallKind): boolean {
  return ballKind === slotKind;
}

export const BASKET_SAFE_TILT_MAX = 0.72; // tilt ratio above this causes spill!
export const BASKET_UNLOAD_HOLD_SEC = 1.6;

export function stepBasketUnload(
  state: { progress: number; spilled: boolean },
  tiltValue: number, // 0..1 from tilt slider
  dt: number
): { progress: number; spilled: boolean; done: boolean } {
  if (tiltValue > BASKET_SAFE_TILT_MAX) {
    return { progress: 0, spilled: true, done: false };
  }
  if (tiltValue >= 0.25) {
    const rate = 0.45 + (tiltValue - 0.25) * 0.9;
    const next = Math.min(1, state.progress + rate * dt);
    return { progress: next, spilled: false, done: next >= 1 };
  }
  return { progress: state.progress, spilled: false, done: false };
}

// ── 2. m3_line (長距離ラインカー白線引き) ───────────────────────────────────

export interface TrackPoint {
  x: number;
  y: number;
}

export const LINE_TRACK_TOLERANCE_PX = 18;
export const LINE_MIN_COVERAGE = 0.9;
export const LINE_MAX_OUT_RATIO = 0.18;

export function buildCurvedTrackPoints(
  startX: number,
  width: number,
  centerY: number,
  amplitude: number,
  count = 40
): TrackPoint[] {
  const pts: TrackPoint[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = startX + t * width;
    const y = centerY - Math.sin(t * Math.PI * 1.15) * amplitude + Math.cos(t * Math.PI * 2.0) * (amplitude * 0.28);
    pts.push({ x, y });
  }
  return pts;
}

export function evaluateLineCarProgress(
  coveredCount: number,
  totalTrackPoints: number,
  outSamples: number,
  totalSamples: number
): { coverage: number; outRatio: number; ok: boolean } {
  const coverage = totalTrackPoints > 0 ? Math.min(1, coveredCount / totalTrackPoints) : 0;
  const outRatio = totalSamples > 0 ? Math.min(1, outSamples / totalSamples) : 0;
  return {
    coverage,
    outRatio,
    ok: coverage >= LINE_MIN_COVERAGE && outRatio <= LINE_MAX_OUT_RATIO,
  };
}

// ── 3. m3_net (サッカーゴールネット破れ修復) ────────────────────────────────

export const NET_PAIR_COUNT = 6;
export const NET_TIGHTEN_TAPS = 3;

export function areNetKnotsPair(a: number, b: number, totalPairs = NET_PAIR_COUNT): boolean {
  if (a === b) return false;
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  // Left side indices: 0..totalPairs-1, Right side indices: totalPairs..2*totalPairs-1
  return min >= 0 && min < totalPairs && max === min + totalPairs;
}

// ── 4. m3_hurdle (ハードル間隔メジャー測定＆ロック) ─────────────────────────

export const HURDLE_TARGET_METERS = [8, 16, 24] as const;
export const HURDLE_POS_TOLERANCE_PX = 14;

export function isHurdleAtTarget(actualX: number, targetX: number, tol = HURDLE_POS_TOLERANCE_PX): boolean {
  return Math.abs(actualX - targetX) <= tol;
}

// ── 5. m3_sand (砂場トンボ均し) ─────────────────────────────────────────────

export const SAND_COLS = 16;
export const SAND_ROWS = 9;
export const SAND_FLAT_TOLERANCE = 0.2;
export const SAND_REQUIRED_FLAT_RATIO = 0.9;

export function createSandHeightField(
  cols = SAND_COLS,
  rows = SAND_ROWS,
  rng: () => number = Math.random
): number[] {
  const grid = new Array<number>(cols * rows).fill(0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      // Deterministic-feeling mound + pit pattern with gentle randomness
      const mound = Math.sin((c / cols) * Math.PI * 2.4) * Math.cos((r / rows) * Math.PI * 1.6);
      const jitter = (rng() - 0.5) * 0.45;
      grid[idx] = Math.max(-1, Math.min(1, mound * 0.8 + jitter));
    }
  }
  return grid;
}

export function applySandRake(
  grid: number[],
  cols: number,
  rows: number,
  normX: number,
  normY: number,
  radius = 1.65,
  strength = 0.42
): void {
  const cx = normX * (cols - 1);
  const cy = normY * (rows - 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = Math.hypot(c - cx, r - cy);
      if (d <= radius) {
        const w = (1 - d / radius) * strength;
        const idx = r * cols + c;
        grid[idx] *= 1 - w;
      }
    }
  }
}

export function computeSandFlatRatio(
  grid: number[],
  tolerance = SAND_FLAT_TOLERANCE
): number {
  if (grid.length === 0) return 0;
  let flat = 0;
  for (let i = 0; i < grid.length; i++) {
    if (Math.abs(grid[i]) <= tolerance) flat++;
  }
  return flat / grid.length;
}

// ── 6. m3_leaves (落ち葉＆紙ヒコーキ網キャッチ) ─────────────────────────────

export type FlyingItemKind = 'leaf' | 'plane' | 'sakura' | 'bee';

export const LEAVES_REQUIRED_COUNT = 16;

export function applyCatchResult(
  score: number,
  combo: number,
  kind: FlyingItemKind
): { score: number; combo: number; pointsAdded: number; comboReset: boolean } {
  if (kind === 'bee') {
    return { score, combo: 0, pointsAdded: 0, comboReset: true };
  }
  const add = kind === 'sakura' ? 2 : 1;
  return {
    score: Math.min(LEAVES_REQUIRED_COUNT, score + add),
    combo: combo + 1,
    pointsAdded: add,
    comboReset: false,
  };
}

// ── 7. m3_flower (花壇の穴掘り・種まき・精密水やり) ─────────────────────────

export const FLOWER_HOLE_COUNT = 3;
export const FLOWER_SEEDS_PER_HOLE = 2;
export const WATER_BAND_MIN = 0.48;
export const WATER_BAND_MAX = 0.68;

export function isWaterLevelInGreenBand(level: number): boolean {
  return level >= WATER_BAND_MIN && level <= WATER_BAND_MAX;
}

// ── 8. m3_faucet (外水道パッキン締め＆ホース巻取り) ─────────────────────────

export const FAUCET_TIGHTEN_TARGET_DEG = 270;
export const HOSE_TARGET_TURNS = 4.0;
export const HOSE_KINK_SPEED_THRESHOLD = 3.8; // turns per second

export function stepHoseWinding(
  turns: number,
  deltaRad: number,
  dt: number
): { turns: number; kinked: boolean; done: boolean } {
  const deltaTurns = deltaRad / (Math.PI * 2);
  if (deltaTurns <= 0) {
    return { turns, kinked: false, done: turns >= HOSE_TARGET_TURNS };
  }
  const speed = dt > 0.001 ? deltaTurns / dt : 0;
  if (speed > HOSE_KINK_SPEED_THRESHOLD) {
    return {
      turns: Math.max(0, turns - 0.12),
      kinked: true,
      done: false,
    };
  }
  const next = Math.min(HOSE_TARGET_TURNS, turns + deltaTurns);
  return { turns: next, kinked: false, done: next >= HOSE_TARGET_TURNS };
}

// ── 9. m3_scoreboard (スコアボード配線＆得点セット) ─────────────────────────

export interface ScoreboardConfig {
  red: number;
  white: number;
  minutes: number;
  seconds: number;
}

export const SCOREBOARD_WIRE_COLORS = [
  { id: 'red', label: '赤信号', hex: '#D4655A' },
  { id: 'blue', label: '青タイマー', hex: '#5B82A6' },
  { id: 'yellow', label: '黄電源', hex: '#F5CE52' },
  { id: 'sage', label: '緑同期', hex: '#6BA38D' },
] as const;

export const SCOREBOARD_TARGET_PRESETS: ScoreboardConfig[] = [
  { red: 14, white: 9, minutes: 2, seconds: 30 },
  { red: 8, white: 11, minutes: 1, seconds: 45 },
  { red: 16, white: 12, minutes: 3, seconds: 0 },
];

export function isScoreboardConfigExact(a: ScoreboardConfig, b: ScoreboardConfig): boolean {
  return a.red === b.red && a.white === b.white && a.minutes === b.minutes && a.seconds === b.seconds;
}

// ── 10. m3_shedlock (体育倉庫3桁ダイヤル＋パターン開錠) ─────────────────────

export interface ShedLockPuzzle {
  clues: string[];
  code: [number, number, number];
  /** Indices in 0..8 representing a 3x3 dot grid (row-major). */
  pattern: number[];
  patternHint: string;
}

export const SHED_LOCK_PUZZLES: ShedLockPuzzle[] = [
  {
    clues: ['① ボールカゴの数 = 2 + 2', '② ゴールネット = 1 + 1', '③ ラインカー = 9 - 2'],
    code: [4, 2, 7],
    pattern: [0, 1, 2, 4, 6, 7, 8],
    patternHint: 'Z字型（左上→右上→中央→左下→右下）',
  },
  {
    clues: ['① ハードル台数 = 1 + 2', '② 巻尺の数 = 8 - 3', '③ スコップ本数 = 3 × 2'],
    code: [3, 5, 6],
    pattern: [0, 3, 6, 7, 8, 5, 2],
    patternHint: 'U字型（左上→左下→右下→右上）',
  },
];

export function isShedCodeMatch(
  actual: [number, number, number],
  target: [number, number, number]
): boolean {
  return actual[0] === target[0] && actual[1] === target[1] && actual[2] === target[2];
}

export function isPatternSequenceMatch(actual: number[], target: number[]): boolean {
  if (actual.length !== target.length) return false;
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== target[i]) return false;
  }
  return true;
}
