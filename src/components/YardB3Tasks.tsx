import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { SpecialTaskB3Kind, TaskDifficulty } from '../game/types';
import { schoolAudio } from '../game/audio';
import { B2TaskShell } from './ClassroomB2Tasks';

export interface B3TaskProps {
  kind: SpecialTaskB3Kind;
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

export const YardB3Body: React.FC<B3TaskProps> = ({ kind, difficulty, timeBudgetSec, onFinish }) => {
  switch (kind) {
    case 'yd_line':
      return <YdLineTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_net':
      return <YdNetTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_vault':
      return <YdVaultTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_hurdle':
      return <YdHurdleTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_scoreboard':
      return <YdScoreboardTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_sand':
      return <YdSandTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_leaves':
      return <YdLeavesTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_flower':
      return <YdFlowerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_faucet':
      return <YdFaucetTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'yd_shedlock':
      return <YdShedLockTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 1. yd_line — 長距離ラインカー白線引き（石灰補充2回→曲線トレース 網羅≥90% / ハミ出し≤18%）
// =========================================================================
const YdLineTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [lime, setLime] = useState(0);
  const [cov, setCov] = useState(0);
  const [offPct, setOffPct] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitSet = useRef<Set<number>>(new Set());
  const offCountRef = useRef(0);
  const totalDrawRef = useRef(0);
  const strokesRef = useRef<Array<{ x: number; y: number; ok: boolean }>>([]);
  const drawingRef = useRef(false);

  const guidePts = useMemo(() => {
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = 28 + t * 284;
      const y = 92 + Math.sin(t * Math.PI * 1.8) * 38;
      out.push({ x, y });
    }
    return out;
  }, []);

  useEffect(() => {
    if (lime < 2 || !canvasRef.current) return;
    const ctx = setupHiDpi(canvasRef.current, 340, 176);
    ctx.fillStyle = '#9e7c58';
    ctx.fillRect(0, 0, 340, 176);
    // Track curve dotted guide
    ctx.strokeStyle = 'rgba(245,206,82,0.55)';
    ctx.lineWidth = 10;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    guidePts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    // Drawn lime marks
    strokesRef.current.forEach((s) => {
      ctx.fillStyle = s.ok ? '#f7f5f0' : '#d4655a';
      ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2); ctx.fill();
    });
  }, [lime, cov, offPct, guidePts]);

