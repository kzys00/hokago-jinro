import {
  AABB,
  AssignedTask,
  CpuDifficulty,
  GameModeId,
  LobbyRules,
  MapId,
  PhotoEvidence,
  PlayerAppearance,
  PlayerState,
  RoleCounts,
  RoleId,
  TaskDifficulty,
  WitnessEvent,
} from './types';
import { MAPS, getCarryTasksForMap } from './maps';

// Excludes confusing characters: 0, O, 1, I
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_PREFIX = 'schoolwolf-v1-';

// ===== Game Feel & Movement Physics Constants (Part 1) =====
export const MAX_SIM_DT = 0.05;
export const MIN_SIM_DT = 0.001;
/** 1 - exp(-19.2 * 0.12) ≈ 0.90 → reaches 90% speed in ~0.12s */
export const MOVE_ACCEL_RATE = 19.2;
/** 1 - exp(-14.4 * 0.16) ≈ 0.90 → drops 90% speed in ~0.16s */
export const MOVE_DECEL_RATE = 14.4;
export const JOYSTICK_DEADZONE = 0.12;
export const CAM_PULL_IN_RATE = 22.0;
export const CAM_PULL_OUT_RATE = 5.5;

export function clampDeltaTime(rawDt: number): number {
  if (!Number.isFinite(rawDt)) return 1 / 60;
  return Math.min(Math.max(rawDt, MIN_SIM_DT), MAX_SIM_DT);
}

export function expDampAlpha(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function expDamp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * expDampAlpha(rate, dt);
}

/**
 * Radial deadzone with smooth linear remapping from [deadzone..1] -> [0..1]
 * so small thumb jitter produces zero movement and crossing the threshold has zero pop.
 */
export function applyJoystickDeadzone(
  x: number,
  y: number,
  deadzone = JOYSTICK_DEADZONE
): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  const clampedMag = Math.min(1, mag);
  const rescaled = (clampedMag - deadzone) / Math.max(1e-6, 1 - deadzone);
  const s = rescaled / mag;
  return { x: x * s, y: y * s };
}

/**
 * Normalize 2D input so diagonal WASD/Arrow keys never move faster than cardinal keys,
 * while preserving analog magnitude below 1.0 for touch joysticks.
 */
export function normalizeMoveInput(ix: number, iy: number): { x: number; y: number; mag: number } {
  const mag = Math.hypot(ix, iy);
  if (mag < 1e-4) return { x: 0, y: 0, mag: 0 };
  if (mag > 1) {
    return { x: ix / mag, y: iy / mag, mag: 1 };
  }
  return { x: ix, y: iy, mag };
}

/**
 * Frame-rate independent exponential inertia for character horizontal velocity.
 * Accelerates briskly (~0.12s rise) and decelerates smoothly (~0.16s stop).
 */
export function stepVelocityInertia(
  vx: number,
  vz: number,
  dirX: number,
  dirZ: number,
  maxSpeed: number,
  dt: number,
  accelRate = MOVE_ACCEL_RATE,
  decelRate = MOVE_DECEL_RATE
): { vx: number; vz: number; speed: number } {
  const inputMag = Math.hypot(dirX, dirZ);
  const targetVx = dirX * maxSpeed;
  const targetVz = dirZ * maxSpeed;
  const rate = inputMag > 0.01 ? accelRate : decelRate;
  const alpha = expDampAlpha(rate, dt);
  let nvx = vx + (targetVx - vx) * alpha;
  let nvz = vz + (targetVz - vz) * alpha;
  if (inputMag <= 0.01 && Math.hypot(nvx, nvz) < 0.02) {
    nvx = 0;
    nvz = 0;
  }
  return { vx: nvx, vz: nvz, speed: Math.hypot(nvx, nvz) };
}

/**
 * Asymmetric third-person camera distance smoothing:
 * pulls in rapidly when approaching walls, eases back out gently when leaving corners.
 */
