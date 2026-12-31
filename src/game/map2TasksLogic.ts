/**
 * Pure, DOM-free logic and deterministic rules for Map 2 (特別教室棟・回廊) unique tasks 1–10.
 */

// ── 1. m2_carry_books (図書返却箱運搬＆昇順棚戻し) ─────────────────────────────

export interface ReturnBook {
  id: string;
  label: string;
  thickness: number; // larger = thicker, goes at bottom
  color: string;
}

export const RETURN_BOOKS_POOL: ReturnBook[] = [
  { id: 'b5', label: '図鑑', thickness: 34, color: '#5B82A6' },
  { id: 'b4', label: '辞典', thickness: 28, color: '#D4655A' },
  { id: 'b3', label: '小説', thickness: 22, color: '#6BA38D' },
  { id: 'b2', label: '随筆', thickness: 16, color: '#E5B94E' },
  { id: 'b1', label: '新書', thickness: 11, color: '#8E739B' },
];

/** Next required book thickness is strictly the thickest remaining book (bottom-up packing). */
export function canPackReturnBook(remaining: ReturnBook[], bookId: string): boolean {
  if (remaining.length === 0) return false;
  const maxThick = Math.max(...remaining.map((b) => b.thickness));
  const picked = remaining.find((b) => b.id === bookId);
  return Boolean(picked && picked.thickness === maxThick);
}

export interface ShelfInsertPuzzle {
  leftCall: string;
  rightCall: string;
  candidates: Array<{ id: string; callNo: string; color: string; isCorrect: boolean }>;
}

const GOJUON_ORDER = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';

export function parseCallNumber(callNo: string): { num: number; kanaIdx: number } {
  const [numStr, kana = ''] = callNo.split('-');
  const num = Number.parseInt(numStr, 10) || 0;
  const kanaIdx = kana.length > 0 ? Math.max(0, GOJUON_ORDER.indexOf(kana[0])) : -1;
  return { num, kanaIdx };
}

export function compareCallNumbers(a: string, b: string): number {
  const pa = parseCallNumber(a);
  const pb = parseCallNumber(b);
  if (pa.num !== pb.num) return pa.num - pb.num;
  return pa.kanaIdx - pb.kanaIdx;
}

export function createShelfInsertPuzzle(): ShelfInsertPuzzle {
  return {
    leftCall: '410-ウ',
    rightCall: '410-セ',
    candidates: [
      { id: 'c_lo', callNo: '390-ア', color: '#8E739B', isCorrect: false },
      { id: 'c_ok', callNo: '410-ク', color: '#6BA38D', isCorrect: true },
      { id: 'c_hi', callNo: '480-ナ', color: '#D4655A', isCorrect: false },
    ],
  };
}

export function isCallNumberBetween(left: string, target: string, right: string): boolean {
  return compareCallNumbers(left, target) < 0 && compareCallNumbers(target, right) < 0;
}

// ── 2. m2_ddc (十進分類法ベース背表紙7冊整列) ─────────────────────────────────

export interface DdcBook {
  id: string;
  callNo: string;
  color: string;
  height: number;
}

export const DDC_SORTED_BOOKS: DdcBook[] = [
  { id: 'd1', callNo: '410-ア', color: '#5B82A6', height: 146 },
  { id: 'd2', callNo: '410-キ', color: '#4E7394', height: 158 },
  { id: 'd3', callNo: '410-サ', color: '#6BA38D', height: 140 },
  { id: 'd4', callNo: '520-イ', color: '#E5B94E', height: 152 },
  { id: 'd5', callNo: '720-ス', color: '#D4655A', height: 162 },
  { id: 'd6', callNo: '720-ノ', color: '#C25B50', height: 144 },
  { id: 'd7', callNo: '913-ハ', color: '#8E739B', height: 154 },
];

export function shuffleDdcBooks(rng: () => number = Math.random): DdcBook[] {
  const arr = [...DDC_SORTED_BOOKS];
  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (!isDdcListSorted(arr)) return arr;
  }
  // deterministic fallback swap if RNG kept order
  [arr[0], arr[arr.length - 1]] = [arr[arr.length - 1], arr[0]];
  return arr;
}

