import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_CODE_ALPHABET,
  assignRoles,
  checkWinCondition,
  generateBotTestimony,
  generateRoomCode,
  isValidRoomCode,
  moveWithCollisions,
  pickBotVote,
  rayAABBIntersection,
  tallyVotes,
  toPeerId,
  validateRules,
  defaultRules,
  formatMMSS,
  pickTasksForPlayer,
  BOT_NAMES,
  STUDENT_PALETTE,
  getDifficultyMultiplier,
  getActiveTaskCoord,
  clampDeltaTime,
  applyJoystickDeadzone,
  normalizeMoveInput,
  stepVelocityInertia,
  stepSlidingCollision,
  smoothCameraDistanceAsymmetric,
  eliminationLabel,
} from './rules';
import {
  ALL_TASKS_CATALOG,
  MAPS,
  PART_B2_TASK_BLUEPRINTS,
  PART_B3_TASK_BLUEPRINTS,
  PART_B4_TASK_BLUEPRINTS,
  TASK_CATEGORY_OPTIONS,
  getCarryTasksForMap,
  getMapCandidateTaskCount,
} from './maps';
import {
  DEFAULT_EMERGENCY_RADIUS,
  createBotMotionState,
  findShortestPath,
  getEmergencyCollider,
  getMapAllColliders,
  stepBotSteering,
  wrapAngleDelta,
} from './ai';

test('room codes are 6 chars excluding 0/O/1/I and prefix correctly', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.equal(isValidRoomCode(code), true);
    assert.equal(/[0O1I]/.test(code), false);
    assert.equal(toPeerId(code), `schoolwolf-v1-${code}`);
  }
  assert.equal(isValidRoomCode('ABC012'), false);
  assert.equal(isValidRoomCode('AB'), false);
  assert.equal(ROOM_CODE_ALPHABET.includes('0'), false);
  assert.equal(ROOM_CODE_ALPHABET.includes('O'), false);
  assert.equal(ROOM_CODE_ALPHABET.includes('1'), false);
  assert.equal(ROOM_CODE_ALPHABET.includes('I'), false);
});

test('rule validation prevents impossible wolf/role counts', () => {
  const base = defaultRules();
  assert.equal(validateRules(base).valid, true);

  const tooManyWolves = { ...base, maxPlayers: 4, roles: { ...base.roles, prankster: 2 } };
  assert.equal(validateRules(tooManyWolves).valid, false);

  const zeroWolves = { ...base, maxPlayers: 6, roles: { ...base.roles, prankster: 0 } };
  assert.equal(validateRules(zeroWolves).valid, false);

  const noStudents = {
    ...base,
    maxPlayers: 4,
    roles: { prankster: 1, seer: 2, newspaper: 1 },
  };
  assert.equal(validateRules(noStudents).valid, false);
  assert.equal(eliminationLabel('festival_realtime'), '反省文100枚');
});

test('assignRoles returns exact count for unified festival_realtime mode', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const festival = assignRoles(ids, { ...defaultRules(), modeId: 'festival_realtime' });
  assert.equal(Object.keys(festival).length, 6);
  const festivalRoles = Object.values(festival);
  assert.equal(festivalRoles.filter((r) => r === 'prankster').length, 1);
  assert.equal(festivalRoles.filter((r) => r === 'seer').length, 1);
  assert.equal(festivalRoles.filter((r) => r === 'newspaper').length, 1);
  assert.equal(festivalRoles.filter((r) => r === 'student').length, 3);
});

test('all map task spots and emergency buttons sit inside bounds and outside solid walls', () => {
  for (const map of Object.values(MAPS)) {
    const spots = [
      { x: map.spawnCenter.x, z: map.spawnCenter.z, name: `${map.id}:spawn` },
      { x: map.emergencyButton.x, z: map.emergencyButton.z, name: `${map.id}:emergency` },
      ...map.taskSpots.map((t) => ({ x: t.x, z: t.z, name: `${map.id}:${t.id}` })),
      ...map.sabotageFixes.map((s) => ({ x: s.x, z: s.z, name: `${map.id}:${s.id}` })),
    ];
    for (const s of spots) {
      assert.ok(s.x > map.bounds.minX && s.x < map.bounds.maxX, `${s.name} X in bounds`);
      assert.ok(s.z > map.bounds.minZ && s.z < map.bounds.maxZ, `${s.name} Z in bounds`);
      for (const w of map.walls) {
        const inside = s.x > w.minX && s.x < w.maxX && s.z > w.minZ && s.z < w.maxZ;
        assert.equal(inside, false, `${s.name} should not be inside wall`);
      }
    }
  }
});

