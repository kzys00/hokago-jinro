import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { AssignedTask } from '../game/types';
import { schoolAudio } from '../game/audio';

interface Props {
  task: AssignedTask;
  onComplete: (spotId: string) => void;
  onClose: () => void;
}

export const TaskModal: React.FC<Props> = ({ task, onComplete, onClose }) => {
  const [done, setDone] = useState(false);

  const finish = () => {
    if (done) return;
    setDone(true);
    schoolAudio.playTaskComplete();
    window.setTimeout(() => onComplete(task.spotId), 680);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-md bg-[#f4efe6] text-[#28313f] border-2 border-[#73573e] shadow-2xl p-5 anim-pop"
      >
        <div className="flex items-center justify-between border-b border-[#73573e]/25 pb-2.5 mb-4">
          <div>
            <div className="text-[11px] font-bold text-[#73573e]">{task.roomName}</div>
            <h3 className="text-base font-bold">{task.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded hover:bg-black/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col items-center justify-center py-12 text-[#283b33] anim-pop">
            <CheckCircle2 className="h-14 w-14 text-[#6ba38d] mb-2" />
            <div className="text-lg font-bold">タスク完了！</div>
          </div>
        ) : (
          <TaskBody kind={task.kind} onFinish={finish} />
        )}
      </div>
    </div>
  );
};

const TaskBody: React.FC<{ kind: AssignedTask['kind']; onFinish: () => void }> = ({ kind, onFinish }) => {
  switch (kind) {
    case 'blackboard_erase':
      return <BlackboardEraseGame onFinish={onFinish} />;
    case 'attendance_check':
      return <AttendanceGame onFinish={onFinish} />;
    case 'print_sort':
      return <PrintSortGame onFinish={onFinish} />;
    case 'window_lock':
      return <WindowLockGame onFinish={onFinish} />;
    case 'locker_close':
      return <LockerCloseGame onFinish={onFinish} />;
    case 'desk_align':
      return <DeskAlignGame onFinish={onFinish} />;
    case 'book_sort':
      return <BookSortGame onFinish={onFinish} />;
    case 'barcode_scan':
      return <BarcodeScanGame onFinish={onFinish} />;
    case 'color_mix':
      return <ColorMixGame onFinish={onFinish} />;
    case 'wire_connect':
      return <WireConnectGame onFinish={onFinish} />;
    case 'piano_memory':
      return <PianoMemoryGame onFinish={onFinish} />;
    case 'volume_mixer':
      return <VolumeMixerGame onFinish={onFinish} />;
    case 'chime_switch':
      return <ChimeSwitchGame onFinish={onFinish} />;
    case 'line_draw':
      return <LineDrawGame onFinish={onFinish} />;
    case 'ball_gather':
      return <BallGatherGame onFinish={onFinish} />;
    case 'hurdle_align':
      return <HurdleAlignGame onFinish={onFinish} />;
    case 'sand_rake':
      return <SandRakeGame onFinish={onFinish} />;
  }
};

/* ---------- 1. 黒板消し (Scratch-erase doodles) ---------- */
const BlackboardEraseGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [spots, setSpots] = useState(() =>
    Array.from({ length: 8 }, (_, i) => ({
      id: i,
      x: 16 + (i % 4) * 22,
      y: i < 4 ? 32 : 66,
      cleared: false,
    }))
  );
  const clear = (id: number) => {
    setSpots((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, cleared: true } : s));
      if (next.every((s) => s.cleared)) onFinish();
      return next;
    });
    schoolAudio.playChalk();
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-3">落書きをなぞるかタップして黒板をきれいに消しましょう。</p>
      <div className="relative h-44 rounded bg-chalkboard border-[6px] border-[#73573e] overflow-hidden touch-none">
        {spots.map((s) => (
          <button
            key={s.id}
            type="button"
            onPointerEnter={() => !s.cleared && clear(s.id)}
            onClick={() => !s.cleared && clear(s.id)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 font-chalk text-lg font-bold transition-opacity duration-200 cursor-pointer ${
              s.cleared ? 'opacity-0 pointer-events-none' : 'opacity-90 text-[#f1efea]'
            }`}
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
          >
            {s.id % 2 === 0 ? '落書' : '×△'}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- 2. 出席簿チェック ---------- */
const AttendanceGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [rows, setRows] = useState([
    { name: '蒼井ミナ', mark: '出席', typo: false, fixed: false },
    { name: '高橋レン', mark: '欠席？', typo: true, fixed: false },
    { name: '佐藤ハル', mark: '出席', typo: false, fixed: false },
    { name: '鈴木コハク', mark: '遅刻誤記', typo: true, fixed: false },
    { name: '伊藤ユイト', mark: '出席', typo: false, fixed: false },
  ]);
  const tap = (idx: number) => {
    setRows((prev) => {
      const next = prev.map((r, i) => (i === idx && r.typo ? { ...r, fixed: true, mark: '確認済' } : r));
      if (next.every((r) => !r.typo || r.fixed)) onFinish();
      return next;
    });
    schoolAudio.playTap();
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-[#5a5046] mb-2">赤文字の誤記・欠席箇所をタップして確認しましょう。</p>
      {rows.map((r, i) => (
        <button
          key={r.name}
          type="button"
          onClick={() => tap(i)}
          className={`flex w-full items-center justify-between rounded border px-3 py-2 text-sm cursor-pointer ${
            r.fixed
              ? 'bg-[#6ba38d]/20 border-[#6ba38d]'
              : r.typo
              ? 'bg-[#d4655a]/15 border-[#d4655a]/60 font-bold text-[#9e3127]'
              : 'bg-white border-black/10'
          }`}
        >
          <span>{r.name}</span>
          <span className="text-xs">{r.mark}</span>
        </button>
      ))}
    </div>
  );
};

/* ---------- 3. プリント仕分け ---------- */
const PrintSortGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [items, setItems] = useState([
    { id: 1, title: '二次関数', subj: '数学' },
    { id: 2, title: '枕草子', subj: '国語' },
    { id: 3, title: '三角比', subj: '数学' },
  ]);
  const sort = (subj: string) => {
    if (items.length === 0) return;
    if (items[0].subj === subj) {
      schoolAudio.playTap();
      const rest = items.slice(1);
      setItems(rest);
      if (rest.length === 0) onFinish();
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#5a5046]">先頭のプリントを正しい教科の山へ仕分けてください。</p>
      {items[0] && (
        <div className="rounded bg-white border border-[#9e7b5b]/40 p-5 text-center shadow">
          <div className="text-xs text-[#73573e] mb-1">残り {items.length}枚</div>
          <div className="text-lg font-bold">{items[0].title}</div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => sort('数学')} className="h-12 rounded bg-[#5b82a6] text-white font-bold text-sm cursor-pointer">
          数学の山へ
        </button>
        <button type="button" onClick={() => sort('国語')} className="h-12 rounded bg-[#d4655a] text-white font-bold text-sm cursor-pointer">
          国語の山へ
        </button>
      </div>
    </div>
  );
};

/* ---------- 4. 窓のカギ閉め ---------- */
const WindowLockGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [val, setVal] = useState(0);
  return (
    <div className="space-y-4 py-2">
      <p className="text-xs text-[#5a5046]">スライド錠を右端（100%）までしっかり閉めてください。</p>
      <div className="rounded bg-[#cfd8dc] p-5 border border-[#78909c]">
        <input
          type="range"
          min={0}
          max={100}
          value={val}
          onChange={(e) => {
            const v = Number(e.target.value);
            setVal(v);
            if (v >= 98) onFinish();
          }}
          className="w-full h-4 accent-[#283b33] cursor-pointer"
        />
        <div className="mt-2 text-center font-mono-code text-sm font-bold">{val}%</div>
      </div>
    </div>
  );
};

/* ---------- 5. ロッカーの扉閉め ---------- */
const LockerCloseGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [open, setOpen] = useState([true, true, true, true]);
  const closeOne = (i: number) => {
    schoolAudio.playTap();
    setOpen((prev) => {
      const next = prev.map((v, idx) => (idx === i ? false : v));
      if (next.every((v) => !v)) onFinish();
      return next;
    });
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-3">開いているロッカーの扉をすべて閉めましょう。</p>
      <div className="grid grid-cols-2 gap-3">
        {open.map((isOpen, i) => (
          <button
            key={i}
            type="button"
            onClick={() => isOpen && closeOne(i)}
            className={`h-20 rounded border-2 font-bold text-sm transition-colors cursor-pointer ${
              isOpen
                ? 'bg-[#e6dfd3] border-[#d4655a] text-[#9e3127]'
                : 'bg-[#b9b1a3] border-[#6ba38d] text-[#283b33]'
            }`}
          >
            {isOpen ? `No.${i + 1}（開）` : `No.${i + 1}（閉）`}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- 6. 机のズレ直し ---------- */
const DeskAlignGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [angles, setAngles] = useState([18, -14, 12]);
  const fix = (i: number) => {
    schoolAudio.playTap();
    setAngles((prev) => {
      const next = prev.map((a, idx) => (idx === i ? 0 : a));
      if (next.every((a) => a === 0)) onFinish();
      return next;
    });
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-4">傾いた机をタップして列をまっすぐ揃えましょう。</p>
      <div className="flex justify-around py-6">
        {angles.map((a, i) => (
          <button
            key={i}
            type="button"
            onClick={() => fix(i)}
            className="h-16 w-20 rounded bg-[#9e7b5b] border-2 border-[#73573e] text-[#f1efea] text-xs font-bold shadow-md transition-transform duration-200 cursor-pointer"
            style={{ transform: `rotate(${a}deg)` }}
          >
            {a === 0 ? 'OK' : '整列'}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- 7. 図書室：背表紙の並べ替え ---------- */
const BookSortGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [nextNum, setNextNum] = useState(1);
  const order = [3, 1, 4, 2];
  const tap = (n: number) => {
    if (n === nextNum) {
      schoolAudio.playTap();
      if (n === 4) onFinish();
      else setNextNum(n + 1);
    }
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-3">1 → 2 → 3 → 4 の順に背表紙をタップして並べましょう。</p>
      <div className="flex justify-center gap-3 py-3">
        {order.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => tap(n)}
            className={`h-28 w-12 rounded font-mono-code font-bold text-lg shadow transition-all cursor-pointer ${
              n < nextNum ? 'bg-[#6ba38d] text-white opacity-70' : 'bg-[#5b82a6] text-[#f1efea]'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- 8. 図書室：バーコードスキャン ---------- */
const BarcodeScanGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [pos, setPos] = useState(0);
  const [scanning, setScanning] = useState(false);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (!scanning) return;
    const step = () => {
      setPos((p) => {
        if (p >= 100) {
          onFinish();
          return 100;
        }
        return p + 3;
      });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [scanning, onFinish]);

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#5a5046]">スキャンボタンを押して貸出バーコードを読み取ります。</p>
      <div className="relative h-20 rounded bg-white border border-black/15 flex items-center justify-center overflow-hidden">
        <div className="flex gap-1.5 h-12 items-center">
          {[3, 1, 2, 4, 1, 3, 2, 1, 4, 2, 3, 1].map((w, i) => (
            <div key={i} className="h-full bg-[#222]" style={{ width: w * 3 }} />
          ))}
        </div>
        <div
          className="absolute inset-y-0 w-1 bg-[#d4655a]"
          style={{ left: `${pos}%` }}
        />
      </div>
      <button
        type="button"
        onClick={() => setScanning(true)}
        className="w-full h-11 rounded bg-[#283b33] text-[#f1efea] font-bold text-sm cursor-pointer"
      >
        {scanning ? 'スキャン中...' : 'バーコードを読み取る'}
      </button>
    </div>
  );
};

/* ---------- 9. 図工室：絵の具の混色 ---------- */
const ColorMixGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [r, setR] = useState(110);
  const [g, setG] = useState(160);
  const target = { r: 210, g: 120, b: 95 };
  const check = () => {
    if (Math.abs(r - target.r) < 35 && Math.abs(g - target.g) < 35) {
      onFinish();
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#5a5046]">見本の色（左）に近づくようにスライダーを調整しましょう。</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="h-16 rounded border border-black/15" style={{ backgroundColor: `rgb(${target.r},${target.g},${target.b})` }} />
        <div className="h-16 rounded border border-black/15" style={{ backgroundColor: `rgb(${r},${g},${target.b})` }} />
      </div>
      <label className="block text-xs">赤 (R): {r}<input type="range" min={40} max={250} value={r} onChange={(e) => setR(+e.target.value)} className="w-full accent-[#d4655a]" /></label>
      <label className="block text-xs">緑 (G): {g}<input type="range" min={40} max={250} value={g} onChange={(e) => setG(+e.target.value)} className="w-full accent-[#6ba38d]" /></label>
      <button type="button" onClick={check} className="w-full h-10 rounded bg-[#283b33] text-white font-bold text-xs cursor-pointer">
        色を合わせる
      </button>
    </div>
  );
};

/* ---------- 10. 図工室：配線つなぎ ---------- */
const WireConnectGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [linked, setLinked] = useState<string[]>([]);
  const wires = [
    { id: 'r', col: '#d4655a', label: '赤' },
    { id: 'b', col: '#5b82a6', label: '青' },
    { id: 'y', col: '#e5b94e', label: '黄' },
  ];
  const rightOrder = [wires[2], wires[0], wires[1]];
  const clickRight = (id: string) => {
    if (selected === id && !linked.includes(id)) {
      schoolAudio.playTap();
      const next = [...linked, id];
      setLinked(next);
      setSelected(null);
      if (next.length === wires.length) onFinish();
    }
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-3">左の端子をタップし、右の同じ色に接続してください。</p>
      <div className="flex justify-between gap-8 py-2">
        <div className="space-y-3 flex-1">
          {wires.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelected(w.id)}
              className={`w-full h-10 rounded font-bold text-xs text-white border-2 cursor-pointer ${
                selected === w.id ? 'border-[#111]' : 'border-transparent'
              }`}
              style={{ backgroundColor: w.col, opacity: linked.includes(w.id) ? 0.45 : 1 }}
            >
              {w.label}
            </button>
          ))}
        </div>
        <div className="space-y-3 flex-1">
          {rightOrder.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => clickRight(w.id)}
              className="w-full h-10 rounded font-bold text-xs text-white cursor-pointer"
              style={{ backgroundColor: w.col, opacity: linked.includes(w.id) ? 0.45 : 1 }}
            >
              {linked.includes(w.id) ? '接続済' : w.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ---------- 11. 音楽室：鍵盤の記憶タップ ---------- */
const PianoMemoryGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const seq = [0, 2, 1];
  const [step, setStep] = useState(0);
  const notes = ['ド', 'レ', 'ミ'];
  const tap = (i: number) => {
    schoolAudio.playTap();
    if (i === seq[step]) {
      if (step + 1 === seq.length) onFinish();
      else setStep(step + 1);
    } else {
      setStep(0);
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#5a5046]">譜面通りに「ド → ミ → レ」の順で鍵盤をタップしましょう。</p>
      <div className="text-center font-bold text-sm text-[#5b82a6]">
        次：{notes[seq[step]]}（{step + 1}/3）
      </div>
      <div className="grid grid-cols-3 gap-2">
        {notes.map((n, i) => (
          <button
            key={n}
            type="button"
            onClick={() => tap(i)}
            className="h-24 rounded border-2 border-[#2e3a4b] bg-white hover:bg-[#f5ce52]/35 font-bold text-base cursor-pointer"
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- 12. 放送室：音量ミキサー ---------- */
const VolumeMixerGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [v1, setV1] = useState(20);
  const [v2, setV2] = useState(85);
  const check = () => {
    if (v1 >= 55 && v1 <= 75 && v2 >= 40 && v2 <= 60) onFinish();
  };
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#5a5046]">2つのフェーダーを緑ゾーン（上:55-75 / 下:40-60）に合わせてください。</p>
      <label className="block text-xs font-mono-code">CH-1: {v1}%<input type="range" value={v1} onChange={(e) => setV1(+e.target.value)} className="w-full accent-[#6ba38d]" /></label>
      <label className="block text-xs font-mono-code">CH-2: {v2}%<input type="range" value={v2} onChange={(e) => setV2(+e.target.value)} className="w-full accent-[#6ba38d]" /></label>
      <button type="button" onClick={check} className="w-full h-10 rounded bg-[#283b33] text-white font-bold text-xs cursor-pointer">
        レベル確定
      </button>
    </div>
  );
};

/* ---------- 13. 放送室：チャイム起動 ---------- */
const ChimeSwitchGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => (
  <div className="space-y-4 text-center py-3">
    <p className="text-xs text-[#5a5046]">放送テストのチャイムスイッチを押して起動しましょう。</p>
    <button
      type="button"
      onClick={() => {
        schoolAudio.playSchoolChime(false);
        onFinish();
      }}
      className="h-24 w-24 mx-auto rounded-full bg-[#d4655a] text-white font-bold text-sm border-4 border-[#f5ce52] shadow-lg hover:scale-105 transition-transform cursor-pointer"
    >
      チャイム
    </button>
  </div>
);

/* ---------- 14. 校庭：ライン引き ---------- */
const LineDrawGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [val, setVal] = useState(0);
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#5a5046]">ラインカーを右端まで引いて白いラインを描きましょう。</p>
      <div className="h-14 rounded bg-[#b98f6b] flex items-center px-3 relative overflow-hidden">
        <div className="absolute left-3 right-3 h-2 bg-white/30" />
        <div className="absolute left-3 h-2 bg-white" style={{ width: `${val * 0.92}%` }} />
        <input
          type="range"
          min={0}
          max={100}
          value={val}
          onChange={(e) => {
            const v = +e.target.value;
            setVal(v);
            if (v >= 98) onFinish();
          }}
          className="relative z-10 w-full accent-[#f1efea] cursor-pointer"
        />
      </div>
    </div>
  );
};

/* ---------- 15. 校庭：ボール回収 ---------- */
const BallGatherGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [count, setCount] = useState(4);
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#5a5046]">転がったボールをタップしてカゴに集めましょう（残り {count}個）。</p>
      <div className="flex justify-around items-center h-28 rounded bg-[#c4a782]/40 border border-[#73573e]/25">
        {Array.from({ length: count }).map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              schoolAudio.playTap();
              const next = count - 1;
              setCount(next);
              if (next === 0) onFinish();
            }}
            className="h-11 w-11 rounded-full bg-[#c97b55] border-2 border-[#3b2820] shadow hover:scale-110 transition-transform cursor-pointer"
          />
        ))}
      </div>
    </div>
  );
};

