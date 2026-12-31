// Pure DOM-free logic for Map 4 (「ロ」の字型・総合高校キャンパス) 10 unique tasks.

// ── 1. m4_carry_tray (購買・軽食トレー配膳) ───────────────────────────────────

export type TrayItemKind = 'bread' | 'soup' | 'side';

export interface TrayItemSpec {
  id: string;
  kind: TrayItemKind;
  label: string;
  weight: number;
  targetSlot: number; // 0: left, 1: center, 2: right
}

export const TRAY_ITEMS: TrayItemSpec[] = [
  { id: 'item_bread', kind: 'bread', label: 'パン', weight: 1, targetSlot: 0 },
  { id: 'item_soup', kind: 'soup', label: 'スープ', weight: 1.4, targetSlot: 1 },
  { id: 'item_side', kind: 'side', label: '小鉢', weight: 1, targetSlot: 2 },
];

export const TRAY_SAFE_TILT = 0.72;

export function computeTrayBalanceRatio(slotByItem: Record<string, number | null>): number {
  const vals = TRAY_ITEMS.map((it) => slotByItem[it.id]);
  if (vals.some((v) => v === null || v === undefined)) return 0;
  let score = 0;
  // Balanced if soup center OR left/right occupied cleanly without stacking all on one side
  const counts = [0, 0, 0];
  for (const v of vals) {
    if (v !== null && v !== undefined && v >= 0 && v <= 2) counts[v]++;
  }
  if (counts[0] >= 1 && counts[1] >= 1 && counts[2] >= 1) score = 1;
  else if (counts[0] === 1 && counts[2] === 1) score = 0.85;
  return score;
}

export function stepTrayDeliverBalance(
  progress: number,
  tilt: number,
  dt: number
): { progress: number; spilled: boolean; done: boolean } {
  if (Math.abs(tilt) > TRAY_SAFE_TILT) {
    return { progress: Math.max(0, progress - 0.35), spilled: true, done: false };
  }
  const next = Math.min(1, progress + dt * 0.42);
  return { progress: next, spilled: false, done: next >= 1 };
}

export function isNapkinAligned(angleDeg: number, tol = 8): boolean {
  const norm = ((angleDeg % 90) + 90) % 90;
  return norm <= tol || norm >= 90 - tol;
}

// ── 2. m4_register (購買レジの釣り銭計算＆硬貨出し) ───────────────────────────

export interface RegisterOrder {
  items: Array<{ name: string; price: number }>;
  paid: number;
  change: number;
}

export const REGISTER_ORDERS: RegisterOrder[] = [
  {
    items: [
      { name: 'メロンパン', price: 140 },
      { name: '牛乳パック', price: 120 },
      { name: 'おにぎり', price: 110 },
    ],
    paid: 500,
    change: 130,
  },
  {
    items: [
      { name: '焼きそばパン', price: 180 },
      { name: 'お茶ボトル', price: 150 },
      { name: 'ゼリー', price: 120 },
    ],
    paid: 1000,
    change: 550,
  },
];

export const COIN_DENOMS = [500, 100, 50, 10] as const;

export function sumRegisterItems(order: RegisterOrder): number {
  return order.items.reduce((acc, it) => acc + it.price, 0);
}

export function computeChange(order: RegisterOrder): number {
  return order.paid - sumRegisterItems(order);
}

export function sumCoinTray(counts: Record<number, number>): number {
  return COIN_DENOMS.reduce((acc, d) => acc + d * (counts[d] ?? 0), 0);
}

// ── 3. m4_vending_refill (自販機HOT/COLD補充＆温度設定) ──────────────────────

export interface DrinkSlotSpec {
  idx: number;
  zone: 'HOT' | 'COLD';
  label: string;
}

export const VENDING_SLOTS: DrinkSlotSpec[] = [
  { idx: 0, zone: 'HOT', label: 'HOT-1' },
  { idx: 1, zone: 'HOT', label: 'HOT-2' },
  { idx: 2, zone: 'HOT', label: 'HOT-3' },
  { idx: 3, zone: 'COLD', label: 'COLD-1' },
  { idx: 4, zone: 'COLD', label: 'COLD-2' },
  { idx: 5, zone: 'COLD', label: 'COLD-3' },
];

