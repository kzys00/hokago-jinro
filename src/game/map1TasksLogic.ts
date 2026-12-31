/**
 * Pure decoupled rules, generators, and evaluators for Map 1 (本館・教室棟) tasks (1–10 / 10).
 * Zero DOM/Canvas dependencies — tested directly with node:test.
 */

// ── 1. m1_carry_exams (答案用紙の2教室回収→職員室金庫納品) ──────────────────────

export interface ExamSheetSpec {
  id: string;
  seatNo: number;
  inverted: boolean;
}

export function createExamSheets(): { sheets: ExamSheetSpec[]; missingNo: number } {
  const missingNo = 3; // 1, 2, [3 missing], 4, 5, 6
  const sheets: ExamSheetSpec[] = [
    { id: 'ex_1', seatNo: 1, inverted: false },
    { id: 'ex_2', seatNo: 2, inverted: true },
    { id: 'ex_4', seatNo: 4, inverted: false },
    { id: 'ex_5', seatNo: 5, inverted: true },
    { id: 'ex_6', seatNo: 6, inverted: false },
  ];
  return { sheets, missingNo };
}

export function isExamPickupComplete(state: {
  missingPicked: number | null;
  missingNo: number;
  sheetsInverted: boolean[];
}): boolean {
  return (
    state.missingPicked === state.missingNo &&
    state.sheetsInverted.every((inv) => !inv)
  );
}

// ── 2. m1_grading (テスト採点・丸付け＆合計点計算) ──────────────────────────────

export interface GradingPaper {
  modelAnswers: string[];
  studentAnswers: string[];
  truthMarks: boolean[]; // true = 〇, false = ×
  expectedScore: number; // truthCount * 20
}

export const GRADING_PAPER_COUNT = 3;
export const GRADING_Q_COUNT = 5;

export function generateGradingPaper(rng: () => number = Math.random): GradingPaper {
  const choices = ['ア', 'イ', 'ウ', 'エ'];
  const modelAnswers: string[] = [];
  const studentAnswers: string[] = [];
  const truthMarks: boolean[] = [];
  let correctCount = 0;

  for (let i = 0; i < GRADING_Q_COUNT; i++) {
    const model = choices[Math.floor(rng() * choices.length) % choices.length];
    const isCorrect = rng() < 0.62;
    let student = model;
    if (!isCorrect) {
      const others = choices.filter((c) => c !== model);
      student = others[Math.floor(rng() * others.length) % others.length];
    }
    modelAnswers.push(model);
    studentAnswers.push(student);
    truthMarks.push(isCorrect);
    if (isCorrect) correctCount++;
  }

  return {
    modelAnswers,
    studentAnswers,
    truthMarks,
    expectedScore: correctCount * 20,
  };
}

export function isGradingPaperCorrect(
  paper: GradingPaper,
  playerMarks: Array<boolean | null>,
  enteredScore: string
): boolean {
  if (playerMarks.length !== GRADING_Q_COUNT) return false;
  for (let i = 0; i < GRADING_Q_COUNT; i++) {
    if (playerMarks[i] !== paper.truthMarks[i]) return false;
  }
  const parsed = Number.parseInt(enteredScore, 10);
  return Number.isFinite(parsed) && parsed === paper.expectedScore;
}

// ── 3. m1_collate (プリント丁合＆ホチキス留め) ────────────────────────────────

export const COLLATE_PAGE_COUNT = 4;
export const COLLATE_SETS_REQUIRED = 3;
export const COLLATE_STAPLE_HOLD_SEC = 0.5;

export function getCollateStage(state: {
  collectedPages: number[];
  tappedAlignCount: number;
  stapleHoldSec: number;
}): 'pick_pages' | 'tap_align' | 'staple' | 'set_done' {
  if (state.collectedPages.length < COLLATE_PAGE_COUNT) return 'pick_pages';
  if (state.tappedAlignCount < 2) return 'tap_align';
  if (state.stapleHoldSec < COLLATE_STAPLE_HOLD_SEC) return 'staple';
  return 'set_done';
}

