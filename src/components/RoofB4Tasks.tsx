import React, { useEffect, useRef, useState } from 'react';
import { TaskDifficulty } from '../game/types';
import { schoolAudio } from '../game/audio';
import { getDifficultyMultiplier } from '../game/rules';
import { B2TaskShell } from './ClassroomB2Tasks';
import type { B4TaskProps } from './GymB4Tasks';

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

export const RoofB4Body: React.FC<B4TaskProps> = ({ kind, difficulty, timeBudgetSec, onFinish }) => {
  switch (kind) {
    case 'rf_valve':
      return <RfValveTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'rf_telescope':
      return <RfTelescopeTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'rf_timer':
      return <RfTimerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'rf_sign':
      return <RfSignTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'rf_projector':
      return <RfProjectorTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'rf_darkroom':
      return <RfDarkroomTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 9. rf_valve — 給水タンク圧力バルブ順次調整（主弁→青→赤→補助弁）
// =========================================================================
const RfValveTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const order: Array<{ id: string; label: string; color: string; min: number; max: number }> = [
    { id: 'main', label: '主弁', color: '#8f98a6', min: 0.3, max: 0.5 },
    { id: 'blue', label: '青バルブ', color: '#5b82a6', min: 0.4, max: 0.6 },
    { id: 'red', label: '赤バルブ', color: '#d4655a', min: 0.2, max: 0.4 },
    { id: 'aux', label: '補助弁', color: '#6ba38d', min: 0.5, max: 0.7 },
  ];
  const [step, setStep] = useState(0);
  const [vals, setVals] = useState([0, 0, 0, 0]);
  const [msg, setMsg] = useState<string | null>(null);

  const adjust = (idx: number, v: number) => {
    if (idx !== step) {
      schoolAudio.playShockWarn();
      setVals([0, 0, 0, 0]);
      setStep(0);
      setMsg('順序ミス！蒸気放出で全圧リセット（主弁からやり直し）');
      return;
    }
    const nv = vals.map((x, i) => (i === idx ? v : x));
    setVals(nv);
    schoolAudio.playDialTick(v);
    if (v > order[idx].max + 0.12) {
      schoolAudio.playShockWarn();
      setVals([0, 0, 0, 0]);
      setStep(0);
      setMsg('超過圧警告！蒸気放出でリセットされました');
    }
  };

  const lockStep = (idx: number) => {
    const o = order[idx];
    if (idx === step && vals[idx] >= o.min && vals[idx] <= o.max) {
      schoolAudio.playSnap();
      setMsg(null);
      if (step + 1 >= order.length) onFinish();
      else setStep(step + 1);
    } else {
      schoolAudio.playErrorBuzz();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`安全手順：主弁 → 青 → 赤 → 補助弁 (${step}/4)`}>
      {() => (
        <div className="space-y-2 text-xs">
          {order.map((o, i) => {
            const done = i < step;
            const ok = vals[i] >= o.min && vals[i] <= o.max;
            return (
              <div key={o.id} className={`rounded p-2 border ${done ? 'bg-[#1f362c] border-[#6cf0a8]/60' : i === step ? 'bg-[#1f293b] border-[#f5ce52]' : 'bg-black/25 border-white/10'}`}>
                <div className="flex justify-between font-bold mb-1">
                  <span style={{ color: o.color }}>{i + 1}. {o.label} (適正 {o.min}–{o.max} MPa)</span>
                  <span className="font-mono-code">{vals[i].toFixed(2)} MPa</span>
                </div>
                <div className="flex gap-2 items-center">
                  <input type="range" min={0} max={0.9} step={0.05} value={vals[i]} disabled={done} onChange={(e) => adjust(i, Number(e.target.value))} className="flex-1 accent-[#f5ce52] touch-none" />
                  <button type="button" disabled={done || i !== step || !ok} onClick={() => lockStep(i)} className="px-2.5 py-1 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer">
                    {done ? '済' : '固定'}
                  </button>
                </div>
              </div>
            );
          })}
          {msg && <div className="text-[11px] text-center text-[#f2958b] font-bold">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 10. rf_telescope — 天体望遠鏡の座標追尾ロック（1.8s中央キープ→ロック）
// =========================================================================
const RfTelescopeTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [ra, setRa] = useState(25);
  const [dec, setDec] = useState(72);
  const [drift, setDrift] = useState(0);
  const [track, setTrack] = useState(50);
  const [hold, setHold] = useState(0);
  const [focus, setFocus] = useState(25);
  const targetRa = 62;
  const targetDec = 38;

  useEffect(() => {
    const id = window.setInterval(() => {
      setDrift((d) => Math.sin(Date.now() / 1100) * 18 + d * 0);
    }, 80);
    return () => window.clearInterval(id);
  }, []);

  const starX = 160 + (ra - targetRa) * 2.1 + drift + (track - 50) * 0.9;
  const starY = 82 + (dec - targetDec) * 1.4;
  const inside = Math.hypot(starX - 160, starY - 82) <= 22;

  useEffect(() => {
    if (!inside) { setHold(0); return; }
    const id = window.setInterval(() => {
      setHold((h) => Math.min(1800, h + 100));
    }, 100);
    return () => window.clearInterval(id);
  }, [inside]);

  const lockedReady = hold >= 1800;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={lockedReady ? '② フォーカスを80%以上へ→固定' : `① 星を十字枠内キープ ${(hold / 1000).toFixed(1)}s / 1.8s`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          <div className="relative h-40 rounded-lg bg-[#0d1420] border-2 border-[#4d627d] overflow-hidden">
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 w-11 rounded-full border-2 border-dashed" style={{ borderColor: inside ? '#6cf0a8' : '#f5ce52' }} />
            <div className="absolute inset-x-0 top-1/2 h-px bg-white/15" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
            <div
              className="absolute h-4 w-4 rounded-full bg-[#fff5cf] shadow-[0_0_12px_#f5ce52] -translate-x-1/2 -translate-y-1/2"
              style={{ left: Math.max(12, Math.min(308, starX)), top: Math.max(12, Math.min(148, starY)), filter: `blur(${Math.max(0, (82 - focus) / 24)}px)` }}
            />
            <div className="absolute top-1.5 left-2 text-[10px] font-mono-code text-[#f5ce52]">目標赤経 62 / 赤緯 38</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span>赤経X: {ra}</span>
              <input type="range" min={10} max={100} value={ra} onChange={(e) => { setRa(Number(e.target.value)); schoolAudio.playDialTick(0.2); }} className="w-full accent-[#f5ce52]" />
            </label>
            <label className="space-y-0.5">
              <span>赤緯Y: {dec}</span>
              <input type="range" min={10} max={100} value={dec} onChange={(e) => { setDec(Number(e.target.value)); schoolAudio.playDialTick(0.4); }} className="w-full accent-[#5b82a6]" />
            </label>
          </div>
          <label className="block space-y-0.5">
            <span>追尾スライダー (中央維持 {(hold / 1000).toFixed(1)}s/1.8s)</span>
            <input type="range" min={0} max={100} value={track} onChange={(e) => setTrack(Number(e.target.value))} className="w-full accent-[#6cf0a8]" />
          </label>
          <div className="flex gap-2 items-center">
            <span className="shrink-0">フォーカス {focus}%</span>
            <input type="range" min={0} max={100} value={focus} onChange={(e) => setFocus(Number(e.target.value))} className="flex-1 accent-[#e5b94e]" />
            <button type="button" disabled={!lockedReady || focus < 80} onClick={() => { schoolAudio.playSnap(); onFinish(); }} className="px-3 py-1.5 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer">
              ロック
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 11. rf_timer — 屋上プランター自動散水タイマー配線（極性4本＋7時/17時ピン）
// =========================================================================
const RfTimerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const terminals = ['太陽電池(+)', 'バッテリー(−)', 'ポンプ(+)', 'バルブ(−)'];
  const [wired, setWired] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [pins, setPins] = useState<number[]>([]);
  const [tested, setTested] = useState(false);

  const wireDone = wired.length === 4;
  const pinsOk = pins.includes(7) && pins.includes(17) && pins.length === 2;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!wireDone ? `① 極性配線 ${wired.length}/4` : '② タイマーピン 7時・17時をON'}>
      {() => (
        <div className="space-y-2.5 text-xs">
          {!wireDone ? (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                {terminals.map((t) => (
                  <button key={t} type="button" onClick={() => { schoolAudio.playClick(); setSel(t); }} className={`w-full py-2 rounded font-bold cursor-pointer ${wired.includes(t) ? 'bg-[#3f7c66] opacity-50' : sel === t ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#2c384b]'}`}>
                    {t}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                {[terminals[2], terminals[0], terminals[3], terminals[1]].map((t) => (
                  <button key={t} type="button" onClick={() => {
                    if (sel === t && !wired.includes(t)) { schoolAudio.playSnap(); setWired((w) => [...w, t]); setSel(null); }
                    else schoolAudio.playErrorBuzz();
                  }} className={`w-full py-2 rounded border font-bold cursor-pointer ${wired.includes(t) ? 'bg-[#3f7c66] border-[#6cf0a8]' : 'bg-[#1a2230] border-white/25'}`}>
                    端子: {t}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-6 gap-1">
                {[5, 6, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20].map((hr) => (
                  <button key={hr} type="button" onClick={() => {
                    schoolAudio.playClick();
                    setPins((p) => (p.includes(hr) ? p.filter((x) => x !== hr) : [...p, hr]));
                  }} className={`py-2 rounded font-mono-code font-bold cursor-pointer ${pins.includes(hr) ? 'bg-[#6cf0a8] text-[#18221e]' : 'bg-[#263245]'}`}>
                    {hr}時
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!pinsOk}
                onClick={() => { schoolAudio.playSnap(); setTested(true); window.setTimeout(onFinish, 250); }}
                className="w-full py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold disabled:opacity-40 cursor-pointer"
              >
                {tested ? '● テスト散水ランプ：緑OK！' : 'テスト散水を実行'}
              </button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 12. rf_sign — 強風で飛んだフェンス警告札の再固定（風を避けて結束バンド4本）
// =========================================================================
const RfSignTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [wind, setWind] = useState(20);
  const [placed, setPlaced] = useState(false);
  const [ties, setTies] = useState([false, false, false, false]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setWind((w) => Math.max(8, Math.min(95, Math.round(50 + Math.sin(Date.now() / 900) * 42 + (w * 0)))));
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  const gusting = wind >= 65;

  const tieCorner = (i: number) => {
    if (!placed) { schoolAudio.playErrorBuzz(); return; }
    if (gusting) {
      schoolAudio.playShockWarn();
      setMsg('突風で手が滑りました！風が65%未満に収まった隙に締めてください');
      return;
    }
    schoolAudio.playTapeZip();
    setMsg(null);
    const next = ties.map((t, idx) => (idx === i ? true : t));
    setTies(next);
    if (next.every(Boolean)) onFinish();
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`風速 ${wind}% ${gusting ? '（突風注意！）' : '（作業OK）'}`}>
      {() => (
        <div className="space-y-3 text-xs">
          <div className="h-3 rounded bg-white/15 overflow-hidden">
            <div className="h-full transition-all" style={{ width: `${wind}%`, backgroundColor: gusting ? '#d4655a' : '#6cf0a8' }} />
          </div>
          {!placed ? (
            <button type="button" onClick={() => {
              if (gusting) { schoolAudio.playErrorBuzz(); setMsg('突風中は設置できません！'); return; }
              schoolAudio.playSnap(); setPlaced(true); setMsg(null);
            }} className="w-full py-5 rounded bg-[#c97b55] font-bold cursor-pointer">
              警告プレートを金網枠へ押し当てる
            </button>
          ) : (
            <div className="rounded bg-[#f5e6b3] text-[#28313f] p-3 border-2 border-[#73573e] space-y-3">
              <div className="text-center font-bold text-sm">⚠ 屋上立入注意</div>
              <div className="grid grid-cols-2 gap-2">
                {['左上', '右上', '左下', '右下'].map((lbl, i) => (
                  <button key={lbl} type="button" disabled={ties[i]} onClick={() => tieCorner(i)} className={`py-2 rounded font-bold cursor-pointer ${ties[i] ? 'bg-[#3f7c66] text-white' : 'bg-[#2c384b] text-white hover:bg-[#3d4d66]'}`}>
                    {ties[i] ? `${lbl}：結束済` : `${lbl}を締める`}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msg && <div className="text-center text-[#f2958b] font-bold">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 13. rf_projector — 視聴覚プロジェクター台形＆ピント補正
// =========================================================================
const RfProjectorTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const mult = getDifficultyMultiplier(difficulty);
  const tol = Math.round(10 * mult.tolerance);
  const target = [
    { x: 52, y: 24 },
    { x: 288, y: 24 },
    { x: 288, y: 140 },
    { x: 52, y: 140 },
  ];
  const [corners, setCorners] = useState([
    { x: 76, y: 40 },
    { x: 268, y: 36 },
    { x: 298, y: 122 },
    { x: 40, y: 126 },
  ]);
  const [focus, setFocus] = useState(20);
  const dragIdx = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const aligned = corners.every((c, i) => Math.hypot(c.x - target[i].x, c.y - target[i].y) <= tol);
  const focused = Math.abs(focus - 72) <= Math.round(8 * mult.tolerance);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 340, 164);
    ctx.fillStyle = '#181f2b';
    ctx.fillRect(0, 0, 340, 164);
    // Target black guide frame
    ctx.strokeStyle = aligned ? '#6cf0a8' : '#f5ce52';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 24, 236, 116);
    // Projected quad
    ctx.fillStyle = 'rgba(241,239,234,0.88)';
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    // Sample blurred text inside
    ctx.save();
    ctx.filter = `blur(${Math.abs(focus - 72) / 14}px)`;
    ctx.fillStyle = '#243040';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('視聴覚室 テスト投影', 170, 88);
    ctx.restore();
    // Corner pins
    corners.forEach((p, i) => {
      const ok = Math.hypot(p.x - target[i].x, p.y - target[i].y) <= tol;
      ctx.fillStyle = ok ? '#6cf0a8' : '#d4655a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
    });
  }, [corners, focus, aligned, tol]);

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const i = dragIdx.current;
    if (i === null || !canvasRef.current) return;
    const p = getCanvasPt(canvasRef.current, e, 340, 164);
    setCorners((prev) => prev.map((c, idx) => (idx === i ? { x: Math.max(12, Math.min(328, p.x)), y: Math.max(12, Math.min(152, p.y)) } : c)));
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`四隅ドラッグで枠合わせ → ピント最小化`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              const p = getCanvasPt(e.currentTarget, e, 340, 164);
              let best = 0;
              let bd = 999;
              corners.forEach((c, i) => { const d = Math.hypot(c.x - p.x, c.y - p.y); if (d < bd) { bd = d; best = i; } });
              dragIdx.current = best;
              e.currentTarget.setPointerCapture(e.pointerId);
              schoolAudio.playClick();
            }}
            onPointerMove={move}
            onPointerUp={() => { dragIdx.current = null; schoolAudio.playSnap(); }}
            className="w-full rounded border border-white/20 cursor-grab active:cursor-grabbing touch-none block"
            style={{ aspectRatio: '340 / 164' }}
          />
          <div className="flex items-center gap-2">
            <span className="shrink-0">フォーカス</span>
            <input type="range" min={10} max={100} value={focus} onChange={(e) => { setFocus(Number(e.target.value)); schoolAudio.playDialTick(0.4); }} className="flex-1 accent-[#f5ce52]" />
            <button type="button" disabled={!aligned || !focused} onClick={() => { schoolAudio.playSnap(); onFinish(); }} className="px-3 py-1.5 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer">
              確定
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 14. rf_darkroom — 暗室・現像タイマー＆印画紙引き上げ
// =========================================================================
const RfDarkroomTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [stage, setStage] = useState<'ready' | 'dev' | 'stop' | 'fix' | 'hang'>('ready');
  const [sec, setSec] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (stage !== 'dev') return;
    const id = window.setInterval(() => setSec((s) => +(s + 0.1).toFixed(1)), 100);
    return () => window.clearInterval(id);
  }, [stage]);

  // Fast-feeling darkroom dev target: 3.2 - 5.2s (labeled as scaled 10-13s analog)
  const liftDev = () => {
    if (sec >= 3.0 && sec <= 5.5) {
      schoolAudio.playSnap();
      setMsg(null);
      setStage('stop');
    } else {
      schoolAudio.playErrorBuzz();
      setMsg(sec < 3.0 ? '早すぎます（白飛び）！やり直し' : '遅すぎます（黒潰れ）！やり直し');
      setSec(0);
      setStage('ready');
    }
  };

  const contrast = Math.min(1, sec / 4.2);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={stage === 'dev' ? `赤灯現像中 ${(sec * 2.6).toFixed(1)}s（適正10–13s表示）` : `暗室工程：${stage.toUpperCase()}`}>
      {() => (
        <div className="space-y-3 text-xs rounded bg-[#2b0f12] border border-[#8a2e36] p-3">
          <div className="h-24 rounded bg-[#4a161a] border border-[#a83e46] flex items-center justify-center">
            <div className="h-16 w-28 rounded bg-[#f1d6d0] flex items-center justify-center font-bold text-[#3b1216] transition-opacity" style={{ opacity: stage === 'ready' ? 0.25 : 0.25 + contrast * 0.75 }}>
              {stage === 'ready' ? '未現像' : stage === 'hang' ? '完成写真' : '校舎の影'}
            </div>
          </div>
          {stage === 'ready' && (
            <button type="button" onClick={() => { schoolAudio.playClick(); setSec(0); setStage('dev'); }} className="w-full py-2.5 rounded bg-[#a83e46] font-bold cursor-pointer">
              現像液へ印画紙を沈める
            </button>
          )}
          {stage === 'dev' && (
            <button type="button" onClick={liftDev} className="w-full py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold cursor-pointer">
              引き上げる（現在 {(sec * 2.6).toFixed(1)}秒相当 / 目標10〜13秒）
            </button>
          )}
          {stage === 'stop' && (
            <button type="button" onClick={() => { schoolAudio.playSnap(); setStage('fix'); }} className="w-full py-2.5 rounded bg-[#5b82a6] font-bold cursor-pointer">
              停止液へ移す
            </button>
          )}
          {stage === 'fix' && (
            <button type="button" onClick={() => { schoolAudio.playSnap(); setStage('hang'); }} className="w-full py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">
              定着液へ移す
            </button>
          )}
          {stage === 'hang' && (
            <button type="button" onClick={() => { schoolAudio.playSnap(); onFinish(); }} className="w-full py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold cursor-pointer">
              クリップで吊り干して完了！
            </button>
          )}
          {msg && <div className="text-center text-[#ffada6] font-bold">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};
