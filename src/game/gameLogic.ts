import {
  BodyEvidence,
  ChatMessage,
  KillRangeId,
  MeetingState,
  PlayerState,
  RoleId,
  SabotageId,
  SabotageState,
  WinReason,
  WinTeam,
} from './types';
import {
  EMERGENCY_BELL_POS,
  LOCKABLE_DOORS,
  SABOTAGE_PANELS,
  SCHOOL_VENTS,
  SabotagePanelDef,
  VentDef,
} from './schoolMap';

export const REPORT_RANGE_PX = 128;
export const EMERGENCY_RANGE_PX = 136;
export const VENT_RANGE_PX = 84;
export const REPAIR_RANGE_PX = 96;
export const PHOTO_RANGE_PX = 310;

export const SABOTAGE_COOLDOWN_SEC = 22;
export const BELL_ALARM_DURATION_SEC = 40;
export const DOOR_LOCK_DURATION_SEC = 10;
export const PHOTO_COOLDOWN_SEC = 14;
export const ENGINEER_VENT_COOLDOWN_SEC = 18;
export const ENGINEER_VENT_MAX_SEC = 12;
export const SCIENTIST_VITALS_MAX_SEC = 15;

export function killRangePx(range: KillRangeId): number {
  if (range === 'short') return 78;
  if (range === 'long') return 154;
  return 112;
}

export interface WinEvaluation {
  winner: WinTeam;
  reason: WinReason;
  reasonText: string;
}

/** Pure win-condition evaluator checked after eliminations, ejects, sabotage ticks, and tasks. */
export function evaluateWinCondition(
  players: PlayerState[],
  roles: Record<string, RoleId>,
  sabotage: SabotageState | null,
  tasksCompleted: number,
  tasksTotal: number
): WinEvaluation | null {
  if (sabotage && sabotage.id === 'bell_alarm' && sabotage.remainingSec !== null && sabotage.remainingSec <= 0) {
    return {
      winner: 'prankster',
      reason: 'sabotage_timeout',
      reasonText: '非常ベルが鳴り止まず、下校時刻になってしまいました！',
    };
  }

  let alivePranksters = 0;
  let aliveCrew = 0;
  for (const p of players) {
    if (!p.alive) continue;
    if (roles[p.id] === 'prankster') alivePranksters++;
    else aliveCrew++;
  }

  if (alivePranksters === 0 && players.length > 0) {
    return {
      winner: 'crew',
      reason: 'crew_eject',
      reasonText: 'すべてのイタズラ屋を突き止めました！',
    };
  }

  if (alivePranksters > 0 && alivePranksters >= aliveCrew) {
    return {
      winner: 'prankster',
      reason: 'prankster_parity',
      reasonText: 'イタズラ屋が生徒陣営の過半数に達しました！',
    };
  }

  if (tasksTotal > 0 && tasksCompleted >= tasksTotal) {
    return {
      winner: 'crew',
      reason: 'task_complete',
      reasonText: 'すべての放課後タスクを完了しました！',
    };
  }

  return null;
}

export interface VoteTallyResult {
  ejectedId: string | null;
  ejectedName: string | null;
  ejectedRole: RoleId | null;
  wasTie: boolean;
  wasSkipped: boolean;
  counts: Record<string, number>;
  summary: string;
}

/** Deterministic Among Us–style vote tally (skip/tie ejects nobody). */
export function tallyVotes(
  votes: Record<string, string>,
  players: PlayerState[],
  roles: Record<string, RoleId>,
  confirmEjects: boolean
): VoteTallyResult {
  const aliveSet = new Set(players.filter((p) => p.alive).map((p) => p.id));
  const counts: Record<string, number> = {};

  for (const [voterId, targetId] of Object.entries(votes)) {
    if (!aliveSet.has(voterId)) continue;
    if (targetId !== 'skip' && !aliveSet.has(targetId)) continue;
    counts[targetId] = (counts[targetId] ?? 0) + 1;
  }

  let topKey: string | null = null;
  let topCount = 0;
  let tied = false;
  for (const [targetId, cnt] of Object.entries(counts)) {
    if (cnt > topCount) {
      topCount = cnt;
      topKey = targetId;
      tied = false;
    } else if (cnt === topCount && cnt > 0) {
      tied = true;
    }
  }

  if (!topKey || topCount === 0) {
    return {
      ejectedId: null,
      ejectedName: null,
      ejectedRole: null,
      wasTie: false,
      wasSkipped: true,
      counts,
      summary: '誰も投票しなかったため、追放はありませんでした。',
    };
  }

  if (tied) {
    return {
      ejectedId: null,
      ejectedName: null,
      ejectedRole: null,
      wasTie: true,
      wasSkipped: false,
      counts,
      summary: '同票のため、今回の追放は見送られました。',
    };
  }

  if (topKey === 'skip') {
    return {
      ejectedId: null,
      ejectedName: null,
      ejectedRole: null,
      wasTie: false,
      wasSkipped: true,
      counts,
      summary: 'スキップが多数決で選ばれ、追放は見送られました。',
    };
  }

  const victim = players.find((p) => p.id === topKey);
  const role = roles[topKey] ?? 'student';
  const name = victim?.name ?? '生徒';
  const roleLabel =
    role === 'prankster'
      ? 'イタズラ屋'
      : role === 'newspaper'
      ? '新聞部'
      : role === 'engineer'
      ? '整備委員'
      : role === 'scientist'
      ? '保健委員'
      : '一般生徒';

  const summary = confirmEjects
    ? `${name} は停学（追放）になりました。正体は「${roleLabel}」でした。`
    : `${name} は停学（追放）になりました。（役職は非公開）`;

  return {
    ejectedId: topKey,
    ejectedName: name,
    ejectedRole: confirmEjects ? role : null,
    wasTie: false,
    wasSkipped: false,
    counts,
    summary,
  };
}