  const drawPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = getCanvasPt(canvasRef.current!, e, 340, 176);
    let minD = 999;
    guidePts.forEach((g, idx) => {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < minD) minD = d;
      if (d <= 15) hitSet.current.add(idx);
    });
    const isOk = minD <= 18;
    totalDrawRef.current++;
    if (!isOk) offCountRef.current++;
    strokesRef.current.push({ x: p.x, y: p.y, ok: isOk });
    const nextCov = Math.round((hitSet.current.size / guidePts.length) * 100);
    const nextOff = Math.round((offCountRef.current / Math.max(1, totalDrawRef.current)) * 100);
    setCov(nextCov);
    setOffPct(nextOff);
    schoolAudio.playScrub();
    if (nextOff > 18 && totalDrawRef.current > 24) {
      schoolAudio.playErrorBuzz();
      hitSet.current.clear();
      offCountRef.current = 0;
      totalDrawRef.current = 0;
      strokesRef.current = [];
      setCov(0);
      setOffPct(0);
      setMsg('ハミ出し率18%超！引き直しです');
    } else if (nextCov >= 90) {
      schoolAudio.playSnap();
      onFinish();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={lime < 2 ? `① 石灰粉補充 ${lime}/2` : `② 白線 網羅${cov}% / ハミ出し${offPct}% (≤18%)`}>
      {() => (
        <div className="space-y-2.5">
          {lime < 2 ? (
            <button type="button" onClick={() => { schoolAudio.playClick(); setLime((l) => l + 1); }} className="w-full py-6 rounded bg-[#e8e3d9] text-[#28313f] font-bold text-sm border-2 border-[#b5ab99] cursor-pointer">
              石灰タンクへ白い粉を補充（あと {2 - lime} クリック）
            </button>
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => { drawingRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); drawPoint(e); }}
              onPointerMove={(e) => { if (drawingRef.current) drawPoint(e); }}
              onPointerUp={() => { drawingRef.current = false; }}
              className="w-full rounded cursor-crosshair touch-none block"
              style={{ aspectRatio: '340 / 176' }}
            />
          )}
          {msg && <div className="text-[11px] text-center text-[#f2958b] font-bold">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 2. yd_net — ゴールネット破れ修復（対角6組ロープ編み直し→結び目3回引き締め）
// =========================================================================
const YdNetTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const pairs = useMemo(() => [0, 1, 2, 3, 4, 5], []);
  const [linked, setLinked] = useState<number[]>([]);
  const [selLeft, setSelLeft] = useState<number | null>(null);
  const [tighten, setTighten] = useState(0);
  const rightOrder = [3, 0, 5, 2, 4, 1];

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={linked.length < 6 ? `① 結び目ジグザグ接続 ${linked.length}/6` : `② 結び目引き締め ${tighten}/3`}>
      {() => (
        <div className="space-y-3">
          {linked.length < 6 ? (
            <div className="grid grid-cols-2 gap-6 rounded bg-[#1b2e26] border border-white/15 p-3">
              <div className="space-y-1.5">
                {pairs.map((p) => (
                  <button key={p} type="button" onClick={() => { schoolAudio.playClick(); setSelLeft(p); }} className={`w-full py-1.5 rounded text-xs font-bold cursor-pointer ${linked.includes(p) ? 'bg-[#3f7c66] opacity-50' : selLeft === p ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#2c384b] text-white'}`}>
                    上・左ノード #{p + 1}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                {rightOrder.map((p) => (
                  <button key={p} type="button" onClick={() => {
                    if (selLeft === p && !linked.includes(p)) {
                      schoolAudio.playTapeZip();
                      setLinked((arr) => [...arr, p]);
                      setSelLeft(null);
                    } else {
                      schoolAudio.playErrorBuzz();
                      setSelLeft(null);
                    }
                  }} className={`w-full py-1.5 rounded text-xs font-bold cursor-pointer ${linked.includes(p) ? 'bg-[#3f7c66] opacity-50' : 'bg-[#486985] text-white'}`}>
                    対角ノード #{p + 1}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => {
              schoolAudio.playSnap();
              const nt = tighten + 1;
              setTighten(nt);
              if (nt >= 3) onFinish();
            }} className="w-full py-5 rounded bg-[#6ba38d] text-[#18221e] font-bold text-sm cursor-pointer">
              最終結び目を引き締める（あと {3 - tighten} 回）
            </button>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 3. yd_vault — 跳び箱の段数積上げ＆マット敷き（下5段→上1段＋崩れ物理）
// =========================================================================
const YdVaultTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [matPlaced, setMatPlaced] = useState(false);
  const [boardPlaced, setBoardPlaced] = useState(false);
  const [stacked, setStacked] = useState<number[]>([]); // need [5,4,3,2,1]
  const [msg, setMsg] = useState<string | null>(null);
  const pool = [2, 5, 1, 4, 3];

  const addTier = (n: number) => {
    if (!matPlaced || !boardPlaced) { schoolAudio.playErrorBuzz(); setMsg('先に踏切板と安全マットを設置してください！'); return; }
    const expected = 5 - stacked.length;
    if (n !== expected) {
      schoolAudio.playShockWarn();
      setStacked([]);
      setMsg(`ガタン！順違いで崩れました。下（${5}段目）から積んでください！`);
      return;
    }
    schoolAudio.playSnap();
    setMsg(null);
    const next = [...stacked, n];
    setStacked(next);
    if (next.length === 5) onFinish();
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`設置 ${Number(matPlaced) + Number(boardPlaced)}/2 · 段数 ${stacked.length}/5`}>
      {() => (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { schoolAudio.playSnap(); setBoardPlaced(true); }} className={`py-2 rounded text-xs font-bold cursor-pointer ${boardPlaced ? 'bg-[#3f7c66]' : 'bg-[#6b5a36]'}`}>
              {boardPlaced ? '踏切板：設置済' : '① 踏切板をマークへ'}
            </button>
            <button type="button" onClick={() => { schoolAudio.playSnap(); setMatPlaced(true); }} className={`py-2 rounded text-xs font-bold cursor-pointer ${matPlaced ? 'bg-[#3f7c66]' : 'bg-[#486985]'}`}>
              {matPlaced ? '安全マット：設置済' : '① 安全マットを敷く'}
            </button>
          </div>
          <div className="flex flex-col-reverse items-center gap-1 min-h-[110px] rounded bg-[#18202c] border border-white/15 p-3">
            {stacked.map((n, i) => (
              <div key={n} className="h-4 rounded-sm border border-[#73573e] text-[9px] font-bold text-[#222] flex items-center justify-center" style={{ width: `${70 + n * 24}px`, backgroundColor: i === 4 ? '#e8dfd3' : '#c49664' }}>
                {n}段目
              </div>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {pool.map((n) => (
              <button key={n} type="button" disabled={stacked.includes(n)} onClick={() => addTier(n)} className="py-2 rounded bg-[#9e7b5b] hover:bg-[#b8926e] disabled:opacity-35 text-xs font-bold cursor-pointer">
                {n}段
              </button>
            ))}
          </div>
          {msg && <div className="text-[11px] text-center text-[#f2958b]">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 4. yd_hurdle — ハードル間隔メジャー調整（8m/16m/24m＋立て直し＋ストッパー）
// =========================================================================
const YdHurdleTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const targets = [8, 16, 24];
  const [pos, setPos] = useState([5, 19, 21]);
  const [upright, setUpright] = useState([false, false, false]);
  const [locked, setLocked] = useState([false, false, false]);

  const check = (u: boolean[], l: boolean[]) => {
    if (u.every(Boolean) && l.every(Boolean)) { schoolAudio.playSnap(); onFinish(); }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`巻尺 8m / 16m / 24m 調整＆ロック`}>
      {() => (
        <div className="space-y-2.5">
          {targets.map((t, i) => {
            const aligned = Math.abs(pos[i] - t) === 0;
            return (
              <div key={t} className="rounded bg-[#1a2230] border border-white/15 p-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between font-bold">
                  <span>第{i + 1}ハードル（目標 {t}m）</span>
                  <span className={aligned ? 'text-[#6cf0a8]' : 'text-[#f5ce52]'}>現在 {pos[i]}m</span>
                </div>
                <input type="range" min={4} max={28} value={pos[i]} onChange={(e) => {
                  const v = Number(e.target.value);
                  setPos((p) => p.map((x, idx) => (idx === i ? v : x)));
                  schoolAudio.playDialTick(0.3);
                }} className="w-full accent-[#f5ce52] touch-none" />
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" disabled={!aligned || upright[i]} onClick={() => {
                    schoolAudio.playClick();
                    const nu = upright.map((x, idx) => (idx === i ? true : x));
                    setUpright(nu); check(nu, locked);
                  }} className="py-1 rounded bg-[#486985] disabled:opacity-45 text-[11px] font-bold cursor-pointer">
                    {upright[i] ? 'バー立起OK' : 'バーを立てる'}
                  </button>
                  <button type="button" disabled={!upright[i] || locked[i]} onClick={() => {
                    schoolAudio.playSnap();
                    const nl = locked.map((x, idx) => (idx === i ? true : x));
                    setLocked(nl); check(upright, nl);
                  }} className="py-1 rounded bg-[#6ba38d] disabled:opacity-45 text-[#18221e] text-[11px] font-bold cursor-pointer">
                    {locked[i] ? 'ストッパー固定済' : 'ストッパーロック'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 5. yd_scoreboard — スコアボード＆タイマー配線設定（信号線4本→赤14/白9/02:30）
// =========================================================================
const YdScoreboardTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [wired, setWired] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [red, setRed] = useState(10);
  const [white, setWhite] = useState(6);
  const [sec, setSec] = useState(180); // target 150 (02:30)
  const wires = [
    { id: 'R', l: '赤信号', c: '#d4655a' },
    { id: 'W', l: '白信号', c: '#e8e3d9' },
    { id: 'T', l: '時計線', c: '#5b82a6' },
    { id: 'P', l: '電源線', c: '#e5b94e' },
  ];
  const allWired = wired.length === 4;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={allWired ? '② 赤14 / 白9 / 残02:30 に設定' : `① 背面信号線 ${wired.length}/4`}>
      {() => (
        <div className="space-y-3">
          {!allWired ? (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                {wires.map((w) => (
                  <button key={w.id} type="button" onClick={() => { schoolAudio.playClick(); setSel(w.id); }} style={{ backgroundColor: w.c, color: w.id === 'W' || w.id === 'P' ? '#1a202c' : '#fff' }} className={`w-full py-2 rounded text-xs font-bold cursor-pointer ${sel === w.id ? 'ring-2 ring-white' : ''} ${wired.includes(w.id) ? 'opacity-40' : ''}`}>
                    {w.l}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                {[wires[2], wires[0], wires[3], wires[1]].map((w) => (
                  <button key={w.id} type="button" onClick={() => {
                    if (sel === w.id && !wired.includes(w.id)) { schoolAudio.playSnap(); setWired((x) => [...x, w.id]); setSel(null); }
                    else schoolAudio.playErrorBuzz();
                  }} className={`w-full py-2 rounded border-2 text-xs font-bold cursor-pointer ${wired.includes(w.id) ? 'bg-[#3f7c66] border-[#6cf0a8]' : 'bg-[#1a2230] border-white/25'}`}>
                    端子：{w.l}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-center">
              <div className="grid grid-cols-3 gap-2 font-mono-code">
                <div className="rounded bg-[#1a2230] p-2">
                  <div className="text-[10px] text-[#f2958b]">赤チーム(14)</div>
                  <div className="text-xl font-bold">{red}</div>
                  <div className="flex justify-center gap-1 mt-1">
                    <button type="button" onClick={() => setRed((r) => Math.max(0, r - 1))} className="px-2 bg-white/10 rounded cursor-pointer">-</button>
                    <button type="button" onClick={() => setRed((r) => r + 1)} className="px-2 bg-white/10 rounded cursor-pointer">+</button>
                  </div>
                </div>
                <div className="rounded bg-[#1a2230] p-2">
                  <div className="text-[10px]">白チーム(9)</div>
                  <div className="text-xl font-bold">{white}</div>
                  <div className="flex justify-center gap-1 mt-1">
                    <button type="button" onClick={() => setWhite((w) => Math.max(0, w - 1))} className="px-2 bg-white/10 rounded cursor-pointer">-</button>
                    <button type="button" onClick={() => setWhite((w) => w + 1)} className="px-2 bg-white/10 rounded cursor-pointer">+</button>
                  </div>
                </div>
                <div className="rounded bg-[#1a2230] p-2">
                  <div className="text-[10px] text-[#f5ce52]">残り(02:30)</div>
                  <div className="text-base font-bold">{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</div>
                  <div className="flex justify-center gap-1 mt-1">
                    <button type="button" onClick={() => setSec((s) => Math.max(0, s - 15))} className="px-2 bg-white/10 rounded cursor-pointer">-15</button>
                    <button type="button" onClick={() => setSec((s) => s + 15)} className="px-2 bg-white/10 rounded cursor-pointer">+15</button>
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => {
                if (red === 14 && white === 9 && sec === 150) { schoolAudio.playSnap(); onFinish(); }
                else schoolAudio.playErrorBuzz();
              }} className="w-full py-2 rounded bg-[#f5ce52] text-[#1a202c] font-bold text-xs cursor-pointer">
                表示を確定する
              </button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 6. yd_sand — 砂場トンボ均し（起伏ヒートマップ平準化 フラット率≥90%）
// =========================================================================
const YdSandTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [flatPct, setFlatPct] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<Float32Array>(new Float32Array(12 * 7));
  const wiping = useRef(false);

  useEffect(() => {
    for (let i = 0; i < gridRef.current.length; i++) {
      gridRef.current[i] = Math.sin(i * 1.1) * 0.45 + 0.5;
    }
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 336, 175);
    const cw = 336 / 12;
    const ch = 175 / 7;
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 12; x++) {
        const h = gridRef.current[y * 12 + x]; // 0..1 (target 0.5)
        const r = Math.round(230 - h * 85);
        const g = Math.round(205 - h * 90);
        const b = Math.round(160 - h * 80);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
      }
    }
  });

  const rake = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = getCanvasPt(canvasRef.current!, e, 336, 175);
    const gx = (p.x / 336) * 12;
    const gy = (p.y / 175) * 7;
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 12; x++) {
        if (Math.hypot(x + 0.5 - gx, y + 0.5 - gy) < 2.2) {
          const cur = gridRef.current[y * 12 + x];
          gridRef.current[y * 12 + x] = cur + (0.5 - cur) * 0.48;
        }
      }
    }
    let flatCount = 0;
    for (let i = 0; i < gridRef.current.length; i++) {
      if (Math.abs(gridRef.current[i] - 0.5) <= 0.14) flatCount++;
    }
    const pct = Math.round((flatCount / gridRef.current.length) * 100);
    setFlatPct(pct);
    schoolAudio.playScrub();
    if (pct >= 90) { schoolAudio.playSnap(); onFinish(); }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`砂場フラット率 ${flatPct}% / 目標90%`}>
      {() => (
        <div className="space-y-2">
          <div className="text-[11px] text-[#f1efea]/80 text-center">濃い山・薄い谷をトンボで往復して平らに均してください</div>
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => { wiping.current = true; e.currentTarget.setPointerCapture(e.pointerId); rake(e); }}
            onPointerMove={(e) => { if (wiping.current) rake(e); }}
            onPointerUp={() => { wiping.current = false; }}
            className="w-full rounded border-2 border-[#8c704c] cursor-grab active:cursor-grabbing touch-none block"
            style={{ aspectRatio: '336 / 175' }}
          />
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 7. yd_leaves — 落ち葉掃き＆ゴミ分別回収（枯れ葉6枚→ちりとり＋ゴミ3種分別）
// =========================================================================
const YdLeavesTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const items = useMemo(
    () => [
      { id: 'l1', l: '枯れ葉①', kind: 'leaf' }, { id: 'l2', l: '枯れ葉②', kind: 'leaf' },
      { id: 'l3', l: '枯れ葉③', kind: 'leaf' }, { id: 'l4', l: '枯れ葉④', kind: 'leaf' },
      { id: 'l5', l: '枯れ葉⑤', kind: 'leaf' }, { id: 'l6', l: '枯れ葉⑥', kind: 'leaf' },
      { id: 'g1', l: 'ペットボトル', kind: 'pet' }, { id: 'g2', l: '空き缶', kind: 'can' },
      { id: 'g3', l: '燃える紙くず', kind: 'paper' },
    ],
    []
  );
  const [done, setDone] = useState<string[]>([]);
  const [sel, setSel] = useState<string>('l1');
  const rem = items.filter((i) => !done.includes(i.id));
  const active = rem.find((i) => i.id === sel) ?? rem[0];

  const put = (bin: string) => {
    if (!active) return;
    if (active.kind === bin) {
      schoolAudio.playSnap();
      const nd = [...done, active.id];
      setDone(nd);
      if (nd.length === items.length) onFinish();
    } else {
      schoolAudio.playErrorBuzz();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`清掃・分別 ${done.length}/${items.length}`}>
      {() => (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 justify-center rounded bg-[#232f25] p-2.5">
            {rem.map((it) => (
              <button key={it.id} type="button" onClick={() => { schoolAudio.playClick(); setSel(it.id); }} className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${active?.id === it.id ? 'bg-[#f5ce52] text-[#1a202c]' : it.kind === 'leaf' ? 'bg-[#a86238] text-white' : 'bg-[#4f6478] text-white'}`}>
                {it.l}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            <button type="button" onClick={() => put('leaf')} className="py-2.5 rounded bg-[#6b5239] font-bold cursor-pointer">ちりとり</button>
            <button type="button" onClick={() => put('pet')} className="py-2.5 rounded bg-[#4a809e] font-bold cursor-pointer">ペット</button>
            <button type="button" onClick={() => put('can')} className="py-2.5 rounded bg-[#7f8c9a] font-bold cursor-pointer">空き缶</button>
            <button type="button" onClick={() => put('paper')} className="py-2.5 rounded bg-[#9e534a] font-bold cursor-pointer">紙くず</button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 8. yd_flower — 花壇の耕作・種まき・精密水やり（3穴・各2粒・土覆い・緑帯±10%）
// =========================================================================
const YdFlowerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [holes, setHoles] = useState([
    { dug: false, seeds: 0, covered: false, water: 20 },
    { dug: false, seeds: 0, covered: false, water: 15 },
    { dug: false, seeds: 0, covered: false, water: 30 },
  ]);
  const upd = (i: number, patch: Partial<(typeof holes)[number]>) => {
    const next = holes.map((h, idx) => (idx === i ? { ...h, ...patch } : h));
    setHoles(next);
    if (next.every((h) => h.covered && h.water >= 65 && h.water <= 85)) {
      schoolAudio.playSnap();
      onFinish();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText="穴掘り→種2粒→土覆い→水位65〜85%">
      {() => (
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          {holes.map((h, i) => (
            <div key={i} className="rounded bg-[#3b2c20] border border-[#73573e] p-2 space-y-1.5 text-center">
              <div className="font-bold text-[#f5ce52]">花壇 #{i + 1}</div>
              {!h.dug ? (
                <button type="button" onClick={() => { schoolAudio.playScrub(); upd(i, { dug: true }); }} className="w-full py-1.5 rounded bg-[#8c6b47] font-bold cursor-pointer">穴を掘る</button>
              ) : h.seeds < 2 ? (
                <button type="button" onClick={() => { schoolAudio.playClick(); upd(i, { seeds: h.seeds + 1 }); }} className="w-full py-1.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">種まき ({h.seeds}/2)</button>
              ) : !h.covered ? (
                <button type="button" onClick={() => { schoolAudio.playScrub(); upd(i, { covered: true }); }} className="w-full py-1.5 rounded bg-[#73573e] font-bold cursor-pointer">土を覆う</button>
              ) : (
                <div className="space-y-1">
                  <div className={`font-mono-code font-bold ${h.water >= 65 && h.water <= 85 ? 'text-[#6cf0a8]' : 'text-[#8ec4de]'}`}>水位 {h.water}%</div>
                  <input type="range" min={0} max={100} value={h.water} onChange={(e) => { schoolAudio.playDialTick(0.2); upd(i, { water: Number(e.target.value) }); }} className="w-full accent-[#5b82a6] touch-none" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 9. yd_faucet — 外水道のパッキン締め＋ホース巻き取り（過熱よじれブレーキ制御）
// =========================================================================
const YdFaucetTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [nuts, setNuts] = useState([0, 0]);
  const [reel, setReel] = useState(0);
  const [kink, setKink] = useState(0);
  const bothFixed = nuts.every((n) => n >= 100);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={bothFixed ? `② ホース巻取 ${reel}% / よじれ負荷 ${kink}%` : '① 水漏れ蛇口2個のナット締め'}>
      {() => (
        <div className="space-y-3">
          {!bothFixed ? (
            <div className="grid grid-cols-2 gap-3">
              {nuts.map((v, i) => (
                <button key={i} type="button" onClick={() => {
                  schoolAudio.playDialTick(0.7);
                  const next = nuts.map((x, idx) => (idx === i ? Math.min(100, x + 34) : x));
                  setNuts(next);
                  if (next[i] >= 100) schoolAudio.playSnap();
                }} className="py-4 rounded bg-[#2c3f4d] border border-white/20 flex flex-col items-center gap-1 cursor-pointer">
                  <RotateCw className="h-5 w-5 text-[#8ec4de]" style={{ transform: `rotate(${v * 3.6}deg)` }} />
                  <span className="text-xs font-bold">蛇口{i + 1}: {v >= 100 ? '止水OK' : `${v}%`}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div>巻取度：{reel}%</div>
              <div className="h-3 rounded bg-white/15 overflow-hidden"><div className="h-full bg-[#6ba38d]" style={{ width: `${reel}%` }} /></div>
              <div>よじれ負荷：{kink}%</div>
              <div className="h-3 rounded bg-white/15 overflow-hidden"><div className="h-full" style={{ width: `${kink}%`, backgroundColor: kink > 70 ? '#d4655a' : '#f5ce52' }} /></div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => {
                  if (kink >= 95) { schoolAudio.playShockWarn(); return; }
                  schoolAudio.playDialTick(kink / 100);
                  const nr = Math.min(100, reel + 18);
                  const nk = Math.min(100, kink + 22);
                  setReel(nr); setKink(nk);
                  if (nr >= 100) { schoolAudio.playSnap(); onFinish(); }
                }} className="py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold cursor-pointer">リールを巻く</button>
                <button type="button" onClick={() => { schoolAudio.playClick(); setKink((k) => Math.max(0, k - 35)); }} className="py-2.5 rounded bg-[#486985] font-bold cursor-pointer">減速して伸ばす</button>
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 10. yd_shedlock — 体育倉庫の3桁ダイヤル＋3×3パターン錠解除
// =========================================================================
const YdShedLockTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [digits, setDigits] = useState([0, 0, 0]);
  const targetDigits = [4, 2, 2]; // バスケ4球・鉄棒2本・ゴール2基
  const targetPat = [0, 1, 2, 5, 8]; // ┐ L-shape top-right
  const [pat, setPat] = useState<number[]>([]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={step === 1 ? '① 3桁ダイヤル解除' : '② 3×3 パターン一筆書き'}>
      {() => (
        <div className="space-y-3 text-center">
          {step === 1 ? (
            <>
              <div className="rounded bg-[#f5e6b3] text-[#2c261d] p-2 text-[11px] font-bold">
                部活メモ：バスケ球=4（百の位） / 鉄棒=2（十の位） / ゴール=2（一の位）
              </div>
              <div className="flex justify-center gap-3">
                {digits.map((d, i) => (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <button type="button" onClick={() => {
                      schoolAudio.playDialTick(0.5);
                      const nd = digits.map((x, idx) => (idx === i ? (x + 1) % 10 : x));
                      setDigits(nd);
                      if (nd.every((v, idx) => v === targetDigits[idx])) { schoolAudio.playSnap(); setStep(2); }
                    }} className="h-7 w-11 rounded bg-white/15 cursor-pointer">▲</button>
                    <div className="h-12 w-11 rounded bg-[#141a24] border border-[#f5ce52] flex items-center justify-center font-mono-code text-xl font-bold text-[#f5ce52]">{d}</div>
                    <button type="button" onClick={() => {
                      schoolAudio.playDialTick(0.5);
                      const nd = digits.map((x, idx) => (idx === i ? (x + 9) % 10 : x));
                      setDigits(nd);
                      if (nd.every((v, idx) => v === targetDigits[idx])) { schoolAudio.playSnap(); setStep(2); }
                    }} className="h-7 w-11 rounded bg-white/15 cursor-pointer">▼</button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] text-[#f5ce52]">メモ図形：1 → 2 → 3 → 6 → 9 の順にタップ接続</div>
              <div className="grid grid-cols-3 gap-2 w-44 mx-auto">
                {Array.from({ length: 9 }).map((_, i) => (
                  <button key={i} type="button" onClick={() => {
                    schoolAudio.playBeep(480 + i * 40);
                    const next = [...pat, i];
                    const okPrefix = next.every((v, idx) => v === targetPat[idx]);
                    if (!okPrefix) { schoolAudio.playErrorBuzz(); setPat([]); return; }
                    setPat(next);
                    if (next.length === targetPat.length) { schoolAudio.playSnap(); onFinish(); }
                  }} className={`h-12 rounded-full font-bold text-xs cursor-pointer ${pat.includes(i) ? 'bg-[#6cf0a8] text-[#18221e]' : 'bg-[#2c384b] text-white border border-white/25'}`}>
                    {i + 1}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};
