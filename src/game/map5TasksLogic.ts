// Pure DOM-free logic for Map 5 (体育館・武道場・プール棟) 10 unique tasks.

// ── 1. m5_carry_micreel (マイク＆コードリール運搬→ステージ) ────────────────────

export const REEL_WIND_TARGET_TURNS = 3.0;
export const REEL_OVERWIND_SPEED = 4.2; // turns/sec

export function stepMicReelWind(
  turns: number,
  deltaRad: number,
  dt: number
): { turns: number; tangled: boolean; done: boolean } {
  const deltaTurns = deltaRad / (Math.PI * 2);
  if (deltaTurns <= 0) {
    return { turns, tangled: false, done: turns >= REEL_WIND_TARGET_TURNS };
  }
  const speed = dt > 0.001 ? deltaTurns / dt : 0;
  if (speed > REEL_OVERWIND_SPEED) {
    return { turns: Math.max(0, turns - 0.18), tangled: true, done: false };
  }
  const next = Math.min(REEL_WIND_TARGET_TURNS, turns + deltaTurns);
  return { turns: next, tangled: false, done: next >= REEL_WIND_TARGET_TURNS };
}

export const MIC_TERMINAL_COLORS = [
  { id: 'red', label: '赤(HOT)', hex: '#D4655A' },
  { id: 'yellow', label: '黄(COLD)', hex: '#F5CE52' },
  { id: 'blue', label: '青(GND)', hex: '#5B82A6' },
] as const;

export const REEL_PULL_TARGET_RATIO = 0.84;
export const REEL_GREEN_HOLD_SEC = 0.6;

// ── 2. m5_stage_light (ステージ照明パネル角度＆色合わせ) ───────────────────────

export interface StageLightState {
  spot1X: number;
  spot1Y: number;
  spot2X: number;
  spot2Y: number;
  warmth: number; // 0 (cool blue) .. 1 (warm amber)
  iris: number; // 0.3..1.0
  faderOn: boolean;
}

export const STAGE_LIGHT_TARGET = {
  warmth: 0.72,
  iris: 0.58,
  posTol: 26,
  dialTol: 0.1,
};

export function isStageLightMatched(
  state: StageLightState,
  target1: { x: number; y: number },
  target2: { x: number; y: number }
): boolean {
  const s1Ok = Math.hypot(state.spot1X - target1.x, state.spot1Y - target1.y) <= STAGE_LIGHT_TARGET.posTol;
  const s2Ok = Math.hypot(state.spot2X - target2.x, state.spot2Y - target2.y) <= STAGE_LIGHT_TARGET.posTol;
  const warmOk = Math.abs(state.warmth - STAGE_LIGHT_TARGET.warmth) <= STAGE_LIGHT_TARGET.dialTol;
  const irisOk = Math.abs(state.iris - STAGE_LIGHT_TARGET.iris) <= STAGE_LIGHT_TARGET.dialTol;
  return s1Ok && s2Ok && warmOk && irisOk;
}

// ── 3. m5_cable (マイクケーブル8の字巻き収納) ─────────────────────────────────

export const CABLE_REQUIRED_LAPS = 5;

export function buildFigureEightPoint(cx: number, cy: number, rx: number, ry: number, tRad: number) {
  return {
    x: cx + Math.sin(tRad) * rx,
    y: cy + Math.sin(tRad * 2) * (ry * 0.5),
  };
}

export function isKinkAngleTooSharp(prevAngle: number, nextAngle: number): boolean {
  let diff = Math.abs(nextAngle - prevAngle);
  while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
  return diff > 1.35; // abrupt reverse / kink
}

// ── 4. m5_vault (跳び箱5段の積上げ＆安全マット敷き) ───────────────────────────

export const VAULT_TIER_COUNT = 5;
export const VAULT_STACK_TOL_PX = 12;

export function isNextVaultTierValid(placedCount: number, tierNumber: number): boolean {
  // Bottom widest tier is 5, stacking downward to top 1: 5 -> 4 -> 3 -> 2 -> 1
  return tierNumber === VAULT_TIER_COUNT - placedCount;
}

export function isVaultAligned(actualX: number, centerX: number, tol = VAULT_STACK_TOL_PX): boolean {
  return Math.abs(actualX - centerX) <= tol;
}

// ── 5. m5_hoop (バスケリング3.05m昇降＆空気圧調整) ────────────────────────────

export const HOOP_TARGET_HEIGHT_M = 3.05;
export const HOOP_HEIGHT_TOL_M = 0.02;
export const BALL_PSI_MIN = 7.5;
export const BALL_PSI_MAX = 8.5;

export function isHoopHeightLockedOk(heightM: number): boolean {
  return Math.abs(heightM - HOOP_TARGET_HEIGHT_M) <= HOOP_HEIGHT_TOL_M;
}

export function isBallPsiOk(psi: number): boolean {
  return psi >= BALL_PSI_MIN && psi <= BALL_PSI_MAX;
}

// ── 6. m5_tatami (武道場・畳の向き＆祝儀敷き揃え) ──────────────────────────────

export interface TatamiCell {
  id: number;
  /** True = horizontal grain (0° or 180°), False = vertical grain (90° or 270°) */
  isHorizontal: boolean;
  locked?: boolean;
}

