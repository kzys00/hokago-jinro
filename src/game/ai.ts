import { AABB, MapDefinition, Waypoint } from './types';

export const DEFAULT_EMERGENCY_RADIUS = 0.72;
export const EMERGENCY_INTERACT_RADIUS = 2.75;
export const ACTOR_RADIUS = 0.42;

/** Returns the formal solid AABB collider for the emergency meeting pedestal. */
export function getEmergencyCollider(map: MapDefinition): AABB {
  const r = map.emergencyRadius ?? DEFAULT_EMERGENCY_RADIUS;
  return {
    minX: map.emergencyButton.x - r,
    maxX: map.emergencyButton.x + r,
    minZ: map.emergencyButton.z - r,
    maxZ: map.emergencyButton.z + r,
    solidCamera: false,
  };
}

/** Single source of truth for player, CPU, and debug visualization colliders. */
export function getMapAllColliders(
  map: MapDefinition,
  lockedDoorIds: Iterable<string> = []
): AABB[] {
  const locked = new Set(lockedDoorIds);
  const doorAABBs: AABB[] = map.doors
    .filter((d) => locked.has(d.id))
    .map((d) => ({
      minX: d.x - (d.axis === 'x' ? d.width / 2 : d.depth / 2),
      maxX: d.x + (d.axis === 'x' ? d.width / 2 : d.depth / 2),
      minZ: d.z - (d.axis === 'x' ? d.depth / 2 : d.width / 2),
      maxZ: d.z + (d.axis === 'x' ? d.depth / 2 : d.width / 2),
      solidCamera: true,
    }));
  return [...map.walls, ...map.props, getEmergencyCollider(map), ...doorAABBs];
}

export function isPointInsideAABB(x: number, z: number, box: AABB, margin = 0): boolean {
  return (
    x >= box.minX - margin &&
    x <= box.maxX + margin &&
    z >= box.minZ - margin &&
    z <= box.maxZ + margin
  );
}

/** Shortest signed angle delta from `from` to `to` in [-PI, PI]. */
export function wrapAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function lerpAngle(from: number, to: number, t: number): number {
  return from + wrapAngleDelta(from, to) * Math.max(0, Math.min(1, t));
}

export function findNearestWaypoint(waypoints: Waypoint[], x: number, z: number): Waypoint {
  let best = waypoints[0];
  let bestDist = Infinity;
  for (const wp of waypoints) {
    const d = Math.hypot(wp.x - x, wp.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = wp;
    }
  }
  return best;
}

/** Breadth-first shortest path over the waypoint graph returning ordered waypoint IDs. */
export function findShortestPath(
  waypoints: Waypoint[],
  startId: string,
  goalId: string
): string[] {
  if (startId === goalId) return [startId];
  const byId = new Map<string, Waypoint>(waypoints.map((w) => [w.id, w]));
  if (!byId.has(startId) || !byId.has(goalId)) return [];

  const queue: string[] = [startId];
  const visited = new Set<string>([startId]);
  const parent = new Map<string, string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === goalId) break;
    const node = byId.get(cur);
    if (!node) continue;
    for (const nextId of node.neighbors) {
      if (!visited.has(nextId) && byId.has(nextId)) {
        visited.add(nextId);
        parent.set(nextId, cur);
        queue.push(nextId);
      }
    }
  }

  if (!visited.has(goalId)) return [];
  const path: string[] = [];
  let cursor: string | undefined = goalId;
  while (cursor !== undefined) {
    path.push(cursor);
    if (cursor === startId) break;
    cursor = parent.get(cursor);
  }
  return path.reverse();
}

export interface BotMotionState {
  path: string[];
  laneOffset: number;
  vx: number;
  vz: number;
  speed: number;
  pauseTimer: number;
  lookBaseYaw: number;
  lookPhase: number;
  stuckTimer: number;
  lastProgressX: number;
  lastProgressZ: number;
}

export function createBotMotionState(botId: string, x: number, z: number): BotMotionState {
  const hash = Math.abs(botId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));
  // Spread bots across parallel lanes (±0.55m .. ±0.92m) so they never queue single-file
  const sign = hash % 2 === 0 ? 1 : -1;
  const mag = 0.55 + ((hash % 4) * 0.12);
  return {
    path: [],
    laneOffset: sign * mag,
    vx: 0,
    vz: 0,
    speed: 0,
    pauseTimer: (hash % 3) * 0.35,
    lookBaseYaw: 0,
    lookPhase: hash * 0.7,
    stuckTimer: 0,
    lastProgressX: x,
    lastProgressZ: z,
  };
}

