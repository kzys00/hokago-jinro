/**
 * Pure decoupled rules, generators, and evaluators for Common Task Batch C-3 (11–15 / 15).
 * Zero DOM/Canvas dependencies — tested directly with node:test.
 */

// ── 11. cmn_attendance (出席簿＆時間割の誤記3箇所訂正) ─────────────────────────

export interface AttendanceRow {
  id: string;
  section: 'timetable' | 'roll';
  label: string;
  currentText: string;
  correctText: string;
  options: string[];
  hasError: boolean;
}

export interface AttendancePuzzle {
  memoLines: string[];
  rows: AttendanceRow[];
  errorRowIds: string[];
}

export const ATTENDANCE_ERROR_COUNT = 3;

export function generateAttendancePuzzle(rng: () => number = Math.random): AttendancePuzzle {
  const subjects = ['国語', '数学', '英語', '理科', '社会', '音楽', '美術', '体育'];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length) % arr.length];
  const pickDifferent = (arr: string[], exclude: string): string => {
    const pool = arr.filter((v) => v !== exclude);
    return pick(pool);
  };

  // Pick 3 distinct subjects for periods 1, 3, 5
  const s1 = pick(subjects);
  const s3 = pickDifferent(subjects, s1);
  const s5Pool = subjects.filter((v) => v !== s1 && v !== s3);
  const s5 = pick(s5Pool);

  const studentNames = ['蒼井 ミナ', '高橋 レン', '佐藤 ハル', '鈴木 コハク', '伊藤 ユイト', '渡辺 アオイ'];
  const sA = studentNames[0];
  const sB = studentNames[1];
  const sC = studentNames[2];
  const sD = studentNames[3];

  const wrongS1 = pickDifferent(subjects, s1);
  const wrongS3 = pickDifferent(subjects, s3);
  const wrongS5 = pickDifferent(subjects, s5);

  const statuses = ['出席', '欠席', '遅刻', '保健室'];
  const cStatus = rng() < 0.5 ? '遅刻' : '欠席';
  const wrongCStatus = pickDifferent(statuses, cStatus);
  const dStatus = rng() < 0.5 ? '保健室' : '出席';
  const wrongDStatus = pickDifferent(statuses, dStatus);

  const allCandidates: AttendanceRow[] = [
    {
      id: 'tt_1',
      section: 'timetable',
      label: '1限',
      currentText: s1,
      correctText: s1,
      options: [s1, wrongS1, pickDifferent(subjects.filter((x) => x !== wrongS1), s1)],
      hasError: false,
    },
    {
      id: 'tt_3',
      section: 'timetable',
      label: '3限',
      currentText: s3,
      correctText: s3,
      options: [s3, wrongS3, pickDifferent(subjects.filter((x) => x !== wrongS3), s3)],
      hasError: false,
    },
    {
      id: 'tt_5',
      section: 'timetable',
      label: '5限',
      currentText: s5,
      correctText: s5,
      options: [s5, wrongS5, pickDifferent(subjects.filter((x) => x !== wrongS5), s5)],
      hasError: false,
    },
    {
      id: 'rl_a',
      section: 'roll',
      label: sA,
      currentText: '出席',
      correctText: '出席',
      options: ['出席', '遅刻', '欠席'],
      hasError: false,
    },
    {
      id: 'rl_b',
      section: 'roll',
      label: sB,
      currentText: '出席',
      correctText: '出席',
      options: ['出席', '遅刻', '保健室'],
      hasError: false,
    },
    {
      id: 'rl_c',
      section: 'roll',
      label: sC,
      currentText: cStatus,
      correctText: cStatus,
      options: ['出席', '遅刻', '欠席'],
      hasError: false,
    },
    {
      id: 'rl_d',
      section: 'roll',
      label: sD,
      currentText: dStatus,
      correctText: dStatus,
      options: ['出席', '保健室', '欠席'],
      hasError: false,
    },
  ];

  // Choose exactly 3 distinct error rows from [tt_1, tt_3, tt_5, rl_c, rl_d]
  const mutableIds = ['tt_1', 'tt_3', 'tt_5', 'rl_c', 'rl_d'];
  for (let i = mutableIds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [mutableIds[i], mutableIds[j]] = [mutableIds[j], mutableIds[i]];
  }
  const errorRowIds = mutableIds.slice(0, ATTENDANCE_ERROR_COUNT);

  const rows = allCandidates.map((row) => {
    const isErr = errorRowIds.includes(row.id);
    // Guarantee the first distractor option is used as wrong text so it is always selectable
    const wrongVal = row.options.find((opt) => opt !== row.correctText) ?? row.correctText;
    // Shuffle options deterministically via rng
    const opts = [...row.options];
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    return {
      ...row,
      currentText: isErr ? wrongVal : row.correctText,
      options: opts,
      hasError: isErr,
    };
  });

  // Memo strictly reflects ground-truth correct values
  const memoLines = [
    `・1限は「${s1}」`,
    `・3限は「${s3}」 / 5限は「${s5}」`,
    `・${sC}は「${cStatus}」`,
    `・${sD}は「${dStatus}」`,
    `・他生徒は全員「出席」`,
  ];

  return {
    memoLines,
    rows,
    errorRowIds,
  };
}

