import React, { useEffect, useState } from 'react';
import {
  Settings,
  ClipboardCheck,
  Megaphone,
  AlertTriangle,
  ZapOff,
  Search,
  Shield,
  Camera,
  Skull,
  Moon,
  Lock,
  Bell,
  CloudFog,
  Wrench,
  BookOpen,
} from 'lucide-react';
import {
  ActiveSabotage,
  AssignedTask,
  GameModeId,
  MapId,
  PlayerState,
  RoleId,
  SabotageType,
  SeerReport,
  VictimBody,
} from '../game/types';
import { MAPS } from '../game/maps';
import { eliminationLabel, formatMMSS, isWolfRole, roleDisplayName, roleShortDesc } from '../game/rules';

interface Props {
  mapId: MapId;
  modeId: GameModeId;
  myRole: RoleId;
  myAlive: boolean;
  localPos: { x: number; z: number; roomName: string };
  myTasks: AssignedTask[];
  taskProgressDone: number;
  taskProgressTotal: number;
  phaseLabel: string;
  phaseTimer: number;
  dayNumber: number;
  isNight: boolean;
  sabotage: ActiveSabotage | null;
  victims: VictimBody[];
  nearbyTaskSpotId: string | null;
  nearbySabotageFixId: string | null;
  nearbyVictimId: string | null;
  nearbyEmergency: boolean;
  emergencyUsesLeft: number;
  killTarget: PlayerState | null;
  roleTarget: PlayerState | null;
  killCooldown: number;
  roleCooldown: number;
  sabotageCooldown: number;
  photosRemaining: number;
  seerReports: SeerReport[];
  sabMenuSignal?: number;
  onOpenSettings: () => void;
  onTriggerTask: () => void;
  onFixSabotage: (spotId: string) => void;
  onReportVictim: () => void;
  onCallEmergency: () => void;
  onKill: () => void;
  onSabotage: (type: SabotageType) => void;
  onUseRoleAction: () => void;
}