export function smoothCameraDistanceAsymmetric(
  currentDist: number,
  targetDist: number,
  dt: number,
  pullInRate = CAM_PULL_IN_RATE,
  pullOutRate = CAM_PULL_OUT_RATE
): number {
  const rate = targetDist < currentDist ? pullInRate : pullOutRate;
  return expDamp(currentDist, targetDist, rate, dt);
}

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidRoomCode(raw: string): boolean {
  const code = normalizeRoomCode(raw);
  if (code.length !== 6) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function toPeerId(code: string): string {
  return `${PEER_PREFIX}${normalizeRoomCode(code)}`;
}

export function roleDisplayName(role: RoleId): string {
  switch (role) {
    case 'student':
      return '生徒';
    case 'prankster':
      return 'イタズラ屋';
    case 'seer':
      return '占い師';
    case 'newspaper':
      return '新聞部';
  }
}

export function roleShortDesc(role: RoleId): string {
  switch (role) {
    case 'student':
      return 'タスクを完了し、会議で怪しい人物を見つけよう。';
    case 'prankster':
      return 'いつでも生徒に反省文100枚を書かせられる。サボタージュも活用しよう。';
    case 'seer':
      return '怪しい生徒を調査して、イタズラ屋か判定できる。';
    case 'newspaper':
      return '現場の瞬間を写真に収め、会議で証拠として提出できる。';
  }
}

export function isWolfRole(role?: RoleId): boolean {
  return role === 'prankster';
}

export function eliminationLabel(_modeId?: GameModeId): string {
  return '反省文100枚';
}

export function formatMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function defaultRules(): LobbyRules {
  return {
    mapId: 'classroom',
    modeId: 'festival_realtime',
    maxPlayers: 6,
    taskCount: 4,
    taskDifficulty: 'normal',
    roles: {
      prankster: 1,
      seer: 1,
      newspaper: 1,
    },
  };
}

export interface DifficultyMultiplier {
  id: TaskDifficulty;
  label: string;
  /** Tolerance multiplier (>1 = easier/wider, <1 = stricter/tighter) */
  tolerance: number;
  /** Extra step offset (e.g. -1 Easy, 0 Normal, +1 Hard) */
  stepDelta: number;
  /** Gauge / shake speed multiplier (<1 slower, >1 faster) */
  speed: number;
}

export function getDifficultyMultiplier(diff: TaskDifficulty = 'normal'): DifficultyMultiplier {
  if (diff === 'easy') {
    return { id: 'easy', label: 'Easy', tolerance: 1.38, stepDelta: -1, speed: 0.72 };
  }
  if (diff === 'hard') {
    return { id: 'hard', label: 'Hard', tolerance: 0.72, stepDelta: 1, speed: 1.32 };
  }
  return { id: 'normal', label: 'Normal', tolerance: 1.0, stepDelta: 0, speed: 1.0 };
}

export function getActiveTaskCoord(task: AssignedTask): {
  x: number;
  z: number;
  roomName: string;
  label: string;
  stage: 'pickup' | 'midway' | 'dropoff' | 'single';
} {
  if (task.isCarry) {
    if (task.carryStage === 'midway' && task.midway) {
      return { ...task.midway, stage: 'midway' };
    }
    if (task.carryStage === 'dropoff' && task.dropoff) {
      return { ...task.dropoff, stage: 'dropoff' };
    }
    if (task.pickup) {
      return { ...task.pickup, stage: 'pickup' };
    }
  }
  return { x: task.x, z: task.z, roomName: task.roomName, label: task.title, stage: 'single' };
}

export function getActiveRolesForMode(_modeId?: GameModeId): {
  wolf: 'prankster';
  specials: Array<'seer' | 'newspaper'>;
} {
  return { wolf: 'prankster', specials: ['seer', 'newspaper'] };
}

export function validateRules(rules: LobbyRules): {
  valid: boolean;
  error: string | null;
  studentCount: number;
  wolfCount: number;
  specialCount: number;
} {
  const { wolf, specials } = getActiveRolesForMode(rules.modeId);
  const wolfCount = rules.roles[wolf];
  const specialCount = specials.reduce((acc, k) => acc + rules.roles[k], 0);
  const studentCount = rules.maxPlayers - wolfCount - specialCount;

  if (rules.maxPlayers < 4 || rules.maxPlayers > 20) {
    return { valid: false, error: '参加人数は4〜20人にしてください。', studentCount, wolfCount, specialCount };
  }
  if (wolfCount < 1) {
    return { valid: false, error: `${roleDisplayName(wolf)}は1人以上必要です。`, studentCount, wolfCount, specialCount };
  }
  if (wolfCount * 2 >= rules.maxPlayers) {
    return { valid: false, error: '人狼陣営が多すぎます（過半数未満にしてください）。', studentCount, wolfCount, specialCount };
  }
  if (studentCount < 1) {
    return { valid: false, error: '一般の生徒が少なくとも1人必要です。', studentCount, wolfCount, specialCount };
  }
  if (rules.taskCount < 3 || rules.taskCount > 20) {
    return { valid: false, error: 'タスク数は3〜20個にしてください。', studentCount, wolfCount, specialCount };
  }
  return { valid: true, error: null, studentCount, wolfCount, specialCount };
}

export function clampRoleCount(
  rules: LobbyRules,
  key: keyof RoleCounts,
  nextVal: number
): LobbyRules {
  const maxForWolf = Math.max(1, Math.floor((rules.maxPlayers - 1) / 2));
  const maxForSpecial = Math.max(2, Math.floor(rules.maxPlayers / 4));
  const clamped =
    key === 'prankster'
      ? Math.max(1, Math.min(maxForWolf, nextVal))
      : Math.max(0, Math.min(maxForSpecial, nextVal));
  return {
    ...rules,
    roles: {
      ...rules.roles,
      [key]: clamped,
    },
  };
}

export function assignRoles(
  playerIds: string[],
  rules: LobbyRules,
  rng: () => number = Math.random
): Record<string, RoleId> {
  const { wolf, specials } = getActiveRolesForMode(rules.modeId);
  const pool: RoleId[] = [];
  const wolfCount = Math.min(rules.roles[wolf], Math.max(1, Math.floor((playerIds.length - 1) / 2)));
  for (let i = 0; i < wolfCount; i++) pool.push(wolf);
  for (const s of specials) {
    for (let i = 0; i < rules.roles[s]; i++) {
      if (pool.length < playerIds.length - 1) pool.push(s);
    }
  }
  while (pool.length < playerIds.length) pool.push('student');

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const assigned: Record<string, RoleId> = {};
  playerIds.forEach((id, idx) => {
    assigned[id] = pool[idx];
  });
  return assigned;
}

export function pickTasksForPlayer(
  mapId: MapId,
  count: number,
  rng: () => number = Math.random
): AssignedTask[] {
  const shuffle = <T,>(arr: T[]) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const regulars = shuffle(MAPS[mapId].taskSpots.filter((s) => !s.isCarry));
  const carries = shuffle(getCarryTasksForMap(mapId));
  // Guarantee at least 1–2 carry tasks appear in every player's assignment without duplicates!
  const desiredCarry = Math.min(carries.length, count >= 6 ? 2 : 1);
  const pickedCarry = carries.slice(0, desiredCarry);
  const remainingPool = shuffle([...regulars, ...carries.slice(desiredCarry)]);
  const targetCount = Math.max(1, Math.min(count, pickedCarry.length + remainingPool.length));
  const picked = shuffle([...pickedCarry, ...remainingPool.slice(0, Math.max(0, targetCount - pickedCarry.length))]);

  return picked.map((s) => ({
    spotId: s.id,
    kind: s.kind,
    title: s.title,
    roomName: s.isCarry && s.pickup ? s.pickup.roomName : s.roomName,
    x: s.isCarry && s.pickup ? s.pickup.x : s.x,
    z: s.isCarry && s.pickup ? s.pickup.z : s.z,
    completed: false,
    category: s.category,
    difficulty: s.difficulty ?? 'normal',
    isCarry: s.isCarry,
    carryVisualId: s.carryVisualId,
    carryStage: s.isCarry ? 'pickup' : undefined,
    steps: s.steps,
    pickup: s.pickup,
    midway: s.midway,
    dropoff: s.dropoff,
  }));
}

export function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  box: AABB
): { x: number; z: number; nx: number; nz: number; collided: boolean } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return { x, z, nx: 0, nz: 0, collided: false };

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = radius - dist;
    return {
      x: x + nx * overlap,
      z: z + nz * overlap,
      nx,
      nz,
      collided: true,
    };
  }

  // Center is inside AABB — push out along shallowest axis
  const left = Math.abs(x - box.minX);
  const right = Math.abs(box.maxX - x);
  const top = Math.abs(z - box.minZ);
  const bottom = Math.abs(box.maxZ - z);
  const minPen = Math.min(left, right, top, bottom);
  if (minPen === left) return { x: box.minX - radius, z, nx: -1, nz: 0, collided: true };
  if (minPen === right) return { x: box.maxX + radius, z, nx: 1, nz: 0, collided: true };
  if (minPen === top) return { x, z: box.minZ - radius, nx: 0, nz: -1, collided: true };
  return { x, z: box.maxZ + radius, nx: 0, nz: 1, collided: true };
}