// Auspicious (祝儀敷き) 3x2 pattern avoids 4-corner cross seams by alternating orientation cleanly
// Specifically, target orientation matrix for 6 mats arranged in 3 cols x 2 rows:
// Top row:    [H, V, H]
// Bottom row: [V, H, V]
export const TATAMI_TARGET_HORIZONTAL: boolean[] = [true, false, true, false, true, false];

export function isTatamiShugijikiValid(cells: TatamiCell[]): boolean {
  if (cells.length !== 6) return false;
  // Valid if exact pattern OR exact inverted checkerboard (both avoid 4-corner cross-intersections!)
  const matchA = cells.every((c, i) => c.isHorizontal === TATAMI_TARGET_HORIZONTAL[i]);
  const matchB = cells.every((c, i) => c.isHorizontal === !TATAMI_TARGET_HORIZONTAL[i]);
  return matchA || matchB;
}

// ── 7. m5_armor (剣道防具棚のセット収納) ──────────────────────────────────────

export type ArmorPartKind = 'men' | 'do' | 'tare' | 'kote';

export interface ArmorPieceSpec {
  id: string;
  tagNo: 101 | 102 | 103;
  part: ArmorPartKind;
  label: string;
}

export const ARMOR_PART_ORDER: ArmorPartKind[] = ['men', 'do', 'tare', 'kote'];

export const ARMOR_PART_LABELS: Record<ArmorPartKind, string> = {
  men: '面',
  do: '胴',
  tare: '垂',
  kote: '小手',
};

export const ARMOR_SET_TAGS: Array<101 | 102 | 103> = [101, 102, 103];

export function buildArmorPieces(): ArmorPieceSpec[] {
  const out: ArmorPieceSpec[] = [];
  // Representative 6 key items (2 per tag across shelf) for crisp mobile/desktop readability
  const combos: Array<{ tagNo: 101 | 102 | 103; part: ArmorPartKind }> = [
    { tagNo: 101, part: 'men' },
    { tagNo: 101, part: 'do' },
    { tagNo: 102, part: 'tare' },
    { tagNo: 102, part: 'kote' },
    { tagNo: 103, part: 'men' },
    { tagNo: 103, part: 'kote' },
  ];
  combos.forEach((c, i) => {
    out.push({
      id: `armor_${i}`,
      tagNo: c.tagNo,
      part: c.part,
      label: `#${c.tagNo} ${ARMOR_PART_LABELS[c.part]}`,
    });
  });
  return out;
}

export function isArmorSlotMatch(piece: ArmorPieceSpec, slotTag: 101 | 102 | 103, slotPart: ArmorPartKind): boolean {
  return piece.tagNo === slotTag && piece.part === slotPart;
}

// ── 8. m5_pool_ph (プール塩素・pH比色調整) ────────────────────────────────────

export const POOL_PH_MIN = 7.2;
export const POOL_PH_MAX = 7.6;
export const POOL_CL_MIN = 0.4;
export const POOL_CL_MAX = 1.0;
export const POOL_HOLD_SEC = 2.0;
export const POOL_DROPS_REQUIRED = 3;

export function isPoolChemistryOk(ph: number, cl: number): boolean {
  return ph >= POOL_PH_MIN && ph <= POOL_PH_MAX && cl >= POOL_CL_MIN && cl <= POOL_CL_MAX;
}

// ── 9. m5_rope (コースロープの張り直し) ───────────────────────────────────────

export const ROPE_TENSION_MIN = 0.62;
export const ROPE_TENSION_MAX = 0.82;

export function isRopeTensionOk(tension: number): boolean {
  return tension >= ROPE_TENSION_MIN && tension <= ROPE_TENSION_MAX;
}

// ── 10. m5_carry_towels (更衣室・ビート板＆水泳用具カゴ運搬) ──────────────────

export interface SwimItemSpec {
  id: string;
  kind: 'board_blue' | 'board_yellow' | 'buoy';
  label: string;
  color: string;
  rackZone: 'blue' | 'yellow' | 'green';
}

export const SWIM_ITEMS: SwimItemSpec[] = [
  { id: 'sw_1', kind: 'board_blue', label: '青ビート板', color: '#5B82A6', rackZone: 'blue' },
  { id: 'sw_2', kind: 'board_yellow', label: '黄ビート板', color: '#F5CE52', rackZone: 'yellow' },
  { id: 'sw_3', kind: 'buoy', label: 'プルブイ', color: '#6BA38D', rackZone: 'green' },
  { id: 'sw_4', kind: 'board_blue', label: '青ビート板', color: '#5B82A6', rackZone: 'blue' },
  { id: 'sw_5', kind: 'board_yellow', label: '黄ビート板', color: '#F5CE52', rackZone: 'yellow' },
  { id: 'sw_6', kind: 'buoy', label: 'プルブイ', color: '#6BA38D', rackZone: 'green' },
];

export function isSwimAlternateValid(prevKind: SwimItemSpec['kind'] | null, nextKind: SwimItemSpec['kind']): boolean {
  if (!prevKind) return true;
  return prevKind !== nextKind;
}
