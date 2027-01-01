import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  LogOut,
  Map as MapIcon,
  MessageSquare,
  Send,
  Shirt,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { SoundControl } from './SoundControl';
import {
  ChatMessage,
  CpuDifficulty,
  KillRangeId,
  LobbyRules,
  MapId,
  PlayerState,
  TaskBarMode,
} from '../game/types';
import {
  DISCUSSION_TIME_PRESETS,
  MAP_LABELS,
  cpuDifficultyLabel,
  killRangeLabel,
  maxPrankstersForPlayers,
  maxSpecialRoleForPlayers,
  sanitizeRules,
  taskBarModeLabel,
  validateRules,
} from '../game/rules';

interface Props {
  roomCode: string;
  isHost: boolean;
  isSolo: boolean;
  muted: boolean;
  rules: LobbyRules;
  players: PlayerState[];
  chat: ChatMessage[];
  countdown: number | null;
  editingBoard: boolean;
  customizerOpen: boolean;
  isTouchMode: boolean;
  hasMoved: boolean;
  onToggleMute: () => void;
  onToggleEditBoard: (open: boolean) => void;
  onOpenCustomizer: () => void;
  onUpdateRules: (next: LobbyRules) => void;
  onStartCountdown: () => void;
  onCancelCountdown: () => void;
  onQuickEnterSchool?: () => void;
  onAddCpu?: (count?: number) => void;
  onRemoveCpu?: () => void;
  onSendChat: (text: string) => void;
  onLeave: () => void;
}