/* ---------- 16. 校庭：ハードル配置 ---------- */
const HurdleAlignGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [pos, setPos] = useState([12, 48, 86]);
  const [fixed, setFixed] = useState([false, false, false]);
  const tap = (i: number) => {
    schoolAudio.playTap();
    setFixed((prev) => {
      const next = prev.map((v, idx) => (idx === i ? true : v));
      if (next.every(Boolean)) onFinish();
      return next;
    });
    setPos((prev) => prev.map((v, idx) => (idx === i ? [25, 50, 75][i] : v)));
  };
  return (
    <div>
      <p className="text-xs text-[#5a5046] mb-3">各ハードルをタップして等間隔に並べましょう。</p>
      <div className="relative h-24 rounded bg-[#b98f6b]/55 border border-[#73573e]/30">
        {pos.map((p, i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-12 w-6 rounded transition-all cursor-pointer ${
              fixed[i] ? 'bg-[#6ba38d]' : 'bg-[#f5ce52]'
            }`}
            style={{ left: `${p}%` }}
          />
        ))}
      </div>
    </div>
  );
};

/* ---------- 17. 校庭：砂場ならし / 落ち葉掃除 ---------- */
const SandRakeGame: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [progress, setProgress] = useState(0);
  const lastDir = useRef(0);
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#5a5046]">スライダーを左右に動かしてきれいにならしましょう。</p>
      <input
        type="range"
        min={0}
        max={100}
        onChange={(e) => {
          const v = +e.target.value;
          const dir = v > 50 ? 1 : -1;
          if (dir !== lastDir.current) {
            lastDir.current = dir;
            setProgress((p) => {
              const np = Math.min(100, p + 20);
              if (np >= 100) onFinish();
              return np;
            });
          }
        }}
        className="w-full h-4 accent-[#9e7b5b] cursor-pointer"
      />
      <div className="h-3 rounded-full bg-black/10 overflow-hidden">
        <div className="h-full bg-[#6ba38d] transition-all" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
};
