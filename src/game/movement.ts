export interface RectCollider {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface MovementVector {
  x: number;
  y: number;
}

export interface KinematicState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // -1 left, +1 right
  moving: boolean;
  speedRatio: number; // 0..1 for animation blending
  walkPhase: number;
}

export const WORLD_W = 1480;
export const WORLD_H = 920;
export const WALL_LEFT = 110;
export const WALL_RIGHT = 1370;
export const WALL_TOP = 88;
export const WALL_FRONT_H = 198;
export const FLOOR_TOP = WALL_TOP + WALL_FRONT_H;
export const FLOOR_BOTTOM = 845;
export const WALL_CAP = 26;

export const BOARD_X = 435;
export const BOARD_Y = WALL_TOP + 42;
export const BOARD_W = 610;
export const BOARD_H = 136;

export interface DeskSpec extends RectCollider {
  hasBook?: boolean;
  bookColor?: string;
}

/** Shared source of truth for classroom perimeter desks (rendered & collided identically). */
export const LOBBY_DESKS: DeskSpec[] = [
  { id: 'desk_l1', x: 175, y: 405, w: 96, h: 48, hasBook: true, bookColor: '#5B82A6' },
  { id: 'desk_l2', x: 175, y: 525, w: 96, h: 48 },
  { id: 'desk_l3', x: 175, y: 645, w: 96, h: 48, hasBook: true, bookColor: '#D4655A' },
  { id: 'desk_r1', x: 1205, y: 405, w: 96, h: 48 },
  { id: 'desk_r2', x: 1205, y: 525, w: 96, h: 48, hasBook: true, bookColor: '#6BA38D' },
  { id: 'desk_r3', x: 1205, y: 645, w: 96, h: 48 },
  { id: 'desk_b1', x: 255, y: 745, w: 96, h: 48 },
  { id: 'desk_b2', x: 425, y: 745, w: 96, h: 48, hasBook: true, bookColor: '#E5B94E' },
  { id: 'desk_b3', x: 960, y: 745, w: 96, h: 48 },
  { id: 'desk_b4', x: 1130, y: 745, w: 96, h: 48 },
];

export const LOBBY_PODIUM_COLLIDER: RectCollider = {
  id: 'podium',
  x: WORLD_W / 2 - 64,
  y: FLOOR_TOP + 22,
  w: 128,
  h: 42,
};

export const LOBBY_COLLIDERS: RectCollider[] = [
  LOBBY_PODIUM_COLLIDER,
  ...LOBBY_DESKS.map((d) => ({
    id: d.id,
    x: d.x + 2,
    y: d.y + 8,
    w: d.w - 4,
    h: d.h - 10,
  })),
];

export const LOBBY_ROOM_BOUNDS: RoomBounds = {
  minX: WALL_LEFT + 34,
  maxX: WALL_RIGHT - 48,
  minY: FLOOR_TOP + 34,
  maxY: FLOOR_BOTTOM - 14,
};

export const PLAYER_HIT_RADIUS = 16;
export const BASE_MOVE_SPEED = 248; // px/s
const ACCEL_RATE = 16.5; // crisp startup
const DECEL_RATE = 19.0; // silky brake, zero ice-skating

/** Normalizes input vector while preserving analog joystick magnitude up to 1.0. */
export function normalizeMoveInput(rawX: number, rawY: number, deadzone = 0.12): MovementVector {
  const len = Math.hypot(rawX, rawY);
  if (len <= deadzone) return { x: 0, y: 0 };
  const clamped = Math.min(1, (len - deadzone) / (1 - deadzone));
  return {
    x: (rawX / len) * clamped,
    y: (rawY / len) * clamped,
  };
}

/** Tests whether a player footprint circle overlaps an axis-aligned desk/wall rect. */
export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: RectCollider
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

/** Smoothly pushes a circle out of a rect if slightly overlapping (e.g. spawn adjustment). */
function resolveCircleOutOfRect(
  cx: number,
  cy: number,
  radius: number,
  rect: RectCollider
): { x: number; y: number } {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return { x: cx, y: cy };

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist + 0.25;
    return {
      x: cx + (dx / dist) * push,
      y: cy + (dy / dist) * push,
    };
  }

  // Inside rect center fallback: push toward nearest edge
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const minEdge = Math.min(left, right, top, bottom);
  if (minEdge === left) return { x: rect.x - radius - 0.5, y: cy };
  if (minEdge === right) return { x: rect.x + rect.w + radius + 0.5, y: cy };
  if (minEdge === top) return { x: cx, y: rect.y - radius - 0.5 };
  return { x: cx, y: rect.y + rect.h + radius + 0.5 };
}

/**
 * Advances player physics with clamped delta time, smooth acceleration/deceleration,
 * normalized diagonal speed, room-bounds clamping, and effortless corner-sliding collisions.
 */
export function stepMovement(
  state: KinematicState,
  rawInput: MovementVector,
  rawDt: number,
  bounds: RoomBounds = LOBBY_ROOM_BOUNDS,
  colliders: RectCollider[] = LOBBY_COLLIDERS,
  maxSpeed: number = BASE_MOVE_SPEED,
  radius: number = PLAYER_HIT_RADIUS
): KinematicState {
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
  const input = normalizeMoveInput(rawInput.x, rawInput.y);

  const targetVx = input.x * maxSpeed;
  const targetVy = input.y * maxSpeed;
  const rate = input.x !== 0 || input.y !== 0 ? ACCEL_RATE : DECEL_RATE;
  const blend = 1 - Math.exp(-rate * dt);

  let vx = state.vx + (targetVx - state.vx) * blend;
  let vy = state.vy + (targetVy - state.vy) * blend;

  // Snap tiny residual velocity to exact zero so idle triggers cleanly
  if (Math.hypot(vx, vy) < 3.5 && input.x === 0 && input.y === 0) {
    vx = 0;
    vy = 0;
  }

  let nextX = state.x;
  let nextY = state.y;

  // Axis-separated movement for butter-smooth desk & wall corner sliding
  const tryX = Math.max(bounds.minX, Math.min(bounds.maxX, nextX + vx * dt));
  if (!colliders.some((c) => circleIntersectsRect(tryX, nextY, radius, c))) {
    nextX = tryX;
  } else {
    vx = 0;
  }

  const tryY = Math.max(bounds.minY, Math.min(bounds.maxY, nextY + vy * dt));
  if (!colliders.some((c) => circleIntersectsRect(nextX, tryY, radius, c))) {
    nextY = tryY;
  } else {
    vy = 0;
  }

  // Soft depenetration safety pass
  for (const c of colliders) {
    if (circleIntersectsRect(nextX, nextY, radius, c)) {
      const pushed = resolveCircleOutOfRect(nextX, nextY, radius, c);
      nextX = Math.max(bounds.minX, Math.min(bounds.maxX, pushed.x));
      nextY = Math.max(bounds.minY, Math.min(bounds.maxY, pushed.y));
    }
  }

  const speed = Math.hypot(vx, vy);
  const speedRatio = Math.min(1, speed / maxSpeed);
  const moving = speedRatio > 0.06;

  let facing = state.facing;
  if (Math.abs(input.x) > 0.08) facing = input.x < 0 ? -1 : 1;
  else if (Math.abs(vx) > 20) facing = vx < 0 ? -1 : 1;

  const walkPhase = moving ? state.walkPhase + dt * (5.2 + speedRatio * 7.8) : state.walkPhase;

  return {
    x: nextX,
    y: nextY,
    vx,
    vy,
    facing,
    moving,
    speedRatio,
    walkPhase,
  };
}
