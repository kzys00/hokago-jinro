import {
  AccessoryId,
  BottomStyleId,
  HairStyleId,
  LayerStyleId,
  NeckStyleId,
  PlayerAppearance,
  SockLengthId,
} from './types';
import { DEFAULT_PLAYER_APPEARANCE } from './rules';

export const APPEARANCE_STORAGE_KEY = 'afterschool_appearance_v1';

export const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; label: string }> = [
  { id: 'bob', label: 'ボブ' },
  { id: 'short', label: 'ショート' },
  { id: 'ponytail', label: 'ポニテ' },
  { id: 'twintail', label: 'ツインテ' },
  { id: 'wavy', label: 'ウェーブ' },
  { id: 'parted', label: 'センター分' },
  { id: 'spiky', label: 'ツンツン' },
  { id: 'mash', label: 'マッシュ' },
  { id: 'two_block', label: 'ツーブロ' },
  { id: 'wolf', label: 'ウルフ' },
  { id: 'swept', label: 'アシメ流し' },
  { id: 'all_back', label: 'オールバック' },
  { id: 'buzz', label: 'ベリー短髪' },
  { id: 'bun', label: 'お団子' },
  { id: 'fluffy', label: 'ゆるふわ' },
  { id: 'side_braid', label: '片三つ編み' },
];

export const LAYER_STYLE_OPTIONS: Array<{ id: LayerStyleId; label: string }> = [
  { id: 'none', label: 'なし' },
  { id: 'vest', label: 'ベスト' },
  { id: 'cardigan', label: 'カーデ' },
];

export const BOTTOM_STYLE_OPTIONS: Array<{ id: BottomStyleId; label: string }> = [
  { id: 'skirt', label: 'スカート' },
  { id: 'slacks', label: 'スラックス' },
];

export const NECK_STYLE_OPTIONS: Array<{ id: NeckStyleId; label: string }> = [
  { id: 'ribbon', label: 'リボン' },
  { id: 'tie', label: 'ネクタイ' },
  { id: 'none', label: 'なし' },
];

export const SOCK_LENGTH_OPTIONS: Array<{ id: SockLengthId; label: string }> = [
  { id: 'short', label: 'ショート' },
  { id: 'mid', label: 'ミドル' },
  { id: 'high', label: 'ハイソ' },
];

export const ACCESSORY_OPTIONS: Array<{ id: AccessoryId; label: string }> = [
  { id: 'none', label: 'なし' },
  { id: 'glasses', label: 'メガネ' },
  { id: 'hairpin', label: 'ヘアピン' },
  { id: 'armband', label: '腕章' },
];

export const GENDER_PRESET_OPTIONS: Array<{
  id: PlayerAppearance['genderPreset'];
  label: string;
}> = [
  { id: 'female', label: '女の子' },
  { id: 'male', label: '男の子' },
  { id: 'neutral', label: 'ニュートラル' },
];

export const HAIR_COLOR_SWATCHES = [
  '#2F2826',
  '#3B2F2B',
  '#5A4236',
  '#785D44',
  '#39414E',
  '#5A434A',
  '#414D44',
  '#8A6F52',
];

export const SKIN_TONE_SWATCHES = [
  '#F8E4D4',
  '#F4DAC6',
  '#EBC7AE',
  '#DFB395',
  '#C89878',
];

export const EYE_COLOR_SWATCHES = [
  '#2B2B34',
  '#4B5E75',
  '#684B3C',
  '#466156',
  '#695272',
  '#826A46',
];

export const RING_COLOR_SWATCHES = [
  '#D4655A',
  '#5B82A6',
  '#6BA38D',
  '#E5B94E',
  '#8E739B',
  '#C97F5A',
  '#5897A3',
  '#8AA058',
  '#C4778F',
  '#7C8594',
];

export const LAYER_COLOR_SWATCHES = [
  '#E5DCCB',
  '#8FA0AD',
  '#C9A882',
  '#95A89C',
  '#6E5F6E',
  '#B37B74',
];

export const NECK_COLOR_SWATCHES = [
  '#C45B54',
  '#4E6B8C',
  '#5C826F',
  '#B6904B',
  '#7B6380',
];

export function applyGenderPreset(
  current: PlayerAppearance,
  preset: PlayerAppearance['genderPreset']
): PlayerAppearance {
  if (preset === 'female') {
    return {
      ...current,
      genderPreset: 'female',
      hairStyle: current.hairStyle === 'spiky' || current.hairStyle === 'parted' ? 'bob' : current.hairStyle,
      bottomStyle: 'skirt',
      neckStyle: 'ribbon',
      sockLength: 'mid',
    };
  }
  if (preset === 'male') {
    return {
      ...current,
      genderPreset: 'male',
      hairStyle: current.hairStyle === 'twintail' || current.hairStyle === 'bun' ? 'short' : current.hairStyle,
      bottomStyle: 'slacks',
      neckStyle: 'tie',
      sockLength: 'short',
    };
  }
  return {
    ...current,
    genderPreset: 'neutral',
    hairStyle: 'parted',
    bottomStyle: 'slacks',
    neckStyle: 'none',
    layerStyle: 'cardigan',
    sockLength: 'mid',
  };
}

export function randomizeAppearance(rng: () => number = Math.random): PlayerAppearance {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
  const genderPreset = pick(['female', 'male', 'neutral'] as const);
  const hairPool: HairStyleId[] =
    genderPreset === 'female'
      ? ['bob', 'ponytail', 'twintail', 'wavy', 'bun', 'side_braid', 'fluffy']
      : genderPreset === 'male'
      ? ['short', 'parted', 'spiky', 'mash', 'two_block', 'wolf', 'swept', 'all_back', 'buzz', 'fluffy']
      : ['bob', 'short', 'parted', 'mash', 'wolf', 'swept', 'fluffy', 'wavy'];

  return {
    color: pick(RING_COLOR_SWATCHES),
    genderPreset,
    hairStyle: pick(hairPool),
    hairColor: pick(HAIR_COLOR_SWATCHES),
    skinTone: pick(SKIN_TONE_SWATCHES),
    eyeColor: pick(EYE_COLOR_SWATCHES),
    blazerOn: rng() > 0.25,
    layerStyle: pick(['none', 'vest', 'cardigan'] as const),
    layerColor: pick(LAYER_COLOR_SWATCHES),
    bottomStyle: genderPreset === 'female' ? 'skirt' : genderPreset === 'male' ? 'slacks' : pick(['skirt', 'slacks'] as const),
    neckStyle: genderPreset === 'female' ? 'ribbon' : genderPreset === 'male' ? 'tie' : pick(['ribbon', 'tie', 'none'] as const),
    neckColor: pick(NECK_COLOR_SWATCHES),
    sockLength: genderPreset === 'female' ? pick(['mid', 'high'] as const) : pick(['short', 'mid'] as const),
    accessory: pick(['none', 'none', 'glasses', 'hairpin', 'armband'] as const),
  };
}

export function loadSavedAppearance(): PlayerAppearance {
  if (typeof window === 'undefined') return { ...DEFAULT_PLAYER_APPEARANCE };
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_APPEARANCE };
    const parsed = JSON.parse(raw) as Partial<PlayerAppearance>;
    return {
      ...DEFAULT_PLAYER_APPEARANCE,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_PLAYER_APPEARANCE };
  }
}

export function saveAppearance(appearance: PlayerAppearance) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // storage quota or privacy mode ignored safely
  }
}
