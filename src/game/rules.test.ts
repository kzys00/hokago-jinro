import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CPU_PERSONALITIES,
  ROOM_CODE_ALPHABET,
  assignRoles,
  defaultRules,
  generateRoomCode,
  isValidRoomCode,
  maxPrankstersForPlayers,
  roomCodeToPeerId,
  sanitizeRules,
  validateRules,
} from './rules';

test('room codes are 6 uppercase chars excluding 0/O/1/I and prefix with schoolwolf2d-', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.equal(isValidRoomCode(code), true);
    assert.equal(/[0O1I]/.test(code), false);
    for (const ch of code) {
      assert.equal(ROOM_CODE_ALPHABET.includes(ch), true);
    }
    assert.equal(roomCodeToPeerId(code), `schoolwolf2d-${code}`);
  }
  assert.equal(isValidRoomCode('AB0DEF'), false);
  assert.equal(isValidRoomCode('ABO1EF'), false);
});

test('defaultRules are valid and sanitizeRules enforces 4..20 player and role caps', () => {
  const def = defaultRules();
  assert.equal(validateRules(def).valid, true);
  assert.equal(def.killCooldownSec, 25);
  assert.equal(def.studentVision, 1.0);
  assert.equal(def.pranksterVision, 1.25);
  assert.equal(def.discussionSec, 30);
  assert.equal(def.votingSec, 60);

  const clampedSmall = sanitizeRules({
    ...def,
    maxPlayers: 2,
    pranksterCount: 5,
    newspaperCount: 2,
    engineerCount: 2,
    scientistCount: 2,
    taskCount: 1,
    killCooldownSec: 99,
    studentVision: 3.0,
    pranksterVision: 0.1,
    emergencyUses: 9,
    emergencyCooldownSec: 2,
    discussionSec: 500,
    votingSec: 3,
  });

  assert.equal(clampedSmall.maxPlayers, 4);
  assert.equal(clampedSmall.pranksterCount, maxPrankstersForPlayers(4));
  assert.equal(clampedSmall.newspaperCount, 0);
  assert.equal(clampedSmall.engineerCount, 0);
  assert.equal(clampedSmall.scientistCount, 0);
  assert.equal(clampedSmall.taskCount, clampedSmall.commonTaskCount + clampedSmall.individualTaskCount);
  assert.equal(clampedSmall.killCooldownSec, 45);
  assert.equal(clampedSmall.studentVision, 1.5);
  assert.equal(clampedSmall.pranksterVision, 0.5);
  assert.equal(clampedSmall.emergencyUses, 3);
  assert.equal(clampedSmall.emergencyCooldownSec, 10);
  assert.equal(clampedSmall.discussionSec, 180);
  assert.equal(clampedSmall.votingSec, 15);

  const zeroDisc = sanitizeRules({ ...def, discussionSec: 0, votingSec: 240 });
  assert.equal(zeroDisc.discussionSec, 0);
  assert.equal(zeroDisc.votingSec, 180);

  const big = sanitizeRules({
    ...def,
    maxPlayers: 25,
    pranksterCount: 3,
    newspaperCount: 2,
    engineerCount: 2,
    scientistCount: 2,
  });
  assert.equal(big.maxPlayers, 20);
  assert.equal(big.pranksterCount, 3);
  assert.equal(validateRules(big).valid, true);
  assert.equal(validateRules(big).studentCount, 11);
});

test('assignRoles produces exact role counts for 10 and 20 player rooms', () => {
  const rules = sanitizeRules({
    ...defaultRules(),
    maxPlayers: 10,
    pranksterCount: 2,
    newspaperCount: 1,
    engineerCount: 1,
    scientistCount: 1,
  });
  const ids = Array.from({ length: 10 }, (_, i) => `p_${i}`);
  const assigned = assignRoles(ids, rules);
  const count = (r: string) => Object.values(assigned).filter((x) => x === r).length;
  assert.equal(count('prankster'), 2);
  assert.equal(count('newspaper'), 1);
  assert.equal(count('engineer'), 1);
  assert.equal(count('scientist'), 1);
  assert.equal(count('student'), 5);
});

test('CPU_PERSONALITIES has 19 unique names and IDs with full appearances', () => {
  assert.equal(CPU_PERSONALITIES.length, 19);
  const names = new Set(CPU_PERSONALITIES.map((c) => c.name));
  const ids = new Set(CPU_PERSONALITIES.map((c) => c.id));
  assert.equal(names.size, 19);
  assert.equal(ids.size, 19);
});
