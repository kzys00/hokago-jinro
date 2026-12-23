import React, { useRef, useState } from 'react';
import { applyJoystickDeadzone, JOYSTICK_DEADZONE } from '../game/rules';

interface Props {
  onChange: (x: number, y: number) => void;
}

/**
 * Semi-transparent virtual joystick shown ONLY on touch devices (`pointer: coarse`).
 * Includes a radial 0.12 deadzone with smooth remapping and instant responsive drag feel.
 */
export const VirtualJoystick: React.FC<Props> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const activeId = useRef<number | null>(null);
  const radius = 42;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }
    const rawX = dx / radius;
    const rawY = dy / radius;
    const filtered = applyJoystickDeadzone(rawX, rawY, JOYSTICK_DEADZONE);
    setKnob({ x: dx, y: dy, active: true });
    onChange(filtered.x, filtered.y);
  };

  const resetStick = () => {
    activeId.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      data-testid="virtual-joystick"
      className="fixed bottom-6 left-6 z-30 h-28 w-28 touch-none select-none rounded-full border border-[#f1efea]/25 bg-[#181e2a]/45 shadow-lg pointer-events-auto"
      onPointerDown={(e) => {
        activeId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activeId.current !== e.pointerId) return;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activeId.current !== e.pointerId) return;
        resetStick();
      }}
      onPointerCancel={resetStick}
    >
      {/* Inner deadzone indicator ring */}
      <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-[#f1efea]/18" />
      <div
        className={`pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 rounded-full border border-[#f1efea]/60 bg-[#f1efea]/32 shadow-md ${
          knob.active ? '' : 'transition-transform duration-150 ease-out'
        }`}
        style={{ transform: `translate3d(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px), 0)` }}
      />
    </div>
  );
};
