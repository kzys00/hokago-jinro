import React from 'react';
import { Camera, Trash2, X, ZoomIn } from 'lucide-react';
import { PhotoEvidence } from '../game/types';
import { formatMmSs } from '../game/gameLogic';

interface CameraRollModalProps {
  photos: PhotoEvidence[];
  maxPhotos?: number;
  onSelectPhoto: (photo: PhotoEvidence) => void;
  onDeletePhoto: (photoId: string) => void;
  onClose: () => void;
}

/**
 * Newspaper Club camera roll (max 3 saved shots per match).
 * Lets the player inspect, zoom, or delete unwanted captures before meetings.
 */
export const CameraRollModal: React.FC<CameraRollModalProps> = ({
  photos,
  maxPhotos = 3,
  onSelectPhoto,
  onDeletePhoto,
  onClose,
}) => {
  return (
    <div
      data-testid="camera-roll-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-[#D4C7B2]/45 bg-[#1B222E]/95 p-4 text-[#F1EFEA] shadow-2xl sm:p-5"
      >
        <div className="mb-3 flex items-center justify-between border-b border-white/15 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5B82A6]/25 text-[#A7CBE8]">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-black tracking-wide">新聞部カメラロール</div>
              <div className="text-[11px] text-[#C8C3B8]">
                保存済み {photos.length} / {maxPhotos} 枚 · 会議で全員にポラロイド公開されます
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-[#F1EFEA] transition hover:bg-[#D4655A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Array.from({ length: maxPhotos }).map((_, idx) => {
            const p = photos[idx];
            if (!p) {
              return (
                <div
                  key={`empty_${idx}`}
                  className="flex aspect-[16/11] flex-col items-center justify-center rounded-lg border border-dashed border-white/20 bg-white/5 text-center text-[11px] text-[#A8A39A]"
                >
                  <Camera className="mb-1 h-5 w-5 opacity-45" />
                  <span>空きスロット {idx + 1}</span>
                </div>
              );
            }
            return (
              <div
                key={p.id}
                className="group relative flex flex-col rounded-md border border-[#D8CBB8] bg-[#F7F3EA] p-1.5 text-[#2B2621] shadow-md"
              >
                <button
                  type="button"
                  onClick={() => onSelectPhoto(p)}
                  className="relative aspect-[16/9] w-full overflow-hidden rounded-[2px] bg-[#141720]"
                >
                  <img
                    src={p.dataUrl}
                    alt={`${p.roomName}の証拠写真`}
                    className="h-full w-full object-cover transition duration-150 group-hover:scale-105"
                  />
                  <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded bg-black/55 text-white opacity-90">
                    <ZoomIn className="h-3.5 w-3.5" />
                  </span>
                </button>
                <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-bold">
                      #{String(p.photoIndex).padStart(2, '0')} {p.roomName}
                    </div>
                    <div className="font-mono text-[10px] text-[#665C52]">
                      {formatMmSs(p.elapsedSec)} · {p.subjects.length}名写り込み
                    </div>
                  </div>
                  <button
                    type="button"
                    title="写真を削除"
                    onClick={() => onDeletePhoto(p.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#D4655A]/15 text-[#B8453B] transition hover:bg-[#D4655A] hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