function resolveCircleAABBLocal(
  x: number,
  z: number,
  radius: number,
  box: AABB
): { x: number; z: number; collided: boolean } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return { x, z, collided: false };
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    return { x: x + (dx / dist) * overlap, z: z + (dz / dist) * overlap, collided: true };
  }
  const left = Math.abs(x - box.minX);
  const right = Math.abs(box.maxX - x);
  const top = Math.abs(z - box.minZ);
  const bottom = Math.abs(box.maxZ - z);
  const minPen = Math.min(left, right, top, bottom);
  if (minPen === left) return { x: box.minX - radius, z, collided: true };
  if (minPen === right) return { x: box.maxX + radius, z, collided: true };
  if (minPen === top) return { x, z: box.minZ - radius, collided: true };
  return { x, z: box.maxZ + radius, collided: true };
}

function applySlidingCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: AABB[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number } {
  let nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let nz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));
  for (let pass = 0; pass < 3; pass++) {
    for (const box of colliders) {
      const r = resolveCircleAABBLocal(nx, nz, radius, box);
      if (r.collided) {
        nx = r.x;
        nz = r.z;
      }
    }
  }
  return {
    x: Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, nx)),
    z: Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, nz)),
  };
}

/**
 * Computes one smooth steering tick for an AI NPC:
 * - BFS shortest-path navigation
 * - Parallel lane offset to avoid single-file queues
 * - Ease-in/out acceleration & corner-cutting waypoint advance
 * - Separation force around nearby actors
 * - Sliding wall & emergency button collision avoidance
 * - 1.2s stuck detection & nearest-safe-waypoint recovery
 * - Gentle look-around pauses at destinations
 */
