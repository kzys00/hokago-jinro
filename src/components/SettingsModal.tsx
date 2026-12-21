import React, { useState } from 'react';
import { Volume2, VolumeX, LogOut, X, ChevronDown, ChevronRight } from 'lucide-react';
import { ALL_TASKS_CATALOG } from '../game/maps';
import { AssignedTask, CpuDifficulty, ForcedRoleOption, GameSettings, SabotageType, TaskKind } from '../game/types';

export interface DebugActions {
  onForceMeeting: () => void;
  onToggleDayNight: () => void;
  onJumpBreakTo5s: () => void;
  onCompleteOneMyTask: () => void;
  myTasks?: AssignedTask[];
  debugVisualize: boolean;
  onToggleDebugVisualize: () => void;
  onLaunchTaskPreview: (kind: TaskKind) => void;
  onTriggerSabotage: (type: SabotageType) => void;
  onPreviewResult: (winner: 'students' | 'wolves') => void;
  onTestDummyPhoto: () => void;
}

interface Props {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onLeave: () => void;
  debugActions?: DebugActions;
}

export const SettingsModal: React.FC<Props> = ({
  settings,
  onChange,
  onClose,
  onLeave,
  debugActions,
}) => {
  const [debugOpen, setDebugOpen] = useState(false);
  const [selectedTaskKind, setSelectedTaskKind] = useState<TaskKind>(ALL_TASKS_CATALOG[0].kind);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-md hud-panel p-6 text-[#f1efea] anim-pop school-scroll"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">設定</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium">音量</span>
              <button
                type="button"
                onClick={() => onChange({ ...settings, muted: !settings.muted })}
                className="flex items-center gap-1.5 text-xs text-[#f5ce52] cursor-pointer"
              >
                {settings.muted ? <VolumeX className="h-4 w-4 text-[#d4655a]" /> : <Volume2 className="h-4 w-4" />}
                {settings.muted ? 'ミュート中' : `${Math.round(settings.volume * 100)}%`}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => onChange({ ...settings, volume: parseFloat(e.target.value), muted: false })}
              className="w-full accent-[#f5ce52]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium">カメラ感度</span>
              <span className="font-mono-code text-xs text-[#f5ce52]">
                {settings.cameraSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={settings.cameraSensitivity}
              onChange={(e) => onChange({ ...settings, cameraSensitivity: parseFloat(e.target.value) })}
              className="w-full accent-[#6ba38d]"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">CPUの強さ</span>
            <select
              value={settings.cpuDifficulty ?? 'normal'}
              onChange={(e) =>
                onChange({ ...settings, cpuDifficulty: e.target.value as CpuDifficulty })
              }
              className="rounded bg-[#1a2230] border border-white/20 px-2.5 py-1 text-xs text-[#f1efea]"
            >
              <option value="easy">やさしい</option>
              <option value="normal">ふつう</option>
              <option value="hard">手強い</option>
            </select>
          </div>

          <div className="rounded bg-white/5 border border-white/10 p-3 text-xs space-y-1 text-[#f1efea]/80">
            <div className="font-bold text-[#f1efea] mb-1">操作説明</div>
            <div>PC：WASD / 矢印 移動 · クリックでFPS視点 · Esc解除 · V正面確認</div>
            <div>キー：E タスク/復旧 / R 通報 / Q キル / F 妨害・緊急 / C 撮影</div>
            <div>スマホ：左下スティック移動 · 右画面スワイプ視点回転</div>
          </div>

          {/* Collapsible Debug Controls (default CLOSED!) */}
          {debugActions && (
            <div className="rounded border border-white/15 bg-black/22">
              <button
                type="button"
                onClick={() => setDebugOpen((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-[#f5ce52] cursor-pointer hover:bg-white/5"
              >
                <span>デバッグ確認</span>
                {debugOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
              {debugOpen && (
                <div className="px-3 pb-3 pt-1 space-y-2 text-[11px] border-t border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#f1efea]/80">開始時の役職固定</span>
                    <select
                      value={settings.forcedRole ?? 'random'}
                      onChange={(e) =>
                        onChange({
                          ...settings,
                          forcedRole: e.target.value as ForcedRoleOption,
                        })
                      }
                      className="rounded bg-[#1a2230] border border-white/20 px-2 py-1 text-[11px] text-[#f1efea]"
                    >
                      <option value="random">ランダム</option>
                      <option value="student">生徒</option>
                      <option value="saboteur">妨害者</option>
                      <option value="prankster">イタズラ屋</option>
                      <option value="seer">占い師</option>
                      <option value="monitor">指摘者</option>
                      <option value="newspaper">新聞部</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => { debugActions.onForceMeeting(); onClose(); }}
                      className="rounded bg-white/10 hover:bg-white/20 px-2 py-1.5 text-[#f1efea] cursor-pointer"
                    >
                      今すぐ会議を開く
                    </button>
                    <button
                      type="button"
                      onClick={() => { debugActions.onToggleDayNight(); onClose(); }}
                      className="rounded bg-white/10 hover:bg-white/20 px-2 py-1.5 text-[#f1efea] cursor-pointer"
                    >
                      昼 ↔ 夜を即切替
                    </button>
                    <button
                      type="button"
                      data-testid="debug-break-5s"
                      onClick={() => { debugActions.onJumpBreakTo5s(); onClose(); }}
                      className="rounded bg-[#8a7033]/80 hover:bg-[#8a7033] px-2 py-1.5 text-[#f1efea] cursor-pointer"
                    >
                      休み時間残り5秒にする
                    </button>
                    <button
                      type="button"
                      data-testid="debug-toggle-colliders"
                      onClick={() => { debugActions.onToggleDebugVisualize(); onClose(); }}
                      className={`rounded px-2 py-1.5 cursor-pointer ${
                        debugActions.debugVisualize
                          ? 'bg-[#3c8d9e] text-white font-bold'
                          : 'bg-white/10 hover:bg-white/20 text-[#f1efea]'
                      }`}
                    >
                      経路＆コライダー：{debugActions.debugVisualize ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Personal tasks quick inspection + instant complete 1 */}
                  <div className="rounded bg-black/28 border border-white/12 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#f5ce52] font-bold">
                        自分の個人タスク ({debugActions.myTasks?.filter((t) => t.completed).length ?? 0}/{debugActions.myTasks?.length ?? 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => debugActions.onCompleteOneMyTask()}
                        className="rounded bg-[#477b67] hover:bg-[#57947d] px-2 py-0.5 text-[10.5px] cursor-pointer"
                      >
                        1個即完了
                      </button>
                    </div>
                    {debugActions.myTasks && debugActions.myTasks.length > 0 && (
                      <div className="max-h-20 overflow-y-auto space-y-0.5 text-[10.5px] school-scroll">
                        {debugActions.myTasks.map((t) => (
                          <div key={t.spotId} className={t.completed ? 'text-[#6ba38d] line-through' : 'text-[#f1efea]/80'}>
                            ・{t.title}（{t.roomName}）
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* All 35 task mini-games test launcher */}
                  <div className="rounded bg-black/28 border border-white/12 p-2 space-y-1.5">
                    <div className="text-[#f5ce52] font-bold">タスク全35種テストランチャー</div>
                    <div className="flex gap-1.5">
                      <select
                        data-testid="debug-task-select"
                        value={selectedTaskKind}
                        onChange={(e) => setSelectedTaskKind(e.target.value as TaskKind)}
                        className="flex-1 min-w-0 rounded bg-[#1a2230] border border-white/20 px-1.5 py-1 text-[10.5px] text-[#f1efea]"
                      >
                        {ALL_TASKS_CATALOG.map((entry, idx) => (
                          <option key={entry.kind} value={entry.kind}>
                            {idx + 1}. [{entry.mapLabel}] {entry.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        data-testid="debug-launch-task"
                        onClick={() => {
                          debugActions.onLaunchTaskPreview(selectedTaskKind);
                          onClose();
                        }}
                        className="shrink-0 rounded bg-[#f5ce52] text-[#1e252e] font-bold px-2.5 py-1 text-[10.5px] cursor-pointer"
                      >
                        起動
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => { debugActions.onTriggerSabotage('blackout'); onClose(); }}
                      className="rounded bg-[#b84b40]/60 hover:bg-[#b84b40] px-2 py-1 cursor-pointer"
                    >
                      停電テスト
                    </button>
                    <button
                      type="button"
                      onClick={() => { debugActions.onTriggerSabotage('alarm'); onClose(); }}
                      className="rounded bg-[#b84b40]/60 hover:bg-[#b84b40] px-2 py-1 cursor-pointer"
                    >
                      非常ベルテスト
                    </button>
                    <button
                      type="button"
                      onClick={() => { debugActions.onTriggerSabotage('door_lock'); onClose(); }}
                      className="rounded bg-[#b84b40]/60 hover:bg-[#b84b40] px-2 py-1 cursor-pointer"
                    >
                      扉ロックテスト
                    </button>
                    <button
                      type="button"
                      onClick={() => { debugActions.onTriggerSabotage('chalk_fog'); onClose(); }}
                      className="rounded bg-[#b84b40]/60 hover:bg-[#b84b40] px-2 py-1 cursor-pointer"
                    >
                      チョーク粉テスト
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => { debugActions.onPreviewResult('students'); onClose(); }}
                      className="rounded bg-[#477b67]/70 hover:bg-[#477b67] px-2 py-1.5 cursor-pointer"
                    >
                      生徒勝プレビュー
                    </button>
                    <button
                      type="button"
                      onClick={() => { debugActions.onPreviewResult('wolves'); onClose(); }}
                      className="rounded bg-[#8a4540]/75 hover:bg-[#8a4540] px-2 py-1.5 cursor-pointer"
                    >
                      人狼勝プレビュー
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => { debugActions.onTestDummyPhoto(); onClose(); }}
                    className="w-full rounded bg-[#8a7033]/75 hover:bg-[#8a7033] px-2 py-1.5 cursor-pointer"
                  >
                    新聞部ダミー撮影テスト
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onLeave}
            className="w-full flex items-center justify-center gap-2 h-10 rounded bg-[#d4655a] text-white font-bold text-xs hover:bg-[#c2564c] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            退出してタイトルへ
          </button>
        </div>
      </div>
    </div>
  );
};
