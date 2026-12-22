import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { SpecialTaskB4Kind, TaskDifficulty } from '../game/types';
import { schoolAudio } from '../game/audio';
import { getDifficultyMultiplier } from '../game/rules';
import { B2TaskShell } from './ClassroomB2Tasks';

export interface B4TaskProps {
  kind: SpecialTaskB4Kind;
  difficulty: TaskDifficulty;
  timeBudgetSec: number;
  onFinish: () => void;
}

function setupHiDpi(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function getCanvasPt(canvas: HTMLCanvasElement, e: React.PointerEvent, w: number, h: number) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / Math.max(1, r.width)) * w,
    y: ((e.clientY - r.top) / Math.max(1, r.height)) * h,
  };
}

export const GymB4Body: React.FC<B4TaskProps> = ({ kind, difficulty, timeBudgetSec, onFinish }) => {
  switch (kind) {
    case 'gym_light':
      return <GymLightTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_cable':
      return <GymCableTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_hoop':
      return <GymHoopTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_tatami':
      return <GymTatamiTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_armor':
      return <GymArmorTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_pool_ph':
      return <GymPoolPhTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_rope':
      return <GymRopeTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'gym_lockerkey':
      return <GymLockerKeyTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 1. gym_light — ステージ照明パネル角度＆色合わせ
// =========================================================================
const GymLightTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const mult = getDifficultyMultiplier(difficulty);
  const posTol = Math.round(18 * mult.tolerance);
  const colTol = Math.round(32 * mult.tolerance);
  const sizeTol = Math.round(10 * mult.tolerance);

  const [active, setActive] = useState<'A' | 'B'>('A');
  const [spots, setSpots] = useState({
    A: { x: 250, y: 120, r: 22, cr: 140, cg: 180, cb: 230, on: false },
    B: { x: 80, y: 125, r: 46, cr: 245, cg: 165, cb: 110, on: false },
  });
  const targets = {
    A: { x: 82, y: 82, r: 30, cr: 250, cg: 205, cb: 145, label: '左演台・暖色' },
    B: { x: 188, y: 74, r: 34, cr: 240, cg: 242, cb: 245, label: '中央・白' },
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef<'A' | 'B' | null>(null);

  const isSpotMatched = (id: 'A' | 'B', s = spots[id]) => {
    const t = targets[id];
    const distOk = Math.hypot(s.x - t.x, s.y - t.y) <= posTol;
    const sizeOk = Math.abs(s.r - t.r) <= sizeTol;
    const colOk =
      Math.abs(s.cr - t.cr) <= colTol &&
      Math.abs(s.cg - t.cg) <= colTol &&
      Math.abs(s.cb - t.cb) <= colTol;
    return distOk && sizeOk && colOk;
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 340, 152);
    // Stage background
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, 340, 152);
    ctx.fillStyle = '#332920';
    ctx.fillRect(0, 114, 340, 38);
    // Stage props: left podium & center stand
    ctx.fillStyle = '#6f533a';
    ctx.fillRect(66, 70, 32, 48);
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(184, 62, 8, 56);
    ctx.beginPath();
    ctx.arc(188, 60, 7, 0, Math.PI * 2);
    ctx.fill();

    // Target dashed circles
    (['A', 'B'] as const).forEach((id) => {
      const t = targets[id];
      ctx.save();
      ctx.strokeStyle = isSpotMatched(id) ? '#6cf0a8' : id === 'A' ? '#f5ce52' : '#d8e3f0';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#f1efea';
      ctx.textAlign = 'center';
      ctx.fillText(`目標${id}`, t.x, t.y - t.r - 5);
      ctx.restore();
    });

    // Spot beams
    (['A', 'B'] as const).forEach((id) => {
      const s = spots[id];
      ctx.save();
      const grad = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r);
      grad.addColorStop(0, `rgba(${s.cr},${s.cg},${s.cb},${s.on ? 0.72 : 0.48})`);
      grad.addColorStop(1, `rgba(${s.cr},${s.cg},${s.cb},0.06)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = active === id ? '#f5ce52' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = active === id ? 2.2 : 1.2;
      ctx.stroke();
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#181c24';
      ctx.textAlign = 'center';
      ctx.fillText(id, s.x, s.y + 4);
      ctx.restore();
    });
  }, [spots, active]);

  const moveSpot = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const id = draggingRef.current;
    if (!id || !canvasRef.current) return;
    const p = getCanvasPt(canvasRef.current, e, 340, 152);
    setSpots((prev) => ({
      ...prev,
      [id]: { ...prev[id], x: Math.max(20, Math.min(320, p.x)), y: Math.max(20, Math.min(132, p.y)) },
    }));
  };

  const cur = spots[active];
  const matchedA = isSpotMatched('A');
  const matchedB = isSpotMatched('B');

  const toggleOn = (id: 'A' | 'B') => {
    if (!isSpotMatched(id)) {
      schoolAudio.playErrorBuzz();
      return;
    }
    schoolAudio.playSnap();
    setSpots((prev) => {
      const next = { ...prev, [id]: { ...prev[id], on: true } };
      if (next.A.on && next.B.on) onFinish();
      return next;
    });
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`指示票：A=${targets.A.label} / B=${targets.B.label}`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              const p = getCanvasPt(e.currentTarget, e, 340, 152);
              const dA = Math.hypot(p.x - spots.A.x, p.y - spots.A.y);
              const dB = Math.hypot(p.x - spots.B.x, p.y - spots.B.y);
              const pick = dA <= dB ? 'A' : 'B';
              draggingRef.current = pick;
              setActive(pick);
              e.currentTarget.setPointerCapture(e.pointerId);
              schoolAudio.playClick();
            }}
            onPointerMove={moveSpot}
            onPointerUp={() => {
              draggingRef.current = null;
              schoolAudio.playSnap();
            }}
            className="w-full rounded border border-white/20 cursor-grab active:cursor-grabbing touch-none block"
            style={{ aspectRatio: '340 / 152' }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            {(['A', 'B'] as const).map((id) => {
              const ok = id === 'A' ? matchedA : matchedB;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setActive(id); schoolAudio.playClick(); }}
                  className={`py-1.5 rounded font-bold cursor-pointer border ${
                    active === id ? 'border-[#f5ce52] bg-white/15' : 'border-white/15 bg-black/25'
                  }`}
                >
                  ライト{id} {spots[id].on ? '●ON' : ok ? '✓準備OK' : '…調整中'}
                </button>
              );
            })}
          </div>
          <div className="space-y-1 bg-[#18202c] rounded p-2 border border-white/10">
            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-white/10 text-[10.5px]">
              <div className="flex items-center gap-1.5">
                <span className="text-[#f1efea]/70">現在色</span>
                <span
                  className="h-3.5 w-8 rounded border border-white/30"
                  style={{ backgroundColor: `rgb(${cur.cr},${cur.cg},${cur.cb})` }}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#f5ce52]">目標色 ({targets[active].label})</span>
                <span
                  className="h-3.5 w-8 rounded border border-[#f5ce52]"
                  style={{ backgroundColor: `rgb(${targets[active].cr},${targets[active].cg},${targets[active].cb})` }}
                />
              </div>
            </div>
            <label className="flex items-center gap-2">
              <span className="w-10 text-[#f2958b]">R {cur.cr}</span>
              <input type="range" min={100} max={255} value={cur.cr} onChange={(e) => {
                const v = Number(e.target.value);
                setSpots((p) => ({ ...p, [active]: { ...p[active], cr: v, on: false } }));
                schoolAudio.playDialTick(0.2);
              }} className="flex-1 accent-[#d4655a]" />
            </label>
            <label className="flex items-center gap-2">
              <span className="w-10 text-[#9bd0ba]">G {cur.cg}</span>
              <input type="range" min={100} max={255} value={cur.cg} onChange={(e) => {
                const v = Number(e.target.value);
                setSpots((p) => ({ ...p, [active]: { ...p[active], cg: v, on: false } }));
                schoolAudio.playDialTick(0.4);
              }} className="flex-1 accent-[#6ba38d]" />
            </label>
            <label className="flex items-center gap-2">
              <span className="w-10 text-[#95b8d9]">B {cur.cb}</span>
              <input type="range" min={100} max={255} value={cur.cb} onChange={(e) => {
                const v = Number(e.target.value);
                setSpots((p) => ({ ...p, [active]: { ...p[active], cb: v, on: false } }));
                schoolAudio.playDialTick(0.6);
              }} className="flex-1 accent-[#5b82a6]" />
            </label>
            <label className="flex items-center gap-2">
              <span className="w-10 text-[#f5ce52]">絞り</span>
              <input type="range" min={18} max={50} value={cur.r} onChange={(e) => {
                const v = Number(e.target.value);
                setSpots((p) => ({ ...p, [active]: { ...p[active], r: v, on: false } }));
                schoolAudio.playDialTick(0.8);
              }} className="flex-1 accent-[#f5ce52]" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => toggleOn('A')} className={`py-2 rounded font-bold cursor-pointer ${spots.A.on ? 'bg-[#3f7c66]' : matchedA ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-white/10 text-white/60'}`}>
              スポットA 点灯
            </button>
            <button type="button" onClick={() => toggleOn('B')} className={`py-2 rounded font-bold cursor-pointer ${spots.B.on ? 'bg-[#3f7c66]' : matchedB ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-white/10 text-white/60'}`}>
              スポットB 点灯
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 2. gym_cable — マイクケーブルの8の字巻き収納（5周→マジックテープ締め）
// =========================================================================
const GymCableTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [loops, setLoops] = useState(0);
  const [strap, setStrap] = useState(0);
  const [kinkWarn, setKinkWarn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const progressRef = useRef(0);
  const lastIdxRef = useRef(0);
  const trailRef = useRef<Array<{ x: number; y: number }>>([]);

  const pathPts = useMemo(() => {
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      out.push({
        x: 170 + Math.sin(t) * 108,
        y: 88 + Math.sin(t * 2) * 46,
      });
    }
    return out;
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || loops >= 5) return;
    const ctx = setupHiDpi(c, 340, 176);
    ctx.fillStyle = '#202631';
    ctx.fillRect(0, 0, 340, 176);
    // Figure-8 dotted guide
    ctx.strokeStyle = kinkWarn ? '#d4655a' : 'rgba(245,206,82,0.55)';
    ctx.lineWidth = 5;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    // Next target checkpoint dot
    const nextPt = pathPts[(lastIdxRef.current + 4) % pathPts.length];
    ctx.fillStyle = '#6cf0a8';
    ctx.beginPath();
    ctx.arc(nextPt.x, nextPt.y, 9, 0, Math.PI * 2);
    ctx.fill();
    // Drawn cable
    if (trailRef.current.length > 1) {
      ctx.strokeStyle = '#c8cfd8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      trailRef.current.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#f1efea';
    ctx.fillText(`8の字ループ: ${loops} / 5 周`, 12, 22);
  }, [loops, kinkWarn, pathPts]);

  const trace = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || loops >= 5) return;
    const p = getCanvasPt(canvasRef.current, e, 340, 176);
    let bestI = 0;
    let bestD = 999;
    pathPts.forEach((gp, idx) => {
      const d = Math.hypot(gp.x - p.x, gp.y - p.y);
      if (d < bestD) { bestD = d; bestI = idx; }
    });
    if (bestD > 36) {
      setKinkWarn(true);
      schoolAudio.playErrorBuzz();
      return;
    }
    const delta = (bestI - lastIdxRef.current + pathPts.length) % pathPts.length;
    if (delta > 0 && delta <= 14) {
      setKinkWarn(false);
      lastIdxRef.current = bestI;
      progressRef.current += delta;
      trailRef.current = [...trailRef.current.slice(-40), p];
      schoolAudio.playScrub();
      if (progressRef.current >= pathPts.length) {
        progressRef.current -= pathPts.length;
        schoolAudio.playSnap();
        setLoops((l) => Math.min(5, l + 1));
      }
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={loops < 5 ? `① 8の字ルートに沿って巻く (${loops}/5)` : '② マジックテープバンドを右端まで締める'}>
      {() => (
        <div className="space-y-3">
          {loops < 5 ? (
            <>
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => { drawingRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); trace(e); }}
                onPointerMove={(e) => { if (drawingRef.current) trace(e); }}
                onPointerUp={() => { drawingRef.current = false; }}
                className="w-full rounded border border-white/20 cursor-crosshair touch-none block"
                style={{ aspectRatio: '340 / 176' }}
              />
              {kinkWarn && <div className="text-[11px] text-center text-[#f2958b] font-bold">折れ曲がり警告！点線ルートへ戻ってください</div>}
            </>
          ) : (
            <div className="rounded bg-[#1a2230] border border-white/20 p-4 space-y-3 text-xs">
              <div className="text-center font-bold text-[#9bd0ba]">ケーブルが綺麗に8の字にまとまりました</div>
              <input
                type="range"
                min={0}
                max={100}
                value={strap}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setStrap(v);
                  schoolAudio.playDialTick(v / 100);
                  if (v >= 95) {
                    schoolAudio.playTapeZip();
                    onFinish();
                  }
                }}
                className="w-full accent-[#f5ce52] touch-none"
              />
              <div className="text-center text-[#f5ce52] font-mono-code">マジックテープ締め付け {strap}%</div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 3. gym_hoop — バスケットリング高さ＆空気圧調整
// =========================================================================
const GymHoopTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [height, setHeight] = useState(2.85);
  const [pinned, setPinned] = useState(false);
  const [psi, setPsi] = useState(4.2);
  const [msg, setMsg] = useState<string | null>(null);

  const heightOk = Math.abs(height - 3.05) <= 0.02;
  const psiOk = psi >= 7.5 && psi <= 8.5;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!pinned ? '① リング高さ 3.05m (±0.02m) に固定' : '② 空気圧 7.5〜8.5 PSI で停止'}>
      {() => (
        <div className="space-y-3 text-xs">
          {!pinned ? (
            <div className="rounded bg-[#1a2230] border border-white/15 p-3 space-y-2.5">
              <div className="flex justify-between font-mono-code">
                <span>現在高さ</span>
                <span className={heightOk ? 'text-[#6cf0a8] font-bold' : 'text-[#f5ce52]'}>{height.toFixed(2)} m / 規定 3.05 m</span>
              </div>
              <input
                type="range"
                min={2.6}
                max={3.3}
                step={0.01}
                value={height}
                onChange={(e) => { setHeight(Number(e.target.value)); schoolAudio.playDialTick(0.3); }}
                className="w-full accent-[#f5ce52] touch-none"
              />
              <button
                type="button"
                disabled={!heightOk}
                onClick={() => { schoolAudio.playSnap(); setPinned(true); setMsg(null); }}
                className="w-full py-2 rounded bg-[#6ba38d] disabled:opacity-40 text-[#18221e] font-bold cursor-pointer"
              >
                {heightOk ? 'ロックピンを挿入して次へ' : 'クランクで 3.05m 付近へ調整'}
              </button>
            </div>
          ) : (
            <div className="rounded bg-[#1a2230] border border-white/15 p-3 space-y-3">
              <div className="relative h-6 rounded bg-black/50 border border-white/20 overflow-hidden">
                <div className="absolute inset-y-0 bg-[#3f7c66]/70 border-x border-[#6cf0a8]" style={{ left: '62.5%', width: '8.3%' }} />
                <div className="h-full transition-all" style={{ width: `${Math.min(100, (psi / 12) * 100)}%`, backgroundColor: psi > 8.5 ? '#d4655a' : psiOk ? '#6cf0a8' : '#e5b94e' }} />
              </div>
              <div className="flex justify-between font-mono-code">
                <span>圧力: {psi.toFixed(1)} PSI</span>
                <span className="text-[#6cf0a8]">適正 7.5–8.5 PSI</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => { schoolAudio.playScrub(); setPsi((v) => Math.min(11.5, +(v + 0.6).toFixed(1))); }} className="py-2.5 rounded bg-[#c97b55] font-bold cursor-pointer">
                  ポンプ押し
                </button>
                <button type="button" onClick={() => { schoolAudio.playTap(); setPsi((v) => Math.max(3.0, +(v - 0.5).toFixed(1))); }} className="py-2.5 rounded bg-[#486985] font-bold cursor-pointer">
                  空気抜き
                </button>
                <button type="button" onClick={() => {
                  if (psiOk) { schoolAudio.playSnap(); onFinish(); }
                  else { schoolAudio.playErrorBuzz(); setMsg(psi > 8.5 ? '入れすぎ！空気抜きで戻してください' : 'まだ少し柔らかいです'); }
                }} className="py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold cursor-pointer">
                  完了確認
                </button>
              </div>
              {msg && <div className="text-center text-[#f2958b]">{msg}</div>}
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 4. gym_tatami — 武道場・畳の向き揃え（祝儀敷き風・6枚90度回転）
// =========================================================================
const GymTatamiTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  // Target orientations: alternating horizontal (0) / vertical (1) pattern (祝儀敷き風)
  const target = [0, 1, 0, 1, 0, 1];
  const [rot, setRot] = useState([1, 0, 2, 0, 3, 2]); // mod 4; matching when rot[i] === target[i]

  const rotateMat = (i: number) => {
    schoolAudio.playSnap();
    const next = rot.map((v, idx) => (idx === i ? (v + 1) % 4 : v));
    setRot(next);
    if (next.every((v, idx) => v === target[idx])) {
      window.setTimeout(onFinish, 180);
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`祝儀敷き揃え ${rot.filter((v, i) => v === target[i]).length}/6 枚`}>
      {() => (
        <div className="space-y-3 text-xs">
          <div className="rounded bg-[#222d22] border border-[#6ba38d]/40 p-2 text-center text-[#d8e8c8]">
            各畳をタップして90度回転。イ草の目印矢印を <strong className="text-[#f5ce52]">↑ / → 交互（上段：→ ↑ →、下段：↑ → ↑）</strong> に揃えてください
          </div>
          <div className="grid grid-cols-3 gap-2">
            {rot.map((r, i) => {
              const ok = r === target[i];
              const arrow = ['→', '↑', '←', '↓'][r];
              const need = ['→', '↑', '←', '↓'][target[i]];
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => rotateMat(i)}
                  className={`h-20 rounded border-2 flex flex-col items-center justify-center gap-1 font-bold cursor-pointer transition-all ${
                    ok ? 'bg-[#7d9c5e] border-[#6cf0a8] text-[#142014] shadow-[0_0_10px_rgba(108,240,168,0.4)]' : 'bg-[#697d4d] border-[#2f3b26] text-[#f1efea]'
                  }`}
                >
                  <span className="text-xl leading-none">{arrow}</span>
                  <span className="text-[10px] opacity-85">畳#{i + 1} (目標 {need})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 5. gym_armor — 防具棚のセット収納（#101〜#103・小手左右確認）
// =========================================================================
const GymArmorTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const items = useMemo(
    () => [
      { id: 'men101', label: '面 #101', shelf: '101' },
      { id: 'koteL101', label: '左小手 #101', shelf: '101' },
      { id: 'do102', label: '胴 #102', shelf: '102' },
      { id: 'tare102', label: '垂 #102', shelf: '102' },
      { id: 'koteR103', label: '右小手 #103', shelf: '103' },
      { id: 'men103', label: '面 #103', shelf: '103' },
    ],
    []
  );
  const [placed, setPlaced] = useState<string[]>([]);
  const [sel, setSel] = useState<string>('men101');
  const rem = items.filter((i) => !placed.includes(i.id));
  const cur = rem.find((i) => i.id === sel) ?? rem[0];

  const put = (shelf: string) => {
    if (!cur) return;
    if (cur.shelf === shelf) {
      schoolAudio.playSnap();
      const np = [...placed, cur.id];
      setPlaced(np);
      if (np.length === items.length) onFinish();
    } else {
      schoolAudio.playErrorBuzz();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`収納済み ${placed.length}/${items.length}`}>
      {() => (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5 justify-center rounded bg-[#211d1a] border border-white/15 p-2.5">
            {rem.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => { schoolAudio.playClick(); setSel(it.id); }}
                className={`px-2.5 py-1.5 rounded font-bold cursor-pointer ${cur?.id === it.id ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#363d4f] text-white'}`}
              >
                {it.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['101', '102', '103'].map((s) => (
              <button key={s} type="button" onClick={() => put(s)} className="h-20 rounded bg-[#5c4838] hover:bg-[#735945] border-2 border-[#9e7b5b] flex flex-col items-center justify-center gap-1 font-bold cursor-pointer">
                <span className="text-[#f5ce52] font-mono-code">棚 #{s}</span>
                <span className="text-[10px] opacity-80">{placed.filter((p) => p.endsWith(s)).length} 点収納</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 6. gym_pool_ph — プールの塩素・pH比色調整（試薬各3滴→シェイク→2秒維持）
// =========================================================================
const GymPoolPhTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [dropsPh, setDropsPh] = useState(0);
  const [dropsCl, setDropsCl] = useState(0);
  const [shaken, setShaken] = useState(false);
  const [ph, setPh] = useState(6.6);
  const [cl, setCl] = useState(1.6);
  const [hold, setHold] = useState(0);

  const phOk = ph >= 7.2 && ph <= 7.6;
  const clOk = cl >= 0.4 && cl <= 1.0;

  useEffect(() => {
    if (!shaken || !phOk || !clOk) { setHold(0); return; }
    const id = window.setInterval(() => {
      setHold((h) => {
        const next = Math.min(2000, h + 100);
        if (next >= 2000) {
          schoolAudio.playSnap();
          onFinish();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [shaken, phOk, clOk, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!shaken ? `① 試薬滴下 pH:${dropsPh}/3 · 塩素:${dropsCl}/3` : `② 適正維持 ${(hold / 1000).toFixed(1)}s / 2.0s`}>
      {() => (
        <div className="space-y-3 text-xs">
          {!shaken ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { schoolAudio.playTap(); setDropsPh((d) => Math.min(3, d + 1)); }} className="py-4 rounded bg-[#4a855c] font-bold cursor-pointer">
                  pH試薬 スポイト ({dropsPh}/3滴)
                </button>
                <button type="button" onClick={() => { schoolAudio.playTap(); setDropsCl((d) => Math.min(3, d + 1)); }} className="py-4 rounded bg-[#b86d7a] font-bold cursor-pointer">
                  塩素試薬 スポイト ({dropsCl}/3滴)
                </button>
              </div>
              <button
                type="button"
                disabled={dropsPh < 3 || dropsCl < 3}
                onClick={() => { schoolAudio.playScrub(); setShaken(true); }}
                className="w-full py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold disabled:opacity-40 cursor-pointer"
              >
                比色管を振って発色させる
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 bg-[#182230] rounded p-3 border border-white/15">
              <div className="flex justify-between items-center">
                <span>pH値: <strong className={phOk ? 'text-[#6cf0a8]' : 'text-[#f5ce52]'}>{ph.toFixed(1)}</strong> (目標 7.2–7.6)</span>
                <span className="h-5 w-10 rounded border border-white/30" style={{ backgroundColor: phOk ? '#8bbf6b' : ph < 7.2 ? '#e5c158' : '#c96f5b' }} />
              </div>
              <input type="range" min={6.4} max={8.2} step={0.1} value={ph} onChange={(e) => { setPh(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="w-full accent-[#6ba38d]" />
              <div className="flex justify-between items-center">
                <span>塩素: <strong className={clOk ? 'text-[#6cf0a8]' : 'text-[#f5ce52]'}>{cl.toFixed(1)}</strong> (目標 0.4–1.0)</span>
                <span className="h-5 w-10 rounded border border-white/30" style={{ backgroundColor: clOk ? '#eab0ba' : cl < 0.4 ? '#f0ece9' : '#c44b62' }} />
              </div>
              <input type="range" min={0.1} max={1.8} step={0.1} value={cl} onChange={(e) => { setCl(Number(e.target.value)); schoolAudio.playDialTick(0.6); }} className="w-full accent-[#d08b92]" />
              <div className="h-2.5 rounded bg-white/15 overflow-hidden">
                <div className="h-full bg-[#6cf0a8] transition-all" style={{ width: `${(hold / 2000) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 7. gym_rope — コースロープの張り直し
// =========================================================================
const GymRopeTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [hooked, setHooked] = useState(false);
  const [tension, setTension] = useState(18);
  const [sway, setSway] = useState(65);
  const tensionOk = tension >= 58 && tension <= 78;

  useEffect(() => {
    if (!hooked) return;
    const id = window.setInterval(() => {
      setSway((s) => (tensionOk ? Math.max(0, s - 9) : Math.min(100, s + 4)));
    }, 150);
    return () => window.clearInterval(id);
  }, [hooked, tensionOk]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!hooked ? '① フック掛け＆安全ロック' : '② 適正張力帯で揺れを静めてストッパー'}>
      {() => (
        <div className="space-y-3 text-xs">
          {!hooked ? (
            <button type="button" onClick={() => { schoolAudio.playSnap(); setHooked(true); }} className="w-full py-6 rounded bg-[#4a7b9d] font-bold text-sm cursor-pointer">
              外れたコースロープフックを金具に掛けてロック
            </button>
          ) : (
            <div className="space-y-2.5 bg-[#182230] rounded p-3 border border-white/15">
              <div className="flex justify-between font-mono-code">
                <span>張力ウィンチ: {tension}%</span>
                <span className="text-[#6cf0a8]">適正 58–78%</span>
              </div>
              <input type="range" min={10} max={100} value={tension} onChange={(e) => { setTension(Number(e.target.value)); schoolAudio.playDialTick(0.4); }} className="w-full accent-[#f5ce52]" />
              <div className="flex justify-between font-mono-code">
                <span>水面揺れゲージ</span>
                <span>{sway}%</span>
              </div>
              <div className="h-2.5 rounded bg-white/15 overflow-hidden">
                <div className="h-full" style={{ width: `${sway}%`, backgroundColor: sway <= 25 ? '#6cf0a8' : '#d4655a' }} />
              </div>
              <button
                type="button"
                disabled={!tensionOk || sway > 25}
                onClick={() => { schoolAudio.playSnap(); onFinish(); }}
                className="w-full py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer"
              >
                {tensionOk && sway <= 25 ? 'ストッパーを下ろして完了！' : '張力維持＆揺れが落ち着くまで待機…'}
              </button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 8. gym_lockerkey — 更衣室ロッカー鍵のマスター照合（5本）
// =========================================================================
const GymLockerKeyTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const keys = useMemo(
    () => [
      { id: 'k1', pattern: '▲▼▲', hook: 'A-1', note: '返却済' },
      { id: 'k2', pattern: '▼▼▲', hook: 'A-2', note: '交換分' },
      { id: 'k3', pattern: '▲▲▼', hook: 'A-3', note: '返却済' },
      { id: 'k4', pattern: '▼▲▼', hook: 'B-1', note: '未返却→控' },
      { id: 'k5', pattern: '▲▼▼', hook: 'B-2', note: '返却済' },
    ],
    []
  );
  const [done, setDone] = useState<string[]>([]);
  const [sel, setSel] = useState('k1');
  const [checked, setChecked] = useState(false);
  const rem = keys.filter((k) => !done.includes(k.id));
  const cur = rem.find((k) => k.id === sel) ?? rem[0];

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={done.length < 5 ? `① 鍵の照合掛け直し ${done.length}/5` : '② 管理表へチェック印'}>
      {() => (
        <div className="space-y-2.5 text-xs">
          {done.length < 5 ? (
            <>
              <div className="rounded bg-[#f4efe6] text-[#28313f] p-2 text-[11px] font-mono-code">
                照合メモ：A-1(▲▼▲) / A-2(▼▼▲) / A-3(▲▲▼) / B-1(▼▲▼) / B-2(▲▼▼)
              </div>
              <div className="flex flex-wrap gap-1.5 justify-center">
                {rem.map((k) => (
                  <button key={k.id} type="button" onClick={() => { schoolAudio.playClick(); setSel(k.id); }} className={`px-2.5 py-1.5 rounded font-bold cursor-pointer ${cur?.id === k.id ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#2c384b]'}`}>
                    鍵 {k.pattern} ({k.note})
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {['A-1', 'A-2', 'A-3', 'B-1', 'B-2'].map((h) => (
                  <button key={h} type="button" onClick={() => {
                    if (cur && cur.hook === h) { schoolAudio.playSnap(); setDone((d) => [...d, cur.id]); }
                    else schoolAudio.playErrorBuzz();
                  }} className="py-3 rounded bg-[#3b4b61] hover:bg-[#4c617d] font-bold cursor-pointer flex flex-col items-center gap-0.5">
                    <RotateCw className="h-3 w-3 text-[#f5ce52]" />
                    <span>{h}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" onClick={() => {
              if (!checked) { setChecked(true); schoolAudio.playSnap(); window.setTimeout(onFinish, 200); }
            }} className="w-full py-5 rounded bg-[#6ba38d] text-[#18221e] font-bold text-sm cursor-pointer">
              {checked ? '✓ 確認印を押しました！' : '管理表に確認チェック印を押す'}
            </button>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};