export function getVentById(id: string): VentDef | undefined {
  return SCHOOL_VENTS.find((v) => v.id === id);
}

export function getLinkedVents(ventId: string): VentDef[] {
  const origin = getVentById(ventId);
  if (!origin) return [];
  return origin.links
    .map((id) => getVentById(id))
    .filter((v): v is VentDef => Boolean(v));
}

export function findNearestVent(x: number, y: number, maxDist = VENT_RANGE_PX): VentDef | null {
  let best: VentDef | null = null;
  let bestD = maxDist;
  for (const v of SCHOOL_VENTS) {
    const d = Math.hypot(v.x - x, v.y - y);
    if (d <= bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

export function findNearestBody(
  x: number,
  y: number,
  bodies: BodyEvidence[],
  maxDist = REPORT_RANGE_PX
): BodyEvidence | null {
  let best: BodyEvidence | null = null;
  let bestD = maxDist;
  for (const b of bodies) {
    if (b.reported) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d <= bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function findNearestTarget(
  x: number,
  y: number,
  localId: string,
  players: PlayerState[],
  excludeIds: Set<string>,
  maxDist: number
): PlayerState | null {
  let best: PlayerState | null = null;
  let bestD = maxDist;
  for (const p of players) {
    if (!p.alive || p.id === localId || excludeIds.has(p.id)) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function findNearestSabotagePanel(
  x: number,
  y: number,
  sabotage: SabotageState | null,
  maxDist = REPAIR_RANGE_PX
): SabotagePanelDef | null {
  if (!sabotage || sabotage.id === 'door_lock') return null;
  let best: SabotagePanelDef | null = null;
  let bestD = maxDist;
  for (const panel of SABOTAGE_PANELS) {
    if (panel.sabotageId !== sabotage.id) continue;
    const d = Math.hypot(panel.x - x, panel.y - y);
    if (d <= bestD) {
      bestD = d;
      best = panel;
    }
  }
  return best;
}

export function isNearEmergencyBell(x: number, y: number, maxDist = EMERGENCY_RANGE_PX): boolean {
  return Math.hypot(EMERGENCY_BELL_POS.x - x, EMERGENCY_BELL_POS.y - y) <= maxDist;
}

export function isActionDisabledByComms(sabotage: SabotageState | null): boolean {
  return sabotage?.id === 'comms';
}

export function createSabotageState(
  id: SabotageId,
  now = Date.now(),
  wing: 'north' | 'mid' | 'south' = 'north'
): SabotageState {
  if (id === 'blackout') {
    return {
      id,
      startedAt: now,
      remainingSec: null,
      label: '停電発生 — 放送室の配電盤を復旧',
    };
  }
  if (id === 'bell_alarm') {
    return {
      id,
      startedAt: now,
      remainingSec: BELL_ALARM_DURATION_SEC,
      label: '非常ベル暴走 — 職員室/昇降口で解除',
    };
  }
  if (id === 'comms') {
    return {
      id,
      startedAt: now,
      remainingSec: null,
      label: '放送設備妨害 — 理科室でリセット',
    };
  }
  const wingLabel = wing === 'north' ? '北校舎' : wing === 'mid' ? '中央棟' : '南校舎';
  return {
    id: 'door_lock',
    startedAt: now,
    remainingSec: DOOR_LOCK_DURATION_SEC,
    lockedDoorIds: LOCKABLE_DOORS.filter((d) => d.wing === wing).map((d) => d.id),
    label: `教室ロック（${wingLabel}）`,
  };
}

/** Strict ghost chat isolation: living players never see ghostOnly messages. */
export function filterVisibleChat(chat: ChatMessage[], localAlive: boolean): ChatMessage[] {
  if (!localAlive) return chat;
  return chat.filter((m) => !m.ghostOnly);
}

/** Simple personality-toned meeting chat remarks for solo/CPU deduction flavor. */
export function generateBotMeetingRemark(
  bot: PlayerState,
  isPrankster: boolean,
  reportedVictimName: string | undefined,
  reportedRoomName: string | undefined,
  rng: () => number = Math.random
): string {
  const tone = bot.toneLabel ?? '丁寧';
  const room = reportedRoomName ?? '校舎のどこか';
  const victim = reportedVictimName ?? '誰か';

  const byTone: Record<string, string[]> = {
    丁寧: [
      `${room}付近にいた方はいらっしゃいますか？`,
      `まずは情報整理をしましょう。焦らず話したいです。`,
      isPrankster
        ? `私はさっき別の部屋を回っていましたよ。`
        : `${victim}さん、さっきまで元気だったのに…`,
    ],
    元気: [
      `えっ、${room}でイタズラのトラップ！？誰の仕業だ〜！`,
      `怪しい人いたらすぐ教えて！`,
      isPrankster ? `俺はずっと反対側走ってたぞ！` : `うーん、まだ確証ないなぁ。`,
    ],
    クール: [
      `…${room}か。動線を整理しよう。`,
      `情報が足りないなら今回はスキップも手だ。`,
      isPrankster ? `俺を疑うなら根拠を出してくれ。` : `静かに状況を見極める。`,
    ],
    おっとり: [
      `ひゃあ〜、${room}でそんなことがあったんですねぇ。`,
      `まだ誰が怪しいか全然わからないです〜。`,
      isPrankster ? `私はのんびり歩いてただけですよ〜。` : `みんなで協力して見つけようね。`,
    ],
    優等生: [
      `${room}の出入りを確認しましょう。規律ある議論を。`,
      `証言が食い違っている人に注目すべきです。`,
      isPrankster ? `アリバイならあります。冷静に判断しましょう。` : `次は固まって行動するのも有効です。`,
    ],
    文系: [
      `…夕暮れの${room}で起きた事件、というわけですね。`,
      `誰かの沈黙が少し気になりますね…。`,
      isPrankster ? `私ですか？本棚を見ていただけですが。` : `手がかりを丁寧に拾いましょう。`,
    ],
    関西弁: [
      `うわ、${room}かいな！えらいこっちゃな〜`,
      `誰か近くにいたやつおらへんのか？`,
      isPrankster ? `ワイは全然ちゃうとこにおったで！` : `まだ決めつけんほうがええかもな〜`,
    ],
  };

  const pool = byTone[tone] ?? byTone['丁寧'];
  return pool[Math.floor(rng() * pool.length)];
}

/** Smart CPU voting choice honoring role allegiance & suspicion hints. */
export function chooseBotVote(
  bot: PlayerState,
  botRole: RoleId,
  alivePlayers: PlayerState[],
  roles: Record<string, RoleId>,
  suspectId: string | null,
  rng: () => number = Math.random
): string {
  const candidates = alivePlayers.filter((p) => p.id !== bot.id);
  if (candidates.length === 0) return 'skip';

  if (botRole === 'prankster') {
    const crew = candidates.filter((p) => roles[p.id] !== 'prankster');
    if (suspectId && crew.some((p) => p.id === suspectId) && rng() < 0.72) {
      return suspectId;
    }
    if (crew.length > 0 && rng() < 0.55) {
      return crew[Math.floor(rng() * crew.length)].id;
    }
    return 'skip';
  }

  // Crew biases strongly toward a witnessed suspect, otherwise cautious skip/vote.
  if (suspectId && candidates.some((p) => p.id === suspectId) && rng() < 0.65) {
    return suspectId;
  }
  if (rng() < 0.52) {
    return 'skip';
  }
  return candidates[Math.floor(rng() * candidates.length)].id;
}

/** Format seconds into MM:SS string for timers and photo timestamps. */
export function formatMmSs(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Compute smooth remaining seconds from host-authoritative Unix ms timestamp. */
export function remainingSecFromEnd(phaseEndAt: number, now = Date.now()): number {
  return Math.max(0, (phaseEndAt - now) / 1000);
}

/**
 * Strict host-side validation for vote packets.
 * Rejects votes sent during discussion/intro/tally, after timer expiry, from dead players, or duplicates.
 */
export function canAcceptMeetingVote(
  meeting: MeetingState | null,
  voter: PlayerState | undefined,
  now = Date.now()
): boolean {
  if (!meeting || meeting.phase !== 'voting') return false;
  if (!voter || !voter.alive) return false;
  if (meeting.votes[voter.id] !== undefined) return false;
  if (now >= meeting.phaseEndAt) return false;
  return true;
}

/** Returns true when every living connected player has confirmed a vote or skip. */
export function areAllLivingVotersDone(
  players: PlayerState[],
  votes: Record<string, string>
): boolean {
  const living = players.filter((p) => p.alive && p.connected);
  if (living.length === 0) return false;
  return living.every((p) => votes[p.id] !== undefined);
}

export const PHOTO_CHUNK_CHAR_SIZE = 20_000;

/** Split a large base64 dataUrl into safe WebRTC chunks. */
export function splitStringIntoChunks(str: string, chunkSize = PHOTO_CHUNK_CHAR_SIZE): string[] {
  if (str.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < str.length; i += chunkSize) {
    out.push(str.slice(i, i + chunkSize));
  }
  return out;
}
