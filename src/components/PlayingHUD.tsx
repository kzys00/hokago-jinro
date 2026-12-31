import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Camera,
  CheckSquare,
  ClipboardCheck,
  FileWarning,
  Ghost,
  Images,
  Lock,
  MapPin,
  Package,
  Radio,
  Settings,
  Shirt,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  X,
  ZapOff,
} from 'lucide-react';
import {
  MapId,
  PhotoEvidence,
  PlayerTaskProgress,
  RoleId,
  SabotageId,
  SabotageState,
  TaskBarMode,
  VitalsEntry,
} from '../game/types';
import { ALL_MAP_IDS, getBlueprintCounts, getTaskById, getTasksByFilter } from '../game/taskRegistry';
import { roleDisplayName } from '../game/rules';
import { formatMmSs } from '../game/gameLogic';
import { VentDef } from '../game/schoolMap';
import { LiveMinimapTelemetry } from '../game/schoolCanvas';
import { SchoolMinimap } from './SchoolMinimap';

export interface PlayingActionState {
  canKill: boolean;
  killTargetName: string | null;
  killCooldown: number;
  canReport: boolean;
  reportVictimName: string | null;
  canEmergency: boolean;
  emergencyUsesLeft: number;
  emergencyCooldown: number;
  canRepair: boolean;
  repairLabel: string | null;
  canTask: boolean;
  nearestTaskLabel: string | null;
  nearestTaskStage: 'pickup' | 'deliver' | 'main' | null;
  canVent: boolean;
  inVentId: string | null;
  linkedVents: VentDef[];
  sabotageCooldown: number;
  canPhoto: boolean;
  photoCharges: number;
  photoCooldown: number;
  ventCooldown: number;
  ventDwellLeft: number | null;
  commsActive: boolean;
}

interface Props {
  roomName: string;
  localRole: RoleId;
  localAlive: boolean;
  isSolo: boolean;
  muted: boolean;
  isTouchMode: boolean;
  hasMoved: boolean;
  mapExpanded: boolean;
  showRoleBanner: boolean;
  sabotage: SabotageState | null;
  sabotageMenuOpen: boolean;
  taskBarMode: TaskBarMode;
  tasksCompleted: number;
  tasksTotal: number;
  myTasks: PlayerTaskProgress[];
  carryingTaskId: string | null;
  carrySway?: { active: boolean; pct: number; slowed: boolean };
  actions: PlayingActionState;
  latestPhotos: PhotoEvidence[];
  photoToast: PhotoEvidence | null;
  vitalsEntries: VitalsEntry[];
  vitalsOpen: boolean;
  vitalsBattery: number;
  vitalsMaxBattery: number;
  getTelemetry: () => LiveMinimapTelemetry | null;
  onToggleMap: () => void;
  onToggleMute: () => void;
  onOpenCustomizer: () => void;
  onReturnLobby: () => void;
  onKill: () => void;
  onReport: () => void;
  onEmergency: () => void;
  onRepair: () => void;
  onOpenTask: () => void;
  onToggleVent: () => void;
  onJumpVent: (ventId: string) => void;
  onToggleSabotageMenu: () => void;
  onTriggerSabotage: (id: SabotageId, wing?: 'north' | 'mid' | 'south') => void;
  onTakePhoto: () => void;
  onOpenCameraRoll: () => void;
  onInspectPhoto: (photo: PhotoEvidence) => void;
  onToggleVitals: () => void;
  onSwitchSoloRole?: (role: RoleId) => void;
  onDebugCapturePhoto?: () => void;
  onDebugStartMeeting?: () => void;
  onDebugSetMeeting5s?: () => void;
  onDebugLaunchTask?: (taskId: string, stage: 'main' | 'pickup' | 'deliver') => void;
  onDebugTeleportCarry?: (target: 'pickup' | 'deliver', taskId?: string) => void;
  onDebugToggleCarry?: () => void;
}

function roleAccent(role: RoleId): string {
  if (role === 'prankster') return 'text-[#e37d72] border-[#d4655a]/45 bg-[#d4655a]/16';
  if (role === 'newspaper') return 'text-[#87b5df] border-[#5b82a6]/45 bg-[#5b82a6]/16';
  if (role === 'engineer') return 'text-[#f5cf87] border-[#d99b43]/45 bg-[#d99b43]/16';
  if (role === 'scientist') return 'text-[#8ee0d9] border-[#4ea59e]/45 bg-[#4ea59e]/16';
  return 'text-[#89c4ab] border-[#6ba38d]/45 bg-[#6ba38d]/16';
}

interface ActionBtnProps {
  testId: string;
  label: string;
  subLabel?: string;
  hotkey: string;
  icon: React.ReactNode;
  active: boolean;
  cooldown?: number;
  accent: 'red' | 'amber' | 'blue' | 'purple' | 'emerald' | 'slate';
  onClick: () => void;
}

