import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allocateTasksForMatch,
  buildProgressListFromPacket,
  buildTaskPoolForMap,
} from './taskAllocator';
import { TaskDefinition } from './taskRegistry';
import { MapId } from './types';

function makeStubTask(
  id: string,
  scope: 'common' | 'map',
  opts: Partial<TaskDefinition> = {}
): TaskDefinition {
  return {
    id,
    title: id,
    shortLabel: id,
    scope,
    mapId: scope === 'map' ? (opts.mapId ?? ('m1' as MapId)) : undefined,
    isCarry: opts.isCarry ?? false,
    carryVisual: opts.carryVisual,
    startZones: opts.startZones ?? [
      { id: `${id}_s`, roomId: 'class_2a', roomName: '2年A組', label: 'A', x: 100, y: 100 },
    ],
    targetZones: opts.targetZones,
    engineTags: opts.engineTags ?? ['dragSnap'],
    difficulty: 1,
    estimatedSec: 8,
    implemented: opts.implemented ?? true,
    mount: opts.mount ?? (() => () => {}),
  };
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

test('buildTaskPoolForMap includes only implemented common + matching map tasks', () => {
  const registry: TaskDefinition[] = [
    makeStubTask('c1', 'common'),
    makeStubTask('c_unimpl', 'common', { implemented: false }),
    makeStubTask('c_carry_broken', 'common', { isCarry: true, targetZones: [] }),
    makeStubTask('c_no_zone', 'common', { startZones: [] }),
    makeStubTask('m1_a', 'map', { mapId: 'm1' }),
    makeStubTask('m2_a', 'map', { mapId: 'm2' }),
  ];

  const pool = buildTaskPoolForMap('m1', registry);
  assert.deepEqual(
    pool.all.map((t) => t.id),
    ['c1', 'm1_a']
  );
  assert.deepEqual(
    pool.common.map((t) => t.id),
    ['c1']
  );
  assert.deepEqual(
    pool.mapSpecific.map((t) => t.id),
    ['m1_a']
  );
});

test('allocateTasksForMatch gives identical common task IDs and duplicate-free individual tasks', () => {
  const registry: TaskDefinition[] = [
    makeStubTask('c1', 'common'),
    makeStubTask('c2', 'common'),
    makeStubTask('c3', 'common'),
    makeStubTask('m1_1', 'map', { mapId: 'm1' }),
    makeStubTask('m1_2', 'map', { mapId: 'm1' }),
    makeStubTask('m1_3', 'map', { mapId: 'm1' }),
    makeStubTask('m2_other', 'map', { mapId: 'm2' }),
  ];

  const players = ['p1', 'p2', 'p3', 'p4'];
  const alloc = allocateTasksForMatch(
    players,
    { mapId: 'm1', commonTaskCount: 2, individualTaskCount: 3 },
    createSeededRng(42),
    registry,
    ['p1', 'p2', 'p3']
  );

  assert.equal(alloc.commonTaskIds.length, 2);
  assert.equal(alloc.tasksTotalPerPlayer, 5);
  assert.equal(alloc.totalTeamTasks, 15);

  for (const pid of players) {
    const entry = alloc.byPlayer[pid];
    assert.deepEqual(entry.commonTaskIds, alloc.commonTaskIds);
    assert.equal(entry.taskIds.length, 5);
    assert.equal(new Set(entry.taskIds).size, 5);
    assert.ok(!entry.taskIds.includes('m2_other'));
    for (const cid of alloc.commonTaskIds) {
      assert.ok(entry.taskIds.includes(cid));
    }
  }
});

test('allocateTasksForMatch caps gracefully when implemented pool is smaller than requested counts', () => {
  const registry: TaskDefinition[] = [
    makeStubTask('c1', 'common'),
    makeStubTask('c2', 'common', {
      isCarry: true,
      targetZones: [{ id: 't1', roomId: 'staff', roomName: '職員室', label: '机', x: 200, y: 200 }],
    }),
    makeStubTask('m1_1', 'map', { mapId: 'm1' }),
  ];

  const alloc = allocateTasksForMatch(
    ['p1', 'p2'],
    { mapId: 'm1', commonTaskCount: 3, individualTaskCount: 8 },
    createSeededRng(7),
    registry
  );

  assert.equal(alloc.commonTaskIds.length, 2);
  assert.equal(alloc.tasksTotalPerPlayer, 3);
  assert.equal(alloc.totalTeamTasks, 6);
  for (const pid of ['p1', 'p2']) {
    assert.equal(alloc.byPlayer[pid].taskIds.length, 3);
    assert.equal(new Set(alloc.byPlayer[pid].taskIds).size, 3);
  }
});

test('buildProgressListFromPacket tags common tasks and deduplicates IDs', () => {
  const list = buildProgressListFromPacket(['c1', 'm1_1', 'c1'], ['c1']);
  assert.deepEqual(list, [
    { taskId: 'c1', stage: 'todo', isCommon: true },
    { taskId: 'm1_1', stage: 'todo', isCommon: false },
  ]);
});
