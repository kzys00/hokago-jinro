// Pure DOM-free logic for Map 6 (最上階＆屋上フロア) 10 unique tasks.

// ── 1. m6_carry_instrument (楽器ケース運搬→第2音楽室で譜面台組立) ───────────

export const INSTRUMENT_LATCH_COUNT = 3;
export const INSTRUMENT_HOLD_SEC = 1.5;
export const STAND_PARTS = ['base', 'pole', 'desk'] as const;
export type StandPartId = (typeof STAND_PARTS)[number];

export const STAND_PART_LABELS: Record<StandPartId, string> = {
  base: '脚部ベース',
  pole: '支柱パイプ',
  desk: '譜面プレート',
};

export function isNextStandPartValid(placedCount: number, part: StandPartId): boolean {
  return STAND_PARTS[placedCount] === part;
}

// ── 2. m6_valve (屋上給水タンク圧力バルブ順次調整) ────────────────────────────

export const VALVE_ORDER = ['main', 'blue', 'red', 'aux'] as const;
export type ValveId = (typeof VALVE_ORDER)[number];

export interface ValveSpec {
  id: ValveId;
  label: string;
  color: string;
  targetMin: number;
  targetMax: number;
}

export const VALVE_SPECS: ValveSpec[] = [
  { id: 'main', label: '主弁', color: '#64748B', targetMin: 0.3, targetMax: 0.5 },
  { id: 'blue', label: '青弁', color: '#5B82A6', targetMin: 0.3, targetMax: 0.5 },
  { id: 'red', label: '赤弁', color: '#D4655A', targetMin: 0.3, targetMax: 0.5 },
  { id: 'aux', label: '補助弁', color: '#6BA38D', targetMin: 0.3, targetMax: 0.5 },
];

export const VALVE_PRESSURE_MIN = 0.3;
export const VALVE_PRESSURE_MAX = 0.5;
export const VALVE_PRESSURE_BURST = 0.72;

export function isValvePressureOk(pressure: number): boolean {
  return pressure >= VALVE_PRESSURE_MIN && pressure <= VALVE_PRESSURE_MAX;
}

export function isValveSequenceStepValid(lockedCount: number, valveId: ValveId): boolean {
  return VALVE_ORDER[lockedCount] === valveId;
}

// ── 3. m6_telescope (天体望遠鏡の座標追尾ロック) ─────────────────────────────

export const TELESCOPE_TARGET = {
  ra: 0.68, // 0..1 normalized right ascension
  dec: 0.36, // 0..1 normalized declination
  tol: 0.08,
  trackTol: 0.14,
  holdSec: 1.8,
};

export function isTelescopeAligned(ra: number, dec: number): boolean {
  return (
    Math.abs(ra - TELESCOPE_TARGET.ra) <= TELESCOPE_TARGET.tol &&
    Math.abs(dec - TELESCOPE_TARGET.dec) <= TELESCOPE_TARGET.tol
  );
}

export function isTrackInWindow(trackVal: number, starTrack: number): boolean {
  return Math.abs(trackVal - starTrack) <= TELESCOPE_TARGET.trackTol;
}

// ── 4. m6_solar_timer (屋上緑化ソーラー散水タイマー配線) ─────────────────────

export interface SolarTerminalPair {
  id: string;
  label: string;
  polarity: '+' | '-';
  color: string;
}

export const SOLAR_TERMINALS: SolarTerminalPair[] = [
  { id: 'sol_pos', label: '太陽電池＋', polarity: '+', color: '#D4655A' },
  { id: 'sol_neg', label: '太陽電池−', polarity: '-', color: '#334155' },
  { id: 'bat_pos', label: '蓄電池＋', polarity: '+', color: '#D97B38' },
  { id: 'pmp_neg', label: 'ポンプ−', polarity: '-', color: '#5B82A6' },
];

export const TIMER_TARGET_HOURS = [7, 17] as const;

export function areTimerPinsOk(selectedHours: number[]): boolean {
  if (selectedHours.length !== TIMER_TARGET_HOURS.length) return false;
  return TIMER_TARGET_HOURS.every((h) => selectedHours.includes(h));
}

// ── 5. m6_fence_sign (強風タイミング回避の警告札固定) ────────────────────────

export const WIND_SAFE_THRESHOLD = 0.44;
export const FENCE_BAND_COUNT = 4;

