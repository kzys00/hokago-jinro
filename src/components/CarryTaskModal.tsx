import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Package, ArrowRight, RotateCw, ShieldAlert } from 'lucide-react';
import { AssignedTask, CarryStage, CarryTaskKind, TaskDifficulty } from '../game/types';
import { getDifficultyMultiplier } from '../game/rules';
import { schoolAudio } from '../game/audio';
import {
  engineBalanceHold,
  engineCircuitWire,
  engineDragSnap,
  engineHeatBrake,
  engineOrderPuzzle,
  enginePrecisionDial,
  engineScrubErase,
  engineTiltPhysics,
} from '../game/taskEngines';

interface Props {
  task: AssignedTask;
  difficulty: TaskDifficulty;
  onStageAdvance: (spotId: string, nextStage: CarryStage) => void;
  onClose: () => void;
}

const STAGE_BADGE: Record<CarryStage, { label: string; bg: string; text: string }> = {
  pickup: { label: '受取工程', bg: '#f5b942', text: '#241c0d' },
  midway: { label: '経由工程', bg: '#5bc0d4', text: '#0d2229' },
  dropoff: { label: '配達工程', bg: '#e8833a', text: '#261409' },
  done: { label: '完了', bg: '#6ba38d', text: '#11211b' },
};

export const CarryTaskBody: React.FC<Props> = ({ task, difficulty, onStageAdvance }) => {
  const stage: CarryStage = task.carryStage ?? 'pickup';
  const badge = STAGE_BADGE[stage];
  const [stageDone, setStageDone] = useState(false);

  const finishStage = () => {
    if (stageDone) return;
    setStageDone(true);
    let next: CarryStage = 'done';
    if (stage === 'pickup') {
      next = task.midway ? 'midway' : 'dropoff';
      schoolAudio.playCarryPickup();
    } else if (stage === 'midway') {
      next = 'dropoff';
      schoolAudio.playSnap();
    } else {
      next = 'done';
      schoolAudio.playCarryDrop();
    }
    window.setTimeout(() => onStageAdvance(task.spotId, next), 620);
  };

  if (stageDone) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center anim-pop">
        <CheckCircle2 className="h-12 w-12 text-[#6ba38d] mb-2" />
        <div className="font-bold text-base text-[#f1efea]">
          {stage === 'pickup'
            ? '荷物を受け取りました！'
            : stage === 'midway'
            ? '封印確認OK！配達先へ向かってください'
            : '運搬タスク完了！'}
        </div>
        {stage !== 'dropoff' && (
          <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#f5ce52]">
            <Package className="h-3.5 w-3.5" />
            <span>3Dアイテムを持って</span>
            <ArrowRight className="h-3 w-3" />
            <span>{stage === 'pickup' && task.midway ? task.midway.roomName : task.dropoff?.roomName}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Stage stepper bar */}
      <div className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded px-2.5 py-1.5 border border-white/10">
        <span
          className="px-2 py-0.5 rounded font-bold"
          style={{ backgroundColor: badge.bg, color: badge.text }}
        >
          {badge.label}
        </span>
        <span className="text-[#f1efea]/80 truncate">
          {stage === 'pickup'
            ? task.pickup?.label ?? '受取'
            : stage === 'midway'
            ? task.midway?.label ?? '経由'
            : task.dropoff?.label ?? '配達'}
        </span>
        <span className="font-mono-code text-[#f5ce52] uppercase">{difficulty}</span>
      </div>

      {/* Render exact stage mini-game for all 12 carry tasks */}
      <CarryStageRouter
        kind={task.kind as CarryTaskKind}
        stage={stage}
        difficulty={difficulty}
        onFinish={finishStage}
      />
    </div>
  );
};

// ---------------- Engine Mount Wrapper ----------------

