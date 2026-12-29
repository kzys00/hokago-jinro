import React, { useState } from 'react';
import { Volume2, VolumeX, Users, LogIn, User, X } from 'lucide-react';
import { normalizeRoomCode } from '../game/rules';

interface Props {
  defaultName: string;
  muted: boolean;
  busy: boolean;
  errorText: string | null;
  onToggleMute: () => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (name: string, code: string) => void;
  onPlaySolo: (name: string) => void;
  onClearError: () => void;
}

type ModalMode = 'create' | 'join' | 'solo' | null;

const MiniPortrait: React.FC<{
  hair: string;
  skin: string;
  ribbon?: string;
  glasses?: boolean;
}> = ({ hair, skin, ribbon, glasses }) => (
  <svg viewBox="0 0 48 48" className="h-11 w-11 rounded-sm bg-[#e9e3d7] border border-[#73573e]/25 shrink-0">
    <path d="M10 46c2-11 8-15 14-15s12 4 14 15" fill="#2d3a4f" />
    <polygon points="20,31 28,31 24,38" fill="#f7f4ed" />
    {ribbon && <circle cx="24" cy="35" r="2.8" fill={ribbon} />}
    <circle cx="24" cy="21" r="11" fill={skin} stroke="#3a2f2a" strokeWidth="1.2" />
    <path d="M12.5 20C12.5 11.5 18 8.5 24 8.5s11.5 3 11.5 11.5c-2.5-2.5-6.5-3.5-11.5-1.5-4.5-2-8.5-1-11.5 1.5z" fill={hair} />
    <circle cx="20" cy="22" r="1.5" fill="#262a33" />
    <circle cx="28" cy="22" r="1.5" fill="#262a33" />
    {glasses && (
      <g fill="none" stroke="#3c3530" strokeWidth="1">
        <circle cx="20" cy="22" r="3.4" />
        <circle cx="28" cy="22" r="3.4" />
        <line x1="23.4" y1="22" x2="24.6" y2="22" />
      </g>
    )}
  </svg>
);

