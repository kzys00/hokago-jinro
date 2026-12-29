import {
  CpuDifficulty,
  CpuPersonality,
  KillRangeId,
  LobbyRules,
  MapId,
  PlayerAppearance,
  RoleId,
  TaskBarMode,
} from './types';

/** Ambiguous characters (0, O, 1, I) strictly excluded for clean verbal sharing. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_ID_PREFIX = 'schoolwolf2d-';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== 6) return false;
  for (let i = 0; i < 6; i++) {
    if (!ROOM_CODE_ALPHABET.includes(code[i])) return false;
  }
  return true;
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_ID_PREFIX}${normalizeRoomCode(code)}`;
}

export function defaultRules(): LobbyRules {
  return {
    maxPlayers: 10,
    pranksterCount: 2,
    newspaperCount: 1,
    engineerCount: 1,
    scientistCount: 1,
    mapId: 'm1',
    commonTaskCount: 1,
    individualTaskCount: 4,
    taskCount: 5,
    killCooldownSec: 25,
    killRange: 'normal',
    studentVision: 1.0,
    pranksterVision: 1.25,
    emergencyUses: 1,
    emergencyCooldownSec: 15,
    discussionSec: 30,
    votingSec: 60,
    confirmEjects: true,
    anonymousVotes: false,
    taskBarMode: 'always',
    cpuDifficulty: 'normal',
  };
}

export const DISCUSSION_TIME_PRESETS = [0, 15, 30, 45, 60, 90, 120, 180] as const;
export const RULES_STORAGE_KEY = 'afterschool_rules_v1';

export function loadSavedRules(): LobbyRules {
  if (typeof window === 'undefined') return defaultRules();
  try {
    const raw = window.localStorage.getItem(RULES_STORAGE_KEY);
    if (!raw) return defaultRules();
    const parsed = JSON.parse(raw) as Partial<LobbyRules>;
    return sanitizeRules({ ...defaultRules(), ...parsed });
  } catch {
    return defaultRules();
  }
}

export function saveRules(rules: LobbyRules): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(sanitizeRules(rules)));
  } catch {
    // ignore storage quota errors
  }
}

/** Max allowed pranksters scaled fairly by player count (4–20). */
export function maxPrankstersForPlayers(maxPlayers: number): number {
  if (maxPlayers <= 6) return 1;
  if (maxPlayers <= 10) return 2;
  return 3;
}