export function canPickCollatePage(collectedCount: number, pageNum: number): boolean {
  return pageNum === collectedCount + 1;
}

// ── 4. m1_desks (斜め机6台のレーザー基準線整列) ────────────────────────────────

export const DESK_ALIGN_COUNT = 6;
export const DESK_POS_TOL_PX = 6; // ±6px
export const DESK_ANG_TOL_DEG = 3; // ±3°

export function isDeskAligned(dx: number, dy: number, angleDeg: number): boolean {
  return (
    Math.abs(dx) <= DESK_POS_TOL_PX &&
    Math.abs(dy) <= DESK_POS_TOL_PX &&
    Math.abs(angleDeg) <= DESK_ANG_TOL_DEG
  );
}

// ── 5. m1_safe (職員室金庫の3桁ダイヤル開錠) ─────────────────────────────────

export const SAFE_TICK_MAX = 8; // 0..7 dial markings (clean tactile resolution)
export const SAFE_TOL_TICKS = 1.5;
export const SAFE_HOLD_SEC = 0.45;
export const SAFE_HANDLE_OPEN_DEG = 90;

export interface SafeStepSpec {
  dir: 'cw' | 'ccw'; // ↻ clockwise | ↺ counter-clockwise
  target: number; // 0..7
}

export function generateSafeCombo(rng: () => number = Math.random): SafeStepSpec[] {
  const dirs: Array<'cw' | 'ccw'> = ['cw', 'ccw', 'cw'];
  const picked: number[] = [];
  return dirs.map((dir) => {
    let val = Math.floor(rng() * SAFE_TICK_MAX) % SAFE_TICK_MAX;
    if (picked.length > 0 && val === picked[picked.length - 1]) {
      val = (val + 3) % SAFE_TICK_MAX;
    }
    picked.push(val);
    return { dir, target: val };
  });
}

export function circularTickDiff(a: number, b: number, max = SAFE_TICK_MAX): number {
  const na = ((a % max) + max) % max;
  const nb = ((b % max) + max) % max;
  const raw = Math.abs(na - nb);
  return Math.min(raw, max - raw);
}

export function isSafeTickAligned(currentTick: number, targetTick: number): boolean {
  return circularTickDiff(currentTick, targetTick) <= SAFE_TOL_TICKS;
}

// ── 6. m1_timing (印刷機の3段回転ギアSTOP合わせ) ───────────────────────────────

export const TIMING_RING_COUNT = 3;
export const TIMING_TOL_DEG = 22; // ±22°
export const TIMING_RING_SPEEDS_DEG_PER_SEC = [105, -142, 182];

export function circularAngleDiffDeg(aDeg: number, bDeg: number): number {
  const diff = ((((aDeg - bDeg) % 360) + 540) % 360) - 180;
  return Math.abs(diff);
}

export function isTimingRingHit(angleDeg: number, targetDeg = 0, tolDeg = TIMING_TOL_DEG): boolean {
  return circularAngleDiffDeg(angleDeg, targetDeg) <= tolDeg;
}

// ── 7. m1_vent (教室換気扇フィルター掃除) ────────────────────────────────────

export const VENT_SCREW_COUNT = 4;
export const VENT_DIRT_CLEAN_MAX = 0.08; // <= 8% remaining dirt
export const VENT_DRY_HOLD_SEC = 1.1;

export function getVentStage(state: {
  screwsRemoved: boolean[];
  dirtRemainingRatio: number;
  dryProgress: number;
  filterMounted: boolean;
  screwsTightened: boolean[];
}): 'unscrew' | 'scrub' | 'dry' | 'remount' | 'tighten' | 'done' {
  if (!state.screwsRemoved.every(Boolean)) return 'unscrew';
  if (state.dirtRemainingRatio > VENT_DIRT_CLEAN_MAX) return 'scrub';
  if (state.dryProgress < 1) return 'dry';
  if (!state.filterMounted) return 'remount';
  if (!state.screwsTightened.every(Boolean)) return 'tighten';
  return 'done';
}