const ACCENT_MAP: Record<ActionBtnProps['accent'], { bg: string; ring: string }> = {
  red: { bg: 'bg-[#b8463c]/92 hover:bg-[#cc5449] text-white', ring: 'border-[#f39e95]/70' },
  amber: { bg: 'bg-[#c98f2e]/92 hover:bg-[#d99d3b] text-[#1a1814]', ring: 'border-[#f7dc84]/75' },
  blue: { bg: 'bg-[#41688d]/92 hover:bg-[#4e78a0] text-white', ring: 'border-[#9ec7ec]/70' },
  purple: { bg: 'bg-[#735584]/92 hover:bg-[#846496] text-white', ring: 'border-[#d6b8e8]/70' },
  emerald: { bg: 'bg-[#497b68]/92 hover:bg-[#578f79] text-white', ring: 'border-[#9cd5bf]/70' },
  slate: { bg: 'bg-[#2a3342]/88 hover:bg-[#364255] text-[#f1efea]', ring: 'border-[#f1efea]/25' },
};

const ActionButton: React.FC<ActionBtnProps> = ({
  testId,
  label,
  subLabel,
  hotkey,
  icon,
  active,
  cooldown = 0,
  accent,
  onClick,
}) => {
  const ready = active && cooldown <= 0;
  const style = ACCENT_MAP[accent];

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={!ready}
      onClick={onClick}
      className={`relative flex h-16 w-16 sm:h-[70px] sm:w-[70px] flex-col items-center justify-center rounded-xl border-2 shadow-xl transition-all ${
        ready
          ? `${style.bg} ${style.ring} cursor-pointer active:scale-95`
          : 'bg-[#171d27]/78 border-[#f1efea]/14 text-[#f1efea]/35 cursor-not-allowed'
      }`}
    >
      <div className="mb-0.5">{icon}</div>
      <div className="text-[11px] font-bold leading-none whitespace-nowrap">{label}</div>
      {subLabel && (
        <div className="mt-0.5 max-w-[60px] truncate text-[9px] leading-none opacity-85">
          {subLabel}
        </div>
      )}
      {cooldown > 0 && (
        <div className="absolute inset-0 flex items-center justify-center rounded-[10px] bg-[#0d121a]/68 font-mono-code text-lg font-bold text-[#f5ce52]">
          {Math.ceil(cooldown)}
        </div>
      )}
      <span className="hidden sm:inline-block absolute -top-2 -left-1.5 rounded bg-[#141a24] border border-[#f1efea]/25 px-1.5 py-0.5 font-mono-code text-[9px] font-bold text-[#f5ce52]">
        {hotkey}
      </span>
    </button>
  );
};