export function isWindSafe(windStrength: number): boolean {
  return windStrength <= WIND_SAFE_THRESHOLD;
}

export function computeWindStrength(timeSec: number): number {
  // Smooth gust cycle between 0.14 and 0.96
  return 0.52 + 0.36 * Math.sin(timeSec * 1.45) + 0.12 * Math.cos(timeSec * 3.1);
}

// ── 6. m6_projector (視聴覚プロジェクター台形＆ピント補正) ───────────────────

export const PROJECTOR_CORNER_TOL_PX = 10;
export const PROJECTOR_FOCUS_TARGET = 0.66;
export const PROJECTOR_FOCUS_TOL = 0.08;

export interface Point2D {
  x: number;
  y: number;
}

export function areProjectorCornersAligned(
  corners: Point2D[],
  targets: Point2D[],
  tol = PROJECTOR_CORNER_TOL_PX
): boolean {
  if (corners.length !== 4 || targets.length !== 4) return false;
  return corners.every((c, i) => Math.hypot(c.x - targets[i].x, c.y - targets[i].y) <= tol);
}

export function isProjectorFocusSharp(focus: number): boolean {
  return Math.abs(focus - PROJECTOR_FOCUS_TARGET) <= PROJECTOR_FOCUS_TOL;
}

// ── 7. m6_darkroom (写真部暗室・現像液タイム引き上げ) ────────────────────────

export const DARKROOM_OK_MIN_SEC = 10.0;
export const DARKROOM_OK_MAX_SEC = 13.0;

export type DarkroomLiftResult = 'under' | 'ok' | 'over';

export function judgeDarkroomLift(elapsedSec: number): DarkroomLiftResult {
  if (elapsedSec < DARKROOM_OK_MIN_SEC) return 'under';
  if (elapsedSec > DARKROOM_OK_MAX_SEC) return 'over';
  return 'ok';
}

// ── 8. m6_weather (屋上百葉箱の観測ログ転記＆較正) ───────────────────────────

export interface WeatherSpec {
  id: 'wind' | 'pressure' | 'temp';
  label: string;
  unit: string;
  target: number;
  min: number;
  max: number;
}

export const WEATHER_READINGS: WeatherSpec[] = [
  { id: 'wind', label: '風速', unit: 'm/s', target: 4, min: 0, max: 12 },
  { id: 'pressure', label: '気圧', unit: 'hPa', target: 1014, min: 990, max: 1030 },
  { id: 'temp', label: '気温', unit: '℃', target: 18, min: 0, max: 36 },
];

export const WEATHER_CAL_TOL = 0.08;

export function isWeatherLogCorrect(inputs: { wind: number; pressure: number; temp: number }): boolean {
  return (
    inputs.wind === WEATHER_READINGS[0].target &&
    inputs.pressure === WEATHER_READINGS[1].target &&
    inputs.temp === WEATHER_READINGS[2].target
  );
}

export function isCalibrationZeroOk(offsetNorm: number): boolean {
  return Math.abs(offsetNorm) <= WEATHER_CAL_TOL;
}

// ── 9. m6_tuner (メトロノーム＆440Hzチューナー2軸同期) ───────────────────────

export const TUNER_TARGET_HZ = 440;
export const TUNER_TOL_HZ = 2;
export const TUNER_HOLD_SEC = 2.0;
export const TUNER_BPM_TARGET = 100;
export const TUNER_BPM_TOL = 4;
export const TUNER_BEAT_TOL_MS = 120;
export const TUNER_BEATS_REQUIRED = 4;

export function isTunerFreqOk(hz: number): boolean {
  return Math.abs(hz - TUNER_TARGET_HZ) <= TUNER_TOL_HZ;
}

export function isTunerBpmOk(bpm: number): boolean {
  return Math.abs(bpm - TUNER_BPM_TARGET) <= TUNER_BPM_TOL;
}

export function isBeatTimingOk(errorMs: number): boolean {
  return Math.abs(errorMs) <= TUNER_BEAT_TOL_MS;
}

// ── 10. m6_carry_film (現像フィルムケース運搬→美術/展示室) ──────────────────

export const FILM_CANISTER_COUNT = 4;

export function areAllCanistersOriented(anglesDeg: number[]): boolean {
  return (
    anglesDeg.length === FILM_CANISTER_COUNT &&
    anglesDeg.every((deg) => ((Math.round(deg) % 360) + 360) % 360 === 0)
  );
}
