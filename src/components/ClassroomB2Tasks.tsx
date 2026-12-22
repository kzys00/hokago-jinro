import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, Timer } from 'lucide-react';
import { SpecialTaskB2Kind, TaskDifficulty } from '../game/types';
import { schoolAudio } from '../game/audio';
import { getDifficultyMultiplier } from '../game/rules';

export interface B2TaskProps {
  kind: SpecialTaskB2Kind;
  difficulty: TaskDifficulty;
  timeBudgetSec: number;
  onFinish: () => void;
}

/** Shared header shell with countdown timer, difficulty badge & soft retry on timeout. */
export const B2TaskShell: React.FC<{
  difficulty: TaskDifficulty;
  timeBudgetSec: number;
  stepText: string;
  accent?: string;
  children: (resetKey: number) => React.ReactNode;
}> = ({ difficulty, timeBudgetSec, stepText, accent = '#f5ce52', children }) => {
  const mult = getDifficultyMultiplier(difficulty);
  const adjustedMax = Math.round(timeBudgetSec * (mult.id === 'easy' ? 1.35 : mult.id === 'hard' ? 0.9 : 1.0));
  const [left, setLeft] = useState(adjustedMax);
  const [resetKey, setResetKey] = useState(0);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    setLeft(adjustedMax);
    setTimedOut(false);
    const id = window.setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          setTimedOut(true);
          schoolAudio.playErrorBuzz();
          window.clearInterval(id);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [adjustedMax, resetKey]);

  const urgent = left <= 6;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded bg-black/30 border border-white/12 px-2.5 py-1.5 text-[11px]">
        <span className="font-bold truncate" style={{ color: accent }}>
          {stepText}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-1.5 py-0.5 rounded bg-white/10 uppercase font-mono-code text-[10px]">
            {difficulty}
          </span>
          <span
            className={`flex items-center gap-1 font-mono-code font-bold ${
              urgent ? 'text-[#f2958b]' : 'text-[#f1efea]/85'
            }`}
          >
            <Timer className="h-3 w-3" />
            {left}s
          </span>
        </div>
      </div>

      {timedOut ? (
        <div className="rounded bg-[#3a2220] border border-[#d4655a]/60 p-4 text-center space-y-2.5">
          <div className="text-sm font-bold text-[#f2958b]">時間切れ！もう一度やり直しましょう</div>
          <button
            type="button"
            onClick={() => setResetKey((k) => k + 1)}
            className="rounded bg-[#f5ce52] text-[#1a202c] font-bold px-4 py-1.5 text-xs cursor-pointer"
          >
            リトライ
          </button>
        </div>
      ) : (
        <React.Fragment key={resetKey}>{children(resetKey)}</React.Fragment>
      )}
    </div>
  );
};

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

