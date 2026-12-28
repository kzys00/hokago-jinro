import React, { useEffect, useRef } from 'react';
import { Expand, X } from 'lucide-react';
import {
  COURTYARD_CENTER,
  SCHOOL_PROPS,
  SCHOOL_ROOMS,
  SCHOOL_WALLS,
  SCHOOL_WORLD_H,
  SCHOOL_WORLD_W,
} from '../game/schoolMap';
import { LiveMinimapTelemetry } from '../game/schoolCanvas';

interface Props {
  expanded: boolean;
  onToggleExpand: () => void;
  getTelemetry: () => LiveMinimapTelemetry | null;
  currentRoomName: string;
}

function drawSchoolBlueprint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  telemetry: LiveMinimapTelemetry | null,
  showLabels: boolean,
  timeSec: number
) {
  const pad = showLabels ? 24 : 8;
  const scale = Math.min((w - pad * 2) / SCHOOL_WORLD_W, (h - pad * 2) / SCHOOL_WORLD_H);
  const ox = (w - SCHOOL_WORLD_W * scale) / 2;
  const oy = (h - SCHOOL_WORLD_H * scale) / 2;

  ctx.clearRect(0, 0, w, h);

  // Subtle architectural blueprint background
  ctx.fillStyle = showLabels ? '#182230' : 'rgba(17, 23, 34, 0.88)';
  ctx.fillRect(0, 0, w, h);

  if (showLabels) {
    ctx.strokeStyle = 'rgba(241, 239, 234, 0.05)';
    ctx.lineWidth = 1;
    const step = 32;
    ctx.beginPath();
    for (let x = 0; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Room zones
  for (const r of SCHOOL_ROOMS) {
    ctx.fillStyle =
      r.id === 'courtyard'
        ? '#3A464C'
        : r.id.startsWith('hall_')
        ? '#2B333E'
        : '#313E4E';
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Subtle colored accent strip on non-hallway rooms
    if (!r.id.startsWith('hall_')) {
      ctx.fillStyle = r.accent;
      ctx.globalAlpha = 0.24;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    }
  }

  // Light furniture blocks for recognizable room silhouettes
  ctx.fillStyle = 'rgba(241, 239, 234, 0.14)';
  for (const p of SCHOOL_PROPS) {
    if (p.kind === 'bell_stand') {
      ctx.fillStyle = 'rgba(245, 206, 82, 0.85)';
      ctx.beginPath();
      ctx.arc(p.x + p.w / 2, p.y + p.h / 2, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(241, 239, 234, 0.14)';
    } else {
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
  }

  // Walls
  ctx.fillStyle = '#E8DFCF';
  for (const wall of SCHOOL_WALLS) {
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
  }

  // Courtyard meeting bell landmark ring
  ctx.strokeStyle = 'rgba(245, 206, 82, 0.55)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(COURTYARD_CENTER.x, COURTYARD_CENTER.y, 190, 120, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Room labels (cleanly readable on expanded floor plan)
  if (showLabels) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of SCHOOL_ROOMS) {
      if (r.id === 'hall_west' || r.id === 'hall_east') continue;
      ctx.font = r.id.startsWith('hall_') ? 'bold 54px sans-serif' : 'bold 74px sans-serif';
      ctx.fillStyle = r.id.startsWith('hall_')
        ? 'rgba(241, 239, 234, 0.45)'
        : 'rgba(247, 242, 231, 0.92)';
      const ly = r.id === 'courtyard' ? r.y + r.h - 72 : r.y + r.h / 2;
      ctx.fillText(r.name, r.x + r.w / 2, ly);
    }
  }

  // Active carry task dashed arrows (amber #F5CE52 → orange #E68A3E) & pulsing rings
  if (telemetry) {
    const pulse = 0.5 + Math.sin(timeSec * 5.2) * 0.5;
    for (const route of telemetry.activeCarryRoutes ?? []) {
      const grad = ctx.createLinearGradient(route.fromX, route.fromY, route.toX, route.toY);
      grad.addColorStop(0, '#F5CE52');
      grad.addColorStop(1, '#E68A3E');

      ctx.save();
      ctx.strokeStyle = grad;
      ctx.lineWidth = showLabels ? 18 : 26;
      ctx.lineCap = 'round';
      ctx.setLineDash(showLabels ? [48, 34] : [64, 44]);
      ctx.lineDashOffset = -timeSec * 140;
      ctx.globalAlpha = route.stage === 'deliver' ? 0.96 : 0.72;
      ctx.beginPath();
      ctx.moveTo(route.fromX, route.fromY);
      ctx.lineTo(route.toX, route.toY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowhead pointing to delivery zone
      const ang = Math.atan2(route.toY - route.fromY, route.toX - route.fromX);
      const ah = showLabels ? 56 : 74;
      const ax = route.toX - Math.cos(ang) * (showLabels ? 52 : 68);
      const ay = route.toY - Math.sin(ang) * (showLabels ? 52 : 68);
      ctx.fillStyle = '#E68A3E';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - Math.cos(ang - 0.52) * ah, ay - Math.sin(ang - 0.52) * ah);
      ctx.lineTo(ax - Math.cos(ang + 0.52) * ah, ay - Math.sin(ang + 0.52) * ah);
      ctx.closePath();
      ctx.fill();

      // Pulsing ring around target destination
      const ringX = route.stage === 'deliver' ? route.toX : route.fromX;
      const ringY = route.stage === 'deliver' ? route.toY : route.fromY;
      ctx.strokeStyle = route.stage === 'deliver' ? '#E68A3E' : '#F5CE52';
      ctx.lineWidth = showLabels ? 12 : 18;
      ctx.globalAlpha = 0.45 + pulse * 0.55;
      ctx.beginPath();
      ctx.arc(ringX, ringY, (showLabels ? 58 : 76) + pulse * (showLabels ? 36 : 48), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Active task location pins
    for (const marker of telemetry.activeTasks ?? []) {
      const col = marker.stage === 'deliver' ? '#E68A3E' : '#F5CE52';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = showLabels ? 10 : 14;
      ctx.globalAlpha = 0.5 + pulse * 0.45;
      ctx.beginPath();
      ctx.arc(marker.x, marker.y, (showLabels ? 42 : 56) + pulse * 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(marker.x, marker.y, showLabels ? 26 : 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Local player's own marker & subtle vision footprint ONLY (never leaks other players!)
  if (telemetry) {
    ctx.fillStyle = 'rgba(245, 206, 82, 0.12)';
    ctx.beginPath();
    ctx.arc(telemetry.x, telemetry.y, telemetry.visionRadius * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Outer white halo
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(telemetry.x, telemetry.y, showLabels ? 64 : 84, 0, Math.PI * 2);
    ctx.fill();

    // Personal color dot
    ctx.fillStyle = telemetry.color;
    ctx.beginPath();
    ctx.arc(telemetry.x, telemetry.y, showLabels ? 48 : 62, 0, Math.PI * 2);
    ctx.fill();

    // Subtle facing arrow
    const dir = telemetry.facing < 0 ? -1 : 1;
    const tipX = telemetry.x + dir * (showLabels ? 96 : 120);
    ctx.fillStyle = '#F5CE52';
    ctx.beginPath();
    ctx.moveTo(tipX, telemetry.y);
    ctx.lineTo(telemetry.x + dir * (showLabels ? 56 : 70), telemetry.y - (showLabels ? 28 : 36));
    ctx.lineTo(telemetry.x + dir * (showLabels ? 56 : 70), telemetry.y + (showLabels ? 28 : 36));
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export const SchoolMinimap: React.FC<Props> = ({
  expanded,
  onToggleExpand,
  getTelemetry,
  currentRoomName,
}) => {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = miniCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = () => {
      const w = 176;
      const h = 112;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSchoolBlueprint(ctx, w, h, getTelemetry(), false, performance.now() / 1000);
      rafId = window.requestAnimationFrame(draw);
    };
    draw();
    return () => window.cancelAnimationFrame(rafId);
  }, [getTelemetry]);

  useEffect(() => {
    if (!expanded) return;
    const canvas = fullCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || 760;
      const h = parent?.clientHeight || 480;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSchoolBlueprint(ctx, w, h, getTelemetry(), true, performance.now() / 1000);
      rafId = window.requestAnimationFrame(draw);
    };
    draw();
    return () => window.cancelAnimationFrame(rafId);
  }, [expanded, getTelemetry]);

  return (
    <>
      {/* Compact corner minimap on tablet/desktop; clean button on narrow mobile */}
      <button
        type="button"
        data-testid="minimap-toggle-mobile"
        onClick={onToggleExpand}
        aria-label="校舎マップを表示"
        className="sm:hidden glass-panel h-9 px-2.5 rounded-md flex items-center gap-1 text-[11px] font-bold text-[#f5ce52] hover:bg-[#222c3f] transition-colors cursor-pointer pointer-events-auto"
      >
        <Expand className="h-3.5 w-3.5" />
        <span>地図</span>
      </button>

      <button
        type="button"
        data-testid="minimap-toggle"
        onClick={onToggleExpand}
        aria-label="校舎マップを拡大表示"
        className="hidden sm:block glass-panel group relative overflow-hidden rounded-lg p-1.5 border border-[#f1efea]/20 hover:border-[#f5ce52]/65 transition-colors cursor-pointer pointer-events-auto shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
      >
        <canvas ref={miniCanvasRef} className="block rounded-md" />
        <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-bold text-[#f1efea]/85">
          <span className="truncate max-w-[116px]">{currentRoomName}</span>
          <span className="inline-flex items-center gap-1 text-[#f5ce52]">
            <Expand className="h-3 w-3" />
            M
          </span>
        </div>
      </button>

      {/* Expanded full-campus blueprint modal */}
      {expanded && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#0a0f18]/72 backdrop-blur-sm p-3 sm:p-6 pointer-events-auto"
          onClick={onToggleExpand}
        >
          <div
            data-testid="expanded-minimap"
            className="glass-panel relative w-full max-w-4xl rounded-xl border border-[#f5ce52]/30 shadow-2xl overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#f1efea]/14 bg-[#141c28]/80">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#f1efea] tracking-wide">
                  校舎フロアマップ
                </h2>
                <p className="text-[11px] text-[#f1efea]/65">
                  現在地：<span className="text-[#f5ce52] font-bold">{currentRoomName}</span> · 黄色い円が現在の視界目安です
                </p>
              </div>
              <button
                type="button"
                aria-label="マップを閉じる"
                onClick={onToggleExpand}
                className="h-8 w-8 rounded-md flex items-center justify-center text-[#f1efea]/80 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative h-[58vh] min-h-[280px] max-h-[560px] w-full bg-[#182230]">
              <canvas ref={fullCanvasRef} className="block h-full w-full" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 text-[11px] text-[#f1efea]/65 bg-[#121924]/90 border-t border-[#f1efea]/10">
              <span>全10教室＋中庭・4廊下（A*自律移動＆2D視界シャドウ対応）</span>
              <span className="font-mono-code text-[#f5ce52]">M / Esc で閉じる</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
