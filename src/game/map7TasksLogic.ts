// Pure DOM-free logic for Map 7 (大学附属・別館＆食堂アトリウム) 10 unique tasks.

// ── 1. m7_carry_artset (絵の具＆石膏セット運搬→アトリウム展示台) ─────────────

export const ART_TUBE_COUNT = 4;
export const ART_WRAP_COUNT = 3;
export const ART_LIGHT_TARGET_DEG = 0; // arrow aligned to 0° (right)
export const ART_LIGHT_TOL_DEG = 10;

export function isArtLightAligned(angleDeg: number): boolean {
  const norm = ((angleDeg % 360) + 360) % 360;
  const dist = Math.min(norm, 360 - norm);
  return dist <= ART_LIGHT_TOL_DEG;
}

// ── 2. m7_ticket (食券機の配列修正＆硬貨補充) ────────────────────────────────

export type TicketCategory = 'set' | 'noodle' | 'side';

export interface TicketButtonSpec {
  id: string;
  label: string;
  category: TicketCategory;
}

export const TICKET_BUTTONS: TicketButtonSpec[] = [
  { id: 'tk_set_1', label: '日替わり定食', category: 'set' },
  { id: 'tk_set_2', label: '唐揚げ定食', category: 'set' },
  { id: 'tk_nd_1', label: '醤油ラーメン', category: 'noodle' },
  { id: 'tk_nd_2', label: 'きつねうどん', category: 'noodle' },
  { id: 'tk_sd_1', label: 'ポテト', category: 'side' },
  { id: 'tk_sd_2', label: 'ミニサラダ', category: 'side' },
];

export const ROW_CATEGORIES: TicketCategory[] = ['set', 'noodle', 'side'];

export function isTicketLayoutValid(slotCategories: TicketCategory[]): boolean {
  if (slotCategories.length !== 6) return false;
  return (
    slotCategories[0] === 'set' &&
    slotCategories[1] === 'set' &&
    slotCategories[2] === 'noodle' &&
    slotCategories[3] === 'noodle' &&
    slotCategories[4] === 'side' &&
    slotCategories[5] === 'side'
  );
}

// ── 3. m7_counter (配膳カウンター温度管理＆皿仕分け) ─────────────────────────

export const COUNTER_HOT_MIN = 65;
export const COUNTER_COLD_MAX = 8;

export function isCounterTempOk(hotC: number, coldC: number): boolean {
  return hotC >= COUNTER_HOT_MIN && coldC <= COUNTER_COLD_MAX;
}

export type DishKind = 'soup' | 'plate' | 'bowl' | 'tray';

export const DISH_KINDS: Array<{ id: DishKind; label: string; color: string }> = [
  { id: 'soup', label: '汁椀', color: '#D4655A' },
  { id: 'plate', label: '大皿', color: '#5B82A6' },
  { id: 'bowl', label: 'どんぶり', color: '#F5CE52' },
  { id: 'tray', label: '小鉢', color: '#6BA38D' },
];

export const COUNTER_DISH_QUEUE: DishKind[] = [
  'soup',
  'plate',
  'bowl',
  'tray',
  'plate',
  'soup',
  'tray',
  'bowl',
];

// ── 4. m7_coffee (給茶/コーヒー機の92℃＆9気圧抽出) ──────────────────────────

export const COFFEE_TARGET_TEMP = 92;
export const COFFEE_TEMP_TOL = 2;
export const COFFEE_BAR_MIN = 8.2;
export const COFFEE_BAR_MAX = 9.8;
export const COFFEE_FILL_MIN = 0.85;
export const COFFEE_FILL_MAX = 0.95;

export function isCoffeeTempOk(tempC: number): boolean {
  return Math.abs(tempC - COFFEE_TARGET_TEMP) <= COFFEE_TEMP_TOL;
}

export function isCoffeePressureOk(bar: number): boolean {
  return bar >= COFFEE_BAR_MIN && bar <= COFFEE_BAR_MAX;
}

export function isCoffeeFillOk(fillRatio: number): boolean {
  return fillRatio >= COFFEE_FILL_MIN && fillRatio <= COFFEE_FILL_MAX;
}

// ── 5. m7_feedback (大講堂マイクハウリング周波数カット) ──────────────────────

export const EQ_BAND_COUNT = 6;
export const EQ_SAFE_LEVEL = 0.55;
export const EQ_HOLD_SEC = 2.0;

export function areEqBandsSafe(levels: number[]): boolean {
  return levels.length === EQ_BAND_COUNT && levels.every((v) => v <= EQ_SAFE_LEVEL);
}

// ── 6. m7_clockgear (アトリウム大時計の歯車噛み合わせ) ───────────────────────