export const HOT_TEMP_TARGET = 55;
export const COLD_TEMP_TARGET = 5;
export const TEMP_TOLERANCE = 3;

export function isVendingTempOk(hotTemp: number, coldTemp: number): boolean {
  return (
    Math.abs(hotTemp - HOT_TEMP_TARGET) <= TEMP_TOLERANCE &&
    Math.abs(coldTemp - COLD_TEMP_TARGET) <= TEMP_TOLERANCE
  );
}

// ── 4. m4_budget (生徒会予算表のエラー2行特定) ────────────────────────────────

export interface BudgetRow {
  id: number;
  item: string;
  unit: number;
  qty: number;
  shownTotal: number;
  correctTotal: number;
  isError: boolean;
}

export const BUDGET_ROWS: BudgetRow[] = [
  { id: 0, item: '模造紙（10枚）', unit: 300, qty: 4, shownTotal: 1200, correctTotal: 1200, isError: false },
  { id: 1, item: '油性マーカー', unit: 150, qty: 6, shownTotal: 1000, correctTotal: 900, isError: true },
  { id: 2, item: '養生テープ', unit: 250, qty: 3, shownTotal: 750, correctTotal: 750, isError: false },
  { id: 3, item: '画びょう箱', unit: 180, qty: 5, shownTotal: 800, correctTotal: 900, isError: true },
  { id: 4, item: 'コピー用紙', unit: 420, qty: 2, shownTotal: 840, correctTotal: 840, isError: false },
];

export function evaluateBudgetFixes(
  flaggedIds: number[],
  fixedValues: Record<number, number>
): { allErrorsFound: boolean; allAmountsCorrect: boolean; ok: boolean } {
  const errRows = BUDGET_ROWS.filter((r) => r.isError);
  const flaggedSet = new Set(flaggedIds);
  const allErrorsFound =
    errRows.every((r) => flaggedSet.has(r.id)) && flaggedSet.size === errRows.length;
  const allAmountsCorrect = errRows.every((r) => fixedValues[r.id] === r.correctTotal);
  return { allErrorsFound, allAmountsCorrect, ok: allErrorsFound && allAmountsCorrect };
}

// ── 5. m4_board (掲示板イベント日程タイムライン) ──────────────────────────────

export interface BoardEventCard {
  id: string;
  dateCode: number; // MMDD numeric sort
  dateLabel: string;
  title: string;
}

export const BOARD_EVENT_CARDS: BoardEventCard[] = [
  { id: 'ev_1', dateCode: 408, dateLabel: '4/08', title: '始業式' },
  { id: 'ev_2', dateCode: 514, dateLabel: '5/14', title: '体育祭' },
  { id: 'ev_3', dateCode: 622, dateLabel: '6/22', title: '期末考査' },
  { id: 'ev_4', dateCode: 910, dateLabel: '9/10', title: '文化祭' },
  { id: 'ev_5', dateCode: 1025, dateLabel: '10/25', title: '合唱コン' },
  { id: 'ev_6', dateCode: 1218, dateLabel: '12/18', title: '終業式' },
];

export function isTimelineSorted(cards: BoardEventCard[]): boolean {
  for (let i = 1; i < cards.length; i++) {
    if (cards[i].dateCode < cards[i - 1].dateCode) return false;
  }
  return true;
}

// ── 6. m4_stamp (連絡帳・朱肉適圧＆枠内スタンプ押し) ──────────────────────────

export const STAMP_PRESS_MIN_SEC = 0.35;
export const STAMP_PRESS_MAX_SEC = 0.85;
export const STAMP_POS_TOL_PX = 14;
export const STAMP_ANGLE_TOL_DEG = 8;
export const STAMP_BOOK_COUNT = 5;

