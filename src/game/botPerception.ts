import { OccluderSegment } from './schoolMap';
import { BodyEvidence, PlayerState, RoleId } from './types';
import { isTargetVisible } from './visibility';

export interface BotSighting {
  playerId: string;
  playerName: string;
  roomId: string;
  roomName: string;
  atSec: number;
  nearBody: boolean;
  wasMoving: boolean;
  count: number;
}

export interface BotBodyObservation {
  bodyId: string;
  victimId: string;
  victimName: string;
  roomId: string;
  roomName: string;
  atSec: number;
  witnessedNear: Array<{ playerId: string; playerName: string; dist: number }>;
}

export interface BotRoomVisit {
  roomId: string;
  roomName: string;
  atSec: number;
}

export interface BotSuspicionEntry {
  playerId: string;
  score: number;
  reasons: string[];
}

export interface BotHeardClaim {
  speakerId: string;
  speakerName: string;
  text: string;
  mentionedIds: string[];
}

/**
 * Private first-person memory owned by a single CPU player.
 * Crew bots ONLY fill this using strict line-of-sight observations and heard meeting chat.
 * It NEVER peeks at hidden roles or across walls.
 */
export interface BotMemory {
  botId: string;
  currentRoomId: string;
  currentRoomName: string;
  recentRooms: BotRoomVisit[];
  sightings: BotSighting[];
  bodiesSeen: BotBodyObservation[];
  suspicions: Record<string, BotSuspicionEntry>;
  heardClaims: BotHeardClaim[];
}

export interface ObservedActor {
  id: string;
  name: string;
  x: number;
  y: number;
  alive: boolean;
  moving: boolean;
}

export const BOT_VISION_RADIUS_NORMAL = 290;
export const BOT_VISION_RADIUS_BLACKOUT = 155;
export const BOT_NEAR_BODY_CLOSE_PX = 105;
export const BOT_NEAR_BODY_MID_PX = 190;

const MAX_RECENT_ROOMS = 6;
const MAX_SIGHTINGS = 16;
const MAX_BODIES_SEEN = 6;
const MAX_HEARD_CLAIMS = 10;

const SUSPICION_KEYWORDS = ['怪しい', '犯人', '逃げ', 'イタズラ', 'トラップ', '現場', '死体', 'やった', '黒', '投票'];

export function createBotMemory(
  botId: string,
  initialRoomId = 'courtyard',
  initialRoomName = '中庭・時計広場'
): BotMemory {
  return {
    botId,
    currentRoomId: initialRoomId,
    currentRoomName: initialRoomName,
    recentRooms: [{ roomId: initialRoomId, roomName: initialRoomName, atSec: 0 }],
    sightings: [],
    bodiesSeen: [],
    suspicions: {},
    heardClaims: [],
  };
}

function addSuspicion(
  memory: BotMemory,
  targetId: string,
  delta: number,
  reason: string
): void {
  if (targetId === memory.botId || delta <= 0) return;
  const existing = memory.suspicions[targetId] ?? {
    playerId: targetId,
    score: 0,
    reasons: [],
  };
  existing.score = Math.min(100, existing.score + delta);
  if (!existing.reasons.includes(reason)) {
    existing.reasons.push(reason);
    if (existing.reasons.length > 4) existing.reasons.shift();
  }
  memory.suspicions[targetId] = existing;
}

/**
 * Samples strictly what this single bot can see right now with raycast LOS.
 * Zero access to rolesMap — crew CPUs genuinely observe who walks where.
 */