const EngineHost: React.FC<{
  mount: (el: HTMLElement) => () => void;
  deps: React.DependencyList;
}> = ({ mount, deps }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number>(0);
  void setRatio;
  void ratio;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cleanup = mount(el);
    return () => {
      cleanup?.();
      el.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return <div ref={ref} className="w-full" />;
};

// ---------------- Tape / Cut Slide Micro-Control ----------------

const TapeSlideControl: React.FC<{
  label: string;
  count: number;
  color?: string;
  buttonText?: string;
  onFinish: () => void;
}> = ({ label, count, color = '#e8c456', buttonText = '右へスライドして貼る', onFinish }) => {
  const [doneCount, setDoneCount] = useState(0);
  const [pct, setPct] = useState(0);
  const dragging = useRef(false);
  const startX = useRef(0);

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    startX.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    schoolAudio.playClick();
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p = Math.max(0, Math.min(100, ((e.clientX - startX.current) / Math.max(80, rect.width - 48)) * 100));
    setPct(p);
    if (p >= 92) {
      dragging.current = false;
      setPct(0);
      schoolAudio.playTapeZip();
      setDoneCount((prev) => {
        const next = prev + 1;
        if (next >= count) window.setTimeout(onFinish, 140);
        return next;
      });
    }
  };

  const handleUp = () => {
    dragging.current = false;
    setPct(0);
  };

  return (
    <div className="space-y-2.5">
      <div className="text-xs text-[#f1efea]/85 flex items-center justify-between">
        <span>{label}</span>
        <span className="font-mono-code text-[#f5ce52]">
          {doneCount} / {count}
        </span>
      </div>
      <div
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        style={{ touchAction: 'none' }}
        className="relative h-12 rounded bg-[#18202c] border border-white/25 overflow-hidden cursor-ew-resize select-none flex items-center px-3"
      >
        <div
          className="absolute inset-y-0 left-0 opacity-75 transition-[width] duration-75"
          style={{ width: `${Math.max(12, pct)}%`, backgroundColor: color }}
        />
        <div
          className="relative z-10 h-8 w-8 rounded bg-[#f4efe6] text-[#222] font-bold flex items-center justify-center shadow text-sm"
          style={{ transform: `translateX(${(pct / 100) * 180}px)` }}
        >
          →
        </div>
        <span className="relative z-10 ml-3 text-xs font-bold text-white/90 pointer-events-none">
          {buttonText}
        </span>
      </div>
      <div className="flex gap-1.5">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="h-2 flex-1 rounded-sm transition-colors"
            style={{ backgroundColor: i < doneCount ? '#6ba38d' : 'rgba(255,255,255,0.14)' }}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------- Stage Router for ALL 12 Carry Tasks ----------------

const CarryStageRouter: React.FC<{
  kind: CarryTaskKind;
  stage: CarryStage;
  difficulty: TaskDifficulty;
  onFinish: () => void;
}> = ({ kind, stage, difficulty, onFinish }) => {
  const mult = getDifficultyMultiplier(difficulty);
  const [sub, setSub] = useState(0);

  // Reset sub-step whenever task or stage changes
  useEffect(() => {
    setSub(0);
  }, [kind, stage]);

  const ctx = useMemo(() => ({ difficulty, sound: schoolAudio }), [difficulty]);

  // ------------------------------------------------------------------
  // 1. 印刷室のプリント束運搬 (carry_prints)
  // ------------------------------------------------------------------
  if (kind === 'carry_prints') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return (
          <EngineHost
            deps={[kind, stage, sub, difficulty]}
            mount={(el) =>
              engineDragSnap(el, ctx, {
                prompt: '散らばったプリント3束をそれぞれの仕分け枠へ揃えてください',
                parts: [
                  { id: 'p1', label: '1年用', color: '#f2ece1', w: 78, h: 48, slotX: 68, slotY: 88 },
                  { id: 'p2', label: '2年用', color: '#e6dfd1', w: 78, h: 48, slotX: 160, slotY: 88 },
                  { id: 'p3', label: '連絡紙', color: '#dfd6c4', w: 78, h: 48, slotX: 252, slotY: 88 },
                ],
                onProgress: () => {},
                onComplete: () => setSub(1),
              })
            }
          />
        );
      }
      return (
        <TapeSlideControl
          label="3束を黄テープでしっかり留めてください"
          count={3}
          onFinish={onFinish}
        />
      );
    }
    const cols = Math.max(4, Math.min(6, 5 + (difficulty === 'hard' ? 1 : difficulty === 'easy' ? -1 : 0)));
    return <PrintDistributeMini cols={cols} onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 2. 体育ボールカゴ運搬 (carry_balls)
  // ------------------------------------------------------------------
  if (kind === 'carry_balls') {
    if (stage === 'pickup') {
      return (
        <EngineHost
          deps={[kind, stage, difficulty]}
          mount={(el) =>
            engineDragSnap(el, ctx, {
              prompt: 'ボールをサイズ別のカゴ仕切りへドラッグして投入してください',
              parts: [
                { id: 'bb', label: 'バスケ', color: '#d4713b', w: 66, h: 66, slotX: 78, slotY: 112 },
                { id: 'vb', label: 'バレー', color: '#f2efe7', w: 58, h: 58, slotX: 162, slotY: 112 },
                { id: 'sb', label: 'サッカー', color: '#455163', w: 54, h: 54, slotX: 242, slotY: 112 },
              ],
              onProgress: () => {},
              onComplete: onFinish,
            })
          }
        />
      );
    }
    if (sub === 0) {
      return (
        <TiltLowerMini
          label="カゴを傾けすぎないようゆっくり床へ下ろしてください"
          onFinish={() => setSub(1)}
        />
      );
    }
    return (
      <EngineHost
        deps={[kind, stage, sub, difficulty]}
        mount={(el) =>
          engineDragSnap(el, ctx, {
            prompt: 'ボールスタンドの3箇所の受け皿を所定の位置へスナップしてください',
            parts: [
              { id: 's1', label: '左フック', color: '#6ba38d', w: 58, h: 36, slotX: 76, slotY: 108 },
              { id: 's2', label: '中央枠', color: '#6ba38d', w: 68, h: 36, slotX: 160, slotY: 108 },
              { id: 's3', label: '右フック', color: '#6ba38d', w: 58, h: 36, slotX: 244, slotY: 108 },
            ],
            onProgress: () => {},
            onComplete: onFinish,
          })
        }
      />
    );
  }

  // ------------------------------------------------------------------
  // 3. 図書室リターン本運搬 (carry_books)
  // ------------------------------------------------------------------
  if (kind === 'carry_books') {
    if (stage === 'pickup') {
      return (
        <EngineHost
          deps={[kind, stage, difficulty]}
          mount={(el) =>
            engineOrderPuzzle(el, ctx, {
              prompt: '箱の下から「重い図鑑 → 薄い文庫」の順に並べて箱詰めしてください',
              items: ['厚い植物大図鑑 (1.8kg)', '世界歴史事典 (1.2kg)', '数学問題集 (0.7kg)', '銀河鉄道の夜 (0.2kg)'],
              onProgress: () => {},
              onComplete: onFinish,
            })
          }
        />
      );
    }
    return (
      <EngineHost
        deps={[kind, stage, difficulty]}
        mount={(el) =>
          engineOrderPuzzle(el, ctx, {
            prompt: '分類コード昇順（100番台 → 500番台）で本棚に収めてください',
            items: ['110 哲学入門', '230 世界史', '370 教育学', '450 宇宙の謎', '540 電気工作'],
            onProgress: () => {},
            onComplete: onFinish,
          })
        }
      />
    );
  }

  // ------------------------------------------------------------------
  // 4. 音楽室の楽器＆譜面台運搬 (carry_instrument)
  // ------------------------------------------------------------------
  if (kind === 'carry_instrument') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return (
          <TapChecklistMini
            label="楽器ケースの留め具3か所をすべてロックしてください"
            items={['左バックル', '中央キーロック', '右バックル']}
            onFinish={() => setSub(1)}
          />
        );
      }
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineBalanceHold(el, ctx, {
              prompt: 'ケース取っ手の水平バランスを保って持ち上げてください',
              holdSeconds: Math.max(1.2, 1.5 * (difficulty === 'hard' ? 1.25 : 1)),
              onProgress: () => {},
              onComplete: onFinish,
            })
          }
        />
      );
    }
    if (sub === 0) {
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineDragSnap(el, ctx, {
              prompt: '譜面台を ①三脚 → ②支柱 → ③譜面盤 の順に組み立ててください',
              ordered: true,
              parts: [
                { id: 'leg', label: '①三脚', color: '#455163', w: 94, h: 36, slotX: 160, slotY: 160 },
                { id: 'pole', label: '②支柱', color: '#6b7a8d', w: 30, h: 74, slotX: 160, slotY: 108 },
                { id: 'tray', label: '③譜面盤', color: '#9e7b5b', w: 112, h: 46, slotX: 160, slotY: 56 },
              ],
              onProgress: () => {},
              onComplete: () => setSub(1),
            })
          }
        />
      );
    }
    return <KnobTightenMini count={2} label="固定ネジを2か所ともしっかり締めてください" onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 5. 理科試薬ケース運搬 (carry_reagents)
  // ------------------------------------------------------------------
  if (kind === 'carry_reagents') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return (
          <TapChecklistMini
            label="危険度ラベルを確認し、取り扱い注意メモにチェックしてください"
            items={['青：蒸留水（安全）', '黄：弱酸（手袋着用）', '赤：揮発液（衝撃厳禁）']}
            onFinish={() => setSub(1)}
          />
        );
      }
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineDragSnap(el, ctx, {
              prompt: '試験管4本を衝撃吸収スポンジのくぼみに差し込んでください',
              parts: [
                { id: 'r1', label: '青', color: '#5bc0d4', w: 36, h: 72, slotX: 70, slotY: 105 },
                { id: 'r2', label: '黄', color: '#f5ce52', w: 36, h: 72, slotX: 130, slotY: 105 },
                { id: 'r3', label: '緑', color: '#6ba38d', w: 36, h: 72, slotX: 190, slotY: 105 },
                { id: 'r4', label: '赤', color: '#d4655a', w: 36, h: 72, slotX: 250, slotY: 105 },
              ],
              onProgress: () => {},
              onComplete: onFinish,
            })
          }
        />
      );
    }
    return <ShelfHeightLockMini onFinish={onFinish} tol={Math.max(4, Math.round(9 * mult.tolerance))} />;
  }

  // ------------------------------------------------------------------
  // 6. 給食用お茶トレー運搬 (carry_tray)
  // ------------------------------------------------------------------
  if (kind === 'carry_tray') {
    if (stage === 'pickup') {
      return (
        <EngineHost
          deps={[kind, stage, difficulty]}
          mount={(el) =>
            engineDragSnap(el, ctx, {
              prompt: '伝票通り、左右対称にお茶セットをトレーに配置してください',
              parts: [
                { id: 'cupL', label: '湯呑L', color: '#f5f2eb', w: 48, h: 48, slotX: 90, slotY: 96 },
                { id: 'cupR', label: '湯呑R', color: '#f5f2eb', w: 48, h: 48, slotX: 230, slotY: 96 },
                { id: 'plate', label: '小皿', color: '#e6dfd3', w: 66, h: 42, slotX: 160, slotY: 126 },
                { id: 'napk', label: '巾着', color: '#d4655a', w: 46, h: 36, slotX: 160, slotY: 70 },
              ],
              onProgress: () => {},
              onComplete: onFinish,
            })
          }
        />
      );
    }
    return <CoasterAlignMini onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 7. 美術セット運搬 (carry_artset)
  // ------------------------------------------------------------------
  if (kind === 'carry_artset') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return <KnobTightenMini count={4} label="絵の具チューブ4本のキャップを最後まで締めてください" onFinish={() => setSub(1)} />;
      }
      return (
        <TapeSlideControl
          label="石膏像をプチプチ緩衝材で3回巻いてください"
          count={3}
          color="#a8c9d9"
          buttonText="スライドして巻く"
          onFinish={onFinish}
        />
      );
    }
    if (sub === 0) {
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineScrubErase(el, ctx, {
              prompt: 'モチーフ布のしわを手のひらでなぞって平らに伸ばしてください',
              baseBg: '#c9bfb0',
              dirtColor: '#7a7266',
              thresholdPct: 72,
              spots: 14,
              onProgress: () => {},
              onComplete: () => setSub(1),
            })
          }
        />
      );
    }
    return <RotateAlignMini label="石膏像を正面（0°）へ回して配置してください" targetDeg={0} onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 8. 放送用マイク＆リール運搬 (carry_micreel)
  // ------------------------------------------------------------------
  if (kind === 'carry_micreel') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return (
          <EngineHost
            deps={[kind, stage, sub, difficulty]}
            mount={(el) =>
              engineHeatBrake(el, ctx, {
                prompt: '発熱に注意しながらクランクを回してケーブルを巻き取ってください',
                actionLabel: '巻取りクランク（長押し）',
                onProgress: () => {},
                onComplete: () => setSub(1),
              })
            }
          />
        );
      }
      return (
        <TapChecklistMini
          label="ワイヤレスマイク2本をクッションケースに収納してください"
          items={['ハンドマイクA（電池確認）', 'ピンマイクB（風防装着）']}
          onFinish={onFinish}
        />
      );
    }
    if (sub === 0) {
      return (
        <TapeSlideControl
          label="赤い目印まで延長ケーブルを引き出してください"
          count={1}
          color="#d4655a"
          buttonText="赤印まで引き出す"
          onFinish={() => setSub(1)}
        />
      );
    }
    if (sub === 1) {
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineCircuitWire(el, ctx, {
              prompt: '赤・黄・緑の3色音声端子を同じ色へ結線してください',
              colors: ['#d4655a', '#f5ce52', '#6ba38d'],
              onProgress: () => {},
              onComplete: () => setSub(2),
            })
          }
        />
      );
    }
    return <GreenLampHoldMini label="テスト送信ボタンを長押しして緑ランプ点灯を確認してください" onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 9. 保健室救急箱運搬 (carry_firstaid)
  // ------------------------------------------------------------------
  if (kind === 'carry_firstaid') {
    if (stage === 'pickup') {
      return (
        <TapChecklistMini
          label="点検リストを見て不足していた2点を補充し、フタを閉めてください"
          items={['不足①：冷却シート（補充）', '不足②：滅菌ガーゼ（補充）', '仕上げ：フタをカチッと閉める']}
          onFinish={onFinish}
        />
      );
    }
    if (sub === 0) {
      return (
        <TapChecklistMini
          label="応急処置① 消毒コットンで手当てして、② ガーゼを当ててください"
          items={['① 消毒コットンで拭く', '② 滅菌ガーゼを当てる']}
          onFinish={() => setSub(1)}
        />
      );
    }
    return (
      <TapeSlideControl
        label="③ 仕上げに包帯テープをスライドして巻いてください"
        count={2}
        color="#f2efe9"
        buttonText="スライドして包帯固定"
        onFinish={onFinish}
      />
    );
  }

  // ------------------------------------------------------------------
  // 10. モップ＆バケツ運搬 (carry_mop)
  // ------------------------------------------------------------------
  if (kind === 'carry_mop') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return (
          <EngineHost
            deps={[kind, stage, sub, difficulty]}
            mount={(el) =>
              engineTiltPhysics(el, ctx, {
                prompt: '青い適正ライン（±6%）でちょうど水を止めてください',
                targetMinPct: 62 - Math.round(4 * mult.tolerance),
                targetMaxPct: 74 + Math.round(4 * mult.tolerance),
                onProgress: () => {},
                onComplete: () => setSub(1),
              })
            }
          />
        );
      }
      return (
        <TiltLowerMini
          label="洗剤ボトルを軽く傾けてキャップ1杯ぶん注いでください"
          onFinish={onFinish}
        />
      );
    }
    if (sub === 0) {
      return (
        <EngineHost
          deps={[kind, stage, sub, difficulty]}
          mount={(el) =>
            engineScrubErase(el, ctx, {
              prompt: 'こぼれたジュースと泥汚れをモップで92%以上拭き取ってください',
              baseBg: '#b89f82',
              dirtColor: '#5c4230',
              thresholdPct: 92,
              spots: 16,
              onProgress: () => {},
              onComplete: () => setSub(1),
            })
          }
        />
      );
    }
    return <KnobTightenMini count={3} label="絞りレバーを3回押して水気をしっかり切ってください" buttonLabel="ギューッと絞る" onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 11. 掲示チラシ段ボール運搬 (carry_flyers)
  // ------------------------------------------------------------------
  if (kind === 'carry_flyers') {
    if (stage === 'pickup') {
      if (sub === 0) {
        return <FlyerFilterMini onFinish={() => setSub(1)} />;
      }
      return (
        <TapeSlideControl
          label="段ボールを十字テープでしっかり封をしてください"
          count={2}
          color="#d9c68a"
          buttonText="スライドして十字テープ"
          onFinish={onFinish}
        />
      );
    }
    if (sub === 0) {
      return (
        <TapeSlideControl
          label="カッターでガムテープをまっすぐ開梱してください"
          count={1}
          color="#5b82a6"
          buttonText="カッターで開ける"
          onFinish={() => setSub(1)}
        />
      );
    }
    return <RackRefillMini onFinish={onFinish} />;
  }

  // ------------------------------------------------------------------
  // 12. 答案用紙セキュリティ運搬 (carry_exams) — 3段階！
  // ------------------------------------------------------------------
  if (stage === 'pickup') {
    if (sub === 0) {
      return (
        <TapChecklistMini
          label="答案束を確認し、抜け番号「17番」を見つけて差し込んでください"
          items={['14〜16番：異常なし', '抜け発見：17番（補充）', '18〜20番：異常なし']}
          onFinish={() => setSub(1)}
        />
      );
    }
    return (
      <RotateAlignMini
        label="逆さま（180°）に混ざっていた答案を正面（0°）へ直してください"
        targetDeg={0}
        initialDeg={180}
        onFinish={onFinish}
      />
    );
  }
  if (stage === 'midway') {
    if (sub === 0) {
      return <CountSheetsMini target={12} onFinish={() => setSub(1)} />;
    }
    return (
      <TapeSlideControl
        label="セキュリティ封筒に赤い封印シールを貼って密封してください"
        count={1}
        color="#c94238"
        buttonText="封印シールを貼る"
        onFinish={onFinish}
      />
    );
  }
  return (
    <EngineHost
      deps={[kind, stage, difficulty]}
      mount={(el) =>
        enginePrecisionDial(el, ctx, {
          prompt: '保管金庫の3桁ダイヤル錠を「右→左→右」に回して解錠してください',
          targets: [25, 65, 40],
          onProgress: () => {},
          onComplete: onFinish,
        })
      }
    />
  );
};