const StepperRow: React.FC<{
  label: string;
  valueText: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
  hint?: string;
}> = ({ label, valueText, onDec, onInc, decDisabled, incDisabled, hint }) => (
  <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[#f1efea]/10">
    <div className="min-w-0">
      <span className="text-[13px] text-[#f1efea]/90">{label}</span>
      {hint && <span className="ml-2 text-[10.5px] text-[#f5ce52]/80">{hint}</span>}
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        disabled={decDisabled}
        onClick={onDec}
        aria-label={`${label}を減らす`}
        className="h-7 w-7 rounded border border-[#f1efea]/30 text-[#f1efea] hover:bg-white/10 disabled:opacity-30 cursor-pointer flex items-center justify-center"
      >
        −
      </button>
      <span className="min-w-[54px] text-center font-mono-code text-sm font-semibold chalk-selected tabular-nums">
        {valueText}
      </span>
      <button
        type="button"
        disabled={incDisabled}
        onClick={onInc}
        aria-label={`${label}を増やす`}
        className="h-7 w-7 rounded border border-[#f1efea]/30 text-[#f1efea] hover:bg-white/10 disabled:opacity-30 cursor-pointer flex items-center justify-center"
      >
        ＋
      </button>
    </div>
  </div>
);

export const LobbyHUD: React.FC<Props> = ({
  roomCode,
  isHost,
  isSolo,
  muted,
  rules,
  players,
  chat,
  countdown,
  editingBoard,
  customizerOpen,
  isTouchMode,
  hasMoved,
  onToggleMute,
  onToggleEditBoard,
  onOpenCustomizer,
  onUpdateRules,
  onStartCountdown,
  onCancelCountdown,
  onQuickEnterSchool,
  onAddCpu,
  onRemoveCpu,
  onSendChat,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const t = chatText.trim();
    if (!t) return;
    onSendChat(t);
    setChatText('');
  };

  const patchRules = (patch: Partial<LobbyRules>) => {
    onUpdateRules(sanitizeRules({ ...rules, ...patch }));
  };

  const validation = validateRules(rules);
  const maxPrank = maxPrankstersForPlayers(rules.maxPlayers);
  const maxSpec = maxSpecialRoleForPlayers(rules.maxPlayers);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* TOP RIGHT: Room code (STRICTLY HIDDEN in solo mode!) + Sound + Leave */}
      <div className="fixed top-4 right-4 flex items-center gap-2 pointer-events-auto">
        {!isSolo && (
          <button
            type="button"
            data-testid="room-code-copy"
            onClick={handleCopy}
            aria-label="ルームコードをコピー"
            className="glass-panel flex items-center gap-2 h-10 px-3.5 rounded-md text-[#f1efea] hover:bg-[#222c3f] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="text-[11px] text-[#f1efea]/65">CODE</span>
            <span className="font-mono-code text-sm font-semibold text-[#f5ce52]">{roomCode}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#6ba38d]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#f1efea]/70" />
            )}
          </button>
        )}

        <SoundControl compact onMutedChange={(m) => { if (m !== muted) onToggleMute(); }} />

        <button
          type="button"
          data-testid="btn-leave-lobby"
          onClick={onLeave}
          className="glass-panel flex items-center gap-1.5 h-10 px-3.5 rounded-md text-xs font-bold text-[#f1efea] hover:bg-[#d4655a]/85 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          退出
        </button>
      </div>

      {/* TOP LEFT: Compact Participants (up to 20) + Collapsible Chat */}
      <div className="fixed top-4 left-4 w-[calc(100vw-168px)] sm:w-72 max-w-72 flex flex-col gap-2 pointer-events-auto">
        <div className="glass-panel rounded-md px-2.5 sm:px-3 py-2 sm:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] mb-1">
            <span className="font-bold text-[#f1efea] tabular-nums whitespace-nowrap">
              参加者 {players.length} / {rules.maxPlayers}
            </span>
            <span className="text-[10px] sm:text-[11px] text-[#f5ce52] whitespace-nowrap">
              {isSolo ? 'ソロ・AI自動補完' : 'オンライン'}
            </span>
          </div>
          <div className="max-h-14 sm:max-h-20 overflow-y-auto school-scroll flex flex-wrap gap-x-2 gap-y-1 text-[10.5px] sm:text-[11px] text-[#f1efea]/90">
            {players.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span
                  className="inline-block h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: p.appearance.color }}
                />
                <span className="max-w-[70px] sm:max-w-[78px] truncate">{p.name}</span>
                {p.isBot && (
                  <span className="rounded bg-[#6ba38d]/28 px-1 text-[9px] font-bold leading-tight text-[#b7e4cf]">
                    AI
                  </span>
                )}
                {p.isHost && <Crown className="h-3 w-3 text-[#f5ce52]" />}
              </span>
            ))}
          </div>
          {!isSolo && isHost && onAddCpu && onRemoveCpu && (() => {
            const botCount = players.filter((p) => p.isBot).length;
            const remaining = Math.max(0, rules.maxPlayers - players.length);
            return (
              <div className="mt-2 pt-1.5 border-t border-[#f1efea]/12 flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="btn-add-cpu"
                  disabled={remaining <= 0}
                  onClick={() => onAddCpu(1)}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#6ba38d]/25 hover:bg-[#6ba38d]/40 border border-[#6ba38d]/50 px-2 py-1 text-[10.5px] font-bold text-[#e6f7ef] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="h-3 w-3" />
                  +CPU
                </button>
                <button
                  type="button"
                  data-testid="btn-fill-cpu"
                  disabled={remaining <= 0}
                  onClick={() => onAddCpu(remaining)}
                  className="inline-flex items-center justify-center rounded bg-[#f5ce52]/20 hover:bg-[#f5ce52]/35 border border-[#f5ce52]/45 px-2 py-1 text-[10.5px] font-bold text-[#f5ce52] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
                >
                  満員
                </button>
                <button
                  type="button"
                  data-testid="btn-remove-cpu"
                  disabled={botCount <= 0}
                  onClick={onRemoveCpu}
                  className="inline-flex items-center justify-center gap-0.5 rounded bg-white/8 hover:bg-[#d4655a]/35 border border-[#f1efea]/20 px-2 py-1 text-[10.5px] font-bold text-[#f1efea]/90 disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserMinus className="h-3 w-3" />
                  -CPU
                </button>
              </div>
            );
          })()}
        </div>

        <div className="glass-panel rounded-md overflow-hidden">
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-[#f1efea] hover:bg-white/5 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-[#6ba38d]" />
              ロビーチャット
            </span>
            {chatOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {chatOpen && (
            <div className="border-t border-[#f1efea]/12">
              <div className="h-36 overflow-y-auto px-3 py-2 space-y-1.5 school-scroll text-xs">
                {chat.slice(-30).map((m) => (
                  <div
                    key={m.id}
                    className={m.system ? 'text-[#f5ce52]/90 text-[11px] leading-snug' : 'leading-snug'}
                  >
                    {!m.system && (
                      <span
                        className="font-bold mr-1.5"
                        style={{ color: m.senderColor || '#f1efea' }}
                      >
                        {m.senderName}:
                      </span>
                    )}
                    <span className={m.system ? '' : 'text-[#f1efea]/92'}>{m.text}</span>
                  </div>
                ))}
              </div>
              <form onSubmit={submitChat} className="flex border-t border-[#f1efea]/12">
                <input
                  type="text"
                  data-testid="lobby-chat-input"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={80}
                  placeholder="メッセージを入力..."
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-xs text-[#f1efea] placeholder:text-[#f1efea]/40 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="送信"
                  className="px-3 text-[#f5ce52] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Subtle desktop movement whisper (auto-dismisses once player walks) */}
      {!editingBoard && !customizerOpen && countdown === null && !isTouchMode && !hasMoved && (
        <div className="hidden sm:flex fixed bottom-6 left-6 glass-panel-soft rounded-md px-3.5 py-2 text-[11px] text-[#f1efea]/75 items-center gap-2 pointer-events-none">
          <span className="font-mono-code font-bold text-[#f5ce52]">WASD</span>
          <span>/</span>
          <span className="font-mono-code font-bold text-[#f5ce52]">矢印</span>
          <span>で教室を歩けます</span>
        </div>
      )}

      {/* BOTTOM ACTION BAR: Customizer (Mirror) + Host Rule Settings (Chalkboard) */}
      {!editingBoard && !customizerOpen && countdown === null && (
        <div
          className={`fixed bottom-6 flex items-center gap-2.5 pointer-events-auto ${
            isTouchMode
              ? 'right-4 flex-col items-end'
              : 'left-1/2 -translate-x-1/2 flex-row'
          }`}
        >
          <button
            type="button"
            data-testid="open-customizer"
            onClick={onOpenCustomizer}
            className="glass-panel flex items-center gap-2 h-11 sm:h-12 px-4 sm:px-5 rounded-md text-[#f1efea] hover:bg-[#222c3f] font-bold text-xs sm:text-sm border border-[#f1efea]/22 shadow-[0_12px_28px_rgba(10,14,22,0.45)] transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Shirt className="h-4 w-4 text-[#f5ce52]" />
            着替え（姿見）
          </button>

          {isHost ? (
            <>
              <button
                type="button"
                data-testid="open-blackboard"
                onClick={() => onToggleEditBoard(true)}
                className="flex items-center gap-2 h-11 sm:h-12 px-5 sm:px-6 rounded-md bg-[#283b33] hover:bg-[#31483f] text-[#f5ce52] font-bold text-xs sm:text-sm border-2 border-[#73573e] shadow-[0_12px_28px_rgba(10,14,22,0.48)] transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4" />
                ルール設定（黒板）
              </button>
              {isSolo && onQuickEnterSchool && (
                <button
                  type="button"
                  data-testid="quick-enter-school"
                  onClick={onQuickEnterSchool}
                  className="flex items-center gap-2 h-11 sm:h-12 px-4 sm:px-5 rounded-md bg-[#f5ce52] hover:bg-[#f9d96f] text-[#1d2823] font-bold text-xs sm:text-sm shadow-[0_12px_28px_rgba(10,14,22,0.48)] transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <MapIcon className="h-4 w-4" />
                  校舎を歩く
                </button>
              )}
            </>
          ) : (
            <div className="glass-panel px-4 py-2.5 rounded-md text-xs text-[#f1efea]/88 whitespace-nowrap">
              ホストが黒板でルールを調整中...
            </div>
          )}
        </div>
      )}

      {/* HOST CHALKBOARD 13-RULE EDITOR */}
      {editingBoard && isHost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/38 px-3 sm:px-5 pointer-events-auto">
          <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-md bg-chalkboard border-[10px] border-[#73573e] shadow-[0_26px_64px_rgba(0,0,0,0.62)] text-[#f1efea] font-hand anim-pop overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 sm:px-7 py-3.5 border-b border-[#f1efea]/22">
              <div>
                <h2 className="text-lg sm:text-xl font-bold tracking-wide">
                  黒板ルール設定
                </h2>
                <div className="text-[11px] text-[#f1efea]/70 mt-0.5">
                  常時リアルタイム制（文化祭ルール）· 脱落＝イタズラ（トラップ） · 一般生徒は自動調整（{Math.max(0, validation.studentCount)}人）
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleEditBoard(false)}
                aria-label="黒板から離れる"
                className="p-1.5 rounded hover:bg-white/10 text-[#f1efea]/80 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable 2-column 13-rule grid */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 school-scroll school-scroll-chalk">
              {/* LEFT COLUMN: Players, Roles, Tasks, Kill & Vision */}
              <div>
                <StepperRow
                  label="1. 参加人数"
                  hint="おすすめ8〜12"
                  valueText={`${rules.maxPlayers}人`}
                  decDisabled={rules.maxPlayers <= 4}
                  incDisabled={rules.maxPlayers >= 20}
                  onDec={() => patchRules({ maxPlayers: rules.maxPlayers - 1 })}
                  onInc={() => patchRules({ maxPlayers: rules.maxPlayers + 1 })}
                />
                <StepperRow
                  label="2. イタズラ屋"
                  valueText={`${rules.pranksterCount}人`}
                  decDisabled={rules.pranksterCount <= 1}
                  incDisabled={rules.pranksterCount >= maxPrank}
                  onDec={() => patchRules({ pranksterCount: rules.pranksterCount - 1 })}
                  onInc={() => patchRules({ pranksterCount: rules.pranksterCount + 1 })}
                />
                <StepperRow
                  label="3. 新聞部"
                  valueText={`${rules.newspaperCount}人`}
                  decDisabled={rules.newspaperCount <= 0}
                  incDisabled={rules.newspaperCount >= maxSpec}
                  onDec={() => patchRules({ newspaperCount: rules.newspaperCount - 1 })}
                  onInc={() => patchRules({ newspaperCount: rules.newspaperCount + 1 })}
                />
                <StepperRow
                  label="3. 整備委員"
                  hint="抜け道可"
                  valueText={`${rules.engineerCount}人`}
                  decDisabled={rules.engineerCount <= 0}
                  incDisabled={rules.engineerCount >= maxSpec}
                  onDec={() => patchRules({ engineerCount: rules.engineerCount - 1 })}
                  onInc={() => patchRules({ engineerCount: rules.engineerCount + 1 })}
                />
                <StepperRow
                  label="3. 保健委員"
                  hint="バイタル"
                  valueText={`${rules.scientistCount}人`}
                  decDisabled={rules.scientistCount <= 0}
                  incDisabled={rules.scientistCount >= maxSpec}
                  onDec={() => patchRules({ scientistCount: rules.scientistCount - 1 })}
                  onInc={() => patchRules({ scientistCount: rules.scientistCount + 1 })}
                />
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[#f1efea]/10">
                  <span className="text-[13px] text-[#f1efea]/90">校舎マップ</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as MapId[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        data-testid={`rule-map-${m}`}
                        title={MAP_LABELS[m]}
                        onClick={() => patchRules({ mapId: m })}
                        className={`rounded px-1.5 py-0.5 font-mono-code text-[10.5px] font-bold transition-colors cursor-pointer ${
                          rules.mapId === m
                            ? 'bg-[#f5ce52] text-[#1d2823]'
                            : 'border border-[#f1efea]/25 text-[#f1efea]/80 hover:border-[#f5ce52]/70'
                        }`}
                      >
                        {m.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <StepperRow
                  label="4a. 共通タスク数"
                  hint="全員同一ID"
                  valueText={`${rules.commonTaskCount}個`}
                  decDisabled={rules.commonTaskCount <= 0}
                  incDisabled={rules.commonTaskCount >= 3}
                  onDec={() => patchRules({ commonTaskCount: rules.commonTaskCount - 1 })}
                  onInc={() => patchRules({ commonTaskCount: rules.commonTaskCount + 1 })}
                />
                <StepperRow
                  label="4b. 個別タスク数"
                  hint={`計${rules.commonTaskCount + rules.individualTaskCount}個/人`}
                  valueText={`${rules.individualTaskCount}個`}
                  decDisabled={rules.individualTaskCount <= 1}
                  incDisabled={rules.individualTaskCount >= 10}
                  onDec={() => patchRules({ individualTaskCount: rules.individualTaskCount - 1 })}
                  onInc={() => patchRules({ individualTaskCount: rules.individualTaskCount + 1 })}
                />
                <StepperRow
                  label="5. イタズラCD"
                  valueText={`${rules.killCooldownSec}秒`}
                  decDisabled={rules.killCooldownSec <= 10}
                  incDisabled={rules.killCooldownSec >= 45}
                  onDec={() => patchRules({ killCooldownSec: rules.killCooldownSec - 5 })}
                  onInc={() => patchRules({ killCooldownSec: rules.killCooldownSec + 5 })}
                />

                {/* 6. Kill Range */}
                <div className="flex items-center justify-between gap-2 py-2 border-b border-[#f1efea]/10">
                  <span className="text-[13px] text-[#f1efea]/90">6. キル射程</span>
                  <div className="flex items-center gap-4 text-sm">
                    {(['short', 'normal', 'long'] as KillRangeId[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => patchRules({ killRange: r })}
                        className={`pb-0.5 cursor-pointer transition-colors ${
                          rules.killRange === r ? 'chalk-selected font-bold' : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {killRangeLabel(r)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Vision, Emergency, Timers, Toggles, AI */}
              <div>
                <StepperRow
                  label="7. 生徒の視界"
                  valueText={`${rules.studentVision.toFixed(2)}x`}
                  decDisabled={rules.studentVision <= 0.5}
                  incDisabled={rules.studentVision >= 1.5}
                  onDec={() => patchRules({ studentVision: rules.studentVision - 0.25 })}
                  onInc={() => patchRules({ studentVision: rules.studentVision + 0.25 })}
                />
                <StepperRow
                  label="7. イタズラ屋視界"
                  valueText={`${rules.pranksterVision.toFixed(2)}x`}
                  decDisabled={rules.pranksterVision <= 0.5}
                  incDisabled={rules.pranksterVision >= 1.5}
                  onDec={() => patchRules({ pranksterVision: rules.pranksterVision - 0.25 })}
                  onInc={() => patchRules({ pranksterVision: rules.pranksterVision + 0.25 })}
                />
                <StepperRow
                  label="8. 緊急会議回数"
                  valueText={`${rules.emergencyUses}回`}
                  decDisabled={rules.emergencyUses <= 0}
                  incDisabled={rules.emergencyUses >= 3}
                  onDec={() => patchRules({ emergencyUses: rules.emergencyUses - 1 })}
                  onInc={() => patchRules({ emergencyUses: rules.emergencyUses + 1 })}
                />
                <StepperRow
                  label="8. 緊急CD"
                  valueText={`${rules.emergencyCooldownSec}秒`}
                  decDisabled={rules.emergencyCooldownSec <= 10}
                  incDisabled={rules.emergencyCooldownSec >= 30}
                  onDec={() => patchRules({ emergencyCooldownSec: rules.emergencyCooldownSec - 5 })}
                  onInc={() => patchRules({ emergencyCooldownSec: rules.emergencyCooldownSec + 5 })}
                />
                {/* 9a. Discussion Time (0–180s) + Quick Presets */}
                <div className="py-1.5 border-b border-[#f1efea]/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[13px] text-[#f1efea]/90">9a. 投票までの時間</span>
                      <span className="ml-1.5 text-[10.5px] text-[#f1efea]/55">
                        （{rules.discussionSec === 0 ? '即投票' : '討論'}）
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={rules.discussionSec <= 0}
                        onClick={() => patchRules({ discussionSec: rules.discussionSec - 15 })}
                        aria-label="投票までの時間を減らす"
                        className="h-7 w-7 rounded border border-[#f1efea]/30 text-[#f1efea] hover:bg-white/10 disabled:opacity-30 cursor-pointer flex items-center justify-center"
                      >
                        −
                      </button>
                      <span className="min-w-[54px] text-center font-mono-code text-sm font-semibold chalk-selected tabular-nums">
                        {rules.discussionSec}秒
                      </span>
                      <button
                        type="button"
                        disabled={rules.discussionSec >= 180}
                        onClick={() => patchRules({ discussionSec: rules.discussionSec + 15 })}
                        aria-label="投票までの時間を増やす"
                        className="h-7 w-7 rounded border border-[#f1efea]/30 text-[#f1efea] hover:bg-white/10 disabled:opacity-30 cursor-pointer flex items-center justify-center"
                      >
                        ＋
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {DISCUSSION_TIME_PRESETS.map((sec) => {
                      const active = rules.discussionSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          data-testid={`preset-discussion-${sec}`}
                          onClick={() => patchRules({ discussionSec: sec })}
                          className={`rounded px-2 py-0.5 font-mono-code text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#f5ce52] text-[#1d2823]'
                              : 'border border-[#f1efea]/25 text-[#f1efea]/85 hover:border-[#f5ce52]/70 hover:text-[#f5ce52]'
                          }`}
                        >
                          {sec}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <StepperRow
                  label="9b. 投票できる時間"
                  valueText={`${rules.votingSec}秒`}
                  decDisabled={rules.votingSec <= 15}
                  incDisabled={rules.votingSec >= 180}
                  onDec={() => patchRules({ votingSec: rules.votingSec - 15 })}
                  onInc={() => patchRules({ votingSec: rules.votingSec + 15 })}
                  hint={`会議合計の目安：${rules.discussionSec + rules.votingSec}秒`}
                />

                {/* 10. Confirm Ejects */}
                <div className="flex items-center justify-between gap-2 py-2 border-b border-[#f1efea]/10">
                  <span className="text-[13px] text-[#f1efea]/90">10. 追放時の役職公開</span>
                  <div className="flex items-center gap-4 text-sm">
                    {([true, false] as boolean[]).map((val) => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => patchRules({ confirmEjects: val })}
                        className={`pb-0.5 cursor-pointer ${
                          rules.confirmEjects === val ? 'chalk-selected font-bold' : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {val ? 'ON' : 'OFF'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 11. Anonymous Votes */}
                <div className="flex items-center justify-between gap-2 py-2 border-b border-[#f1efea]/10">
                  <span className="text-[13px] text-[#f1efea]/90">11. 匿名投票</span>
                  <div className="flex items-center gap-4 text-sm">
                    {([true, false] as boolean[]).map((val) => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => patchRules({ anonymousVotes: val })}
                        className={`pb-0.5 cursor-pointer ${
                          rules.anonymousVotes === val ? 'chalk-selected font-bold' : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {val ? 'ON' : 'OFF'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 12. Task Bar Mode */}
                <div className="flex items-center justify-between gap-2 py-2 border-b border-[#f1efea]/10">
                  <span className="text-[13px] text-[#f1efea]/90">12. タスクバー反映</span>
                  <div className="flex items-center gap-3.5 text-sm">
                    {(['always', 'meeting', 'hidden'] as TaskBarMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => patchRules({ taskBarMode: m })}
                        className={`pb-0.5 cursor-pointer ${
                          rules.taskBarMode === m ? 'chalk-selected font-bold' : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {taskBarModeLabel(m)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 13. CPU Difficulty */}
                <div className="flex items-center justify-between gap-2 py-2">
                  <span className="text-[13px] text-[#f1efea]/90">13. CPUの強さ</span>
                  <div className="flex items-center gap-3.5 text-sm">
                    {(['easy', 'normal', 'hard'] as CpuDifficulty[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => patchRules({ cpuDifficulty: d })}
                        className={`pb-0.5 cursor-pointer ${
                          rules.cpuDifficulty === d ? 'chalk-selected font-bold' : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {cpuDifficultyLabel(d)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer ledge */}
            <div className="px-5 sm:px-7 py-3.5 border-t border-[#f1efea]/20 bg-[#1e2d27]/75 flex flex-wrap items-center justify-between gap-3">
              {validation.error ? (
                <span className="text-xs text-[#f7b2aa]">{validation.error}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleEditBoard(false)}
                  className="text-xs text-[#f1efea]/78 hover:text-[#f1efea] cursor-pointer px-2 py-1"
                >
                  教室に戻る
                </button>
              )}
              <button
                type="button"
                data-testid="confirm-rules"
                disabled={!validation.valid}
                onClick={onStartCountdown}
                className="px-7 py-2.5 rounded border-2 border-[#f5ce52] text-[#f5ce52] font-bold text-sm hover:bg-[#f5ce52] hover:text-[#1e2d27] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                決定（ゲーム開始）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10-Second Chime Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/48 pointer-events-auto">
          <div className="flex flex-col items-center rounded-md bg-chalkboard border-[8px] border-[#73573e] px-14 py-9 shadow-2xl text-center">
            <div className="text-xs tracking-[0.22em] text-[#f1efea]/72 mb-2">
              放課後がはじまります
            </div>
            <div
              key={countdown}
              data-testid="countdown-value"
              className="font-mono-code text-7xl font-bold text-[#f5ce52] anim-count tabular-nums"
            >
              {countdown}
            </div>
            {isHost && (
              <button
                type="button"
                data-testid="cancel-countdown"
                onClick={onCancelCountdown}
                className="mt-6 px-5 py-1.5 rounded border border-[#f1efea]/30 text-xs text-[#f1efea]/85 hover:bg-white/10 transition-colors cursor-pointer"
              >
                キャンセル
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
