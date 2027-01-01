import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  FileWarning,
  Ghost,
  Lock,
  Megaphone,
  Send,
  Settings,
  SkipForward,
  ZoomIn,
} from 'lucide-react';
import {
  ChatMessage,
  MeetingState,
  PhotoEvidence,
  PlayerState,
  TaskBarMode,
} from '../game/types';
import { filterVisibleChat, formatMmSs, remainingSecFromEnd } from '../game/gameLogic';

interface Props {
  meeting: MeetingState;
  players: PlayerState[];
  localPlayerId: string;
  localAlive: boolean;
  anonymousVotes: boolean;
  taskBarMode: TaskBarMode;
  tasksCompleted: number;
  tasksTotal: number;
  chat: ChatMessage[];
  photoStore: Record<string, PhotoEvidence>;
  onOpenPhoto: (photo: PhotoEvidence) => void;
  onCastVote: (targetId: string) => void;
  onSendChat: (text: string, ghostOnly?: boolean) => void;
  onDebugSetMeeting5s?: () => void;
  geminiNotice?: string | null;
}

export const MeetingOverlay: React.FC<Props> = ({
  meeting,
  players,
  localPlayerId,
  localAlive,
  anonymousVotes,
  taskBarMode,
  tasksCompleted,
  tasksTotal,
  chat,
  photoStore,
  onOpenPhoto,
  onCastVote,
  onSendChat,
  onDebugSetMeeting5s,
  geminiNotice,
}) => {
  const [draft, setDraft] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null); // playerId or 'skip'
  const [debugOpen, setDebugOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [voteBannerVisible, setVoteBannerVisible] = useState(false);
  const [cutIn, setCutIn] = useState<{ kind: 'report' | 'emergency' | 'eject'; title: string; sub: string } | null>(null);
  const prevPhaseRef = useRef(meeting.phase);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Smooth drift-free display ticker computing remaining time from host's phaseEndAt
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 140);
    return () => window.clearInterval(id);
  }, [meeting.phase, meeting.phaseEndAt]);

  // Brief cut-in banner for Emergency Meeting / Body Report / Ejection & 100-sheet Reflection
  useEffect(() => {
    let t: number | null = null;
    if (meeting.phase === 'intro') {
      setCutIn(
        meeting.reason === 'report'
          ? {
              kind: 'report',
              title: 'イタズラ現場を発見！',
              sub: `${meeting.reportedRoomName ?? '校内'} · ${meeting.reportedVictimName ?? '生徒'}`,
            }
          : {
              kind: 'emergency',
              title: '緊急会議 招集！',
              sub: `${meeting.callerName} が校内チャイムを鳴らした`,
            }
      );
      t = window.setTimeout(() => setCutIn(null), 1900);
    } else if (prevPhaseRef.current !== 'voting' && meeting.phase === 'voting') {
      setSelectedId(null);
      setVoteBannerVisible(true);
      t = window.setTimeout(() => setVoteBannerVisible(false), 2600);
    } else if (prevPhaseRef.current !== 'tally' && meeting.phase === 'tally') {
      setCutIn({
        kind: 'eject',
        title: meeting.ejectedName ? '反省文100枚…！' : '今回は見送り',
        sub: meeting.tallySummary,
      });
      t = window.setTimeout(() => setCutIn(null), 1950);
    }
    prevPhaseRef.current = meeting.phase;
    return () => {
      if (t !== null) window.clearTimeout(t);
    };
  }, [meeting.phase, meeting.reason, meeting.reportedRoomName, meeting.reportedVictimName, meeting.callerName, meeting.ejectedName, meeting.tallySummary]);

  const remainingSec = remainingSecFromEnd(meeting.phaseEndAt, nowMs);
  const totalSec = Math.max(1, meeting.phaseTotalSec || 1);
  const progressPct = Math.max(0, Math.min(100, (remainingSec / totalSec) * 100));

  const visibleChat = useMemo(
    () => filterVisibleChat(chat, localAlive).slice(-36),
    [chat, localAlive]
  );

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleChat.length]);

  const myVote = meeting.votes[localPlayerId];
  const canVoteNow = localAlive && meeting.phase === 'voting' && !myVote && remainingSec > 0;
  const isDiscussionLocked = meeting.phase === 'discussion';

  const livingPlayers = useMemo(() => players.filter((p) => p.alive), [players]);
  const votedLivingCount = useMemo(
    () => livingPlayers.filter((p) => Boolean(meeting.votes[p.id])).length,
    [livingPlayers, meeting.votes]
  );

  // Group voter colors per targetId for transparent voting feedback (hidden if anonymous)
  const votersByTarget = useMemo(() => {
    const map: Record<string, Array<{ id: string; color: string; name: string }>> = {};
    const byId = new Map(players.map((p) => [p.id, p]));
    for (const [voterId, targetId] of Object.entries(meeting.votes)) {
      const voter = byId.get(voterId);
      if (!voter) continue;
      if (!map[targetId]) map[targetId] = [];
      map[targetId].push({ id: voter.id, color: voter.appearance.color, name: voter.name });
    }
    return map;
  }, [meeting.votes, players]);

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSendChat(clean, !localAlive);
    setDraft('');
  };

  const phaseTitle =
    meeting.phase === 'intro'
      ? meeting.reason === 'report'
        ? 'イタズラのトラップを発見！'
        : '緊急会議招集！'
      : meeting.phase === 'discussion'
      ? '討論タイム'
      : meeting.phase === 'voting'
      ? '投票タイム'
      : '開票結果';

  const timerLabel =
    meeting.phase === 'discussion'
      ? '投票開始まで'
      : meeting.phase === 'voting'
      ? '投票終了まで'
      : meeting.phase === 'tally'
      ? '次の移動まで'
      : 'まもなく開始';

  const barColorClass =
    meeting.phase === 'discussion'
      ? 'bg-[#6c92b8]' // Dusty blue
      : meeting.phase === 'voting'
      ? remainingSec <= 10
        ? 'bg-[#d4655a] animate-pulse' // Terracotta pulsing
        : remainingSec <= 15
        ? 'bg-[#e5b94e]' // Mustard
        : 'bg-[#6ba38d]' // Sage
      : 'bg-[#f5ce52]';

  return (
    <div
      data-testid="meeting-overlay"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c111a]/86 backdrop-blur-md p-2 sm:p-4"
    >
      {cutIn && (
        <div
          data-testid="meeting-cutin-banner"
          className="pointer-events-none fixed inset-0 z-[55] flex items-center justify-center bg-[#0c111a]/48 px-4"
        >
          <div
            className={`anim-cutin max-w-lg w-full rounded-2xl border-2 px-6 py-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.65)] ${
              cutIn.kind === 'report'
                ? 'border-[#f08b7e] bg-[#5c1f1c]/95 text-[#fff1ed]'
                : cutIn.kind === 'emergency'
                ? 'border-[#f5ce52] bg-[#4b3812]/95 text-[#fff8e1]'
                : 'border-[#9bb4d4] bg-[#1a2434]/95 text-[#eef4fc]'
            }`}
          >
            <div className="text-2xl sm:text-3xl font-black tracking-widest drop-shadow">
              {cutIn.title}
            </div>
            <div className="mt-1.5 text-xs sm:text-sm font-bold opacity-90">{cutIn.sub}</div>
          </div>
        </div>
      )}
      <div className="glass-panel flex flex-col w-full max-w-6xl max-h-[96vh] rounded-2xl border border-[#f1efea]/18 shadow-2xl overflow-hidden anim-pop">
        {/* HEADER */}
        <div
          className={`relative flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-[#f1efea]/12 ${
            meeting.reason === 'report' ? 'bg-[#5c2320]/55' : 'bg-[#4f3e19]/55'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                meeting.reason === 'report'
                  ? 'bg-[#d4655a] text-white'
                  : 'bg-[#e5b94e] text-[#1a1814]'
              }`}
            >
              {meeting.reason === 'report' ? (
                <Megaphone className="h-5 w-5" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#f1efea] whitespace-nowrap">
                  {phaseTitle}
                </h2>
                <span className="rounded bg-[#0d121a]/60 px-2 py-0.5 text-[10px] font-bold text-[#f5ce52] whitespace-nowrap">
                  {meeting.callerName} 招集
                </span>
                {(meeting.phase === 'voting' || meeting.phase === 'tally') && (
                  <span
                    data-testid="meeting-vote-count"
                    className="rounded bg-[#1a2c25]/85 border border-[#6ba38d]/45 px-2 py-0.5 text-[10px] font-bold text-[#a9e2c9] whitespace-nowrap"
                  >
                    投票済 {votedLivingCount} / {livingPlayers.length}
                  </span>
                )}
              </div>
              {meeting.reason === 'report' && meeting.reportedVictimName && (
                <div className="text-[11px] text-[#f4d4cf] truncate">
                  発見対象：{meeting.reportedVictimName}（{meeting.reportedRoomName ?? '校内'}）
                </div>
              )}
              {(taskBarMode === 'always' || taskBarMode === 'meeting') && tasksTotal > 0 && (
                <div
                  data-testid="meeting-task-bar"
                  className="mt-1 flex items-center gap-2 text-[10px] text-[#f1efea]/80"
                >
                  <span className="shrink-0">全体タスク</span>
                  <div className="h-1.5 w-28 sm:w-40 overflow-hidden rounded-full bg-black/45">
                    <div
                      className="h-full bg-[#6ba38d] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((tasksCompleted / tasksTotal) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono-code font-bold text-[#89c4ab]">
                    {Math.min(100, Math.round((tasksCompleted / tasksTotal) * 100))}%
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {!localAlive && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-[#9bb4d4]/40 bg-[#2a3f5c]/70 px-2.5 py-1 text-[11px] font-bold text-[#d4e4f7]">
                <Ghost className="h-3.5 w-3.5" />
                幽霊閲覧
              </span>
            )}
            <div className="flex flex-col items-end">
              <span className="text-[10px] text-[#f1efea]/70 leading-none">{timerLabel}</span>
              <span
                data-testid="meeting-timer"
                className={`font-mono-code text-xl font-bold leading-tight tabular-nums ${
                  meeting.phase === 'voting' && remainingSec <= 10
                    ? 'text-[#f39e95]'
                    : meeting.phase === 'discussion'
                    ? 'text-[#9cc5eb]'
                    : 'text-[#f5ce52]'
                }`}
              >
                {formatMmSs(remainingSec)}
              </span>
            </div>

            {onDebugSetMeeting5s && (
              <div className="relative">
                <button
                  type="button"
                  data-testid="meeting-debug-toggle"
                  onClick={() => setDebugOpen((v) => !v)}
                  title="デバッグ確認"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-black/30 text-[#f1efea]/80 hover:bg-black/50 hover:text-[#f5ce52] cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                </button>
                {debugOpen && (
                  <div className="absolute right-0 top-10 z-50 w-52 rounded-lg border border-[#f5ce52]/40 bg-[#151c28]/95 p-2 shadow-2xl">
                    <div className="mb-1 text-[10px] font-bold text-[#f5ce52]">デバッグ確認</div>
                    <button
                      type="button"
                      data-testid="meeting-debug-5s"
                      onClick={() => {
                        onDebugSetMeeting5s();
                        setDebugOpen(false);
                      }}
                      className="w-full rounded bg-[#4c2e2c] hover:bg-[#663d3a] px-2.5 py-1.5 text-left text-[11px] font-bold text-[#f6cbc6] cursor-pointer"
                    >
                      残時間を5秒にする
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Smooth progress bar at bottom edge of header */}
          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/35 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-150 linear ${barColorClass}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Voting-start transition banner */}
        {voteBannerVisible && (
          <div
            data-testid="voting-start-banner"
            className="bg-[#325747]/92 border-b border-[#89c4ab]/50 px-4 py-1.5 text-center text-xs sm:text-sm font-bold text-[#f7f3ea] tracking-wider anim-enter"
          >
            投票タイム開始！怪しい生徒を選んで「確定」してください
          </div>
        )}

        {/* Strict Discussion Lock Notice */}
        {isDiscussionLocked && localAlive && (
          <div
            data-testid="discussion-lock-notice"
            className="flex items-center justify-center gap-1.5 bg-[#1b293b]/92 border-b border-[#6c92b8]/35 px-4 py-1.5 text-xs font-bold text-[#b8d4ee]"
          >
            <Lock className="h-3.5 w-3.5 text-[#f5ce52]" />
            <span>あと {Math.ceil(remainingSec)} 秒で投票できます（チャット・証拠写真確認は可能）</span>
          </div>
        )}

        {/* BODY: 20-player voting grid + integrated meeting chat & real Polaroid photo strip */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] flex-1 min-h-0 overflow-hidden">
          {/* LEFT: Responsive 20-player roster & tally banner */}
          <div className="flex flex-col min-h-0 p-3 sm:p-4 overflow-y-auto">
            {meeting.phase === 'tally' && (
              <div
                data-testid="meeting-tally-banner"
                className="mb-3 rounded-xl border border-[#f5ce52]/50 bg-[#1e2636] px-4 py-3 text-center shadow-lg anim-enter"
              >
                <div className="text-sm sm:text-base font-bold text-[#f5ce52]">
                  {meeting.tallySummary}
                </div>
              </div>
            )}

            {/* Newspaper Club Real Polaroid Evidence Photos */}
            {meeting.sharedPhotos.length > 0 && (
              <div className="mb-3 rounded-lg border border-[#5b82a6]/35 bg-[#192434]/85 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#87b5df] mb-2">
                  <Camera className="h-3.5 w-3.5" />
                  新聞部の証拠写真（{meeting.sharedPhotos.length}枚 · タップで拡大）
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {meeting.sharedPhotos.map((ph) => {
                    const full = photoStore[ph.id];
                    return (
                      <button
                        key={ph.id}
                        type="button"
                        data-testid={`meeting-photo-${ph.id}`}
                        disabled={!full}
                        onClick={() => full && onOpenPhoto(full)}
                        className="group flex w-40 flex-col rounded border border-[#d8cbb8] bg-[#f7f3ea] p-1 text-left text-[#2b2621] shadow-md transition hover:scale-[1.03] disabled:opacity-65 cursor-pointer"
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[2px] bg-[#141720]">
                          {full ? (
                            <>
                              <img
                                src={full.dataUrl}
                                alt={`${ph.roomName}の証拠写真`}
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                              <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-black/55 text-white">
                                <ZoomIn className="h-3 w-3" />
                              </span>
                            </>
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[10px] text-[#f1efea]/65">
                              受信中…
                            </div>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 px-0.5 text-[10px] font-bold">
                          <span className="truncate">{ph.roomName}</span>
                          <span className="font-mono-code text-[#5b5248]">
                            {formatMmSs(ph.elapsedSec)}
                          </span>
                        </div>
                        <div className="truncate px-0.5 text-[9px] text-[#6a6056]">
                          撮影:{ph.photographerName}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Compact 20-player voting grid */}
            <div
              className={`grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 transition-opacity ${
                isDiscussionLocked ? 'opacity-65' : 'opacity-100'
              }`}
            >
              {players.map((p) => {
                const isMe = p.id === localPlayerId;
                const isReporter = p.id === meeting.callerId;
                const isSelected = selectedId === p.id;
                const hasVoted = Boolean(meeting.votes[p.id]);
                const votesOnMe = votersByTarget[p.id] ?? [];

                return (
                  <div
                    key={p.id}
                    data-testid={`vote-card-${p.id}`}
                    onClick={() => {
                      if (!canVoteNow || !p.alive) return;
                      setSelectedId(isSelected ? null : p.id);
                    }}
                    className={`relative rounded-xl border px-2.5 py-2 transition-all ${
                      !p.alive
                        ? 'bg-[#121720]/65 border-[#f1efea]/10 opacity-55'
                        : isSelected && canVoteNow
                        ? 'bg-[#2c3a4f] border-[#f5ce52] shadow-lg cursor-pointer'
                        : canVoteNow
                        ? 'bg-[#182130]/92 border-[#f1efea]/16 hover:border-[#f5ce52]/55 cursor-pointer'
                        : 'bg-[#182130]/85 border-[#f1efea]/14 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[#f1efea]/70 text-xs font-bold text-white shadow"
                        style={{ backgroundColor: p.appearance.color }}
                      >
                        {p.name.slice(0, 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="truncate text-xs font-bold text-[#f1efea]">
                            {p.name}
                          </span>
                          {isMe && (
                            <span className="text-[9px] text-[#f5ce52] shrink-0">(自)</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                          {!p.alive ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#5c2320]/80 px-1 py-px text-[9px] text-[#f3a69e]">
                              <FileWarning className="h-2.5 w-2.5" />
                              脱落
                            </span>
                          ) : hasVoted ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#325747]/85 px-1 py-px text-[9px] text-[#9de0c5]">
                              <Check className="h-2.5 w-2.5" />
                              投票済
                            </span>
                          ) : (
                            <span className="text-[9px] text-[#f1efea]/45">生存</span>
                          )}
                          {isReporter && (
                            <span className="rounded bg-[#d4655a]/35 px-1 py-px text-[9px] font-bold text-[#f6aba3]">
                              通報
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Confirm / Cancel bar on selected player card */}
                    {isSelected && canVoteNow && p.alive && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`confirm-vote-${p.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCastVote(p.id);
                            setSelectedId(null);
                          }}
                          className="flex-1 rounded-md bg-[#d4655a] hover:bg-[#e37368] py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          確定
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(null);
                          }}
                          className="rounded-md border border-[#f1efea]/20 px-2 py-1 text-[11px] text-[#f1efea]/75 hover:bg-[#f1efea]/10 cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    )}

                    {/* Vote chips revealed during tally */}
                    {meeting.phase === 'tally' && votesOnMe.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1 pt-1 border-t border-[#f1efea]/10">
                        {votesOnMe.map((v, idx) => (
                          <span
                            key={`${v.id}_${idx}`}
                            title={anonymousVotes ? '匿名票' : v.name}
                            className="h-3.5 w-3.5 rounded-full border border-white/60"
                            style={{ backgroundColor: anonymousVotes ? '#8992a0' : v.color }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Skip Vote Bar (with confirm/cancel & strict discussion lock) */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1efea]/12">
              <div className="flex items-center gap-2">
                {canVoteNow ? (
                  selectedId === 'skip' ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="confirm-vote-skip"
                        onClick={() => {
                          onCastVote('skip');
                          setSelectedId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#e5b94e] hover:bg-[#f0c75e] px-4 py-2 text-xs font-bold text-[#171d27] cursor-pointer"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        スキップ確定
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        className="rounded-lg border border-[#f1efea]/20 px-3 py-2 text-xs text-[#f1efea]/80 hover:bg-white/10 cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="btn-skip-vote"
                      onClick={() => setSelectedId('skip')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#f1efea]/25 bg-[#232b38] hover:bg-[#313c4f] px-4 py-2 text-xs font-bold text-[#f1efea] cursor-pointer transition-colors"
                    >
                      <SkipForward className="h-3.5 w-3.5 text-[#f5ce52]" />
                      スキップに投票
                    </button>
                  )
                ) : isDiscussionLocked && localAlive ? (
                  <button
                    type="button"
                    data-testid="btn-skip-vote"
                    disabled
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#f1efea]/15 bg-[#1b2230]/75 px-4 py-2 text-xs font-bold text-[#f1efea]/40 cursor-not-allowed"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    あと{Math.ceil(remainingSec)}秒で投票できます
                  </button>
                ) : (
                  <span className="text-xs text-[#f1efea]/65">
                    {!localAlive
                      ? '幽霊状態のため投票はできません。'
                      : myVote
                      ? myVote === 'skip'
                        ? '「スキップ」に投票済みです。'
                        : `${players.find((p) => p.id === myVote)?.name ?? '相手'} に投票済みです。`
                      : ''}
                  </span>
                )}
              </div>

              {meeting.phase === 'tally' && (votersByTarget['skip']?.length ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#f1efea]/75">
                  <span>スキップ票:</span>
                  <div className="flex gap-1">
                    {votersByTarget['skip'].map((v, idx) => (
                      <span
                        key={`${v.id}_${idx}`}
                        title={anonymousVotes ? '匿名票' : v.name}
                        className="h-3.5 w-3.5 rounded-full border border-white/60"
                        style={{ backgroundColor: anonymousVotes ? '#8992a0' : v.color }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Integrated Meeting Chat (strict ghost isolation) */}
          <div className="flex flex-col border-t lg:border-t-0 lg:border-l border-[#f1efea]/12 bg-[#101620]/75 min-h-[190px] lg:min-h-0">
            <div className="px-3.5 py-2 border-b border-[#f1efea]/10 text-xs font-bold text-[#f1efea]/85 flex items-center justify-between">
              <span>{localAlive ? '議論チャット' : '幽霊チャット（生存者には非表示）'}</span>
              {!localAlive && <Ghost className="h-3.5 w-3.5 text-[#9bb4d4]" />}
            </div>
            {geminiNotice && (
              <div
                data-testid="gemini-notice-banner"
                className="mx-2.5 mt-2 rounded-md border border-[#d4655a]/50 bg-[#5c2520]/70 px-2.5 py-1.5 text-[10.5px] leading-snug text-[#f9dfd9]"
              >
                {geminiNotice}
              </div>
            )}

            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-1.5 min-h-0"
            >
              {visibleChat.length === 0 ? (
                <div className="text-[11px] text-[#f1efea]/40 text-center py-4">
                  まだ発言はありません
                </div>
              ) : (
                visibleChat.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed ${
                      m.system
                        ? 'bg-[#2a3342]/60 text-[#f5ce52]'
                        : m.ghostOnly
                        ? 'bg-[#233249]/75 text-[#d4e4f7] border border-[#9bb4d4]/25'
                        : 'bg-[#1a2230] text-[#f1efea]'
                    }`}
                  >
                    {!m.system && (
                      <span
                        className="mr-1.5 font-bold"
                        style={{ color: m.senderColor ?? '#f5ce52' }}
                      >
                        {m.ghostOnly ? `[幽霊] ${m.senderName}` : m.senderName}
                      </span>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSubmitChat}
              className="flex items-center gap-1.5 p-2.5 border-t border-[#f1efea]/10"
            >
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={80}
                placeholder={localAlive ? '意見やアリバイを入力…' : '幽霊同士でチャット…'}
                className="flex-1 rounded-md bg-[#182130] border border-[#f1efea]/16 px-2.5 py-1.5 text-xs text-[#f1efea] placeholder:text-[#f1efea]/35 focus:outline-none focus:border-[#f5ce52]/65"
              />
              <button
                type="submit"
                aria-label="送信"
                className="flex h-8 w-8 items-center justify-center rounded-md bg-[#e5b94e] hover:bg-[#f0c75e] text-[#171d27] cursor-pointer shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
