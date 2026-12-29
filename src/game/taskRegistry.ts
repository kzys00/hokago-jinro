import {
  mountCircuitWireEngine,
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
  mountChalkCleanTask,
  mountClockBatteryTask,
  mountLockerTetrisTask,
  mountTrashChuteTask,
  mountWindowLatchTask,
} from './commonTasksC2';
import {
  mountAttendanceFixTask,
  mountDataWaveDownloadTask,
  mountPosterSwapTask,
  mountUmbrellaSortTask,
  mountVendingOrderTask,
} from './commonTasksC3';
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
 * 共通タスク全15種（Batch C-1: 1〜5 / C-2: 6〜10 / C-3: 11〜15）＋基盤接続タスクを収録。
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
  // ── Batch C-2 (6–10 / 15) ──
  {
    id: 'cmn_trash',
    title: 'ゴミシュート排出',
    shortLabel: 'ゴミ排出',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_caf_trash',
        roomId: 'cafeteria',
        roomName: '配膳室',
        label: '配膳室 ゴミシュート',
        x: 2400,
        y: 1740,
        radius: 92,
      },
    ],
    engineTags: ['tiltPhysics', 'balanceHold'],
    difficulty: 1,
    estimatedSec: 12,
    implemented: true,
    mount: mountTrashChuteTask,
  },
  {
    id: 'cmn_chalk',
    title: '多段階黒板消し＆粉受け清掃',
    shortLabel: '黒板清掃',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_2b_board',
        roomId: 'class_2b',
        roomName: '2年B組',
        label: '2-B 黒板',
        x: 2510,
        y: 236,
        radius: 92,
      },
    ],
    engineTags: ['scrubErase', 'dragSnap'],
    difficulty: 2,
    estimatedSec: 16,
    implemented: true,
    mount: mountChalkCleanTask,
  },
  {
    id: 'cmn_window',
    title: '引き違い窓密着＆クレセント錠',
    shortLabel: '窓施錠',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_lib_window',
        roomId: 'library',
        roomName: '図書室',
        label: '図書室 窓際',
        x: 540,
        y: 1152,
        radius: 92,
      },
    ],
    engineTags: ['dragSnap', 'precisionDial'],
    difficulty: 2,
    estimatedSec: 14,
    implemented: true,
    mount: mountWindowLatchTask,
  },
  {
    id: 'cmn_locker',
    title: 'ロッカー用具テトリス収納',
    shortLabel: 'ロッカー収納',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_2b_locker',
        roomId: 'class_2b',
        roomName: '2年B組',
        label: '2-B 用具ロッカー',
        x: 2510,
        y: 468,
        radius: 92,
      },
    ],
    engineTags: ['orderPuzzle', 'dragSnap'],
    difficulty: 2,
    estimatedSec: 18,
    implemented: true,
    mount: mountLockerTetrisTask,
  },
  {
    id: 'cmn_clock',
    title: '壁時計の電池交換＆時刻合わせ',
    shortLabel: '時計調整',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_cy_clock',
        roomId: 'courtyard',
        roomName: '中庭',
        label: '中庭 大時計裏',
        x: 1220,
        y: 960,
        radius: 92,
      },
    ],
    engineTags: ['precisionDial', 'orderPuzzle'],
    difficulty: 3,
    estimatedSec: 22,
    implemented: true,
    mount: mountClockBatteryTask,
  },
  // ── Batch C-3 (11–15 / 15) ──
  {
    id: 'cmn_attendance',
    title: '出席簿＆時間割の誤記3箇所訂正',
    shortLabel: '出席簿訂正',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_staff_attendance',
        roomId: 'staff',
        roomName: '職員室',
        label: '職員室 出席簿台',
        x: 1520,
        y: 185,
        radius: 90,
      },
    ],
    engineTags: ['ruleSort', 'codeDecode'],
    difficulty: 2,
    estimatedSec: 16,
    implemented: true,
    mount: mountAttendanceFixTask,
  },
  {
    id: 'cmn_vending',
    title: '自販機1〜10番号順テスト',
    shortLabel: '自販機点検',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_south_vending',
        roomId: 'hall_south',
        roomName: '南廊下',
        label: '南廊下 自販機',
        x: 1520,
        y: 1330,
        radius: 90,
      },
    ],
    engineTags: ['sequenceMemory', 'orderPuzzle'],
    difficulty: 1,
    estimatedSec: 11,
    implemented: true,
    mount: mountVendingOrderTask,
  },
  {
    id: 'cmn_download',
    title: '校内データ波形転送',
    shortLabel: '波形転送',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_sci_wave',
        roomId: 'science',
        roomName: '理科室',
        label: '理科室 記録端末',
        x: 2628,
        y: 1178,
        radius: 90,
      },
    ],
    engineTags: ['waveSync', 'precisionDial'],
    difficulty: 2,
    estimatedSec: 15,
    implemented: true,
    mount: mountDataWaveDownloadTask,
  },
  {
    id: 'cmn_poster',
    title: '掲示ポスター張り替え＆四隅画鋲',
    shortLabel: 'ポスター替',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_art_poster',
        roomId: 'art',
        roomName: '美術室',
        label: '美術室 掲示板',
        x: 420,
        y: 1546,
        radius: 92,
      },
    ],
    engineTags: ['dragSnap', 'balanceHold'],
    difficulty: 2,
    estimatedSec: 18,
    implemented: true,
    mount: mountPosterSwapTask,
  },
  {
    id: 'cmn_umbrella',
    title: '傘立て整理（分類＆向き揃え）',
    shortLabel: '傘立て整理',
    scope: 'common',
    isCarry: false,
    startZones: [
      {
        id: 'zone_entrance_umbrella',
        roomId: 'entrance',
        roomName: '昇降口',
        label: '昇降口 傘立て',
        x: 1450,
        y: 1500,
        radius: 90,
      },
    ],
    engineTags: ['ruleSort', 'dragSnap'],
    difficulty: 2,
    estimatedSec: 16,
    implemented: true,
    mount: mountUmbrellaSortTask,
  },
  // ── 既存基盤接続タスク ──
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
  { id: 'cmn_trash', title: 'ゴミシュート排出', isCarry: false, engineTags: ['tiltPhysics', 'balanceHold'] },
  { id: 'cmn_chalk', title: '多段階黒板消し＆粉受け清掃', isCarry: false, engineTags: ['scrubErase', 'dragSnap'] },
  { id: 'cmn_window', title: '引き違い窓密着＆クレセント錠', isCarry: false, engineTags: ['dragSnap', 'precisionDial'] },
  { id: 'cmn_locker', title: 'ロッカー用具テトリス収納', isCarry: false, engineTags: ['orderPuzzle', 'dragSnap'] },
  { id: 'cmn_clock', title: '壁時計の電池交換＆時刻合わせ', isCarry: false, engineTags: ['precisionDial', 'orderPuzzle'] },
  { id: 'cmn_attendance', title: '出席簿＆時間割の誤記3箇所訂正', isCarry: false, engineTags: ['ruleSort', 'codeDecode'] },
  { id: 'cmn_vending', title: '自販機1〜10番号順テスト', isCarry: false, engineTags: ['sequenceMemory', 'orderPuzzle'] },
  { id: 'cmn_download', title: '校内データ波形転送', isCarry: false, engineTags: ['waveSync', 'precisionDial'] },
  { id: 'cmn_poster', title: '掲示ポスター張り替え＆四隅画鋲', isCarry: false, engineTags: ['dragSnap', 'balanceHold'] },
  { id: 'cmn_umbrella', title: '傘立て整理（分類＆向き揃え）', isCarry: false, engineTags: ['ruleSort', 'dragSnap'] },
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
