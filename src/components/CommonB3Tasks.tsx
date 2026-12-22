import React, { useMemo, useRef, useState } from 'react';
import { schoolAudio } from '../game/audio';
import { TaskDifficulty } from '../game/types';
import { B2TaskShell } from './ClassroomB2Tasks';
import { B3TaskProps } from './YardB3Tasks';

export const CommonB3Body: React.FC<B3TaskProps> = ({ kind, difficulty, timeBudgetSec, onFinish }) => {
  switch (kind) {
    case 'cm_register':
      return <CmRegisterTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_vending':
      return <CmVendingTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_budget':
      return <CmBudgetTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_poster':
      return <CmPosterTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_shoes':
      return <CmShoesTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_board':
      return <CmBoardTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_umbrella':
      return <CmUmbrellaTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    case 'cm_stamp':
      return <CmStampTask difficulty={difficulty} timeBudgetSec={timeBudgetSec} onFinish={onFinish} />;
    default:
      return null;
  }
};

// =========================================================================
// 11. cm_register — 購買レジの釣り銭計算＆硬貨トレー渡し（2客連続）
// =========================================================================
const CmRegisterTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const customers = useMemo(
    () => [
      { items: ['焼きそばパン 180円', 'お茶 120円', 'メロンパン 140円'], paid: 1000, change: 560 },
      { items: ['カレーパン 160円', '牛乳 110円', 'サンド 200円'], paid: 500, change: 30 },
    ],
    []
  );
  const [idx, setIdx] = useState(0);
  const [entered, setEntered] = useState('');
  const [traySum, setTraySum] = useState(0);
  const [step, setStep] = useState<'calc' | 'coins'>('calc');
  const cur = customers[idx];

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`お会計 ${idx + 1}/2 客目 (${step === 'calc' ? '釣り銭計算' : '硬貨出し'})`}>
      {() => (
        <div className="space-y-2.5 text-xs">
          <div className="rounded bg-[#f4efe4] text-[#222933] p-2.5 space-y-0.5">
            <div className="font-bold text-[#73573e]">購入品：{cur.items.join(' / ')}</div>
            <div>預かり：<strong className="text-[#d4655a]">{cur.paid}円</strong></div>
          </div>

          {step === 'calc' ? (
            <div className="space-y-2">
              <div className="text-center font-mono-code text-lg font-bold bg-[#141a24] rounded py-1.5 text-[#f5ce52]">
                お釣り入力：{entered || '---'} 円
              </div>
              <div className="grid grid-cols-6 gap-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'C', 'OK'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === 'C') { schoolAudio.playClick(); setEntered(''); }
                      else if (k === 'OK') {
                        if (Number(entered) === cur.change) { schoolAudio.playSnap(); setStep('coins'); setTraySum(0); }
                        else { schoolAudio.playErrorBuzz(); setEntered(''); }
                      } else if (entered.length < 4) {
                        schoolAudio.playBeep(560); setEntered((s) => s + k);
                      }
                    }}
                    className={`py-2 rounded font-bold cursor-pointer ${k === 'OK' ? 'bg-[#6ba38d] text-[#18221e]' : k === 'C' ? 'bg-[#8c4b44]' : 'bg-[#2c384b]'}`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-center">
              <div className="font-mono-code text-sm font-bold text-[#f5ce52]">
                トレー合計：{traySum}円 / 目標 {cur.change}円
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[500, 100, 50, 10].map((v) => (
                  <button key={v} type="button" onClick={() => {
                    schoolAudio.playClick();
                    setTraySum((t) => t + v);
                  }} className="py-2.5 rounded bg-[#a88a55] text-[#1a202c] font-bold cursor-pointer">
                    +{v}円
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setTraySum(0)} className="py-1.5 rounded bg-white/10 font-bold cursor-pointer">やり直し</button>
                <button type="button" onClick={() => {
                  if (traySum === cur.change) {
                    schoolAudio.playSnap();
                    if (idx + 1 >= customers.length) onFinish();
                    else { setIdx(idx + 1); setEntered(''); setStep('calc'); setTraySum(0); }
                  } else schoolAudio.playErrorBuzz();
                }} className="py-1.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">お釣り渡し確定</button>
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 12. cm_vending — 自販機の補充＆温度設定（HOT55℃ / COLD5℃）
// =========================================================================
const CmVendingTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const cans = useMemo(
    () => [
      { id: 'c1', l: 'コンポタ', temp: 'hot' }, { id: 'c2', l: '緑茶(冷)', temp: 'cold' },
      { id: 'c3', l: 'ミルクティー', temp: 'hot' }, { id: 'c4', l: 'サイダー', temp: 'cold' },
      { id: 'c5', l: 'ホットレモン', temp: 'hot' }, { id: 'c6', l: 'スポドリ', temp: 'cold' },
    ],
    []
  );
  const [idx, setIdx] = useState(0);
  const [hotT, setHotT] = useState(42);
  const [coldT, setColdT] = useState(14);
  const doneCans = idx >= cans.length;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={doneCans ? '② HOT 55℃ / COLD 5℃ に設定し閉扉' : `① 補充 ${idx}/6`}>
      {() => (
        <div className="space-y-3">
          {!doneCans ? (
            <>
              <div className="rounded bg-[#f4efe4] text-[#222933] p-4 text-center font-bold text-sm">
                {cans[idx].l}（{cans[idx].temp === 'hot' ? '赤HOT' : '青COLD'}）
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => {
                  if (cans[idx].temp === 'hot') { schoolAudio.playSnap(); setIdx(idx + 1); }
                  else schoolAudio.playErrorBuzz();
                }} className="py-3 rounded bg-[#b84b40] font-bold text-xs cursor-pointer">HOT 段（赤）</button>
                <button type="button" onClick={() => {
                  if (cans[idx].temp === 'cold') { schoolAudio.playSnap(); setIdx(idx + 1); }
                  else schoolAudio.playErrorBuzz();
                }} className="py-3 rounded bg-[#3b6f9e] font-bold text-xs cursor-pointer">COLD 段（青）</button>
              </div>
            </>
          ) : (
            <div className="space-y-2.5 text-xs">
              <label className="flex items-center gap-2">
                <span className="w-24 text-[#f2958b]">HOT {hotT}℃</span>
                <input type="range" min={35} max={70} value={hotT} onChange={(e) => { setHotT(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="flex-1 accent-[#d4655a]" />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-24 text-[#95b8d9]">COLD {coldT}℃</span>
                <input type="range" min={0} max={20} value={coldT} onChange={(e) => { setColdT(Number(e.target.value)); schoolAudio.playDialTick(0.3); }} className="flex-1 accent-[#5b82a6]" />
              </label>
              <button type="button" onClick={() => {
                if (Math.abs(hotT - 55) <= 2 && Math.abs(coldT - 5) <= 2) { schoolAudio.playSnap(); onFinish(); }
                else schoolAudio.playErrorBuzz();
              }} className="w-full py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">扉を閉めて確定</button>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 13. cm_budget — 生徒会予算表のエラー行2件特定＆修正＆決裁印
// =========================================================================
const CmBudgetTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const rows = useMemo(
    () => [
      { id: 0, club: '吹奏楽部', unit: 500, qty: 4, shown: 2000, err: false, fix: 2000 },
      { id: 1, club: '美術部', unit: 300, qty: 5, shown: 1800, err: true, fix: 1500 },
      { id: 2, club: '新聞部', unit: 200, qty: 6, shown: 1200, err: false, fix: 1200 },
      { id: 3, club: '野球部', unit: 400, qty: 3, shown: 1400, err: true, fix: 1200 },
      { id: 4, club: '図書委員', unit: 600, qty: 2, shown: 1200, err: false, fix: 1200 },
    ],
    []
  );
  const [marked, setMarked] = useState<number[]>([]);
  const [fixed, setFixed] = useState<Record<number, boolean>>({});
  const [editId, setEditId] = useState<number | null>(null);
  const [val, setVal] = useState('');
  const allFixed = rows.filter((r) => r.err).every((r) => fixed[r.id]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`エラー修正 ${Object.keys(fixed).length}/2 行`}>
      {() => (
        <div className="space-y-2 text-[11px]">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                if (!r.err) { schoolAudio.playErrorBuzz(); return; }
                schoolAudio.playClick();
                if (!marked.includes(r.id)) setMarked((m) => [...m, r.id]);
                setEditId(r.id);
                setVal('');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded border cursor-pointer ${
                fixed[r.id] ? 'bg-[#2c4e41] border-[#6cf0a8]' : marked.includes(r.id) ? 'bg-[#4f2826] border-[#d4655a]' : 'bg-[#263042] border-white/15'
              }`}
            >
              <span className="font-bold">{r.club}: {r.unit}×{r.qty}</span>
              <span className="font-mono-code">{fixed[r.id] ? `${r.fix}円 ✓` : `${r.shown}円`}</span>
            </button>
          ))}
          {editId !== null && (
            <div className="flex gap-1.5 items-center pt-1">
              <input
                type="number"
                value={val}
                onChange={(e) => setVal(e.target.value)}
                placeholder="正しい合計額"
                className="flex-1 rounded bg-[#141a24] border border-white/25 px-2 py-1.5 text-xs"
              />
              <button type="button" onClick={() => {
                const row = rows.find((x) => x.id === editId)!;
                if (Number(val) === row.fix) {
                  schoolAudio.playSnap();
                  setFixed((f) => ({ ...f, [editId]: true }));
                  setEditId(null);
                } else schoolAudio.playErrorBuzz();
              }} className="px-3 py-1.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold cursor-pointer">修正</button>
            </div>
          )}
          <button type="button" disabled={!allFixed} onClick={() => { schoolAudio.playSnap(); onFinish(); }} className="w-full py-2 rounded bg-[#d4655a] disabled:opacity-40 font-bold text-xs cursor-pointer">
            決裁印を押印する
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 14. cm_poster — ポスター四隅水平画鋲留め＆張り替え
// =========================================================================
const CmPosterTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [pulled, setPulled] = useState([false, false, false, false]);
  const [oldGone, setOldGone] = useState(false);
  const [tilt, setTilt] = useState(8);
  const [newPins, setNewPins] = useState([false, false, false, false]);

  const allPulled = pulled.every(Boolean);
  const levelOk = Math.abs(tilt) <= 2;

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={!allPulled ? '① 古い画鋲4本を順番に引き抜き' : !oldGone ? '② 古いポスターを剥がす' : '③ 水平±2°に合わせ新画鋲4本押し込み'}>
      {() => (
        <div className="space-y-3 text-center">
          {!allPulled ? (
            <div className="grid grid-cols-2 gap-2">
              {['左上', '右上', '左下', '右下'].map((l, i) => (
                <button key={l} type="button" onClick={() => {
                  schoolAudio.playClick();
                  setPulled((p) => p.map((x, idx) => (idx === i ? true : x)));
                }} className={`py-3 rounded text-xs font-bold cursor-pointer ${pulled[i] ? 'bg-[#3f7c66]' : 'bg-[#7d5e48]'}`}>
                  {pulled[i] ? `${l} 抜済` : `${l}の画鋲を抜く`}
                </button>
              ))}
            </div>
          ) : !oldGone ? (
            <button type="button" onClick={() => { schoolAudio.playTapeZip(); setOldGone(true); }} className="w-full py-5 rounded bg-[#a88255] text-[#1a202c] font-bold text-sm cursor-pointer">
              古いポスターを下へ剥がす
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="mx-auto w-44 py-4 rounded bg-[#f4efe4] text-[#222933] font-bold text-xs border-2 border-[#7b5b3c]" style={{ transform: `rotate(${tilt}deg)` }}>
                新・文化祭ポスター（{tilt}°）
              </div>
              <input type="range" min={-12} max={12} value={tilt} onChange={(e) => { setTilt(Number(e.target.value)); schoolAudio.playDialTick(0.2); }} className="w-full accent-[#f5ce52] touch-none" />
              <div className="grid grid-cols-4 gap-1.5">
                {['左上', '右上', '左下', '右下'].map((l, i) => (
                  <button key={l} type="button" disabled={!levelOk || newPins[i]} onClick={() => {
                    schoolAudio.playSnap();
                    const np = newPins.map((x, idx) => (idx === i ? true : x));
                    setNewPins(np);
                    if (np.every(Boolean)) onFinish();
                  }} className="py-2 rounded bg-[#6ba38d] disabled:opacity-40 text-[#18221e] text-[10px] font-bold cursor-pointer">
                    {newPins[i] ? '固定済' : `${l}留`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 15. cm_shoes — 下駄箱の番号札6枚整列＋上履き4足向き揃え
// =========================================================================
const CmShoesTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const goal = ['101', '102', '103', '104', '105', '106'];
  const [plates, setPlates] = useState(['104', '101', '106', '102', '105', '103']);
  const [sel, setSel] = useState<number | null>(null);
  const [shoes, setShoes] = useState([false, false, false, false]);
  const platesOk = plates.every((p, i) => p === goal[i]);

  const check = (sh: boolean[], plOk: boolean) => {
    if (plOk && sh.every(Boolean)) { schoolAudio.playSnap(); onFinish(); }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`番号札 ${platesOk ? 'OK' : '並べ替え中'} · 上履き ${shoes.filter(Boolean).length}/4`}>
      {() => (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {plates.map((p, i) => (
              <button key={p} type="button" onClick={() => {
                schoolAudio.playClick();
                if (sel === null) setSel(i);
                else {
                  const nx = [...plates]; [nx[sel], nx[i]] = [nx[i], nx[sel]];
                  setPlates(nx); setSel(null);
                  check(shoes, nx.every((x, idx) => x === goal[idx]));
                }
              }} className={`py-3 rounded font-mono-code font-bold text-sm border cursor-pointer ${sel === i ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#73573e] text-white border-white/20'}`}>
                {p}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {shoes.map((ok, i) => (
              <button key={i} type="button" onClick={() => {
                schoolAudio.playSnap();
                const ns = shoes.map((x, idx) => (idx === i ? true : x));
                setShoes(ns); check(ns, platesOk);
              }} className={`py-2 rounded text-[11px] font-bold cursor-pointer ${ok ? 'bg-[#3f7c66]' : 'bg-[#486985]'}`}>
                {ok ? '揃い済' : `上履き${i + 1}`}
              </button>
            ))}
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 16. cm_board — 掲示板のイベント日程順パズル（6枚→赤糸ピン連結）
// =========================================================================
const CmBoardTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const goal = ['5/20 中間考査', '5/28 避難訓練', '6/04 委員会', '6/12 球技大会', '6/20 進路講話', '6/28 体育祭準備'];
  const [cards, setCards] = useState([goal[3], goal[0], goal[5], goal[2], goal[4], goal[1]]);
  const [sel, setSel] = useState<number | null>(null);
  const [linked, setLinked] = useState(false);
  const ordered = cards.every((c, i) => c === goal[i]);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={ordered ? '② 赤糸ピンを順に連結' : '① 時系列順（左→右）へタップ入替'}>
      {() => (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            {cards.map((c, i) => (
              <button key={c} type="button" onClick={() => {
                schoolAudio.playClick();
                if (sel === null) setSel(i);
                else {
                  const nx = [...cards]; [nx[sel], nx[i]] = [nx[i], nx[sel]];
                  setCards(nx); setSel(null);
                  if (nx.every((x, idx) => x === goal[idx])) schoolAudio.playSnap();
                }
              }} className={`p-2 rounded text-[11px] font-bold border text-left cursor-pointer ${sel === i ? 'bg-[#f5ce52] text-[#1a202c]' : 'bg-[#f4efe4] text-[#222933] border-[#c4b49a]'}`}>
                {i + 1}. {c}
              </button>
            ))}
          </div>
          <button type="button" disabled={!ordered || linked} onClick={() => { schoolAudio.playTapeZip(); setLinked(true); onFinish(); }} className="w-full py-2 rounded bg-[#d4655a] disabled:opacity-40 font-bold text-xs cursor-pointer">
            赤糸ピンを順に連結して確定
          </button>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 17. cm_umbrella — 傘立て整理（色・長さ分類＋反対向き180°回転）
// =========================================================================
const CmUmbrellaTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const list = useMemo(
    () => [
      { id: 1, l: '赤い長傘', bin: 'red', flipped: false },
      { id: 2, l: '青い長傘', bin: 'blue', flipped: true },
      { id: 3, l: '折りたたみ傘①', bin: 'fold', flipped: false },
      { id: 4, l: '赤い長傘②', bin: 'red', flipped: true },
      { id: 5, l: '折りたたみ傘②', bin: 'fold', flipped: false },
      { id: 6, l: '青い長傘②', bin: 'blue', flipped: false },
      { id: 7, l: '赤い長傘③', bin: 'red', flipped: false },
      { id: 8, l: '折りたたみ傘③', bin: 'fold', flipped: true },
    ],
    []
  );
  const [idx, setIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(list[0].flipped);
  const cur = list[idx];

  const put = (bin: 'red' | 'blue' | 'fold') => {
    if (!cur) return;
    if (isFlipped || bin !== cur.bin) { schoolAudio.playErrorBuzz(); return; }
    schoolAudio.playSnap();
    if (idx + 1 >= list.length) onFinish();
    else {
      setIdx(idx + 1);
      setIsFlipped(list[idx + 1].flipped);
    }
  };

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`傘収納 ${idx}/${list.length}`}>
      {() => (
        <div className="space-y-3 text-center">
          <div className="rounded bg-[#263042] border border-white/20 p-3 space-y-2">
            <div className="text-sm font-bold">{cur?.l}</div>
            {isFlipped ? (
              <button type="button" onClick={() => { schoolAudio.playClick(); setIsFlipped(false); }} className="px-3 py-1.5 rounded bg-[#f5ce52] text-[#1a202c] font-bold text-xs cursor-pointer">
                持ち手が逆向き！180°回転する
              </button>
            ) : (
              <div className="text-[11px] text-[#6cf0a8]">向きOK！対応区画へ収納してください</div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <button type="button" onClick={() => put('red')} className="py-2.5 rounded bg-[#b84b40] font-bold cursor-pointer">長傘（赤）</button>
            <button type="button" onClick={() => put('blue')} className="py-2.5 rounded bg-[#3b6f9e] font-bold cursor-pointer">長傘（青）</button>
            <button type="button" onClick={() => put('fold')} className="py-2.5 rounded bg-[#6ba38d] text-[#18221e] font-bold cursor-pointer">折りたたみ上段</button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};

// =========================================================================
// 18. cm_stamp — 連絡帳・印鑑スタンプ押し（朱肉1回適正・5冊・0.4〜0.8s長押し）
// =========================================================================
const CmStampTask: React.FC<{ difficulty: TaskDifficulty; timeBudgetSec: number; onFinish: () => void }> = ({
  difficulty,
  timeBudgetSec,
  onFinish,
}) => {
  const [ink, setInk] = useState(0); // 1=good, >=2 smudge
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState('朱肉を1回だけ軽くタップしてから連絡帳に0.4〜0.8秒長押し');
  const downAt = useRef<number | null>(null);

  return (
    <B2TaskShell difficulty={difficulty} timeBudgetSec={timeBudgetSec} stepText={`押印完了 ${done}/5 冊`}>
      {() => (
        <div className="space-y-3 text-center">
          <div className="text-[11px] text-[#f5ce52]">{msg}</div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => {
              const ni = ink + 1;
              if (ni >= 2) {
                schoolAudio.playErrorBuzz();
                setInk(0);
                setMsg('インク滲み！朱肉を拭き取って1回だけ軽くタップしてください');
              } else {
                schoolAudio.playClick();
                setInk(1);
                setMsg('適正インクOK！確認枠に0.4〜0.8秒長押し押印');
              }
            }} className={`py-4 rounded font-bold text-xs cursor-pointer ${ink === 1 ? 'bg-[#d4655a] ring-2 ring-[#f5ce52]' : 'bg-[#8f3830]'}`}>
              朱肉パッド（状態：{ink === 1 ? '適正' : '未付'}）
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                downAt.current = performance.now();
              }}
              onPointerUp={() => {
                if (downAt.current === null) return;
                const dur = (performance.now() - downAt.current) / 1000;
                downAt.current = null;
                if (ink !== 1) { schoolAudio.playErrorBuzz(); setMsg('先に朱肉を1回タップしてください！'); return; }
                if (dur < 0.35 || dur > 0.95) {
                  schoolAudio.playErrorBuzz();
                  setMsg(`押圧 ${(dur).toFixed(2)}s：0.4〜0.8秒が適正です！`);
                  return;
                }
                schoolAudio.playSnap();
                setInk(0);
                const nd = done + 1;
                setDone(nd);
                setMsg(`${nd}冊目 OK！`);
                if (nd >= 5) onFinish();
              }}
              className="py-4 rounded bg-[#f4efe4] text-[#222933] font-bold text-xs border-2 border-[#d4655a] cursor-pointer touch-none"
            >
              連絡帳の確認枠（長押し）
            </button>
          </div>
        </div>
      )}
    </B2TaskShell>
  );
};