export const TitleScreen: React.FC<Props> = ({
  defaultName,
  muted,
  busy,
  errorText,
  onToggleMute,
  onCreateRoom,
  onJoinRoom,
  onPlaySolo,
  onClearError,
}) => {
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [name, setName] = useState(defaultName);
  const [code, setCode] = useState('');

  const openModal = (mode: ModalMode) => {
    onClearError();
    setModalMode(mode);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim().slice(0, 12) || 'あかね';
    if (modalMode === 'create') onCreateRoom(trimmed);
    else if (modalMode === 'join') onJoinRoom(trimmed, normalizeRoomCode(code));
    else if (modalMode === 'solo') onPlaySolo(trimmed);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#d8d0c2]">
      {/* Atmospheric school wall backdrop splitting Corkboard (Left-Center) & Whiteboard (Right) */}
      <div className="absolute inset-0 grid grid-cols-1 lg:grid-cols-[1.35fr_0.95fr]">
        {/* LEFT~CENTER: Wooden-framed Cork Bulletin Board */}
        <div className="relative p-4 sm:p-6 lg:p-7 flex flex-col bg-[#e2dad0] border-b lg:border-b-0 lg:border-r border-[#73573e]/25">
          {/* Wainscoting strip along bottom */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-[#cfc6b8] border-t-2 border-[#9f9382]/50" />

          <div className="relative flex-1 rounded-sm bg-wood-frame p-3 sm:p-4 shadow-[0_18px_40px_rgba(32,24,18,0.34)]">
            <div className="relative h-full w-full bg-corkboard rounded-[2px] overflow-hidden shadow-inner">
              {/* Pinned School Flyer ("学校だより") */}
              <div className="hidden sm:block absolute top-5 left-6 w-52 bg-[#f8f3e8] p-3 shadow-md border border-[#73573e]/20 -rotate-2 text-[#2c3340]">
                <div className="masking-tape absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rotate-1" />
                <div className="text-[10px] tracking-[0.16em] text-[#73573e] border-b border-[#73573e]/25 pb-1">
                  生徒会だより · 放課後特別号
                </div>
                <div className="mt-1.5 font-hand text-xs font-semibold leading-relaxed">
                  文化祭準備期間中は
                  <br />
                  下校時刻まで各教室の
                  <br />
                  タスクを完了してください。
                </div>
                <div className="mt-2 h-1.5 w-24 bg-[#d4655a]/35 rounded-sm" />
              </div>

              {/* Pinned Student Profile Cards (colored pushpins) */}
              <div className="hidden md:flex absolute top-7 right-7 gap-3">
                <div className="relative w-36 bg-[#f9f6ef] p-2 shadow-md border border-black/10 rotate-2 text-[#262e3d]">
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-[#d4655a] shadow border border-white/60" />
                  <div className="flex items-center gap-2 mt-1">
                    <MiniPortrait hair="#3b2f2b" skin="#f4dac6" ribbon="#c45b54" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold truncate">あかね</div>
                      <div className="text-[9px] text-[#5a616e]">2年B組</div>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1 w-full bg-[#9e7b5b]/25" />
                  <div className="mt-1 h-1 w-4/5 bg-[#9e7b5b]/18" />
                </div>

                <div className="relative w-36 bg-[#f9f6ef] p-2 shadow-md border border-black/10 -rotate-3 translate-y-4 text-[#262e3d]">
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-[#5b82a6] shadow border border-white/60" />
                  <div className="flex items-center gap-2 mt-1">
                    <MiniPortrait hair="#39414e" skin="#f8e4d4" glasses />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold truncate">蒼井 ミナ</div>
                      <div className="text-[9px] text-[#5a616e]">図書委員</div>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1 w-full bg-[#5b82a6]/25" />
                  <div className="mt-1 h-1 w-3/4 bg-[#5b82a6]/18" />
                </div>
              </div>

              {/* Pinned Timeline Table */}
              <div className="hidden lg:block absolute bottom-7 left-7 w-72 bg-graph-paper p-3 shadow-md border border-[#73573e]/25 rotate-1 text-[#262e3d]">
                <span className="absolute -top-2 left-6 h-3.5 w-3.5 rounded-full bg-[#6ba38d] shadow border border-white/60" />
                <div className="text-[10.5px] font-bold text-[#283b33] mb-1.5">
                  行動記録タイムライン
                </div>
                <table className="w-full text-[9.5px] tabular-nums border-collapse">
                  <tbody className="divide-y divide-[#5b82a6]/20">
                    <tr>
                      <td className="py-1 font-mono-code text-[#5b82a6]">16:10</td>
                      <td className="py-1">1年A組 プリント配布</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-mono-code text-[#5b82a6]">16:22</td>
                      <td className="py-1">図書室 返却棚を確認</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-mono-code text-[#d4655a] font-bold">16:35</td>
                      <td className="py-1 text-[#9e382e] font-bold">非常ベル 誤作動？</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-mono-code text-[#5b82a6]">16:45</td>
                      <td className="py-1">中庭時計台 集合</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Pinned Task Checklist Printout */}
              <div className="hidden md:block absolute bottom-8 right-10 w-52 bg-ruled-paper p-3 shadow-md border border-[#73573e]/20 -rotate-1 text-[#262e3d]">
                <span className="absolute -top-2 right-8 h-3.5 w-3.5 rounded-full bg-[#e5b94e] shadow border border-white/60" />
                <div className="text-[10.5px] font-bold text-[#73573e] mb-1">
                  放課後タスク一覧
                </div>
                <ul className="space-y-1 text-[10px] font-hand">
                  <li>□ 黒板消しと粉払い</li>
                  <li>□ 窓のクレセント錠</li>
                  <li>□ 理科室 試薬ケース運搬</li>
                  <li>□ 放送室 ミキサー調整</li>
                </ul>
              </div>

              {/* Third profile card lower-middle */}
              <div className="hidden xl:block absolute top-[44%] left-[42%] w-32 bg-[#f9f6ef] p-2 shadow-md border border-black/10 -rotate-6 text-[#262e3d]">
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 h-3 w-3 rounded-full bg-[#e5b94e] shadow border border-white/60" />
                <div className="flex items-center gap-1.5 mt-0.5">
                  <MiniPortrait hair="#644b3f" skin="#ebc7ae" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold truncate">高橋 レン</div>
                    <div className="text-[8.5px] text-[#5a616e]">新聞部？</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Adjacent Whiteboard with red marker correlation notes & sticky notes */}
        <div className="hidden lg:flex relative p-7 flex-col bg-[#ddd5c9]">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-[#cfc6b8] border-t-2 border-[#9f9382]/50" />

          <div className="relative flex-1 rounded-sm bg-[#9ea3a8] p-2.5 shadow-[0_18px_40px_rgba(32,24,18,0.28)]">
            <div className="relative h-full w-full bg-whiteboard rounded-[1px] overflow-hidden p-5 text-[#2d3440]">
              {/* Handwritten case memo title */}
              <div className="font-hand text-sm text-[#4a5568] tracking-wide">
                メモ：イタズラ屋は誰だ？
              </div>

              {/* Red marker relationship diagram SVG */}
              <svg
                viewBox="0 0 360 270"
                className="w-full h-56 mt-3 opacity-85"
                aria-hidden="true"
              >
                {/* Arrows */}
                <path
                  d="M72 62 Q155 32 238 78"
                  fill="none"
                  stroke="#d4655a"
                  strokeWidth="2.4"
                  strokeDasharray="6 4"
                />
                <path
                  d="M250 112 Q220 175 148 198"
                  fill="none"
                  stroke="#5b82a6"
                  strokeWidth="2.2"
                />
                <path
                  d="M76 92 L120 185"
                  fill="none"
                  stroke="#4b5563"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                {/* Red marker circle emphasis */}
                <ellipse
                  cx="256"
                  cy="92"
                  rx="50"
                  ry="26"
                  transform="rotate(-4 256 92)"
                  fill="none"
                  stroke="#d4655a"
                  strokeWidth="2.6"
                />
                {/* Node labels */}
                <text x="48" y="72" fontSize="14" fontWeight="bold" fill="#2d3440">図書室</text>
                <text x="226" y="97" fontSize="14" fontWeight="bold" fill="#b84439">16:35 停止</text>
                <text x="108" y="214" fontSize="14" fontWeight="bold" fill="#2d3440">放送室ボタン</text>
                <text x="148" y="34" fontSize="11" fill="#b84439">目撃あり？</text>
                <text x="218" y="168" fontSize="11" fill="#5b82a6">配膳ダクト</text>
              </svg>

              {/* Sticky notes */}
              <div className="absolute bottom-20 left-6 w-32 bg-[#f5e49c] p-2.5 shadow-md -rotate-3 text-[10.5px] font-hand text-[#3c3422]">
                配電盤の確認を
                <br />
                忘れないこと！
              </div>
              <div className="absolute bottom-24 right-7 w-32 bg-[#cbe0ee] p-2.5 shadow-md rotate-2 text-[10.5px] font-hand text-[#233747]">
                新聞部の写真は
                <br />
                会議で提出可能
              </div>

              {/* Marker underline scribble */}
              <div className="mt-10 font-hand text-xs text-[#5b82a6]">
                → イタズラ（トラップ）の現場を通報せよ
              </div>
            </div>

            {/* Bottom aluminum marker tray with red/blue/black markers + eraser */}
            <div className="absolute -bottom-2 left-10 right-10 h-4 bg-[#8a9097] rounded-b-sm shadow-md flex items-center justify-center gap-3 px-4">
              <div className="h-2 w-10 rounded-full bg-[#d4655a]" />
              <div className="h-2 w-10 rounded-full bg-[#5b82a6]" />
              <div className="h-2 w-10 rounded-full bg-[#2b303a]" />
              <div className="h-3 w-12 rounded-[2px] bg-[#364454] border-t-2 border-[#e08956]" />
            </div>
          </div>
        </div>
      </div>

      {/* Soft ambient warm sunset glow + calm scrim focused behind center title */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 46% 52% at 50% 48%, rgba(22,28,40,0.62) 0%, rgba(22,28,40,0.22) 56%, rgba(242,166,121,0.08) 100%)',
        }}
      />

      {/* CENTER HERO: Bespoke Title Lockup & 3 Action Buttons */}
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-center px-5">
        <div className="w-full max-w-md flex flex-col items-center text-center">
          {/* Masking tape eyebrow */}
          <div className="masking-tape px-4 py-1 text-[11px] font-semibold tracking-[0.18em] text-[#3a2f22] -rotate-1 mb-3">
            AFTER SCHOOL SOCIAL DEDUCTION
          </div>

          <h1
            className="text-4xl sm:text-5xl font-black tracking-wider text-[#f1efea] drop-shadow-[0_6px_18px_rgba(10,14,22,0.72)]"
            style={{ textWrap: 'balance' }}
          >
            放課後ノ人狼
          </h1>
          <div className="mt-1.5 text-sm sm:text-base font-medium tracking-[0.28em] text-[#f5ce52] drop-shadow-[0_2px_10px_rgba(10,14,22,0.7)]">
            AFTER SCHOOL
          </div>

          <div className="mt-8 w-full max-w-xs space-y-3">
            <button
              type="button"
              data-testid="btn-create-room"
              onClick={() => openModal('create')}
              className="w-full h-12 px-6 rounded-md bg-[#283b33] hover:bg-[#324a40] text-[#f5ce52] border border-[#f5ce52]/55 font-bold text-sm tracking-wide flex items-center justify-center gap-2.5 shadow-[0_10px_24px_rgba(10,14,22,0.45)] transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Users className="h-4 w-4 shrink-0" />
              ルームを作る
            </button>

            <button
              type="button"
              data-testid="btn-join-room"
              onClick={() => openModal('join')}
              className="w-full h-12 px-6 rounded-md glass-panel hover:bg-[#222c3f]/90 text-[#f1efea] font-bold text-sm tracking-wide flex items-center justify-center gap-2.5 transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <LogIn className="h-4 w-4 text-[#6ba38d] shrink-0" />
              ルームに入る
            </button>

            <button
              type="button"
              data-testid="btn-play-solo"
              onClick={() => openModal('solo')}
              className="w-full h-12 px-6 rounded-md glass-panel hover:bg-[#222c3f]/90 text-[#f1efea] font-bold text-sm tracking-wide flex items-center justify-center gap-2.5 transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <User className="h-4 w-4 text-[#e5b94e] shrink-0" />
              一人で遊ぶ
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM RIGHT: Compact Sound Toggle */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートにする'}
        className="fixed bottom-4 right-4 z-20 glass-panel-soft h-10 px-3.5 rounded-md flex items-center gap-2 text-xs font-medium text-[#f1efea] hover:bg-[#242e40] transition-colors cursor-pointer whitespace-nowrap"
      >
        {muted ? <VolumeX className="h-4 w-4 text-[#d4655a]" /> : <Volume2 className="h-4 w-4 text-[#f5ce52]" />}
        <span>{muted ? 'OFF' : 'ON'}</span>
      </button>

      {/* Entry Modal (Nickname / 6-char Room Code) */}
      {modalMode && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 px-4"
          onClick={() => !busy && setModalMode(null)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm rounded-md glass-panel p-6 text-[#f1efea] anim-pop"
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setModalMode(null)}
              aria-label="閉じる"
              className="absolute top-3.5 right-3.5 p-1.5 rounded hover:bg-white/10 text-[#f1efea]/75 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="text-lg font-bold tracking-wide mb-4">
              {modalMode === 'create'
                ? 'ルームを作る'
                : modalMode === 'join'
                ? 'ルームに入る'
                : '一人で遊ぶ'}
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-[#f1efea]/75 mb-1.5">
                  ニックネーム（最大12文字）
                </label>
                <input
                  type="text"
                  data-testid="input-nickname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={12}
                  autoFocus
                  placeholder="例：あかね"
                  className="w-full h-11 rounded-md bg-[#111722]/75 border border-[#f1efea]/20 px-3.5 text-sm text-[#f1efea] focus:outline-none focus:border-[#f5ce52]"
                />
              </div>

              {modalMode === 'join' && (
                <div>
                  <label className="block text-xs text-[#f1efea]/75 mb-1.5">
                    ルームコード（英数字6桁）
                  </label>
                  <input
                    type="text"
                    data-testid="input-room-code"
                    value={code}
                    onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
                    maxLength={6}
                    placeholder="ABCDEF"
                    className="w-full h-11 rounded-md bg-[#111722]/75 border border-[#f1efea]/20 px-3.5 font-mono-code text-base tracking-[0.22em] text-[#f5ce52] uppercase focus:outline-none focus:border-[#f5ce52]"
                  />
                </div>
              )}

              {errorText && (
                <div className="rounded bg-[#d4655a]/20 border border-[#d4655a]/50 px-3 py-2 text-xs text-[#f7b2aa]">
                  {errorText}
                </div>
              )}

              <button
                type="submit"
                data-testid="btn-modal-submit"
                disabled={busy || (modalMode === 'join' && code.length !== 6)}
                className="w-full h-11 rounded-md bg-[#f5ce52] hover:bg-[#f0c237] disabled:opacity-45 text-[#1e2d27] font-bold text-sm transition-colors cursor-pointer"
              >
                {busy
                  ? '接続中...'
                  : modalMode === 'create'
                  ? 'ルームを開設する'
                  : modalMode === 'join'
                  ? '入室する'
                  : 'ロビーへ入る'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
