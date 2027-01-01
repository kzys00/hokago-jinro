import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscussionQueue,
  chooseWeightedBotVote,
  generateFallbackDiscussLine,
  generateFallbackLobbyLine,
  generateVotingRemark,
  planDiscussionWave,
} from './aiDiscussion';
import { BotMemory, createBotMemory } from './botPerception';
import { ChatMessage, PhotoMeta, PlayerAppearance, PlayerState, RoleId } from './types';

const DEFAULT_APPEARANCE: PlayerAppearance = {
  color: '#e74c3c',
  genderPreset: 'neutral',
  hairStyle: 'short',
  hairColor: '#222222',
  skinTone: '#f5d2b8',
  eyeColor: '#2c3e50',
  blazerOn: true,
  layerStyle: 'none',
  layerColor: '#cccccc',
  bottomStyle: 'slacks',
  neckStyle: 'tie',
  neckColor: '#c0392b',
  sockLength: 'mid',
  accessory: 'none',
};

function makePlayers(count: number): PlayerState[] {
  const tones = ['丁寧', '元気', 'クール', '関西弁', 'おっとり', '優等生'];
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: `生徒${i}`,
    isHost: i === 0,
    isBot: i !== 0,
    toneLabel: tones[i % tones.length],
    appearance: DEFAULT_APPEARANCE,
    x: 100 + i * 20,
    y: 100,
    facing: 1,
    moving: false,
    editingBoard: false,
    alive: true,
    connected: true,
  }));
}

test('buildDiscussionQueue prioritizes witnesses, accused, newspaper photos, and scientists in 20-player match', () => {
  const players = makePlayers(20);
  const aliveBots = players.slice(1);
  const roles: Record<string, RoleId> = {};
  for (const p of players) roles[p.id] = 'student';
  roles.p5 = 'scientist';
  roles.p6 = 'newspaper';

  const memories = new Map<string, BotMemory>();
  const witnessMem = createBotMemory('p3', 'library', '図書室');
  witnessMem.bodiesSeen.push({
    bodyId: 'b1',
    victimId: 'p18',
    victimName: '生徒18',
    roomId: 'library',
    roomName: '図書室',
    atSec: 42,
    witnessedNear: [{ playerId: 'p9', playerName: '生徒9', dist: 80 }],
  });
  memories.set('p3', witnessMem);

  const chat: ChatMessage[] = [
    { id: 'c1', senderId: 'p0', senderName: '生徒0', text: '生徒9さん、さっきどこにいた？', timestamp: 1 },
  ];

  const photos: PhotoMeta[] = [
    {
      id: 'ph1',
      photoIndex: 1,
      photographerId: 'p6',
      photographerName: '生徒6',
      roomName: '図書室',
      timestamp: 100,
      elapsedSec: 38,
      width: 800,
      height: 450,
      sizeBytes: 12000,
      subjects: [{ id: 'p9', name: '生徒9', color: '#333', isBody: false }],
      shared: true,
    },
  ];

  const queue = buildDiscussionQueue({
    aliveBots,
    players,
    roles,
    memories,
    sharedPhotos: photos,
    chat,
    spokenCounts: new Map(),
    maxQueue: 12,
  });

  assert.equal(queue[0].botId, 'p3');
  assert.equal(queue[0].reasonTag, 'witness');
  const top4 = queue.slice(0, 4).map((q) => q.botId);
  assert.ok(top4.includes('p9'), 'Accused player should speak near the top');
  assert.ok(top4.includes('p6'), 'Newspaper photographer with evidence should speak near the top');
  assert.ok(top4.includes('p5'), 'Scientist should speak near the top');
});

test('planDiscussionWave paces 4-6 speakers at 1.6-3.1s intervals', () => {
  const players = makePlayers(20);
  const queue = buildDiscussionQueue({
    aliveBots: players.slice(1),
    players,
    roles: {},
    memories: new Map(),
    sharedPhotos: [],
    chat: [],
    spokenCounts: new Map(),
  });

  const waveLow = planDiscussionWave(queue, 20, () => 0);
  assert.ok(waveLow.waveSize >= 3 && waveLow.waveSize <= 6);
  assert.equal(waveLow.delayMs, 1600);

  const waveHigh = planDiscussionWave(queue, 20, () => 1);
  assert.ok(waveHigh.waveSize >= 3 && waveHigh.waveSize <= 6);
  assert.equal(waveHigh.delayMs, 3100);
});