export function judgeStampHold(
  holdSec: number,
  offsetPx: number,
  angleDeg: number
): 'ok' | 'light' | 'smudge' | 'misaligned' {
  if (Math.abs(offsetPx) > STAMP_POS_TOL_PX || Math.abs(angleDeg) > STAMP_ANGLE_TOL_DEG) {
    return 'misaligned';
  }
  if (holdSec < STAMP_PRESS_MIN_SEC) return 'light';
  if (holdSec > STAMP_PRESS_MAX_SEC) return 'smudge';
  return 'ok';
}

// ── 7. m4_lockerkey (鍵マスター照合＆掛け直し) ────────────────────────────────

export interface KeyHookSpec {
  hookNo: number;
  label: string;
  teethCode: string;
  status: '返却済' | '交換' | '未返却';
}

export const KEY_HOOK_SPECS: KeyHookSpec[] = [
  { hookNo: 1, label: '101号', teethCode: '▲■', status: '返却済' },
  { hookNo: 2, label: '102号', teethCode: '■●', status: '返却済' },
  { hookNo: 3, label: '音楽室', teethCode: '●●', status: '交換' },
  { hookNo: 4, label: '会議室', teethCode: '▲●', status: '返却済' },
  { hookNo: 5, label: '倉庫A', teethCode: '■▲', status: '返却済' },
];

export function areKeysAllMatched(placement: number[]): boolean {
  if (placement.length !== KEY_HOOK_SPECS.length) return false;
  return KEY_HOOK_SPECS.every((spec, idx) => placement[idx] === spec.hookNo);
}

// ── 8. m4_fountain (中庭噴水フィルタ交換＆水流調整) ───────────────────────────

export const FOUNTAIN_PRESSURE_MIN = 0.52;
export const FOUNTAIN_PRESSURE_MAX = 0.72;

export function isFountainPressureOptimal(pressure: number): boolean {
  return pressure >= FOUNTAIN_PRESSURE_MIN && pressure <= FOUNTAIN_PRESSURE_MAX;
}

// ── 9. m4_chime_prog (校内チャイム時刻プログラミング) ─────────────────────────

export interface ChimeSlot {
  id: 'pre' | 'main' | 'end';
  label: string;
  targetHour: number;
  targetMin: number;
}

export const CHIME_SLOTS: ChimeSlot[] = [
  { id: 'pre', label: '予鈴', targetHour: 8, targetMin: 45 },
  { id: 'main', label: '本鈴', targetHour: 8, targetMin: 50 },
  { id: 'end', label: '終了', targetHour: 9, targetMin: 40 },
];

export function areChimesConfigured(
  entries: Array<{ hour: number; min: number; pinned: boolean }>
): boolean {
  if (entries.length !== CHIME_SLOTS.length) return false;
  return CHIME_SLOTS.every(
    (s, i) => entries[i].hour === s.targetHour && entries[i].min === s.targetMin && entries[i].pinned
  );
}

// ── 10. m4_carry_archive (事務室・書類箱→生徒会室棚) ──────────────────────────

export interface ArchiveFileSpec {
  id: string;
  year: string;
  dept: string;
  color: string;
  orderIdx: number;
}

export const ARCHIVE_FILES: ArchiveFileSpec[] = [
  { id: 'af_1', year: '2023', dept: '総務', color: '#D4655A', orderIdx: 0 },
  { id: 'af_2', year: '2024', dept: '総務', color: '#F5CE52', orderIdx: 1 },
  { id: 'af_3', year: '2024', dept: '会計', color: '#6BA38D', orderIdx: 2 },
  { id: 'af_4', year: '2025', dept: '会計', color: '#5B82A6', orderIdx: 3 },
  { id: 'af_5', year: '2025', dept: '広報', color: '#8A78B5', orderIdx: 4 },
  { id: 'af_6', year: '2026', dept: '広報', color: '#C97F5A', orderIdx: 5 },
];

export function isArchiveOrderValid(placedIds: string[]): boolean {
  if (placedIds.length !== ARCHIVE_FILES.length) return false;
  return ARCHIVE_FILES.every((f, idx) => placedIds[idx] === f.id);
}

export function isShelfInsertLevel(angleDeg: number, tol = 4): boolean {
  return Math.abs(angleDeg) <= tol;
}