export function moveWithCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: AABB[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number } {
  let nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let nz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));
  for (let pass = 0; pass < 3; pass++) {
    for (const b of colliders) {
      const r = resolveCircleAABB(nx, nz, radius, b);
      if (r.collided) {
        nx = r.x;
        nz = r.z;
      }
    }
  }
  nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, nx));
  nz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, nz));
  return { x: nx, z: nz };
}

/**
 * Push-out sliding collision resolution for smooth velocity-based movement.
 * Projects out only the inward velocity component along each collided wall normal
 * so hitting a wall diagonally preserves tangent sliding speed without snagging.
 */
export function stepSlidingCollision(
  x: number,
  z: number,
  vx: number,
  vz: number,
  dt: number,
  radius: number,
  colliders: AABB[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number; vx: number; vz: number; bumpDist: number } {
  const targetX = x + vx * dt;
  const targetZ = z + vz * dt;
  let px = targetX;
  let pz = targetZ;
  let rvx = vx;
  let rvz = vz;

  for (let pass = 0; pass < 3; pass++) {
    for (const b of colliders) {
      const r = resolveCircleAABB(px, pz, radius, b);
      if (r.collided) {
        px = r.x;
        pz = r.z;
        const vn = rvx * r.nx + rvz * r.nz;
        if (vn < 0) {
          rvx -= vn * r.nx;
          rvz -= vn * r.nz;
        }
      }
    }
  }

  // Clamp world bounds and slide along boundary edges cleanly
  if (px < bounds.minX + radius) {
    px = bounds.minX + radius;
    if (rvx < 0) rvx = 0;
  } else if (px > bounds.maxX - radius) {
    px = bounds.maxX - radius;
    if (rvx > 0) rvx = 0;
  }
  if (pz < bounds.minZ + radius) {
    pz = bounds.minZ + radius;
    if (rvz < 0) rvz = 0;
  } else if (pz > bounds.maxZ - radius) {
    pz = bounds.maxZ - radius;
    if (rvz > 0) rvz = 0;
  }

  return {
    x: px,
    z: pz,
    vx: rvx,
    vz: rvz,
    bumpDist: Math.hypot(px - targetX, pz - targetZ),
  };
}

/** Slab ray-AABB intersection distance in 2D XZ (for smooth third-person camera pull-in). */
export function rayAABBIntersection(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  box: AABB
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ox) * invD;
    let t2 = (box.maxX - ox) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - oz) * invD;
    let t2 = (box.maxZ - oz) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export function checkWinCondition(params: {
  players: Array<{ alive: boolean; role?: RoleId }>;
  taskDone: number;
  taskTotal: number;
  sabotageFailed?: boolean;
}): { winner: 'students' | 'wolves'; reason: string } | null {
  if (params.sabotageFailed) {
    return { winner: 'wolves', reason: '非常ベル・放送ジャックの制限時間を超過しました！' };
  }
  const aliveWolves = params.players.filter((p) => p.alive && isWolfRole(p.role)).length;
  const aliveStudents = params.players.filter((p) => p.alive && !isWolfRole(p.role)).length;

  if (aliveWolves === 0) {
    return { winner: 'students', reason: 'イタズラ屋を全員見つけ出しました！' };
  }
  if (params.taskTotal > 0 && params.taskDone >= params.taskTotal) {
    return { winner: 'students', reason: '学校中のタスクをすべて完了しました！' };
  }
  if (aliveWolves >= aliveStudents) {
    return { winner: 'wolves', reason: '人狼陣営が生徒陣営の過半数に達しました。' };
  }
  return null;
}

