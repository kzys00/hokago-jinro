import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FlipHorizontal2,
  Footprints,
  Shuffle,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PlayerAppearance } from '../game/types';
import {
  ACCESSORY_OPTIONS,
  BOTTOM_STYLE_OPTIONS,
  EYE_COLOR_SWATCHES,
  GENDER_PRESET_OPTIONS,
  HAIR_COLOR_SWATCHES,
  HAIR_STYLE_OPTIONS,
  LAYER_COLOR_SWATCHES,
  LAYER_STYLE_OPTIONS,
  NECK_COLOR_SWATCHES,
  NECK_STYLE_OPTIONS,
  RING_COLOR_SWATCHES,
  SKIN_TONE_SWATCHES,
  SOCK_LENGTH_OPTIONS,
  applyGenderPreset,
  randomizeAppearance,
} from '../game/appearance';
import { drawStudentCharacter } from '../game/characterRenderer';
import { schoolAudio } from '../game/audio';

interface Props {
  appearance: PlayerAppearance;
  playerName: string;
  onChange: (next: PlayerAppearance) => void;
  onClose: () => void;
}

type TabId = 'hair' | 'uniform' | 'style';

const OptionGrid: React.FC<{
  label: string;
  value: string;
  options: Array<{ id: string; label: string }>;
  onSelect: (id: string) => void;
  columns?: string;
}> = ({ label, value, options, onSelect, columns = 'grid-cols-3 sm:grid-cols-5' }) => (
  <div>
    <div className="mb-1.5 text-[11px] font-bold tracking-wider text-[#f1efea]/70">{label}</div>
    <div className={`grid gap-1.5 ${columns}`}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelect(opt.id)}
            className={`rounded-md border px-2 py-1.5 text-[11.5px] font-medium transition-all cursor-pointer truncate ${
              active
                ? 'border-[#f5ce52] bg-[#f5ce52]/18 text-[#f5ce52] shadow-[0_0_0_1px_rgba(245,206,82,0.25)]'
                : 'border-[#f1efea]/14 bg-white/[0.03] text-[#f1efea]/82 hover:bg-white/[0.08]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);

const ColorRow: React.FC<{
  label: string;
  value: string;
  swatches: string[];
  onSelect: (hex: string) => void;
}> = ({ label, value, swatches, onSelect }) => (
  <div>
    <div className="mb-1.5 text-[11px] font-bold tracking-wider text-[#f1efea]/70">{label}</div>
    <div className="flex flex-wrap gap-2">
      {swatches.map((hex) => {
        const active = value.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            aria-label={`${label} ${hex}`}
            onClick={() => onSelect(hex)}
            className={`h-7 w-7 rounded-full border-2 transition-transform cursor-pointer ${
              active
                ? 'border-[#f5ce52] scale-110 shadow-[0_0_0_2px_rgba(245,206,82,0.3)]'
                : 'border-[#f1efea]/28 hover:scale-105'
            }`}
            style={{ backgroundColor: hex }}
          />
        );
      })}
    </div>
  </div>
);

export const CharacterCustomizer: React.FC<Props> = ({
  appearance,
  playerName,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<TabId>('hair');
  const [facing, setFacing] = useState<number>(1);
  const [walking, setWalking] = useState<boolean>(false);
  const [zoomed, setZoomed] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ appearance, facing, walking, zoomed });

  useEffect(() => {
    stateRef.current = { appearance, facing, walking, zoomed };
  }, [appearance, facing, walking, zoomed]);

  // Real-time DPR-scaled mirror preview using the exact same renderer as the 2.5D classroom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let walkPhase = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || 260;
      const h = parent?.clientHeight || 340;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const renderFrame = (ts: number) => {
      const dt = Math.min(Math.max((ts - lastTs) / 1000, 0.001), 0.05);
      lastTs = ts;
      elapsed += dt;

      const { appearance: app, facing: dir, walking: isWalk, zoomed: isZoom } = stateRef.current;
      if (isWalk) walkPhase += dt * 9.5;

      const w = canvas.clientWidth || 260;
      const h = canvas.clientHeight || 340;

      // Soft warm school mirror glass interior gradient
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#E9E5DC');
      bg.addColorStop(0.55, '#D7D5CE');
      bg.addColorStop(1, '#BEB9AE');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Faint reflection of classroom wainscot behind the student
      ctx.fillStyle = 'rgba(182, 168, 148, 0.34)';
      ctx.fillRect(0, h * 0.68, w, h * 0.32);
      ctx.fillStyle = 'rgba(115, 87, 62, 0.16)';
      ctx.fillRect(0, h * 0.675, w, 3);

      // Warm sunset glint along left edge of mirror
      const sun = ctx.createLinearGradient(0, 0, w * 0.72, h * 0.8);
      sun.addColorStop(0, 'rgba(255, 224, 186, 0.36)');
      sun.addColorStop(1, 'rgba(255, 224, 186, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);

      // Subtle circular wood mat under feet when showing full body
      const baseScale = Math.min(w / 140, h / 170) * (isZoom ? 1.85 : 1.38);
      const anchorY = isZoom ? h * 1.18 : h * 0.86;

      if (!isZoom) {
        ctx.fillStyle = 'rgba(115, 87, 62, 0.14)';
        ctx.beginPath();
        ctx.ellipse(w / 2, anchorY + 4, 42 * (baseScale / 2.2), 11 * (baseScale / 2.2), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      drawStudentCharacter(ctx, w / 2, anchorY, {
        appearance: app,
        facing: dir,
        moving: isWalk,
        speedRatio: isWalk ? 0.92 : 0,
        walkPhase,
        elapsed,
        blinkSeed: 1.7,
        isLocal: true,
        scale: baseScale,
        showRing: !isZoom,
        showShadow: !isZoom,
      });

      // Diagonal glass specular sheen overlay across mirror face
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.moveTo(w * 0.14, 0);
      ctx.lineTo(w * 0.32, 0);
      ctx.lineTo(0, h * 0.44);
      ctx.lineTo(0, h * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.42, 0);
      ctx.lineTo(w * 0.48, 0);
      ctx.lineTo(0, h * 0.66);
      ctx.lineTo(0, h * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const update = (patch: Partial<PlayerAppearance>) => {
    schoolAudio.playTap();
    onChange({ ...appearance, ...patch });
  };

  const handleRandomize = () => {
    schoolAudio.playChalk();
    onChange(randomizeAppearance());
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d121a]/62 backdrop-blur-sm p-3 sm:p-5 pointer-events-auto"
      data-testid="character-customizer"
    >
      <div className="glass-panel w-full max-w-4xl max-h-[92vh] rounded-xl overflow-hidden flex flex-col md:flex-row border border-[#f5ce52]/25 shadow-2xl anim-pop">
        {/* LEFT: Wooden-Framed Standing School Mirror (姿見) */}
        <div className="flex flex-col items-center justify-center bg-[#231d19]/75 border-b md:border-b-0 md:border-r border-[#f1efea]/10 p-4 sm:p-5 md:w-[320px] shrink-0">
          <div className="mb-2 flex w-full items-center justify-between text-xs">
            <span className="font-hand font-semibold text-[#f5ce52] tracking-wider">姿見ミラー</span>
            <span className="text-[#f1efea]/75 truncate max-w-[160px]">{playerName}</span>
          </div>

          {/* Outer wooden mirror frame */}
          <div className="relative w-full max-w-[260px] h-[230px] sm:h-[290px] md:h-[340px] rounded-lg bg-wood-frame p-3 shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
            <div className="relative h-full w-full rounded-[4px] overflow-hidden border-2 border-[#5a432f] shadow-inner">
              <canvas
                ref={canvasRef}
                className="block h-full w-full"
                aria-label="キャラクターの姿見プレビュー"
              />
            </div>
            {/* Wooden stand accent pegs */}
            <div className="pointer-events-none absolute -bottom-1 left-6 right-6 h-2 rounded-b bg-[#59412d]" />
          </div>

          {/* Compact mirror camera controls */}
          <div className="mt-3 flex items-center gap-1.5 w-full max-w-[260px]">
            <button
              type="button"
              onClick={() => {
                schoolAudio.playTap();
                setFacing((d) => -d);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-[#f1efea]/16 bg-white/5 py-1.5 text-[11px] text-[#f1efea]/88 hover:bg-white/10 cursor-pointer"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              {facing > 0 ? '右向き' : '左向き'}
            </button>
            <button
              type="button"
              onClick={() => {
                schoolAudio.playTap();
                setWalking((v) => !v);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] cursor-pointer ${
                walking
                  ? 'border-[#f5ce52] bg-[#f5ce52]/16 text-[#f5ce52]'
                  : 'border-[#f1efea]/16 bg-white/5 text-[#f1efea]/88 hover:bg-white/10'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" />
              {walking ? '歩く' : '待機'}
            </button>
            <button
              type="button"
              aria-label={zoomed ? '全身表示' : '上半身ズーム'}
              onClick={() => {
                schoolAudio.playTap();
                setZoomed((v) => !v);
              }}
              className="inline-flex items-center justify-center rounded-md border border-[#f1efea]/16 bg-white/5 px-2.5 py-1.5 text-[11px] text-[#f1efea]/88 hover:bg-white/10 cursor-pointer"
            >
              {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* RIGHT: Customization Controls */}
        <div className="flex flex-1 min-h-0 flex-col bg-[#161c28]/88">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#f1efea]/12 px-5 py-3.5">
            <div>
              <h2 className="text-base font-bold text-[#f1efea]">身だしなみ・着替え</h2>
              <p className="text-[11px] text-[#f1efea]/60">変更はロビーとオンライン全員にすぐ反映されます</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="btn-random-appearance"
                onClick={handleRandomize}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#f1efea]/20 bg-white/5 px-2.5 py-1.5 text-xs text-[#f1efea]/90 hover:bg-white/10 cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5 text-[#f5ce52]" />
                ランダム
              </button>
              <button
                type="button"
                aria-label="閉じる"
                onClick={onClose}
                className="rounded-md p-1.5 text-[#f1efea]/70 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Section Tabs */}
          <div className="flex gap-1 border-b border-[#f1efea]/10 px-5 pt-2.5">
            {([
              ['hair', '髪型・顔'],
              ['uniform', '制服'],
              ['style', '小物・カラー'],
            ] as Array<[TabId, string]>).map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    schoolAudio.playTap();
                    setTab(id);
                  }}
                  className={`px-3.5 pb-2.5 pt-1 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#f5ce52] text-[#f5ce52]'
                      : 'border-transparent text-[#f1efea]/65 hover:text-[#f1efea]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 school-scroll">
            {tab === 'hair' && (
              <>
                <OptionGrid
                  label="基本プリセット"
                  value={appearance.genderPreset}
                  options={GENDER_PRESET_OPTIONS}
                  columns="grid-cols-3"
                  onSelect={(id) => {
                    schoolAudio.playTap();
                    onChange(applyGenderPreset(appearance, id as PlayerAppearance['genderPreset']));
                  }}
                />
                <OptionGrid
                  label="髪型（全16種）"
                  value={appearance.hairStyle}
                  options={HAIR_STYLE_OPTIONS}
                  columns="grid-cols-2 sm:grid-cols-4"
                  onSelect={(id) => update({ hairStyle: id as PlayerAppearance['hairStyle'] })}
                />
                <ColorRow
                  label="髪の色"
                  value={appearance.hairColor}
                  swatches={HAIR_COLOR_SWATCHES}
                  onSelect={(hairColor) => update({ hairColor })}
                />
                <ColorRow
                  label="肌の色"
                  value={appearance.skinTone}
                  swatches={SKIN_TONE_SWATCHES}
                  onSelect={(skinTone) => update({ skinTone })}
                />
                <ColorRow
                  label="瞳の色"
                  value={appearance.eyeColor}
                  swatches={EYE_COLOR_SWATCHES}
                  onSelect={(eyeColor) => update({ eyeColor })}
                />
              </>
            )}

            {tab === 'uniform' && (
              <>
                <div>
                  <div className="mb-1.5 text-[11px] font-bold tracking-wider text-[#f1efea]/70">
                    ブレザー
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => update({ blazerOn: true })}
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        appearance.blazerOn
                          ? 'border-[#f5ce52] bg-[#f5ce52]/18 text-[#f5ce52]'
                          : 'border-[#f1efea]/14 bg-white/[0.03] text-[#f1efea]/80 hover:bg-white/[0.08]'
                      }`}
                    >
                      着用する（ON）
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ blazerOn: false })}
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        !appearance.blazerOn
                          ? 'border-[#f5ce52] bg-[#f5ce52]/18 text-[#f5ce52]'
                          : 'border-[#f1efea]/14 bg-white/[0.03] text-[#f1efea]/80 hover:bg-white/[0.08]'
                      }`}
                    >
                      脱ぐ（OFF）
                    </button>
                  </div>
                </div>
                <OptionGrid
                  label="インナー"
                  value={appearance.layerStyle}
                  options={LAYER_STYLE_OPTIONS}
                  columns="grid-cols-3"
                  onSelect={(id) => update({ layerStyle: id as PlayerAppearance['layerStyle'] })}
                />
                {appearance.layerStyle !== 'none' && (
                  <ColorRow
                    label="インナーの色"
                    value={appearance.layerColor}
                    swatches={LAYER_COLOR_SWATCHES}
                    onSelect={(layerColor) => update({ layerColor })}
                  />
                )}
                <OptionGrid
                  label="ボトムス"
                  value={appearance.bottomStyle}
                  options={BOTTOM_STYLE_OPTIONS}
                  columns="grid-cols-2"
                  onSelect={(id) => update({ bottomStyle: id as PlayerAppearance['bottomStyle'] })}
                />
                <OptionGrid
                  label="首元（リボン・ネクタイ）"
                  value={appearance.neckStyle}
                  options={NECK_STYLE_OPTIONS}
                  columns="grid-cols-3"
                  onSelect={(id) => update({ neckStyle: id as PlayerAppearance['neckStyle'] })}
                />
                {appearance.neckStyle !== 'none' && (
                  <ColorRow
                    label="リボン・ネクタイの色"
                    value={appearance.neckColor}
                    swatches={NECK_COLOR_SWATCHES}
                    onSelect={(neckColor) => update({ neckColor })}
                  />
                )}
                <OptionGrid
                  label="靴下の長さ"
                  value={appearance.sockLength}
                  options={SOCK_LENGTH_OPTIONS}
                  columns="grid-cols-3"
                  onSelect={(id) => update({ sockLength: id as PlayerAppearance['sockLength'] })}
                />
              </>
            )}

            {tab === 'style' && (
              <>
                <OptionGrid
                  label="小物・アクセサリー"
                  value={appearance.accessory}
                  options={ACCESSORY_OPTIONS}
                  columns="grid-cols-2 sm:grid-cols-4"
                  onSelect={(id) => update({ accessory: id as PlayerAppearance['accessory'] })}
                />
                <ColorRow
                  label="パーソナルカラー（足元リング・エンブレム）"
                  value={appearance.color}
                  swatches={RING_COLOR_SWATCHES}
                  onSelect={(color) => update({ color })}
                />
              </>
            )}
          </div>

          {/* Footer CTA */}
          <div className="flex items-center justify-end gap-2 border-t border-[#f1efea]/12 px-5 py-3">
            <button
              type="button"
              data-testid="btn-save-appearance"
              onClick={() => {
                schoolAudio.playTap();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#f5ce52] px-5 py-2 text-xs font-bold text-[#1d2823] hover:bg-[#f9d96f] cursor-pointer transition-colors"
            >
              <Check className="h-4 w-4" />
              この姿で決まり
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