export const GameHUD: React.FC<Props> = ({
  mapId,
  modeId,
  myRole,
  myAlive,
  localPos,
  myTasks,
  taskProgressDone,
  taskProgressTotal,
  phaseLabel,
  phaseTimer,
  dayNumber,
  sabotage,
  victims,
  nearbyTaskSpotId,
  nearbySabotageFixId,
  nearbyVictimId,
  nearbyEmergency,
  emergencyUsesLeft,
  killTarget,
  roleTarget,
  killCooldown,
  roleCooldown,
  sabotageCooldown,
  photosRemaining,
  seerReports,
  sabMenuSignal = 0,
  onOpenSettings,
  onTriggerTask,
  onFixSabotage,
  onReportVictim,
  onCallEmergency,
  onKill,
  onSabotage,
  onUseRoleAction,
}) => {
  const [sabMenuOpen, setSabMenuOpen] = useState(false);
  const [seerMemoOpen, setSeerMemoOpen] = useState(false);

  // Toggle wolf sabotage menu from `F` hotkey signal
  useEffect(() => {
    if (sabMenuSignal > 0 && isWolfRole(myRole) && myAlive) {
      setSabMenuOpen((v) => !v);
    }
  }, [sabMenuSignal, myRole, myAlive]);

  const map = MAPS[mapId];
  const progressPct =
    taskProgressTotal > 0 ? Math.min(100, Math.round((taskProgressDone / taskProgressTotal) * 100)) : 0;

  const isWolf = isWolfRole(myRole);
  const wSpan = map.bounds.maxX - map.bounds.minX;
  const hSpan = map.bounds.maxZ - map.bounds.minZ;
  const miniPad = 4;
  const miniScale = Math.min((150 - miniPad * 2) / wSpan, (106 - miniPad * 2) / hSpan);
  const miniOffX = (150 - wSpan * miniScale) / 2;
  const miniOffY = (106 - hSpan * miniScale) / 2;
  const toMini = (x: number, z: number) => ({
    mx: miniOffX + (x - map.bounds.minX) * miniScale,
    my: miniOffY + (z - map.bounds.minZ) * miniScale,
  });
  const meMini = toMini(localPos.x, localPos.z);
  const emMini = toMini(map.emergencyButton.x, map.emergencyButton.z);

  const canTask = nearbyTaskSpotId !== null;
  const canFix = nearbySabotageFixId !== null;
  const canReport = modeId === 'festival_realtime' && myAlive && nearbyVictimId !== null && sabotage?.type !== 'chalk_fog';
  const canKill = myAlive && isWolf && killTarget !== null && killCooldown <= 0;
  const canEmergency =
    myAlive && nearbyEmergency && emergencyUsesLeft > 0 && sabotage?.type !== 'chalk_fog';
  const canSeer = myAlive && myRole === 'seer' && roleTarget !== null && roleCooldown <= 0;
  const canPhoto =
    myAlive && myRole === 'newspaper' && modeId === 'festival_realtime' && photosRemaining > 0 && roleCooldown <= 0;

  const lastSeerReport = seerReports.length > 0 ? seerReports[seerReports.length - 1] : null;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Subtle red screen-edge pulse during alarm sabotage */}
      {sabotage?.type === 'alarm' && (
        <div
          className="fixed inset-0 pointer-events-none animate-pulse"
          style={{
            boxShadow: 'inset 0 0 90px 18px rgba(212, 70, 58, 0.42)',
          }}
        />
      )}

      {/* Subtle chalk-fog edge veil */}
      {sabotage?.type === 'chalk_fog' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at center, rgba(235,232,224,0.12) 28%, rgba(220,217,208,0.48) 100%)',
          }}
        />
      )}

      {/* TOP LEFT: Minimap + Task list & progress bar */}
      <div className="fixed top-4 left-4 w-56 max-w-[46vw] space-y-2 pointer-events-auto">
        <div className="hud-panel rounded-md p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="font-bold text-[#f1efea] truncate">{localPos.roomName}</span>
            <span className="text-[#f5ce52] font-mono-code shrink-0 ml-1">{progressPct}%</span>
          </div>
          <svg
            viewBox="0 0 150 106"
            className="w-full h-24 rounded bg-[#151a24] border border-[#f1efea]/15"
            aria-label="ミニマップ"
          >
            {map.rooms.map((r) => {
              const p1 = toMini(r.minX, r.minZ);
              const p2 = toMini(r.maxX, r.maxZ);
              const isOuter = r.id === 'corridor_outer';
              const rw = Math.max(2, p2.mx - p1.mx);
              const rh = Math.max(2, p2.my - p1.my);
              return (
                <g key={r.id}>
                  <rect
                    x={p1.mx}
                    y={p1.my}
                    width={rw}
                    height={rh}
                    fill={isOuter ? 'rgba(207,198,184,0.14)' : `${r.color}44`}
                    stroke="rgba(241,239,234,0.28)"
                    strokeWidth="0.7"
                  />
                  {!isOuter && rw > 22 && rh > 16 && (
                    <text
                      x={p1.mx + rw / 2}
                      y={p1.my + rh / 2 + 2}
                      textAnchor="middle"
                      fontSize="5.2"
                      fill="rgba(241,239,234,0.68)"
                    >
                      {r.name.slice(0, 4)}
                    </text>
                  )}
                </g>
              );
            })}
            <circle cx={emMini.mx} cy={emMini.my} r="3.4" fill="#d4655a" stroke="#fff" strokeWidth="0.8" />
            {myTasks
              .filter((t) => !t.completed)
              .map((t) => {
                const tp = toMini(t.x, t.z);
                return (
                  <rect
                    key={t.spotId}
                    x={tp.mx - 2.6}
                    y={tp.my - 2.6}
                    width="5.2"
                    height="5.2"
                    transform={`rotate(45 ${tp.mx} ${tp.my})`}
                    fill="#f5ce52"
                  />
                );
              })}
            {sabotage?.requiredSpotIds
              .filter((id) => !sabotage.fixedSpotIds.includes(id))
              .map((id) => {
                const spot = map.sabotageFixes.find((s) => s.id === id);
                if (!spot) return null;
                const sp = toMini(spot.x, spot.z);
                return <circle key={id} cx={sp.mx} cy={sp.my} r="3.8" fill="#e0564a" stroke="#f5ce52" strokeWidth="0.9" />;
              })}
            {victims
              .filter((v) => !v.reported)
              .map((v) => {
                const vp = toMini(v.x, v.z);
                return <circle key={v.id} cx={vp.mx} cy={vp.my} r="3" fill="#ff7b70" stroke="#111" strokeWidth="0.6" />;
              })}
            <circle cx={meMini.mx} cy={meMini.my} r="3.8" fill="#6ba38d" stroke="#f1efea" strokeWidth="1.2" />
          </svg>

          <div className="mt-2 h-2 w-full rounded-full bg-white/12 overflow-hidden">
            <div
              className="h-full bg-[#6ba38d] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-1.5 space-y-1 max-h-24 overflow-y-auto school-scroll">
            {myTasks.map((t) => (
              <div
                key={t.spotId}
                className={`flex items-center justify-between text-[10.5px] ${
                  t.completed ? 'text-[#6ba38d] line-through opacity-75' : 'text-[#f1efea]/90'
                }`}
              >
                <span className="truncate">{t.title}</span>
                <span className="text-[#f1efea]/55 shrink-0 ml-1">{t.roomName}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* TOP CENTER: Phase / Large MM:SS Break Countdown / Role / Sabotage Alert */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
        <div
          className={`hud-panel px-4 py-1.5 rounded-md flex items-center gap-3 text-xs whitespace-nowrap border ${
            modeId === 'night_class' && phaseTimer <= 15
              ? 'border-[#e5b94e] shadow-[0_0_18px_rgba(229,185,78,0.42)]'
              : 'border-white/15'
          }`}
        >
          <span className="font-bold text-[#f5ce52]">
            {dayNumber}日目 · {phaseLabel}
          </span>
          {modeId === 'night_class' && (
            <span
              data-testid="break-countdown"
              className={`font-mono-code text-base font-bold tracking-wider px-2 py-0.5 rounded ${
                phaseTimer <= 15
                  ? 'bg-[#b84b40]/65 text-[#f5ce52] animate-pulse'
                  : 'bg-white/10 text-[#f1efea]'
              }`}
            >
              {formatMMSS(phaseTimer)}
            </span>
          )}
          <span className="text-[#f1efea]/40">|</span>
          <span className={isWolf ? 'text-[#f2958b] font-bold' : 'text-[#9bd0ba] font-bold'}>
            {myAlive ? roleDisplayName(myRole) : '幽霊（見学）'}
          </span>
        </div>

        {sabotage && (
          <div className="rounded-md bg-[#b83f35] border border-[#f5ce52]/70 px-4 py-1.5 text-xs font-bold text-white shadow-lg flex items-center gap-2 whitespace-nowrap">
            <AlertTriangle className="h-3.5 w-3.5 text-[#f5ce52]" />
            <span>{sabotage.label}</span>
            {(sabotage.type === 'alarm' || sabotage.type === 'door_lock') && (
              <span className="font-mono-code text-[#f5ce52]">
                {Math.max(0, Math.ceil(sabotage.remainingSec))}s
              </span>
            )}
          </div>
        )}

        {myRole === 'seer' && seerReports.length > 0 && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setSeerMemoOpen((v) => !v)}
              className="hud-panel px-3 py-1 rounded text-[11px] text-[#f5ce52] flex items-center gap-1.5 hover:bg-[#232c3d] cursor-pointer"
            >
              <BookOpen className="h-3 w-3" />
              <span>
                占い結果メモ（{seerReports.length}）
                {lastSeerReport
                  ? `：${lastSeerReport.targetName} ${lastSeerReport.isWolf ? '【黒】' : '【白】'}`
                  : ''}
              </span>
            </button>
            {seerMemoOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 mt-1 w-60 hud-panel rounded-md p-2.5 text-[11px] space-y-1 z-30 shadow-xl">
                {seerReports.map((r, i) => (
                  <div key={`${r.targetId}_${i}`} className="flex items-center justify-between gap-2">
                    <span className="text-[#f1efea]/65 shrink-0">{r.dayOrPhase}</span>
                    <span className="font-bold text-[#f1efea] truncate">{r.targetName}</span>
                    <span className={r.isWolf ? 'text-[#f2958b] font-bold shrink-0' : 'text-[#9bd0ba] font-bold shrink-0'}>
                      {r.isWolf ? '【黒】' : '【白】'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOP RIGHT: Settings Gear */}
      <div className="fixed top-4 right-4 pointer-events-auto">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="設定を開く"
          className="hud-panel flex h-10 w-10 items-center justify-center rounded-md text-[#f1efea] hover:bg-[#232c3d] transition-colors cursor-pointer"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      {/* Ghost reminder banner */}
      {!myAlive && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 rounded-md bg-[#283142]/88 border border-[#f1efea]/20 px-4 py-1.5 text-[11px] text-[#d7e1ef] whitespace-nowrap">
          幽霊モード：壁や施錠された扉もすり抜け可能。残ったタスクも完了できます。
        </div>
      )}

      {/* BOTTOM RIGHT: Contextual Action Buttons */}
      <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2.5 pointer-events-auto">
        {sabMenuOpen && isWolf && myAlive && (
          <div className="hud-panel rounded-md p-2 grid grid-cols-2 gap-1.5 w-60 anim-pop">
            {(
              [
                ['blackout', 'ブレーカー落ち', ZapOff],
                ['alarm', '非常ベル・放送', Bell],
                ['door_lock', '扉カギ締め', Lock],
                ['chalk_fog', 'チョーク粉散乱', CloudFog],
              ] as [SabotageType, string, React.FC<{ className?: string }>][]
            ).map(([t, label, Icon]) => (
              <button
                key={t}
                type="button"
                disabled={sabotageCooldown > 0 || sabotage !== null}
                onClick={() => {
                  onSabotage(t);
                  setSabMenuOpen(false);
                }}
                className="flex flex-col items-center gap-1 rounded bg-white/8 hover:bg-[#d4655a]/45 disabled:opacity-35 p-2 text-[10.5px] text-[#f1efea] transition-colors cursor-pointer"
              >
                <Icon className="h-4 w-4 text-[#f5ce52]" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap justify-end items-end gap-2.5">
          {canFix && nearbySabotageFixId && (
            <ActionBtn
              label="復旧"
              hotkey="E"
              active={true}
              color="#e5b94e"
              icon={<Wrench className="h-5 w-5" />}
              onClick={() => onFixSabotage(nearbySabotageFixId)}
            />
          )}

          {myAlive && nearbyEmergency && (
            <ActionBtn
              label={sabotage?.type === 'chalk_fog' ? '封鎖中' : `緊急(${emergencyUsesLeft})`}
              hotkey={!isWolf ? 'F' : undefined}
              active={canEmergency}
              color="#d4655a"
              icon={<Megaphone className="h-5 w-5" />}
              onClick={onCallEmergency}
            />
          )}

          <ActionBtn
            label="タスク"
            hotkey="E"
            active={canTask}
            color="#6ba38d"
            icon={<ClipboardCheck className="h-5 w-5" />}
            onClick={onTriggerTask}
          />

          {modeId === 'festival_realtime' && myAlive && (
            <ActionBtn
              label="通報"
              hotkey="R"
              active={canReport}
              color="#d4655a"
              icon={<AlertTriangle className="h-5 w-5" />}
              onClick={onReportVictim}
            />
          )}

          {isWolf && myAlive && modeId === 'festival_realtime' && (
            <>
              <ActionBtn
                label={eliminationLabel(modeId)}
                hotkey="Q"
                active={canKill}
                cooldown={killCooldown}
                cooldownMax={18}
                color="#d4655a"
                icon={<Skull className="h-5 w-5" />}
                onClick={onKill}
              />
              <ActionBtn
                label="妨害"
                hotkey="F"
                active={sabotageCooldown <= 0 && sabotage === null}
                cooldown={sabotageCooldown}
                cooldownMax={22}
                color="#c97b55"
                icon={<ZapOff className="h-5 w-5" />}
                onClick={() => setSabMenuOpen((v) => !v)}
              />
            </>
          )}
          {isWolf && myAlive && modeId === 'night_class' && (
            <>
              <div className="hud-panel px-2.5 py-2 rounded-lg text-[10px] text-[#f1efea]/65 border border-white/12 text-center leading-tight">
                居残り
                <div className="text-[#f5ce52]">授業時間に発動</div>
              </div>
              <ActionBtn
                label="妨害"
                hotkey="F"
                active={sabotageCooldown <= 0 && sabotage === null}
                cooldown={sabotageCooldown}
                cooldownMax={22}
                color="#c97b55"
                icon={<ZapOff className="h-5 w-5" />}
                onClick={() => setSabMenuOpen((v) => !v)}
              />
            </>
          )}

          {myRole === 'seer' && myAlive && modeId === 'festival_realtime' && (
            <ActionBtn
              label="調査"
              active={canSeer}
              cooldown={roleCooldown}
              cooldownMax={14}
              color="#5b82a6"
              icon={<Search className="h-5 w-5" />}
              onClick={onUseRoleAction}
            />
          )}
          {myRole === 'seer' && myAlive && modeId === 'night_class' && (
            <div className="hud-panel px-2.5 py-2 rounded-lg text-[10px] text-[#f1efea]/65 border border-white/12 text-center leading-tight">
              調査
              <div className="text-[#f5ce52]">授業時間に発動</div>
            </div>
          )}
          {myRole === 'monitor' && myAlive && modeId === 'night_class' && (
            <div className="hud-panel px-2.5 py-2 rounded-lg text-[10px] text-[#f1efea]/65 border border-white/12 text-center leading-tight">
              護衛
              <div className="text-[#f5ce52]">授業時間に発動</div>
            </div>
          )}

          {myRole === 'newspaper' && myAlive && modeId === 'festival_realtime' && (
            <ActionBtn
              label={`撮影(${photosRemaining})`}
              hotkey="C"
              active={canPhoto}
              cooldown={roleCooldown}
              cooldownMax={6}
              color="#e5b94e"
              icon={<Camera className="h-5 w-5" />}
              onClick={onUseRoleAction}
            />
          )}
        </div>
      </div>

      {/* Subtle role tip at bottom-center */}
      <div className="hidden md:block fixed bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-[#f1efea]/90 bg-[#151a24]/60 px-3 py-0.5 rounded shadow-sm pointer-events-none whitespace-nowrap">
        {roleShortDesc(myRole)}
      </div>
    </div>
  );
};

const ActionBtn: React.FC<{
  label: string;
  hotkey?: string;
  active: boolean;
  cooldown?: number;
  cooldownMax?: number;
  color: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = ({ label, hotkey, active, cooldown = 0, cooldownMax = 20, color, icon, onClick }) => {
  const ratio = cooldown > 0 ? Math.min(1, cooldown / Math.max(1, cooldownMax)) : 0;
  const r = 24;
  const circ = 2 * Math.PI * r;
  return (
    <button
      type="button"
      disabled={!active}
      onClick={onClick}
      className={`relative flex flex-col items-center justify-center h-16 w-16 rounded-xl border text-[#f1efea] shadow-lg transition-all duration-150 cursor-pointer disabled:cursor-not-allowed ${
        active
          ? 'opacity-100 hover:-translate-y-0.5 active:translate-y-0'
          : 'opacity-50'
      }`}
      style={{
        backgroundColor: active ? color : 'rgba(24,30,42,0.82)',
        borderColor: active ? 'rgba(255,255,255,0.45)' : 'rgba(241,239,234,0.18)',
      }}
    >
      {icon}
      <span className="mt-0.5 text-[10px] font-bold leading-none whitespace-nowrap">{label}</span>
      {hotkey && active && (
        <span className="absolute -top-1.5 -right-1.5 h-4 min-w-[16px] px-1 rounded bg-[#181e2a] border border-white/25 text-[9px] font-mono-code flex items-center justify-center">
          {hotkey}
        </span>
      )}
      {cooldown > 0 && (
        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/62">
          <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3.5" />
            <circle
              cx="28"
              cy="28"
              r={r}
              fill="none"
              stroke="#f5ce52"
              strokeWidth="3.5"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - ratio)}
              strokeLinecap="round"
            />
          </svg>
          <span className="absolute font-mono-code text-xs font-bold text-[#f5ce52]">
            {Math.ceil(cooldown)}
          </span>
        </span>
      )}
    </button>
  );
};

/** Dedicated midnight-blue (#171D2B) Class Time (Night) action modal for `night_class` mode. */
export const NightActionOverlay: React.FC<{
  myRole: RoleId;
  myAlive: boolean;
  players: PlayerState[];
  localPlayerId: string;
  allyIds?: string[];
  lastProtectedId?: string | null;
  seerReports?: SeerReport[];
  remainingSec: number;
  submitted: boolean;
  onSubmit: (action: 'kill' | 'seer' | 'protect' | 'skip', targetId?: string) => void;
}> = ({
  myRole,
  myAlive,
  players,
  localPlayerId,
  allyIds = [],
  lastProtectedId = null,
  seerReports = [],
  remainingSec,
  submitted,
  onSubmit,
}) => {
  const candidates = players.filter((p) => {
    if (!p.alive || p.id === localPlayerId) return false;
    if (myRole === 'saboteur' && allyIds.includes(p.id)) return false;
    return true;
  });
  const canAct = myAlive && (myRole === 'saboteur' || myRole === 'seer' || myRole === 'monitor');
  const actionType =
    myRole === 'saboteur' ? 'kill' : myRole === 'seer' ? 'seer' : 'protect';
  const heading =
    myRole === 'saboteur'
      ? '授業時間（夜）：居残り対象'
      : myRole === 'seer'
      ? '授業時間（夜）：調査対象'
      : myRole === 'monitor'
      ? '授業時間（夜）：護衛対象'
      : '授業時間（夜）：自習中';
  const sub =
    myRole === 'saboteur'
      ? '仲間（同じ妨害者）は選択できません。今夜はスキップも可能です。'
      : myRole === 'seer'
      ? '選んだ生徒が妨害者かどうかを判定し、メモに記録します。'
      : myRole === 'monitor'
      ? '自分自身は護衛できません（前回と同じ人の連続護衛も不可）。'
      : '明朝のホームルームまで静かにノートを見返して待機しましょう。';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#171D2B]/90 backdrop-blur-[2px] px-4">
      <div
        data-testid="night-action-modal"
        className="w-full max-w-md rounded-md border border-[#f5ce52]/35 bg-[#171D2B] shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-6 text-[#f1efea] anim-pop"
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-[#f5ce52]" />
            <h2 className="text-base sm:text-lg font-bold">{heading}</h2>
          </div>
          <span className="font-mono-code text-base font-bold text-[#f5ce52] bg-white/10 px-2.5 py-0.5 rounded">
            {formatMMSS(remainingSec)}
          </span>
        </div>
        <p className="text-xs text-[#c7d2e6]/80 mb-4 leading-relaxed">{sub}</p>

        {!canAct ? (
          <div className="rounded border border-white/12 bg-white/5 p-4 text-center space-y-2">
            <p className="text-sm text-[#e3e9f5] font-medium">
              夜の教室で静かに待機中...
            </p>
            <p className="text-xs text-[#9fb1ce]">
              全員の行動が完了すると、自動で明朝のホームルームへ進みます。
            </p>
          </div>
        ) : submitted ? (
          <div className="rounded border border-[#6ba38d]/45 bg-[#283b33]/55 p-5 text-center space-y-2">
            <p className="text-sm text-[#9bd0ba] font-bold">
              選択を送信しました
            </p>
            <p className="text-xs text-[#c7d2e6]/80">
              他の役職者の行動完了を待っています...
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {candidates.map((p) => {
                const blockedConsecutive = myRole === 'monitor' && lastProtectedId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={blockedConsecutive}
                    onClick={() => onSubmit(actionType, p.id)}
                    className="flex items-center gap-2 rounded bg-white/8 hover:bg-[#f5ce52]/25 disabled:opacity-35 disabled:cursor-not-allowed border border-white/15 px-3 py-2.5 text-left text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: p.appearance.color }} />
                    <span className="truncate">{p.name}</span>
                    {blockedConsecutive ? (
                      <span className="ml-auto text-[9px] text-[#f2958b]">連続不可</span>
                    ) : (
                      <>
                        {myRole === 'monitor' && <Shield className="h-3.5 w-3.5 ml-auto text-[#6ba38d]" />}
                        {myRole === 'seer' && <Search className="h-3.5 w-3.5 ml-auto text-[#5b82a6]" />}
                        {myRole === 'saboteur' && <Skull className="h-3.5 w-3.5 ml-auto text-[#d4655a]" />}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onSubmit('skip')}
              className="w-full h-9 rounded border border-white/20 text-xs text-[#f1efea]/80 hover:bg-white/10 cursor-pointer"
            >
              今夜は行動しない（スキップ）
            </button>
          </div>
        )}

        {myRole === 'seer' && seerReports.length > 0 && (
          <div className="mt-4 pt-3 border-t border-white/12 space-y-1 text-[11px]">
            <div className="font-bold text-[#f5ce52] mb-1">これまでの調査メモ</div>
            {seerReports.map((r, i) => (
              <div key={`${r.targetId}_${i}`} className="flex items-center justify-between">
                <span className="text-[#c7d2e6]/75">{r.dayOrPhase} · {r.targetName}</span>
                <span className={r.isWolf ? 'text-[#f2958b] font-bold' : 'text-[#9bd0ba] font-bold'}>
                  {r.isWolf ? '【黒】' : '【白】'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