export function tallyVotes(votes: Record<string, string>): {
  ejectedId: string | null;
  tie: boolean;
  counts: Record<string, number>;
} {
  const counts: Record<string, number> = {};
  for (const target of Object.values(votes)) {
    counts[target] = (counts[target] || 0) + 1;
  }
  let topTarget: string | null = null;
  let topCount = 0;
  let tie = false;

  for (const [target, count] of Object.entries(counts)) {
    if (count > topCount) {
      topCount = count;
      topTarget = target;
      tie = false;
    } else if (count === topCount && count > 0) {
      tie = true;
    }
  }

  if (!topTarget || tie || topTarget === 'skip') {
    return { ejectedId: null, tie, counts };
  }
  return { ejectedId: topTarget, tie: false, counts };
}

export const BOT_PERSONALITIES = [
  { id: 'cheerful', label: '明るい', prefix: '', suffix: 'だよ！', cautious: 0.4 },
  { id: 'calm', label: '冷静', prefix: '整理しよう。', suffix: 'だ。', cautious: 0.8 },
  { id: 'shy', label: '慎重', prefix: 'あの…', suffix: 'かもです…', cautious: 0.7 },
  { id: 'bold', label: '強気', prefix: 'ハッキリ言うと、', suffix: 'じゃん！', cautious: 0.3 },
  { id: 'polite', label: '真面目', prefix: '確認ですが、', suffix: 'と思います。', cautious: 0.75 },
];