export type GearSize = 'L' | 'M' | 'S';

export interface GearPinSpec {
  id: number;
  label: string;
  requiredSize: GearSize;
}

export const GEAR_PINS: GearPinSpec[] = [
  { id: 0, label: '動力軸(大)', requiredSize: 'L' },
  { id: 1, label: '第1中継(中)', requiredSize: 'M' },
  { id: 2, label: '第2中継(小)', requiredSize: 'S' },
  { id: 3, label: '第3中継(中)', requiredSize: 'M' },
  { id: 4, label: '針軸(小)', requiredSize: 'S' },
];

export function areGearsMatched(placed: Array<GearSize | null>): boolean {
  if (placed.length !== GEAR_PINS.length) return false;
  return GEAR_PINS.every((pin, i) => placed[i] === pin.requiredSize);
}

// ── 7. m7_seminar (ゼミ予約表ダブルブッキング3組解消) ───────────────────────

export interface SeminarBooking {
  id: string;
  title: string;
  needsProjector: boolean;
  size: number;
  targetRoomId: 'A' | 'B' | 'C';
}

export interface SeminarRoom {
  id: 'A' | 'B' | 'C';
  label: string;
  capacity: number;
  hasProjector: boolean;
}

export const SEMINAR_ROOMS: SeminarRoom[] = [
  { id: 'A', label: 'A室 (30名/PJ有)', capacity: 30, hasProjector: true },
  { id: 'B', label: 'B室 (20名/PJ無)', capacity: 20, hasProjector: false },
  { id: 'C', label: 'C室 (10名/PJ有)', capacity: 10, hasProjector: true },
];

export const SEMINAR_BOOKINGS: SeminarBooking[] = [
  { id: 'bk1', title: '卒論発表(24名・PJ要)', needsProjector: true, size: 24, targetRoomId: 'A' },
  { id: 'bk2', title: '読書会(16名・PJ不要)', needsProjector: false, size: 16, targetRoomId: 'B' },
  { id: 'bk3', title: '映像分析(8名・PJ要)', needsProjector: true, size: 8, targetRoomId: 'C' },
];

export function areSeminarBookingsResolved(assignments: Record<string, 'A' | 'B' | 'C'>): boolean {
  return SEMINAR_BOOKINGS.every((bk) => {
    const roomId = assignments[bk.id];
    const room = SEMINAR_ROOMS.find((r) => r.id === roomId);
    if (!room) return false;
    if (bk.needsProjector && !room.hasProjector) return false;
    if (bk.size > room.capacity) return false;
    return true;
  }) && new Set(Object.values(assignments)).size === SEMINAR_BOOKINGS.length;
}

// ── 8. m7_carry_books_atr (図書アトリウム返却カート→ゼミ室棚) ────────────────

export interface AtrBookSpec {
  id: string;
  label: string;
  shelf: 'top' | 'bottom';
  code: number;
  color: string;
}

export const ATR_BOOKS: AtrBookSpec[] = [
  { id: 'ab1', label: '文101', shelf: 'top', code: 101, color: '#D4655A' },
  { id: 'ab2', label: '文204', shelf: 'top', code: 204, color: '#E07A5F' },
  { id: 'ab3', label: '文312', shelf: 'top', code: 312, color: '#C85A53' },
  { id: 'ab4', label: '理401', shelf: 'bottom', code: 401, color: '#5B82A6' },
  { id: 'ab5', label: '理515', shelf: 'bottom', code: 515, color: '#4B749A' },
  { id: 'ab6', label: '理620', shelf: 'bottom', code: 620, color: '#6BA38D' },
];

export function isAtrBookSortedAsc(codes: number[]): boolean {
  for (let i = 1; i < codes.length; i++) {
    if (codes[i] < codes[i - 1]) return false;
  }
  return true;
}

// ── 9. m7_el_panel (別館エレベーター操作盤・配線診断) ────────────────────────

export const EL_RELAY_WIRES = [
  { id: 'r1', label: '1Fリレー', color: '#D4655A' },
  { id: 'r2', label: '2Fリレー', color: '#F5CE52' },
  { id: 'r3', label: '3Fリレー', color: '#5B82A6' },
] as const;

export const EL_FAULTY_RELAY_INDEX = 1; // 2F relay is faulty initially

// ── 10. m7_balance (理科ゼミ室・精密天秤の分銅釣り合い) ──────────────────────

export const BALANCE_TARGET_GRAMS = 37;
export const BALANCE_WEIGHTS = [20, 10, 5, 2, 1] as const;
export const BALANCE_HOLD_SEC = 2.0;

export function isBalanceMatched(gramsOnPan: number, target = BALANCE_TARGET_GRAMS): boolean {
  return gramsOnPan === target;
}
