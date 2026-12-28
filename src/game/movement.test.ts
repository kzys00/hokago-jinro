import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MOVE_SPEED,
  KinematicState,
  LOBBY_COLLIDERS,
  LOBBY_DESKS,
  LOBBY_ROOM_BOUNDS,
  PLAYER_HIT_RADIUS,
  circleIntersectsRect,
  normalizeMoveInput,
  stepMovement,
} from './movement';

function baseState(x = 740, y = 540): KinematicState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 1,
    moving: false,
    speedRatio: 0,
    walkPhase: 0,
  };
}

test('normalizeMoveInput applies deadzone and prevents diagonal speed boost', () => {
  assert.deepEqual(normalizeMoveInput(0.05, -0.04, 0.12), { x: 0, y: 0 });
  const diag = normalizeMoveInput(1, 1);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);
  const half = normalizeMoveInput(0.56, 0, 0.12);
  assert.ok(half.x > 0.45 && half.x < 0.55);
  assert.equal(half.y, 0);
});

test('stepMovement accelerates smoothly, clamps dt, and stays within room bounds', () => {
  let st = baseState(LOBBY_ROOM_BOUNDS.minX + 5, 540);
  // Large rawDt must clamp safely to 0.05s
  st = stepMovement(st, { x: -1, y: 0 }, 2.5);
  assert.ok(st.x >= LOBBY_ROOM_BOUNDS.minX, 'clamped inside left wall');
  assert.equal(st.facing, -1);

  // Move right across open center for 0.6s and verify speed reaches near max
  let center = baseState(500, 540);
  for (let i = 0; i < 36; i++) {
    center = stepMovement(center, { x: 1, y: 0 }, 1 / 60);
  }
  assert.ok(center.vx > BASE_MOVE_SPEED * 0.96);
  assert.equal(center.moving, true);

  // Release input and verify silky braking to exact zero
  for (let i = 0; i < 40; i++) {
    center = stepMovement(center, { x: 0, y: 0 }, 1 / 60);
  }
  assert.equal(center.vx, 0);
  assert.equal(center.vy, 0);
  assert.equal(center.moving, false);
});

test('stepMovement slides cleanly along classroom desk colliders instead of passing through', () => {
  const desk = LOBBY_DESKS[0];
  const collider = LOBBY_COLLIDERS.find((c) => c.id === desk.id)!;
  let st = baseState(collider.x + collider.w + PLAYER_HIT_RADIUS + 20, collider.y + collider.h / 2);

  // Push diagonally left-up into the right edge of the desk
  for (let i = 0; i < 30; i++) {
    st = stepMovement(st, { x: -1, y: -0.7 }, 1 / 60);
    assert.equal(
      circleIntersectsRect(st.x, st.y, PLAYER_HIT_RADIUS - 0.5, collider),
      false,
      'must never penetrate desk collider'
    );
  }

  // Should have slid upward cleanly along the desk side
  assert.ok(st.y < collider.y + collider.h / 2 - 20);
});
