import { CarryVisualId, MapId, PlayerAppearance, TaskEngineTag } from '../types';

export type TaskSfxName =
  | 'snap'
  | 'drop'
  | 'tick'
  | 'scrub'
  | 'tone'
  | 'pickup'
  | 'complete'
  | 'error'
  | 'tap'
  | 'toss'
  | 'swipe'
  | 'beep_ok'
  | 'water'
  | 'latch'
  | 'rumble'
  | 'click_lock'
  | 'rotate'
  | 'scale_note'
  | 'can_drop'
  | 'pin_pop'
  | 'wave_ping'
  | 'paper_rip'
  | 'piano_note'
  | 'barcode_beep'
  | 'warn_alarm';

export interface TaskMountContext {
  taskId: string;
  mapId: MapId;
  stage: 'main' | 'pickup' | 'deliver';
  difficulty: 1 | 2 | 3;
  carryVisual?: CarryVisualId;
  label?: string;
  playerName?: string;
  playerAppearance?: PlayerAppearance;
}

export interface TaskCallbacks {
  onStep: (cur: number, total: number) => void;
  onComplete: () => void;
  onCancel: () => void;
  playSfx: (name: TaskSfxName, param?: number) => void;
}

export type TaskMountFn = (
  container: HTMLElement,
  ctx: TaskMountContext,
  callbacks: TaskCallbacks
) => () => void;

export interface DprCanvasSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  getSize: () => { width: number; height: number; dpr: number };
  dispose: () => void;
}

export const ENGINE_COLORS = {
  plaster: '#E6DFD3',
  plasterShade: '#CFC6B8',
  wood: '#9E7B5B',
  woodLight: '#B79573',
  woodDark: '#73573E',
  board: '#283B33',
  boardDeep: '#1E2D27',
  yellow: '#F5CE52',
  sage: '#6BA38D',
  terra: '#D4655A',
  blue: '#5B82A6',
  ink: '#262E3D',
  cream: '#F7F2E7',
} as const;

/** Creates a crisp devicePixelRatio-scaled Canvas with touch-action: none and ResizeObserver. */
export function createDprCanvasSurface(
  container: HTMLElement,
  onResize?: (width: number, height: number) => void,
  minHeight = 320
): DprCanvasSurface {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.minHeight = `${minHeight}px`;
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  canvas.setAttribute('data-testid', 'task-engine-canvas');

  container.innerHTML = '';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for task engine');
  }

  let width = Math.max(320, container.clientWidth || 560);
  let height = Math.max(minHeight, container.clientHeight || 360);
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const syncSize = () => {
    const rect = container.getBoundingClientRect();
    width = Math.max(280, Math.round(rect.width || container.clientWidth || 560));
    height = Math.max(minHeight, Math.round(rect.height || container.clientHeight || 360));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(width * dpr);
    const nextH = Math.round(height * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      onResize?.(width, height);
    }
  };

  syncSize();
  const obs = new ResizeObserver(syncSize);
  obs.observe(container);

  return {
    canvas,
    ctx,
    getSize: () => ({ width, height, dpr }),
    dispose: () => {
      obs.disconnect();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    },
  };
}

/** Converts a PointerEvent client position into local canvas CSS pixel coordinates. */
export function pointerPosInCanvas(canvas: HTMLCanvasElement, e: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
  };
}

/** Binds unified Pointer Events with setPointerCapture and clean teardown. */
export function bindCapturedPointer(
  canvas: HTMLCanvasElement,
  handlers: {
    onDown: (x: number, y: number, e: PointerEvent) => void;
    onMove: (x: number, y: number, e: PointerEvent) => void;
    onUp: (x: number, y: number, e: PointerEvent) => void;
  }
): () => void {
  const handleDown = (e: PointerEvent) => {
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer
    }
    const pos = pointerPosInCanvas(canvas, e);
    handlers.onDown(pos.x, pos.y, e);
  };
  const handleMove = (e: PointerEvent) => {
    const pos = pointerPosInCanvas(canvas, e);
    handlers.onMove(pos.x, pos.y, e);
  };
  const handleUp = (e: PointerEvent) => {
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // noop
    }
    const pos = pointerPosInCanvas(canvas, e);
    handlers.onUp(pos.x, pos.y, e);
  };

  canvas.addEventListener('pointerdown', handleDown);
  canvas.addEventListener('pointermove', handleMove);
  canvas.addEventListener('pointerup', handleUp);
  canvas.addEventListener('pointercancel', handleUp);

  return () => {
    canvas.removeEventListener('pointerdown', handleDown);
    canvas.removeEventListener('pointermove', handleMove);
    canvas.removeEventListener('pointerup', handleUp);
    canvas.removeEventListener('pointercancel', handleUp);
  };
}

/** Draws a crisp subtle background wood/plaster task tray header guide. */
export function drawTaskTrayBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  variant: 'board' | 'wood' | 'plaster' = 'wood'
) {
  if (variant === 'board') {
    ctx.fillStyle = ENGINE_COLORS.board;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(241, 239, 234, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 24; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    return;
  }

  if (variant === 'plaster') {
    ctx.fillStyle = ENGINE_COLORS.plaster;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = ENGINE_COLORS.plasterShade;
    ctx.fillRect(0, h - 42, w, 42);
    ctx.strokeStyle = ENGINE_COLORS.woodDark;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    return;
  }

  ctx.fillStyle = ENGINE_COLORS.wood;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(115, 87, 62, 0.25)';
  ctx.lineWidth = 2;
  for (let y = 18; y < h; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = ENGINE_COLORS.woodDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
}

export interface EngineRegistryMeta {
  tag: TaskEngineTag;
  label: string;
  description: string;
  mount: TaskMountFn;
}