test('generateFallbackDiscussLine and generateFallbackLobbyLine produce richer cooperative Japanese', () => {
  const players = makePlayers(6);
  const mem = createBotMemory('p1', 'art', '美術室');
  mem.sightings.push({
    playerId: 'p2',
    playerName: '生徒2',
    roomId: 'art',
    roomName: '美術室',
    atSec: 20,
    nearBody: false,
    wasMoving: true,
    count: 1,
  });

  const discuss = generateFallbackDiscussLine({
    bot: players[1],
    botRole: 'student',
    difficulty: 'normal',
    memory: mem,
    players,
    sharedPhotos: [],
    recentChat: [],
    reasonTag: 'general',
    rng: () => 0.2,
  });
  assert.ok(discuss.message.length >= 48 && discuss.message.length <= 115, `length=${discuss.message.length}: ${discuss.message}`);

  const lobbyChat = generateFallbackLobbyLine({
    bot: players[2],
    trigger: 'chat',
    playerText: 'よろしくね！',
    rng: () => 0.1,
  });
  assert.ok(lobbyChat.length >= 40 && lobbyChat.length <= 90, `length=${lobbyChat.length}: ${lobbyChat}`);

  const lobbyRule = generateFallbackLobbyLine({
    bot: players[3],
    trigger: 'rule_change',
    ruleSummary: '参加人数 12人',
    rng: () => 0.5,
  });
  assert.ok(lobbyRule.length >= 40 && lobbyRule.length <= 90, `length=${lobbyRule.length}: ${lobbyRule}`);
});

test('chooseWeightedBotVote uses photo evidence and skips without evidence', () => {
  const players = makePlayers(6);
  const roles: Record<string, RoleId> = {
    p0: 'student',
    p1: 'student',
    p2: 'prankster',
    p3: 'student',
    p4: 'student',
    p5: 'student',
  };

  // Without evidence, crew skips
  const skipVote = chooseWeightedBotVote({
    bot: players[1],
    botRole: 'student',
    difficulty: 'normal',
    memory: createBotMemory('p1'),
    alivePlayers: players,
    roles,
    sharedPhotos: [],
    rng: () => 0.2,
  });
  assert.equal(skipVote, 'skip');

  // With body photo evidence + suspicion, crew targets suspect
  const mem = createBotMemory('p1');
  mem.suspicions.p2 = { playerId: 'p2', score: 30, reasons: ['現場付近で目撃'] };
  const photo: PhotoMeta = {
    id: 'ph2',
    photoIndex: 2,
    photographerId: 'p3',
    photographerName: '生徒3',
    roomName: '廊下',
    timestamp: 200,
    elapsedSec: 50,
    width: 800,
    height: 450,
    sizeBytes: 15000,
    subjects: [
      { id: 'p5', name: '生徒5', color: '#444', isBody: true },
      { id: 'p2', name: '生徒2', color: '#e74c3c', isBody: false },
    ],
    shared: true,
  };
  const evidenceVote = chooseWeightedBotVote({
    bot: players[1],
    botRole: 'student',
    difficulty: 'hard',
    memory: mem,
    alivePlayers: players,
    roles,
    sharedPhotos: [photo],
    rng: () => 0.1,
  });
  assert.equal(evidenceVote, 'p2');
});

test('generateVotingRemark explains skip, memory suspicion, and photo-based votes', () => {
  const players = makePlayers(4);
  const skipRemark = generateVotingRemark({
    bot: players[1],
    targetId: 'skip',
  });
  assert.ok(skipRemark.includes('スキップ'));

  const mem = createBotMemory('p1');
  mem.suspicions.p2 = { playerId: 'p2', score: 42, reasons: ['現場付近で目撃'] };
  const reasonRemark = generateVotingRemark({
    bot: players[1],
    targetId: 'p2',
    targetName: '生徒2',
    memory: mem,
  });
  assert.ok(reasonRemark.includes('生徒2') && reasonRemark.includes('現場付近で目撃'));

  const photo: PhotoMeta = {
    id: 'ph3',
    photoIndex: 3,
    photographerId: 'p3',
    photographerName: '生徒3',
    roomName: '廊下',
    timestamp: 210,
    elapsedSec: 55,
    width: 800,
    height: 450,
    sizeBytes: 12000,
    subjects: [
      { id: 'p0', name: '生徒0', color: '#444', isBody: true },
      { id: 'p2', name: '生徒2', color: '#e74c3c', isBody: false },
    ],
    shared: true,
  };
  const photoRemark = generateVotingRemark({
    bot: players[1],
    targetId: 'p2',
    targetName: '生徒2',
    sharedPhotos: [photo],
  });
  assert.ok(photoRemark.includes('写真') && photoRemark.includes('生徒2'));
});