export function stepBotSteering(params: {
  bot: { id: string; x: number; z: number; yaw: number };
  motion: BotMotionState;
  map: MapDefinition;
  colliders: AABB[];
  otherActors: Array<{ id: string; x: number; z: number }>;
  dt: number;
  rng?: () => number;
  maxSpeed?: number;
}): { x: number; z: number; yaw: number; moving: boolean; arrivedGoal: boolean } {
  const { bot, motion, map, colliders, otherActors, dt } = params;
  const rng = params.rng ?? Math.random;
  const maxSpeed = params.maxSpeed ?? 5.15;
  const wpById = new Map<string, Waypoint>(map.waypoints.map((w) => [w.id, w]));

  // Natural look-around pause when arriving at a room or task spot
  if (motion.pauseTimer > 0) {
    motion.pauseTimer = Math.max(0, motion.pauseTimer - dt);
    motion.vx *= Math.exp(-8 * dt);
    motion.vz *= Math.exp(-8 * dt);
    motion.speed = Math.hypot(motion.vx, motion.vz);
    motion.lookPhase += dt * 1.6;
    const lookYaw = motion.lookBaseYaw + Math.sin(motion.lookPhase) * 0.42;
    return {
      x: bot.x,
      z: bot.z,
      yaw: lerpAngle(bot.yaw, lookYaw, 1 - Math.exp(-5 * dt)),
      moving: false,
      arrivedGoal: false,
    };
  }

  // Ensure a valid BFS path exists
  const pickNewPath = (avoidId?: string) => {
    const startWp = findNearestWaypoint(map.waypoints, bot.x, bot.z);
    const pool = map.waypoints.filter((w) => w.id !== startWp.id && w.id !== avoidId);
    const goal = pool.length > 0 ? pool[Math.floor(rng() * pool.length)] : startWp;
    const path = findShortestPath(map.waypoints, startWp.id, goal.id);
    // Drop the starting waypoint if we're already right beside it
    if (path.length > 1 && Math.hypot(startWp.x - bot.x, startWp.z - bot.z) < 2.1) {
      path.shift();
    }
    motion.path = path;
  };

  if (motion.path.length === 0) {
    pickNewPath();
  }

  let currentWp = wpById.get(motion.path[0]);
  if (!currentWp) {
    pickNewPath();
    currentWp = wpById.get(motion.path[0]) ?? map.waypoints[0];
  }

  // Smooth corner-cutting arrival radius (1.4m for intermediate corners, 1.15m for final destination)
  const isFinal = motion.path.length <= 1;
  const distToRawWp = Math.hypot(currentWp.x - bot.x, currentWp.z - bot.z);
  const arriveRadius = isFinal ? 1.15 : 1.48;
  let arrivedGoal = false;

  if (distToRawWp < arriveRadius) {
    motion.path.shift();
    if (motion.path.length === 0) {
      arrivedGoal = true;
      motion.pauseTimer = 0.8 + rng() * 1.4;
      motion.lookBaseYaw = bot.yaw;
      pickNewPath(currentWp.id);
      return {
        x: bot.x,
        z: bot.z,
        yaw: bot.yaw,
        moving: false,
        arrivedGoal: true,
      };
    }
    currentWp = wpById.get(motion.path[0]) ?? currentWp;
  }

  // Perpendicular lane offset so bots naturally pass each other side-by-side
  const rawDx = currentWp.x - bot.x;
  const rawDz = currentWp.z - bot.z;
  const rawDist = Math.hypot(rawDx, rawDz) || 1;
  const perpX = -rawDz / rawDist;
  const perpZ = rawDx / rawDist;
  // Fade lane offset cleanly near doorway / final node so bots center cleanly through openings
  const laneFade = Math.max(0, Math.min(1, (rawDist - 1.8) / 3.2)) * (isFinal ? 0.35 : 0.72);
  const goalX = currentWp.x + perpX * motion.laneOffset * laneFade;
  const goalZ = currentWp.z + perpZ * motion.laneOffset * laneFade;

  let dirX = goalX - bot.x;
  let dirZ = goalZ - bot.z;
  const goalDist = Math.hypot(dirX, dirZ) || 1;
  dirX /= goalDist;
  dirZ /= goalDist;

  // Separation repulsion from nearby actors + gentle slowdown when passing closely
  let sepX = 0;
  let sepZ = 0;
  let crowdSlowdown = 1.0;
  for (const other of otherActors) {
    if (other.id === bot.id) continue;
    const odx = bot.x - other.x;
    const odz = bot.z - other.z;
    const od = Math.hypot(odx, odz);
    if (od > 0.001 && od < 1.95) {
      const weight = (1.95 - od) / 1.95;
      sepX += (odx / od) * weight * 1.45;
      sepZ += (odz / od) * weight * 1.45;
      if (od < 1.25) crowdSlowdown = Math.min(crowdSlowdown, 0.7);
    }
  }

  // Gentle repulsion away from emergency pedestal center so bots curve smoothly around it
  const emDx = bot.x - map.emergencyButton.x;
  const emDz = bot.z - map.emergencyButton.z;
  const emDist = Math.hypot(emDx, emDz);
  const emSafe = (map.emergencyRadius ?? DEFAULT_EMERGENCY_RADIUS) + 1.05;
  if (emDist > 0.001 && emDist < emSafe) {
    const push = (emSafe - emDist) / emSafe;
    sepX += (emDx / emDist) * push * 2.2;
    sepZ += (emDz / emDist) * push * 2.2;
  }

  let steerX = dirX + sepX;
  let steerZ = dirZ + sepZ;
  const steerMag = Math.hypot(steerX, steerZ) || 1;
  steerX /= steerMag;
  steerZ /= steerMag;

  // Ease-out deceleration approaching final destination
  const distFactor = isFinal ? Math.max(0.32, Math.min(1, goalDist / 3.0)) : 1.0;
  const desiredSpeed = maxSpeed * distFactor * crowdSlowdown;
  const desiredVx = steerX * desiredSpeed;
  const desiredVz = steerZ * desiredSpeed;

  // Smooth acceleration / inertia
  const accelBlend = 1 - Math.exp(-5.5 * dt);
  motion.vx += (desiredVx - motion.vx) * accelBlend;
  motion.vz += (desiredVz - motion.vz) * accelBlend;
  motion.speed = Math.hypot(motion.vx, motion.vz);

  const rawNextX = bot.x + motion.vx * dt;
  const rawNextZ = bot.z + motion.vz * dt;
  const resolved = applySlidingCollisions(rawNextX, rawNextZ, ACTOR_RADIUS, colliders, map.bounds);

  // Stuck detection (1.2s without meaningful progress -> re-path from nearest safe waypoint!)
  const movedSinceCheck = Math.hypot(resolved.x - motion.lastProgressX, resolved.z - motion.lastProgressZ);
  if (movedSinceCheck > 0.35) {
    motion.stuckTimer = 0;
    motion.lastProgressX = resolved.x;
    motion.lastProgressZ = resolved.z;
  } else {
    motion.stuckTimer += dt;
    if (motion.stuckTimer >= 1.2) {
      motion.stuckTimer = 0;
      motion.lastProgressX = resolved.x;
      motion.lastProgressZ = resolved.z;
      motion.laneOffset = -motion.laneOffset;
      const safe = findNearestWaypoint(map.waypoints, resolved.x, resolved.z);
      pickNewPath(safe.id === motion.path[0] ? motion.path[0] : undefined);
    }
  }

  const targetYaw =
    motion.speed > 0.25 ? Math.atan2(motion.vx, motion.vz) : Math.atan2(dirX, dirZ);
  const nextYaw = lerpAngle(bot.yaw, targetYaw, 1 - Math.exp(-7.5 * dt));

  return {
    x: resolved.x,
    z: resolved.z,
    yaw: nextYaw,
    moving: motion.speed > 0.22,
    arrivedGoal,
  };
}