export function isDdcListSorted(books: DdcBook[]): boolean {
  for (let i = 1; i < books.length; i++) {
    if (compareCallNumbers(books[i - 1].callNo, books[i].callNo) > 0) return false;
  }
  return true;
}

// ── 3. m2_barcode (貸出機ロール紙交換＆バーコード読取) ────────────────────────

export const BARCODE_SCAN_MIN_SEC = 0.25;
export const BARCODE_SCAN_MAX_SEC = 1.25;
export const BARCODE_REQUIRED_COUNT = 4;

export function isBarcodeScanSpeedValid(durationSec: number): boolean {
  return durationSec >= BARCODE_SCAN_MIN_SEC && durationSec <= BARCODE_SCAN_MAX_SEC;
}

export function getBarcodeScanFeedback(durationSec: number): 'ok' | 'fast' | 'slow' {
  if (durationSec < BARCODE_SCAN_MIN_SEC) return 'fast';
  if (durationSec > BARCODE_SCAN_MAX_SEC) return 'slow';
  return 'ok';
}

// ── 4. m2_microscope (顕微鏡ピント＆異常サンプル発見) ──────────────────────────

export function computeMicroscopeBlur(coarse: number, fine: number, targetCoarse: number, targetFine: number): number {
  const cErr = Math.abs(coarse - targetCoarse) * 14;
  const fErr = Math.abs(fine - targetFine) * 4.5;
  return Math.max(0, cErr + fErr);
}

export function isMicroscopeFocused(blurPx: number): boolean {
  return blurPx < 1.0;
}

export const MICROSCOPE_CELL_COUNT = 10;

// ── 5. m2_mix (美術室・3色絵の具混色＆額縁水平固定) ──────────────────────────

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const PAINT_TUBES: Array<{ id: 'r' | 'y' | 'b' | 'w'; label: string; color: RgbColor }> = [
  { id: 'r', label: '赤', color: { r: 214, g: 76, b: 68 } },
  { id: 'y', label: '黄', color: { r: 245, g: 206, b: 82 } },
  { id: 'b', label: '青', color: { r: 68, g: 122, b: 186 } },
  { id: 'w', label: '白', color: { r: 246, g: 243, b: 236 } },
];

export const PAINT_TARGETS: Array<{ name: string; target: RgbColor; recipeHint: string }> = [
  { name: 'セージグリーン', target: { r: 155, g: 185, b: 145 }, recipeHint: '黄＋青＋白' },
  { name: 'さんごピンク', target: { r: 229, g: 158, b: 152 }, recipeHint: '赤＋白' },
  { name: 'やまぶきオレンジ', target: { r: 230, g: 141, b: 75 }, recipeHint: '赤＋黄' },
  { name: 'ラベンダー灰', target: { r: 176, g: 141, b: 162 }, recipeHint: '赤＋青＋白' },
];

export function blendPaintCounts(counts: Record<'r' | 'y' | 'b' | 'w', number>): RgbColor {
  const total = counts.r + counts.y + counts.b + counts.w;
  if (total <= 0) return { r: 238, g: 233, b: 224 };
  let r = 0;
  let g = 0;
  let b = 0;
  for (const tube of PAINT_TUBES) {
    const w = counts[tube.id];
    r += tube.color.r * w;
    g += tube.color.g * w;
    b += tube.color.b * w;
  }
  return {
    r: Math.round(r / total),
    g: Math.round(g / total),
    b: Math.round(b / total),
  };
}

export function computeColorMatchPct(actual: RgbColor, target: RgbColor): number {
  const maxDist = Math.sqrt(255 * 255 * 3);
  const dist = Math.hypot(actual.r - target.r, actual.g - target.g, actual.b - target.b);
  return Math.max(0, Math.min(100, Math.round((1 - dist / maxDist) * 100)));
}