export function isAttendanceComplete(state: {
  rows: AttendanceRow[];
  selectedValues: Record<string, string>;
  activeWrongCount: number;
}): boolean {
  if (state.activeWrongCount > 0) return false;
  let fixedErrors = 0;
  for (const row of state.rows) {
    const val = state.selectedValues[row.id] ?? row.currentText;
    if (val !== row.correctText) return false;
    if (row.hasError) fixedErrors++;
  }
  return fixedErrors === ATTENDANCE_ERROR_COUNT;
}

// ── 12. cmn_vending (自販機1〜10番号順テスト) ─────────────────────────────────

export const VENDING_BUTTON_COUNT = 10;

export function shuffleVendingNumbers(rng: () => number = Math.random): number[] {
  const nums = Array.from({ length: VENDING_BUTTON_COUNT }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  return nums;
}

export function evaluateVendingPress(
  nextExpected: number,
  pressed: number
): { ok: boolean; nextExpected: number; completed: boolean; noteIndex: number } {
  if (pressed === nextExpected) {
    const completed = nextExpected === VENDING_BUTTON_COUNT;
    return {
      ok: true,
      nextExpected: completed ? VENDING_BUTTON_COUNT + 1 : nextExpected + 1,
      completed,
      noteIndex: pressed - 1, // 0..9 -> Do..Mi+
    };
  }
  return {
    ok: false,
    nextExpected: 1,
    completed: false,
    noteIndex: -1,
  };
}

// ── 13. cmn_download (校内データ波形転送) ────────────────────────────────────

export const WAVE_MATCH_FAST_THRESHOLD = 0.85;
export const WAVE_DRIFT_START = 0.32;
export const WAVE_DRIFT_END = 0.78;

export interface WaveParams {
  freq: number; // cycles across viewport: ~1.5 .. 4.5
  amp: number; // normalized amplitude: ~0.25 .. 0.90
}

/** Computes waveform match accuracy in [0, 1] from frequency and amplitude alignment. */
export function computeWaveMatch(current: WaveParams, target: WaveParams): number {
  const freqErr = Math.abs(current.freq - target.freq) / 1.5; // 1.5 cycle error => 0
  const ampErr = Math.abs(current.amp - target.amp) / 0.4; // 0.40 amp error => 0
  const combined = 1 - Math.sqrt(freqErr * freqErr * 0.6 + ampErr * ampErr * 0.4);
  return Math.max(0, Math.min(1, combined));
}

/** Computes transfer speed (progress per second) given current waveform match [0, 1]. */
export function computeDownloadRate(match: number): number {
  // Even poor alignment creeps very slowly (0.015/s), high match zips along (~0.24/s)
  if (match < 0.3) return 0.012;
  if (match < 0.6) return 0.045 + (match - 0.3) * 0.12;
  if (match < WAVE_MATCH_FAST_THRESHOLD) return 0.08 + (match - 0.6) * 0.25;
  return 0.18 + (match - WAVE_MATCH_FAST_THRESHOLD) * 0.6;
}

/** Applies a gentle deterministic drift to the target wave during mid-transfer. */
export function getDriftedTargetWave(
  base: WaveParams,
  progress: number,
  driftSeed = 1
): WaveParams {
  if (progress <= WAVE_DRIFT_START) return { ...base };
  const clamped = Math.min(1, (progress - WAVE_DRIFT_START) / (WAVE_DRIFT_END - WAVE_DRIFT_START));
  const ease = Math.sin(clamped * Math.PI * 0.5);
  const dirF = driftSeed % 2 === 0 ? 1 : -1;
  const dirA = driftSeed % 3 === 0 ? -1 : 1;
  return {
    freq: Math.max(1.6, Math.min(4.4, base.freq + dirF * 0.65 * ease)),
    amp: Math.max(0.28, Math.min(0.88, base.amp + dirA * 0.18 * ease)),
  };
}

// ── 14. cmn_poster (掲示ポスター張り替え＆四隅画鋲) ──────────────────────────

export const POSTER_PIN_COUNT = 4;
export const POSTER_TILT_TOL_DEG = 2.0; // ±2°
export const POSTER_POS_TOL_PX = 24;
export const POSTER_HOLD_SEC = 0.4; // 0.4s per corner pin
export const POSTER_PEEL_THRESHOLD_PX = 110;

export function getPosterStage(state: {
  oldPinsRemoved: boolean[];
  oldPosterPeeled: boolean;
  newPosterAligned: boolean;
  newPinsLocked: boolean[];
}): 'remove_old_pins' | 'peel_old' | 'align_new' | 'pin_new' | 'done' {
  if (state.oldPinsRemoved.length < POSTER_PIN_COUNT || !state.oldPinsRemoved.every(Boolean)) {
    return 'remove_old_pins';
  }
  if (!state.oldPosterPeeled) return 'peel_old';
  if (!state.newPosterAligned) return 'align_new';
  if (state.newPinsLocked.length < POSTER_PIN_COUNT || !state.newPinsLocked.every(Boolean)) {
    return 'pin_new';
  }
  return 'done';
}

export function isPosterAligned(
  dx: number,
  dy: number,
  angleDeg: number,
  posTolPx = POSTER_POS_TOL_PX,
  tiltTolDeg = POSTER_TILT_TOL_DEG
): boolean {
  const dist = Math.hypot(dx, dy);
  return dist <= posTolPx && Math.abs(angleDeg) <= tiltTolDeg;
}

// ── 15. cmn_umbrella (傘立て整理) ────────────────────────────────────────────

export type UmbrellaColorKey = 'blue' | 'terra' | 'sage';
export type UmbrellaKind = 'long' | 'folding';

export interface UmbrellaSpec {
  id: string;
  kind: UmbrellaKind;
  color: UmbrellaColorKey;
  label: string;
  hex: string;
  initialFlipped: boolean; // true = handle upside-down (needs 180° rotation)
}

export const UMBRELLA_COLOR_HEX: Record<UmbrellaColorKey, string> = {
  blue: '#5B82A6',
  terra: '#D4655A',
  sage: '#6BA38D',
};

export const UMBRELLA_SPECS: UmbrellaSpec[] = [
  { id: 'u1', kind: 'long', color: 'blue', label: '青長傘', hex: UMBRELLA_COLOR_HEX.blue, initialFlipped: false },
  { id: 'u2', kind: 'long', color: 'blue', label: '青長傘', hex: UMBRELLA_COLOR_HEX.blue, initialFlipped: true },
  { id: 'u3', kind: 'long', color: 'terra', label: '赤長傘', hex: UMBRELLA_COLOR_HEX.terra, initialFlipped: true },
  { id: 'u4', kind: 'long', color: 'terra', label: '赤長傘', hex: UMBRELLA_COLOR_HEX.terra, initialFlipped: false },
  { id: 'u5', kind: 'long', color: 'sage', label: '緑長傘', hex: UMBRELLA_COLOR_HEX.sage, initialFlipped: false },
  { id: 'u6', kind: 'long', color: 'sage', label: '緑長傘', hex: UMBRELLA_COLOR_HEX.sage, initialFlipped: true },
  { id: 'u7', kind: 'folding', color: 'blue', label: '折畳み', hex: '#5B82A6', initialFlipped: true },
  { id: 'u8', kind: 'folding', color: 'terra', label: '折畳み', hex: '#F5CE52', initialFlipped: false },
];

export interface UmbrellaSlotSpec {
  id: string;
  kind: UmbrellaKind;
  color?: UmbrellaColorKey; // required for 'long'
  label: string;
}

export function canStoreUmbrella(
  umbrella: Pick<UmbrellaSpec, 'kind' | 'color'>,
  isFlipped: boolean,
  slot: Pick<UmbrellaSlotSpec, 'kind' | 'color'>
): { ok: boolean; reason?: 'orientation' | 'kind' | 'color' } {
  if (isFlipped) return { ok: false, reason: 'orientation' };
  if (umbrella.kind !== slot.kind) return { ok: false, reason: 'kind' };
  if (slot.kind === 'long' && slot.color && umbrella.color !== slot.color) {
    return { ok: false, reason: 'color' };
  }
  return { ok: true };
}

export function isUmbrellaTaskComplete(storedCount: number, totalCount = UMBRELLA_SPECS.length): boolean {
  return storedCount >= totalCount;
}