// ---------------- Tactile Supporting Sub-Widgets ----------------

const PrintDistributeMini: React.FC<{ cols: number; onFinish: () => void }> = ({ cols, onFinish }) => {
  const [counts, setCounts] = useState<number[]>(() => Array(cols).fill(0));
  const tap = (i: number) => {
    schoolAudio.playClick();
    setCounts((prev) => {
      const next = [...prev];
      next[i] = Math.min(3, next[i] + 1);
      if (next.every((v) => v >= 3)) {
        schoolAudio.playSnap();
        window.setTimeout(onFinish, 140);
      }
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">
        各列の机（{cols}列）へプリントを3回ずつ配ってください
      </p>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {counts.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            className={`h-24 rounded border flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-all active:scale-95 ${
              c >= 3
                ? 'bg-[#3f7c66] border-[#9bd0ba] text-white'
                : 'bg-[#2a3345] hover:bg-[#37435a] border-white/25 text-[#f1efea]'
            }`}
          >
            <span>{i + 1}列</span>
            <span className="font-mono-code text-base text-[#f5ce52]">{c}/3</span>
          </button>
        ))}
      </div>
    </div>
  );
};

const TiltLowerMini: React.FC<{ label: string; onFinish: () => void }> = ({ label, onFinish }) => {
  const [progress, setProgress] = useState(0);
  const [angle, setAngle] = useState(0);
  const holding = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!holding.current) return;
      if (Math.abs(angle) > 25) {
        schoolAudio.playShockWarn();
        setProgress((p) => Math.max(0, p - 2));
        return;
      }
      setProgress((p) => {
        const next = Math.min(100, p + 4.2);
        if (next >= 100) {
          holding.current = false;
          schoolAudio.playSnap();
          window.setTimeout(onFinish, 120);
        }
        return next;
      });
    }, 45);
    return () => window.clearInterval(id);
  }, [angle, onFinish]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">{label}</p>
      <div className="flex items-center justify-center py-3 bg-[#151a24] rounded border border-white/15">
        <div
          className="w-28 h-8 rounded bg-[#f5b942] border-2 border-[#73573e] transition-transform duration-75 flex items-center justify-center text-[11px] font-bold text-[#241c0d]"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          水平維持
        </div>
      </div>
      <label className="block text-[11px] text-[#f1efea]/75">
        傾き調整（±25°以内をキープ）：{angle}°
        <input
          type="range"
          min={-40}
          max={40}
          value={angle}
          onChange={(e) => setAngle(Number(e.target.value))}
          className="w-full accent-[#f5ce52] mt-1"
        />
      </label>
      <div className="h-2.5 rounded bg-black/45 overflow-hidden">
        <div className="h-full bg-[#6ba38d] transition-[width] duration-75" style={{ width: `${progress}%` }} />
      </div>
      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          holding.current = true;
        }}
        onPointerUp={() => (holding.current = false)}
        onPointerCancel={() => (holding.current = false)}
        style={{ touchAction: 'none' }}
        className="w-full h-11 rounded bg-[#6ba38d] hover:bg-[#5c947e] text-[#17211d] font-bold text-xs cursor-pointer select-none"
      >
        長押しして作業（{Math.round(progress)}%）
      </button>
    </div>
  );
};

