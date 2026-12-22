import React, { useEffect, useMemo, useRef, useState } from 'react';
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

export const UnivB4Body: React.FC<B4TaskProps> = ({ kind, difficulty, timeBudgetSec, onFinish }) => {
  switch (kind) {
    case 'un_ticket':
      return <UnTicketTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'un_counter':
      return <UnCounterTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'un_feedback':
      return <UnFeedbackTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'un_clockgear':
      return <UnClockGearTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'un_seminar':
      return <UnSeminarTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'un_coffee':
      return <UnCoffeeTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 15. un_ticket — 食券機の釣り銭＆メニューボタン配列修正
// =========================================================================
const UnTicketTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const target = ['唐揚げ定食', 'カレー定食', '醤油ラーメン', 'きつねうどん', 'サラダ', 'プリン'];
  const [order, setOrder] = useState(['プリン', '醤油ラーメン', 'サラダ', '唐揚げ定食', 'きつねうどん', 'カレー定食']);
  const [sel, setSel] = useState<number | null>(null);
  const [c500, setC500] = useState(25);
  const [c100, setC100] = useState(30);

  const arranged = order.every((v, i) => v === target[i]);

  const tapSlot = (i: number) => {
    schoolAudio.playClick();
    if (sel === null) { setSel(i); return; }
    const next = [...order];
    [next[sel], next[i]] = [next[i], next[sel]];
    setOrder(next);
    setSel(null);
    if (next.every((v, idx) => v === target[idx])) {
      schoolAudio.playSnap();
      setStep(2);
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={step === 1 ? '① 上段:定食 / 中段:麺 / 下段:サイドへ並替え' : '② 500円・100円チューブ補充→カバー閉'}>
      {() => (
        <div className="space-y-3 text-xs">
          {step === 1 ? (
            <>
              <div className="rounded bg-[#f4efe6] text-[#28313f] p-2 text-[10.5px]">
                売上メモ：[上] 唐揚げ・カレー / [中] ラーメン・うどん / [下] サラダ・プリン
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {order.map((lbl, i) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => tapSlot(i)}
                    className={`py-2.5 rounded font-bold cursor-pointer border-2 ${
                      sel === i ? 'border-[#f5ce52] bg-[#3f506e]' : lbl === target[i] ? 'border-[#6cf0a8]/70 bg-[#2d4d42]' : 'border-white/20 bg-[#232b38]'
                    }`}
                  >
                    {i < 2 ? '上: ' : i < 4 ? '中: ' : '下: '}{lbl}
                  </button>
                ))}
              </div>
              {arranged && <button type="button" onClick={() => setStep(2)} className="w-full py-2 rounded bg-[#f5ce52] text-[#1a202c] font-bold">次へ</button>}
            </>
          ) : (
            <div className="space-y-2.5 bg-[#182230] rounded p-3 border border-white/15">
              <div className="space-y-1">
                <div className="flex justify-between"><span>500円チューブ: {c500}% (目標80%以上)</span></div>
                <input type="range" min={0} max={100} value={c500} onChange={(e) => setC500(Number(e.target.value))} className="w-full accent-[#f5ce52]" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between"><span>100円チューブ: {c100}% (目標80%以上)</span></div>
                <input type="range" min={0} max={100} value={c100} onChange={(e) => setC100(Number(e.target.value))} className="w-full accent-[#6ba38d]" />
              </div>
              <button type="button" disabled={c500 < 80 || c100 < 80} onClick={() => { schoolAudio.playSnap(); onFinish(); }} className="w-full py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer">
                前面カバーを閉じて完了
              </button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 16. un_counter — 配膳カウンターの温度管理＆皿仕分け（8枚）
// =========================================================================
const UnCounterTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [hot, setHot] = useState(52);
  const [cold, setCold] = useState(14);
  const tempOk = hot >= 65 && cold <= 8;
  const dishes = useMemo(
    () => [
      { id: 'd1', l: 'カツ丼碗', rack: 'bowl' },
      { id: 'd2', l: 'メイン平皿', rack: 'plate' },
      { id: 'd3', l: '味噌汁カップ', rack: 'cup' },
      { id: 'd4', l: '角トレイA', rack: 'tray' },
      { id: 'd5', l: 'ラーメン丼', rack: 'bowl' },
      { id: 'd6', l: 'サラダ平皿', rack: 'plate' },
      { id: 'd7', l: 'スープカップ', rack: 'cup' },
      { id: 'd8', l: '角トレイB', rack: 'tray' },
    ],
    []
  );
  const [idx, setIdx] = useState(0);
  const cur = dishes[idx];

  const sortTo = (rack: string) => {
    if (!cur) return;
    if (cur.rack === rack) {
      schoolAudio.playSnap();
      if (idx + 1 >= dishes.length) onFinish();
      else setIdx(idx + 1);
    } else {
      schoolAudio.playErrorBuzz();
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!tempOk ? '① 汁物≥65℃・冷菜≤8℃へ調整' : `② 食器仕分け ${idx}/${dishes.length}`}>
      {() => (
        <div className="space-y-3 text-xs">
          {!tempOk ? (
            <div className="space-y-2.5 bg-[#182230] rounded p-3 border border-white/15">
              <div>
                <div className="flex justify-between"><span>汁物保温</span><span className={hot >= 65 ? 'text-[#6cf0a8]' : 'text-[#f2958b]'}>{hot}℃ (目標≥65℃)</span></div>
                <input type="range" min={45} max={80} value={hot} onChange={(e) => { setHot(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="w-full accent-[#d4655a]" />
              </div>
              <div>
                <div className="flex justify-between"><span>冷菜冷蔵</span><span className={cold <= 8 ? 'text-[#6cf0a8]' : 'text-[#f5ce52]'}>{cold}℃ (目標≤8℃)</span></div>
                <input type="range" min={2} max={18} value={cold} onChange={(e) => { setCold(Number(e.target.value)); schoolAudio.playDialTick(0.6); }} className="w-full accent-[#5b82a6]" />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded bg-[#f4efe6] text-[#28313f] py-4 text-center font-bold text-sm border-2 border-[#73573e]">
                {cur?.l}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => sortTo('bowl')} className="py-2.5 rounded bg-[#8c6245] font-bold cursor-pointer">丼ラック</button>
                <button type="button" onClick={() => sortTo('plate')} className="py-2.5 rounded bg-[#5b82a6] font-bold cursor-pointer">平皿ラック</button>
                <button type="button" onClick={() => sortTo('cup')} className="py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">カップラック</button>
                <button type="button" onClick={() => sortTo('tray')} className="py-2.5 rounded bg-[#6b7280] font-bold cursor-pointer">トレイ積場</button>
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 17. un_feedback — 講堂マイクハウリング周波数カット（実Web Audioピー音制御）
// =========================================================================
const UnFeedbackTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [eq, setEq] = useState([35, 88, 42, 92, 38, 84]);
  const bands = ['250', '500', '1k', '2k', '4k', '8k'];
  const [safeMs, setSafeMs] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const maxPeak = Math.max(...eq);
  const safe = eq.every((v) => v <= 48);

  // Clean up continuous howling tone on unmount!
  useEffect(() => () => schoolAudio.stopFeedbackSqueal(), []);

  useEffect(() => {
    const excess = Math.max(0, (maxPeak - 48) / 52);
    schoolAudio.updateFeedbackSqueal(excess, 2200 + maxPeak * 10);
  }, [maxPeak]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 340, 118);
    ctx.fillStyle = '#121822';
    ctx.fillRect(0, 0, 340, 118);
    // Safe green threshold line
    const safeY = 118 - (48 / 100) * 104 - 6;
    ctx.strokeStyle = '#6cf0a8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(0, safeY);
    ctx.lineTo(340, safeY);
    ctx.stroke();
    ctx.setLineDash([]);
    // Spectrum bars
    eq.forEach((v, i) => {
      const h = (v / 100) * 104;
      ctx.fillStyle = v > 48 ? '#d4655a' : '#6ba38d';
      ctx.fillRect(16 + i * 54, 112 - h, 36, h);
      ctx.fillStyle = '#f1efea';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bands[i], 34 + i * 54, 110);
    });
  }, [eq]);

  useEffect(() => {
    if (!safe) { setSafeMs(0); return; }
    const id = window.setInterval(() => {
      setSafeMs((m) => {
        const next = Math.min(2000, m + 100);
        if (next >= 2000) {
          schoolAudio.stopFeedbackSqueal();
          schoolAudio.playSnap();
          onFinish();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [safe, onFinish]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`全帯域を緑ライン以下へ → ${(safeMs / 1000).toFixed(1)}s / 2.0s`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          <canvas ref={canvasRef} className="w-full rounded border border-white/20 block" style={{ aspectRatio: '340 / 118' }} />
          <div className="grid grid-cols-3 gap-2">
            {eq.map((v, i) => (
              <label key={bands[i]} className="rounded bg-[#1a2230] p-1.5 text-center space-y-1">
                <div className={`font-mono-code font-bold ${v > 48 ? 'text-[#f2958b]' : 'text-[#6cf0a8]'}`}>{bands[i]}Hz: {v}</div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={v}
                  onChange={(e) => setEq((arr) => arr.map((x, idx) => (idx === i ? Number(e.target.value) : x)))}
                  className="w-full accent-[#6ba38d]"
                />
              </label>
            ))}
          </div>
          <div className="h-2.5 rounded bg-white/15 overflow-hidden">
            <div className="h-full bg-[#6cf0a8] transition-all" style={{ width: `${(safeMs / 2000) * 100}%` }} />
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 18. un_clockgear — アトリウム大時計の歯車噛み合わせ（5個・サイズ適合）
// =========================================================================
const UnClockGearTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const needs = ['大(24)', '中(16)', '小(10)', '中(16)', '大(24)'];
  const [slots, setSlots] = useState<Array<string | null>>([null, null, null, null, null]);
  const [selSize, setSelSize] = useState('大(24)');
  const [running, setRunning] = useState(false);

  const allMeshed = slots.every((s, i) => s === needs[i]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText="動力軸から針軸へ：大→中→小→中→大 の順に噛ませる">
      {() => (
        <div className="space-y-3 text-xs">
          <div className="flex justify-center gap-2">
            {['大(24)', '中(16)', '小(10)'].map((sz) => (
              <button key={sz} type="button" onClick={() => { schoolAudio.playClick(); setSelSize(sz); }} className={`px-3 py-1.5 rounded font-bold cursor-pointer ${selSize === sz ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#2c384b]'}`}>
                歯車：{sz}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-1.5 rounded bg-[#181e28] border border-white/15 p-2.5 text-center">
            {slots.map((s, i) => {
              const ok = s === needs[i];
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    schoolAudio.playSnap();
                    setSlots((prev) => prev.map((x, idx) => (idx === i ? selSize : x)));
                  }}
                  className={`h-16 rounded-full border-2 flex flex-col items-center justify-center font-bold text-[10px] cursor-pointer transition-all ${
                    running && allMeshed ? 'animate-spin' : ''
                  } ${
                    !s ? 'border-dashed border-white/30 bg-black/30' : ok ? 'border-[#6cf0a8] bg-[#4a7c66]' : 'border-[#d4655a] bg-[#783c38]'
                  }`}
                >
                  <span>軸{i + 1}</span>
                  <span>{s ?? '空き'}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={!allMeshed}
            onClick={() => { schoolAudio.playSnap(); setRunning(true); window.setTimeout(onFinish, 500); }}
            className="w-full py-2.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold disabled:opacity-40 cursor-pointer"
          >
            {running ? '連動回転中！針が動き出しました' : '動力スイッチON'}
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 19. un_seminar — ゼミ予約表のダブルブッキング解消（衝突0件）
// =========================================================================
const UnSeminarTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  // 3 colliding cards -> move to matching valid rooms
  const options = ['201(10名/午前)', '202(25名/午後・PJ有)', '203(30名/午後・PJ無)', '204(15名/午後・PJ有)'];
  const [assign, setAssign] = useState([
    { name: '経済ゼミ（20名・午後）', req: '203(30名/午後・PJ無)', cur: '201(10名/午前)' },
    { name: 'メディア研（12名・PJ必須）', req: '204(15名/午後・PJ有)', cur: '201(10名/午前)' },
    { name: '情報工学（22名・PJ必須・午後）', req: '202(25名/午後・PJ有)', cur: '201(10名/午前)' },
  ]);

  const conflicts = assign.filter((a) => a.cur !== a.req).length;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`衝突残り ${conflicts} 件 / 条件適合で0件にする`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          {assign.map((a, i) => {
            const ok = a.cur === a.req;
            return (
              <div key={a.name} className={`rounded p-2.5 border ${ok ? 'bg-[#1f362c] border-[#6cf0a8]' : 'bg-[#3b2121] border-[#d4655a]'}`}>
                <div className="font-bold mb-1.5">{a.name}</div>
                <select
                  value={a.cur}
                  onChange={(e) => {
                    const val = e.target.value;
                    schoolAudio.playClick();
                    const next = assign.map((x, idx) => (idx === i ? { ...x, cur: val } : x));
                    setAssign(next);
                    if (next.every((x) => x.cur === x.req)) {
                      schoolAudio.playSnap();
                      window.setTimeout(onFinish, 200);
                    }
                  }}
                  className="w-full rounded bg-[#151b26] border border-white/25 px-2 py-1.5 text-[11px] text-[#f1efea]"
                >
                  {options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 20. un_coffee — コーヒー/給茶機の抽出圧・温度キャリブレーション
// =========================================================================
const UnCoffeeTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const mult = getDifficultyMultiplier(difficulty);
  const [tankReady, setTankReady] = useState(false);
  const [temp, setTemp] = useState(84);
  const [fill, setFill] = useState(0);
  const [pressure, setPressure] = useState(5.0);
  const [holding, setHolding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const tempOk = Math.abs(temp - 92) <= Math.round(2 * mult.tolerance);

  useEffect(() => {
    if (!holding) return;
    const id = window.setInterval(() => {
      setFill((f) => Math.min(100, f + 2.6));
      setPressure((p) => {
        const wave = 8.9 + Math.sin(Date.now() / 360) * 1.1;
        return +(p + (wave - p) * 0.25).toFixed(1);
      });
    }, 50);
    return () => window.clearInterval(id);
  }, [holding]);

  const release = () => {
    if (!holding) return;
    setHolding(false);
    const fillOk = fill >= 85 && fill <= 95;
    const pressOk = pressure >= 7.8 && pressure <= 10.2;
    if (fillOk && pressOk) {
      schoolAudio.playSnap();
      onFinish();
    } else {
      schoolAudio.playErrorBuzz();
      setMsg(fill > 95 ? '溢れました！やり直し' : fill < 85 ? 'まだ少し足りません。85–95%で離してください' : '圧力帯が少しズレています');
      setFill(0);
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!tankReady ? '① タンク装着＆豆確認' : !tempOk ? '② 温度を92℃(±2℃)へ設定' : '③ 抽出長押し→90%±5%で離す'}>
      {() => (
        <div className="space-y-3 text-xs">
          {!tankReady ? (
            <button type="button" onClick={() => { schoolAudio.playSnap(); setTankReady(true); }} className="w-full py-5 rounded bg-[#5b82a6] font-bold cursor-pointer">
              給水タンクを装着＆豆・茶葉残量OK
            </button>
          ) : (
            <div className="space-y-2.5 bg-[#1b222c] rounded p-3 border border-white/15">
              <div className="flex justify-between font-mono-code">
                <span>抽出温度</span>
                <span className={tempOk ? 'text-[#6cf0a8] font-bold' : 'text-[#f5ce52]'}>{temp}℃ / 目標 92℃</span>
              </div>
              <input type="range" min={80} max={100} value={temp} onChange={(e) => { setTemp(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="w-full accent-[#d4655a]" />
              <div className="flex justify-between font-mono-code">
                <span>圧力: {pressure.toFixed(1)} bar (緑帯 8–10)</span>
                <span>注ぎ: {Math.round(fill)}%</span>
              </div>
              <div className="relative h-5 rounded bg-black/50 border border-white/20 overflow-hidden">
                <div className="absolute inset-y-0 bg-[#3f7c66]/70 border-x border-[#6cf0a8]" style={{ left: '85%', width: '10%' }} />
                <div className="h-full bg-[#8c5a3c]" style={{ width: `${fill}%` }} />
              </div>
              <button
                type="button"
                disabled={!tempOk}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setMsg(null); setHolding(true); schoolAudio.playScrub(); }}
                onPointerUp={release}
                onPointerCancel={release}
                className="w-full py-3 rounded bg-[#6ba38d] text-[#18221e] font-bold disabled:opacity-40 cursor-pointer select-none"
              >
                {holding ? '抽出中…（85–95%で離す！）' : '抽出ボタン（長押し）'}
              </button>
              {msg && <div className="text-center text-[#f2958b]">{msg}</div>}
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};