export const PlayingHUD: React.FC<Props> = ({
  roomName,
  localRole,
  localAlive,
  isSolo,
  muted,
  isTouchMode,
  hasMoved,
  mapExpanded,
  showRoleBanner,
  sabotage,
  sabotageMenuOpen,
  taskBarMode,
  tasksCompleted,
  tasksTotal,
  myTasks,
  carryingTaskId,
  carrySway,
  actions,
  latestPhotos,
  photoToast,
  vitalsEntries,
  vitalsOpen,
  vitalsBattery,
  vitalsMaxBattery,
  getTelemetry,
  onToggleMap,
  onToggleMute,
  onOpenCustomizer,
  onReturnLobby,
  onKill,
  onReport,
  onEmergency,
  onRepair,
  onOpenTask,
  onToggleVent,
  onJumpVent,
  onToggleSabotageMenu,
  onTriggerSabotage,
  onTakePhoto,
  onOpenCameraRoll,
  onInspectPhoto,
  onToggleVitals,
  onSwitchSoloRole,
  onDebugCapturePhoto,
  onDebugStartMeeting,
  onDebugSetMeeting5s,
  onDebugLaunchTask,
  onDebugTeleportCarry,
  onDebugToggleCarry,
}) => {
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugTaskFilter, setDebugTaskFilter] = useState<'common' | MapId>('common');
  const [checklistOpen, setChecklistOpen] = useState(true);
  const showTaskBar = taskBarMode === 'always' && tasksTotal > 0;
  const taskPct = tasksTotal > 0 ? Math.min(100, Math.round((tasksCompleted / tasksTotal) * 100)) : 0;
  const filteredDebugTasks = getTasksByFilter(debugTaskFilter);
  const filterCounts = getBlueprintCounts(debugTaskFilter);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* TOP LEFT: Current Room Name + Secret Role Badge + Optional Task Bar */}
      <div className="fixed top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-1.5 sm:gap-2 pointer-events-auto max-w-[218px] sm:max-w-none">
        <div className="glass-panel flex items-center gap-1.5 sm:gap-2 rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 border border-[#f1efea]/18 shadow-lg">
          <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#f5ce52] shrink-0" />
          <div className="min-w-0">
            <div className="text-[9px] sm:text-[10px] leading-none text-[#f1efea]/55">現在地</div>
            <div
              data-testid="current-room-label"
              className="mt-0.5 text-xs sm:text-sm font-bold text-[#f1efea] whitespace-nowrap truncate max-w-[96px] sm:max-w-none"
            >
              {roomName}
            </div>
          </div>
          <div className="mx-0.5 h-5 sm:h-6 w-px bg-[#f1efea]/14 shrink-0" />
          <span
            data-testid="local-role-badge"
            className={`rounded-md border px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap shrink-0 ${roleAccent(localRole)}`}
          >
            {roleDisplayName(localRole)}
          </span>
          {!localAlive && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#9bb4d4]/45 bg-[#2a3f5c]/75 px-1.5 py-0.5 text-[10px] font-bold text-[#d4e4f7] shrink-0">
              <Ghost className="h-3 w-3" />
              幽霊
            </span>
          )}
        </div>

        {/* Task progress bar (only when enabled) */}
        {showTaskBar && !actions.commsActive && (
          <div className="glass-panel-soft rounded-md px-2.5 py-1 sm:px-3 sm:py-1.5 border border-[#f1efea]/12 w-fit">
            <div className="flex items-center justify-between gap-3 text-[9px] sm:text-[10px] text-[#f1efea]/75 mb-1">
              <span>放課後タスク</span>
              <span className="font-mono-code font-bold text-[#89c4ab]">{taskPct}%</span>
            </div>
            <div className="h-1.5 w-32 sm:w-48 overflow-hidden rounded-full bg-[#0e141d]">
              <div
                className="h-full bg-[#6ba38d] transition-all duration-300"
                style={{ width: `${taskPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Active Carry Status Badge */}
        {carryingTaskId && (
          <div className="space-y-1 w-fit">
            <div
              data-testid="carrying-badge"
              className="glass-panel-soft inline-flex items-center gap-1.5 rounded-md border border-[#e68a3e]/60 bg-[#3a2818]/90 px-2.5 py-1 text-[10.5px] font-bold text-[#ffd6a6] w-fit"
            >
              <Package className="h-3.5 w-3.5 text-[#f5ce52]" />
              <span>
                運搬中：{getTaskById(carryingTaskId)?.shortLabel ?? '荷物'}（
                {carrySway?.active && carrySway.slowed ? '衝撃減速中!' : '速度92%'}）
              </span>
            </div>
            {carrySway?.active && (
              <div
                data-testid="reagent-sway-gauge"
                className="glass-panel-soft rounded-md border border-[#f1efea]/16 px-2 py-1 w-48 sm:w-52"
              >
                <div className="flex items-center justify-between text-[9.5px] font-bold mb-1">
                  <span className={carrySway.slowed ? 'text-[#f2958b]' : 'text-[#f5ce52]'}>
                    水平揺れゲージ
                  </span>
                  <span className="font-mono text-[#f1efea]">{carrySway.pct}%</span>
                </div>
                <div className="h-2 w-full rounded-sm bg-[#1f2630]/80 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      carrySway.slowed || carrySway.pct >= 80
                        ? 'bg-[#d4655a]'
                        : carrySway.pct >= 50
                        ? 'bg-[#f5ce52]'
                        : 'bg-[#6ba38d]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, carrySway.pct))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compact Collapsible Personal Task Checklist */}
        {myTasks.length > 0 && !actions.commsActive && (
          <div className="glass-panel-soft rounded-md border border-[#f1efea]/14 w-48 sm:w-56 overflow-hidden">
            <button
              type="button"
              onClick={() => setChecklistOpen((v) => !v)}
              className="flex w-full items-center justify-between px-2.5 py-1.5 text-[10.5px] font-bold text-[#f1efea]/90 hover:bg-white/5 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1">
                <ClipboardCheck className="h-3 w-3 text-[#f5ce52]" />
                今日のタスク ({myTasks.filter((t) => t.stage === 'done').length}/{myTasks.length})
              </span>
              <span className="text-[9.5px] text-[#f1efea]/55">{checklistOpen ? '−' : '＋'}</span>
            </button>
            {checklistOpen && (
              <div className="border-t border-[#f1efea]/10 px-2 py-1.5 space-y-1 text-[10.5px]">
                {myTasks.map((entry) => {
                  const def = getTaskById(entry.taskId);
                  if (!def) return null;
                  const targetLabel =
                    entry.stage === 'carrying'
                      ? def.targetZones?.[0]?.roomName ?? '配達先'
                      : def.startZones[0]?.roomName ?? '';
                  return (
                    <div
                      key={entry.taskId}
                      className={`flex items-center justify-between gap-1.5 rounded px-1.5 py-0.5 ${
                        entry.stage === 'done'
                          ? 'text-[#89c4ab]/75 line-through'
                          : entry.stage === 'carrying'
                          ? 'bg-[#e68a3e]/20 text-[#ffd9ad] font-bold'
                          : 'text-[#f1efea]/90'
                      }`}
                    >
                      <span className="truncate">
                        {entry.isCommon ? '[共] ' : ''}
                        {def.shortLabel}
                      </span>
                      <span className="shrink-0 text-[9.5px] opacity-80">
                        {entry.stage === 'done' ? '完了' : entry.stage === 'carrying' ? `→${targetLabel}` : targetLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Solo-only subtle quick role switcher for effortless testing of all 5 roles */}
        {isSolo && onSwitchSoloRole && (
          <div className="glass-panel-soft flex flex-wrap items-center gap-1 rounded-md px-2 py-1 text-[10px] text-[#f1efea]/65 w-fit">
            <span className="mr-0.5 whitespace-nowrap">試遊:</span>
            {(['student', 'prankster', 'newspaper', 'engineer', 'scientist'] as RoleId[]).map((r) => (
              <button
                key={r}
                type="button"
                data-testid={`solo-role-${r}`}
                onClick={() => onSwitchSoloRole(r)}
                className={`rounded px-1.5 py-0.5 font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  localRole === r
                    ? 'bg-[#f5ce52] text-[#171d27]'
                    : 'hover:bg-[#f1efea]/12 text-[#f1efea]/70'
                }`}
              >
                {r === 'student'
                  ? '生徒'
                  : r === 'prankster'
                  ? 'イタズラ'
                  : r === 'newspaper'
                  ? '新聞'
                  : r === 'engineer'
                  ? '整備'
                  : '保健'}
              </button>
            ))}
          </div>
        )}

        {/* Newspaper quick private evidence memos */}
        {localRole === 'newspaper' && latestPhotos.length > 0 && (
          <button
            type="button"
            onClick={onOpenCameraRoll}
            className="glass-panel-soft rounded-md px-2.5 py-1.5 text-[11px] text-[#87b5df] hover:bg-[#223044] flex items-center gap-1.5 w-fit border border-[#5b82a6]/35 cursor-pointer transition-colors"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>証拠写真 {latestPhotos.length}/3 枚（確認）</span>
          </button>
        )}
      </div>

      {/* TOP CENTER: Active Sabotage Alert Banner */}
      {sabotage && (
        <div
          data-testid="sabotage-banner"
          className={`fixed top-[198px] sm:top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-lg border px-3.5 py-1.5 sm:px-4 sm:py-2 shadow-2xl pointer-events-none max-w-[calc(100vw-24px)] ${
            sabotage.id === 'bell_alarm'
              ? 'bg-[#7d2420]/92 border-[#f39e95]/75 text-white animate-pulse'
              : 'bg-[#2a2314]/92 border-[#f5ce52]/65 text-[#f9e7a2]'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <span className="text-[11px] sm:text-xs font-bold whitespace-nowrap truncate">{sabotage.label}</span>
          {sabotage.remainingSec !== null && (
            <span className="rounded bg-[#0d121a]/60 px-2 py-0.5 font-mono-code text-xs font-bold shrink-0">
              {Math.max(0, Math.ceil(sabotage.remainingSec))}s
            </span>
          )}
        </div>
      )}

      {/* TOP RIGHT: Utility Controls + Compact Expandable Minimap */}
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 flex flex-col items-end gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenCustomizer}
            aria-label="着替え"
            className="glass-panel h-9 w-9 sm:h-10 sm:w-auto sm:px-3 rounded-md flex items-center justify-center gap-1.5 text-xs font-bold text-[#f1efea] hover:bg-[#222c3f] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Shirt className="h-3.5 w-3.5 text-[#f5ce52]" />
            <span className="hidden sm:inline">着替え</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'サウンドオン' : 'ミュート'}
            className="glass-panel h-9 w-9 sm:h-10 sm:w-10 rounded-md flex items-center justify-center text-[#f1efea] hover:bg-[#222c3f] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#d4655a]" /> : <Volume2 className="h-4 w-4 text-[#f5ce52]" />}
          </button>

          <button
            type="button"
            data-testid="btn-settings-debug"
            onClick={() => setDebugOpen((v) => !v)}
            aria-label="設定・デバッグ確認"
            className={`glass-panel h-9 w-9 sm:h-10 sm:w-10 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              debugOpen ? 'bg-[#364459] text-[#f5ce52]' : 'text-[#f1efea] hover:bg-[#222c3f]'
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-testid="btn-return-lobby"
            onClick={onReturnLobby}
            aria-label="ロビーへ戻る"
            className="glass-panel h-9 w-9 sm:h-10 sm:w-auto sm:px-3 rounded-md flex items-center justify-center gap-1.5 text-xs font-bold text-[#f1efea] hover:bg-[#d4655a]/80 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ロビー</span>
          </button>
        </div>

        {/* Collapsible Debug Verification Panel */}
        {debugOpen && (
          <div
            data-testid="debug-panel"
            className="pointer-events-auto w-72 max-h-[72vh] overflow-y-auto rounded-lg border border-[#f5ce52]/35 bg-[#151c28]/95 p-2.5 text-[#f1efea] shadow-2xl backdrop-blur-md"
          >
            <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1 text-[11px] font-bold text-[#f5ce52]">
              <span>デバッグ確認</span>
              <button
                type="button"
                onClick={() => setDebugOpen(false)}
                className="text-[10px] text-[#f1efea]/60 hover:text-white cursor-pointer"
              >
                閉じる
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {onDebugCapturePhoto && (
                <button
                  type="button"
                  data-testid="debug-capture-photo"
                  onClick={() => {
                    onDebugCapturePhoto();
                    setDebugOpen(false);
                  }}
                  className="rounded-md bg-[#2a3f57] hover:bg-[#3a5778] px-2.5 py-1.5 text-left text-[11px] font-bold text-[#dcebfa] cursor-pointer"
                >
                  新聞部ダミー撮影テスト
                </button>
              )}
              {onDebugStartMeeting && (
                <button
                  type="button"
                  data-testid="debug-start-meeting"
                  onClick={() => {
                    onDebugStartMeeting();
                    setDebugOpen(false);
                  }}
                  className="rounded-md bg-[#5e4722] hover:bg-[#785a2a] px-2.5 py-1.5 text-left text-[11px] font-bold text-[#fce9a4] cursor-pointer"
                >
                  会議テスト（討論→投票）
                </button>
              )}
              {onDebugSetMeeting5s && (
                <button
                  type="button"
                  data-testid="debug-meeting-5s"
                  onClick={onDebugSetMeeting5s}
                  className="rounded-md bg-[#4c2e2c] hover:bg-[#663d3a] px-2.5 py-1.5 text-left text-[11px] font-bold text-[#f6cbc6] cursor-pointer"
                >
                  残時間を5秒にする（会議中）
                </button>
              )}

              {/* Carry Mechanics Quick Debug Controls */}
              {(onDebugTeleportCarry || onDebugToggleCarry) && (
                <div className="mt-1 border-t border-white/10 pt-1.5">
                  <div className="mb-1 text-[10px] font-bold text-[#f5ce52]">運搬タスク検証</div>
                  <div className="grid grid-cols-3 gap-1">
                    {onDebugTeleportCarry && (
                      <button
                        type="button"
                        data-testid="debug-tp-pickup"
                        onClick={() => {
                          onDebugTeleportCarry('pickup');
                          setDebugOpen(false);
                        }}
                        className="rounded bg-[#283b33] hover:bg-[#375247] py-1 text-[10px] font-bold text-[#e6dfd3] cursor-pointer"
                      >
                        受取へ飛ぶ
                      </button>
                    )}
                    {onDebugTeleportCarry && (
                      <button
                        type="button"
                        data-testid="debug-tp-deliver"
                        onClick={() => {
                          onDebugTeleportCarry('deliver');
                          setDebugOpen(false);
                        }}
                        className="rounded bg-[#4c341f] hover:bg-[#69482a] py-1 text-[10px] font-bold text-[#ffd9ad] cursor-pointer"
                      >
                        配達へ飛ぶ
                      </button>
                    )}
                    {onDebugToggleCarry && (
                      <button
                        type="button"
                        data-testid="debug-toggle-carry"
                        onClick={onDebugToggleCarry}
                        className={`rounded py-1 text-[10px] font-bold cursor-pointer ${
                          carryingTaskId
                            ? 'bg-[#e68a3e] text-[#1d1610]'
                            : 'bg-[#2a3342] hover:bg-[#3a475c] text-[#f1efea]'
                        }`}
                      >
                        {carryingTaskId ? '手持ちOFF' : '手持ちON'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Category-filtered Task Test Launcher */}
              {onDebugLaunchTask && (
                <div className="mt-1 border-t border-white/10 pt-1.5">
                  <div className="mb-1 flex items-center justify-between text-[10px]">
                    <span className="font-bold text-[#f5ce52]">タスクテスト起動</span>
                    <span className="font-mono-code text-[#f1efea]/60">
                      実装 {filterCounts.implemented}/{filterCounts.planned}
                    </span>
                  </div>
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {(['common', ...ALL_MAP_IDS] as Array<'common' | MapId>).map((f) => (
                      <button
                        key={f}
                        type="button"
                        data-testid={`debug-task-filter-${f}`}
                        onClick={() => setDebugTaskFilter(f)}
                        className={`rounded px-1.5 py-0.5 font-mono-code text-[9.5px] font-bold cursor-pointer ${
                          debugTaskFilter === f
                            ? 'bg-[#f5ce52] text-[#171d27]'
                            : 'bg-[#232b38] text-[#f1efea]/75 hover:bg-[#313d4f]'
                        }`}
                      >
                        {f === 'common' ? '共通' : f.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  {filteredDebugTasks.length === 0 ? (
                    <div className="rounded bg-[#1e2633] px-2 py-1.5 text-[10px] text-[#f1efea]/55">
                      この枠の個別タスクは次バッチで追加予定（割当ガード有効）
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1 max-h-48 overflow-y-auto pr-0.5">
                      {filteredDebugTasks.map((t) =>
                        t.isCarry ? (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-1 rounded bg-[#23322c] px-2 py-1 text-[10px] font-bold text-[#e6dfd3]"
                          >
                            <span className="truncate">{t.shortLabel}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                data-testid={`debug-launch-task-${t.id}-pickup`}
                                onClick={() => {
                                  onDebugLaunchTask(t.id, 'pickup');
                                  setDebugOpen(false);
                                }}
                                className="rounded bg-[#345448] hover:bg-[#467262] px-1.5 py-0.5 text-[9.5px] font-bold text-[#f5ce52] cursor-pointer"
                              >
                                受取
                              </button>
                              <button
                                type="button"
                                data-testid={`debug-launch-task-${t.id}-deliver`}
                                onClick={() => {
                                  onDebugLaunchTask(t.id, 'deliver');
                                  setDebugOpen(false);
                                }}
                                className="rounded bg-[#5c3e24] hover:bg-[#7d5532] px-1.5 py-0.5 text-[9.5px] font-bold text-[#ffd9ad] cursor-pointer"
                              >
                                配達
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            key={t.id}
                            type="button"
                            data-testid={`debug-launch-task-${t.id}`}
                            onClick={() => {
                              onDebugLaunchTask(t.id, 'main');
                              setDebugOpen(false);
                            }}
                            className="flex items-center justify-between rounded bg-[#23322c] hover:bg-[#324a41] px-2 py-1 text-left text-[10.5px] font-bold text-[#e6dfd3] cursor-pointer"
                          >
                            <span className="truncate">{t.title}</span>
                            <span className="ml-1 shrink-0 font-mono-code text-[9px] text-[#f5ce52]">
                              {t.engineTags[0]}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <SchoolMinimap
          expanded={mapExpanded}
          onToggleExpand={onToggleMap}
          getTelemetry={getTelemetry}
          currentRoomName={roomName}
        />
      </div>

      {/* Brief atmospheric entry role reveal banner (auto-fades) */}
      {showRoleBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none anim-enter">
          <div className="glass-panel rounded-xl px-6 py-3 text-center border border-[#f5ce52]/40 shadow-2xl">
            <div className="text-[10px] tracking-[0.2em] text-[#f1efea]/65 uppercase">
              AFTER SCHOOL · 放課後開始
            </div>
            <div className="mt-1 font-hand text-xl font-bold text-[#f5ce52]">
              あなたは「{roleDisplayName(localRole)}」です
            </div>
          </div>
        </div>
      )}

      {/* Ghost mode floating hint */}
      {!localAlive && !mapExpanded && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 glass-panel rounded-lg px-4 py-2 text-xs text-[#d4e4f7] border border-[#9bb4d4]/35 flex items-center gap-2 pointer-events-none">
          <Ghost className="h-4 w-4 text-[#9bb4d4]" />
          <span>幽霊モード — 壁をすり抜けて観戦中（生存者には見えません）</span>
        </div>
      )}

      {/* Inside-Vent Quick Jump Selector (Prankster) */}
      {localAlive && actions.inVentId && (
        <div className="fixed bottom-28 right-4 sm:right-6 z-30 pointer-events-auto glass-panel rounded-xl p-3 border border-[#e37d72]/50 shadow-2xl anim-pop">
          <div className="text-[11px] font-bold text-[#e37d72] mb-2 flex items-center gap-1.5">
            <Wind className="h-3.5 w-3.5" />
            校内抜け道 — 移動先を選択
          </div>
          <div className="flex flex-col gap-1.5">
            {actions.linkedVents.map((v) => (
              <button
                key={v.id}
                type="button"
                data-testid={`vent-jump-${v.id}`}
                onClick={() => onJumpVent(v.id)}
                className="rounded-md bg-[#2a3342] hover:bg-[#d4655a] px-3 py-1.5 text-left text-xs font-bold text-[#f1efea] transition-colors cursor-pointer whitespace-nowrap"
              >
                → {v.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleVent}
              className="mt-1 rounded-md border border-[#f1efea]/20 px-3 py-1 text-[11px] text-[#f1efea]/75 hover:bg-[#f1efea]/10 cursor-pointer"
            >
              外に出る (V)
            </button>
          </div>
        </div>
      )}

      {/* Sabotage Picker Popover (Prankster) */}
      {localAlive && localRole === 'prankster' && sabotageMenuOpen && (
        <div
          data-testid="sabotage-menu"
          className="fixed bottom-28 right-4 sm:right-6 z-30 pointer-events-auto glass-panel rounded-xl p-3 border border-[#f5ce52]/40 shadow-2xl w-64 anim-pop"
        >
          <div className="text-[11px] font-bold text-[#f5ce52] mb-2 flex items-center justify-between">
            <span>妨害工作（サボタージュ）</span>
            <button
              type="button"
              onClick={onToggleSabotageMenu}
              className="text-[10px] text-[#f1efea]/60 hover:text-white cursor-pointer"
            >
              閉じる
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              data-testid="sab-btn-blackout"
              disabled={actions.sabotageCooldown > 0 || Boolean(sabotage)}
              onClick={() => onTriggerSabotage('blackout')}
              className="flex items-center gap-2 rounded-md bg-[#232b38] hover:bg-[#c98f2e] hover:text-[#171d27] disabled:opacity-40 px-3 py-2 text-xs font-bold text-[#f1efea] transition-colors cursor-pointer"
            >
              <ZapOff className="h-3.5 w-3.5 shrink-0" />
              <span>停電（視界大幅低下）</span>
            </button>
            <button
              type="button"
              data-testid="sab-btn-bell_alarm"
              disabled={actions.sabotageCooldown > 0 || Boolean(sabotage)}
              onClick={() => onTriggerSabotage('bell_alarm')}
              className="flex items-center gap-2 rounded-md bg-[#232b38] hover:bg-[#d4655a] disabled:opacity-40 px-3 py-2 text-xs font-bold text-[#f1efea] transition-colors cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span>非常ベル暴走（40秒制限）</span>
            </button>
            <button
              type="button"
              data-testid="sab-btn-comms"
              disabled={actions.sabotageCooldown > 0 || Boolean(sabotage)}
              onClick={() => onTriggerSabotage('comms')}
              className="flex items-center gap-2 rounded-md bg-[#232b38] hover:bg-[#5b82a6] disabled:opacity-40 px-3 py-2 text-xs font-bold text-[#f1efea] transition-colors cursor-pointer"
            >
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span>放送妨害（情報・能力停止）</span>
            </button>
            <div className="pt-1 border-t border-[#f1efea]/10">
              <div className="text-[10px] text-[#f1efea]/55 mb-1 flex items-center gap-1">
                <Lock className="h-3 w-3" />
                教室ロック（10秒封鎖）
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['north', '北校舎'],
                    ['mid', '中央棟'],
                    ['south', '南校舎'],
                  ] as const
                ).map(([wing, lbl]) => (
                  <button
                    key={wing}
                    type="button"
                    disabled={actions.sabotageCooldown > 0 || Boolean(sabotage)}
                    onClick={() => onTriggerSabotage('door_lock', wing)}
                    className="rounded bg-[#232b38] hover:bg-[#8e739b] disabled:opacity-40 py-1.5 text-[10px] font-bold text-[#f1efea] cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM RIGHT: Tactile Role Action Deck */}
      {localAlive && !mapExpanded && (
        <div className="fixed bottom-5 right-4 sm:right-6 z-20 flex flex-wrap items-end justify-end gap-2.5 pointer-events-auto">
          {/* Repair Sabotage Panel OR Task USE OR Emergency Bell */}
          {actions.canRepair ? (
            <ActionButton
              testId="btn-repair"
              label="修理"
              subLabel={actions.repairLabel ?? undefined}
              hotkey="E"
              icon={<Wrench className="h-5 w-5" />}
              active
              accent="amber"
              onClick={onRepair}
            />
          ) : actions.canTask ? (
            <ActionButton
              testId="btn-task-use"
              label={actions.nearestTaskStage === 'deliver' ? '配達' : actions.nearestTaskStage === 'pickup' ? '受取' : 'タスク'}
              subLabel={actions.nearestTaskLabel ?? undefined}
              hotkey="E"
              icon={<CheckSquare className="h-5 w-5" />}
              active
              accent={actions.nearestTaskStage === 'deliver' ? 'amber' : 'emerald'}
              onClick={onOpenTask}
            />
          ) : (
            <ActionButton
              testId="btn-emergency"
              label="緊急会議"
              subLabel={`残${actions.emergencyUsesLeft}`}
              hotkey="E"
              icon={<Bell className="h-5 w-5" />}
              active={actions.canEmergency}
              cooldown={actions.canEmergency ? actions.emergencyCooldown : 0}
              accent="amber"
              onClick={onEmergency}
            />
          )}

          {/* Report Reflection-sheet Body */}
          <ActionButton
            testId="btn-report"
            label="通報"
            subLabel={actions.reportVictimName ?? undefined}
            hotkey="R"
            icon={<FileWarning className="h-5 w-5" />}
            active={actions.canReport}
            accent="red"
            onClick={onReport}
          />

          {/* Newspaper Camera + Camera Roll badge */}
          {localRole === 'newspaper' && (
            <div className="flex items-end gap-1.5">
              <button
                type="button"
                data-testid="btn-camera-roll"
                onClick={onOpenCameraRoll}
                className="relative flex h-12 w-12 flex-col items-center justify-center rounded-xl border border-[#87b5df]/45 bg-[#1b2738]/92 text-[#cde2f7] shadow-lg transition hover:bg-[#273952] cursor-pointer"
                title="カメラロールを開く"
              >
                <Images className="h-4 w-4" />
                <span className="mt-0.5 font-mono-code text-[10px] font-bold text-[#f5ce52]">
                  {latestPhotos.length}/3
                </span>
              </button>
              <ActionButton
                testId="btn-photo"
                label="撮影"
                subLabel={actions.commsActive ? '妨害中' : `残${actions.photoCharges}`}
                hotkey="C"
                icon={<Camera className="h-5 w-5" />}
                active={actions.canPhoto && !actions.commsActive}
                cooldown={actions.photoCooldown}
                accent="blue"
                onClick={onTakePhoto}
              />
            </div>
          )}

          {/* Scientist Portable Vitals Monitor */}
          {localRole === 'scientist' && (
            <ActionButton
              testId="btn-vitals"
              label={vitalsOpen ? '閉じる' : 'バイタル'}
              subLabel={
                actions.commsActive
                  ? '妨害中'
                  : `残${Math.ceil(vitalsBattery)}s`
              }
              hotkey="F"
              icon={<Activity className="h-5 w-5" />}
              active={vitalsOpen || (!actions.commsActive && vitalsBattery > 0)}
              accent="blue"
              onClick={onToggleVitals}
            />
          )}

          {/* Engineer Vent Access (with cooldown + dwell limit) */}
          {localRole === 'engineer' && (
            <ActionButton
              testId="btn-vent"
              label={actions.inVentId ? '脱出' : '抜け道'}
              subLabel={
                actions.inVentId && actions.ventDwellLeft !== null
                  ? `残${Math.ceil(actions.ventDwellLeft)}s`
                  : undefined
              }
              hotkey="V"
              icon={<Wind className="h-5 w-5" />}
              active={actions.canVent || Boolean(actions.inVentId)}
              cooldown={actions.inVentId ? 0 : actions.ventCooldown}
              accent="amber"
              onClick={onToggleVent}
            />
          )}

          {/* Prankster Kit: Sabotage + Vent + Prank Trap */}
          {localRole === 'prankster' && (
            <>
              <ActionButton
                testId="btn-sabotage"
                label="妨害"
                subLabel={sabotage ? '発動中' : '選択'}
                hotkey="B"
                icon={<AlertTriangle className="h-5 w-5" />}
                active={!sabotage}
                cooldown={actions.sabotageCooldown}
                accent="slate"
                onClick={onToggleSabotageMenu}
              />
              <ActionButton
                testId="btn-vent"
                label={actions.inVentId ? '脱出' : '抜け道'}
                hotkey="V"
                icon={<Wind className="h-5 w-5" />}
                active={actions.canVent || Boolean(actions.inVentId)}
                accent="emerald"
                onClick={onToggleVent}
              />
              <ActionButton
                testId="btn-kill"
                label="イタズラ"
                subLabel={actions.killTargetName ?? 'トラップ'}
                hotkey="Q"
                icon={<FileWarning className="h-5 w-5" />}
                active={actions.canKill}
                cooldown={actions.killCooldown}
                accent="red"
                onClick={onKill}
              />
            </>
          )}
        </div>
      )}

      {/* Portable Vitals Roster Drawer (Scientist) */}
      {localRole === 'scientist' && vitalsOpen && localAlive && (
        <div
          data-testid="vitals-panel"
          className="fixed bottom-28 right-4 sm:right-6 z-30 pointer-events-auto w-[280px] sm:w-[320px] rounded-xl border border-[#4ea59e]/50 bg-[#142026]/94 p-3 text-[#f1efea] shadow-[0_18px_46px_rgba(0,0,0,0.62)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#f1efea]/14">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#8ee0d9]">
              <Activity className="h-4 w-4" />
              <span>保健室バイタル端末</span>
            </div>
            <button
              type="button"
              onClick={onToggleVitals}
              aria-label="バイタル端末を閉じる"
              className="p-0.5 rounded hover:bg-white/10 text-[#f1efea]/70 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 mb-2.5 flex items-center gap-2 text-[10px]">
            <span className="text-[#f1efea]/70">電池</span>
            <div className="flex-1 h-2 rounded-full bg-black/40 overflow-hidden border border-white/10">
              <div
                className={`h-full transition-all ${
                  vitalsBattery <= 4 ? 'bg-[#d4655a]' : 'bg-[#6ba38d]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, (vitalsBattery / Math.max(1, vitalsMaxBattery)) * 100))}%` }}
              />
            </div>
            <span className="font-mono-code font-bold text-[#8ee0d9] w-8 text-right">
              {Math.ceil(vitalsBattery)}s
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5 school-scroll">
            {vitalsEntries.map((entry) => (
              <div
                key={entry.id}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                  entry.status === 'ok'
                    ? 'border-[#6ba38d]/35 bg-[#1b2e2c]/80'
                    : entry.status === 'trapped'
                    ? 'border-[#d4655a]/55 bg-[#3a1f1e]/85'
                    : 'border-white/10 bg-[#1a2029]/60 opacity-60'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/50"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="truncate flex-1 font-semibold">{entry.name}</span>
                <span
                  className={`font-mono-code font-bold text-[9px] shrink-0 ${
                    entry.status === 'ok'
                      ? 'text-[#89c4ab]'
                      : entry.status === 'trapped'
                      ? 'text-[#f39e95]'
                      : 'text-[#f1efea]/55'
                  }`}
                >
                  {entry.status === 'ok' ? 'OK' : entry.status === 'trapped' ? '罠!' : '退場'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subtle desktop key hint */}
      {!isTouchMode && !hasMoved && !mapExpanded && localAlive && (
        <div className="hidden md:flex fixed bottom-6 left-6 glass-panel-soft rounded-md px-3.5 py-2 text-[11px] text-[#f1efea]/75 items-center gap-2 pointer-events-none">
          <span className="font-mono-code font-bold text-[#f5ce52]">WASD</span>
          <span>移動</span>
          <span className="opacity-35">·</span>
          <span className="font-mono-code font-bold text-[#f5ce52]">R</span>
          <span>通報</span>
          <span className="opacity-35">·</span>
          <span className="font-mono-code font-bold text-[#f5ce52]">E</span>
          <span>会議/修理</span>
          <span className="opacity-35">·</span>
          <span className="font-mono-code font-bold text-[#f5ce52]">M</span>
          <span>地図</span>
        </div>
      )}

      {/* Instant Polaroid capture toast (bottom-right, ~2.5s, click to zoom immediately!) */}
      {photoToast && (
        <button
          type="button"
          data-testid="photo-toast"
          onClick={() => onInspectPhoto(photoToast)}
          className="fixed bottom-28 right-4 sm:bottom-28 sm:right-6 z-40 pointer-events-auto flex w-48 flex-col rounded-md border border-[#d8cbb8] bg-[#f7f3ea] p-1.5 text-left text-[#2b2621] shadow-[0_14px_38px_rgba(0,0,0,0.55)] transition hover:scale-[1.03] anim-pop cursor-pointer"
        >
          <div className="aspect-[16/9] w-full overflow-hidden rounded-[2px] bg-[#141720]">
            <img
              src={photoToast.dataUrl}
              alt="撮影した証拠写真"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="mt-1 flex items-center justify-between px-0.5 text-[10px] font-bold">
            <span className="truncate">{photoToast.roomName}</span>
            <span className="font-mono-code text-[#5b5248]">{formatMmSs(photoToast.elapsedSec)}</span>
          </div>
          <div className="px-0.5 text-[9px] text-[#5b82a6] font-bold">
            タップして拡大確認
          </div>
        </button>
      )}
    </div>
  );
};