test('circle-AABB collision pushes player out of walls cleanly', () => {
  const wall = { minX: 2, maxX: 3, minZ: -5, maxZ: 5 };
  const res = moveWithCollisions(1.9, 0, 0.45, [wall], { minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  assert.ok(res.x <= 1.56, `expected pushed left <= 1.55, got ${res.x}`);
});

test('rayAABBIntersection detects wall distance for camera pull-in', () => {
  const wall = { minX: -5, maxX: 5, minZ: 4, maxZ: 5 };
  const hit = rayAABBIntersection(0, 0, 0, 1, 10, wall);
  assert.ok(hit !== null && Math.abs(hit - 4) < 0.01);
  const miss = rayAABBIntersection(0, 0, 0, -1, 10, wall);
  assert.equal(miss, null);
});

test('win condition and vote tally handle all outcomes', () => {
  assert.deepEqual(
    checkWinCondition({
      players: [
        { alive: true, role: 'student' },
        { alive: false, role: 'prankster' },
      ],
      taskDone: 1,
      taskTotal: 5,
    })?.winner,
    'students'
  );
  assert.deepEqual(
    checkWinCondition({
      players: [
        { alive: true, role: 'student' },
        { alive: true, role: 'prankster' },
      ],
      taskDone: 0,
      taskTotal: 5,
    })?.winner,
    'wolves'
  );
  assert.deepEqual(
    checkWinCondition({
      players: [
        { alive: true, role: 'student' },
        { alive: true, role: 'student' },
        { alive: true, role: 'prankster' },
      ],
      taskDone: 5,
      taskTotal: 5,
    })?.winner,
    'students'
  );
  assert.equal(
    checkWinCondition({
      players: [{ alive: true, role: 'student' }],
      taskDone: 0,
      taskTotal: 3,
      sabotageFailed: true,
    })?.winner,
    'wolves'
  );

  assert.equal(tallyVotes({ a: 'b', c: 'b', d: 'skip' }).ejectedId, 'b');
  assert.equal(tallyVotes({ a: 'b', c: 'd' }).tie, true);
  assert.equal(tallyVotes({ a: 'b', c: 'd' }).ejectedId, null);
  assert.equal(tallyVotes({ a: 'skip', c: 'skip' }).ejectedId, null);
});

test('AI testimony and voting respond to witness events', () => {
  const bot = {
    id: 'b1',
    name: '蒼井ミナ',
    isHost: false,
    isBot: true,
    appearance: { color: '#D4655A', colorName: 'a', hairStyle: 'bob' as const, hairColor: '#000', useCardigan: false, hasGlasses: false },
    x: 0, y: 0, z: 0, yaw: 0, moving: false, editingBoard: false, alive: true, connected: true, tasksCompleted: 0, tasksTotal: 3,
  };
  const suspect = { ...bot, id: 'p2', name: '高橋レン', role: 'prankster' as const };
  const witness = { time: 1, observerId: 'b1', targetId: 'p2', targetName: '高橋レン', roomName: '図工室', suspicious: true };
  const msg = generateBotTestimony({
    bot,
    botRole: 'student',
    witnesses: [witness],
    alivePlayers: [bot, suspect],
    mapId: 'special',
    rng: () => 0.1,
  });
  assert.ok(msg.includes('高橋レン'));
  const vote = pickBotVote({
    botId: 'b1',
    botRole: 'student',
    alivePlayers: [bot, suspect],
    witnesses: [witness],
    rng: () => 0.1,
  });
  assert.equal(vote, 'p2');
});

test('all 110 unique tasks (35 regular + 12 carry + 63 B2/B3/B4 = 75 B-series) exist and support 4..20 players & 3..20 tasks', () => {
  assert.equal(MAPS.classroom.taskSpots.length, 12);
  assert.equal(MAPS.special.taskSpots.length, 12);
  assert.equal(MAPS.schoolyard.taskSpots.length, 11);
  assert.equal(PART_B2_TASK_BLUEPRINTS.length, 25);
  assert.equal(PART_B3_TASK_BLUEPRINTS.length, 18);
  assert.equal(PART_B4_TASK_BLUEPRINTS.length, 20);
  assert.equal(
    PART_B2_TASK_BLUEPRINTS.length + PART_B3_TASK_BLUEPRINTS.length + PART_B4_TASK_BLUEPRINTS.length,
    63,
    'Unique special tasks across B2+B3+B4 must equal 63 (plus 12 carry = 75)'
  );
  assert.equal(ALL_TASKS_CATALOG.length, 110);

  const uniqueKinds = new Set(ALL_TASKS_CATALOG.map((t) => t.kind));
  assert.equal(uniqueKinds.size, 110, 'All 110 TaskKinds must be unique');

  // Verify every category filter contains tasks and covers all 110 entries
  const coveredByCats = new Set<string>();
  for (const cat of TASK_CATEGORY_OPTIONS) {
    if (cat.id === 'all') continue;
    const entries = ALL_TASKS_CATALOG.filter((e) => e.categoryId === cat.id);
    assert.ok(entries.length >= 1, `Category ${cat.id} must have at least 1 task`);
    entries.forEach((e) => coveredByCats.add(e.kind));
  }
  assert.equal(coveredByCats.size, 110, '8 category filters must cover all 110 tasks');

  assert.ok(BOT_NAMES.length >= 20, 'Need at least 20 unique bot names');
  assert.ok(STUDENT_PALETTE.length >= 20, 'Need at least 20 unique student colors');

  // validateRules accepts 3..20 tasks and 4..20 players
  const base = defaultRules();
  assert.equal(validateRules({ ...base, taskCount: 2 }).valid, false);
  assert.equal(validateRules({ ...base, taskCount: 3 }).valid, true);
  assert.equal(validateRules({ ...base, taskCount: 20 }).valid, true);
  assert.equal(validateRules({ ...base, taskCount: 21 }).valid, false);
  assert.equal(validateRules({ ...base, maxPlayers: 20 }).valid, true);
  assert.equal(validateRules({ ...base, maxPlayers: 21 }).valid, false);

  // Every map must provide >= 20 unique candidates and pickTasksForPlayer(mapId, 20) must return 20 unique tasks
  for (const mapId of ['classroom', 'special', 'schoolyard'] as const) {
    assert.ok(getMapCandidateTaskCount(mapId) >= 20, `${mapId} must have >= 20 unique task candidates`);
    const picked20 = pickTasksForPlayer(mapId, 20);
    assert.equal(picked20.length, 20, `${mapId} must assign 20 tasks with zero duplicates`);
    assert.equal(new Set(picked20.map((t) => t.spotId)).size, 20);
    assert.equal(new Set(picked20.map((t) => t.kind)).size, 20);

    const picked = pickTasksForPlayer(mapId, 16);
    assert.equal(picked.length, 16);
    assert.equal(new Set(picked.map((t) => t.spotId)).size, 16);
    assert.equal(new Set(picked.map((t) => t.kind)).size, 16);
    const small = pickTasksForPlayer(mapId, 6);
    assert.equal(small.length, 6);
    const smallCarry = small.filter((t) => t.isCarry).length;
    assert.ok(smallCarry >= 1, `${mapId} should guarantee at least 1 carry task, got ${smallCarry}`);
    const carryCount = picked.filter((t) => t.isCarry).length;
    assert.ok(carryCount >= 1 && carryCount <= 12, `${mapId} should assign valid carry tasks, got ${carryCount}`);

    // Verify all 12 carry spots exist and sit inside bounds & outside solid walls
    const map = MAPS[mapId];
    const carrySpots = getCarryTasksForMap(mapId);
    assert.equal(carrySpots.length, 12, `${mapId} must define all 12 carry tasks`);
    for (const cs of carrySpots) {
      const stages = [cs.pickup, cs.midway, cs.dropoff].filter(Boolean) as Array<{ x: number; z: number; roomName: string; label: string }>;
      for (const st of stages) {
        assert.ok(st.x > map.bounds.minX && st.x < map.bounds.maxX, `${mapId}:${cs.kind} X in bounds`);
        assert.ok(st.z > map.bounds.minZ && st.z < map.bounds.maxZ, `${mapId}:${cs.kind} Z in bounds`);
        for (const w of map.walls) {
          const inside = st.x > w.minX && st.x < w.maxX && st.z > w.minZ && st.z < w.maxZ;
          assert.equal(inside, false, `${mapId}:${cs.kind} stage (${st.x},${st.z}) must not sit inside wall`);
        }
      }
    }
  }

  // Difficulty multipliers scale cleanly
  assert.ok(getDifficultyMultiplier('easy').tolerance > getDifficultyMultiplier('normal').tolerance);
  assert.ok(getDifficultyMultiplier('normal').tolerance > getDifficultyMultiplier('hard').tolerance);

  // getActiveTaskCoord switches across pickup -> midway -> dropoff
  const exams = getCarryTasksForMap('classroom').find((c) => c.kind === 'carry_exams')!;
  const assignedExam = {
    spotId: exams.id,
    kind: exams.kind,
    title: exams.title,
    roomName: exams.roomName,
    x: exams.x,
    z: exams.z,
    completed: false,
    isCarry: true,
    carryVisualId: exams.carryVisualId,
    carryStage: 'pickup' as const,
    pickup: exams.pickup,
    midway: exams.midway,
    dropoff: exams.dropoff,
  };
  assert.equal(getActiveTaskCoord(assignedExam).x, exams.pickup!.x);
  assert.equal(getActiveTaskCoord({ ...assignedExam, carryStage: 'midway' }).x, exams.midway!.x);
  assert.equal(getActiveTaskCoord({ ...assignedExam, carryStage: 'dropoff' }).x, exams.dropoff!.x);
});

test('emergency button collider clearance (+1.5m) holds for all waypoints and spawns', () => {
  for (const map of Object.values(MAPS)) {
    const r = map.emergencyRadius ?? DEFAULT_EMERGENCY_RADIUS;
    const minClear = r + 1.5;
    const em = map.emergencyButton;

    // Spawn must stay clear of emergency button collider
    const spawnDist = Math.hypot(map.spawnCenter.x - em.x, map.spawnCenter.z - em.z);
    assert.ok(spawnDist >= minClear, `${map.id} spawn too close to emergency button: ${spawnDist.toFixed(2)}m`);

    // Every waypoint must stay strictly +1.5m outside the emergency button collider and outside walls/props
    for (const wp of map.waypoints) {
      const wpDist = Math.hypot(wp.x - em.x, wp.z - em.z);
      assert.ok(
        wpDist >= minClear,
        `${map.id}:${wp.id} too close to emergency button (${wpDist.toFixed(2)}m < ${minClear.toFixed(2)}m)`
      );
      for (const b of [...map.walls, ...map.props]) {
        const inside = wp.x > b.minX && wp.x < b.maxX && wp.z > b.minZ && wp.z < b.maxZ;
        assert.equal(inside, false, `${map.id}:${wp.id} must not sit inside collider`);
      }
    }

    // Formal emergency collider pushes actor out cleanly
    const emBox = getEmergencyCollider(map);
    const pushed = moveWithCollisions(em.x, em.z, 0.42, [emBox], map.bounds);
    assert.ok(
      Math.hypot(pushed.x - em.x, pushed.z - em.z) >= r + 0.4,
      `${map.id} emergency button must block actor center`
    );
  }
});

test('BFS shortest path connects distant rooms on all 3 maps and angle wrap works', () => {
  for (const map of Object.values(MAPS)) {
    const first = map.waypoints[0].id;
    const last = map.waypoints[map.waypoints.length - 1].id;
    const path = findShortestPath(map.waypoints, first, last);
    assert.ok(path.length >= 2, `${map.id} BFS path must connect ${first} -> ${last}`);
    assert.equal(path[0], first);
    assert.equal(path[path.length - 1], last);
  }

  // Shortest angle wrap across ±PI boundary
  const delta = wrapAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(delta - 0.2) < 0.01, `expected +0.2 wrap delta, got ${delta}`);

  // formatMMSS
  assert.equal(formatMMSS(180), '03:00');
  assert.equal(formatMMSS(15), '00:15');
  assert.equal(formatMMSS(5), '00:05');
  assert.equal(formatMMSS(0), '00:00');

  // Steering AI keeps bots outside the emergency button collider
  const map = MAPS.schoolyard;
  const colliders = getMapAllColliders(map);
  const motion = createBotMotionState('bot_test', 1.0, 0.2);
  let bx = 1.0;
  let bz = 0.2;
  let byaw = 0;
  for (let i = 0; i < 6; i++) {
    const res = stepBotSteering({
      bot: { id: 'bot_test', x: bx, z: bz, yaw: byaw },
      motion,
      map,
      colliders,
      otherActors: [],
      dt: 0.2,
      rng: () => 0.25,
    });
    bx = res.x;
    bz = res.z;
    byaw = res.yaw;
    assert.ok(
      Math.hypot(bx - map.emergencyButton.x, bz - map.emergencyButton.z) >= (map.emergencyRadius ?? DEFAULT_EMERGENCY_RADIUS),
      'Bot must never pass through emergency pedestal'
    );
  }
});

test('Part 1 game feel: dt clamp, diagonal normalize, deadzone, inertia, sliding collision, asymmetric camera', () => {
  // 1. dt clamping prevents tab-switch warp/explosion
  assert.equal(clampDeltaTime(2.5), 0.05);
  assert.equal(clampDeltaTime(0), 0.001);
  assert.equal(clampDeltaTime(NaN), 1 / 60);
  assert.ok(Math.abs(clampDeltaTime(0.016) - 0.016) < 1e-6);

  // 2. Diagonal input normalization prevents faster diagonal speed
  const diag = normalizeMoveInput(1, 1);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-5);
  const analog = normalizeMoveInput(0.4, 0.3);
  assert.ok(Math.abs(analog.mag - 0.5) < 1e-5);

  // 3. Touch joystick deadzone (0.12) eliminates micro-jitter with smooth remapping
  const dzLow = applyJoystickDeadzone(0.08, 0.05);
  assert.equal(dzLow.x, 0);
  assert.equal(dzLow.y, 0);
  const dzEdge = applyJoystickDeadzone(0.14, 0);
  assert.ok(dzEdge.x > 0 && dzEdge.x < 0.05, `Expected gentle start just past deadzone, got ${dzEdge.x}`);
  const dzMax = applyJoystickDeadzone(1, 0);
  assert.ok(Math.abs(dzMax.x - 1) < 1e-5);

  // 4. Exponential inertia reaches ~90% speed in 0.12s and decays ~90% in 0.16s
  let vx = 0;
  let vz = 0;
  for (let i = 0; i < 12; i++) {
    const step = stepVelocityInertia(vx, vz, 1, 0, 5.6, 0.01);
    vx = step.vx;
    vz = step.vz;
  }
  assert.ok(vx > 5.6 * 0.87 && vx < 5.6 * 0.94, `Expected ~90% speed at 0.12s, got ${vx}`);
  for (let i = 0; i < 16; i++) {
    const step = stepVelocityInertia(vx, vz, 0, 0, 5.6, 0.01);
    vx = step.vx;
    vz = step.vz;
  }
  assert.ok(vx < 5.6 * 0.15, `Expected ~90% stop decay at 0.16s, got ${vx}`);

  // 5. Push-out sliding collision removes inward velocity while preserving tangent glide
  const wall = { minX: 2, maxX: 3, minZ: -10, maxZ: 10 };
  const slide = stepSlidingCollision(1.55, 0, 4.0, 4.0, 0.05, 0.42, [wall], {
    minX: -10,
    maxX: 10,
    minZ: -10,
    maxZ: 10,
  });
  assert.ok(slide.x <= 1.59, `Expected pushed outside wall <= 1.58, got ${slide.x}`);
  assert.ok(slide.z > 0.18, `Expected smooth Z slide motion > 0.18, got ${slide.z}`);
  assert.ok(Math.abs(slide.vx) < 0.05, `Inward X velocity should cancel on wall hit, got ${slide.vx}`);
  assert.ok(Math.abs(slide.vz - 4.0) < 0.05, `Tangent Z velocity should remain intact, got ${slide.vz}`);

  // 6. Asymmetric camera smoothing pulls in much faster than it pulls out
  const pullIn = smoothCameraDistanceAsymmetric(4.6, 1.5, 0.05);
  const pullOut = smoothCameraDistanceAsymmetric(1.5, 4.6, 0.05);
  const deltaIn = Math.abs(4.6 - pullIn);
  const deltaOut = Math.abs(pullOut - 1.5);
  assert.ok(deltaIn > deltaOut * 2.2, `Expected pull-in (${deltaIn}) much faster than pull-out (${deltaOut})`);
});

