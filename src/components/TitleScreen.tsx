import React, { useState, useEffect } from 'react';
import { Volume2, VolumeX, Users, KeyRound, Play, X, AlertCircle } from 'lucide-react';
import { isValidRoomCode, normalizeRoomCode } from '../game/rules';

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

type ModalMode = null | 'create' | 'join' | 'solo';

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
  const [modal, setModal] = useState<ModalMode>(null);
  const [name, setName] = useState(defaultName);
  const [code, setCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (modal !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT') return;
        e.preventDefault();
        onPlaySolo(name.trim() || 'あかね');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, name, onPlaySolo]);

  const openModal = (m: ModalMode) => {
    setLocalError(null);
    onClearError();
    setModal(m);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('ニックネームを入力してください。');
      return;
    }
    if (modal === 'create') {
      onCreateRoom(trimmed);
    } else if (modal === 'solo') {
      onPlaySolo(trimmed);
    } else if (modal === 'join') {
      const normalized = normalizeRoomCode(code);
      if (!isValidRoomCode(normalized)) {
        setLocalError('6桁の英数字コード（0/O/1/Iを除く）を入力してください。');
        return;
      }
      onJoinRoom(trimmed, normalized);
    }
  };

  const activeError = localError || errorText;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Subtle nostalgic film vignette over live sunset 3D classroom */}
      <div className="film-vignette absolute inset-0 pointer-events-none" />

      {/* Decorative school collage layer: Corkboard (left) & Detective Whiteboard (right) on wide screens */}
      <div className="hidden lg:flex items-center justify-between absolute inset-x-0 top-10 bottom-14 px-8 pointer-events-none">
        {/* LEFT: School Cork Bulletin Board */}
        <div
          className="relative w-64 xl:w-72 h-[410px] rounded-sm bg-cork p-4 shadow-[0_18px_38px_rgba(12,10,16,0.48)] border-[6px] border-[#73573e]"
          style={{ transform: 'rotate(-2.6deg)' }}
        >
          {/* Masking tape header */}
          <div className="masking-tape absolute -top-3 left-10 h-5 w-24 -rotate-2" />
          <div className="font-chalk text-[#2b2017] text-xs font-semibold tracking-wider mb-3 border-b border-[#4d3724]/30 pb-1">
            生徒会掲示板 · 放課後記録
          </div>

          {/* Profile Polaroid Cards with colored pins */}
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            {[
              { name: '蒼井ミナ', color: '#D4655A', note: '図書委員' },
              { name: '高橋レン', color: '#5B82A6', note: '放送部' },
            ].map((p, idx) => (
              <div
                key={p.name}
                className="relative bg-[#f5f0e6] p-1.5 pb-3 shadow-md text-[#2b2622]"
                style={{ transform: idx === 0 ? 'rotate(-3deg)' : 'rotate(2.5deg)' }}
              >
                <div
                  className="mx-auto -mt-3 mb-1.5 h-3 w-3 rounded-full shadow-sm border border-black/20"
                  style={{ backgroundColor: p.color }}
                />
                <div
                  className="h-14 w-full rounded-[1px] flex items-center justify-center"
                  style={{ backgroundColor: '#ded6c8' }}
                >
                  <svg viewBox="0 0 40 40" className="h-10 w-10">
                    <circle cx="20" cy="14" r="7" fill="#3b322e" />
                    <path d="M9 36c0-7 5-11 11-11s11 4 11 11" fill={p.color} />
                    <circle cx="20" cy="15" r="5.6" fill="#f3d6c1" />
                  </svg>
                </div>
                <div className="mt-1 text-[10px] font-bold text-center leading-tight">{p.name}</div>
                <div className="text-[9px] text-center text-[#6b5c4d]">{p.note}</div>
              </div>
            ))}
          </div>

          {/* Timeline table paper */}
          <div className="relative bg-graph-paper p-2.5 shadow-md text-[#2e3a4b] rotate-1 mb-3">
            <div className="text-[10px] font-bold border-b border-[#5b82a6]/40 pb-0.5 mb-1">
              本日のタイムライン
            </div>
            <div className="space-y-1 text-[9px] font-mono-code">
              <div className="flex justify-between"><span>16:10</span><span>予鈴・見回り開始</span></div>
              <div className="flex justify-between text-[#b94439] font-semibold"><span>16:28</span><span>配電盤 異常記録</span></div>
              <div className="flex justify-between"><span>16:40</span><span>緊急学級会</span></div>
            </div>
          </div>

          {/* Task list print */}
          <div className="relative bg-[#fbf7ef] p-2.5 shadow-md text-[#2c2a29] -rotate-2">
            <div className="masking-tape absolute -top-2 right-5 h-3.5 w-12 rotate-6" />
            <div className="text-[10px] font-bold mb-1">放課後当番プリント</div>
            <div className="text-[9px] space-y-0.5 text-[#4c453e]">
              <div>□ 黒板消し・窓ロック確認</div>
              <div>□ 出席簿とプリント仕分け</div>
              <div>□ 校庭ライン引き・砂場ならし</div>
            </div>
          </div>
        </div>

        {/* RIGHT: Detective Whiteboard */}
        <div
          className="relative w-64 xl:w-72 h-[410px] rounded-sm bg-whiteboard p-4 shadow-[0_18px_38px_rgba(12,10,16,0.48)] border-[5px] border-[#8c949c]"
          style={{ transform: 'rotate(2.2deg)' }}
        >
          {/* Magnets */}
          <div className="absolute top-2 left-3 h-3.5 w-3.5 rounded-full bg-[#d4655a] shadow" />
          <div className="absolute top-2 right-3 h-3.5 w-3.5 rounded-full bg-[#5b82a6] shadow" />

          <div className="font-chalk text-[#2e3a4b] text-xs font-bold tracking-wide text-center mt-1 mb-2">
            事件メモ · 相関図
          </div>

          {/* Red marker SVG correlation diagram */}
          <svg viewBox="0 0 220 145" className="w-full h-36">
            <line x1="55" y1="36" x2="165" y2="40" stroke="#d4655a" strokeWidth="2.2" strokeDasharray="5 4" />
            <line x1="55" y1="36" x2="108" y2="112" stroke="#d4655a" strokeWidth="2" />
            <line x1="165" y1="40" x2="108" y2="112" stroke="#5b82a6" strokeWidth="1.8" strokeDasharray="4 4" />
            <circle cx="55" cy="36" r="24" fill="#f5efe6" stroke="#d4655a" strokeWidth="2.5" />
            <text x="55" y="40" textAnchor="middle" fontSize="11" fill="#2e3a4b" fontWeight="700">妨害者?</text>
            <circle cx="165" cy="40" r="22" fill="#f5efe6" stroke="#5b82a6" strokeWidth="2" />
            <text x="165" y="44" textAnchor="middle" fontSize="11" fill="#2e3a4b" fontWeight="700">目撃者</text>
            <circle cx="108" cy="112" r="22" fill="#f5efe6" stroke="#6ba38d" strokeWidth="2" />
            <text x="108" y="116" textAnchor="middle" fontSize="11" fill="#2e3a4b" fontWeight="700">会議室</text>
            <text x="112" y="25" textAnchor="middle" fontSize="9.5" fill="#d4655a" fontWeight="700">アリバイ矛盾</text>
          </svg>

          {/* Sticky notes */}
          <div className="flex gap-2 mt-2">
            <div className="flex-1 bg-[#f5e082] p-2 shadow-sm text-[#352f1d] text-[9.5px] font-chalk leading-snug -rotate-3">
              文化祭モード：
              <br />
              新聞部の写真が鍵になる！
            </div>
            <div className="flex-1 bg-[#bcd8e8] p-2 shadow-sm text-[#1f3444] text-[9.5px] font-chalk leading-snug rotate-2">
              通常授業：
              <br />
              夜は照明ダウンに注意
            </div>
          </div>

          <div className="mt-4 text-[10px] font-chalk text-[#d4655a] border-t border-[#2e3a4b]/15 pt-2">
            ※ 嘘をついているのは誰だ？
          </div>

          {/* Whiteboard tray with markers & eraser */}
          <div className="absolute -bottom-3 left-3 right-3 h-4 rounded-sm bg-[#b9c0c7] shadow-md flex items-center px-3 gap-2">
            <div className="h-1.5 w-10 rounded-full bg-[#d4655a]" />
            <div className="h-1.5 w-10 rounded-full bg-[#2e3a4b]" />
            <div className="ml-auto h-2.5 w-9 rounded-[2px] bg-[#5b82a6] border border-white/40" />
          </div>
        </div>
      </div>

      {/* CENTER: Bespoke Title Emblem & 3 Primary Actions in calm center space */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6">
        <div className="flex flex-col items-center text-center pointer-events-auto anim-fade-slide">
          {/* Bespoke SVG Title Lockup */}
          <div className="mb-3 rounded-sm bg-[#181e2a]/96 px-7 py-5 border border-[#f1efea]/25 shadow-[0_16px_42px_rgba(12,14,22,0.52)]">
            <svg
              viewBox="0 0 420 124"
              className="w-[300px] sm:w-[390px] h-auto"
              role="img"
              aria-label="放課後ノ人狼 AFTER SCHOOL"
            >
              {/* Subtle chalk horizontal accents */}
              <line x1="22" y1="22" x2="108" y2="22" stroke="#f5ce52" strokeWidth="2.5" strokeLinecap="round" />
              <text x="210" y="26" textAnchor="middle" fill="#f5ce52" fontSize="13" letterSpacing="6" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                AFTER SCHOOL
              </text>
              <line x1="312" y1="22" x2="398" y2="22" stroke="#f5ce52" strokeWidth="2.5" strokeLinecap="round" />

              {/* Main Japanese Display Title */}
              <text
                x="210"
                y="84"
                textAnchor="middle"
                fill="#f1efea"
                fontSize="50"
                fontWeight="900"
                letterSpacing="5"
                fontFamily="Zen Kaku Gothic New, sans-serif"
              >
                放課後ノ人狼
              </text>

              {/* Hand-drawn underline accent */}
              <path
                d="M52 102 Q210 109 368 100"
                fill="none"
                stroke="#d4655a"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* Tiny wolf-ear / chalk emblem mark */}
              <polygon points="196,112 203,103 210,112" fill="#f5ce52" />
              <polygon points="210,112 217,103 224,112" fill="#f5ce52" />
            </svg>
          </div>

          {/* 3 Clean Primary Actions */}
          <div className="mt-4 flex flex-col gap-3 w-full max-w-[280px]">
            <button
              type="button"
              data-start="true"
              onClick={() => openModal('solo')}
              className="group flex items-center justify-center gap-2.5 h-12 rounded-md bg-[#f5ce52] px-6 text-[#1e252e] font-bold text-sm tracking-wide shadow-[0_8px_22px_rgba(0,0,0,0.34)] transition-transform duration-150 ease-school hover:-translate-y-0.5 active:translate-y-0 cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              一人で遊ぶ（AI対戦）
            </button>
            <button
              type="button"
              onClick={() => openModal('create')}
              className="flex items-center justify-center gap-2.5 h-12 rounded-md bg-[#283b33] px-6 text-[#f1efea] font-bold text-sm tracking-wide border border-[#f1efea]/25 shadow-[0_6px_18px_rgba(0,0,0,0.3)] transition-all duration-150 ease-school hover:bg-[#31483f] hover:-translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <Users className="h-4 w-4 text-[#f5ce52]" />
              ルームを作る
            </button>
            <button
              type="button"
              onClick={() => openModal('join')}
              className="flex items-center justify-center gap-2.5 h-12 rounded-md bg-[#181e2a]/88 px-6 text-[#f1efea] font-bold text-sm tracking-wide border border-[#f1efea]/22 shadow-[0_6px_18px_rgba(0,0,0,0.28)] transition-all duration-150 ease-school hover:bg-[#232c3d] hover:-translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4 text-[#6ba38d]" />
              ルームに入る
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Safe Margin: Flat Control Hint + Small Sound Toggle */}
      <div className="relative z-10 flex items-center justify-between px-6 pb-5 pt-6 bg-gradient-to-t from-black/50 via-black/20 to-transparent">
        <div className="w-10" />
        <p className="text-[12px] text-[#f1efea]/92 tracking-wide text-center drop-shadow">
          WASD / 矢印キー 移動 · クリックでFPS視点 · Esc 解除 · V 正面確認 · E タスク · R 通報 · Q キル
        </p>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'サウンドをオンにする' : 'サウンドをオフにする'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-[#181e2a]/82 text-[#f1efea] border border-[#f1efea]/18 shadow hover:bg-[#242e40] transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4 text-[#d4655a]" /> : <Volume2 className="h-4 w-4 text-[#f5ce52]" />}
        </button>
      </div>

      {/* Nickname / Room Code Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4 pointer-events-auto"
          onClick={() => !busy && setModal(null)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-md bg-[#f4efe6] text-[#28313f] p-6 shadow-2xl border-2 border-[#73573e] anim-pop"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold tracking-wide">
                {modal === 'create'
                  ? 'ルームを作る'
                  : modal === 'join'
                  ? 'ルームに入る'
                  : '一人で遊ぶ'}
              </h2>
              <button
                type="button"
                aria-label="閉じる"
                onClick={() => setModal(null)}
                className="p-1.5 rounded hover:bg-black/10 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="nickname-input" className="block text-xs font-bold text-[#5a5046] mb-1.5">
                  ニックネーム
                </label>
                <input
                  id="nickname-input"
                  type="text"
                  maxLength={12}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setLocalError(null);
                  }}
                  placeholder="例：あかね"
                  className="w-full h-11 rounded border border-[#9e7b5b]/50 bg-white px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#283b33]"
                />
              </div>

              {modal === 'join' && (
                <div>
                  <label htmlFor="roomcode-input" className="block text-xs font-bold text-[#5a5046] mb-1.5">
                    ルームコード（英数字6桁）
                  </label>
                  <input
                    id="roomcode-input"
                    type="text"
                    maxLength={6}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setLocalError(null);
                    }}
                    placeholder="例：A7K9MP"
                    className="w-full h-11 rounded border border-[#9e7b5b]/50 bg-white px-3 text-base font-mono-code uppercase focus:outline-none focus:ring-2 focus:ring-[#283b33]"
                  />
                </div>
              )}

              {activeError && (
                <div className="flex items-start gap-2 rounded bg-[#d4655a]/15 border border-[#d4655a]/40 px-3 py-2 text-xs text-[#9c3027]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{activeError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded bg-[#283b33] text-[#f1efea] font-bold text-sm hover:bg-[#334b41] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy
                  ? '接続中...'
                  : modal === 'create'
                  ? 'ルームを開設して入る'
                  : modal === 'join'
                  ? '参加する'
                  : '放課後ロビーへ進む'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