const TapChecklistMini: React.FC<{
  label: string;
  items: string[];
  onFinish: () => void;
}> = ({ label, items, onFinish }) => {
  const [done, setDone] = useState<boolean[]>(() => items.map(() => false));
  const hit = (i: number) => {
    schoolAudio.playClick();
    setDone((prev) => {
      const next = [...prev];
      next[i] = true;
      if (next.every(Boolean)) {
        schoolAudio.playSnap();
        window.setTimeout(onFinish, 140);
      }
      return next;
    });
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-[#f1efea]/85">{label}</p>
      {items.map((text, i) => (
        <button
          key={text}
          type="button"
          onClick={() => hit(i)}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded border text-xs font-bold cursor-pointer transition-colors ${
            done[i]
              ? 'bg-[#3f7c66]/80 border-[#9bd0ba] text-white'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-[#f1efea]'
          }`}
        >
          <span>{text}</span>
          <span className="text-[#f5ce52]">{done[i] ? 'OK' : 'タップ'}</span>
        </button>
      ))}
    </div>
  );
};

const KnobTightenMini: React.FC<{
  label: string;
  count: number;
  buttonLabel?: string;
  onFinish: () => void;
}> = ({ label, count, buttonLabel = '締める', onFinish }) => {
  const [turns, setTurns] = useState<number[]>(() => Array(count).fill(0));
  const press = (i: number) => {
    schoolAudio.playDialTick(turns[i] * 0.15);
    setTurns((prev) => {
      const next = [...prev];
      next[i] = Math.min(3, next[i] + 1);
      if (next.every((v) => v >= 3)) {
        schoolAudio.playSnap();
        window.setTimeout(onFinish, 140);
      }
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">{label}</p>
      <div className="grid grid-cols-2 gap-2.5">
        {turns.map((v, i) => (
          <button
            key={i}
            type="button"
            onClick={() => press(i)}
            className={`h-18 py-2 rounded border flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-all ${
              v >= 3 ? 'bg-[#3f7c66] border-[#9bd0ba]' : 'bg-[#2a3345] hover:bg-[#38445c] border-white/20'
            }`}
          >
            <RotateCw
              className="h-5 w-5 text-[#f5ce52] transition-transform duration-150"
              style={{ transform: `rotate(${v * 90}deg)` }}
            />
            <span>{v >= 3 ? '固定完了' : `${buttonLabel} (${v}/3)`}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

const ShelfHeightLockMini: React.FC<{ tol: number; onFinish: () => void }> = ({ tol, onFinish }) => {
  const target = 64;
  const [h, setH] = useState(25);
  const [pin, setPin] = useState(0);
  const aligned = Math.abs(h - target) <= tol;
  const holding = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!holding.current || !aligned) return;
      setPin((p) => {
        const next = Math.min(100, p + 8);
        if (next >= 100) {
          holding.current = false;
          schoolAudio.playSnap();
          window.setTimeout(onFinish, 140);
        }
        return next;
      });
    }, 50);
    return () => window.clearInterval(id);
  }, [aligned, onFinish]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85 flex items-center gap-1.5">
        <ShieldAlert className="h-4 w-4 text-[#f5ce52]" />
        棚の高さを {target}±{tol}% に合わせてロックピンを長押ししてください
      </p>
      <div className="relative h-5 rounded bg-black/45 border border-white/20 overflow-hidden">
        <div
          className="absolute inset-y-0 bg-[#6ba38d]/45 border-x border-[#f5ce52]"
          style={{ left: `${target - tol}%`, width: `${tol * 2}%` }}
        />
        <div className="absolute top-0 bottom-0 w-2 bg-[#f5ce52]" style={{ left: `${h}%` }} />
      </div>
      <input type="range" min={0} max={100} value={h} onChange={(e) => setH(Number(e.target.value))} className="w-full accent-[#f5ce52]" />
      <button
        type="button"
        disabled={!aligned}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          holding.current = true;
        }}
        onPointerUp={() => (holding.current = false)}
        onPointerCancel={() => (holding.current = false)}
        style={{ touchAction: 'none' }}
        className="w-full h-11 rounded bg-[#6ba38d] disabled:bg-white/15 disabled:text-white/40 text-[#17211d] font-bold text-xs cursor-pointer select-none"
      >
        {aligned ? `ロックピンを押し込む（${pin}%）` : 'まず棚の高さを緑ゾーンに合わせてください'}
      </button>
    </div>
  );
};

const CoasterAlignMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [placed, setPlaced] = useState([false, false, false, false]);
  const [napDeg, setNapDeg] = useState(32);
  const allOk = placed.every(Boolean) && Math.abs(napDeg) <= 5;

  useEffect(() => {
    if (allOk) {
      schoolAudio.playSnap();
      const t = window.setTimeout(onFinish, 180);
      return () => window.clearTimeout(t);
    }
  }, [allOk, onFinish]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">コースター4点を配置し、ナプキンを直角（0°）に揃えてください</p>
      <div className="grid grid-cols-4 gap-2">
        {placed.map((ok, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              schoolAudio.playClick();
              setPlaced((prev) => prev.map((v, idx) => (idx === i ? true : v)));
            }}
            className={`h-12 rounded-full border-2 text-[11px] font-bold cursor-pointer ${
              ok ? 'bg-[#3f7c66] border-[#9bd0ba]' : 'bg-white/10 border-dashed border-white/40'
            }`}
          >
            {ok ? '済' : `席${i + 1}`}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 bg-[#151a24] p-3 rounded border border-white/15">
        <div
          className="h-10 w-10 bg-[#d4655a] border border-white/40 shrink-0"
          style={{ transform: `rotate(${napDeg}deg)` }}
        />
        <label className="flex-1 text-[11px]">
          ナプキン角度：{napDeg}°
          <input
            type="range"
            min={-45}
            max={45}
            value={napDeg}
            onChange={(e) => setNapDeg(Number(e.target.value))}
            className="w-full accent-[#f5ce52]"
          />
        </label>
      </div>
    </div>
  );
};

const RotateAlignMini: React.FC<{
  label: string;
  targetDeg: number;
  initialDeg?: number;
  onFinish: () => void;
}> = ({ label, targetDeg, initialDeg = 90, onFinish }) => {
  const [deg, setDeg] = useState(initialDeg);
  const diff = Math.abs(deg - targetDeg);
  useEffect(() => {
    if (diff <= 6) {
      schoolAudio.playSnap();
      const t = window.setTimeout(onFinish, 180);
      return () => window.clearTimeout(t);
    }
  }, [diff, onFinish]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">{label}</p>
      <div className="flex justify-center py-4 bg-[#151a24] rounded border border-white/15">
        <div
          className="h-16 w-12 rounded bg-[#f4efe6] border-2 border-[#73573e] text-[#28313f] flex flex-col items-center justify-center font-bold text-xs shadow"
          style={{ transform: `rotate(${deg}deg)` }}
        >
          <span>▲</span>
          <span>正面</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={-180}
          max={180}
          value={deg}
          onChange={(e) => setDeg(Number(e.target.value))}
          className="flex-1 accent-[#f5ce52]"
        />
        <span className="font-mono-code text-xs w-12 text-right">{deg}°</span>
      </div>
    </div>
  );
};

const GreenLampHoldMini: React.FC<{ label: string; onFinish: () => void }> = ({ label, onFinish }) => {
  const [val, setVal] = useState(0);
  const holding = useRef(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!holding.current) return;
      setVal((p) => {
        const next = Math.min(100, p + 6);
        if (next >= 100) {
          holding.current = false;
          schoolAudio.playBeep(880);
          window.setTimeout(onFinish, 140);
        }
        return next;
      });
    }, 45);
    return () => window.clearInterval(id);
  }, [onFinish]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/85">{label}</p>
      <div className="flex items-center justify-center py-3">
        <div
          className="h-12 w-12 rounded-full border-2 border-white/40 transition-colors"
          style={{
            backgroundColor: val >= 95 ? '#6ba38d' : val > 20 ? '#f5ce52' : '#3a3f4a',
            boxShadow: val >= 95 ? '0 0 18px #6ba38d' : 'none',
          }}
        />
      </div>
      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          holding.current = true;
        }}
        onPointerUp={() => (holding.current = false)}
        onPointerCancel={() => (holding.current = false)}
        style={{ touchAction: 'none' }}
        className="w-full h-11 rounded bg-[#6ba38d] text-[#17211d] font-bold text-xs cursor-pointer select-none"
      >
        テスト送信（長押し {Math.round(val)}%）
      </button>
    </div>
  );
};

const FlyerFilterMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [cards, setCards] = useState([
    { id: 'f1', label: '先月の体育祭案内（古）', isOld: true, done: false },
    { id: 'f2', label: '図書室・新刊リスト', isOld: false, done: false },
    { id: 'f3', label: '去年の文化祭ポスター（古）', isOld: true, done: false },
    { id: 'f4', label: '保健だより 12月号', isOld: false, done: false },
    { id: 'f5', label: '進路相談会のお知らせ', isOld: false, done: false },
    { id: 'f6', label: '合唱コンクール集合表', isOld: false, done: false },
  ]);

  const act = (id: string, discard: boolean) => {
    const target = cards.find((c) => c.id === id);
    if (!target) return;
    if (target.isOld !== discard) {
      schoolAudio.playErrorBuzz();
      return;
    }
    schoolAudio.playClick();
    setCards((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, done: true } : c));
      if (next.every((c) => c.done)) {
        schoolAudio.playSnap();
        window.setTimeout(onFinish, 140);
      }
      return next;
    });
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-[#f1efea]/85">古いチラシは「排除」、最新チラシは「箱へ」を選んでください</p>
      {cards
        .filter((c) => !c.done)
        .slice(0, 3)
        .map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-2 bg-white/10 rounded px-2.5 py-2 text-xs">
            <span className="truncate font-bold">{c.label}</span>
            <div className="flex gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => act(c.id, true)}
                className="px-2 py-1 rounded bg-[#b84b40] text-white font-bold cursor-pointer"
              >
                ← 排除
              </button>
              <button
                type="button"
                onClick={() => act(c.id, false)}
                className="px-2 py-1 rounded bg-[#3f7c66] text-white font-bold cursor-pointer"
              >
                箱へ →
              </button>
            </div>
          </div>
        ))}
    </div>
  );
};

const RackRefillMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [rows, setRows] = useState([0, 0, 0]);
  const add = (i: number) => {
    schoolAudio.playClick();
    setRows((prev) => {
      const next = [...prev];
      next[i] = Math.min(2, next[i] + 1);
      if (next.every((v) => v >= 2)) {
        schoolAudio.playSnap();
        window.setTimeout(onFinish, 140);
      }
      return next;
    });
  };
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-[#f1efea]/85">3段ラックに各2回ずつチラシを補充してください</p>
      {['上段ラック', '中段ラック', '下段ラック'].map((lbl, i) => (
        <button
          key={lbl}
          type="button"
          onClick={() => add(i)}
          className={`w-full h-11 rounded border px-3 flex items-center justify-between text-xs font-bold cursor-pointer ${
            rows[i] >= 2 ? 'bg-[#3f7c66] border-[#9bd0ba]' : 'bg-[#2a3345] hover:bg-[#38445c] border-white/20'
          }`}
        >
          <span>{lbl}</span>
          <span className="font-mono-code text-[#f5ce52]">{rows[i]} / 2</span>
        </button>
      ))}
    </div>
  );
};

const CountSheetsMini: React.FC<{ target: number; onFinish: () => void }> = ({ target, onFinish }) => {
  const [n, setN] = useState(0);
  const bump = () => {
    schoolAudio.playDialTick(n * 0.04);
    const next = n + 1;
    setN(next);
    if (next >= target) {
      schoolAudio.playSnap();
      window.setTimeout(onFinish, 140);
    }
  };
  return (
    <div className="space-y-3 text-center">
      <p className="text-xs text-[#f1efea]/85">
        答案用紙を1枚ずつめくって <strong className="text-[#f5ce52]">{target}枚</strong> 確認してください
      </p>
      <div className="font-mono-code text-4xl font-bold text-[#f5ce52] py-2">{n} / {target}</div>
      <button
        type="button"
        onClick={bump}
        className="w-full h-12 rounded bg-[#5b82a6] hover:bg-[#4e7294] active:scale-[0.98] text-white font-bold text-sm cursor-pointer"
      >
        めくってカウント (+1)
      </button>
    </div>
  );
};