export function getBotPersonality(botId: string) {
  const num = Math.abs(
    botId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7)
  );
  return BOT_PERSONALITIES[num % BOT_PERSONALITIES.length];
}

export function generateBotTestimony(params: {
  bot: PlayerState;
  botRole: RoleId;
  witnesses: WitnessEvent[];
  alivePlayers: PlayerState[];
  mapId: MapId;
  difficulty?: CpuDifficulty;
  photos?: PhotoEvidence[];
  wolfAllies?: string[];
  playerMessage?: string;
  rng?: () => number;
}): string {
  const rng = params.rng ?? Math.random;
  const diff = params.difficulty ?? 'normal';
  const persona = getBotPersonality(params.bot.id);
  const others = params.alivePlayers.filter((p) => p.id !== params.bot.id);
  const myWitness = params.witnesses.filter((w) => w.observerId === params.bot.id);
  const map = MAPS[params.mapId];
  const lastRoom =
    params.bot.history && params.bot.history.length > 0
      ? params.bot.history[params.bot.history.length - 1]
      : map.rooms[Math.floor(rng() * map.rooms.length)].name;

  // Direct reply when reacting to a player's chat message
  if (params.playerMessage) {
    const mentioned = others.find((o) => params.playerMessage!.includes(o.name));
    if (mentioned) {
      if (isWolfRole(params.botRole) && params.wolfAllies?.includes(mentioned.id)) {
        return `${persona.prefix}${mentioned.name}さんはさっき${lastRoom}の近くにいて普通に見えた${persona.suffix}`;
      }
      const saw = myWitness.find((w) => w.targetId === mentioned.id);
      if (saw?.suspicious) {
        return `そういえば私も${saw.roomName}で${mentioned.name}がちょっと怪しい動きをしてたのを見た${persona.suffix}`;
      }
      return `${persona.prefix}${mentioned.name}のことはまだ確証がないけど、気にしておく${persona.suffix}`;
    }
    if (/どこ|アリバイ|部屋/.test(params.playerMessage)) {
      return `私は直前まで${lastRoom}で作業してた${persona.suffix}`;
    }
    if (/写真|新聞/.test(params.playerMessage) && params.photos && params.photos.length > 0) {
      const ph = params.photos[params.photos.length - 1];
      return `${ph.location}の写真はすごく参考になるね！撮影時刻は${ph.timeLabel}だったはず。`;
    }
  }

  // Wolf bluffing logic (smarter on normal/hard)
  if (isWolfRole(params.botRole) && others.length > 0 && rng() < (diff === 'hard' ? 0.72 : 0.58)) {
    const nonWolves = others.filter((o) => !params.wolfAllies?.includes(o.id) && !isWolfRole(o.role));
    const pool = nonWolves.length > 0 ? nonWolves : others;
    const fakeTarget = pool[Math.floor(rng() * pool.length)];
    const fakeRoom = map.rooms[Math.floor(rng() * map.rooms.length)].name;
    const lines = [
      `さっき${fakeRoom}のあたりで${fakeTarget.name}を見かけたよ。ちょっと怪しいかも？`,
      `私はずっと${lastRoom}にいた${persona.suffix}${fakeTarget.name}は何してたんだろう。`,
      `タスクを進めてたら急に静かになったな…${fakeTarget.name}、どこにいた？`,
    ];
    return lines[Math.floor(rng() * lines.length)];
  }

  // React to newspaper club photo evidence
  if (params.photos && params.photos.length > 0 && diff !== 'easy' && rng() < 0.45) {
    const ph = params.photos[params.photos.length - 1];
    return `${persona.prefix}提出された${ph.location}の写真（${ph.timeLabel}）、現場と近いかも！誰が映ってたか確認したい${persona.suffix}`;
  }

  // Witness testimony
  if (myWitness.length > 0) {
    const w = myWitness[myWitness.length - 1];
    if (w.suspicious) {
      return `${w.roomName}で${w.targetName}が不自然な動きをしてたのを見た${persona.suffix}`;
    }
    return `さっき${w.roomName}で${w.targetName}とすれ違ったよ。今はまだ確証ないな。`;
  }

  const neutral = [
    `私は${lastRoom}でタスクをやってました。異常はなかった${persona.suffix}`,
    `まだ情報が少ないから、今は様子見でスキップもあり${persona.suffix}`,
    `みんなで誰とどこですれ違ったか整理しよう！`,
  ];
  return neutral[Math.floor(rng() * neutral.length)];
}

