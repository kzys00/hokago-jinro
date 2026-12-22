import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Send,
  X,
} from 'lucide-react';
import { ChatMessage, GameModeId, LobbyRules, MapId, PlayerState, TaskDifficulty } from '../game/types';
import {
  clampRoleCount,
  getActiveRolesForMode,
  roleDisplayName,
  validateRules,
} from '../game/rules';

interface Props {
  roomCode: string;
  isHost: boolean;
  isSolo: boolean;
  rules: LobbyRules;
  players: PlayerState[];
  chat: ChatMessage[];
  countdown: number | null;
  editingBoard: boolean;
  onToggleEditBoard: (open: boolean) => void;
  onUpdateRules: (next: LobbyRules) => void;
  onStartCountdown: () => void;
  onCancelCountdown: () => void;
  onSendChat: (text: string) => void;
  onLeave: () => void;
}

export const LobbyHUD: React.FC<Props> = ({
  roomCode,
  isHost,
  isSolo,
  rules,
  players,
  chat,
  countdown,
  editingBoard,
  onToggleEditBoard,
  onUpdateRules,
  onStartCountdown,
  onCancelCountdown,
  onSendChat,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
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

  const validation = validateRules(rules);
  const { wolf, specials } = getActiveRolesForMode(rules.modeId);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* TOP RIGHT: Room code (online only) + Leave */}
      <div className="fixed top-4 right-4 flex items-center gap-2 pointer-events-auto">
        {isSolo ? (
          <div className="hud-panel flex items-center gap-1.5 h-10 px-3.5 rounded-md text-xs font-bold text-[#f1efea]/90 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-[#6ba38d]" />
            ソロプレイ
          </div>
        ) : (
          <button
            type="button"
            onClick={handleCopy}
            aria-label="ルームコードをコピー"
            className="hud-panel flex items-center gap-2 h-10 px-3.5 rounded-md text-[#f1efea] hover:bg-[#232c3d] transition-colors cursor-pointer whitespace-nowrap"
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

        <button
          type="button"
          onClick={onLeave}
          className="hud-panel flex items-center gap-1.5 h-10 px-3 rounded-md text-xs font-bold text-[#f1efea] hover:bg-[#d4655a]/85 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          退出
        </button>
      </div>

      {/* TOP LEFT: Collapsible Chat & Compact Player List */}
      <div className="fixed top-4 left-4 w-72 max-w-[calc(100vw-2rem)] flex flex-col gap-2 pointer-events-auto">
        {/* Compact Players bar */}
        <div className="hud-panel rounded-md px-3 py-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold text-[#f1efea]/75">
              参加者 {players.length}/{rules.maxPlayers}
            </span>
            <span className="text-[10px] text-[#f5ce52]">
              {isSolo ? 'AI自動補完' : 'オンライン'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1 rounded bg-[#f1efea]/10 px-1.5 py-0.5 text-[11px] text-[#f1efea]"
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: p.appearance.color }}
                />
                <span className="max-w-[78px] truncate">{p.name}</span>
                {p.isHost && <Crown className="h-3 w-3 text-[#f5ce52]" />}
              </div>
            ))}
          </div>
        </div>

        {/* Collapsible Chat Box */}
        <div className="hud-panel rounded-md overflow-hidden">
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
                {chat.slice(-24).map((m) => (
                  <div key={m.id} className={m.system ? 'text-[#f5ce52]/90 text-[11px]' : 'leading-snug'}>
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

      {/* BOTTOM CENTER: Host Blackboard Toggle Button */}
      {!editingBoard && countdown === null && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 pointer-events-auto">
          {isHost ? (
            <button
              type="button"
              data-testid="open-blackboard"
              onClick={() => onToggleEditBoard(true)}
              className="flex items-center gap-2 h-12 px-6 rounded-md bg-[#283b33] text-[#f5ce52] font-bold text-sm border-2 border-[#73573e] shadow-[0_10px_26px_rgba(0,0,0,0.42)] hover:bg-[#31483f] transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="h-4 w-4" />
              黒板でルール設定
            </button>
          ) : (
            <div className="hud-panel px-4 py-2 rounded-md text-xs text-[#f1efea]/85">
              ホストが黒板でルールを調整中...
            </div>
          )}
        </div>
      )}

      {/* HOST INTERACTIVE CHALK BLACKBOARD RULE EDITOR */}
      {editingBoard && isHost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/35 px-4 pointer-events-auto">
          <div className="relative w-full max-w-2xl rounded-md bg-chalkboard border-[10px] border-[#73573e] shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-6 sm:p-7 text-[#f1efea] font-chalk anim-pop">
            {/* Close / walk away from board */}
            <button
              type="button"
              onClick={() => onToggleEditBoard(false)}
              aria-label="黒板から離れる"
              className="absolute top-3 right-3 p-1.5 rounded hover:bg-white/10 text-[#f1efea]/80 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-wide border-b border-[#f1efea]/25 pb-2.5 mb-5">
              黒板ルール設定
            </h2>

            <div className="space-y-5 text-sm sm:text-base">
              {/* 1. Map */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5">
                <span className="w-24 shrink-0 text-[#f1efea]/70 text-sm">マップ</span>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {(
                    [
                      ['classroom', '教室と廊下'],
                      ['special', '図書室・図工室・音楽室・放送室'],
                      ['schoolyard', '校庭'],
                    ] as [MapId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, mapId: id })}
                      className={`pb-1 text-left transition-colors cursor-pointer ${
                        rules.mapId === id ? 'chalk-active font-semibold' : 'text-[#f1efea]/85 hover:text-[#f5ce52]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Mode */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5">
                <span className="w-24 shrink-0 text-[#f1efea]/70 text-sm">モード</span>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {(
                    [
                      ['night_class', '夜だけキル（通常授業）'],
                      ['festival_realtime', 'いつでもキル（文化祭）'],
                    ] as [GameModeId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, modeId: id })}
                      className={`pb-1 text-left transition-colors cursor-pointer ${
                        rules.modeId === id ? 'chalk-active font-semibold' : 'text-[#f1efea]/85 hover:text-[#f5ce52]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Max Players, Task Count & Difficulty */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center gap-4">
                    <span className="w-20 text-[#f1efea]/70 text-sm">参加人数</span>
                    <button
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, maxPlayers: Math.max(4, rules.maxPlayers - 1) })}
                      className="h-8 w-8 rounded border border-[#f1efea]/30 hover:bg-white/10 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-10 text-center font-mono-code text-lg text-[#f5ce52] font-semibold">
                      {rules.maxPlayers}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, maxPlayers: Math.min(20, rules.maxPlayers + 1) })}
                      className="h-8 w-8 rounded border border-[#f1efea]/30 hover:bg-white/10 cursor-pointer"
                    >
                      ＋
                    </button>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="w-20 text-[#f1efea]/70 text-sm">タスク数</span>
                    <button
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, taskCount: Math.max(3, rules.taskCount - 1) })}
                      className="h-8 w-8 rounded border border-[#f1efea]/30 hover:bg-white/10 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-10 text-center font-mono-code text-lg text-[#f5ce52] font-semibold">
                      {rules.taskCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateRules({ ...rules, taskCount: Math.min(20, rules.taskCount + 1) })}
                      className="h-8 w-8 rounded border border-[#f1efea]/30 hover:bg-white/10 cursor-pointer"
                    >
                      ＋
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5">
                  <span className="w-24 shrink-0 text-[#f1efea]/70 text-sm">タスク難易度</span>
                  <div className="flex flex-wrap gap-x-6 gap-y-1.5">
                    {(
                      [
                        ['easy', 'Easy（ゆったり）'],
                        ['normal', 'Normal（標準）'],
                        ['hard', 'Hard（手応え）'],
                      ] as [TaskDifficulty, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        data-testid={`difficulty-${id}`}
                        onClick={() => onUpdateRules({ ...rules, taskDifficulty: id })}
                        className={`pb-0.5 text-sm text-left transition-colors cursor-pointer ${
                          (rules.taskDifficulty ?? 'normal') === id
                            ? 'chalk-active font-semibold'
                            : 'text-[#f1efea]/80 hover:text-[#f5ce52]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 4. Role Counts (mode-specific) */}
              <div className="border-t border-[#f1efea]/18 pt-4">
                <div className="text-xs text-[#f1efea]/65 mb-2.5">
                  役職人数（生徒は自動調整：{Math.max(0, validation.studentCount)}人）
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-3">
                  {[wolf, ...specials].map((rk) => (
                    <div key={rk} className="flex items-center gap-2.5">
                      <span className="text-sm text-[#f1efea]">{roleDisplayName(rk)}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateRules(clampRoleCount(rules, rk, rules.roles[rk] - 1))}
                        className="h-7 w-7 rounded border border-[#f1efea]/30 hover:bg-white/10 text-xs cursor-pointer"
                      >
                        −
                      </button>
                      <span className="w-5 text-center font-mono-code text-[#f5ce52] font-semibold">
                        {rules.roles[rk]}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateRules(clampRoleCount(rules, rk, rules.roles[rk] + 1))}
                        className="h-7 w-7 rounded border border-[#f1efea]/30 hover:bg-white/10 text-xs cursor-pointer"
                      >
                        ＋
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {validation.error && (
                <p className="text-xs text-[#f2a679] bg-[#d4655a]/20 border border-[#d4655a]/40 rounded px-3 py-1.5">
                  {validation.error}
                </p>
              )}

              {/* Bottom chalk ledge buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-[#f1efea]/18">
                <button
                  type="button"
                  onClick={() => onToggleEditBoard(false)}
                  className="px-4 py-2 text-xs text-[#f1efea]/75 hover:text-[#f1efea] cursor-pointer"
                >
                  教室に戻る
                </button>
                <button
                  type="button"
                  data-testid="confirm-rules"
                  disabled={!validation.valid}
                  onClick={onStartCountdown}
                  className="px-7 py-2.5 rounded border-2 border-[#f5ce52] text-[#f5ce52] font-bold text-base hover:bg-[#f5ce52] hover:text-[#1e2d27] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  決定
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 10-Second Stylish Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 pointer-events-auto">
          <div className="flex flex-col items-center rounded-md bg-chalkboard border-[6px] border-[#73573e] px-12 py-8 shadow-2xl text-center">
            <div className="text-xs tracking-[0.22em] text-[#f1efea]/75 mb-2">
              GAME STARTING
            </div>
            <div
              key={countdown}
              className="font-mono-code text-7xl font-bold text-[#f5ce52] anim-countdown"
            >
              {countdown}
            </div>
            <div className="mt-3 font-chalk text-sm text-[#f1efea]/85">
              放課後がはじまります...
            </div>
            {isHost && (
              <button
                type="button"
                onClick={onCancelCountdown}
                className="mt-5 px-4 py-1.5 rounded border border-[#f1efea]/30 text-xs text-[#f1efea]/80 hover:bg-white/10 cursor-pointer"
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
