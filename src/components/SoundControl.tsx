import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { schoolAudio } from '../game/audio';

interface SoundControlProps {
  compact?: boolean;
  className?: string;
  placement?: 'up' | 'down';
  onMutedChange?: (muted: boolean) => void;
}

/**
 * Reusable mute toggle + 0-100% volume slider popover linked directly to SchoolAudioEngine.
 * Syncs with localStorage automatically via schoolAudio.
 */
export function SoundControl({
  compact = false,
  className = '',
  placement = 'down',
  onMutedChange,
}: SoundControlProps) {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(() => schoolAudio.isMuted());
  const [volume, setVolume] = useState(() => Math.round(schoolAudio.getVolume() * 100));
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const toggleMute = () => {
    schoolAudio.unlock();
    const next = !muted;
    schoolAudio.setMuted(next);
    setMuted(next);
    onMutedChange?.(next);
    if (!next) schoolAudio.playTap();
  };

  const handleSlider = (nextPct: number) => {
    schoolAudio.unlock();
    setVolume(nextPct);
    const nextMuted = nextPct <= 0;
    schoolAudio.setVolume(nextPct / 100);
    if (nextMuted) {
      schoolAudio.setMuted(true);
      setMuted(true);
      onMutedChange?.(true);
    } else if (muted) {
      setMuted(false);
      onMutedChange?.(false);
    }
  };

  const effectiveMuted = muted || volume <= 0;

  return (
    <div ref={wrapRef} className={`relative inline-flex items-center gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => {
          schoolAudio.unlock();
          setOpen((v) => !v);
          schoolAudio.playTap();
        }}
        onMouseEnter={() => schoolAudio.playHover()}
        className={`flex items-center justify-center rounded-xl border border-[#8e6340]/35 bg-[#fff8ec]/90 text-[#5d3d25] shadow-sm transition hover:bg-[#fffaf2] active:scale-95 cursor-pointer ${
          compact ? 'h-9 w-9' : 'h-10 gap-1.5 px-3 text-xs font-extrabold'
        }`}
        title="音量・消音設定"
        aria-label="音量・消音設定"
        data-testid="sound-control-trigger"
      >
        {effectiveMuted ? <VolumeX className="h-4 w-4 text-[#b34432]" /> : <Volume2 className="h-4 w-4" />}
        {!compact && <span>{effectiveMuted ? '消音' : `${volume}%`}</span>}
      </button>

      {open && (
        <div
          className={`absolute right-0 z-[60] w-56 rounded-2xl border-2 border-[#7b5231]/65 bg-[#fff8eb]/98 p-3.5 text-[#3b2618] shadow-[0_14px_32px_rgba(32,18,10,0.3)] backdrop-blur-md ${
            placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
          data-testid="sound-control-popover"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#5d3d25]">効果音ボリューム</span>
            <span className="font-mono text-xs font-black text-[#c95628]">
              {effectiveMuted ? 'ミュート' : `${volume}%`}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={effectiveMuted ? 0 : volume}
            onChange={(e) => handleSlider(Number(e.target.value))}
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#e6d5bc] accent-[#c95628]"
            aria-label="効果音ボリューム"
            data-testid="sound-volume-slider"
          />

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className={`flex-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                effectiveMuted
                  ? 'border-[#b34432]/40 bg-[#fae8e4] text-[#9b2f21]'
                  : 'border-[#8e6340]/30 bg-[#f5ead7] text-[#4e3422] hover:bg-[#ecdcc2]'
              }`}
              data-testid="sound-mute-toggle"
            >
              {effectiveMuted ? '消音を解除' : 'ミュートにする'}
            </button>
            <button
              type="button"
              onClick={() => {
                schoolAudio.unlock();
                if (effectiveMuted) {
                  handleSlider(Math.max(40, volume || 55));
                }
                schoolAudio.playSchoolChime(true);
              }}
              className="rounded-xl border border-[#2d6a4f]/35 bg-[#e6f4ec] px-2.5 py-1.5 text-[11px] font-extrabold text-[#21593f] transition hover:bg-[#d5ecdf]"
            >
              試聴
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
