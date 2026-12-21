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
} from './rules';
import { MAPS } from './maps';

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
    modeId: 'night_class' as const,
    roles: { saboteur: 1, prankster: 1, seer: 2, monitor: 2, newspaper: 0 },
  };
  assert.equal(validateRules(noStudents).valid, false);
});

test('assignRoles returns exact count and respects mode roles', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const festival = assignRoles(ids, { ...defaultRules(), modeId: 'festival_realtime' });
  assert.equal(Object.keys(festival).length, 6);
  const festivalRoles = Object.values(festival);
  assert.equal(festivalRoles.filter((r) => r === 'prankster').length, 1);
  assert.equal(festivalRoles.filter((r) => r === 'saboteur').length, 0);
  assert.equal(festivalRoles.filter((r) => r === 'monitor').length, 0);
  assert.equal(festivalRoles.filter((r) => r === 'newspaper').length, 1);

  const night = assignRoles(ids, { ...defaultRules(), modeId: 'night_class' });
  const nightRoles = Object.values(night);
  assert.equal(nightRoles.filter((r) => r === 'saboteur').length, 1);
  assert.equal(nightRoles.filter((r) => r === 'monitor').length, 1);
  assert.equal(nightRoles.filter((r) => r === 'newspaper').length, 0);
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
        { alive: false, role: 'saboteur' },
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
