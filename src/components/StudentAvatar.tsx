import React from 'react';
import { PlayerAppearance } from '../game/types';

interface Props {
  color: string;
  appearance?: PlayerAppearance;
  size?: number;
  dimmed?: boolean;
  className?: string;
}

/**
 * Friendly, simple circular SVG portrait matching the 3D black-dot-eye student avatars.
 */
export const StudentAvatar: React.FC<Props> = ({
  color,
  appearance,
  size = 40,
  dimmed = false,
  className = '',
}) => {
  const hairColor = appearance?.hairColor ?? '#2B2421';
  const hairStyle = appearance?.hairStyle ?? 'short';
  const hasGlasses = appearance?.hasGlasses ?? false;
  const accent = appearance?.color ?? color;

  return (
    <div
      className={`relative rounded-full overflow-hidden border-2 border-white shadow shrink-0 select-none ${
        dimmed ? 'grayscale opacity-65' : ''
      } ${className}`}
      style={{ width: size, height: size, backgroundColor: '#efe7d8' }}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        {/* Soft tinted classroom backdrop */}
        <circle cx="32" cy="32" r="32" fill={accent} opacity="0.22" />

        {/* Back hair for bob / ponytail */}
        {(hairStyle === 'bob' || hairStyle === 'ponytail') && (
          <path
            d="M14 34 C14 18 22 10 32 10 C42 10 50 18 50 34 L50 50 C44 46 39 45 32 45 C25 45 20 46 14 50 Z"
            fill={hairColor}
          />
        )}
        {hairStyle === 'ponytail' && (
          <ellipse cx="48" cy="24" rx="7" ry="12" transform="rotate(18 48 24)" fill={hairColor} />
        )}

        {/* Blazer / Uniform shoulders */}
        <path
          d="M12 64 C13 48 21 44 32 44 C43 44 51 48 52 64 Z"
          fill="#2d3442"
        />
        {/* Crisp white shirt V-zone */}
        <polygon points="25,45 39,45 32,57" fill="#f7f4ee" />
        {/* Student accent ribbon / tie */}
        <polygon points="32,48 29,56 32,59 35,56" fill={accent} />

        {/* Neck */}
        <rect x="28" y="40" width="8" height="7" rx="3" fill="#f3d2bc" />

        {/* Head (round, warm skin tone) */}
        <circle cx="32" cy="30" r="15.5" fill="#f6d8c3" />

        {/* Rosy matte cheeks */}
        <ellipse cx="22.5" cy="34.5" rx="3.2" ry="1.9" fill="#eb9b8e" opacity="0.55" />
        <ellipse cx="41.5" cy="34.5" rx="3.2" ry="1.9" fill="#eb9b8e" opacity="0.55" />

        {/* Friendly embedded black-dot eyes (黒丸の目) */}
        <ellipse cx="26.2" cy="30.5" rx="2.3" ry="2.7" fill="#1d1a1a" />
        <ellipse cx="37.8" cy="30.5" rx="2.3" ry="2.7" fill="#1d1a1a" />
        {/* Subtle warm catchlight */}
        <circle cx="25.5" cy="29.4" r="0.8" fill="#ffffff" opacity="0.85" />
        <circle cx="37.1" cy="29.4" r="0.8" fill="#ffffff" opacity="0.85" />

        {/* Gentle small smile */}
        <path
          d="M29 36.8 Q32 39.2 35 36.8"
          fill="none"
          stroke="#6b4a3e"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Round wire glasses (if enabled) */}
        {hasGlasses && (
          <g fill="none" stroke="#464b54" strokeWidth="1.5">
            <circle cx="26.2" cy="30.5" r="4.8" />
            <circle cx="37.8" cy="30.5" r="4.8" />
            <line x1="31" y1="30.5" x2="33" y2="30.5" />
          </g>
        )}

        {/* Solid top hair dome well above eyes */}
        {hairStyle === 'center' ? (
          <path
            d="M15 29 C15 16 23 11 32 11 C41 11 49 16 49 29 C45 22 39 18 32 20 C25 18 19 22 15 29 Z"
            fill={hairColor}
          />
        ) : (
          <path
            d="M15 29 C15 15 22.5 10.5 32 10.5 C41.5 10.5 49 15 49 29 C45.5 22.5 39 19.5 32 21.5 C25 19.5 18.5 22.5 15 29 Z"
            fill={hairColor}
          />
        )}

        {/* Cute hairpin accent on bob */}
        {hairStyle === 'bob' && (
          <rect x="20" y="19" width="6" height="2" rx="1" transform="rotate(-14 20 19)" fill={accent} />
        )}
      </svg>
    </div>
  );
};