export function recordBotObservation(
  memory: BotMemory,
  botX: number,
  botY: number,
  visionRadius: number,
  elapsedSec: number,
  currentRoom: { id: string; name: string },
  actors: ObservedActor[],
  bodies: BodyEvidence[],
  visionSegments: OccluderSegment[],
  resolveRoomName: (x: number, y: number) => { id: string; name: string }
): void {
  const sec = Math.max(0, Math.round(elapsedSec));
  memory.currentRoomId = currentRoom.id;
  memory.currentRoomName = currentRoom.name;

  const lastRoom = memory.recentRooms[memory.recentRooms.length - 1];
  if (!lastRoom || lastRoom.roomId !== currentRoom.id) {
    memory.recentRooms.push({ roomId: currentRoom.id, roomName: currentRoom.name, atSec: sec });
    if (memory.recentRooms.length > MAX_RECENT_ROOMS) {
      memory.recentRooms.shift();
    }
  } else {
    lastRoom.atSec = sec;
  }

  const eyeX = botX;
  const eyeY = botY - 16;

  // Gather currently visible living players via strict LOS
  const visibleActors: ObservedActor[] = [];
  for (const actor of actors) {
    if (!actor.alive || actor.id === memory.botId) continue;
    const dist = Math.hypot(actor.x - botX, actor.y - botY);
    if (dist > visionRadius) continue;
    if (!isTargetVisible(eyeX, eyeY, actor.x, actor.y - 16, visionRadius, visionSegments)) {
      continue;
    }
    visibleActors.push(actor);
  }

  // Gather currently visible unreported bodies via strict LOS
  const visibleBodies: BodyEvidence[] = [];
  for (const body of bodies) {
    if (body.reported) continue;
    const dist = Math.hypot(body.x - botX, body.y - botY);
    if (dist > visionRadius) continue;
    if (!isTargetVisible(eyeX, eyeY, body.x, body.y - 12, visionRadius, visionSegments)) {
      continue;
    }
    visibleBodies.push(body);
  }

  // Record player sightings
  for (const actor of visibleActors) {
    const room = resolveRoomName(actor.x, actor.y);
    const nearAnyBody = visibleBodies.some(
      (b) => Math.hypot(actor.x - b.x, actor.y - b.y) <= BOT_NEAR_BODY_MID_PX
    );
    const existing = memory.sightings.find(
      (s) => s.playerId === actor.id && s.roomId === room.id && sec - s.atSec <= 10
    );
    if (existing) {
      existing.atSec = sec;
      existing.count += 1;
      existing.wasMoving = existing.wasMoving || actor.moving;
      existing.nearBody = existing.nearBody || nearAnyBody;
    } else {
      memory.sightings.push({
        playerId: actor.id,
        playerName: actor.name,
        roomId: room.id,
        roomName: room.name,
        atSec: sec,
        nearBody: nearAnyBody,
        wasMoving: actor.moving,
        count: 1,
      });
      if (memory.sightings.length > MAX_SIGHTINGS) {
        memory.sightings.shift();
      }
    }
  }

  // Record body discoveries & strictly-visible nearby suspects (may suspect innocent bystander!)
  for (const body of visibleBodies) {
    const alreadyLogged = memory.bodiesSeen.find((b) => b.bodyId === body.id);
    const nearList: Array<{ playerId: string; playerName: string; dist: number }> = [];
    for (const actor of visibleActors) {
      const dist = Math.round(Math.hypot(actor.x - body.x, actor.y - body.y));
      if (dist <= BOT_NEAR_BODY_MID_PX) {
        nearList.push({ playerId: actor.id, playerName: actor.name, dist });
        if (!alreadyLogged) {
          const boost = dist <= BOT_NEAR_BODY_CLOSE_PX ? 38 : 22;
          addSuspicion(
            memory,
            actor.id,
            boost,
            `${body.roomName}のトラップ現場付近で目撃`
          );
        }
      }
    }

    if (!alreadyLogged) {
      memory.bodiesSeen.push({
        bodyId: body.id,
        victimId: body.victimId,
        victimName: body.victimName,
        roomId: body.roomId,
        roomName: body.roomName,
        atSec: sec,
        witnessedNear: nearList,
      });
      if (memory.bodiesSeen.length > MAX_BODIES_SEEN) {
        memory.bodiesSeen.shift();
      }
    }
  }
}

/**
 * Updates a bot's perception when another player speaks in meeting chat.
 * Detects direct accusations and room-alibi contradictions against the bot's own sightings.
 */
export function recordBotHeardChat(
  memory: BotMemory,
  speakerId: string,
  speakerName: string,
  text: string,
  players: Array<{ id: string; name: string }>,
  allRoomNames: string[] = []
): void {
  if (speakerId === memory.botId || !text.trim()) return;

  const mentionedIds: string[] = [];
  for (const p of players) {
    if (p.id === speakerId || p.id === memory.botId) continue;
    if (text.includes(p.name)) {
      mentionedIds.push(p.id);
    }
  }

  memory.heardClaims.push({
    speakerId,
    speakerName,
    text: text.slice(0, 80),
    mentionedIds,
  });
  if (memory.heardClaims.length > MAX_HEARD_CLAIMS) {
    memory.heardClaims.shift();
  }

  const hasSuspiciousTone = SUSPICION_KEYWORDS.some((kw) => text.includes(kw));
  const hasVouchTone = ['一緒', '白', '安全', '大丈夫', '信じ'].some((kw) => text.includes(kw));
  if (hasSuspiciousTone && mentionedIds.length > 0) {
    for (const targetId of mentionedIds) {
      addSuspicion(memory, targetId, 12, `${speakerName}が言及`);
    }
  } else if (hasVouchTone && mentionedIds.length > 0) {
    for (const targetId of mentionedIds) {
      const entry = memory.suspicions[targetId];
      if (entry) {
        entry.score = Math.max(0, entry.score - 10);
        if (entry.score < 5) delete memory.suspicions[targetId];
      }
    }
  }

  // Check if speaker claims a room that contradicts this bot's most recent sighting of them
  if (allRoomNames.length > 0) {
    const claimedRoom = allRoomNames.find((rn) => text.includes(rn));
    if (claimedRoom && (text.includes('私') || text.includes('僕') || text.includes('俺') || text.includes('ワイ') || text.includes('ずっと') || text.includes('いた'))) {
      const latestSighting = [...memory.sightings]
        .reverse()
        .find((s) => s.playerId === speakerId);
      if (latestSighting && latestSighting.roomName !== claimedRoom && !text.includes(latestSighting.roomName)) {
        addSuspicion(
          memory,
          speakerId,
          24,
          `証言(${claimedRoom})と目撃(${latestSighting.roomName})が矛盾`
        );
      }
    }
  }
}

