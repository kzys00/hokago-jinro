import React, { useState } from 'react';
import { Trophy, RotateCcw, Home } from 'lucide-react';
import { GameResult, PhotoEvidence } from '../game/types';
import { eliminationLabel, isWolfRole, roleDisplayName } from '../game/rules';
import { StudentAvatar } from './StudentAvatar';

interface Props {
  result: GameResult;
  onReturnLobby: () => void;
  onReturnTitle: () => void;
}

const CONFETTI_COLORS = ['#f5ce52', '#6ba38d', '#d4655a', '#f1efea', '#5b82a6'];

export const ResultModal: React.FC<Props> = ({ result, onReturnLobby, onReturnTitle }) => {
  const studentsWon = result.winner === 'students';
  const [zoomPhoto, setZoomPhoto] = useState<PhotoEvidence | null>(null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-hidden"
      style={{
        background: studentsWon
          ? 'radial-gradient(circle at top, rgba(64,102,86,0.72), rgba(14,19,26,0.86))'
          : 'radial-gradient(circle at top, rgba(130,52,48,0.68), rgba(14,16,26,0.9))',
      }}
    >
      {/* Subtle floating celebration dots on student victory */}
      {studentsWon && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: 18 }).map((_, i) => (
            <span
              key={i}
              className="absolute block h-2.5 w-2.5 rounded-sm opacity-70 animate-bounce"
              style={{
                left: `${(i * 19) % 100}%`,
                top: `${(i * 13) % 85}%`,
                backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                animationDuration: `${2.1 + (i % 4) * 0.45}s`,
                animationDelay: `${(i % 5) * 0.18}s`,
              }}
            />
          ))}
        </div>
      )}

      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md bg-chalkboard border-[10px] border-[#73573e] p-6 sm:p-7 text-[#f1efea] shadow-2xl font-chalk anim-pop school-scroll">
        <div className="text-center border-b border-[#f1efea]/25 pb-4 mb-5">
          <Trophy
            className="h-10 w-10 mx-auto mb-2"
            style={{ color: studentsWon ? '#f5ce52' : '#d4655a' }}
          />
          <h2
            className="text-2xl sm:text-3xl font-bold tracking-wider"
            style={{ color: studentsWon ? '#f5ce52' : '#f2958b' }}
          >
            {studentsWon ? '生徒陣営の勝利！' : '人狼陣営の勝利！'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#f1efea]/82">{result.reason}</p>
        </div>

        {/* Grade-report player table */}
        <div className="space-y-2 mb-5">
          {result.players.map((p) => {
            const wolf = isWolfRole(p.role);
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded bg-white/6 px-3.5 py-2 text-sm border border-[#f1efea]/10"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <StudentAvatar
                    color={p.color}
                    appearance={p.appearance}
                    size={34}
                    dimmed={!p.alive}
                  />
                  <span className="font-bold truncate">{p.name}</span>
                  {p.isBot && <span className="text-[10px] text-[#f1efea]/50">AI</span>}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0 text-xs">
                  <span className={wolf ? 'text-[#f2958b] font-bold' : 'text-[#9bd0ba] font-bold'}>
                    {roleDisplayName(p.role)}
                  </span>
                  <span className="font-mono-code text-[#f5ce52]">
                    {p.tasksCompleted}/{p.tasksTotal}
                  </span>
                  {(p.kills ?? 0) > 0 && (
                    <span className="text-[#f2958b] text-[10.5px]">撃破{p.kills}</span>
                  )}
                  {(p.protects ?? 0) > 0 && (
                    <span className="text-[#9bd0ba] text-[10.5px]">護衛{p.protects}</span>
                  )}
                  <span className={p.alive ? 'text-[#f1efea]/75' : 'text-[#d4655a]'}>
                    {p.alive ? '生存' : eliminationLabel(result.modeId)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Newspaper Club Photos Archive */}
        {result.photos.length > 0 && (
          <div className="mb-5">
            <div className="text-xs text-[#f5ce52] mb-2">新聞部の記録写真</div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {result.photos.map((ph) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => setZoomPhoto(ph)}
                  className="bg-white p-1.5 pb-2 rounded-[1px] shrink-0 text-[#28313f] cursor-pointer text-left"
                >
                  <img src={ph.dataUrl} alt={ph.location} className="h-20 w-32 object-cover" />
                  <div className="mt-1 text-[10px] font-bold">
                    #{String(ph.filmNo ?? 1).padStart(2, '0')} {ph.location}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-3 border-t border-[#f1efea]/20">
          <button
            type="button"
            onClick={onReturnLobby}
            className="flex items-center gap-2 h-11 px-6 rounded border-2 border-[#f5ce52] text-[#f5ce52] font-bold text-sm hover:bg-[#f5ce52] hover:text-[#1e2d27] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            ロビーに戻る
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center gap-2 h-11 px-6 rounded border border-[#f1efea]/30 text-[#f1efea] font-bold text-sm hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4" />
            タイトルへ
          </button>
        </div>
      </div>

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
