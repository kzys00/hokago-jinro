import React from 'react';
import { Award, Camera, RotateCcw, Users, ZoomIn } from 'lucide-react';
import { GameOverState, PhotoEvidence, PlayerState } from '../game/types';
import { roleDisplayName } from '../game/rules';
import { formatMmSs } from '../game/gameLogic';

interface Props {
  result: GameOverState;
  players: PlayerState[];
  isHost: boolean;
  photoStore: Record<string, PhotoEvidence>;
  onOpenPhoto: (photo: PhotoEvidence) => void;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
}

export const GameOverOverlay: React.FC<Props> = ({
  result,
  players,
  isHost,
  photoStore,
  onOpenPhoto,
  onPlayAgain,
  onReturnLobby,
}) => {
  const crewWon = result.winner === 'crew';

  return (
    <div
      data-testid="gameover-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c111a]/88 backdrop-blur-md p-3 sm:p-6"
    >
      <div className="glass-panel w-full max-w-4xl max-h-[94vh] flex flex-col rounded-2xl border border-[#f1efea]/20 shadow-2xl overflow-hidden anim-pop">
        {/* HERO BANNER */}
        <div
          className={`px-6 py-6 text-center border-b border-[#f1efea]/14 ${
            crewWon
              ? 'bg-gradient-to-b from-[#2c5e4e]/75 to-[#182130]/90'
              : 'bg-gradient-to-b from-[#6e2a24]/75 to-[#182130]/90'
          }`}
        >
          <div
            className={`mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-full shadow-lg ${
              crewWon ? 'bg-[#6ba38d] text-white' : 'bg-[#d4655a] text-white'
            }`}
          >
            <Award className="h-6 w-6" />
          </div>
          <div className="text-[11px] tracking-[0.22em] text-[#f1efea]/65 uppercase">
            GAME OVER · 放課後リザルト
          </div>
          <h2 className="mt-1 font-hand text-3xl sm:text-4xl font-bold text-[#f5ce52]">
            {crewWon ? '生徒陣営の勝利！' : 'イタズラ屋の勝利！'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#f1efea]/85">{result.reasonText}</p>
          <div className="mt-3 flex items-center justify-center gap-4 text-[11px] text-[#f1efea]/70 font-mono-code">
            <span>
              生存 {result.survivors} / {result.totalPlayers}人
            </span>
            <span>·</span>
            <span>
              経過 {Math.floor(result.durationSec / 60)}:
              {String(Math.floor(result.durationSec % 60)).padStart(2, '0')}
            </span>
          </div>
        </div>

        {/* FULL 20-PLAYER ROLE REVEAL ROSTER */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="text-xs font-bold text-[#f1efea]/75 mb-3 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-[#f5ce52]" />
            全参加者・正体一覧
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {players.map((p) => {
              const role = result.roles[p.id] ?? 'student';
              const roleTone =
                role === 'prankster'
                  ? 'border-[#d4655a]/50 bg-[#d4655a]/16 text-[#f39e95]'
                  : role === 'newspaper'
                  ? 'border-[#5b82a6]/50 bg-[#5b82a6]/16 text-[#87b5df]'
                  : role === 'engineer'
                  ? 'border-[#d99b43]/50 bg-[#d99b43]/16 text-[#f5cf87]'
                  : role === 'scientist'
                  ? 'border-[#4ea59e]/50 bg-[#4ea59e]/16 text-[#8ee0d9]'
                  : 'border-[#6ba38d]/45 bg-[#6ba38d]/14 text-[#89c4ab]';

              return (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-xl border border-[#f1efea]/14 bg-[#17202e]/88 px-2.5 py-2"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[#f1efea]/65 text-xs font-bold text-white"
                    style={{ backgroundColor: p.appearance.color }}
                  >
                    {p.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-[#f1efea]">{p.name}</div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <span className={`rounded border px-1.5 py-px text-[9px] font-bold ${roleTone}`}>
                        {roleDisplayName(role)}
                      </span>
                      {!p.alive && (
                        <span className="text-[9px] text-[#f1efea]/45">脱落</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Newspaper Evidence Album (Polaroid Gallery) */}
          {result.photos.length > 0 && (
            <div className="mt-5 pt-4 border-t border-[#f1efea]/12">
              <div className="text-xs font-bold text-[#87b5df] mb-2.5 flex items-center gap-1.5">
                <Camera className="h-4 w-4" />
                放課後の証拠アルバム（{result.photos.length}枚 · タップで拡大）
              </div>
              <div className="flex flex-wrap gap-3">
                {result.photos.map((ph) => {
                  const full = photoStore[ph.id];
                  if (!full) return null;
                  return (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => onOpenPhoto(full)}
                      className="group flex w-44 flex-col rounded border border-[#d8cbb8] bg-[#f7f3ea] p-1.5 text-left text-[#2b2621] shadow-md transition hover:scale-[1.03] cursor-pointer"
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[2px] bg-[#141720]">
                        <img
                          src={full.dataUrl}
                          alt={`${ph.roomName}の証拠写真`}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-black/55 text-white">
                          <ZoomIn className="h-3 w-3" />
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                        <span className="truncate">{ph.roomName}</span>
                        <span className="font-mono-code text-[#5b5248]">{formatMmSs(ph.elapsedSec)}</span>
                      </div>
                      <div className="truncate text-[9px] text-[#665c52]">
                        撮影：{ph.photographerName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ACTION BAR */}
        <div className="flex flex-wrap items-center justify-center gap-3 px-6 py-4 border-t border-[#f1efea]/12 bg-[#101620]/70">
          {isHost && (
            <button
              type="button"
              data-testid="btn-play-again"
              onClick={onPlayAgain}
              className="inline-flex items-center gap-2 rounded-xl bg-[#e5b94e] hover:bg-[#f0c75e] px-6 py-2.5 text-sm font-bold text-[#171d27] shadow-lg cursor-pointer transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              もう一度遊ぶ
            </button>
          )}
          <button
            type="button"
            data-testid="btn-gameover-lobby"
            onClick={onReturnLobby}
            className="inline-flex items-center gap-2 rounded-xl border border-[#f1efea]/25 bg-[#232b38] hover:bg-[#313c4f] px-6 py-2.5 text-sm font-bold text-[#f1efea] cursor-pointer transition-colors"
          >
            ロビーへ戻る
          </button>
        </div>
      </div>
    </div>
  );
};
