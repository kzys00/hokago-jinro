import React, { useRef, useState } from 'react';

interface Props {
  onChange: (x: number, y: number) => void;
}

/**
 * Semi-transparent virtual joystick shown ONLY on touch devices (`pointer: coarse`).
 * Smoothly returns to center when released.
 */
export const VirtualJoystick: React.FC<Props> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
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
    setKnob({ x: dx, y: dy });
    onChange(dx / radius, dy / radius);
  };

  return (
    <div
      ref={baseRef}
      data-testid="virtual-joystick"
      className="fixed bottom-6 left-6 z-30 h-28 w-28 touch-none rounded-full border border-[#f1efea]/25 bg-[#181e2a]/45 shadow-lg pointer-events-auto"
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
        activeId.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0);
      }}
      onPointerCancel={() => {
        activeId.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0);
      }}
    >
      <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-[#f1efea]/20" />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f1efea]/55 bg-[#f1efea]/30 shadow-md transition-transform duration-75"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
};
