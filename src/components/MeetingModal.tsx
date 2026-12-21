import React, { useState } from 'react';
import {
  Send,
  Camera,
  SkipForward,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import {
  ChatMessage,
  GameModeId,
  MeetingState,
  PhotoEvidence,
  PlayerState,
  RoleId,
  SeerReport,
} from '../game/types';
import { eliminationLabel, isWolfRole, roleDisplayName } from '../game/rules';
import { StudentAvatar } from './StudentAvatar';

interface Props {
  modeId: GameModeId;
  meeting: MeetingState;
  players: PlayerState[];
  localPlayerId: string;
  myRole: RoleId;
  myAlive: boolean;
  myAllies: string[];
  myPhotos: PhotoEvidence[];
  seerReports: SeerReport[];
  chat: ChatMessage[];
  onVote: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onSubmitPhoto: (photo: PhotoEvidence) => void;
}

export const MeetingModal: React.FC<Props> = ({
  modeId,
  meeting,
  players,
  localPlayerId,
  myRole,
  myAlive,
  myAllies,
  myPhotos,
  seerReports,
  chat,
  onVote,
  onSendChat,
  onSubmitPhoto,
}) => {
  const [text, setText] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<PhotoEvidence | null>(null);
  const [showSeerMemo, setShowSeerMemo] = useState(false);

  const myVote = meeting.votes[localPlayerId];
  const canVote = myAlive && (meeting.phase === 'discuss' || meeting.phase === 'vote') && !myVote;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSendChat(t);
    setText('');
  };

  const reasonTitle =
    meeting.reason === 'emergency'
      ? '緊急学級会'
      : meeting.reason === 'report'
      ? `${meeting.victimName ?? '生徒'} の通報会議`
      : '朝のホームルーム';

  const unsubmittedPhotos = myPhotos.filter((p) => !p.submitted);
  const submittedCount = meeting.submittedPhotos.length;
  const alreadySubmittedThisMeeting = meeting.submittedPhotos.some(
    (p) => p.photographerId === localPlayerId
  );
  const canSubmitMorePhotos =
    myRole === 'newspaper' &&
    myAlive &&
    !alreadySubmittedThisMeeting &&
    submittedCount < 2 &&
    unsubmittedPhotos.length > 0;

  const phaseStep =
    meeting.phase === 'discuss' ? 0 : meeting.phase === 'vote' ? 1 : 2;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-3 sm:p-6">
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-md bg-graph-paper text-[#28313f] border-4 border-[#73573e] shadow-2xl overflow-hidden anim-pop">
        {/* Top masking-tape header */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#283b33] text-[#f1efea] px-5 py-3 border-b-2 border-[#73573e]">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold tracking-wide">{reasonTitle}</h2>
            <span className="text-xs text-[#f5ce52]">
              {meeting.phase === 'discuss'
                ? '討論タイム'
                : meeting.phase === 'vote'
                ? '投票タイム'
                : '開票結果'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {myRole === 'seer' && seerReports.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSeerMemo((v) => !v)}
                className="flex items-center gap-1 rounded bg-white/12 hover:bg-white/20 px-2.5 py-1 text-[11px] text-[#f5ce52] cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" />
                占いメモ({seerReports.length})
              </button>
            )}
            <div className="font-mono-code text-base font-bold text-[#f5ce52]">
              {Math.max(0, Math.ceil(meeting.remainingSec))}s
            </div>
          </div>
        </div>

        {/* Phase progress bar */}
        <div className="grid grid-cols-3 bg-[#1d2b25] text-[10.5px] font-bold tracking-wide border-b border-[#73573e]/40">
          {['1. 討論', '2. 投票', '3. 開票結果'].map((label, idx) => (
            <div
              key={label}
              className={`py-1.5 text-center transition-colors ${
                idx === phaseStep
                  ? 'bg-[#f5ce52] text-[#1e2d27]'
                  : idx < phaseStep
                  ? 'text-[#9bd0ba]'
                  : 'text-[#f1efea]/45'
              }`}
            >
              {label}
            </div>
          ))}
        </div>

        {/* Morning HR / Victim summary strip */}
        {(meeting.morningSummary || meeting.victimRoom) && (
          <div className="bg-[#f5e082]/55 border-b border-[#73573e]/20 px-5 py-2 text-xs font-bold text-[#4a3918]">
            {meeting.morningSummary ||
              `発見場所：${meeting.victimRoom} ／ 通報者：${meeting.callerName}`}
          </div>
        )}

        {/* Seer memo drawer */}
        {showSeerMemo && seerReports.length > 0 && (
          <div className="bg-[#fff9db] border-b border-[#73573e]/25 px-5 py-2 flex flex-wrap gap-2 text-[11px]">
            {seerReports.map((r, idx) => (
              <span
                key={`${r.targetId}_${idx}`}
                className={`rounded px-2 py-0.5 font-bold border ${
                  r.isWolf
                    ? 'bg-[#fde4e1] border-[#d4655a]/40 text-[#9c3027]'
                    : 'bg-[#e3f2ec] border-[#6ba38d]/40 text-[#285947]'
                }`}
              >
                {r.dayOrPhase}：{r.targetName} → {r.isWolf ? '黒（人狼）' : '白（生徒）'}
              </span>
            ))}
          </div>
        )}

        {/* Body: Left Chat + Polaroids, Right Member Cards & Voting */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_1.45fr] overflow-hidden">
          {/* LEFT: Meeting Chat + Newspaper Club Photo submission */}
          <div className="flex flex-col border-b md:border-b-0 md:border-r border-[#73573e]/25 min-h-[180px] bg-white/60">
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 school-scroll school-scroll-dark text-xs">
              {chat
                .filter((m) => !m.ghostOnly || !myAlive)
                .slice(-36)
                .map((m) => (
                  <div
                    key={m.id}
                    className={
                      m.system
                        ? 'rounded bg-[#283b33]/10 px-2.5 py-1.5 text-[#283b33] font-medium'
                        : m.ghostOnly
                        ? 'rounded bg-[#5b82a6]/15 px-2.5 py-1.5 text-[#30485e]'
                        : 'leading-relaxed'
                    }
                  >
                    {!m.system && (
                      <span
                        className="font-bold mr-1.5"
                        style={{ color: m.senderColor || '#28313f' }}
                      >
                        {m.ghostOnly ? `[幽霊] ${m.senderName}` : m.senderName}:
                      </span>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))}
            </div>

            {/* Newspaper Club unsubmitted photos */}
            {myRole === 'newspaper' && unsubmittedPhotos.length > 0 && myAlive && (
              <div className="border-t border-[#73573e]/20 bg-[#f5e082]/28 px-3 py-2 flex items-center gap-2 overflow-x-auto">
                <Camera className="h-4 w-4 text-[#73573e] shrink-0" />
                {canSubmitMorePhotos ? (
                  unsubmittedPhotos.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => onSubmitPhoto(ph)}
                      className="flex items-center gap-1.5 rounded bg-[#283b33] text-[#f5ce52] px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer hover:bg-[#334d42]"
                    >
                      FILM #{String(ph.filmNo ?? 1).padStart(2, '0')} 提出（{ph.location}）
                    </button>
                  ))
                ) : (
                  <span className="text-[11px] text-[#5a5046] font-medium">
                    今会議の提出上限（1枚 / 全体最大2枚）に達しました
                  </span>
                )}
              </div>
            )}

            <form onSubmit={submitChat} className="flex border-t border-[#73573e]/25 bg-white">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={100}
                placeholder={myAlive ? '推理・アリバイを共有...' : '幽霊チャット...'}
                className="flex-1 px-3 py-2.5 text-xs focus:outline-none"
              />
              <button
                type="submit"
                aria-label="発言する"
                className="px-4 bg-[#283b33] text-[#f5ce52] hover:bg-[#324a40] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          {/* RIGHT: Submitted Polaroids + Member Voting Cards */}
          <div className="p-4 overflow-y-auto school-scroll school-scroll-dark flex flex-col gap-3">
            {meeting.submittedPhotos.length > 0 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {meeting.submittedPhotos.map((ph) => (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setZoomPhoto(ph)}
                    className="bg-white p-1.5 pb-2.5 shadow-md border border-black/15 shrink-0 anim-polaroid cursor-pointer"
                  >
                    <img
                      src={ph.dataUrl}
                      alt={`新聞部証拠写真 ${ph.location}`}
                      className="h-16 w-28 object-cover rounded-[1px]"
                    />
                    <div className="mt-1 text-[10px] font-bold text-[#28313f] text-left">
                      #{String(ph.filmNo ?? 1).padStart(2, '0')} {ph.location} · {ph.timeLabel}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Ejection Result Banner */}
            {meeting.phase === 'result' && (
              <div className="rounded-md bg-[#283b33] text-[#f1efea] p-4 text-center shadow-lg anim-pop">
                {meeting.tie || !meeting.ejectedName ? (
                  <div className="text-base font-bold text-[#f5ce52]">
                    今回はスキップ・同票のため、誰も{eliminationLabel(modeId)}になりませんでした。
                  </div>
                ) : (
                  <div>
                    <div className="text-xs text-[#f1efea]/70 mb-1">開票結果</div>
                    <div className="text-xl font-bold text-[#f5ce52]">
                      {meeting.ejectedName} が「{eliminationLabel(modeId)}」に決定
                    </div>
                    <div className="mt-1 text-xs text-[#f1efea]/85">
                      {meeting.ejectedWasWolf ? '※ 妨害者・イタズラ屋でした！' : '※ 生徒陣営でした...'}
                      {meeting.showRoleOnEject && meeting.ejectedRole
                        ? `（${roleDisplayName(meeting.ejectedRole)}）`
                        : ''}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Player Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {players.map((p) => {
                const votersForP = Object.entries(meeting.votes)
                  .filter(([, t]) => t === p.id)
                  .map(([vid]) => players.find((x) => x.id === vid)?.appearance.color || '#888');
                const votedMe = myVote === p.id;
                const isAllyWolf = isWolfRole(myRole) && myAllies.includes(p.id) && p.id !== localPlayerId;
                const seerTag = [...seerReports]
                  .reverse()
                  .find((r) => r.targetId === p.id);

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canVote || !p.alive}
                    onClick={() => onVote(p.id)}
                    className={`relative flex items-center gap-3 rounded-md border p-3 text-left transition-all ${
                      !p.alive
                        ? 'bg-black/8 border-black/10 opacity-55 cursor-not-allowed'
                        : votedMe
                        ? 'bg-[#d4655a]/20 border-[#d4655a] ring-1 ring-[#d4655a]'
                        : canVote
                        ? 'bg-white hover:bg-[#f5e082]/30 border-[#73573e]/25 cursor-pointer'
                        : 'bg-white/88 border-black/10 cursor-default'
                    }`}
                  >
                    <StudentAvatar
                      color={p.appearance.color}
                      appearance={p.appearance}
                      size={42}
                      dimmed={!p.alive}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{p.name}</span>
                        {isAllyWolf && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#d4655a]/20 text-[#9c3027]">
                            仲間
                          </span>
                        )}
                        {seerTag && (
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                              seerTag.isWolf
                                ? 'bg-[#d4655a]/20 text-[#9c3027]'
                                : 'bg-[#6ba38d]/22 text-[#285947]'
                            }`}
                          >
                            {seerTag.isWolf ? '黒' : '白'}
                          </span>
                        )}
                        {!p.alive && (
                          <span className="text-[10px] font-bold text-[#9c3027]">
                            {eliminationLabel(modeId)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        {meeting.votes[p.id] && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#3a7c64] font-bold">
                            <CheckCircle2 className="h-3 w-3" /> 投票済
                          </span>
                        )}
                        <div className="flex gap-1 ml-auto">
                          {(meeting.phase === 'tally' || meeting.phase === 'result') &&
                            votersForP.map((col, idx) => (
                              <span
                                key={idx}
                                className="h-2.5 w-2.5 rounded-full border border-white shadow-sm"
                                style={{ backgroundColor: col }}
                              />
                            ))}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Skip Vote Button */}
            <div className="mt-auto pt-2 flex items-center justify-between">
              <div className="text-xs text-[#5a5046]">
                {meeting.phase === 'result'
                  ? 'まもなく教室へ戻ります...'
                  : myVote
                  ? '投票済み（全員の投票を待っています）'
                  : myAlive
                  ? '投票先を選んでください'
                  : '観戦中'}
              </div>
              {canVote && (
                <button
                  type="button"
                  onClick={() => onVote('skip')}
                  className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#5b82a6] text-white text-xs font-bold hover:bg-[#4c7194] cursor-pointer"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  スキップ投票
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Zoomed Polaroid Evidence Lightbox */}
      {zoomPhoto && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-6"
          onClick={() => setZoomPhoto(null)}
        >
          <div className="bg-white p-4 pb-6 rounded-sm shadow-2xl max-w-md w-full text-[#28313f] anim-pop">
            <img src={zoomPhoto.dataUrl} alt={zoomPhoto.location} className="w-full rounded-[1px]" />
            <div className="mt-3 flex justify-between text-xs font-bold">
              <span>FILM #{String(zoomPhoto.filmNo ?? 1).padStart(2, '0')} · {zoomPhoto.location}</span>
              <span>{zoomPhoto.timeLabel}</span>
            </div>
            <div className="mt-1 text-[11px] text-[#6b5c4d]">撮影者：{zoomPhoto.photographerName}</div>
          </div>
        </div>
      )}
    </div>
  );
};
