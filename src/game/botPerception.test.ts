import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOT_VISION_RADIUS_NORMAL,
  chooseBotVoteFromMemory,
  createBotMemory,
  decayBotSuspicions,
  pickBotPovSuspect,
  recordBotHeardChat,
  recordBotObservation,
  summarizeBotMemoryForPrompt,
} from './botPerception';
import { OccluderSegment } from './schoolMap';
import { BodyEvidence, PlayerAppearance, PlayerState, RoleId } from './types';

const BASE_APPEARANCE: PlayerAppearance = {
  color: '#5B82A6',
  genderPreset: 'neutral',
  hairStyle: 'short',
  hairColor: '#2B2B2B',
  eyeColor: '#2B2B2B',
  skinTone: '#F4D8C1',
  blazerOn: true,
  layerStyle: 'none',
  layerColor: '#E6DFD3',
  neckStyle: 'tie',
  neckColor: '#D4655A',
  bottomStyle: 'slacks',
  sockLength: 'mid',
  accessory: 'none',
};

function makePlayer(id: string, name: string, isBot = true): PlayerState {
  return {
    id,
    name,
    isHost: false,
    isBot,
    alive: true,
    connected: true,
    x: 0,
    y: 0,
    facing: 1,
    moving: false,
    editingBoard: false,
    appearance: BASE_APPEARANCE,
  };
}

function makeBody(id: string, victimId: string, victimName: string, killerId: string, x: number, y: number): BodyEvidence {
  return {
    id,
    victimId,
    victimName,
    victimColor: '#D4655A',
    victimAppearance: BASE_APPEARANCE,
    killerId,
    roomId: 'lib',
    roomName: '図書室',
    x,
    y,
    timestamp: 1000,
    reported: false,
  };
}

test('recordBotObservation respects line-of-sight wall occlusion', () => {
  const mem = createBotMemory('bot1', 'hall', '廊下');
  const wall: OccluderSegment[] = [{ ax: 150, ay: 0, bx: 150, by: 300 }];
  const actors = [
    { id: 'p_clear', name: 'レン', x: 100, y: 120, alive: true, moving: true },
    { id: 'p_hidden', name: 'ユイ', x: 220, y: 120, alive: true, moving: true },
  ];

  recordBotObservation(
    mem,
    50,
    120,
    BOT_VISION_RADIUS_NORMAL,
    12,
    { id: 'hall', name: '廊下' },
    actors,
    [],
    wall,
    () => ({ id: 'hall', name: '廊下' })
  );

  assert.equal(mem.sightings.length, 1);
  assert.equal(mem.sightings[0].playerId, 'p_clear');
});

test('recordBotObservation only suspects players actually visible near a body (no role peeking)', () => {
  const mem = createBotMemory('bot1', 'lib', '図書室');
  const body = makeBody('b1', 'victim', 'ミナ', 'true_killer', 200, 120);
  const actors = [
    { id: 'bystander', name: 'ソラ', x: 220, y: 125, alive: true, moving: false },
    { id: 'true_killer', name: 'カイト', x: 520, y: 120, alive: true, moving: true }, // out of vision radius
  ];

  recordBotObservation(
    mem,
    140,
    120,
    260,
    25,
    { id: 'lib', name: '図書室' },
    actors,
    [body],
    [],
    () => ({ id: 'lib', name: '図書室' })
  );

  assert.equal(mem.bodiesSeen.length, 1);
  assert.ok((mem.suspicions['bystander']?.score ?? 0) >= 30);
  assert.equal(mem.suspicions['true_killer'], undefined);

  const pick = pickBotPovSuspect(mem, new Set(['bystander', 'true_killer']));
  assert.equal(pick.suspectId, 'bystander');
});

test('recordBotHeardChat detects room-alibi contradictions against own sightings', () => {
  const mem = createBotMemory('bot1', 'lib', '図書室');
  recordBotObservation(
    mem,
    100,
    100,
    260,
    18,
    { id: 'lib', name: '図書室' },
    [{ id: 'p2', name: 'ハル', x: 160, y: 100, alive: true, moving: true }],
    [],
    [],
    () => ({ id: 'lib', name: '図書室' })
  );

  recordBotHeardChat(
    mem,
    'p2',
    'ハル',
    '私はずっと音楽室にいましたよ',
    [
      { id: 'bot1', name: 'あかね' },
      { id: 'p2', name: 'ハル' },
    ],
    ['図書室', '音楽室', '職員室']
  );

  assert.ok((mem.suspicions['p2']?.score ?? 0) >= 20);
  assert.ok(mem.suspicions['p2'].reasons.some((r) => r.includes('矛盾')));
});

test('chooseBotVoteFromMemory skips cautiously when bot has zero personal evidence', () => {
  const bot = makePlayer('bot1', 'あかね');
  const p2 = makePlayer('p2', 'レン');
  const p3 = makePlayer('p3', 'ユイ');
  const roles: Record<string, RoleId> = { bot1: 'student', p2: 'prankster', p3: 'student' };
  const emptyMem = createBotMemory('bot1');

  const vote = chooseBotVoteFromMemory(bot, 'student', emptyMem, [bot, p2, p3], roles, () => 0.4);
  assert.equal(vote, 'skip');

  const summary = summarizeBotMemoryForPrompt(emptyMem);
  assert.equal(summary.sightingsText.length, 0);
  assert.equal(summary.bodiesSeenText.length, 0);
});

test('decayBotSuspicions fades old suspicions naturally', () => {
  const mem = createBotMemory('bot1');
  mem.suspicions['p2'] = { playerId: 'p2', score: 30, reasons: ['現場付近'] };
  decayBotSuspicions(mem, 0.5);
  assert.equal(mem.suspicions['p2'].score, 15);
  decayBotSuspicions(mem, 0.2);
  assert.equal(mem.suspicions['p2'], undefined);
});