export function maxSpecialRoleForPlayers(maxPlayers: number): number {
  if (maxPlayers <= 4) return 0;
  if (maxPlayers <= 6) return 1;
  return 2;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function roundVision(n: number): number {
  return Math.round(clamp(n, 0.5, 1.5) * 20) / 20;
}

export function sanitizeRules(input: LobbyRules): LobbyRules {
  const maxPlayers = Math.round(clamp(input.maxPlayers, 4, 20));
  const maxPrank = maxPrankstersForPlayers(maxPlayers);
  const pranksterCount = Math.round(clamp(input.pranksterCount, 1, maxPrank));

  const remainingForSpecials = Math.max(0, maxPlayers - pranksterCount - 1);
  const capEach = maxSpecialRoleForPlayers(maxPlayers);
  const newspaperCount = Math.round(
    clamp(input.newspaperCount, 0, Math.min(capEach, remainingForSpecials))
  );
  const rawEng = typeof input.engineerCount === 'number' ? input.engineerCount : 1;
  const engineerCount = Math.round(
    clamp(rawEng, 0, Math.min(capEach, Math.max(0, remainingForSpecials - newspaperCount)))
  );
  const rawSci = typeof input.scientistCount === 'number' ? input.scientistCount : 1;
  const scientistCount = Math.round(
    clamp(
      rawSci,
      0,
      Math.min(capEach, Math.max(0, remainingForSpecials - newspaperCount - engineerCount))
    )
  );

  const validMaps: MapId[] = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
  const mapId: MapId = validMaps.includes(input.mapId) ? input.mapId : 'm1';
  const commonTaskCount = Math.round(
    clamp(typeof input.commonTaskCount === 'number' ? input.commonTaskCount : 1, 0, 3)
  );
  const fallbackInd =
    typeof input.individualTaskCount === 'number'
      ? input.individualTaskCount
      : Math.max(1, (input.taskCount ?? 5) - commonTaskCount);
  const individualTaskCount = Math.round(clamp(fallbackInd, 1, 10));
  const taskCount = Math.round(clamp(commonTaskCount + individualTaskCount, 1, 13));

  return {
    maxPlayers,
    pranksterCount,
    newspaperCount,
    engineerCount,
    scientistCount,
    mapId,
    commonTaskCount,
    individualTaskCount,
    taskCount,
    killCooldownSec: Math.round(clamp(input.killCooldownSec, 10, 45)),
    killRange: input.killRange,
    studentVision: roundVision(input.studentVision),
    pranksterVision: roundVision(input.pranksterVision),
    emergencyUses: Math.round(clamp(input.emergencyUses, 0, 3)),
    emergencyCooldownSec: Math.round(clamp(input.emergencyCooldownSec, 10, 30)),
    discussionSec: Math.round(clamp(input.discussionSec, 0, 180)),
    votingSec: Math.round(clamp(input.votingSec, 15, 180)),
    confirmEjects: Boolean(input.confirmEjects),
    anonymousVotes: Boolean(input.anonymousVotes),
    taskBarMode: input.taskBarMode,
    cpuDifficulty: input.cpuDifficulty,
  };
}

export interface RuleValidation {
  valid: boolean;
  studentCount: number;
  error: string | null;
}

export function validateRules(rules: LobbyRules): RuleValidation {
  const specialTotal = rules.newspaperCount + rules.engineerCount + rules.scientistCount;
  const crewTotal = rules.maxPlayers - rules.pranksterCount;
  const studentCount = crewTotal - specialTotal;

  if (rules.maxPlayers < 4 || rules.maxPlayers > 20) {
    return { valid: false, studentCount, error: '参加人数は4〜20人で設定してください。' };
  }
  if (rules.pranksterCount < 1 || rules.pranksterCount > maxPrankstersForPlayers(rules.maxPlayers)) {
    return {
      valid: false,
      studentCount,
      error: `この人数ではイタズラ屋は1〜${maxPrankstersForPlayers(rules.maxPlayers)}人までです。`,
    };
  }
  if (rules.pranksterCount >= crewTotal) {
    return { valid: false, studentCount, error: 'イタズラ屋が多すぎます。生徒陣営が上回るように調整してください。' };
  }
  if (studentCount < 0) {
    return { valid: false, studentCount, error: '役職人数が参加人数を超えています。' };
  }
  return { valid: true, studentCount, error: null };
}

export function killRangeLabel(range: KillRangeId): string {
  if (range === 'short') return '短';
  if (range === 'long') return '長';
  return '普通';
}

export function taskBarModeLabel(mode: TaskBarMode): string {
  if (mode === 'always') return '常時';
  if (mode === 'meeting') return '会議時';
  return '非表示';
}

export function cpuDifficultyLabel(diff: CpuDifficulty): string {
  if (diff === 'easy') return 'やさしい';
  if (diff === 'hard') return 'つよい';
  return 'ふつう';
}

export function roleDisplayName(role: RoleId): string {
  if (role === 'prankster') return 'イタズラ屋';
  if (role === 'newspaper') return '新聞部';
  if (role === 'engineer') return '整備委員';
  if (role === 'scientist') return '保健委員';
  return '一般生徒';
}

export const MAP_LABELS: Record<MapId, string> = {
  m1: 'Map 1 · 本校舎',
  m2: 'Map 2 · 体育館',
  m3: 'Map 3 · 屋上・天文台',
  m4: 'Map 4 · 特別棟',
  m5: 'Map 5 · 文化祭中庭',
  m6: 'Map 6 · 旧校舎',
  m7: 'Map 7 · 合宿所',
};

/** Deterministic secret role assignment (host-authoritative). */
export function assignRoles(
  playerIds: string[],
  rules: LobbyRules,
  rng: () => number = Math.random
): Record<string, RoleId> {
  const pool = [...playerIds];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: Record<string, RoleId> = {};
  let cursor = 0;

  const take = (count: number, role: RoleId) => {
    for (let i = 0; i < count && cursor < pool.length; i++) {
      out[pool[cursor++]] = role;
    }
  };

  take(rules.pranksterCount, 'prankster');
  take(rules.newspaperCount, 'newspaper');
  take(rules.engineerCount, 'engineer');
  take(rules.scientistCount, 'scientist');
  while (cursor < pool.length) {
    out[pool[cursor++]] = 'student';
  }
  return out;
}

/** Default nostalgic player appearance for host/guest. */
export const DEFAULT_PLAYER_APPEARANCE: PlayerAppearance = {
  color: '#D4655A',
  genderPreset: 'female',
  hairStyle: 'bob',
  hairColor: '#3B2F2B',
  skinTone: '#F4DAC6',
  eyeColor: '#2B2B34',
  blazerOn: true,
  layerStyle: 'vest',
  layerColor: '#E5DCCB',
  bottomStyle: 'skirt',
  neckStyle: 'ribbon',
  neckColor: '#C45B54',
  sockLength: 'mid',
  accessory: 'hairpin',
};

const SKIN_TONES = ['#F8E4D4', '#F4DAC6', '#EBC7AE', '#DFB395', '#C89878'];
const HAIR_COLORS = ['#2F2826', '#4A3832', '#644B3F', '#39414E', '#785D44', '#5A434A', '#414D44', '#8A6F52'];
const EYE_COLORS = ['#2B2B34', '#4B5E75', '#684B3C', '#466156', '#695272', '#826A46'];
const RING_COLORS = [
  '#D4655A', '#5B82A6', '#6BA38D', '#E5B94E', '#8E739B',
  '#C97F5A', '#5897A3', '#8AA058', '#C4778F', '#7C8594',
  '#B68F4A', '#6D7BB0', '#9E6254', '#5B9679', '#B3749E',
  '#7D9062', '#C98F5D', '#5F7E8D', '#A86E6B', '#678C96',
];
const LAYER_COLORS = ['#E5DCCB', '#8FA0AD', '#C9A882', '#95A89C', '#6E5F6E', '#B37B74'];
const NECK_COLORS = ['#C45B54', '#4E6B8C', '#5C826F', '#B6904B', '#7B6380'];

const CPU_ROSTER: Array<{
  name: string;
  toneLabel: string;
  behavior: CpuPersonality['behavior'];
  genderPreset: PlayerAppearance['genderPreset'];
  hairStyle: PlayerAppearance['hairStyle'];
  accessory: PlayerAppearance['accessory'];
  speedMul: number;
}> = [
  { name: '蒼井 ミナ', toneLabel: '丁寧', behavior: 'patrol', genderPreset: 'female', hairStyle: 'ponytail', accessory: 'glasses', speedMul: 1.0 },
  { name: '高橋 レン', toneLabel: 'クール', behavior: 'solo', genderPreset: 'male', hairStyle: 'wolf', accessory: 'none', speedMul: 1.04 },
  { name: '佐藤 ハル', toneLabel: '元気', behavior: 'task_rush', genderPreset: 'male', hairStyle: 'spiky', accessory: 'none', speedMul: 1.06 },
  { name: '鈴木 コハク', toneLabel: 'おっとり', behavior: 'buddy', genderPreset: 'female', hairStyle: 'wavy', accessory: 'hairpin', speedMul: 0.96 },
  { name: '伊藤 ユイト', toneLabel: '優等生', behavior: 'patrol', genderPreset: 'male', hairStyle: 'two_block', accessory: 'armband', speedMul: 1.01 },
  { name: '渡辺 アオイ', toneLabel: '文系', behavior: 'solo', genderPreset: 'female', hairStyle: 'side_braid', accessory: 'glasses', speedMul: 0.95 },
  { name: '山本 ソラ', toneLabel: '関西弁', behavior: 'buddy', genderPreset: 'male', hairStyle: 'mash', accessory: 'none', speedMul: 1.03 },
  { name: '中村 ツムギ', toneLabel: '丁寧', behavior: 'task_rush', genderPreset: 'female', hairStyle: 'bun', accessory: 'hairpin', speedMul: 0.99 },
  { name: '小林 リク', toneLabel: '元気', behavior: 'task_rush', genderPreset: 'male', hairStyle: 'buzz', accessory: 'none', speedMul: 1.05 },
  { name: '加藤 ヒヨリ', toneLabel: 'おっとり', behavior: 'buddy', genderPreset: 'female', hairStyle: 'twintail', accessory: 'hairpin', speedMul: 0.97 },
  { name: '吉田 ナギ', toneLabel: 'クール', behavior: 'patrol', genderPreset: 'neutral', hairStyle: 'swept', accessory: 'glasses', speedMul: 1.02 },
  { name: '山田 フウカ', toneLabel: '文系', behavior: 'solo', genderPreset: 'female', hairStyle: 'bob', accessory: 'none', speedMul: 0.98 },
  { name: '佐々木 カイ', toneLabel: '関西弁', behavior: 'patrol', genderPreset: 'male', hairStyle: 'all_back', accessory: 'armband', speedMul: 1.04 },
  { name: '山口 ノア', toneLabel: '優等生', behavior: 'task_rush', genderPreset: 'neutral', hairStyle: 'parted', accessory: 'glasses', speedMul: 1.0 },
  { name: '松本 イロハ', toneLabel: '元気', behavior: 'buddy', genderPreset: 'female', hairStyle: 'ponytail', accessory: 'hairpin', speedMul: 1.03 },
  { name: '井上 タクミ', toneLabel: 'クール', behavior: 'solo', genderPreset: 'male', hairStyle: 'swept', accessory: 'none', speedMul: 1.01 },
  { name: '木村 スズ', toneLabel: 'おっとり', behavior: 'patrol', genderPreset: 'female', hairStyle: 'bun', accessory: 'none', speedMul: 0.95 },
  { name: '林 ハヤト', toneLabel: '優等生', behavior: 'task_rush', genderPreset: 'male', hairStyle: 'short', accessory: 'armband', speedMul: 1.02 },
  { name: '斎藤 ミオリ', toneLabel: '文系', behavior: 'buddy', genderPreset: 'female', hairStyle: 'wavy', accessory: 'glasses', speedMul: 0.97 },
];

export const CPU_PERSONALITIES: CpuPersonality[] = CPU_ROSTER.map((item, idx) => {
  const isFemale = item.genderPreset === 'female';
  return {
    id: `cpu_${idx + 1}`,
    name: item.name,
    toneLabel: item.toneLabel,
    behavior: item.behavior,
    speedMul: item.speedMul,
    appearance: {
      color: RING_COLORS[(idx + 1) % RING_COLORS.length],
      genderPreset: item.genderPreset,
      hairStyle: item.hairStyle,
      hairColor: HAIR_COLORS[(idx * 3 + 1) % HAIR_COLORS.length],
      skinTone: SKIN_TONES[idx % SKIN_TONES.length],
      eyeColor: EYE_COLORS[(idx * 2 + 1) % EYE_COLORS.length],
      blazerOn: idx % 4 !== 2,
      layerStyle: idx % 3 === 0 ? 'vest' : idx % 3 === 1 ? 'cardigan' : 'none',
      layerColor: LAYER_COLORS[idx % LAYER_COLORS.length],
      bottomStyle: isFemale ? 'skirt' : 'slacks',
      neckStyle: isFemale ? 'ribbon' : idx % 5 === 0 ? 'none' : 'tie',
      neckColor: NECK_COLORS[idx % NECK_COLORS.length],
      sockLength: isFemale ? (idx % 2 === 0 ? 'high' : 'mid') : 'short',
      accessory: item.accessory,
    },
  };
});
