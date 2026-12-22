import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X, Volume2, RotateCw, Droplets, Sparkles } from 'lucide-react';
import { AssignedTask, CarryStage, TaskDifficulty, TaskKind } from '../game/types';
import { schoolAudio } from '../game/audio';
import { PART_B2_TASK_BLUEPRINTS, PART_B3_TASK_BLUEPRINTS, PART_B4_TASK_BLUEPRINTS } from '../game/maps';
import { CarryTaskBody } from './CarryTaskModal';
import { ClassroomB2Body } from './ClassroomB2Tasks';
import { SpecialB2Body } from './SpecialB2Tasks';
import { YardB3Body } from './YardB3Tasks';
import { CommonB3Body } from './CommonB3Tasks';
import { GymB4Body } from './GymB4Tasks';
import { RoofB4Body } from './RoofB4Tasks';
import { UnivB4Body } from './UnivB4Tasks';

interface Props {
  task: AssignedTask;
  difficulty?: TaskDifficulty;
  onComplete: (spotId: string) => void;
  onStageAdvance?: (spotId: string, nextStage: CarryStage) => void;
  onClose: () => void;
}

export const TaskModal: React.FC<Props> = ({
  task,
  difficulty = 'normal',
  onComplete,
  onStageAdvance,
  onClose,
}) => {
  const [done, setDone] = useState(false);

  const finish = () => {
    if (done) return;
    setDone(true);
    schoolAudio.playTaskComplete();
    window.setTimeout(() => onComplete(task.spotId), 620);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/62 px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-md hud-panel p-5 text-[#f1efea] anim-pop max-h-[90vh] overflow-y-auto school-scroll"
      >
        <div className="flex items-start justify-between mb-3 gap-3">
          <div>
            <div className="text-[11px] text-[#f5ce52] font-bold">
              {task.isCarry ? '運搬タスク / ' : ''}
              {task.roomName}
            </div>
            <h2 className="text-lg font-bold leading-tight">{task.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col items-center justify-center py-10 text-[#6ba38d] anim-pop">
            <CheckCircle2 className="h-14 w-14 mb-2" />
            <div className="font-bold text-lg">タスク完了！</div>
          </div>
        ) : task.isCarry ? (
          <CarryTaskBody
            task={task}
            difficulty={difficulty}
            onStageAdvance={(spotId, nextStage) => {
              if (onStageAdvance) onStageAdvance(spotId, nextStage);
              else if (nextStage === 'done') onComplete(spotId);
            }}
            onClose={onClose}
          />
        ) : (() => {
          const b2 = PART_B2_TASK_BLUEPRINTS.find((b) => b.kind === task.kind);
          if (b2) {
            return b2.wing === 'classroom' ? (
              <ClassroomB2Body
                kind={b2.kind}
                difficulty={difficulty}
                timeBudgetSec={b2.timeBudgetSec}
                onFinish={finish}
              />
            ) : (
              <SpecialB2Body
                kind={b2.kind}
                difficulty={difficulty}
                timeBudgetSec={b2.timeBudgetSec}
                onFinish={finish}
              />
            );
          }
          const b3 = PART_B3_TASK_BLUEPRINTS.find((b) => b.kind === task.kind);
          if (b3) {
            return b3.wing === 'yard' ? (
              <YardB3Body
                kind={b3.kind}
                difficulty={difficulty}
                timeBudgetSec={b3.timeBudgetSec}
                onFinish={finish}
              />
            ) : (
              <CommonB3Body
                kind={b3.kind}
                difficulty={difficulty}
                timeBudgetSec={b3.timeBudgetSec}
                onFinish={finish}
              />
            );
          }
          const b4 = PART_B4_TASK_BLUEPRINTS.find((b) => b.kind === task.kind);
          if (b4) {
            if (b4.wing === 'gym') {
              return (
                <GymB4Body
                  kind={b4.kind}
                  difficulty={difficulty}
                  timeBudgetSec={b4.timeBudgetSec}
                  onFinish={finish}
                />
              );
            }
            if (b4.wing === 'roof') {
              return (
                <RoofB4Body
                  kind={b4.kind}
                  difficulty={difficulty}
                  timeBudgetSec={b4.timeBudgetSec}
                  onFinish={finish}
                />
              );
            }
            return (
              <UnivB4Body
                kind={b4.kind}
                difficulty={difficulty}
                timeBudgetSec={b4.timeBudgetSec}
                onFinish={finish}
              />
            );
          }
          return <TaskBody kind={task.kind} onFinish={finish} />;
        })()}
      </div>
    </div>
  );
};

const TaskBody: React.FC<{ kind: TaskKind; onFinish: () => void }> = ({ kind, onFinish }) => {
  switch (kind) {
    // ===== 1. WIPE / SCRUB CANVAS TEMPLATE (5 tasks) =====
    case 'blackboard_erase':
      return (
        <WipeTemplate
          hint="黒板をなぞってチョークの文字をきれいに消してください"
          baseBg="#283b33"
          overlayColor="#eae6df"
          overlayPattern="chalk"
          threshold={56}
          onFinish={onFinish}
        />
      );
    case 'hallway_mop':
      return (
        <WipeTemplate
          hint="雑巾を滑らせて、廊下の泥足跡を拭き取ってください"
          baseBg="#b79c7b"
          overlayColor="#614d3c"
          overlayPattern="footprints"
          threshold={56}
          onFinish={onFinish}
        />
      );
    case 'sand_rake':
      return (
        <WipeTemplate
          hint="レーキで砂場のデコボコをなぞって平らにしてください"
          baseBg="#d9c29c"
          overlayColor="#9b7b4e"
          overlayPattern="sand"
          threshold={56}
          onFinish={onFinish}
        />
      );
    case 'leaf_sweep':
      return (
        <WipeTemplate
          hint="ほうきでなぞって、桜並木の落ち葉を掃き集めてください"
          baseBg="#8f9a7f"
          overlayColor="#b85d3c"
          overlayPattern="leaves"
          threshold={56}
          onFinish={onFinish}
        />
      );
    case 'mat_dust':
      return (
        <WipeTemplate
          hint="はたきでなぞって、マットに付いた砂ぼこりを落としてください"
          baseBg="#4e7a94"
          overlayColor="#cbb68f"
          overlayPattern="dust"
          threshold={56}
          onFinish={onFinish}
        />
      );

    // ===== 2. TAP / FIX ITEMS TEMPLATE (6 tasks) =====
    case 'window_lock':
      return (
        <TapFixTemplate
          hint="開いている窓のクレセント錠をすべてタップして閉めてください"
          items={['北窓 左', '北窓 中央', '南窓 左', '南窓 右']}
          badLabel="解錠"
          goodLabel="施錠済"
          badColor="#b84b40"
          goodColor="#3f7c66"
          onFinish={onFinish}
        />
      );
    case 'locker_close':
      return (
        <TapFixTemplate
          hint="半開きのロッカー扉をすべて閉じてください"
          items={['1番', '3番', '5番', '8番', '12番', '14番']}
          badLabel="半開き"
          goodLabel="閉"
          badColor="#a87b4f"
          goodColor="#3f7c66"
          cols={3}
          onFinish={onFinish}
        />
      );
    case 'desk_align':
      return (
        <TapFixTemplate
          hint="ズレている机をすべてタップして真っ直ぐ揃えてください"
          items={['前列左', '前列右', '中列左', '後列右']}
          badLabel="ズレ"
          goodLabel="整列"
          badColor="#8d6245"
          goodColor="#3f7c66"
          skewBad={true}
          onFinish={onFinish}
        />
      );
    case 'poster_pin':
      return (
        <TapFixTemplate
          hint="はがれかけた掲示物の四隅を画鋲で留めてください"
          items={['左上', '右上', '左下', '右下']}
          badLabel="浮き"
          goodLabel="画鋲OK"
          badColor="#c27a46"
          goodColor="#3f7c66"
          skewBad={true}
          onFinish={onFinish}
        />
      );
    case 'ball_gather':
      return (
        <TapFixTemplate
          hint="散らばっているボールをタップしてカゴに回収してください"
          items={['バスケ', 'バレー', 'サッカー', 'ドッジ', 'テニス']}
          badLabel="回収"
          goodLabel="カゴ済"
          badColor="#c97b55"
          goodColor="#3f7c66"
          cols={3}
          onFinish={onFinish}
        />
      );
    case 'hurdle_align':
      return (
        <TapFixTemplate
          hint="倒れているコーンとハードルを起こして正しい位置へ戻してください"
          items={['1レーン', '2レーン', '3レーン', '4レーン']}
          badLabel="倒れ"
          goodLabel="設置済"
          badColor="#d4655a"
          goodColor="#3f7c66"
          skewBad={true}
          onFinish={onFinish}
        />
      );

    // ===== 3. SORT / CLASSIFY TEMPLATE (3 tasks) =====
    case 'print_sort':
      return (
        <SortTemplate
          hint="プリントを正しい教科のボックスに仕分けてください"
          categories={['国語', '数学', '英語']}
          items={[
            { label: '漢文ドリル', cat: '国語' },
            { label: '二次関数プリント', cat: '数学' },
            { label: '単語テスト③', cat: '英語' },
            { label: '現代文ワーク', cat: '国語' },
            { label: '確率の演習', cat: '数学' },
          ]}
          onFinish={onFinish}
        />
      );
    case 'book_classify':
      return (
        <SortTemplate
          hint="返却された本をジャンル別の書架に分類してください"
          categories={['文学', '図鑑', '歴史']}
          items={[
            { label: '銀河鉄道の夜', cat: '文学' },
            { label: '日本の野鳥', cat: '図鑑' },
            { label: '江戸時代の暮らし', cat: '歴史' },
            { label: '星と星座', cat: '図鑑' },
            { label: '走れメロス', cat: '文学' },
          ]}
          onFinish={onFinish}
        />
      );
    case 'broom_closet':
      return (
        <SortTemplate
          hint="掃除用具を指定の収納棚に戻してください"
          categories={['掃く', '拭く', '水回り']}
          items={[
            { label: '自在ほうき', cat: '掃く' },
            { label: 'からぶき雑巾', cat: '拭く' },
            { label: '青バケツ', cat: '水回り' },
            { label: 'ちりとり', cat: '掃く' },
            { label: 'モップ絞り器', cat: '水回り' },
          ]}
          onFinish={onFinish}
        />
      );

    // ===== 4. CHECKLIST / MULTI-STEP FIX TEMPLATE (4 tasks) =====
    case 'attendance_check':
      return (
        <ChecklistTemplate
          hint="出席簿の未確認生徒にすべてチェックを入れてください"
          items={[
            { code: '01', label: '蒼井 ミナ（出席）' },
            { code: '04', label: '佐藤 ハル（出席）' },
            { code: '07', label: '鈴木 コハク（遅刻解除）' },
            { code: '11', label: '高橋 レン（出席）' },
            { code: '15', label: '渡辺 ノア（図書当番）' },
          ]}
          buttonLabel="確認"
          onFinish={onFinish}
        />
      );
    case 'chalk_refill':
      return (
        <ChecklistTemplate
          hint="空になったチョーク箱へ各色を補充してください"
          items={[
            { code: '白', label: '白チョーク（×10本）', swatch: '#f4f1ea' },
            { code: '黄', label: '黄チョーク（×5本）', swatch: '#f5ce52' },
            { code: '赤', label: '赤チョーク（×5本）', swatch: '#d4655a' },
            { code: '青', label: '青チョーク（×5本）', swatch: '#5b82a6' },
          ]}
          buttonLabel="補充"
          onFinish={onFinish}
        />
      );
    case 'flower_seed':
      return (
        <ChecklistTemplate
          hint="花壇の4区画に種をまいて、仕上げに水やりをしてください"
          items={[
            { code: 'A', label: 'ひまわり区画：種まき' },
            { code: 'B', label: 'チューリップ区画：球根' },
            { code: 'C', label: 'マリーゴールド区画：整地' },
            { code: '水', label: 'じょうろで全体に水やり' },
          ]}
          buttonLabel="作業"
          onFinish={onFinish}
        />
      );
    case 'cd_check':
      return (
        <ChecklistTemplate
          hint="お昼の校内放送用CDを入れ替えて再生テストを完了してください"
          items={[
            { code: '1', label: 'トレーを開けて旧CDを取出す' },
            { code: '2', label: '「放課後クラシック」をセット' },
            { code: '3', label: 'トレーを閉じて読込確認' },
            { code: '4', label: '試聴ボタンで音割れチェック' },
          ]}
          buttonLabel="実行"
          onFinish={onFinish}
        />
      );

    // ===== 5. HOLD / STEADY GAUGE TEMPLATE (4 tasks) =====
    case 'vase_water':
      return (
        <HoldGaugeTemplate
          hint="ボタンを長押しして、緑の適正ラインで水を止めてください"
          buttonLabel="水を注ぐ（長押し）"
          targetMin={68}
          targetMax={84}
          fillColor="#5b82a6"
          onFinish={onFinish}
        />
      );
    case 'pencil_sharpen':
      return (
        <HoldGaugeTemplate
          hint="ハンドルを回す（長押し）して、ちょうど良い芯の尖りで止めてください"
          buttonLabel="削る（長押し）"
          targetMin={72}
          targetMax={90}
          fillColor="#d99f5b"
          onFinish={onFinish}
        />
      );
    case 'line_draw':
      return (
        <HoldGaugeTemplate
          hint="ボタンを長押しして、トラックの白線を端までまっすぐ引いてください"
          buttonLabel="ラインカーを押す（長押し）"
          targetMin={88}
          targetMax={100}
          fillColor="#f1efea"
          onFinish={onFinish}
        />
      );
    case 'barcode_scan':
      return (
        <HoldGaugeTemplate
          hint="スキャンボタンを長押しして、貸出バーコードを3回読み取ってください"
          buttonLabel="バーコード読取（長押し）"
          targetMin={82}
          targetMax={100}
          fillColor="#6ba38d"
          onFinish={onFinish}
        />
      );

    // ===== 6. DIAL / CLOCK / COMBO MATCH TEMPLATE (4 tasks) =====
    case 'clock_sync':
      return <ClockSyncMini onFinish={onFinish} />;
    case 'tuning_needle':
      return <TuningNeedleMini onFinish={onFinish} />;
    case 'scoreboard_set':
      return <ScoreboardSetMini onFinish={onFinish} />;
    case 'shed_dial':
      return <ShedDialMini onFinish={onFinish} />;

    // ===== 7. VALVE / MIXER / STACK / COLOR TEMPLATE (4 tasks) =====
    case 'faucet_close':
      return (
        <ValveToggleTemplate
          hint="外水道の蛇口がすべて閉まるまでタップして締め切ってください"
          labels={['1番蛇口', '2番蛇口', '3番蛇口', '4番蛇口']}
          onFinish={onFinish}
        />
      );
    case 'volume_mixer':
      return <VolumeMixerMini onFinish={onFinish} />;
    case 'vault_box':
      return <VaultBoxMini onFinish={onFinish} />;
    case 'color_mix':
      return <ColorMixMini onFinish={onFinish} />;

    // ===== 8. ORDER / ARRANGE TEMPLATE (3 tasks) =====
    case 'book_sort':
      return (
        <OrderTemplate
          hint="分類番号が小さい順（100 → 500）に背表紙をタップして並べてください"
          orderedItems={['110 哲学入門', '230 世界史', '370 教育学', '450 宇宙の謎', '540 電気工作']}
          accentColor="#9e7b5b"
          onFinish={onFinish}
        />
      );
    case 'script_order':
      return (
        <OrderTemplate
          hint="放送原稿を正しい流れ（あいさつ → 連絡 → 注意 → 締め）に並べてください"
          orderedItems={[
            '「ただいまより下校放送を行います」',
            '「図書室の返却期限は今週金曜です」',
            '「戸締まりを確認して帰りましょう」',
            '「以上、放送委員会でした」',
          ]}
          accentColor="#6ba38d"
          onFinish={onFinish}
        />
      );
    case 'note_place':
      return (
        <OrderTemplate
          hint="五線譜に正しい音階順（ド → ミ → ソ → 高いド）で音符をはめ込んでください"
          orderedItems={['♪ ド (C4)', '♪ ミ (E4)', '♪ ソ (G4)', '♫ ド (C5)']}
          accentColor="#5b82a6"
          onFinish={onFinish}
        />
      );

    // ===== 9. WIRE CONNECT TEMPLATE (1 task) =====
    case 'wire_connect':
      return <WireConnectMini onFinish={onFinish} />;

    // ===== 10. PIANO SEQUENCE MEMORY TEMPLATE (1 task) =====
    case 'piano_memory':
      return <PianoMemoryMini onFinish={onFinish} />;
    default:
      return null;
  }
};

// ---------------- Reusable Templates ----------------

const WipeTemplate: React.FC<{
  hint: string;
  baseBg: string;
  overlayColor: string;
  overlayPattern: 'chalk' | 'footprints' | 'sand' | 'leaves' | 'dust';
  threshold: number;
  onFinish: () => void;
}> = ({ hint, baseBg, overlayColor, overlayPattern, threshold, onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pct, setPct] = useState(0);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, c.width, c.height);

    if (overlayPattern === 'chalk') {
      ctx.fillStyle = overlayColor;
      ctx.globalAlpha = 0.85;
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('放課後ノ人狼', 46, 54);
      ctx.font = '18px sans-serif';
      ctx.fillText('x² + 2x + 1 = (x+1)²', 40, 102);
      ctx.fillText('日直：蒼井ミナ', 155, 146);
      ctx.globalAlpha = 0.45;
      ctx.fillRect(30, 68, 280, 14);
      ctx.fillRect(50, 118, 230, 18);
    } else if (overlayPattern === 'footprints') {
      ctx.fillStyle = overlayColor;
      for (let i = 0; i < 18; i++) {
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.ellipse(26 + (i * 53) % 290, 26 + Math.floor(i / 4) * 32, 18, 11, (i % 2) * 0.4 - 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (overlayPattern === 'leaves') {
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#d98a4a' : i % 3 === 1 ? '#b85d3c' : '#e0b05c';
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.ellipse(24 + (i * 47) % 295, 22 + ((i * 31) % 132), 16, 9, i * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = overlayColor;
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        ctx.ellipse(30 + (i * 61) % 280, 28 + ((i * 37) % 120), 28, 14, 0.1 * (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }, [overlayColor, overlayPattern]);

  const measureAndMaybeFinish = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let remaining = 0;
    const step = 16;
    for (let i = 3; i < data.length; i += 4 * step) {
      if (data[i] > 40) remaining++;
    }
    const maxSample = Math.max(1, Math.floor(data.length / (4 * step)));
    const ratio = remaining / maxSample;
    const cleaned = Math.min(100, Math.round((1 - Math.min(1, ratio / 0.24)) * 100));
    setPct(cleaned);
    if (cleaned >= threshold) onFinish();
  };

  const eraseAt = (clientX: number, clientY: number) => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * c.width;
    const y = ((clientY - rect.top) / rect.height) * c.height;
    const ctx = c.getContext('2d')!;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();
    measureAndMaybeFinish();
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className="relative rounded border-4 border-[#73573e] overflow-hidden" style={{ backgroundColor: baseBg }}>
        <canvas
          ref={canvasRef}
          width={340}
          height={176}
          onPointerDown={(e) => {
            drawing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            eraseAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (drawing.current) eraseAt(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            drawing.current = false;
          }}
          className="w-full h-44 touch-none cursor-crosshair block"
        />
      </div>
      <div className="flex items-center justify-between text-xs font-mono-code">
        <span className="flex items-center gap-1 text-[#f1efea]/70">
          <Sparkles className="h-3.5 w-3.5 text-[#f5ce52]" /> 達成度 {pct}%
        </span>
        <span className="text-[#f5ce52]">目標 {threshold}%</span>
      </div>
    </div>
  );
};

const TapFixTemplate: React.FC<{
  hint: string;
  items: string[];
  badLabel: string;
  goodLabel: string;
  badColor: string;
  goodColor: string;
  cols?: 2 | 3;
  skewBad?: boolean;
  onFinish: () => void;
}> = ({ hint, items, badLabel, goodLabel, badColor, goodColor, cols = 2, skewBad = false, onFinish }) => {
  const [fixed, setFixed] = useState<boolean[]>(() => items.map(() => false));
  const toggle = (i: number) => {
    schoolAudio.playTap();
    setFixed((prev) => {
      const next = [...prev];
      next[i] = true;
      if (next.every(Boolean)) onFinish();
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className={`grid ${cols === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-2.5`}>
        {items.map((label, i) => {
          const isOk = fixed[i];
          return (
            <button
              key={label}
              type="button"
              onClick={() => toggle(i)}
              style={{
                backgroundColor: isOk ? goodColor : badColor,
                transform: !isOk && skewBad ? `rotate(${i % 2 === 0 ? -5 : 5}deg)` : 'none',
              }}
              className="h-14 rounded border border-white/25 text-xs font-bold text-white transition-all cursor-pointer hover:brightness-110 flex flex-col items-center justify-center"
            >
              <span>{label}</span>
              <span className="text-[10px] opacity-85 mt-0.5">{isOk ? goodLabel : badLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const SortTemplate: React.FC<{
  hint: string;
  categories: string[];
  items: Array<{ label: string; cat: string }>;
  onFinish: () => void;
}> = ({ hint, categories, items, onFinish }) => {
  const [idx, setIdx] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const current = items[idx];

  const pick = (cat: string) => {
    if (!current) return;
    if (cat === current.cat) {
      schoolAudio.playTap();
      setErr(null);
      if (idx + 1 >= items.length) onFinish();
      else setIdx(idx + 1);
    } else {
      setErr(`「${current.label}」は別のボックスです！`);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className="rounded bg-[#f4efe6] text-[#28313f] p-4 text-center border-2 border-[#73573e] shadow">
        <div className="text-[11px] text-[#73573e] mb-1">
          残り {items.length - idx} 件
        </div>
        <div className="text-base font-bold">{current?.label}</div>
      </div>
      {err && <div className="text-xs text-[#f2958b] text-center">{err}</div>}
      <div className="grid grid-cols-3 gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => pick(cat)}
            className="h-12 rounded bg-[#2e3a4b] hover:bg-[#6ba38d] border border-white/25 text-xs font-bold transition-colors cursor-pointer"
          >
            {cat}
          </button>
        ))}
      </div>
    </div>
  );
};

const ChecklistTemplate: React.FC<{
  hint: string;
  items: Array<{ code: string; label: string; swatch?: string }>;
  buttonLabel: string;
  onFinish: () => void;
}> = ({ hint, items, buttonLabel, onFinish }) => {
  const [doneMap, setDoneMap] = useState<boolean[]>(() => items.map(() => false));
  const mark = (i: number) => {
    schoolAudio.playTap();
    setDoneMap((prev) => {
      const next = [...prev];
      next[i] = true;
      if (next.every(Boolean)) onFinish();
      return next;
    });
  };
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      {items.map((it, i) => (
        <button
          key={it.code}
          type="button"
          onClick={() => mark(i)}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded border text-xs font-bold cursor-pointer transition-colors ${
            doneMap[i]
              ? 'bg-[#3f7c66]/70 border-[#6ba38d] text-white'
              : 'bg-white/8 hover:bg-white/16 border-white/20 text-[#f1efea]'
          }`}
        >
          <span className="flex items-center gap-2">
            {it.swatch ? (
              <span className="h-3.5 w-3.5 rounded-full border border-black/30" style={{ backgroundColor: it.swatch }} />
            ) : (
              <span className="font-mono-code text-[#f5ce52] w-5 text-center">{it.code}</span>
            )}
            <span>{it.label}</span>
          </span>
          <span className={doneMap[i] ? 'text-[#f5ce52]' : 'text-white/60'}>
            {doneMap[i] ? '完了' : buttonLabel}
          </span>
        </button>
      ))}
    </div>
  );
};

const HoldGaugeTemplate: React.FC<{
  hint: string;
  buttonLabel: string;
  targetMin: number;
  targetMax: number;
  fillColor: string;
  onFinish: () => void;
}> = ({ hint, buttonLabel, targetMin, targetMax, fillColor, onFinish }) => {
  const [val, setVal] = useState(0);
  const [holding, setHolding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!holding) return;
    const id = window.setInterval(() => {
      setVal((v) => {
        const next = Math.min(100, v + 2.6);
        if (next >= 100 && targetMax >= 100) {
          setHolding(false);
          onFinish();
        }
        return next;
      });
    }, 35);
    return () => window.clearInterval(id);
  }, [holding, onFinish, targetMax]);

  const release = () => {
    if (!holding) return;
    setHolding(false);
    if (val >= targetMin && val <= targetMax) {
      onFinish();
    } else if (val > targetMax) {
      setMsg('行き過ぎました！やり直し');
      setVal(0);
    } else {
      setMsg('まだ少し足りません。もう少し長押し！');
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className="relative h-8 w-full rounded bg-black/45 border border-white/20 overflow-hidden">
        <div
          className="absolute inset-y-0 bg-[#6ba38d]/35 border-x border-[#f5ce52]"
          style={{ left: `${targetMin}%`, width: `${Math.max(4, targetMax - targetMin)}%` }}
        />
        <div
          className="h-full transition-[width] duration-75"
          style={{ width: `${val}%`, backgroundColor: fillColor }}
        />
      </div>
      <div className="flex justify-between text-[11px] font-mono-code text-[#f1efea]/70">
        <span>現在 {Math.round(val)}%</span>
        <span className="text-[#f5ce52]">適正 {targetMin}–{targetMax}%</span>
      </div>
      {msg && <div className="text-xs text-[#f5ce52] text-center">{msg}</div>}
      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setMsg(null);
          setHolding(true);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        className="w-full h-12 rounded bg-[#6ba38d] hover:bg-[#5c947e] active:scale-[0.98] text-[#17211d] font-bold text-sm cursor-pointer select-none flex items-center justify-center gap-2"
      >
        <Droplets className="h-4 w-4" />
        {buttonLabel}
      </button>
    </div>
  );
};

const ValveToggleTemplate: React.FC<{
  hint: string;
  labels: string[];
  onFinish: () => void;
}> = ({ hint, labels, onFinish }) => {
  const [turns, setTurns] = useState<number[]>(() => labels.map((_, i) => (i % 2 === 0 ? 2 : 3)));
  const turnOne = (idx: number) => {
    schoolAudio.playTap();
    setTurns((prev) => {
      const next = [...prev];
      next[idx] = Math.max(0, next[idx] - 1);
      if (next.every((n) => n === 0)) onFinish();
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className="grid grid-cols-2 gap-3">
        {labels.map((label, i) => {
          const left = turns[i];
          return (
            <button
              key={label}
              type="button"
              onClick={() => turnOne(i)}
              className={`h-20 rounded border flex flex-col items-center justify-center gap-1 font-bold text-xs cursor-pointer transition-all ${
                left === 0
                  ? 'bg-[#3f7c66] border-[#9bd0ba] text-white'
                  : 'bg-[#2a3345] hover:bg-[#38445c] border-white/25 text-[#f1efea]'
              }`}
            >
              <RotateCw
                className="h-6 w-6 transition-transform duration-150"
                style={{
                  transform: `rotate(${(3 - left) * 90}deg)`,
                  color: left === 0 ? '#f5ce52' : '#8ec4de',
                }}
              />
              <span>{label}</span>
              <span className="text-[10px] opacity-80">{left === 0 ? '締切OK' : `あと ${left} 回`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const OrderTemplate: React.FC<{
  hint: string;
  orderedItems: string[];
  accentColor: string;
  onFinish: () => void;
}> = ({ hint, orderedItems, accentColor, onFinish }) => {
  const shuffled = useMemo(
    () =>
      orderedItems
        .map((label, order) => ({ label, order }))
        .sort(() => Math.random() - 0.5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [nextOrder, setNextOrder] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  const pick = (order: number) => {
    if (order === nextOrder) {
      schoolAudio.playTap();
      setMsg(null);
      if (nextOrder + 1 >= orderedItems.length) onFinish();
      else setNextOrder(nextOrder + 1);
    } else {
      setMsg('順番が違います！最初から確認してください');
      setNextOrder(0);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80">{hint}</p>
      <div className="text-xs font-mono-code text-[#f5ce52]">
        進捗：{nextOrder} / {orderedItems.length}
      </div>
      {msg && <div className="text-xs text-[#f2958b]">{msg}</div>}
      <div className="space-y-2">
        {shuffled.map((it) => {
          const picked = it.order < nextOrder;
          return (
            <button
              key={it.label}
              type="button"
              disabled={picked}
              onClick={() => pick(it.order)}
              style={{ backgroundColor: picked ? '#3f7c66' : accentColor }}
              className="w-full h-11 rounded border border-white/25 text-xs font-bold text-white cursor-pointer disabled:opacity-65 hover:brightness-110 transition-all px-3 text-left flex items-center justify-between"
            >
              <span className="truncate">{it.label}</span>
              {picked && <span className="text-[#f5ce52]">#{it.order + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------------- Bespoke Interactive Mini-Games ----------------

const ClockSyncMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const targetH = 4;
  const targetM = 30;
  const [h, setH] = useState(2);
  const [m, setM] = useState(10);

  const check = (nh: number, nm: number) => {
    setH(nh);
    setM(nm);
    if (nh === targetH && nm === targetM) onFinish();
  };

  const hourAngle = (h % 12) * 30 + m * 0.5;
  const minAngle = m * 6;

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        壁時計をチャイム時刻 <strong className="text-[#f5ce52]">04:30</strong> に合わせてください
      </p>
      <div className="flex justify-center">
        <svg viewBox="0 0 120 120" className="h-32 w-32">
          <circle cx="60" cy="60" r="54" fill="#f4efe6" stroke="#73573e" strokeWidth="6" />
          {[0, 3, 6, 9].map((n) => (
            <line
              key={n}
              x1="60"
              y1="14"
              x2="60"
              y2="20"
              stroke="#28313f"
              strokeWidth="2.5"
              transform={`rotate(${n * 30} 60 60)`}
            />
          ))}
          <line
            x1="60"
            y1="60"
            x2="60"
            y2="30"
            stroke="#28313f"
            strokeWidth="4.5"
            strokeLinecap="round"
            transform={`rotate(${hourAngle} 60 60)`}
          />
          <line
            x1="60"
            y1="60"
            x2="60"
            y2="20"
            stroke="#d4655a"
            strokeWidth="2.8"
            strokeLinecap="round"
            transform={`rotate(${minAngle} 60 60)`}
          />
          <circle cx="60" cy="60" r="4" fill="#28313f" />
        </svg>
      </div>
      <div className="space-y-2 text-xs">
        <label className="flex items-center justify-between gap-3">
          <span>時：{h}時</span>
          <input
            type="range"
            min={1}
            max={12}
            value={h}
            onChange={(e) => check(Number(e.target.value), m)}
            className="w-48 accent-[#f5ce52]"
          />
        </label>
        <label className="flex items-center justify-between gap-3">
          <span>分：{String(m).padStart(2, '0')}分</span>
          <input
            type="range"
            min={0}
            max={55}
            step={5}
            value={m}
            onChange={(e) => check(h, Number(e.target.value))}
            className="w-48 accent-[#d4655a]"
          />
        </label>
      </div>
    </div>
  );
};

const TuningNeedleMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [hz, setHz] = useState(418);
  const target = 440;
  const diff = Math.abs(hz - target);

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        基準音 <strong className="text-[#f5ce52]">A4 = 440Hz</strong> にチューニング針を合わせてください
      </p>
      <div className="rounded bg-[#151a24] border border-white/20 p-4 text-center space-y-2">
        <div className="font-mono-code text-2xl font-bold" style={{ color: diff <= 1 ? '#6ba38d' : '#f5ce52' }}>
          {hz} Hz
        </div>
        <div className="relative h-3 rounded bg-white/15">
          <div className="absolute left-1/2 -translate-x-1/2 inset-y-0 w-1 bg-[#6ba38d]" />
          <div
            className="absolute top-1/2 -translate-y-1/2 h-5 w-2 rounded bg-[#f5ce52]"
            style={{ left: `${((hz - 410) / 60) * 100}%` }}
          />
        </div>
      </div>
      <input
        type="range"
        min={410}
        max={470}
        value={hz}
        onChange={(e) => {
          const v = Number(e.target.value);
          setHz(v);
          if (Math.abs(v - target) <= 1) onFinish();
        }}
        className="w-full accent-[#6ba38d]"
      />
    </div>
  );
};

const ScoreboardSetMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [home, setHome] = useState(12);
  const [away, setAway] = useState(9);
  const targetH = 15;
  const targetA = 12;

  const upd = (nh: number, na: number) => {
    schoolAudio.playTap();
    setHome(nh);
    setAway(na);
    if (nh === targetH && na === targetA) onFinish();
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        試合結果を <strong className="text-[#f5ce52]">1年 {targetH} - {targetA} 2年</strong> にセットしてください
      </p>
      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded bg-[#151a24] border border-white/20 p-3">
          <div className="text-[11px] text-[#9bd0ba] mb-1">1年チーム</div>
          <div className="font-mono-code text-3xl font-bold text-[#f5ce52] mb-2">{home}</div>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => upd(Math.max(0, home - 1), away)} className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 cursor-pointer">−</button>
            <button type="button" onClick={() => upd(home + 1, away)} className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 cursor-pointer">＋</button>
          </div>
        </div>
        <div className="rounded bg-[#151a24] border border-white/20 p-3">
          <div className="text-[11px] text-[#f2958b] mb-1">2年チーム</div>
          <div className="font-mono-code text-3xl font-bold text-[#f5ce52] mb-2">{away}</div>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => upd(home, Math.max(0, away - 1))} className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 cursor-pointer">−</button>
            <button type="button" onClick={() => upd(home, away + 1)} className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 cursor-pointer">＋</button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ShedDialMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const target = [3, 1, 4];
  const [digits, setDigits] = useState([0, 0, 0]);

  const spin = (idx: number, delta: number) => {
    schoolAudio.playTap();
    setDigits((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + delta + 10) % 10;
      if (next.every((d, i) => d === target[i])) onFinish();
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        体育倉庫のダイヤル錠をメモの番号 <strong className="text-[#f5ce52]">3 - 1 - 4</strong> に合わせてください
      </p>
      <div className="flex justify-center gap-4">
        {digits.map((d, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <button type="button" onClick={() => spin(i, 1)} className="h-8 w-12 rounded bg-white/10 hover:bg-white/20 text-xs cursor-pointer">▲</button>
            <div className="h-14 w-12 rounded bg-[#151a24] border-2 border-[#f5ce52]/65 font-mono-code text-2xl font-bold flex items-center justify-center text-[#f5ce52]">
              {d}
            </div>
            <button type="button" onClick={() => spin(i, -1)} className="h-8 w-12 rounded bg-white/10 hover:bg-white/20 text-xs cursor-pointer">▼</button>
          </div>
        ))}
      </div>
    </div>
  );
};

const VaultBoxMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const target = 6;
  const [tiers, setTiers] = useState(2);

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        跳び箱を指定の <strong className="text-[#f5ce52]">{target}段</strong> に積み上げてください
      </p>
      <div className="flex flex-col-reverse items-center gap-1 min-h-[120px] justify-start bg-[#151a24] rounded p-3 border border-white/15">
        {Array.from({ length: tiers }).map((_, i) => (
          <div
            key={i}
            className="h-4 rounded-sm border border-[#73573e]"
            style={{
              width: `${150 - i * 16}px`,
              backgroundColor: i === tiers - 1 ? '#e8dfd3' : '#b8895c',
            }}
          />
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTiers((t) => Math.max(1, t - 1))}
          className="flex-1 h-10 rounded bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
        >
          1段はずす
        </button>
        <button
          type="button"
          onClick={() => {
            schoolAudio.playTap();
            setTiers((t) => {
              const next = Math.min(8, t + 1);
              if (next === target) onFinish();
              return next;
            });
          }}
          className="flex-1 h-10 rounded bg-[#6ba38d] hover:bg-[#5b927c] text-[#17211d] text-xs font-bold cursor-pointer"
        >
          1段つむ（現在 {tiers}段）
        </button>
      </div>
    </div>
  );
};

const ColorMixMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [r, setR] = useState(80);
  const [g, setG] = useState(120);
  const [b, setB] = useState(90);
  const target = { r: 215, g: 130, b: 95 };

  const closeEnough = (nr: number, ng: number, nb: number) =>
    Math.abs(nr - target.r) < 28 && Math.abs(ng - target.g) < 28 && Math.abs(nb - target.b) < 28;

  const upd = (nr: number, ng: number, nb: number) => {
    setR(nr);
    setG(ng);
    setB(nb);
    if (closeEnough(nr, ng, nb)) onFinish();
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">絵の具を混ぜて、右の見本に近い夕暮れ色を作ってください</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 rounded border-2 border-white/25 flex items-end p-2 text-[10px]" style={{ backgroundColor: `rgb(${r},${g},${b})` }}>
          作成中
        </div>
        <div className="h-20 rounded border-2 border-[#f5ce52] flex items-end p-2 text-[10px]" style={{ backgroundColor: `rgb(${target.r},${target.g},${target.b})` }}>
          見本色
        </div>
      </div>
      <div className="space-y-2 text-xs">
        <label className="flex items-center gap-3">
          <span className="w-8 text-[#f2958b]">赤</span>
          <input type="range" min={0} max={255} value={r} onChange={(e) => upd(Number(e.target.value), g, b)} className="flex-1 accent-[#d4655a]" />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-8 text-[#9bd0ba]">緑</span>
          <input type="range" min={0} max={255} value={g} onChange={(e) => upd(r, Number(e.target.value), b)} className="flex-1 accent-[#6ba38d]" />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-8 text-[#95b8d9]">青</span>
          <input type="range" min={0} max={255} value={b} onChange={(e) => upd(r, g, Number(e.target.value))} className="flex-1 accent-[#5b82a6]" />
        </label>
      </div>
    </div>
  );
};

const VolumeMixerMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const targets = [70, 50, 80, 60];
  const labels = ['CH1', 'CH2', 'CH3', 'BGM'];
  const [vals, setVals] = useState([20, 90, 25, 15]);
  const upd = (i: number, v: number) => {
    setVals((prev) => {
      const next = [...prev];
      next[i] = v;
      if (next.every((val, idx) => Math.abs(val - targets[idx]) <= 10)) onFinish();
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80 flex items-center gap-1.5">
        <Volume2 className="h-4 w-4 text-[#f5ce52]" /> 各スライダーを黄色の適正値（±10%）に合わせてください
      </p>
      <div className="space-y-3">
        {vals.map((v, i) => (
          <div key={i} className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono-code">
              <span>{labels[i]}</span>
              <span className={Math.abs(v - targets[i]) <= 10 ? 'text-[#6ba38d]' : 'text-[#f5ce52]'}>
                {v}% / 目標 {targets[i]}%
              </span>
            </div>
            <input type="range" min={0} max={100} value={v} onChange={(e) => upd(i, Number(e.target.value))} className="w-full accent-[#f5ce52]" />
          </div>
        ))}
      </div>
    </div>
  );
};

const WireConnectMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const colors = [
    { id: 'r', name: '赤', hex: '#d4655a' },
    { id: 'b', name: '青', hex: '#5b82a6' },
    { id: 'y', name: '黄', hex: '#e5b94e' },
    { id: 'g', name: '緑', hex: '#6ba38d' },
  ];
  const rightOrder = useMemo(() => [colors[2], colors[0], colors[3], colors[1]], []);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);

  const clickRight = (id: string) => {
    if (selectedLeft && selectedLeft === id && !matched.includes(id)) {
      schoolAudio.playTap();
      const next = [...matched, id];
      setMatched(next);
      setSelectedLeft(null);
      if (next.length === colors.length) onFinish();
    } else {
      setSelectedLeft(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-[#f1efea]/80">左と右の同じ色の電源端子をタップして繋いでください</p>
      <div className="grid grid-cols-2 gap-8 py-2">
        <div className="space-y-2.5">
          {colors.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => !matched.includes(c.id) && setSelectedLeft(c.id)}
              style={{ backgroundColor: c.hex }}
              className={`w-full h-10 rounded font-bold text-xs text-white cursor-pointer border-2 ${
                matched.includes(c.id)
                  ? 'opacity-45 border-white/20'
                  : selectedLeft === c.id
                  ? 'border-white scale-[1.03]'
                  : 'border-transparent'
              }`}
            >
              {c.name} {matched.includes(c.id) ? '済' : ''}
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          {rightOrder.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => clickRight(c.id)}
              style={{ backgroundColor: c.hex }}
              className={`w-full h-10 rounded font-bold text-xs text-white cursor-pointer border-2 ${
                matched.includes(c.id) ? 'opacity-45 border-white/20' : 'border-transparent'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const PianoMemoryMini: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const keys = ['ド', 'レ', 'ミ', 'ファ', 'ソ'];
  const seq = useMemo(() => [0, 2, 4, 1], []);
  const [step, setStep] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);

  useEffect(() => {
    let i = 0;
    const t = window.setInterval(() => {
      if (i < seq.length) {
        setFlash(seq[i]);
        window.setTimeout(() => setFlash(null), 320);
        i++;
      } else {
        window.clearInterval(t);
      }
    }, 520);
    return () => window.clearInterval(t);
  }, [seq]);

  const press = (k: number) => {
    schoolAudio.playTap();
    setFlash(k);
    window.setTimeout(() => setFlash(null), 160);
    if (k === seq[step]) {
      if (step + 1 >= seq.length) onFinish();
      else setStep(step + 1);
    } else {
      setStep(0);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#f1efea]/80">
        光った順番（ド→ミ→ソ→レ）で鍵盤を押してください（{step}/{seq.length}）
      </p>
      <div className="grid grid-cols-5 gap-1.5">
        {keys.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => press(i)}
            className={`h-28 rounded-b-md border border-black/30 font-bold text-xs flex items-end justify-center pb-3 transition-colors cursor-pointer ${
              flash === i ? 'bg-[#f5ce52] text-[#1a2230]' : 'bg-[#f4efe6] text-[#28313f] hover:bg-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};