export function decayBotSuspicions(memory: BotMemory, factor = 0.72): void {
  for (const key of Object.keys(memory.suspicions)) {
    const entry = memory.suspicions[key];
    entry.score = Math.round(entry.score * factor);
    if (entry.score < 5) {
      delete memory.suspicions[key];
    }
  }
  memory.heardClaims = [];
}

export interface PovSuspectPick {
  suspectId: string | null;
  confidence: number; // 0..100
  reason: string;
}

/**
 * Picks a bot's own suspect purely from its private POV memory.
 * Returns null if the bot has insufficient evidence (avoids psychic guessing).
 */
export function pickBotPovSuspect(
  memory: BotMemory,
  aliveCandidateIds: Set<string>,
  threshold = 22
): PovSuspectPick {
  let bestId: string | null = null;
  let bestScore = 0;
  let bestReason = '';

  for (const [id, entry] of Object.entries(memory.suspicions)) {
    if (id === memory.botId || !aliveCandidateIds.has(id)) continue;
    if (entry.score > bestScore) {
      bestScore = entry.score;
      bestId = id;
      bestReason = entry.reasons[entry.reasons.length - 1] ?? '怪しい動きを目撃';
    }
  }

  if (!bestId || bestScore < threshold) {
    return { suspectId: null, confidence: bestScore, reason: '決定的な目撃情報なし' };
  }
  return { suspectId: bestId, confidence: bestScore, reason: bestReason };
}

/**
 * Builds a concise Japanese summary of a bot's private first-person memory
 * suitable for sending to the server-side Gemini CPU endpoint.
 */
export function summarizeBotMemoryForPrompt(memory: BotMemory, maxSightings = 8): {
  currentRoom: string;
  visitedRooms: string[];
  sightingsText: string[];
  bodiesSeenText: string[];
  topSuspicions: Array<{ playerId: string; score: number; reasons: string[] }>;
} {
  const recentSightings = memory.sightings.slice(-maxSightings).reverse();
  const sightingsText = recentSightings.map((s) => {
    const tag = s.nearBody ? '【トラップ現場付近!】' : '';
    return `${s.roomName}で${s.playerName}を目撃${tag}（${s.count}回）`;
  });

  const bodiesSeenText = memory.bodiesSeen.slice(-3).map((b) => {
    if (b.witnessedNear.length === 0) {
      return `${b.roomName}で${b.victimName}のトラップを発見（近くに他生徒は見えなかった）`;
    }
    const names = b.witnessedNear.map((w) => `${w.playerName}(${w.dist}px)`).join('・');
    return `${b.roomName}で${b.victimName}のトラップを発見（すぐ近くに${names}が見えた）`;
  });

  const topSuspicions = Object.values(memory.suspicions)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((e) => ({ playerId: e.playerId, score: e.score, reasons: e.reasons.slice(0, 3) }));

  return {
    currentRoom: memory.currentRoomName,
    visitedRooms: memory.recentRooms.map((r) => r.roomName),
    sightingsText,
    bodiesSeenText,
    topSuspicions,
  };
}

/**
 * Honest POV-driven vote selector (used when offline or unit-tested).
 * Crew CPUs only vote for someone inside their own suspicion memory; otherwise mostly skip.
 */
export function chooseBotVoteFromMemory(
  bot: PlayerState,
  botRole: RoleId,
  memory: BotMemory | undefined,
  alivePlayers: PlayerState[],
  roles: Record<string, RoleId>,
  rng: () => number = Math.random
): string {
  const candidates = alivePlayers.filter((p) => p.id !== bot.id);
  if (candidates.length === 0) return 'skip';
  const candSet = new Set(candidates.map((p) => p.id));

  if (botRole === 'prankster') {
    const crew = candidates.filter((p) => roles[p.id] !== 'prankster');
    if (memory) {
      const pov = pickBotPovSuspect(memory, new Set(crew.map((c) => c.id)), 12);
      if (pov.suspectId && rng() < 0.68) return pov.suspectId;
    }
    if (crew.length > 0 && rng() < 0.42) {
      return crew[Math.floor(rng() * crew.length)].id;
    }
    return 'skip';
  }

  if (memory) {
    const pov = pickBotPovSuspect(memory, candSet, 22);
    if (pov.suspectId) {
      const voteChance = Math.min(0.88, 0.42 + pov.confidence * 0.006);
      if (rng() < voteChance) return pov.suspectId;
    }
  }

  // Without personal evidence, crew mostly skips rather than guessing psychically
  if (rng() < 0.82) return 'skip';
  return candidates[Math.floor(rng() * candidates.length)].id;
}