export function pickBotVote(params: {
  botId: string;
  botRole: RoleId;
  alivePlayers: PlayerState[];
  witnesses: WitnessEvent[];
  difficulty?: CpuDifficulty;
  wolfAllies?: string[];
  rng?: () => number;
}): string {
  const rng = params.rng ?? Math.random;
  const diff = params.difficulty ?? 'normal';
  const candidates = params.alivePlayers.filter((p) => p.id !== params.botId);
  if (candidates.length === 0) return 'skip';

  const scores = new Map<string, number>();
  const noiseScale = diff === 'easy' ? 1.15 : diff === 'hard' ? 0.35 : 0.6;
  const witnessWeight = diff === 'easy' ? 1.5 : diff === 'hard' ? 3.8 : 2.8;

  for (const c of candidates) {
    let s = rng() * noiseScale;
    if (isWolfRole(params.botRole)) {
      if (params.wolfAllies?.includes(c.id)) s -= 4.0;
      else if (!isWolfRole(c.role)) s += diff === 'hard' ? 1.45 : 1.0;
    } else {
      for (const w of params.witnesses) {
        if (w.observerId === params.botId && w.targetId === c.id) {
          s += w.suspicious ? witnessWeight : 0.45;
        }
      }
    }
    scores.set(c.id, s);
  }

  let bestId = 'skip';
  let bestScore = diff === 'hard' ? 0.9 : 1.0;
  for (const [id, score] of scores.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

export const BOT_NAMES = [
  '蒼井ミナ',
  '高橋レン',
  '佐藤ハル',
  '鈴木コハク',
  '伊藤ユイト',
  '渡辺ノア',
  '小林サラ',
  '中村リク',
  '加藤ツムギ',
  '吉田ソウタ',
  '山田ヒナタ',
  '佐々木カイ',
  '山口メイ',
  '松本アオ',
  '井上コトネ',
  '木村ハヤト',
  '林ユズハ',
  '斎藤ナギ',
  '清水リオ',
  '山崎シオン',
];

export const STUDENT_PALETTE: PlayerAppearance[] = [
  { color: '#D4655A', colorName: 'テラコッタ', hairStyle: 'bob', hairColor: '#2B2421', useCardigan: false, hasGlasses: false },
  { color: '#5B82A6', colorName: 'ダスティブルー', hairStyle: 'short', hairColor: '#362D2A', useCardigan: true, hasGlasses: true },
  { color: '#6BA38D', colorName: 'セージ', hairStyle: 'ponytail', hairColor: '#4A3628', useCardigan: false, hasGlasses: false },
  { color: '#E5B94E', colorName: 'マスタード', hairStyle: 'center', hairColor: '#262426', useCardigan: true, hasGlasses: false },
  { color: '#A37A9C', colorName: 'モーブ', hairStyle: 'bob', hairColor: '#3E2B2E', useCardigan: true, hasGlasses: false },
  { color: '#C97B55', colorName: 'シナモン', hairStyle: 'short', hairColor: '#2E2520', useCardigan: false, hasGlasses: false },
  { color: '#6699A1', colorName: 'ティール', hairStyle: 'ponytail', hairColor: '#24232A', useCardigan: false, hasGlasses: true },
  { color: '#9BA35E', colorName: 'オリーブ', hairStyle: 'center', hairColor: '#46372C', useCardigan: true, hasGlasses: false },
  { color: '#D08B92', colorName: 'オールドローズ', hairStyle: 'bob', hairColor: '#3B2823', useCardigan: false, hasGlasses: false },
  { color: '#8A8FA6', colorName: 'スレート', hairStyle: 'short', hairColor: '#1E2026', useCardigan: false, hasGlasses: true },
  { color: '#B57B63', colorName: 'アンバー', hairStyle: 'center', hairColor: '#33251F', useCardigan: false, hasGlasses: false },
  { color: '#6E8F7B', colorName: 'モス', hairStyle: 'short', hairColor: '#27292C', useCardigan: true, hasGlasses: false },
  { color: '#9E6F88', colorName: 'プラム', hairStyle: 'ponytail', hairColor: '#2F2127', useCardigan: true, hasGlasses: false },
  { color: '#5D7496', colorName: 'インディゴ', hairStyle: 'glasses_short', hairColor: '#1E232C', useCardigan: false, hasGlasses: true },
  { color: '#C79F59', colorName: 'ハニー', hairStyle: 'bob', hairColor: '#4A3826', useCardigan: false, hasGlasses: false },
  { color: '#7D9996', colorName: 'フォグ', hairStyle: 'center', hairColor: '#2C2F33', useCardigan: true, hasGlasses: true },
  { color: '#BD6E75', colorName: 'ベイクドピンク', hairStyle: 'ponytail', hairColor: '#382522', useCardigan: false, hasGlasses: false },
  { color: '#788864', colorName: 'リーフ', hairStyle: 'short', hairColor: '#2B2621', useCardigan: false, hasGlasses: false },
  { color: '#8C7B9E', colorName: 'ラベンダー', hairStyle: 'bob', hairColor: '#2D2736', useCardigan: true, hasGlasses: false },
  { color: '#B88D72', colorName: 'ミルクティー', hairStyle: 'center', hairColor: '#4F3B2B', useCardigan: false, hasGlasses: true },
];

export function makeBotAppearance(index: number): PlayerAppearance {
  return STUDENT_PALETTE[index % STUDENT_PALETTE.length];
}
