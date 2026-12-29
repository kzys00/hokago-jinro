import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, Camera, Clock } from 'lucide-react';
import { PhotoEvidence } from '../game/types';
import { formatMmSs } from '../game/gameLogic';

interface PhotoLightboxProps {
  photo: PhotoEvidence;
  /** Optional subtle meeting timer shown in the top-left corner while viewing during a meeting. */
  meetingRemainingSec?: number | null;
  meetingPhaseLabel?: string | null;
  onClose: () => void;
}

/**
 * Shared zoomable Polaroid Lightbox used across:
 * 1) Post-shot toast preview
 * 2) Newspaper Club camera roll
 * 3) Meeting submitted polaroids
 * 4) Game-over evidence album
 *
 * Layering safety: stops Escape propagation and backdrop click bubbling so the meeting modal underneath NEVER closes.
 */
export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  photo,
  meetingRemainingSec,
  meetingPhaseLabel,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
  });
  const lastTapRef = useRef(0);

  // Reset zoom whenever photo changes
  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, [photo.id]);

  // Capture-phase Escape handler guarantees ONLY the lightbox closes, never underlying overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const toggleZoom = (next?: number) => {
    setZoom((prev) => {
      const target = next ?? (prev > 1.2 ? 1 : 2);
      if (target <= 1.01) {
        setOffset({ x: 0, y: 0 });
      }
      return target;
    });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setZoom((prev) => {
      const next = Math.max(1, Math.min(2.6, prev + (e.deltaY < 0 ? 0.25 : -0.25)));
      if (next <= 1.01) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1.01) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    const limit = Math.round(280 * (zoom - 1));
    setOffset({
      x: Math.max(-limit, Math.min(limit, dragRef.current.origX + dx)),
      y: Math.max(-limit, Math.min(limit, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // noop
      }
    }
  };

  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    toggleZoom();
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      toggleZoom();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  return (
    <div
      data-testid="photo-lightbox"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/78 p-3 backdrop-blur-md sm:p-6"
    >
      {/* Subtle meeting timer readout while inspecting evidence during a meeting */}
      {meetingRemainingSec !== null && meetingRemainingSec !== undefined && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed left-3 top-3 z-[72] flex items-center gap-1.5 rounded-lg border border-white/20 bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-[#F5CE52] shadow-lg backdrop-blur-md sm:left-5 sm:top-5"
        >
          <Clock className="h-3.5 w-3.5" />
          <span>{meetingPhaseLabel ?? '会議中'}</span>
          <span className="font-mono text-sm text-[#F1EFEA]">{formatMmSs(meetingRemainingSec)}</span>
        </div>
      )}

      {/* Top-right controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed right-3 top-3 z-[72] flex items-center gap-2 sm:right-5 sm:top-5"
      >
        <button
          type="button"
          onClick={() => toggleZoom(zoom > 1.2 ? 1 : 2)}
          className="flex h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-slate-950/75 px-3 text-xs font-bold text-[#F1EFEA] shadow-lg backdrop-blur-md transition hover:bg-slate-800/90"
        >
          {zoom > 1.2 ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          <span>{zoom > 1.2 ? '1x' : '2x'}</span>
        </button>
        <button
          type="button"
          aria-label="閉じる"
          data-testid="lightbox-close-btn"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-slate-950/80 text-[#F1EFEA] shadow-lg backdrop-blur-md transition hover:bg-[#D4655A]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Polaroid frame (max 88vw / 88vh preserving 16:9 ratio) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[88vh] max-w-[92vw] flex-col rounded-md border border-[#D8CBB8] bg-[#F7F3EA] p-2.5 shadow-[0_24px_70px_rgba(0,0,0,0.62)] sm:max-w-[86vw] sm:p-4"
      >
        {/* Masking tape accent */}
        <div className="pointer-events-none absolute -top-2.5 left-1/2 h-4 w-24 -translate-x-1/2 rotate-[-1.2deg] rounded-[2px] bg-[#E8DCB8]/85 shadow-sm" />

        {/* Viewport container for zoom & pan */}
        <div
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchEnd={handleTouchEnd}
          className={`relative overflow-hidden rounded-[3px] border border-[#D4C7B2] bg-[#141720] ${
            zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
          style={{
            width: 'min(82vw, 1100px)',
            aspectRatio: '16 / 9',
            maxHeight: '68vh',
          }}
        >
          <img
            src={photo.dataUrl}
            alt={`証拠写真 #${photo.photoIndex} - ${photo.roomName}`}
            draggable={false}
            onClick={handleImageClick}
            className="h-full w-full select-none object-contain transition-transform duration-150 ease-out"
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          />
          {photo.width > 0 && (
            <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-[#F1EFEA]/85">
              {photo.width}×{photo.height} · {Math.max(1, Math.round(photo.sizeBytes / 1024))}KB
            </div>
          )}
        </div>

        {/* Notebook-style polaroid caption */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[#2B2621]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold sm:text-sm">
            <span className="inline-flex items-center gap-1 rounded bg-[#2F3F36] px-2 py-0.5 text-[11px] font-bold text-[#F5CE52]">
              <Camera className="h-3 w-3" />
              写真 #{String(photo.photoIndex).padStart(2, '0')}
            </span>
            <span>{photo.roomName}</span>
            <span className="font-mono text-[#5B5248]">{formatMmSs(photo.elapsedSec)}</span>
            <span className="text-[#5B5248]">撮影：{photo.photographerName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5B5248]">
            {photo.subjects.length === 0 ? (
              <span>写り込み：周囲の風景のみ</span>
            ) : (
              photo.subjects.map((s) => (
                <span
                  key={`${s.id}_${s.isBody}`}
                  className="inline-flex items-center gap-1 rounded border border-[#D2C4B0] bg-white/80 px-1.5 py-0.5 font-semibold"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.name}
                  {s.isBody && <span className="text-[#B8453B]">(トラップ)</span>}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="mt-1 px-1 text-right text-[10px] text-[#7D7367]">
          クリック／ダブルタップで2倍拡大 · ドラッグ移動 · Esc／背景クリックで閉じる
        </div>
      </div>
    </div>
  );
};
