import {
  mountCircuitWireEngine,
  mountScrubEraseEngine,
  TaskMountFn,
} from './taskEngines';
import {
  mountCarryBroomTask,
  mountCarryFirstAidTask,
  mountCarryPrintsTask,
  mountIdCardSwipeTask,
  mountSchoolWiresTask,
} from './commonTasksC1';
import {
  CarryVisualId,
  MapId,
  TaskEngineTag,
  TaskScope,
  TaskZone,
} from './types';

export interface TaskDefinition {
  id: string;
  title: string;
  shortLabel: string;
  scope: TaskScope;
  mapId?: MapId;
  isCarry: boolean;
  carryVisual?: CarryVisualId;
  startZones: TaskZone[];
  targetZones?: TaskZone[];
  engineTags: TaskEngineTag[];
  difficulty: 1 | 2 | 3;
  estimatedSec: number;
  /** Only tasks with implemented === true and valid zones can enter allocation pools. */
  implemented: boolean;
  mount: TaskMountFn;
}

export interface TaskBlueprintSlot {
  id: string;
  title: string;
  scope: TaskScope;
  mapId?: MapId;
  isCarry: boolean;
  engineTags: TaskEngineTag[];
  implemented: boolean;
}

export const ALL_MAP_IDS: MapId[] = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];

/**
 * 実装済みタスク登録表。
 * 共通タスク Batch C-1（1〜5 / 15）＋基盤接続タスクを収録。
 */
export const TASK_REGISTRY: TaskDefinition[] = [
  // ── Batch C-1 (1–5 / 15) ──
  {
    id: 'cmn_carry_prints',
    title: 'プリント束の回収＆配布',
    shortLabel: 'プリント配布',
    scope: 'common',
    isCarry: true,
    carryVisual: 'print_stack',
    startZones: [
      {
        id: 'zone_staff_copier',
        roomId: 'staff',
        roomName: '職員室',
        label: '職員室 印刷棚',
        x: 1770,
        y: 368,
        radius: 90,
      },
    ],
    targetZones: [
      {
        id: 'zone_2a_distribute',
        roomId: 'class_2a',
        roomName: '2年A組',
        label: '2-A 配布卓',
        x: 520,
        y: 468,
        radius: 90,
      },
    ],
    engineTags: ['dragSnap', 'ruleSort'],
    difficulty: 1,
    estimatedSec: 18,
    implemented: true,
    mount: mountCarryPrintsTask,
  },
  {
    id: 'cmn_carry_firstaid',
    title: '救急箱の急送',
    shortLabel: '救急箱急送',
    scope: 'common',
    isCarry: true,
    carryVisual: 'firstaid_box',
    startZones: [
      {
        id: 'zone_infirmary_kit',
        roomId: 'infirmary',
        roomName: '保健室',
        label: '保健室 救護棚',
        x: 2020,
        y: 1618,
        radius: 90,
      },
    ],
    targetZones: [
      {
        id: 'zone_courtyard_mat',
        roomId: 'courtyard',
        roomName: '中庭',
        label: '中庭 救護マット',
        x: 1320,
        y: 1080,
        radius: 92,
      },
    ],
    engineTags: ['dragSnap', 'orderPuzzle'],
    difficulty: 1,
    estimatedSec: 20,
    implemented: true,
    mount: mountCarryFirstAidTask,
  },
  {
    id: 'cmn_carry_broom',
    title: '掃除用具＆バケツ運搬',
    shortLabel: 'バケツ掃除',
    scope: 'common',
    isCarry: true,
    carryVisual: 'broom_bucket',
    startZones: [
      {
        id: 'zone_cafeteria_sink',
        roomId: 'cafeteria',
        roomName: '配膳室',
        label: '配膳室 水道',
        x: 2620,
        y: 1510,
        radius: 92,
      },
    ],
    targetZones: [
      {
        id: 'zone_entrance_spill',
        roomId: 'entrance',
        roomName: '昇降口',
        label: '昇降口 泥汚れ',
        x: 1520,
        y: 1620,
        radius: 92,
      },
    ],
    engineTags: ['timingStop', 'scrubErase'],
    difficulty: 2,
    estimatedSec: 22,
    implemented: true,
    mount: mountCarryBroomTask,
  },
  {
    id: 'cmn_idcard',
    title: '生徒証スワイプ',
    shortLabel: '生徒証認証',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_staff_reader',
        roomId: 'staff',
        roomName: '職員室',
        label: '職員室 受付リーダー',
        x: 1270,
        y: 368,
        radius: 88,
      },
    ],
    engineTags: ['timingStop'],
    difficulty: 1,
    estimatedSec: 7,
    implemented: true,
    mount: mountIdCardSwipeTask,
  },
  {
    id: 'cmn_wires',
    title: '分電盤・配電ワイヤーつなぎ',
    shortLabel: '分電盤配線',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_hall_breaker',
        roomId: 'hall_north',
        roomName: '北廊下',
        label: '北廊下 分電盤',
        x: 1270,
        y: 670,
        radius: 88,
      },
    ],
    engineTags: ['circuitWire'],
    difficulty: 2,
    estimatedSec: 12,
    implemented: true,
    mount: mountSchoolWiresTask,
  },
  // ── 既存基盤接続タスク ──
  {
    id: 'common_chalkboard_wipe',
    title: '黒板の落書き消し',
    shortLabel: '黒板消し',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_2a_board',
        roomId: 'class_2a',
        roomName: '2年A組',
        label: '2-A 黒板前',
        x: 520,
        y: 236,
        radius: 86,
      },
    ],
    engineTags: ['scrubErase'],
    difficulty: 1,
    estimatedSec: 8,
    implemented: true,
    mount: mountScrubEraseEngine,
  },
  {
    id: 'm1_broadcast_wire',
    title: '放送卓の配線修理',
    shortLabel: '放送配線',
    scope: 'map',
    mapId: 'm1',
    isCarry: false,
    startZones: [
      {
        id: 'zone_broadcast_desk',
        roomId: 'broadcast',
        roomName: '放送室',
        label: '放送室 ミキサー卓',
        x: 1020,
        y: 1524,
        radius: 88,
      },
    ],
    engineTags: ['circuitWire'],
    difficulty: 2,
    estimatedSec: 12,
    implemented: true,
    mount: mountCircuitWireEngine,
  },
];

