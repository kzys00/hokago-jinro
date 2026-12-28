import { TaskEngineTag } from '../types';
import {
  mountCircuitWireEngine,
  mountDragSnapEngine,
  mountPrecisionDialEngine,
  mountScrubEraseEngine,
} from './enginesA';
import {
  mountBalanceHoldEngine,
  mountRuleSortEngine,
  mountSequenceMemoryEngine,
  mountWaveSyncEngine,
} from './enginesB';
import {
  mountCodeDecodeEngine,
  mountOrderPuzzleEngine,
  mountTiltPhysicsEngine,
  mountTimingStopEngine,
} from './enginesC';
import { EngineRegistryMeta } from './types';

export * from './types';
export {
  mountDragSnapEngine,
  mountScrubEraseEngine,
  mountPrecisionDialEngine,
  mountCircuitWireEngine,
  mountBalanceHoldEngine,
  mountWaveSyncEngine,
  mountSequenceMemoryEngine,
  mountRuleSortEngine,
  mountOrderPuzzleEngine,
  mountCodeDecodeEngine,
  mountTimingStopEngine,
  mountTiltPhysicsEngine,
};

/** Central registry of all 12 reusable Pointer-Events + DPR-Canvas core task engines. */
export const TASK_ENGINES: Record<TaskEngineTag, EngineRegistryMeta> = {
  dragSnap: {
    tag: 'dragSnap',
    label: 'スナップ配置',
    description: 'ドラッグ＆回転補正で枠にピタッと収める',
    mount: mountDragSnapEngine,
  },
  scrubErase: {
    tag: 'scrubErase',
    label: '拭き取り消去',
    description: '汚れ密度グリッドをなぞって消去',
    mount: mountScrubEraseEngine,
  },
  precisionDial: {
    tag: 'precisionDial',
    label: '精密ダイヤル',
    description: '回転抵抗と目盛り音で目標値へ合わせる',
    mount: mountPrecisionDialEngine,
  },
  circuitWire: {
    tag: 'circuitWire',
    label: '配線ベジェ',
    description: 'たわむケーブルを同色端子へ接続',
    mount: mountCircuitWireEngine,
  },
  balanceHold: {
    tag: 'balanceHold',
    label: 'バランス保持',
    description: '変動するゾーン内に針をキープ',
    mount: mountBalanceHoldEngine,
  },
  waveSync: {
    tag: 'waveSync',
    label: '波形シンク',
    description: '周波数と振幅を目標サイン波に同期',
    mount: mountWaveSyncEngine,
  },
  sequenceMemory: {
    tag: 'sequenceMemory',
    label: '光音記憶',
    description: '光と音の順番を覚えて再入力',
    mount: mountSequenceMemoryEngine,
  },
  ruleSort: {
    tag: 'ruleSort',
    label: '条件仕分け',
    description: 'カードをルール別の分類箱へドラッグ',
    mount: mountRuleSortEngine,
  },
  orderPuzzle: {
    tag: 'orderPuzzle',
    label: '整列パズル',
    description: '札を入れ替えて昇順・時系列に整列',
    mount: mountOrderPuzzleEngine,
  },
  codeDecode: {
    tag: 'codeDecode',
    label: '暗証コード',
    description: 'メモの手がかりを読んでテンキー入力',
    mount: mountCodeDecodeEngine,
  },
  timingStop: {
    tag: 'timingStop',
    label: 'タイミング停止',
    description: '回転マーカーを黄金ゾーンで停止',
    mount: mountTimingStopEngine,
  },
  tiltPhysics: {
    tag: 'tiltPhysics',
    label: '傾き物理',
    description: '盤面を傾けて転がる玉をゴールへ',
    mount: mountTiltPhysicsEngine,
  },
};

export const CORE_ENGINE_LIST: EngineRegistryMeta[] = Object.values(TASK_ENGINES);