export const ClassroomB2Body: React.FC<B2TaskProps> = ({
  kind,
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  switch (kind) {
    case 'cls_chalkboard':
      return <ClsChalkboardTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_attendance':
      return <ClsAttendanceTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_grading':
      return <ClsGradingTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_windows':
      return <ClsWindowsTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_locker':
      return <ClsLockerTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_desks':
      return <ClsDesksTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_clock':
      return <ClsClockTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_collate':
      return <ClsCollateTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_vent':
      return <ClsVentTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cls_lostfound':
      return <ClsLostFoundTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 1. cls_chalkboard — 多段階黒板消し（擦り92%→粉扇ぎ→トレイ回収）
// =========================================================================
const ClsChalkboardTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [phase, setPhase] = useState<1 | 2 | 3>(1);
  const [pct, setPct] = useState(0);
  const [dustCleared, setDustCleared] = useState(0);
  const [trayX, setTrayX] = useState(18);
  const targetPct = difficulty === 'easy' ? 86 : difficulty === 'hard' ? 94 : 92;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<Float32Array>(new Float32Array(20 * 10));
  const initSumRef = useRef(1);
  const particlesRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; a: number; r: number }>>([]);
  const lastPtRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const wipingRef = useRef(false);
  const lastSfxRef = useRef(0);
  const dustRef = useRef<Array<{ x: number; y: number; vx: number; r: number; a: number }>>([]);

  useEffect(() => {
    const gw = 20;
    const gh = 10;
    const g = gridRef.current;
    let sum = 0;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        // Bold chalk graffiti band across board
        const val = y >= 1 && y <= 8 && x >= 1 && x <= 18 ? 0.85 : 0;
        g[y * gw + x] = val;
        sum += val;
      }
    }
    initSumRef.current = Math.max(1, sum);
    dustRef.current = Array.from({ length: 14 }, (_, i) => ({
      x: 40 + (i % 7) * 44,
      y: 44 + Math.floor(i / 7) * 66,
      vx: 0,
      r: 22 + (i % 3) * 8,
      a: 0.72,
    }));
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 360, 180);
    let raf = 0;
    const draw = () => {
      ctx.fillStyle = '#243a31';
      ctx.fillRect(0, 0, 360, 180);
      // Board wooden frame trim
      ctx.strokeStyle = '#7b5b3c';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 354, 174);

      if (phase === 1) {
        // Chalk calligraphy underneath
        ctx.fillStyle = 'rgba(245,242,235,0.22)';
        ctx.font = '700 26px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('放課後テスト', 180, 74);
        ctx.font = '700 20px sans-serif';
        ctx.fillText('日直 16:30 下校!', 180, 118);

        const g = gridRef.current;
        const cw = 360 / 20;
        const ch = 180 / 10;
        for (let y = 0; y < 10; y++) {
          for (let x = 0; x < 20; x++) {
            const amt = g[y * 20 + x];
            if (amt > 0.04) {
              ctx.fillStyle = `rgba(242,239,232,${amt * 0.72})`;
              ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
            }
          }
        }
        // Subtle crisp chalk strokes on remaining cells
        ctx.strokeStyle = `rgba(255,252,240,${Math.max(0.08, (100 - pct) / 110)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(42, 60); ctx.lineTo(318, 60);
        ctx.moveTo(64, 108); ctx.lineTo(296, 108);
        ctx.moveTo(110, 140); ctx.lineTo(260, 140);
        ctx.stroke();
      } else if (phase === 2) {
        dustRef.current.forEach((d) => {
          d.x += d.vx;
          d.vx *= 0.96;
          if (d.x < -30 || d.x > 390) d.a = Math.max(0, d.a - 0.1);
          if (d.a > 0.04) {
            ctx.fillStyle = `rgba(242,240,235,${d.a})`;
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
            ctx.fill();
          }
        });
        const leftCount = dustRef.current.filter((d) => d.a > 0.08 && d.x > 0 && d.x < 360).length;
        const cleared = Math.round((1 - leftCount / dustRef.current.length) * 100);
        if (cleared !== dustCleared) {
          setDustCleared(cleared);
          if (cleared >= 100) {
            schoolAudio.playSnap();
            setPhase(3);
          }
        }
        ctx.fillStyle = 'rgba(245,206,82,0.9)';
        ctx.font = '700 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('← 左右にスワイプ／タップして白い粉を払おう →', 180, 162);
      }

      // Chalk dust particles
      particlesRef.current = particlesRef.current.filter((p) => p.a > 0.05);
      particlesRef.current.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.a *= 0.94;
        ctx.fillStyle = `rgba(248,246,240,${p.a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [phase, pct, dustCleared]);

  const scrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const p = getCanvasPt(c, e, 360, 180);
    const now = performance.now();
    const prev = lastPtRef.current;
    const speed = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) / Math.max(1, now - prev.t) : 0.4;
    lastPtRef.current = { x: p.x, y: p.y, t: now };

    if (phase === 1) {
      const gx = (p.x / 360) * 20;
      const gy = (p.y / 180) * 10;
      let hit = false;
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 20; x++) {
          const d = Math.hypot(x + 0.5 - gx, y + 0.5 - gy);
          if (d < 2.2 && gridRef.current[y * 20 + x] > 0) {
            gridRef.current[y * 20 + x] = Math.max(0, gridRef.current[y * 20 + x] - 0.58);
            hit = true;
          }
        }
      }
      if (hit) {
        const spawnN = Math.min(5, Math.max(1, Math.round(speed * 3)));
        for (let k = 0; k < spawnN; k++) {
          particlesRef.current.push({
            x: p.x + (Math.random() - 0.5) * 14,
            y: p.y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * (1.2 + speed),
            vy: -0.6 - Math.random() * 1.4,
            a: 0.78,
            r: 2 + Math.random() * 3.5,
          });
        }
        if (now - lastSfxRef.current > Math.max(55, 130 - speed * 40)) {
          lastSfxRef.current = now;
          schoolAudio.playScrub();
        }
      }
      let rem = 0;
      for (let i = 0; i < gridRef.current.length; i++) rem += gridRef.current[i];
      const nextPct = Math.min(100, Math.round((1 - rem / initSumRef.current) * 100));
      setPct(nextPct);
      if (nextPct >= targetPct) {
        schoolAudio.playSnap();
        setPhase(2);
      }
    } else if (phase === 2) {
      const dir = prev ? Math.sign(p.x - prev.x) || 1 : p.x > 180 ? 1 : -1;
      dustRef.current.forEach((d) => {
        if (Math.hypot(d.x - p.x, d.y - p.y) < 62) {
          d.vx += dir * (5.5 + speed * 3);
          d.a = Math.max(0, d.a - 0.14);
        }
      });
      if (now - lastSfxRef.current > 85) {
        lastSfxRef.current = now;
        schoolAudio.playTapeZip();
      }
    }
  };

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={
        phase === 1
          ? `① 落書き消し（${pct}% / 目標${targetPct}%）`
          : phase === 2
          ? `② 白い粉スモークを扇ぎ払い（${dustCleared}%）`
          : '③ 粉受けトレイを右のゴミ受けへスライド'
      }
    >
      {() => (
        <div className="space-y-3">
          {phase < 3 ? (
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                wipingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                scrub(e);
              }}
              onPointerMove={(e) => {
                if (wipingRef.current) scrub(e);
              }}
              onPointerUp={() => {
                wipingRef.current = false;
                lastPtRef.current = null;
              }}
              className="w-full rounded cursor-grab active:cursor-grabbing touch-none block"
              style={{ aspectRatio: '360 / 180' }}
            />
          ) : (
            <div className="rounded bg-[#222a36] border border-white/15 p-4 space-y-3">
              <div className="text-xs text-[#f1efea]/85 text-center">
                下部の粉受けトレイのチョーク屑を、右端のゴミ箱マークまでスライド回収してください
              </div>
              <div className="relative h-14 rounded bg-[#3b3026] border-2 border-[#7b5b3c] flex items-center px-3">
                <div className="absolute right-2 top-1 bottom-1 w-14 rounded border-2 border-dashed border-[#f5ce52]/70 flex items-center justify-center text-[10px] text-[#f5ce52] font-bold">
                  ゴミ受け
                </div>
                <div
                  className="h-9 w-16 rounded bg-[#e8e3d9] border border-[#b5ab99] shadow flex items-center justify-center text-[10px] text-[#28313f] font-bold pointer-events-none"
                  style={{ marginLeft: `${Math.min(72, trayX * 0.72)}%` }}
                >
                  チョーク屑
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={trayX}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setTrayX(v);
                  schoolAudio.playDialTick(v / 100);
                  if (v >= 92) {
                    schoolAudio.playSnap();
                    onFinish();
                  }
                }}
                className="w-full accent-[#f5ce52] touch-none"
              />
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 2. cls_attendance — 名簿＆時間割の誤記3箇所訂正
// =========================================================================
const ClsAttendanceTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  interface Cell {
    id: string;
    label: string;
    value: string;
    isError: boolean;
    correctVal?: string;
    options?: string[];
  }
  const initialCells: Cell[] = useMemo(
    () => [
      { id: 'date', label: '本日の曜日', value: '火曜', isError: true, correctVal: '木曜', options: ['火曜', '水曜', '木曜', '金曜'] },
      { id: 'p1', label: '1限', value: '国語', isError: false },
      { id: 'p2', label: '2限', value: '数学', isError: false },
      { id: 'p3', label: '3限', value: '理科', isError: true, correctVal: '英語', options: ['理科', '英語', '社会', '保健'] },
      { id: 's5', label: '5番 伊藤', value: '出席', isError: false },
      { id: 's7', label: '7番 鈴木', value: '出席', isError: true, correctVal: '欠席', options: ['出席', '遅刻', '欠席', '公欠'] },
    ],
    []
  );
  const [cells, setCells] = useState(initialCells);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fixedIds, setFixedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleTap = (cell: Cell) => {
    if (fixedIds.includes(cell.id)) return;
    if (!cell.isError) {
      schoolAudio.playErrorBuzz();
      setFeedback(`「${cell.label}」は黒板メモ通りで誤記ではありません（誤訂正なしで確認！）`);
      return;
    }
    schoolAudio.playClick();
    setFeedback(null);
    setEditingId(cell.id);
  };

  const applyChoice = (cell: Cell, choice: string) => {
    if (choice === cell.correctVal) {
      schoolAudio.playSnap();
      setCells((prev) => prev.map((c) => (c.id === cell.id ? { ...c, value: choice } : c)));
      const next = [...fixedIds, cell.id];
      setFixedIds(next);
      setEditingId(null);
      setFeedback(`「${cell.label}」を「${choice}」に訂正しました！`);
      if (next.length >= 3) onFinish();
    } else {
      schoolAudio.playErrorBuzz();
      setFeedback(`赤ペン✗：黒板メモと違います。もう一度確認してください！`);
    }
  };

  const editingCell = cells.find((c) => c.id === editingId);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`誤記訂正 ${fixedIds.length} / 3 箇所`}>
      {() => (
        <div className="space-y-3">
          <div className="rounded bg-[#263d34] border-2 border-[#7b5b3c] p-2.5 text-[11px] text-[#f5f2ea] space-y-0.5">
            <div className="text-[#f5ce52] font-bold">黒板メモ（基準）</div>
            <div>・日付は「木曜」　・3限は 理科 →「英語」へ変更　・出席番号7番は「欠席」</div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {cells.map((cell) => {
              const isFixed = fixedIds.includes(cell.id);
              return (
                <button
                  key={cell.id}
                  type="button"
                  onClick={() => handleTap(cell)}
                  className={`rounded p-2.5 text-left border transition-colors cursor-pointer ${
                    isFixed
                      ? 'bg-[#2c4e41] border-[#6ba38d] text-white'
                      : editingId === cell.id
                      ? 'bg-[#4f3d21] border-[#f5ce52] text-white'
                      : 'bg-[#f4efe4] text-[#222933] border-[#c4b49a] hover:brightness-95'
                  }`}
                >
                  <div className="text-[10px] opacity-75">{cell.label}</div>
                  <div className="text-sm font-bold flex items-center justify-between">
                    <span>{cell.value}</span>
                    {isFixed && <span className="text-[10px] text-[#6cf0a8]">訂正済</span>}
                  </div>
                </button>
              );
            })}
          </div>

          {editingCell && editingCell.options && (
            <div className="rounded bg-[#1a2230] border border-[#f5ce52]/60 p-2.5 space-y-2">
              <div className="text-xs font-bold text-[#f5ce52]">
                「{editingCell.label}」の正しい表記を選んでスタンプ：
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {editingCell.options.map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => applyChoice(editingCell, op)}
                    className="rounded bg-[#2b374c] hover:bg-[#6ba38d] py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    {op}
                  </button>
                ))}
              </div>
            </div>
          )}

          {feedback && (
            <div className="text-[11px] text-center text-[#f5ce52] bg-black/25 rounded px-2 py-1">{feedback}</div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 3. cls_grading — テスト採点・丸付け集計（3枚連続・テンキー入力＋赤印）
// =========================================================================
const ClsGradingTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const sheets = useMemo(
    () => [
      { name: '蒼井ミナ', key: ['ア', 'ウ', 'エ', 'ア', 'イ'], ans: ['ア', 'ウ', 'イ', 'ア', 'イ'] }, // 4 ok = 80
      { name: '高橋レン', key: ['7', '12', '24', '9', '15'], ans: ['7', '14', '24', '8', '15'] }, // 3 ok = 60
      { name: '佐藤ハル', key: ['東京', '大阪', '京都', '札幌', '福岡'], ans: ['東京', '大阪', '京都', '札幌', '長崎'] }, // 4 ok = 80
    ],
    []
  );
  const [sheetIdx, setSheetIdx] = useState(0);
  const [marks, setMarks] = useState<Array<'o' | 'x' | null>>([null, null, null, null, null]);
  const [scoreInput, setScoreInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const sheet = sheets[sheetIdx];
  const expectedScore = sheet.key.filter((k, i) => k === sheet.ans[i]).length * 20;

  const submit = () => {
    const marksOk = sheet.key.every((k, i) => (k === sheet.ans[i] ? marks[i] === 'o' : marks[i] === 'x'));
    if (!marksOk) {
      schoolAudio.playErrorBuzz();
      setMsg('〇/×の丸付けにミスがあります！模範解答と見比べてください');
      return;
    }
    if (Number(scoreInput) !== expectedScore) {
      schoolAudio.playErrorBuzz();
      setMsg(`合計点が違います！（正解数 × 20点）`);
      return;
    }
    schoolAudio.playSnap();
    if (sheetIdx + 1 >= sheets.length) {
      onFinish();
    } else {
      setSheetIdx(sheetIdx + 1);
      setMarks([null, null, null, null, null]);
      setScoreInput('');
      setMsg('赤枠印OK！次の答案へ');
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`答案 ${sheetIdx + 1} / 3（${sheet.name}）`}>
      {() => (
        <div className="space-y-2.5">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 text-[11px] font-bold text-[#f5ce52] px-1">
            <span>左：答案用紙</span>
            <span>採点</span>
            <span className="text-right">右：模範解答</span>
          </div>
          <div className="space-y-1.5">
            {sheet.key.map((k, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded bg-[#f4efe4] text-[#1f2630] px-2.5 py-1.5 text-xs">
                <span className="font-bold">Q{i + 1}: {sheet.ans[i]}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      schoolAudio.playClick();
                      setMarks((m) => m.map((v, idx) => (idx === i ? 'o' : v)));
                    }}
                    className={`h-6 w-7 rounded font-bold cursor-pointer border ${
                      marks[i] === 'o' ? 'bg-[#d4655a] text-white border-[#a83e34]' : 'bg-white border-black/20'
                    }`}
                  >
                    〇
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      schoolAudio.playClick();
                      setMarks((m) => m.map((v, idx) => (idx === i ? 'x' : v)));
                    }}
                    className={`h-6 w-7 rounded font-bold cursor-pointer border ${
                      marks[i] === 'x' ? 'bg-[#3b5d85] text-white border-[#294361]' : 'bg-white border-black/20'
                    }`}
                  >
                    ×
                  </button>
                </div>
                <span className="text-right text-[#466353] font-bold">{k}</span>
              </div>
            ))}
          </div>

          <div className="rounded bg-[#1a2230] border border-white/15 p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] text-[#f1efea]/70">合計欄（正解数×20）</div>
              <div className="font-mono-code text-xl font-bold text-[#f2958b]">{scoreInput || '---'} 点</div>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {['0', '2', '4', '6', '8', 'C'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    schoolAudio.playBeep(520 + (k === 'C' ? -100 : Number(k) * 30));
                    if (k === 'C') setScoreInput('');
                    else if (scoreInput.length < 3) setScoreInput((s) => s + k);
                  }}
                  className="h-7 w-7 rounded bg-white/12 hover:bg-white/22 text-xs font-bold cursor-pointer"
                >
                  {k}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={submit}
              className="shrink-0 rounded border-2 border-[#d4655a] bg-[#8f3830] hover:bg-[#b5483d] px-3 py-2 text-xs font-bold text-white cursor-pointer"
            >
              赤枠印
            </button>
          </div>
          {msg && <div className="text-[11px] text-center text-[#f5ce52]">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 4. cls_windows — 4連窓クレセント錠＆カーテン留め
// =========================================================================
const ClsWindowsTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [sash, setSash] = useState([22, 48, 30, 15]); // need >= 96
  const [lockDeg, setLockDeg] = useState([0, 0, 0, 0]); // need >= 90
  const [curtains, setCurtains] = useState<[boolean, boolean]>([false, false]);

  const checkDone = (ns: number[], nl: number[], nc: [boolean, boolean]) => {
    if (ns.every((v) => v >= 96) && nl.every((v) => v >= 90) && nc[0] && nc[1]) {
      schoolAudio.playSnap();
      onFinish();
    }
  };

  const closedCount = sash.filter((v) => v >= 96).length;
  const lockedCount = lockDeg.filter((v) => v >= 90).length;

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={`サッシ ${closedCount}/4 · 錠 ${lockedCount}/4 · カーテン ${Number(curtains[0]) + Number(curtains[1])}/2`}
    >
      {() => (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {sash.map((val, i) => {
              const shut = val >= 96;
              const locked = lockDeg[i] >= 90;
              return (
                <div key={i} className="rounded bg-[#1a2230] border border-white/15 p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span>第{i + 1}窓</span>
                    <span className={locked ? 'text-[#6cf0a8]' : shut ? 'text-[#f5ce52]' : 'text-[#f2958b]'}>
                      {locked ? '施錠OK' : shut ? '錠を回せ' : 'すき間あり'}
                    </span>
                  </div>
                  <div className="relative h-7 rounded bg-[#2d465c] border border-white/25 overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#9ec1d9]/40 border-r-4 border-[#e0d8cc]"
                      style={{ width: `${val}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      const next = sash.map((x, idx) => (idx === i ? v : x));
                      setSash(next);
                      if (v >= 96 && val < 96) schoolAudio.playSnap();
                      checkDone(next, lockDeg, curtains);
                    }}
                    className="w-full accent-[#8ec4de] touch-none"
                  />
                  <button
                    type="button"
                    disabled={!shut || locked}
                    onClick={() => {
                      schoolAudio.playDialTick(0.8);
                      const next = lockDeg.map((d, idx) => (idx === i ? Math.min(100, d + 45) : d));
                      setLockDeg(next);
                      if (next[i] >= 90) schoolAudio.playSnap();
                      checkDone(sash, next, curtains);
                    }}
                    className="w-full rounded py-1 text-[10px] font-bold cursor-pointer disabled:opacity-45 bg-[#6b5a36] hover:bg-[#8c7544] text-white flex items-center justify-center gap-1"
                  >
                    <RotateCw className="h-3 w-3" style={{ transform: `rotate(${lockDeg[i]}deg)` }} />
                    クレセント錠 {lockDeg[i]}°
                  </button>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['左カーテン', '右カーテン'] as const).map((label, i) => (
              <button
                key={label}
                type="button"
                disabled={curtains[i]}
                onClick={() => {
                  schoolAudio.playTapeZip();
                  const nc: [boolean, boolean] = [...curtains] as [boolean, boolean];
                  nc[i] = true;
                  setCurtains(nc);
                  checkDone(sash, lockDeg, nc);
                }}
                className={`rounded py-2 text-xs font-bold border cursor-pointer ${
                  curtains[i]
                    ? 'bg-[#2c4e41] border-[#6ba38d] text-white'
                    : 'bg-[#7d5e48] hover:bg-[#99755b] border-[#d6b692] text-white'
                }`}
              >
                {curtains[i] ? `${label}：タッセル固定済` : `${label}をタッセルに束ねる`}
              </button>
            ))}
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 5. cls_locker — 掃除ロッカー用具パズル収納（回転＋グリッド配置＋扉閉め）
// =========================================================================
interface LockerItem {
  id: string;
  label: string;
  color: string;
  cells: Array<[number, number]>;
}
const LOCKER_PIECES: LockerItem[] = [
  { id: 'broom', label: 'ホウキ', color: '#e5b94e', cells: [[0, 0], [0, 1], [0, 2]] },
  { id: 'mop', label: 'モップ', color: '#8ec4de', cells: [[0, 0], [0, 1], [0, 2]] },
  { id: 'dustpan', label: 'ちりとり', color: '#d4655a', cells: [[0, 0], [0, 1], [1, 1]] },
  { id: 'bucket', label: 'バケツ', color: '#6ba38d', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { id: 'rags', label: '雑巾箱', color: '#c9a67d', cells: [[0, 0], [1, 0]] },
];
function rotateCells(cells: Array<[number, number]>, times: number): Array<[number, number]> {
  let out = cells.map(([x, y]) => [x, y] as [number, number]);
  for (let t = 0; t < times % 4; t++) {
    out = out.map(([x, y]) => [-y, x] as [number, number]);
    const minX = Math.min(...out.map((p) => p[0]));
    const minY = Math.min(...out.map((p) => p[1]));
    out = out.map(([x, y]) => [x - minX, y - minY] as [number, number]);
  }
  return out;
}

const ClsLockerTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const GW = 5;
  const GH = 4;
  const [selectedId, setSelectedId] = useState<string>(LOCKER_PIECES[0].id);
  const [rots, setRots] = useState<Record<string, number>>({});
  const [placed, setPlaced] = useState<Record<string, { x: number; y: number; rot: number }>>({});
  const [doorSlide, setDoorSlide] = useState(0);

  const occupied = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(placed).forEach(([id, pos]) => {
      const piece = LOCKER_PIECES.find((p) => p.id === id)!;
      rotateCells(piece.cells, pos.rot).forEach(([dx, dy]) => {
        map.set(`${pos.x + dx},${pos.y + dy}`, id);
      });
    });
    return map;
  }, [placed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyR') {
        schoolAudio.playClick();
        setRots((r) => ({ ...r, [selectedId]: ((r[selectedId] ?? 0) + 1) % 4 }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  const placeAt = (gx: number, gy: number) => {
    const piece = LOCKER_PIECES.find((p) => p.id === selectedId);
    if (!piece) return;
    const rot = rots[selectedId] ?? 0;
    const shape = rotateCells(piece.cells, rot);
    for (const [dx, dy] of shape) {
      const cx = gx + dx;
      const cy = gy + dy;
      if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) {
        schoolAudio.playErrorBuzz();
        return;
      }
      const owner = occupied.get(`${cx},${cy}`);
      if (owner && owner !== selectedId) {
        schoolAudio.playErrorBuzz();
        return;
      }
    }
    schoolAudio.playSnap();
    const next = { ...placed, [selectedId]: { x: gx, y: gy, rot } };
    setPlaced(next);
    const nextUnplaced = LOCKER_PIECES.find((p) => !next[p.id]);
    if (nextUnplaced) setSelectedId(nextUnplaced.id);
  };

  const allPlaced = Object.keys(placed).length === LOCKER_PIECES.length;

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={allPlaced ? '② 扉をスライドして掛け金を下ろす' : `① 収納パズル ${Object.keys(placed).length}/5（Rキーで回転）`}
    >
      {() => (
        <div className="space-y-3">
          {!allPlaced ? (
            <>
              <div className="grid grid-cols-5 gap-1 mx-auto w-fit p-2 rounded bg-[#232b36] border-2 border-[#7b6c5a]">
                {Array.from({ length: GH }).map((_, gy) =>
                  Array.from({ length: GW }).map((_, gx) => {
                    const owner = occupied.get(`${gx},${gy}`);
                    const p = LOCKER_PIECES.find((it) => it.id === owner);
                    return (
                      <button
                        key={`${gx},${gy}`}
                        type="button"
                        onClick={() => placeAt(gx, gy)}
                        style={{ backgroundColor: p ? p.color : 'rgba(255,255,255,0.06)' }}
                        className="h-10 w-10 rounded border border-white/15 text-[9px] font-bold text-[#1a202c] cursor-pointer hover:brightness-110"
                      >
                        {p ? p.label.slice(0, 2) : ''}
                      </button>
                    );
                  })
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {LOCKER_PIECES.map((p) => {
                  const isPlaced = Boolean(placed[p.id]);
                  const active = selectedId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        schoolAudio.playClick();
                        if (isPlaced) {
                          const cp = { ...placed };
                          delete cp[p.id];
                          setPlaced(cp);
                        }
                        setSelectedId(p.id);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                        active ? 'border-white ring-2 ring-[#f5ce52]' : 'border-white/20 opacity-80'
                      }`}
                      style={{ backgroundColor: p.color, color: '#1a202c' }}
                    >
                      {p.label} {isPlaced ? '✓' : ''}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    schoolAudio.playClick();
                    setRots((r) => ({ ...r, [selectedId]: ((r[selectedId] ?? 0) + 1) % 4 }));
                  }}
                  className="px-2.5 py-1 rounded bg-[#3b526b] text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                >
                  <RotateCw className="h-3 w-3" /> 回転 ({(rots[selectedId] ?? 0) * 90}°)
                </button>
              </div>
            </>
          ) : (
            <div className="rounded bg-[#1e2632] border border-white/20 p-4 space-y-3 text-center">
              <div className="text-xs text-[#6cf0a8] font-bold">全5種ぴったり収納OK！扉を閉めてください</div>
              <input
                type="range"
                min={0}
                max={100}
                value={doorSlide}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDoorSlide(v);
                  schoolAudio.playDialTick(v / 100);
                  if (v >= 96) {
                    schoolAudio.playSnap();
                    onFinish();
                  }
                }}
                className="w-full accent-[#6ba38d] touch-none"
              />
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 6. cls_desks — 斜め机の列整列（レーザー基準線 ±6px / ±3°）
// =========================================================================
const ClsDesksTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const mult = getDifficultyMultiplier(difficulty);
  const posTol = 6 * mult.tolerance;
  const angTol = 3 * mult.tolerance;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState(0);
  const [lockedCount, setLockedCount] = useState(0);
  const [podiumDone, setPodiumDone] = useState(false);

  const desksRef = useRef(
    [
      { tx: 90, ty: 78 },
      { tx: 180, ty: 78 },
      { tx: 270, ty: 78 },
      { tx: 90, ty: 146 },
      { tx: 180, ty: 146 },
      { tx: 270, ty: 146 },
    ].map((t, i) => ({
      id: i,
      tx: t.tx,
      ty: t.ty,
      x: t.tx + (i % 2 === 0 ? -16 : 18),
      y: t.ty + (i % 3 === 0 ? 12 : -14),
      ang: (i % 2 === 0 ? 14 : -18),
      locked: false,
    }))
  );
  const draggingRef = useRef<number | null>(null);

  const renderCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = setupHiDpi(c, 360, 200);
    ctx.fillStyle = '#242b35';
    ctx.fillRect(0, 0, 360, 200);
    // Green laser reference lines
    ctx.strokeStyle = 'rgba(108,240,168,0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    [78, 146].forEach((y) => { ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(340, y); ctx.stroke(); });
    [90, 180, 270].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x, 186); ctx.stroke(); });
    ctx.setLineDash([]);

    // Teacher podium target
    ctx.strokeStyle = podiumDone ? '#6cf0a8' : '#f5ce52';
    ctx.lineWidth = 2;
    ctx.strokeRect(145, 10, 70, 22);
    ctx.fillStyle = podiumDone ? '#6ba38d' : 'rgba(245,206,82,0.22)';
    ctx.fillRect(145, 10, 70, 22);
    ctx.fillStyle = '#f1efea';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(podiumDone ? '教卓OK' : '教卓マーク', 180, 25);

    desksRef.current.forEach((d, idx) => {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate((d.ang * Math.PI) / 180);
      ctx.fillStyle = d.locked ? '#3f7c66' : idx === selected ? '#c49664' : '#8c6b47';
      ctx.strokeStyle = d.locked ? '#6cf0a8' : idx === selected ? '#f5ce52' : '#f1efea66';
      ctx.lineWidth = idx === selected ? 2.5 : 1.5;
      ctx.fillRect(-24, -14, 48, 28);
      ctx.strokeRect(-24, -14, 48, 28);
      ctx.fillStyle = '#fff';
      ctx.font = '700 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.locked ? 'OK' : String(idx + 1), 0, 0);
      ctx.restore();
    });
  };

  useEffect(() => {
    renderCanvas();
  });

  const tryLock = (d: (typeof desksRef.current)[number]) => {
    if (d.locked) return;
    if (Math.hypot(d.x - d.tx, d.y - d.ty) <= posTol && Math.abs(d.ang) <= angTol) {
      d.x = d.tx;
      d.y = d.ty;
      d.ang = 0;
      d.locked = true;
      schoolAudio.playSnap();
      setLockedCount(desksRef.current.filter((x) => x.locked).length);
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`机整列 ${lockedCount}/6 · 誤差±${Math.round(posTol)}px / ±${Math.round(angTol)}°`}>
      {() => (
        <div className="space-y-2.5">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              const c = canvasRef.current!;
              const p = getCanvasPt(c, e, 360, 200);
              const hit = desksRef.current.find((d) => !d.locked && Math.hypot(p.x - d.x, p.y - d.y) < 28);
              if (hit) {
                setSelected(hit.id);
                draggingRef.current = hit.id;
                c.setPointerCapture(e.pointerId);
                schoolAudio.playClick();
              }
            }}
            onPointerMove={(e) => {
              if (draggingRef.current === null) return;
              const d = desksRef.current[draggingRef.current];
              const p = getCanvasPt(canvasRef.current!, e, 360, 200);
              d.x = Math.max(28, Math.min(332, p.x));
              d.y = Math.max(46, Math.min(182, p.y));
              tryLock(d);
              renderCanvas();
            }}
            onPointerUp={() => {
              draggingRef.current = null;
            }}
            className="w-full rounded cursor-grab active:cursor-grabbing touch-none block"
            style={{ aspectRatio: '360 / 200' }}
          />
          <div className="flex items-center gap-2 text-xs">
            <span className="shrink-0">机#{selected + 1} 角度</span>
            <input
              type="range"
              min={-25}
              max={25}
              value={desksRef.current[selected]?.ang ?? 0}
              onChange={(e) => {
                const d = desksRef.current[selected];
                if (!d || d.locked) return;
                d.ang = Number(e.target.value);
                schoolAudio.playDialTick(0.3);
                tryLock(d);
                renderCanvas();
              }}
              className="flex-1 accent-[#f5ce52] touch-none"
            />
            <button
              type="button"
              disabled={lockedCount < 6 || podiumDone}
              onClick={() => {
                schoolAudio.playSnap();
                setPodiumDone(true);
                onFinish();
              }}
              className="shrink-0 rounded bg-[#6ba38d] disabled:opacity-40 text-[#18221e] font-bold px-3 py-1 text-[11px] cursor-pointer"
            >
              教卓を中央へ
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 7. cls_clock — 時計の電池交換＆時刻合わせ（ネジ→電池＋/−→16:25 ±2分）
// =========================================================================
const ClsClockTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [screws, setScrews] = useState([0, 0]);
  const [batts, setBatts] = useState<[boolean, boolean]>([false, false]);
  const [battPolarity, setBattPolarity] = useState<[number, number]>([1, -1]); // need [1, -1] (+up, -up)
  const [hour, setHour] = useState(14);
  const [min, setMin] = useState(0);

  const targetTotalMin = 16 * 60 + 25;
  const curTotalMin = hour * 60 + min;
  const diffMin = Math.abs(curTotalMin - targetTotalMin);
  const hourAngle = (hour % 12) * 30 + min * 0.5;
  const minAngle = min * 6;

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={step === 1 ? '① 背面ネジ2本を反時計回り外し' : step === 2 ? '② 単3電池の＋/−向き合わせ挿入' : '③ 裏ダイヤルで 16:25（±2分）'}
    >
      {() => (
        <div className="space-y-3">
          {step === 1 && (
            <div className="grid grid-cols-2 gap-3">
              {screws.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onPointerDown={() => {
                    schoolAudio.playDialTick(0.6);
                    const next = screws.map((x, idx) => (idx === i ? Math.min(100, x + 34) : x));
                    setScrews(next);
                    if (next[i] >= 100) schoolAudio.playSnap();
                    if (next.every((x) => x >= 100)) setStep(2);
                  }}
                  className="rounded bg-[#263042] border border-white/20 p-4 flex flex-col items-center gap-2 cursor-pointer"
                >
                  <div
                    className="h-10 w-10 rounded-full bg-[#9aa5b5] border-2 border-[#434d5c] flex items-center justify-center font-bold text-[#1e242e]"
                    style={{ transform: `rotate(-${v * 3.6}deg)` }}
                  >
                    ＋
                  </div>
                  <span className="text-[11px] font-bold">ネジ{i + 1}: {v >= 100 ? '外れた!' : `${v}%`}</span>
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3 text-center">
              <div className="text-xs text-[#f1efea]/80">極性表示に合わせて新品電池の向きを切り替え、2本ともセット！</div>
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((i) => {
                  const want = i === 0 ? 1 : -1;
                  const dir = battPolarity[i];
                  return (
                    <div key={i} className="rounded bg-[#1a2230] border border-white/15 p-3 space-y-2">
                      <div className="text-[10px] text-[#f5ce52]">枠の指示：{want > 0 ? '上が ＋' : '上が −'}</div>
                      <button
                        type="button"
                        onClick={() => {
                          schoolAudio.playClick();
                          setBattPolarity((p) => {
                            const np: [number, number] = [...p] as [number, number];
                            np[i] = -np[i];
                            return np;
                          });
                        }}
                        className="w-full py-2 rounded bg-[#364459] text-xs font-bold cursor-pointer"
                      >
                        現在：{dir > 0 ? '上が ＋' : '上が −'}（反転）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (dir !== want) {
                            schoolAudio.playErrorBuzz();
                            return;
                          }
                          schoolAudio.playSnap();
                          const nb: [boolean, boolean] = [...batts] as [boolean, boolean];
                          nb[i] = true;
                          setBatts(nb);
                          if (nb[0] && nb[1]) setStep(3);
                        }}
                        className={`w-full py-1.5 rounded text-xs font-bold cursor-pointer ${
                          batts[i] ? 'bg-[#3f7c66] text-white' : 'bg-[#f5ce52] text-[#1a202c]'
                        }`}
                      >
                        {batts[i] ? '挿入OK' : '新品を挿入'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-4">
                <svg viewBox="0 0 110 110" className="h-28 w-28">
                  <circle cx="55" cy="55" r="50" fill="#f4efe4" stroke="#73573e" strokeWidth="5" />
                  <line x1="55" y1="55" x2="55" y2="28" stroke="#222" strokeWidth="4" strokeLinecap="round" transform={`rotate(${hourAngle} 55 55)`} />
                  <line x1="55" y1="55" x2="55" y2="18" stroke="#d4655a" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${minAngle} 55 55)`} />
                  <circle cx="55" cy="55" r="3.5" fill="#222" />
                </svg>
                <div className="font-mono-code text-xl font-bold text-[#f5ce52]">
                  {hour}:{String(min).padStart(2, '0')}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-8">時</span>
                <input
                  type="range"
                  min={12}
                  max={20}
                  value={hour}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    setHour(h);
                    schoolAudio.playDialTick(0.4);
                    if (Math.abs(h * 60 + min - targetTotalMin) <= 2) {
                      schoolAudio.playSnap();
                      onFinish();
                    }
                  }}
                  className="flex-1 accent-[#f5ce52]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-8">分</span>
                <input
                  type="range"
                  min={0}
                  max={59}
                  value={min}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    setMin(m);
                    schoolAudio.playDialTick(0.6);
                    if (Math.abs(hour * 60 + m - targetTotalMin) <= 2) {
                      schoolAudio.playSnap();
                      onFinish();
                    }
                  }}
                  className="flex-1 accent-[#d4655a]"
                />
              </label>
              <div className="text-[11px] text-center text-[#f1efea]/70">目標誤差 ±2分（現在 {diffMin}分ズレ）</div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 8. cls_collate — プリントの丁合＆ホチキス留め（1→2→3→4→トントン整え→長押し0.5秒×3部）
// =========================================================================
const ClsCollateTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [setIdx, setSetIdx] = useState(0);
  const [nextPage, setNextPage] = useState(1);
  const [aligned, setAligned] = useState(false);
  const [staplePct, setStaplePct] = useState(0);
  const timerRef = useRef<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const pickPage = (p: number) => {
    if (nextPage > 4) return;
    if (p === nextPage) {
      schoolAudio.playClick();
      setNextPage(p + 1);
      setMsg(null);
    } else {
      schoolAudio.playErrorBuzz();
      setNextPage(1);
      setMsg('順序違い！1 → 2 → 3 → 4 の順で取り直してください');
    }
  };

  const startStaple = () => {
    if (!aligned) return;
    timerRef.current = window.setInterval(() => {
      setStaplePct((v) => {
        const nv = v + 12;
        if (nv >= 100) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          schoolAudio.playSnap();
          if (setIdx + 1 >= 3) {
            onFinish();
          } else {
            setSetIdx(setIdx + 1);
            setNextPage(1);
            setAligned(false);
            setStaplePct(0);
            setMsg(`${setIdx + 1}部完成！次の束を作りましょう`);
          }
          return 0;
        }
        return nv;
      });
    }, 55);
  };
  const stopStaple = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (staplePct > 0 && staplePct < 100) {
      setStaplePct(0);
      setMsg('長押し不足！0.5秒しっかり押さえてください');
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`作成部数 ${setIdx} / 3 部`}>
      {() => (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {[3, 1, 4, 2].map((p) => {
              const taken = p < nextPage;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => pickPage(p)}
                  className={`h-14 rounded font-bold text-sm border cursor-pointer ${
                    taken
                      ? 'bg-[#3f7c66] border-[#6cf0a8] text-white opacity-60'
                      : 'bg-[#f4efe4] border-[#c4b49a] text-[#222933] hover:brightness-95'
                  }`}
                >
                  P.{p}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={nextPage <= 4 || aligned}
              onClick={() => {
                schoolAudio.playTap();
                setAligned(true);
              }}
              className="rounded py-2.5 text-xs font-bold bg-[#486985] hover:bg-[#5980a3] disabled:opacity-40 text-white cursor-pointer"
            >
              {aligned ? '束の端：整列OK' : '束の端を叩いて整える'}
            </button>
            <button
              type="button"
              disabled={!aligned}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                startStaple();
              }}
              onPointerUp={stopStaple}
              onPointerCancel={stopStaple}
              className="rounded py-2.5 text-xs font-bold bg-[#d4655a] hover:bg-[#c2564c] disabled:opacity-40 text-white cursor-pointer touch-none"
            >
              左上ホチキス長押し ({staplePct}%)
            </button>
          </div>
          {msg && <div className="text-[11px] text-center text-[#f5ce52]">{msg}</div>}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 9. cls_vent — 換気扇フィルター掃除（ネジ4本→泡スポンジ8%以下→ドライヤー→締め直し）
// =========================================================================
const ClsVentTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [screwsOut, setScrewsOut] = useState([0, 0, 0, 0]);
  const [screwsIn, setScrewsIn] = useState([0, 0, 0, 0]);
  const [dirtPct, setDirtPct] = useState(100);
  const [dryPct, setDryPct] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<Float32Array>(new Float32Array(16 * 10));
  const initRef = useRef(1);
  const scrubbing = useRef(false);

  useEffect(() => {
    let s = 0;
    for (let i = 0; i < gridRef.current.length; i++) {
      const v = 0.65 + (i % 3) * 0.15;
      gridRef.current[i] = v;
      s += v;
    }
    initRef.current = s;
  }, []);

  useEffect(() => {
    if (step !== 2 || !canvasRef.current) return;
    const ctx = setupHiDpi(canvasRef.current, 320, 150);
    ctx.fillStyle = '#d3dbe3';
    ctx.fillRect(0, 0, 320, 150);
    // Filter mesh lines
    ctx.strokeStyle = '#92a0b0';
    ctx.lineWidth = 1;
    for (let x = 0; x < 320; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 150); ctx.stroke(); }
    for (let y = 0; y < 150; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(320, y); ctx.stroke(); }
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 16; x++) {
        const a = gridRef.current[y * 16 + x];
        if (a > 0.05) {
          ctx.fillStyle = `rgba(92,76,58,${Math.min(0.9, a)})`;
          ctx.fillRect(x * 20, y * 15, 20, 15);
        }
      }
    }
  });

  const scrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = getCanvasPt(canvasRef.current!, e, 320, 150);
    const gx = (p.x / 320) * 16;
    const gy = (p.y / 150) * 10;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 16; x++) {
        if (Math.hypot(x + 0.5 - gx, y + 0.5 - gy) < 2.2) {
          gridRef.current[y * 16 + x] = Math.max(0, gridRef.current[y * 16 + x] - 0.65);
        }
      }
    }
    let rem = 0;
    for (let i = 0; i < gridRef.current.length; i++) rem += gridRef.current[i];
    const pct = Math.round((rem / initRef.current) * 100);
    setDirtPct(pct);
    schoolAudio.playScrub();
    if (pct <= 8) {
      schoolAudio.playSnap();
      setStep(3);
    }
  };

  return (
    <B2TaskShell
      difficulty={difficulty}
      timeBudgetSec={timeBudgetSec}
      stepText={
        step === 1 ? '① ネジ4本を外す' : step === 2 ? `② 泡スポンジ洗浄（汚れ残り ${dirtPct}% / 目標≤8%）` : step === 3 ? `③ ドライヤー乾燥（${dryPct}%）` : '④ 4本ネジ締め直し'
      }
    >
      {() => (
        <div className="space-y-3">
          {step === 1 && (
            <div className="grid grid-cols-2 gap-2">
              {screwsOut.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    schoolAudio.playDialTick(0.5);
                    const next = screwsOut.map((x, idx) => (idx === i ? Math.min(100, x + 50) : x));
                    setScrewsOut(next);
                    if (next.every((x) => x >= 100)) {
                      schoolAudio.playSnap();
                      setStep(2);
                    }
                  }}
                  className="h-16 rounded bg-[#263042] border border-white/20 text-xs font-bold cursor-pointer"
                >
                  角ネジ{i + 1}（反時計）{v >= 100 ? '✓ 外済' : `${v}%`}
                </button>
              ))}
            </div>
          )}
          {step === 2 && (
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => { scrubbing.current = true; e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
              onPointerMove={(e) => { if (scrubbing.current) scrub(e); }}
              onPointerUp={() => { scrubbing.current = false; }}
              className="w-full rounded cursor-pointer touch-none block"
              style={{ aspectRatio: '320 / 150' }}
            />
          )}
          {step === 3 && (
            <div className="space-y-3 text-center">
              <div className="h-4 rounded bg-white/15 overflow-hidden">
                <div className="h-full bg-[#e5a94e]" style={{ width: `${dryPct}%` }} />
              </div>
              <button
                type="button"
                onClick={() => {
                  schoolAudio.playTapeZip();
                  setDryPct((d) => {
                    const nd = Math.min(100, d + 20);
                    if (nd >= 100) { schoolAudio.playSnap(); setStep(4); }
                    return nd;
                  });
                }}
                className="w-full rounded py-3 bg-[#e5a94e] text-[#1a202c] font-bold text-xs cursor-pointer"
              >
                ドライヤーの風を当てる（タップ連打 {dryPct}%）
              </button>
            </div>
          )}
          {step === 4 && (
            <div className="grid grid-cols-2 gap-2">
              {screwsIn.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    schoolAudio.playDialTick(0.8);
                    const next = screwsIn.map((x, idx) => (idx === i ? Math.min(100, x + 50) : x));
                    setScrewsIn(next);
                    if (next.every((x) => x >= 100)) {
                      schoolAudio.playSnap();
                      onFinish();
                    }
                  }}
                  className="h-16 rounded bg-[#2c4e41] border border-[#6ba38d] text-xs font-bold cursor-pointer"
                >
                  角ネジ{i + 1}（時計締め）{v >= 100 ? '✓ 完了' : `${v}%`}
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
// 10. cls_lostfound — 落とし物箱のラベル照合仕分け（8品・引っかけ混ぜ）
// =========================================================================
const ClsLostFoundTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const items = useMemo(
    () => [
      { label: '青い筆箱', dest: '2年B組', color: '#5b82a6' },
      { label: '銀の定期券', dest: '事務室', color: '#9aa5b5' },
      { label: '赤い体操着', dest: '体育倉庫', color: '#d4655a' },
      { label: '赤い筆箱（引っかけ）', dest: '事務室', color: '#c45b51' },
      { label: '青いジャージ', dest: '体育倉庫', color: '#467096' },
      { label: '黄のノート（2B名記）', dest: '2年B組', color: '#e5b94e' },
      { label: '銀の生徒手帳', dest: '事務室', color: '#b4bcc9' },
      { label: '白いハチマキ', dest: '体育倉庫', color: '#f1efea' },
    ],
    []
  );
  const trays = ['2年B組', '事務室', '体育倉庫'];
  const [idx, setIdx] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const cur = items[idx];

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`仕分け ${idx} / ${items.length}`}>
      {() => (
        <div className="space-y-3">
          <div className="rounded bg-[#f5e6b3] text-[#2c261d] p-2 text-[11px] font-bold">
            特徴メモ：青い筆箱・2B名記→2年B組 ／ 銀色系・赤い筆箱→事務室 ／ 体操着・ジャージ・ハチマキ→体育倉庫
          </div>
          <div
            className="rounded p-4 text-center font-bold text-sm border-2 border-white/25"
            style={{ backgroundColor: cur?.color, color: cur?.color === '#f1efea' || cur?.color === '#e5b94e' ? '#1a202c' : '#fff' }}
          >
            {cur?.label}
          </div>
          {err && <div className="text-[11px] text-center text-[#f2958b]">{err}</div>}
          <div className="grid grid-cols-3 gap-2">
            {trays.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  if (!cur) return;
                  if (t === cur.dest) {
                    schoolAudio.playSnap();
                    setErr(null);
                    if (idx + 1 >= items.length) onFinish();
                    else setIdx(idx + 1);
                  } else {
                    schoolAudio.playErrorBuzz();
                    setErr(`「${cur.label}」の返却先が違います！`);
                  }
                }}
                className="rounded py-3 bg-[#2c384b] hover:bg-[#6ba38d] text-xs font-bold text-white cursor-pointer"
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};