const IMPLEMENTED_IDS = new Set(TASK_REGISTRY.filter((t) => t.implemented).map((t) => t.id));

const COMMON_BLUEPRINT_SLOTS: Array<Omit<TaskBlueprintSlot, 'scope' | 'implemented'>> = [
  { id: 'cmn_carry_prints', title: 'プリント束の回収＆配布', isCarry: true, engineTags: ['dragSnap', 'ruleSort'] },
  { id: 'cmn_carry_firstaid', title: '救急箱の急送', isCarry: true, engineTags: ['dragSnap', 'orderPuzzle'] },
  { id: 'cmn_carry_broom', title: '掃除用具＆バケツ運搬', isCarry: true, engineTags: ['timingStop', 'scrubErase'] },
  { id: 'cmn_idcard', title: '生徒証スワイプ', isCarry: false, engineTags: ['timingStop'] },
  { id: 'cmn_wires', title: '分電盤・配電ワイヤーつなぎ', isCarry: false, engineTags: ['circuitWire'] },
  { id: 'common_book_return', title: '図書カードの仕分け', isCarry: false, engineTags: ['ruleSort'] },
  { id: 'common_journal_order', title: '日誌の並び替え', isCarry: false, engineTags: ['orderPuzzle'] },
  { id: 'common_locker_code', title: '備品庫の番号解除', isCarry: false, engineTags: ['codeDecode'] },
  { id: 'common_bell_timing', title: '予鈴スイッチ調整', isCarry: false, engineTags: ['timingStop'] },
  { id: 'common_chalkboard_wipe', title: '黒板の落書き消し', isCarry: false, engineTags: ['scrubErase'] },
  { id: 'common_chalk_box_carry', title: 'チョーク箱の補充', isCarry: true, engineTags: ['dragSnap'] },
  { id: 'common_tray_balance', title: '給食トレイの配膳', isCarry: true, engineTags: ['balanceHold'] },
  { id: 'common_chime_memory', title: '校歌メロディ確認', isCarry: false, engineTags: ['sequenceMemory'] },
  { id: 'common_radio_wave', title: '非常ラジオ波形同調', isCarry: false, engineTags: ['waveSync'] },
  { id: 'common_marble_maze', title: '鍵置き場の整理', isCarry: false, engineTags: ['tiltPhysics'] },
];

