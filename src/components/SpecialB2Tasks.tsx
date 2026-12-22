import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Volume2 } from 'lucide-react';
import { TaskDifficulty } from '../game/types';
import { schoolAudio } from '../game/audio';
import { B2TaskProps, B2TaskShell } from './ClassroomB2Tasks';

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

export const SpecialB2Body: React.FC<B2TaskProps> = ({
  kind,
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  switch (kind) {
    case 'lib_ddc':
      return <LibDdcTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'lib_scanner':
      return <LibScannerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'lib_repair':
      return <LibRepairTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'art_mix':
      return <ArtMixTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'art_frame':
      return <ArtFrameTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'art_sketch':
      return <ArtSketchTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'mus_piano':
      return <MusPianoTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'mus_score':
      return <MusScoreTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'mus_tuner':
      return <MusTunerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'bc_mixer':
      return <BcMixerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'bc_script':
      return <BcScriptTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'bc_cd':
      return <BcCdTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'sci_microscope':
      return <SciMicroscopeTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'sci_balance':
      return <SciBalanceTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'sci_label':
      return <SciLabelTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 11. lib_ddc — 十進分類法ベース背表紙整列（7冊 数字昇順→五十音順＋ブックエンド）
// =========================================================================
const LibDdcTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const target = useMemo(
    () => [
      { id: '210-ア', color: '#a86f58' },
      { id: '410-ア', color: '#5b82a6' },
      { id: '410-キ', color: '#4d7396' },
      { id: '720-ス', color: '#6ba38d' },
      { id: '913-タ', color: '#c48f4d' },
      { id: '913-ナ', color: '#b57b3d' },
      { id: '930-ハ', color: '#8f5d75' },
    ],
    []
  );
  const [order, setOrder] = useState(() => [
    target[3], target[1], target[6], target[0], target[5], target[2], target[4],
  ]);
  const [sel, setSel] = useState<number | null>(null);
  const sorted = order.every((b, i) => b.id === target[i].id);

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={sorted ? '② 左端ブックエンドを押し込んで固定' : '① 数字昇順 → 五十音順でタップ入替（7冊）'}
    >
      {() => (
        <div className="space-y-3">
          <div className="flex items-end justify-center gap-1.5 rounded bg-[#231d17] border-2 border-[#6b5239] p-3 min-h-[140px]">
            {order.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  schoolAudio.playClick();
                  if (sel === null) setSel(i);
                  else {
                    const next = [...order];
                    [next[sel], next[i]] = [next[i], next[sel]];
                    setOrder(next);
                    setSel(null);
                    if (next.every((x, idx) => x.id === target[idx].id)) schoolAudio.playSnap();
                  }
                }}
                style={{ backgroundColor: b.color }}
                className={`w-10 h-28 rounded-sm border flex items-center justify-center cursor-pointer transition-transform ${
                  sel === i ? 'border-[#f5ce52] -translate-y-2 ring-2 ring-[#f5ce52]' : 'border-white/25'
                }`}
              >
                <span className="text-[11px] font-bold text-white [writing-mode:vertical-rl] tracking-wider">
                  {b.id}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!sorted}
            onClick={() => {
              schoolAudio.playSnap();
              onFinish();
            }}
            className="w-full rounded py-2.5 bg-[#6ba38d] disabled:opacity-40 text-[#18221e] text-xs font-bold cursor-pointer"
          >
            {sorted ? '左端ブックエンドを押し込む（完了）' : '請求記号を正しく並べてください'}
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 12. lib_scanner — 貸出機ロール紙交換＆適正速度バーコードスキャン4冊
// =========================================================================
const LibScannerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [coverOpen, setCoverOpen] = useState(false);
  const [coreRemoved, setCoreRemoved] = useState(false);
  const [rollSide, setRollSide] = useState<'front' | 'back'>('back');
  const [rollInserted, setRollInserted] = useState(false);
  const [scans, setScans] = useState(0);
  const [speedMsg, setSpeedMsg] = useState('バーコードを赤いスキャン線上で「ほどよい速度」で右へドラッグ');
  const dragStartRef = useRef<{ x: number; t: number } | null>(null);
  const [barX, setBarX] = useState(0);

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={step === 1 ? '① レシートロール紙交換' : `② バーコード適正速度スキャン（${scans}/4）`}
    >
      {() => (
        <div className="space-y-3">
          {step === 1 ? (
            <div className="space-y-2 text-xs">
              <button type="button" onClick={() => { schoolAudio.playClick(); setCoverOpen(true); }} className={`w-full py-2 rounded font-bold cursor-pointer ${coverOpen ? 'bg-[#3f7c66]' : 'bg-[#364459]'}`}>
                1. カバーを開ける {coverOpen ? '✓' : ''}
              </button>
              <button type="button" disabled={!coverOpen} onClick={() => { schoolAudio.playClick(); setCoreRemoved(true); }} className={`w-full py-2 rounded font-bold cursor-pointer disabled:opacity-40 ${coreRemoved ? 'bg-[#3f7c66]' : 'bg-[#364459]'}`}>
                2. 空芯を抜き取る {coreRemoved ? '✓' : ''}
              </button>
              <div className="flex gap-2">
                <button type="button" disabled={!coreRemoved} onClick={() => { schoolAudio.playClick(); setRollSide((s) => (s === 'front' ? 'back' : 'front')); }} className="flex-1 py-2 rounded bg-[#6b5a36] font-bold cursor-pointer disabled:opacity-40">
                  表裏切替（現在：{rollSide === 'front' ? '感熱面・表' : '裏'}）
                </button>
                <button type="button" disabled={!coreRemoved} onClick={() => {
                  if (rollSide !== 'front') { schoolAudio.playErrorBuzz(); return; }
                  schoolAudio.playSnap(); setRollInserted(true);
                }} className={`flex-1 py-2 rounded font-bold cursor-pointer disabled:opacity-40 ${rollInserted ? 'bg-[#3f7c66]' : 'bg-[#f5ce52] text-[#1a202c]'}`}>
                  3. 新品セット {rollInserted ? '✓' : ''}
                </button>
              </div>
              <button type="button" disabled={!rollInserted} onClick={() => { schoolAudio.playSnap(); setStep(2); }} className="w-full py-2 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer disabled:opacity-40">
                4. 先端を引き出してフタ閉鎖 → スキャンへ
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-[11px] text-[#f5ce52] text-center">{speedMsg}</div>
              <div className="relative h-20 rounded bg-[#18202c] border border-white/20 overflow-hidden flex items-center px-3">
                <div className="absolute left-1/2 top-0 bottom-0 w-1 bg-[#d4655a] shadow-[0_0_12px_#d4655a]" />
                <div
                  className="h-12 w-20 rounded bg-[#f4efe4] border border-black/30 flex items-center justify-center text-[10px] font-mono-code font-bold text-[#1a202c] cursor-grab active:cursor-grabbing select-none touch-none"
                  style={{ transform: `translateX(${barX * 2.1}px)` }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragStartRef.current = { x: e.clientX, t: performance.now() };
                  }}
                  onPointerMove={(e) => {
                    if (!dragStartRef.current) return;
                    const dx = Math.max(0, Math.min(115, e.clientX - dragStartRef.current.x));
                    setBarX(dx);
                  }}
                  onPointerUp={(e) => {
                    if (!dragStartRef.current) return;
                    const dt = (performance.now() - dragStartRef.current.t) / 1000;
                    const dx = e.clientX - dragStartRef.current.x;
                    dragStartRef.current = null;
                    setBarX(0);
                    if (dx < 80) {
                      schoolAudio.playErrorBuzz();
                      setSpeedMsg('短すぎます！赤線を右までしっかり通してください');
                    } else if (dt < 0.22) {
                      schoolAudio.playErrorBuzz();
                      setSpeedMsg('速すぎます！もう少しゆっくり通してください');
                    } else if (dt > 1.8) {
                      schoolAudio.playErrorBuzz();
                      setSpeedMsg('遅すぎます！一定のテンポでスッと通してください');
                    } else {
                      schoolAudio.playBeep(1180);
                      const next = scans + 1;
                      setScans(next);
                      setSpeedMsg(`ピッ！読み取り成功（${next}/4）`);
                      if (next >= 4) { schoolAudio.playSnap(); onFinish(); }
                    }
                  }}
                >
                  ||||| |||
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 13. lib_repair — 破れた本の補修テープ貼り（角戻し→切断→貼り→空気抜き）
// =========================================================================
const LibRepairTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [flat, setFlat] = useState(0);
  const [tapeLen, setTapeLen] = useState(25); // target 68 ± 10
  const [applyPct, setApplyPct] = useState(0);
  const [bubbles, setBubbles] = useState([true, true, true, true]);

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={
        step === 1 ? '① めくれたページ角を平らに戻す' : step === 2 ? '② 破れ長さ(68mm±10%)にテープ切断' : step === 3 ? '③ 左→右へゆっくり密着' : '④ ヘラで空気抜き擦り'
      }
    >
      {() => (
        <div className="space-y-3">
          {step === 1 && (
            <div className="space-y-2 text-center">
              <div className="text-xs text-[#f1efea]/80">折れた角スライダーを右へなぞって平らに戻してください</div>
              <input type="range" min={0} max={100} value={flat} onChange={(e) => {
                const v = Number(e.target.value); setFlat(v); schoolAudio.playScrub();
                if (v >= 95) { schoolAudio.playSnap(); setStep(2); }
              }} className="w-full accent-[#f5ce52] touch-none" />
            </div>
          )}
          {step === 2 && (
            <div className="space-y-3">
              <div className="relative h-12 rounded bg-[#f4efe4] flex items-center px-3">
                <div className="h-3 bg-[#d4655a]/45 rounded" style={{ width: '68%' }} />
                <div className="absolute left-3 h-5 border-2 border-[#6ba38d] bg-[#6ba38d]/35 rounded" style={{ width: `${tapeLen}%` }} />
              </div>
              <div className="text-[11px] font-mono-code text-center">現在 {tapeLen}mm（破れ 68mm ±7mm）</div>
              <input type="range" min={15} max={98} value={tapeLen} onChange={(e) => { setTapeLen(Number(e.target.value)); schoolAudio.playDialTick(0.4); }} className="w-full accent-[#6ba38d] touch-none" />
              <button type="button" onClick={() => {
                if (Math.abs(tapeLen - 68) <= 7) { schoolAudio.playTapeZip(); setStep(3); }
                else schoolAudio.playErrorBuzz();
              }} className="w-full py-2 rounded bg-[#f5ce52] text-[#1a202c] font-bold text-xs cursor-pointer">
                ハサミで切る
              </button>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-2 text-center">
              <div className="text-xs text-[#f1efea]/80">シワが出ないよう左→右へテープを密着させてください（{applyPct}%）</div>
              <input type="range" min={0} max={100} value={applyPct} onChange={(e) => {
                const v = Number(e.target.value); setApplyPct(v); schoolAudio.playScrub();
                if (v >= 96) { schoolAudio.playSnap(); setStep(4); }
              }} className="w-full accent-[#8ec4de] touch-none" />
            </div>
          )}
          {step === 4 && (
            <div className="grid grid-cols-4 gap-2">
              {bubbles.map((has, i) => (
                <button key={i} type="button" onClick={() => {
                  schoolAudio.playScrub();
                  const next = bubbles.map((b, idx) => (idx === i ? false : b));
                  setBubbles(next);
                  if (next.every((b) => !b)) { schoolAudio.playSnap(); onFinish(); }
                }} className={`h-14 rounded border text-[11px] font-bold cursor-pointer ${has ? 'bg-[#a3c2d9]/45 border-[#f5ce52] text-white' : 'bg-[#3f7c66] border-[#6cf0a8] text-white'}`}>
                  {has ? '気泡' : 'OK'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 14. art_mix — 3色混色＋明度再現（3ラウンド・筆ぐるぐる回転・DeltaE≤22）
// =========================================================================
const ArtMixTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const targets = useMemo(
    () => [
      { r: 214, g: 132, b: 92 },
      { r: 94, g: 162, b: 144 },
      { r: 166, g: 112, b: 184 },
    ],
    []
  );
  const [round, setRound] = useState(0);
  const [c, setC] = useState(30);
  const [m, setM] = useState(30);
  const [y, setY] = useState(30);
  const [k, setK] = useState(20);
  const [swirl, setSwirl] = useState(0);
  const limit = difficulty === 'easy' ? 32 : difficulty === 'hard' ? 19 : 22;

  const mix = {
    r: Math.round(255 * (1 - c / 100) * (1 - k / 100)),
    g: Math.round(255 * (1 - m / 100) * (1 - k / 100)),
    b: Math.round(255 * (1 - y / 100) * (1 - k / 100)),
  };
  const t = targets[round];
  const deltaE = Math.round(Math.hypot(mix.r - t.r, mix.g - t.g, mix.b - t.b));

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`調合 ${round + 1}/3 · 色差 ΔE=${deltaE} (目標≤${limit})`}>
      {() => (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="h-14 rounded border-2 border-[#f5ce52] flex items-end p-1.5 text-[10px] font-bold" style={{ backgroundColor: `rgb(${t.r},${t.g},${t.b})` }}>見本</div>
            <div className="h-14 rounded border-2 border-white/25 flex items-end p-1.5 text-[10px] font-bold" style={{ backgroundColor: `rgb(${mix.r},${mix.g},${mix.b})` }}>調合中</div>
          </div>
          {[
            { l: 'シアン(C)', v: c, s: setC, col: '#4ab0d9' },
            { l: 'マゼンタ(M)', v: m, s: setM, col: '#d4659a' },
            { l: '黄(Y)', v: y, s: setY, col: '#e5cf4e' },
            { l: '明暗(K)', v: k, s: setK, col: '#7d8694' },
          ].map((sl) => (
            <label key={sl.l} className="flex items-center gap-2 text-[11px]">
              <span className="w-20">{sl.l}</span>
              <input type="range" min={0} max={90} value={sl.v} onChange={(e) => { sl.s(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="flex-1" style={{ accentColor: sl.col }} />
            </label>
          ))}
          <button
            type="button"
            onClick={() => {
              schoolAudio.playScrub();
              const next = Math.min(100, swirl + 34);
              setSwirl(next);
              if (next >= 100) {
                if (deltaE <= limit) {
                  schoolAudio.playSnap();
                  if (round + 1 >= targets.length) onFinish();
                  else { setRound(round + 1); setSwirl(0); }
                } else {
                  schoolAudio.playErrorBuzz();
                  setSwirl(0);
                }
              }
            }}
            className="w-full py-2 rounded bg-[#6ba38d] text-[#18221e] text-xs font-bold cursor-pointer"
          >
            筆でぐるぐる混ぜて判定（{swirl}%）
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 15. art_frame — 額縁の水平吊り直し（3枚・水準器±1.5°・1.2秒キープ）
// =========================================================================
const ArtFrameTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [idx, setIdx] = useState(0);
  const [tilt, setTilt] = useState(11);
  const [hold, setHold] = useState(0);
  const timerRef = useRef<number | null>(null);
  const tol = difficulty === 'easy' ? 2.8 : difficulty === 'hard' ? 1.2 : 1.5;

  const startHold = () => {
    if (Math.abs(tilt) > tol) { schoolAudio.playErrorBuzz(); return; }
    timerRef.current = window.setInterval(() => {
      setHold((h) => {
        const nh = h + 10;
        if (nh >= 100) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          schoolAudio.playSnap();
          if (idx + 1 >= 3) onFinish();
          else { setIdx(idx + 1); setTilt(idx % 2 === 0 ? -9 : 13); }
          return 0;
        }
        return nh;
      });
    }, 115);
  };
  const stopHold = () => { if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; } setHold(0); };
  const ok = Math.abs(tilt) <= tol;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`額縁 ${idx + 1}/3 · 傾き ${tilt.toFixed(1)}° (目標±${tol}°)`}>
      {() => (
        <div className="space-y-3 text-center">
          <div className="relative h-8 rounded-full bg-[#24342d] border-2 border-[#6ba38d]/60 mx-6 flex items-center justify-center">
            <div className="h-full w-10 border-x border-[#f5ce52]" />
            <div className="absolute h-5 w-8 rounded-full transition-all" style={{ backgroundColor: ok ? '#6cf0a8' : '#f5ce52', left: `calc(50% + ${Math.max(-44, Math.min(44, tilt * 3))}% - 16px)` }} />
          </div>
          <div className="mx-auto w-36 h-20 rounded border-4 border-[#a88255] bg-[#364252] flex items-center justify-center text-xs font-bold transition-transform" style={{ transform: `rotate(${tilt}deg)` }}>
            校内展示 #{idx + 1}
          </div>
          <input type="range" min={-16} max={16} step={0.5} value={tilt} onChange={(e) => { setTilt(Number(e.target.value)); schoolAudio.playDialTick(0.2); }} className="w-full accent-[#f5ce52] touch-none" />
          <button
            type="button"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); startHold(); }}
            onPointerUp={stopHold}
            onPointerCancel={stopHold}
            className={`w-full py-2.5 rounded text-xs font-bold cursor-pointer touch-none ${ok ? 'bg-[#6ba38d] text-[#18221e]' : 'bg-white/15 text-white/60'}`}
          >
            固定ピンを1.2秒キープ押下（{hold}%）
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 16. art_sketch — 木炭デッサン枠取り＆輪郭トレース＆濃淡付け
// =========================================================================
const ArtSketchTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [frameScale, setFrameScale] = useState(55);
  const [tracePct, setTracePct] = useState(0);
  const [shadePct, setShadePct] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitSet = useRef<Set<number>>(new Set());
  const drawing = useRef(false);
  const pts = useMemo(() => {
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      out.push({ x: 160 + Math.cos(a) * 52, y: 92 + Math.sin(a) * 50 });
    }
    return out;
  }, []);

  useEffect(() => {
    if (step !== 2 || !canvasRef.current) return;
    const ctx = setupHiDpi(canvasRef.current, 320, 180);
    ctx.fillStyle = '#ece6d9';
    ctx.fillRect(0, 0, 320, 180);
    ctx.strokeStyle = 'rgba(40,40,40,0.32)';
    ctx.lineWidth = 4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    hitSet.current.forEach((i) => {
      const p = pts[i];
      ctx.fillStyle = '#222222';
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
    });
  }, [step, tracePct, pts]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={step === 1 ? '① 構図フレームを黄金比(80%付近)へ' : step === 2 ? `② 輪郭トレース ${tracePct}% / 88%` : `③ 影の濃淡付け ${shadePct}%`}>
      {() => (
        <div className="space-y-3">
          {step === 1 && (
            <div className="space-y-3 text-center">
              <div className="relative h-28 rounded bg-[#252c36] flex items-center justify-center">
                <div className="border-2 border-dashed border-[#6cf0a8]/70 w-[80%] h-[80%] flex items-center justify-center text-[10px] text-[#6cf0a8]">理想枠</div>
                <div className="absolute border-2 border-[#f5ce52] rounded" style={{ width: `${frameScale}%`, height: `${frameScale}%` }} />
              </div>
              <input type="range" min={35} max={98} value={frameScale} onChange={(e) => {
                const v = Number(e.target.value); setFrameScale(v); schoolAudio.playDialTick(0.3);
                if (Math.abs(v - 80) <= 5) { schoolAudio.playSnap(); setStep(2); }
              }} className="w-full accent-[#f5ce52] touch-none" />
            </div>
          )}
          {step === 2 && (
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const p = getCanvasPt(canvasRef.current!, e, 320, 180);
                pts.forEach((pt, idx) => {
                  if (Math.hypot(pt.x - p.x, pt.y - p.y) < 16) hitSet.current.add(idx);
                });
                const pct = Math.round((hitSet.current.size / pts.length) * 100);
                setTracePct(pct);
                schoolAudio.playScrub();
                if (pct >= 88) { schoolAudio.playSnap(); setStep(3); }
              }}
              onPointerUp={() => { drawing.current = false; }}
              className="w-full rounded cursor-crosshair touch-none block"
              style={{ aspectRatio: '320 / 180' }}
            />
          )}
          {step === 3 && (
            <div className="space-y-3 text-center">
              <div className="text-xs text-[#f1efea]/80">影の濃い側を木炭で軽くこすって濃淡を仕上げてください</div>
              <button type="button" onClick={() => {
                schoolAudio.playScrub();
                setShadePct((s) => {
                  const ns = Math.min(100, s + 25);
                  if (ns >= 100) { schoolAudio.playSnap(); onFinish(); }
                  return ns;
                });
              }} className="w-full py-3 rounded bg-[#3f3d3b] border border-white/25 text-xs font-bold cursor-pointer">
                木炭で影を塗り込む（{shadePct}%）
              </button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 17. mus_piano — 3ラウンド記憶鍵盤（4音→6音→7音）
// =========================================================================
const MusPianoTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const keys = useMemo(
    () => [
      { l: 'ド', f: 261.6 }, { l: 'レ', f: 293.7 }, { l: 'ミ', f: 329.6 },
      { l: 'ファ', f: 349.2 }, { l: 'ソ', f: 392.0 }, { l: 'ラ', f: 440.0 },
      { l: 'シ', f: 493.9 }, { l: '高ド', f: 523.3 },
    ],
    []
  );
  const rounds = useMemo(() => [[0, 2, 4, 7], [1, 3, 5, 4, 2, 0], [0, 4, 2, 5, 3, 6, 7]], []);
  const [rIdx, setRIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const playRound = (ri: number) => {
    setPlaying(true);
    setStep(0);
    const seq = rounds[ri];
    const tempo = ri === 2 ? 320 : 420;
    seq.forEach((k, i) => {
      window.setTimeout(() => {
        setLit(k);
        schoolAudio.playBeep(keys[k].f);
        window.setTimeout(() => {
          setLit(null);
          if (i === seq.length - 1) setPlaying(false);
        }, tempo * 0.65);
      }, 250 + i * tempo);
    });
  };

  useEffect(() => {
    playRound(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`記憶鍵盤 ラウンド ${rIdx + 1}/3（${rounds[rIdx].length}音）`}>
      {() => (
        <div className="space-y-3">
          <div className="grid grid-cols-8 gap-1">
            {keys.map((k, i) => (
              <button
                key={k.l}
                type="button"
                onPointerDown={() => {
                  if (playing) return;
                  setLit(i);
                  schoolAudio.playBeep(k.f);
                  window.setTimeout(() => setLit(null), 160);
                  if (rounds[rIdx][step] === i) {
                    if (step + 1 >= rounds[rIdx].length) {
                      schoolAudio.playSnap();
                      if (rIdx + 1 >= rounds.length) onFinish();
                      else { setRIdx(rIdx + 1); window.setTimeout(() => playRound(rIdx + 1), 350); }
                    } else setStep(step + 1);
                  } else {
                    schoolAudio.playErrorBuzz();
                    window.setTimeout(() => playRound(rIdx), 350);
                  }
                }}
                className={`h-24 rounded-b border border-black/30 text-[10px] font-bold flex items-end justify-center pb-2 cursor-pointer transition-colors ${
                  lit === i ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#f4f1ea] text-[#222933]'
                }`}
              >
                {k.l}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => playRound(rIdx)} className="w-full py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-bold cursor-pointer">
            もう一度聴く
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 18. mus_score — 和音/五線譜の欠損音符配置（4/4拍子＋再生検証）
// =========================================================================
const MusScoreTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [guide, setGuide] = useState(true);
  const want = ['ド(1拍)', 'ミ(1拍)', 'ソ(2拍)'];
  const [placed, setPlaced] = useState<Array<string | null>>([null, null, null]);
  const palette = ['ド(1拍)', 'ミ(1拍)', 'ソ(2拍)', '休符(1拍)'];
  const [selNote, setSelNote] = useState<string>(palette[0]);

  const ok = placed.every((p, i) => p === want[i]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText="4/4拍子・欠損3音符を配置→再生">
      {() => (
        <div className="space-y-3">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#f5ce52]">ト音記号 4/4拍子</span>
            <button type="button" onClick={() => setGuide((g) => !g)} className="underline cursor-pointer">ドレミ補助：{guide ? 'ON' : 'OFF'}</button>
          </div>
          <div className="relative rounded bg-[#f4efe4] p-4 grid grid-cols-3 gap-2">
            {want.map((w, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  schoolAudio.playClick();
                  setPlaced((p) => p.map((x, idx) => (idx === i ? selNote : x)));
                }}
                className={`h-14 rounded border-2 border-dashed text-xs font-bold cursor-pointer ${
                  placed[i] === w ? 'bg-[#3f7c66] text-white border-[#6cf0a8]' : 'bg-white/80 text-[#222933] border-[#7b5b3c]'
                }`}
              >
                {placed[i] ?? (guide ? `ヒント:${w}` : `${i + 1}拍枠`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 justify-center">
            {palette.map((n) => (
              <button key={n} type="button" onClick={() => { schoolAudio.playClick(); setSelNote(n); }} className={`px-2.5 py-1.5 rounded text-[11px] font-bold cursor-pointer ${selNote === n ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#2c384b] text-white'}`}>
                ♪ {n}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!ok) { schoolAudio.playErrorBuzz(); return; }
              [261.6, 329.6, 392.0].forEach((f, i) => window.setTimeout(() => schoolAudio.playBeep(f), i * 180));
              window.setTimeout(() => { schoolAudio.playSnap(); onFinish(); }, 620);
            }}
            className="w-full py-2 rounded bg-[#6ba38d] text-[#18221e] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" /> メロディ再生＆検証
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 19. mus_tuner — メトロノーム＆チューナー2軸同期（440Hz→120BPM×4回）
// =========================================================================
const MusTunerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [hz, setHz] = useState(422);
  const [holdSec, setHoldSec] = useState(0);
  const [bpm, setBpm] = useState(96);
  const [taps, setTaps] = useState(0);
  const [beatFlash, setBeatFlash] = useState(false);
  const lastBeatRef = useRef(0);

  useEffect(() => {
    if (step !== 1) return;
    if (Math.abs(hz - 440) > 2) { setHoldSec(0); return; }
    const id = window.setInterval(() => {
      setHoldSec((s) => {
        const ns = s + 0.2;
        if (ns >= 2.0) { schoolAudio.playSnap(); setStep(2); }
        return ns;
      });
    }, 200);
    return () => window.clearInterval(id);
  }, [step, hz]);

  useEffect(() => {
    if (step !== 2) return;
    const ms = Math.round(60000 / 120);
    const id = window.setInterval(() => {
      lastBeatRef.current = performance.now();
      setBeatFlash(true);
      schoolAudio.playDialTick(0.6);
      window.setTimeout(() => setBeatFlash(false), 140);
    }, ms);
    return () => window.clearInterval(id);
  }, [step]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={step === 1 ? `① 440Hz±2Hz 静止 (${holdSec.toFixed(1)}/2.0s)` : `② 120BPM 同期タップ (${taps}/4)`}>
      {() => (
        <div className="space-y-3 text-center">
          {step === 1 ? (
            <>
              <div className={`font-mono-code text-2xl font-bold ${Math.abs(hz - 440) <= 2 ? 'text-[#6cf0a8]' : 'text-[#f5ce52]'}`}>{hz} Hz</div>
              <input type="range" min={415} max={465} value={hz} onChange={(e) => { setHz(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="w-full accent-[#6ba38d] touch-none" />
            </>
          ) : (
            <>
              <div className="flex items-center justify-center gap-3 text-xs">
                <span>メトロノームおもり：{bpm} BPM（目標120）</span>
                <span className={`h-4 w-4 rounded-full ${beatFlash ? 'bg-[#6cf0a8] scale-125' : 'bg-white/20'}`} />
              </div>
              <input type="range" min={80} max={160} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="w-full accent-[#f5ce52] touch-none" />
              <button
                type="button"
                disabled={Math.abs(bpm - 120) > 2}
                onPointerDown={() => {
                  const dt = Math.abs(performance.now() - lastBeatRef.current);
                  if (dt <= 140 || dt >= 380) {
                    schoolAudio.playBeep(880);
                    const nt = taps + 1;
                    setTaps(nt);
                    if (nt >= 4) { schoolAudio.playSnap(); onFinish(); }
                  } else {
                    schoolAudio.playErrorBuzz();
                    setTaps(0);
                  }
                }}
                className="w-full py-3 rounded bg-[#6ba38d] disabled:opacity-40 text-[#18221e] text-xs font-bold cursor-pointer touch-none"
              >
                光るビートに合わせてタップ（±120ms / {taps}/4）
              </button>
            </>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 20. bc_mixer — 4ch音響ミキサー波形同期（一致率90%を1.5秒維持）
// =========================================================================
const BcMixerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [ch, setCh] = useState([30, 80, 20, 40]); // targets [65, 50, 75, 60]
  const targets = [65, 50, 75, 60];
  const labels = ['MIC', 'BGM', 'SE', 'MASTER'];
  const [hold, setHold] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const avgErr = ch.reduce((acc, v, i) => acc + Math.abs(v - targets[i]), 0) / 4;
  const matchPct = Math.max(0, Math.round(100 - avgErr * 1.4));
  const clipped = ch.some((v) => v > 94);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 320, 84);
    ctx.fillStyle = '#111822';
    ctx.fillRect(0, 0, 320, 84);
    ctx.strokeStyle = 'rgba(108,240,168,0.5)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= 320; x += 2) {
      const y = 42 + Math.sin(x * 0.045) * 20 * (targets[3] / 60);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = clipped ? '#d4655a' : '#f5ce52';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= 320; x += 2) {
      const y = 42 + Math.sin(x * (0.03 + ch[1] * 0.0003)) * (ch[3] / 3);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  useEffect(() => {
    if (matchPct < 90 || clipped) { setHold(0); return; }
    const id = window.setInterval(() => {
      setHold((h) => {
        const nh = h + 15;
        if (nh >= 100) { schoolAudio.playSnap(); onFinish(); }
        return nh;
      });
    }, 210);
    return () => window.clearInterval(id);
  }, [matchPct, clipped, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`波形一致 ${matchPct}% · 維持 ${hold}%`}>
      {() => (
        <div className="space-y-2.5">
          <canvas ref={canvasRef} className="w-full rounded border border-white/15" style={{ aspectRatio: '320 / 84' }} />
          {clipped && <div className="text-[11px] text-center text-[#f2958b] font-bold">赤クリップ警告！音量を下げてください</div>}
          {ch.map((v, i) => (
            <div key={labels[i]} className="flex items-center gap-2 text-[11px] font-mono-code">
              <span className="w-12">{labels[i]}</span>
              <input type="range" min={0} max={100} value={v} onChange={(e) => {
                const nv = Number(e.target.value);
                setCh((arr) => arr.map((x, idx) => (idx === i ? nv : x)));
                schoolAudio.playDialTick(0.2);
              }} className="flex-1 accent-[#f5ce52] touch-none" />
              <span className="w-14 text-right text-[#f5ce52]">{v}/{targets[i]}</span>
            </div>
          ))}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 21. bc_script — 放送原稿の誤字修正＆順序並べ（5枚順序＋赤線誤字2箇所）
// =========================================================================
const BcScriptTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const goal = ['① お昼の放送を始めます', '② 図書室から連絡', '③ 係の集合', '④ 給食メモ', '⑤ 以上です'];
  const [cards, setCards] = useState([goal[2], goal[0], goal[4], goal[1], goal[3]]);
  const [sel, setSel] = useState<number | null>(null);
  const [typo1, setTypo1] = useState(false);
  const [typo2, setTypo2] = useState(false);
  const ordered = cards.every((c, i) => c === goal[i]);

  useEffect(() => {
    if (ordered && typo1 && typo2) {
      schoolAudio.playSnap();
      onFinish();
    }
  }, [ordered, typo1, typo2, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`順序 ${ordered ? 'OK' : '並べ替え中'} · 誤字修正 ${Number(typo1) + Number(typo2)}/2`}>
      {() => (
        <div className="space-y-2">
          <div className="space-y-1">
            {cards.map((c, i) => (
              <button key={c} type="button" onClick={() => {
                schoolAudio.playClick();
                if (sel === null) setSel(i);
                else {
                  const nx = [...cards]; [nx[sel], nx[i]] = [nx[i], nx[sel]]; setCards(nx); setSel(null);
                }
              }} className={`w-full text-left px-3 py-1.5 rounded text-xs font-bold border cursor-pointer ${sel === i ? 'bg-[#f5ce52] text-[#1a202c] border-white' : 'bg-[#263042] text-white border-white/15'}`}>
                {i + 1}. {c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <button type="button" onClick={() => { schoolAudio.playSnap(); setTypo1(true); }} className={`p-2 rounded border font-bold cursor-pointer ${typo1 ? 'bg-[#3f7c66] border-[#6cf0a8]' : 'bg-[#3a2523] border-[#d4655a]'}`}>
              {typo1 ? '修正済：校庭' : '誤字：校てい → 校庭'}
            </button>
            <button type="button" onClick={() => { schoolAudio.playSnap(); setTypo2(true); }} className={`p-2 rounded border font-bold cursor-pointer ${typo2 ? 'bg-[#3f7c66] border-[#6cf0a8]' : 'bg-[#3a2523] border-[#d4655a]'}`}>
              {typo2 ? '修正済：給食' : '誤字：きょ食 → 給食'}
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 22. bc_cd — CD/テープリールセット＆4連チャイムテスト
// =========================================================================
const BcCdTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [eject, setEject] = useState(0);
  const [chimeIdx, setChimeIdx] = useState(0);
  const notes = [
    { l: 'キーン', f: 659.25 },
    { l: 'コーン', f: 523.25 },
    { l: 'カーン', f: 587.33 },
    { l: 'コーン', f: 392.0 },
  ];

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={step === 1 ? '① イジェクト長押し' : step === 2 ? '② 正しい盤をセット' : `③ チャイムテスト (${chimeIdx}/4)`}>
      {() => (
        <div className="space-y-3 text-center">
          {step === 1 && (
            <button type="button" onClick={() => {
              schoolAudio.playDialTick(0.6);
              setEject((v) => {
                const nv = Math.min(100, v + 34);
                if (nv >= 100) { schoolAudio.playSnap(); setStep(2); }
                return nv;
              });
            }} className="w-full py-3 rounded bg-[#486985] font-bold text-xs cursor-pointer">
              イジェクト押し込み（{eject}%）
            </button>
          )}
          {step === 2 && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => schoolAudio.playErrorBuzz()} className="py-3 rounded bg-[#364459] text-xs font-bold cursor-pointer">運動会BGM盤（ダミー）</button>
              <button type="button" onClick={() => { schoolAudio.playSnap(); setStep(3); }} className="py-3 rounded bg-[#f5ce52] text-[#1a202c] text-xs font-bold cursor-pointer">校歌 / チャイム盤（表向き）</button>
            </div>
          )}
          {step === 3 && (
            <div className="grid grid-cols-4 gap-1.5">
              {notes.map((n, i) => (
                <button key={i} type="button" onClick={() => {
                  if (i !== chimeIdx) { schoolAudio.playErrorBuzz(); return; }
                  schoolAudio.playBeep(n.f);
                  if (i + 1 >= notes.length) { schoolAudio.playSnap(); onFinish(); }
                  else setChimeIdx(i + 1);
                }} className={`py-4 rounded font-bold text-xs cursor-pointer flex flex-col items-center gap-1 ${i === chimeIdx ? 'bg-[#f5ce52] text-[#1a202c] ring-2 ring-white' : i < chimeIdx ? 'bg-[#3f7c66] text-white' : 'bg-[#2c384b] text-white/75'}`}>
                  <Volume2 className="h-3.5 w-3.5" />
                  {n.l}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 23. sci_microscope — 顕微鏡フォーカス2軸合わせ（ボケ<0.8px＋絞り1.5s維持）
// =========================================================================
const SciMicroscopeTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [slideX, setSlideX] = useState(18);
  const [coarse, setCoarse] = useState(20); // target 64
  const [fine, setFine] = useState(25); // target 72
  const [iris, setIris] = useState(30); // target 60
  const [hold, setHold] = useState(0);

  const blur = Math.abs(coarse - 64) * 0.14 + Math.abs(fine - 72) * 0.08;
  const centered = Math.abs(slideX - 50) <= 6;
  const litOk = Math.abs(iris - 60) <= 10;
  const sharp = centered && blur < 0.8 && litOk;

  useEffect(() => {
    if (!sharp) { setHold(0); return; }
    const id = window.setInterval(() => {
      setHold((h) => {
        const nh = h + 15;
        if (nh >= 100) { schoolAudio.playSnap(); onFinish(); }
        return nh;
      });
    }, 210);
    return () => window.clearInterval(id);
  }, [sharp, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`ボケ ${blur.toFixed(1)}px (目標<0.8) · 維持 ${hold}%`}>
      {() => (
        <div className="space-y-2.5 text-center">
          <div className="relative h-24 w-24 mx-auto rounded-full border-4 border-[#7a8a9e] overflow-hidden flex items-center justify-center" style={{ backgroundColor: `rgba(110,165,130,${0.3 + iris / 140})` }}>
            <div className="w-10 h-10 rounded-full border-4 border-[#234f3b] bg-[#8be0ab]/60 transition-all" style={{ transform: `translateX(${(slideX - 50) * 0.8}px)`, filter: `blur(${Math.min(8, blur)}px)` }} />
          </div>
          {[
            { l: 'プレパラート位置', v: slideX, s: setSlideX, t: 50 },
            { l: '粗動ネジ（大）', v: coarse, s: setCoarse, t: 64 },
            { l: '微動ネジ（小）', v: fine, s: setFine, t: 72 },
            { l: '絞りリング', v: iris, s: setIris, t: 60 },
          ].map((c) => (
            <label key={c.l} className="flex items-center gap-2 text-[11px]">
              <span className="w-28 text-left">{c.l}</span>
              <input type="range" min={0} max={100} value={c.v} onChange={(e) => { c.s(Number(e.target.value)); schoolAudio.playDialTick(0.2); }} className="flex-1 accent-[#6ba38d] touch-none" />
            </label>
          ))}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 24. sci_balance — 天秤分銅釣り合い（未知37g・0g誤差2sキープ）
// =========================================================================
const SciBalanceTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const unknown = 37;
  const weights = [20, 10, 5, 2, 1];
  const [rightG, setRightG] = useState(0);
  const [hold, setHold] = useState(0);
  const diff = rightG - unknown;
  const tilt = Math.max(-18, Math.min(18, diff * 0.8));

  useEffect(() => {
    if (diff !== 0) { setHold(0); return; }
    const id = window.setInterval(() => {
      setHold((h) => {
        const nh = h + 10;
        if (nh >= 100) { schoolAudio.playSnap(); onFinish(); }
        return nh;
      });
    }, 190);
    return () => window.clearInterval(id);
  }, [diff, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`左皿: 未知試料 / 右皿: ${rightG}g · 安定 ${hold}%`}>
      {() => (
        <div className="space-y-3 text-center">
          <div className="py-5">
            <div className="mx-auto w-60 h-2.5 bg-[#b59f75] rounded transition-transform duration-200 flex items-center justify-between px-2" style={{ transform: `rotate(${tilt}deg)` }}>
              <div className="-mt-10 rounded bg-[#5b82a6] px-2 py-1 text-[10px] font-bold">試料(?g)</div>
              <div className="-mt-10 rounded bg-[#e5b94e] text-[#1a202c] px-2 py-1 text-[10px] font-bold">{rightG}g</div>
            </div>
            <div className="mx-auto w-2 h-8 bg-[#73573e]" />
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {weights.map((w) => (
              <button key={w} type="button" onClick={() => { schoolAudio.playClick(); setRightG((g) => g + w); }} className="py-2 rounded bg-[#364459] hover:bg-[#6ba38d] text-xs font-bold cursor-pointer">
                +{w}g
              </button>
            ))}
          </div>
          <button type="button" onClick={() => { schoolAudio.playClick(); setRightG(0); }} className="w-full py-1.5 rounded bg-white/10 text-[11px] font-bold cursor-pointer">
            分銅をすべて降ろす（目標：誤差 0g で2秒キープ）
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 25. sci_label — 試薬ラベル照合＆試験管ラック収納（透明2本はリトマス紙漬け）
// =========================================================================
const SciLabelTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const initialTubes = useMemo(
    () => [
      { id: 't1', label: 'A液', color: '#d9534f', ph: 'acid', clear: false },
      { id: 't2', label: 'B液', color: '#5cb85c', ph: 'neutral', clear: false },
      { id: 't3', label: 'C液', color: '#428bca', ph: 'alkali', clear: false },
      { id: 't4', label: 'D液', color: '#e67e22', ph: 'acid', clear: false },
      { id: 't5', label: 'E液（透明）', color: '#d9dde3', ph: 'alkali', clear: true },
      { id: 't6', label: 'F液（透明）', color: '#d9dde3', ph: 'acid', clear: true },
    ],
    []
  );
  const [tested, setTested] = useState<string[]>([]);
  const [sorted, setSorted] = useState<string[]>([]);
  const [selId, setSelId] = useState<string>('t1');

  const remaining = initialTubes.filter((t) => !sorted.includes(t.id));
  const sel = remaining.find((t) => t.id === selId) ?? remaining[0];
  const revealedColor = (t: (typeof initialTubes)[number]) =>
    t.clear && !tested.includes(t.id) ? '#d9dde3' : t.ph === 'acid' ? '#d9534f' : t.ph === 'neutral' ? '#5cb85c' : '#428bca';

  const putRack = (rack: 'acid' | 'neutral' | 'alkali') => {
    if (!sel) return;
    if (sel.clear && !tested.includes(sel.id)) {
      schoolAudio.playErrorBuzz();
      return;
    }
    if (sel.ph === rack) {
      schoolAudio.playSnap();
      const next = [...sorted, sel.id];
      setSorted(next);
      if (next.length >= initialTubes.length) onFinish();
    } else {
      schoolAudio.playErrorBuzz();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`試験管収納 ${sorted.length}/6（透明2本はリトマス紙で判定）`}>
      {() => (
        <div className="space-y-3">
          <div className="rounded bg-black/25 p-2 text-[10px] text-center text-[#f1efea]/85">
            pH早見表：酸性（赤/橙） ・ 中性（緑） ・ アルカリ性（青/紫）
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {remaining.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => { schoolAudio.playClick(); setSelId(t.id); }}
                style={{ backgroundColor: revealedColor(t) }}
                className={`px-2.5 py-3 rounded-b-full border-2 text-[11px] font-bold cursor-pointer ${
                  sel?.id === t.id ? 'border-[#f5ce52] scale-105' : 'border-white/30'
                } ${t.clear && !tested.includes(t.id) ? 'text-[#222933]' : 'text-white'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {sel?.clear && !tested.includes(sel.id) && (
            <button type="button" onClick={() => { schoolAudio.playTapeZip(); setTested((x) => [...x, sel.id]); }} className="w-full py-2 rounded bg-[#f5ce52] text-[#1a202c] font-bold text-xs cursor-pointer">
              リトマス紙を浸してpH判定する
            </button>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => putRack('acid')} className="py-2.5 rounded bg-[#a8423f] text-xs font-bold text-white cursor-pointer">酸性ラック</button>
            <button type="button" onClick={() => putRack('neutral')} className="py-2.5 rounded bg-[#3f7c54] text-xs font-bold text-white cursor-pointer">中性ラック</button>
            <button type="button" onClick={() => putRack('alkali')} className="py-2.5 rounded bg-[#35638f] text-xs font-bold text-white cursor-pointer">アルカリ性</button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};
