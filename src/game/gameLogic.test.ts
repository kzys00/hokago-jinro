import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areAllLivingVotersDone,
  canAcceptMeetingVote,
  chooseBotVote,
  createSabotageState,
  evaluateWinCondition,
  filterVisibleChat,
  findNearestVent,
  formatMmSs,
  getLinkedVents,
  isActionDisabledByComms,
  killRangePx,
  remainingSecFromEnd,
  splitStringIntoChunks,
  tallyVotes,
} from './gameLogic';
import { DEFAULT_PLAYER_APPEARANCE } from './rules';
import { MeetingState, PlayerState, RoleId } from './types';

function mkPlayer(id: string, name: string, alive = true): PlayerState {
  return {
    id,
    name,
    isHost: id === 'p1',
    isBot: id !== 'p1',
    toneLabel: '丁寧',
    appearance: DEFAULT_PLAYER_APPEARANCE,
    x: 1520,
    y: 1000,
    facing: 1,
    moving: false,
    editingBoard: false,
    alive,
    connected: true,
  };
}

test('killRangePx maps short/normal/long monotonically', () => {
  assert.ok(killRangePx('short') < killRangePx('normal'));
  assert.ok(killRangePx('normal') < killRangePx('long'));
});

test('evaluateWinCondition handles crew eject, prankster parity, sabotage timeout, and tasks', () => {
  const players = [mkPlayer('p1', 'A', true), mkPlayer('p2', 'B', true), mkPlayer('p3', 'C', true)];
  const roles: Record<string, RoleId> = { p1: 'prankster', p2: 'student', p3: 'student' };

  assert.equal(evaluateWinCondition(players, roles, null, 0, 10), null);

  // Sabotage timeout -> prankster wins
  const expired = { ...createSabotageState('bell_alarm'), remainingSec: 0 };
  assert.equal(evaluateWinCondition(players, roles, expired, 0, 10)?.reason, 'sabotage_timeout');

  // All pranksters ejected -> crew wins
  const pNoPrank = [mkPlayer('p1', 'A', false), mkPlayer('p2', 'B', true), mkPlayer('p3', 'C', true)];
  assert.equal(evaluateWinCondition(pNoPrank, roles, null, 0, 10)?.winner, 'crew');

  // Parity (1 prankster vs 1 crew) -> prankster wins
  const pParity = [mkPlayer('p1', 'A', true), mkPlayer('p2', 'B', true), mkPlayer('p3', 'C', false)];
  assert.equal(evaluateWinCondition(pParity, roles, null, 0, 10)?.reason, 'prankster_parity');

  // Task completion -> crew wins
  assert.equal(evaluateWinCondition(players, roles, null, 10, 10)?.reason, 'task_complete');
});

test('tallyVotes handles clear eject, tie, skip, and dead voter exclusion', () => {
  const players = [
    mkPlayer('p1', 'あかね', true),
    mkPlayer('p2', 'ミナ', true),
    mkPlayer('p3', 'レン', true),
    mkPlayer('p4', 'ハル', false), // ghost vote must be ignored
  ];
  const roles: Record<string, RoleId> = {
    p1: 'student',
    p2: 'prankster',
    p3: 'student',
    p4: 'student',
  };

  // Clear majority on p2
  const clear = tallyVotes({ p1: 'p2', p3: 'p2', p2: 'skip', p4: 'p1' }, players, roles, true);
  assert.equal(clear.ejectedId, 'p2');
  assert.equal(clear.ejectedRole, 'prankster');
  assert.equal(clear.wasTie, false);

  // Confirm ejects OFF hides role
  const hidden = tallyVotes({ p1: 'p2', p3: 'p2' }, players, roles, false);
  assert.equal(hidden.ejectedId, 'p2');
  assert.equal(hidden.ejectedRole, null);

  // Tie ejects nobody
  const tie = tallyVotes({ p1: 'p2', p2: 'p3' }, players, roles, true);
  assert.equal(tie.ejectedId, null);
  assert.equal(tie.wasTie, true);

  // Skip wins
  const skip = tallyVotes({ p1: 'skip', p2: 'skip', p3: 'p1' }, players, roles, true);
  assert.equal(skip.ejectedId, null);
  assert.equal(skip.wasSkipped, true);
});