const MAP_TITLES: Record<MapId, string[]> = {
  m1: ['放送卓の配線修理', '理科薬品棚の整列', '図書本の返却運搬', '美術パレットの拭き取り', '保健室温度計の調整', '音楽室チャイム記憶', '職員室印鑑の仕分け', '昇降口傘立ての整理', '中庭ランタン運搬', '体育館タイマー同期'],
  m2: ['渡り廊下灯の点検', '書道墨すり調整', '生物標本ラベル分け', '家庭科ミシン波形', '屋上鍵の暗証解除', '演劇照明フェーダー', '部室ボール箱運搬', '資料室年表パズル', '購買パンの配膳', '風速計の停止調整'],
  m3: ['温室湿度の保持', '土器破片スナップ', '園芸鉢の運搬', '観察記録カード仕分', '散水バルブ調整', '標本ケースの拭き取', '発電機ワイヤー', '方位盤の傾き補正', '種袋の順番整理', '太陽時計コード解読'],
  m4: ['映写機フィルム同期', '暗室トレイ拭き取り', '音響ミキサー記憶', '台本束の運搬', 'スポット配線接続', '座席票の並び替え', 'マイク周波数調整', '幕上げタイミング', '小道具箱の仕分け', '楽屋鍵の暗証入力'],
  m5: ['水質ダイヤル点検', 'ビート板の運搬', '塩素濃度の保持', 'レーン番号整理', '濾過ポンプ配線', '更衣室鏡の拭き取', '計時ストップ調整', '救助具カード仕分', '波紋センサー同調', '点検庫コード解読'],
  m6: ['天文台レンズ拭き', '星座盤のスナップ', '赤道儀ダイヤル', '星図ファイルの運搬', '観測ノート順整理', 'ドーム開閉配線', '電波望遠鏡の波形', 'シャッター停止合', '隕石標本の仕分け', 'ロック解除コード'],
  m7: ['合宿所ストーブ調整', '布団袋の運搬', 'ランプ芯の波形同調', '黒板連絡の拭き取り', '非常灯バッテリー', '班別名簿の仕分け', '消灯ベル記憶確認', '配給パンの傾き運搬', '備品庫の番号解除', '起床タイマー停止'],
};

/** Planned blueprint metadata for 15 common + 10 per map (m1..m7). Strictly excluded from allocation unless implemented. */
export const TASK_BLUEPRINT_CATALOG: TaskBlueprintSlot[] = [
  ...COMMON_BLUEPRINT_SLOTS.map((s) => ({
    ...s,
    scope: 'common' as const,
    implemented: IMPLEMENTED_IDS.has(s.id),
  })),
  ...ALL_MAP_IDS.flatMap((mapId) =>
    MAP_TITLES[mapId].map((title, idx) => {
      const id = idx === 0 && mapId === 'm1' ? 'm1_broadcast_wire' : `${mapId}_task_${idx + 1}`;
      const tags: TaskEngineTag[] = [
        'circuitWire',
        'orderPuzzle',
        'dragSnap',
        'scrubErase',
        'precisionDial',
        'sequenceMemory',
        'ruleSort',
        'timingStop',
        'balanceHold',
        'codeDecode',
      ];
      return {
        id,
        title,
        scope: 'map' as const,
        mapId,
        isCarry: idx === 2 || idx === 8,
        engineTags: [tags[idx % tags.length]],
        implemented: IMPLEMENTED_IDS.has(id),
      };
    })
  ),
];

const REGISTRY_BY_ID = new Map<string, TaskDefinition>(TASK_REGISTRY.map((t) => [t.id, t]));

export function getTaskById(id: string | null | undefined): TaskDefinition | undefined {
  if (!id) return undefined;
  return REGISTRY_BY_ID.get(id);
}

/** Strictly guards allocation so only implemented tasks with valid geometry are eligible. */
export function isTaskAllocatable(def: TaskDefinition | undefined | null): def is TaskDefinition {
  if (!def) return false;
  if (!def.implemented) return false;
  if (typeof def.mount !== 'function') return false;
  if (!Array.isArray(def.startZones) || def.startZones.length === 0) return false;
  if (def.isCarry && (!Array.isArray(def.targetZones) || def.targetZones.length === 0)) return false;
  return true;
}

/** Eligible implemented tasks for a given map (common + map-specific). */
export function getEligibleTasksForMap(
  mapId: MapId,
  registry: TaskDefinition[] = TASK_REGISTRY
): TaskDefinition[] {
  return registry.filter(
    (def) => isTaskAllocatable(def) && (def.scope === 'common' || (def.scope === 'map' && def.mapId === mapId))
  );
}

/** Returns registered implemented tasks matching a debug launcher filter. */
export function getTasksByFilter(
  filter: 'common' | MapId,
  registry: TaskDefinition[] = TASK_REGISTRY
): TaskDefinition[] {
  return registry.filter((def) =>
    filter === 'common' ? def.scope === 'common' : def.scope === 'map' && def.mapId === filter
  );
}

/** Returns blueprint slot counts (implemented / total planned) for UI badges. */
export function getBlueprintCounts(filter: 'common' | MapId): { implemented: number; planned: number } {
  const slots = TASK_BLUEPRINT_CATALOG.filter((slot) =>
    filter === 'common' ? slot.scope === 'common' : slot.scope === 'map' && slot.mapId === filter
  );
  return {
    implemented: slots.filter((s) => s.implemented).length,
    planned: slots.length,
  };
}
