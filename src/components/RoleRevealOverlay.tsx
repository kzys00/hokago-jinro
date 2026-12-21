import React from 'react';
import {
  BookOpen,
  Camera,
  Eye,
  Shield,
  Skull,
  ZapOff,
} from 'lucide-react';
import { GameModeId, PlayerAppearance, RoleId } from '../game/types';
import { isWolfRole, roleDisplayName, roleShortDesc } from '../game/rules';
import { StudentAvatar } from './StudentAvatar';

interface Props {
  role: RoleId;
  modeId: GameModeId;
  playerName: string;
  playerAppearance?: PlayerAppearance;
  allyNames: string[];
  onDismiss: () => void;
}

function RoleIcon({ role, className }: { role: RoleId; className?: string }) {
  switch (role) {
    case 'saboteur':
      return <ZapOff className={className} />;
    case 'prankster':
      return <Skull className={className} />;
    case 'seer':
      return <Eye className={className} />;
    case 'monitor':
      return <Shield className={className} />;
    case 'newspaper':
      return <Camera className={className} />;
    default:
      return <BookOpen className={className} />;
  }
}

export const RoleRevealOverlay: React.FC<Props> = ({
  role,
  modeId,
  playerName,
  playerAppearance,
  allyNames,
  onDismiss,
}) => {
  const wolf = isWolfRole(role);
  const accent = wolf ? '#f2958b' : '#9bd0ba';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f131c]/88 px-4 cursor-pointer"
      onClick={onDismiss}
      role="dialog"
      aria-label="役職発表"
    >
      <div className="relative w-full max-w-md rounded-md bg-chalkboard border-[8px] border-[#73573e] p-7 text-center text-[#f1efea] shadow-2xl font-chalk anim-pop">
        <div className="text-[11px] tracking-[0.22em] text-[#f5ce52]/85 mb-3">
          {modeId === 'night_class' ? '通常授業モード' : '文化祭モード'} · 役職発表
        </div>

        <div className="flex justify-center mb-4">
          <div className="relative">
            <StudentAvatar
              color={playerAppearance?.color ?? '#6ba38d'}
              appearance={playerAppearance}
              size={74}
            />
            <div
              className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full flex items-center justify-center border-2 border-[#23322b] shadow-md"
              style={{ backgroundColor: wolf ? '#c74c42' : '#3d6f5c' }}
            >
              <RoleIcon role={role} className="h-4 w-4 text-[#f5ce52]" />
            </div>
          </div>
        </div>

        <div className="text-xs text-[#f1efea]/70 mb-1">{playerName} の役職</div>
        <h2
          className="text-4xl font-bold tracking-wider mb-2"
          style={{ color: accent }}
        >
          {roleDisplayName(role)}
        </h2>

        <div
          className="inline-block px-3 py-0.5 rounded text-[11px] font-bold mb-4"
          style={{
            backgroundColor: wolf ? 'rgba(212,101,90,0.22)' : 'rgba(107,163,141,0.22)',
            color: accent,
          }}
        >
          {wolf ? '人狼陣営' : '生徒陣営'}
        </div>

        <p className="text-sm text-[#f1efea]/90 leading-relaxed mb-4">
          {roleShortDesc(role)}
        </p>

        {wolf && allyNames.length > 0 && (
          <div className="rounded bg-[#d4655a]/18 border border-[#f2958b]/35 px-3 py-2 text-xs text-[#ffd2cd] mb-3">
            仲間：{allyNames.join(' / ')}
          </div>
        )}

        <div className="text-[11px] text-[#f1efea]/55">
          クリックでスキップ（数秒後に自動開始）
        </div>
      </div>
    </div>
  );
};