export const FRAME_LEVEL_TOLERANCE_DEG = 2.0;
export const FRAME_LEVEL_HOLD_SEC = 0.5;

export function isFrameLevel(angleDeg: number): boolean {
  return Math.abs(angleDeg) <= FRAME_LEVEL_TOLERANCE_DEG;
}

// ── 6. m2_sketch (木炭デッサン構図枠取り＆輪郭トレース) ───────────────────────

export const SKETCH_FRAME_TOLERANCE_PX = 18;
export const SKETCH_TRACE_MIN_COVERAGE = 0.88;
export const SKETCH_TRACE_MAX_DEVIATION = 0.2;
export const SKETCH_SHADE_MIN_RATIO = 0.75;

export function isSketchFrameAligned(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) <= SKETCH_FRAME_TOLERANCE_PX;
}

export function evaluateSketchTrace(
  coveredNodes: number,
  totalNodes: number,
  outOfBandSamples: number,
  totalSamples: number
): { coverage: number; deviation: number; ok: boolean } {
  const coverage = totalNodes > 0 ? coveredNodes / totalNodes : 0;
  const deviation = totalSamples > 0 ? outOfBandSamples / totalSamples : 0;
  return {
    coverage,
    deviation,
    ok: coverage >= SKETCH_TRACE_MIN_COVERAGE && deviation < SKETCH_TRACE_MAX_DEVIATION,
  };
}

// ── 7. m2_piano (音楽室・3ラウンド記憶鍵盤) ───────────────────────────────────

export const PIANO_KEY_LABELS = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'] as const;
export const PIANO_ROUND_LENGTHS = [3, 4, 5] as const;

export function generatePianoSequence(len: number, rng: () => number = Math.random): number[] {
  const seq: number[] = [];
  for (let i = 0; i < len; i++) {
    let next = Math.floor(rng() * PIANO_KEY_LABELS.length);
    if (i > 0 && next === seq[i - 1]) {
      next = (next + 1 + Math.floor(rng() * 5)) % PIANO_KEY_LABELS.length;
    }
    seq.push(next);
  }
  return seq;
}

export function checkPianoInputPrefix(sequence: number[], input: number[]): 'pending' | 'round_ok' | 'wrong' {
  for (let i = 0; i < input.length; i++) {
    if (input[i] !== sequence[i]) return 'wrong';
  }
  return input.length >= sequence.length ? 'round_ok' : 'pending';
}

// ── 8. m2_score (五線譜の欠損音符配置＆再生検証) ──────────────────────────────

export type ScoreSymbolKind = 'quarter' | 'half' | 'rest';

export interface ScoreSymbol {
  id: string;
  kind: ScoreSymbolKind;
  beats: 1 | 2;
  pitch: number; // 0=C4(ド), 1=D4(レ), 2=E4(ミ), 3=F4(ファ), 4=G4(ソ), 5=A4(ラ); ignored for rest
  label: string;
}

export interface ScoreMeasureSlot {
  measureIdx: number;
  fixedBeats: number;
  expectedKind: ScoreSymbolKind;
  expectedPitch: number;
  expectedBeats: 1 | 2;
}

export const SCORE_SLOTS: ScoreMeasureSlot[] = [
  { measureIdx: 0, fixedBeats: 3, expectedKind: 'quarter', expectedPitch: 2, expectedBeats: 1 }, // ミ ♩
  { measureIdx: 1, fixedBeats: 2, expectedKind: 'half', expectedPitch: 4, expectedBeats: 2 }, // ソ 𝅗𝅥
  { measureIdx: 2, fixedBeats: 3, expectedKind: 'rest', expectedPitch: 2, expectedBeats: 1 }, // 休符 𝄽
];

export const SCORE_MEASURE_TOTAL_BEATS = 4;

export function isScoreSlotCorrect(slot: ScoreMeasureSlot, sym: ScoreSymbol | null): boolean {
  if (!sym) return false;
  if (slot.fixedBeats + sym.beats !== SCORE_MEASURE_TOTAL_BEATS) return false;
  if (sym.kind !== slot.expectedKind) return false;
  if (sym.kind === 'rest') return true;
  return sym.pitch === slot.expectedPitch;
}

