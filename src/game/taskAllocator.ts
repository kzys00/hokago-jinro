import { isTaskAllocatable, TASK_REGISTRY, TaskDefinition } from './taskRegistry';
import { LobbyRules, MapId, PlayerTaskProgress } from './types';

export interface PlayerTaskAllocation {
  taskIds: string[];
  commonTaskIds: string[];
}

export interface MatchTaskAllocation {
  mapId: MapId;
  poolIds: string[];
  commonTaskIds: string[];
  byPlayer: Record<string, PlayerTaskAllocation>;
  tasksTotalPerPlayer: number;
  totalTeamTasks: number;
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/** Builds the map-scoped eligible pool = implemented common tasks + implemented mapId tasks. */
export function buildTaskPoolForMap(
  mapId: MapId,
  registry: TaskDefinition[] = TASK_REGISTRY
): { all: TaskDefinition[]; common: TaskDefinition[]; mapSpecific: TaskDefinition[] } {
  const common: TaskDefinition[] = [];
  const mapSpecific: TaskDefinition[] = [];
  const seen = new Set<string>();

  for (const def of registry) {
    if (!isTaskAllocatable(def)) continue;
    if (seen.has(def.id)) continue;
    if (def.scope === 'common') {
      seen.add(def.id);
      common.push(def);
    } else if (def.scope === 'map' && def.mapId === mapId) {
      seen.add(def.id);
      mapSpecific.push(def);
    }
  }

  return {
    all: [...common, ...mapSpecific],
    common,
    mapSpecific,
  };
}

/**
 * Host-authoritative Among Us–style allocator:
 * - Picks `commonTaskCount` (0..3) common tasks identically for ALL players.
 * - Fills up to `individualTaskCount` (1..10) unique remaining tasks per player from pool \ common.
 * - Never assigns unimplemented tasks or incomplete carry definitions.
 * - Gracefully caps counts when the implemented pool is smaller than the lobby rule request.
 */
export function allocateTasksForMatch(
  playerIds: string[],
  rules: Pick<LobbyRules, 'mapId' | 'commonTaskCount' | 'individualTaskCount'>,
  rng: () => number = Math.random,
  registry: TaskDefinition[] = TASK_REGISTRY,
  crewPlayerIds?: string[]
): MatchTaskAllocation {
  const pool = buildTaskPoolForMap(rules.mapId, registry);
  const poolIds = pool.all.map((t) => t.id);

  const requestedCommon = Math.max(0, Math.min(3, Math.round(rules.commonTaskCount)));
  const requestedIndividual = Math.max(1, Math.min(10, Math.round(rules.individualTaskCount)));

  const commonCandidates = shuffleInPlace(
    pool.common.map((t) => t.id),
    rng
  );
  const actualCommonCount = Math.min(requestedCommon, commonCandidates.length);
  const commonTaskIds = commonCandidates.slice(0, actualCommonCount);
  const commonSet = new Set(commonTaskIds);

  const remainingPool = poolIds.filter((id) => !commonSet.has(id));
  const actualIndividualCount = Math.min(requestedIndividual, remainingPool.length);

  const byPlayer: Record<string, PlayerTaskAllocation> = {};
  for (const pid of playerIds) {
    const pickedIndividual = shuffleInPlace([...remainingPool], rng).slice(0, actualIndividualCount);
    byPlayer[pid] = {
      taskIds: [...commonTaskIds, ...pickedIndividual],
      commonTaskIds: [...commonTaskIds],
    };
  }

  const tasksTotalPerPlayer = commonTaskIds.length + actualIndividualCount;
  const crewCount = crewPlayerIds ? crewPlayerIds.length : playerIds.length;
  const totalTeamTasks = Math.max(0, crewCount * tasksTotalPerPlayer);

  return {
    mapId: rules.mapId,
    poolIds,
    commonTaskIds,
    byPlayer,
    tasksTotalPerPlayer,
    totalTeamTasks,
  };
}

/** Converts private packet task IDs into runtime local checklist progress entries. */
export function buildProgressListFromPacket(
  taskIds: string[],
  commonTaskIds: string[]
): PlayerTaskProgress[] {
  const commonSet = new Set(commonTaskIds);
  const seen = new Set<string>();
  const out: PlayerTaskProgress[] = [];
  for (const taskId of taskIds) {
    if (seen.has(taskId)) continue;
    seen.add(taskId);
    out.push({
      taskId,
      stage: 'todo',
      isCommon: commonSet.has(taskId),
    });
  }
  return out;
}