test('school vents form symmetric connected loops', () => {
  const linked = getLinkedVents('vent_2a');
  assert.equal(linked.length, 2);
  assert.ok(linked.some((v) => v.id === 'vent_lib'));
  assert.ok(linked.some((v) => v.id === 'vent_art'));
  assert.equal(findNearestVent(220, 196)?.id, 'vent_2a');
  assert.equal(findNearestVent(1520, 1000), null);
});

test('ghost chat isolation and comms check work strictly', () => {
  const chat = [
    { id: '1', senderId: 'p1', senderName: 'A', text: 'alive', timestamp: 1 },
    { id: '2', senderId: 'p2', senderName: 'B', text: 'ghost', timestamp: 2, ghostOnly: true },
  ];
  assert.equal(filterVisibleChat(chat, true).length, 1);
  assert.equal(filterVisibleChat(chat, false).length, 2);

  assert.equal(isActionDisabledByComms(createSabotageState('comms')), true);
  assert.equal(isActionDisabledByComms(createSabotageState('blackout')), false);
});

test('chooseBotVote never votes for self or dead players', () => {
  const alive = [mkPlayer('p1', 'A', true), mkPlayer('p2', 'B', true)];
  const roles: Record<string, RoleId> = { p1: 'student', p2: 'prankster' };
  const vote = chooseBotVote(alive[0], 'student', alive, roles, 'p2', () => 0.1);
  assert.equal(vote, 'p2');
});

test('canAcceptMeetingVote strictly rejects discussion, intro, tally, expired, duplicate, and ghost votes', () => {
  const aliveVoter = mkPlayer('p1', 'あかね', true);
  const deadVoter = mkPlayer('p2', 'ミナ', false);
  const now = 100_000;
  const baseMeeting: MeetingState = {
    phase: 'discussion',
    reason: 'emergency',
    callerId: 'p1',
    callerName: 'あかね',
    timerSec: 30,
    phaseEndAt: now + 30_000,
    phaseTotalSec: 30,
    votes: {},
    ejectedId: null,
    ejectedName: null,
    ejectedRole: null,
    tallySummary: '',
    wasTie: false,
    sharedPhotos: [],
  };

  assert.equal(canAcceptMeetingVote(baseMeeting, aliveVoter, now), false);
  assert.equal(canAcceptMeetingVote({ ...baseMeeting, phase: 'intro' }, aliveVoter, now), false);
  assert.equal(canAcceptMeetingVote({ ...baseMeeting, phase: 'tally' }, aliveVoter, now), false);

  const voting = { ...baseMeeting, phase: 'voting' as const };
  assert.equal(canAcceptMeetingVote(voting, aliveVoter, now), true);
  assert.equal(canAcceptMeetingVote(voting, deadVoter, now), false);
  assert.equal(canAcceptMeetingVote(voting, aliveVoter, now + 30_000), false);
  assert.equal(canAcceptMeetingVote({ ...voting, votes: { p1: 'skip' } }, aliveVoter, now), false);
});

test('timeout abstains are NOT counted as skip votes', () => {
  const players = [
    mkPlayer('p1', 'A', true),
    mkPlayer('p2', 'B', true),
    mkPlayer('p3', 'C', true),
    mkPlayer('p4', 'D', true),
  ];
  const roles: Record<string, RoleId> = {
    p1: 'student',
    p2: 'prankster',
    p3: 'student',
    p4: 'student',
  };
  // Only p1 voted for p2; p2, p3, p4 timed out without voting.
  const res = tallyVotes({ p1: 'p2' }, players, roles, true);
  assert.equal(res.counts.skip ?? 0, 0);
  assert.equal(res.counts.p2, 1);
  assert.equal(res.ejectedId, 'p2');
});

test('formatMmSs, remainingSecFromEnd, areAllLivingVotersDone, and chunking work cleanly', () => {
  assert.equal(formatMmSs(0), '00:00');
  assert.equal(formatMmSs(85.9), '01:25');
  assert.equal(remainingSecFromEnd(15_000, 12_500), 2.5);
  assert.equal(remainingSecFromEnd(10_000, 12_500), 0);

  const players = [mkPlayer('p1', 'A', true), mkPlayer('p2', 'B', true), mkPlayer('p3', 'C', false)];
  assert.equal(areAllLivingVotersDone(players, { p1: 'skip' }), false);
  assert.equal(areAllLivingVotersDone(players, { p1: 'skip', p2: 'p1' }), true);

  const sample = 'data:image/jpeg;base64,' + 'A'.repeat(55_000);
  const chunks = splitStringIntoChunks(sample, 20_000);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join(''), sample);
});