// ── 8. m1_lostfound (落とし物箱のメモ照合仕分け) ──────────────────────────────

export type LostTrayId = '2a' | '2b' | 'office';

export interface LostItemSpec {
  id: string;
  label: string;
  colorHex: string;
  targetTray: LostTrayId;
  shape: 'bottle' | 'pen' | 'cap' | 'key' | 'glove' | 'notebook' | 'card' | 'ribbon';
  isDecoy?: boolean;
}

export const LOST_ITEMS: LostItemSpec[] = [
  { id: 'li_1', label: '青水筒', colorHex: '#5B82A6', targetTray: '2a', shape: 'bottle' },
  { id: 'li_2', label: '赤水筒', colorHex: '#D4655A', targetTray: '2b', shape: 'bottle', isDecoy: true },
  { id: 'li_3', label: '黄ペンケース', colorHex: '#F5CE52', targetTray: '2a', shape: 'pen' },
  { id: 'li_4', label: '緑帽子', colorHex: '#6BA38D', targetTray: '2b', shape: 'cap' },
  { id: 'li_5', label: '部室のカギ', colorHex: '#9E7B5B', targetTray: 'office', shape: 'key' },
  { id: 'li_6', label: '赤ノート', colorHex: '#D4655A', targetTray: '2a', shape: 'notebook' },
  { id: 'li_7', label: '青カード', colorHex: '#5B82A6', targetTray: 'office', shape: 'card', isDecoy: true },
  { id: 'li_8', label: '黄リボン', colorHex: '#F5CE52', targetTray: '2b', shape: 'ribbon' },
];

export const LOST_MEMO_RULES: Record<LostTrayId, string[]> = {
  '2a': ['青水筒', '黄ペンケース', '赤ノート'],
  '2b': ['赤水筒', '緑帽子', '黄リボン'],
  office: ['部室のカギ', '青カード'],
};

export function checkLostItemTray(item: Pick<LostItemSpec, 'targetTray'>, trayId: LostTrayId): boolean {
  return item.targetTray === trayId;
}

// ── 9. m1_shoes (昇降口・下駄箱の番号札＆上履き整理) ──────────────────────────

export const SHOE_PLATE_NUMBERS = [101, 102, 103, 104, 105, 106];
export const SHOE_PAIR_COUNT = 4;

export function isShoeTaskComplete(state: {
  platesCorrect: boolean[];
  shoesFlipped: boolean[];
}): boolean {
  return (
    state.platesCorrect.length === SHOE_PLATE_NUMBERS.length &&
    state.platesCorrect.every(Boolean) &&
    state.shoesFlipped.length === SHOE_PAIR_COUNT &&
    state.shoesFlipped.every((f) => !f)
  );
}

// ── 10. m1_carry_flyers (印刷室の配布チラシ箱→昇降口ラック) ──────────────────

export const FLYER_GOOD_REQUIRED = 6;
export const FLYER_RACK_SHELVES = 3;
export const FLYER_PER_SHELF = 2;

export function getFlyerPickupStage(state: {
  packedGood: number;
  oldRejected: number;
  oldTotal: number;
  tapeCrossed: [boolean, boolean];
}): 'sort_pack' | 'tape_box' | 'done' {
  if (state.packedGood < FLYER_GOOD_REQUIRED || state.oldRejected < state.oldTotal) {
    return 'sort_pack';
  }
  if (!state.tapeCrossed[0] || !state.tapeCrossed[1]) return 'tape_box';
  return 'done';
}

export function getFlyerDeliverStage(state: {
  boxCutOpen: boolean;
  shelfCounts: [number, number, number];
}): 'cut_open' | 'fill_rack' | 'done' {
  if (!state.boxCutOpen) return 'cut_open';
  if (state.shelfCounts.some((c) => c < FLYER_PER_SHELF)) return 'fill_rack';
  return 'done';
}
