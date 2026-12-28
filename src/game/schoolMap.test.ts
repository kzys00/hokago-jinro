import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_HIT_RADIUS, circleIntersectsRect } from './movement';
import {
  COURTYARD_CENTER,
  SCHOOL_COLLIDERS,
  SCHOOL_ROOMS,
  SCHOOL_VISION_SEGMENTS,
  SCHOOL_WAYPOINTS,
  SCHOOL_WORLD_H,
  SCHOOL_WORLD_W,
  getCourtyardSpawns,
  getRoomAt,
} from './schoolMap';
import { buildNavGrid, findPathAStar } from './pathfinding';
import { computeVisibilityPolygon, hasLineOfSight, isTargetVisible } from './visibility';

test('flagship campus is at least 3x larger than lobby room and contains 10+ rooms', () => {
  const lobbyArea = 1480 * 920;
  const schoolArea = SCHOOL_WORLD_W * SCHOOL_WORLD_H;
  assert.ok(schoolArea >= lobbyArea * 3, `expected >=3x lobby area, got ${schoolArea / lobbyArea}`);
  assert.ok(SCHOOL_ROOMS.length >= 14);
});

test('getRoomAt resolves every room center accurately', () => {
  for (const room of SCHOOL_ROOMS) {
    const found = getRoomAt(room.x + room.w / 2, room.y + room.h / 2);
    assert.equal(found.id, room.id, `center of ${room.id} should resolve to itself`);
  }
});

test('all 20 courtyard spawn points are strictly collision-free', () => {
  const spawns = getCourtyardSpawns(20);
  assert.equal(spawns.length, 20);
  for (const sp of spawns) {
    for (const c of SCHOOL_COLLIDERS) {
      assert.equal(
        circleIntersectsRect(sp.x, sp.y, PLAYER_HIT_RADIUS, c),
        false,
        `spawn (${sp.x},${sp.y}) collides with ${c.id}`
      );
    }
  }
});

test('A* connects courtyard center to every curated room waypoint cleanly', () => {
  const grid = buildNavGrid(SCHOOL_COLLIDERS, 40, SCHOOL_WORLD_W, SCHOOL_WORLD_H, PLAYER_HIT_RADIUS + 2);
  const start = getCourtyardSpawns(1)[0];

  for (const wp of SCHOOL_WAYPOINTS) {
    const path = findPathAStar(grid, start.x, start.y, wp.x, wp.y);
    assert.ok(path.length > 0, `A* failed to reach waypoint ${wp.id} in ${wp.roomId}`);
    const last = path[path.length - 1];
    assert.ok(
      Math.hypot(last.x - wp.x, last.y - wp.y) < 90,
      `A* ended too far from ${wp.id}: (${last.x},${last.y}) vs (${wp.x},${wp.y})`
    );
  }
});

test('2D raycast vision blocks sight through walls and allows sight through doorways', () => {
  // Solid wall between 2年A組 (x=520, y=350) and 職員室 (x=1520, y=350)
  assert.equal(
    hasLineOfSight(520, 350, 1520, 350, SCHOOL_VISION_SEGMENTS),
    false,
    'divider wall must block vision between 2年A組 and 職員室'
  );

  // Open doorway straight south out of 2年A組 (x=520, y=460 -> y=670)
  assert.equal(
    hasLineOfSight(520, 460, 520, 670, SCHOOL_VISION_SEGMENTS),
    true,
    'open doorway must allow clear line of sight'
  );

  // Visibility polygon stays closed, ordered, and within sight radius
  const poly = computeVisibilityPolygon(COURTYARD_CENTER.x, COURTYARD_CENTER.y, 400, SCHOOL_VISION_SEGMENTS);
  assert.ok(poly.length >= 48);
  for (const pt of poly) {
    assert.ok(Math.hypot(pt.x - COURTYARD_CENTER.x, pt.y - COURTYARD_CENTER.y) <= 401);
  }

  // Tall library bookshelf blocks direct horizontal vision
  assert.equal(
    isTargetVisible(120, 880, 400, 880, 400, SCHOOL_VISION_SEGMENTS),
    false,
    'library bookshelf must block sight across aisle'
  );
});