// ── 9. m2_mixer (放送室・4ch音響ミキサー波形同期) ─────────────────────────────

export interface MixerParams {
  mic: number; // 0..1
  bgm: number;
  se: number;
  master: number;
  eqLow: number;
  eqHigh: number;
}

export const MIXER_CLIP_LIMIT = 0.92;
export const MIXER_SYNC_HOLD_SEC = 1.5;
export const MIXER_MATCH_THRESHOLD = 0.9;

export function evalMixerWaveform(p: MixerParams, phase: number): number {
  const w1 = Math.sin(phase * (1.2 + p.eqLow * 0.8)) * p.mic;
  const w2 = Math.sin(phase * 2.5 + 0.7) * p.bgm * 0.75;
  const w3 = Math.cos(phase * (3.6 + p.eqHigh * 1.4)) * p.se * 0.55;
  return ((w1 + w2 + w3) / 2.3) * (0.45 + p.master * 0.75);
}

export function computeMixerMatchRatio(cur: MixerParams, target: MixerParams): number {
  let errSum = 0;
  const samples = 28;
  for (let i = 0; i < samples; i++) {
    const ph = (i / samples) * Math.PI * 2;
    errSum += Math.abs(evalMixerWaveform(cur, ph) - evalMixerWaveform(target, ph));
  }
  const avgErr = errSum / samples;
  return Math.max(0, Math.min(1, 1 - avgErr * 1.65));
}

export function hasMixerClipping(p: MixerParams): boolean {
  return (
    p.mic > MIXER_CLIP_LIMIT ||
    p.bgm > MIXER_CLIP_LIMIT ||
    p.se > MIXER_CLIP_LIMIT ||
    p.master > MIXER_CLIP_LIMIT
  );
}

// ── 10. m2_carry_reagents (理科室・試薬ケース衝撃注意運搬) ─────────────────────

export interface ReagentVial {
  id: 'blue' | 'yellow' | 'red' | 'green';
  label: string;
  hazard: string;
  color: string;
}

export const REAGENT_VIALS: ReagentVial[] = [
  { id: 'blue', label: 'A-1', hazard: '無害', color: '#5B82A6' },
  { id: 'yellow', label: 'B-2', hazard: '刺激', color: '#F5CE52' },
  { id: 'red', label: 'C-3', hazard: '腐食', color: '#D4655A' },
  { id: 'green', label: 'D-4', hazard: '中和', color: '#6BA38D' },
];

export const REAGENT_SLOW_DURATION_SEC = 1.2;
export const REAGENT_SLOW_SPEED_MUL = 0.52;

export interface ReagentSwayState {
  pct: number; // 0..100
  slowTimerSec: number; // >0 means slowed down after spill warning
  warned: boolean; // edge trigger for SFX when hitting 100
}

/**
 * Steps the horizontal sway gauge while carrying m2_carry_reagents.
 * Moving steadily builds sway; stopping cools it down. Reaching 100% triggers a 1.2s slowdown & warning SFX.
 */
export function stepReagentSway(
  prev: ReagentSwayState,
  speedRatio: number,
  dt: number
): ReagentSwayState {
  let slowTimerSec = Math.max(0, prev.slowTimerSec - dt);
  let pct = prev.pct;
  let warned = false;

  if (slowTimerSec > 0) {
    // Cool down quickly during forced slowdown
    pct = Math.max(0, pct - dt * 42);
  } else if (speedRatio > 0.25) {
    // Running continuously pushes sway up; gentle stops bleed it off
    pct = Math.min(100, pct + dt * (18 + speedRatio * 20));
    if (pct >= 100) {
      pct = 72;
      slowTimerSec = REAGENT_SLOW_DURATION_SEC;
      warned = true;
    }
  } else {
    pct = Math.max(0, pct - dt * 34);
  }

  return { pct, slowTimerSec, warned };
}
