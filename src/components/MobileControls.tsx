import React, { useRef, useState } from 'react';
import { MovementVector } from '../game/movement';

interface Props {
  visible: boolean;
  onMoveVector: (vec: MovementVector) => void;
}

const MAX_RADIUS = 44;

/**
 * Analog virtual joystick built strictly with Pointer Events + setPointerCapture + touch-action: none.
 * Automatically appears on touch devices or when touch input is detected, and yields gracefully to keyboard input.
 */
export const MobileControls: React.FC<Props> = ({ visible, onMoveVector }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  if (!visible) return null;

  const updateFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - centerRef.current.x;
    const dy = clientY - centerRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky, active: true });
    onMoveVector({ x: kx / MAX_RADIUS, y: ky / MAX_RADIUS });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    centerRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    updateFromClient(e.clientX, e.clientY);
  };

  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // safe noop
    }
    setKnob({ x: 0, y: 0, active: false });
    onMoveVector({ x: 0, y: 0 });
  };

  return (
    <div
      className="fixed bottom-6 left-6 z-30 pointer-events-auto select-none"
      data-testid="mobile-joystick"
    >
      <div
        ref={baseRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        style={{ touchAction: 'none' }}
        aria-label="移動スティック"
        className="relative h-28 w-28 rounded-full glass-panel-soft border border-[#f1efea]/22 shadow-xl flex items-center justify-center cursor-grab active:cursor-grabbing"
      >
        {/* Subtle cardinal direction notches */}
        <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[#f1efea]/30" />
        <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[#f1efea]/30" />
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-[#f1efea]/30" />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-[#f1efea]/30" />

        {/* Inner analog ring */}
        <div className="pointer-events-none h-14 w-14 rounded-full border border-[#f1efea]/15" />

        {/* Thumb knob */}
        <div
          className={`pointer-events-none absolute h-12 w-12 rounded-full border transition-colors ${
            knob.active
              ? 'bg-[#f5ce52]/85 border-[#f1efea] shadow-[0_0_16px_rgba(245,206,82,0.45)]'
              : 'bg-[#f1efea]/25 border-[#f1efea]/45'
          }`}
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        />
      </div>
    </div>
  );
};
