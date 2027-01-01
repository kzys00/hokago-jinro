import { BotMemory } from './botPerception';
import {
  ChatMessage,
  CpuDifficulty,
  LobbyRules,
  PhotoMeta,
  PlayerState,
  RoleId,
} from './types';

export interface DiscussionQueueItem {
  botId: string;
  priority: number;
  reasonTag: 'witness' | 'accused' | 'photo' | 'scientist' | 'reply' | 'caller' | 'general';
  focusHint: string;
}

export interface DiscussionWavePlan {
  waveSize: number;
  delayMs: number;
  items: DiscussionQueueItem[];
}

export interface PhotoEvidenceSummary {
  photographerName: string;
  roomName: string;
  elapsedSec: number;
  subjectsText: string;
}

export function summarizePhotosForPrompt(photos: PhotoMeta[], maxItems = 4): PhotoEvidenceSummary[] {
  return photos.slice(-maxItems).map((p) => {
    const names = p.subjects.map((s) => (s.isBody ? `${s.name}(現場!)` : s.name)).join('・');
    return {
      photographerName: p.photographerName,
      roomName: p.roomName,
      elapsedSec: Math.max(0, Math.round(p.elapsedSec)),
      subjectsText: names || '人物なし',
    };
  });
}

function getMentionedIds(text: string, players: PlayerState[]): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  for (const p of players) {
    if (p.name && text.includes(p.name)) {
      out.add(p.id);
    }
  }
  return out;
}

/**
 * Builds a prioritized discussion queue for up to 20 players so that
 * witnesses, accused/mentioned players, newspaper photographers with evidence,
 * scientists, and reply targets speak naturally before general students.
 */
export function buildDiscussionQueue(params: {
  aliveBots: PlayerState[];
  players: PlayerState[];
  roles: Record<string, RoleId>;
  memories: Map<string, BotMemory>;
  sharedPhotos: PhotoMeta[];
  chat: ChatMessage[];
  callerId?: string;
  spokenCounts: Map<string, number>;
  lastSpeakerId?: string;
  maxQueue?: number;
}): DiscussionQueueItem[] {
  const {
    aliveBots,
    players,
    roles,
    memories,
    sharedPhotos,
    chat,
    callerId,
    spokenCounts,
    lastSpeakerId,
    maxQueue = 12,
  } = params;

  const latestMsg = [...chat].reverse().find((m) => !m.system && !m.ghostOnly);
  const recentText = chat
    .filter((m) => !m.system && !m.ghostOnly)
    .slice(-4)
    .map((m) => m.text)
    .join(' ');
  const accusedIds = getMentionedIds(recentText, players);
  const latestMentionedIds = latestMsg ? getMentionedIds(latestMsg.text, players) : new Set<string>();
  const photoSenders = new Set(sharedPhotos.map((p) => p.photographerId));

  const ranked: DiscussionQueueItem[] = aliveBots.map((bot) => {
    const role = roles[bot.id] ?? 'student';
    const mem = memories.get(bot.id);
    const spoken = spokenCounts.get(bot.id) ?? 0;

    let priority = 10;
    let reasonTag: DiscussionQueueItem['reasonTag'] = 'general';
    let focusHint = '自分の移動ルートを簡潔に共有しつつ、誰か近くで見た人がいないか尋ねる。';

    const hasBodyWitness = Boolean(mem && mem.bodiesSeen.length > 0);
    const hasNearBodySighting = Boolean(mem && mem.sightings.some((s) => s.nearBody));
    const hasHighSuspicion = Boolean(
      mem && Object.values(mem.suspicions).some((s) => s.score >= 28)
    );

    if (hasBodyWitness || hasNearBodySighting) {
      priority += 60;
      reasonTag = 'witness';
      focusHint = '現場付近で自分が実際に見た事実を落ち着いて報告し、該当者や周囲の人に確認を求める。';
    } else if (accusedIds.has(bot.id)) {
      priority += 52;
      reasonTag = 'accused';
      focusHint = '名前が挙がったことに反応し、自分が直前にいた場所を伝えて反論・釈明または逆質問する。';
    } else if (photoSenders.has(bot.id)) {
      priority += 48;
      reasonTag = 'photo';
      focusHint = '新聞部として提出した写真に写っていた場所・時間帯・人物を手がかりとして共有する。';
    } else if (role === 'scientist') {
      priority += 40;
      reasonTag = 'scientist';
      focusHint = '保健委員として現在の生存状況や気になった変化に触れつつ、他の人の目撃情報と照らし合わせる。';
    } else if (callerId && bot.id === callerId) {
      priority += 36;
      reasonTag = 'caller';
      focusHint = '会議を開いた理由や気になった場所をまずみんなに伝えて議論を始める。';
    } else if (latestMentionedIds.has(bot.id)) {
      priority += 34;
      reasonTag = 'reply';
      focusHint = `${latestMsg?.senderName ?? '直前の発言者'}の問いかけに自然に返答する。`;
    } else if (hasHighSuspicion) {
      priority += 28;
      reasonTag = 'witness';
      focusHint = '自分の中で気になった点や目撃したすれ違いを控えめに共有して反応を見る。';
    } else if (mem && mem.sightings.length > 0) {
      priority += 16;
      reasonTag = 'general';
      focusHint = 'さっきすれ違った場所や相手をさりげなく共有して情報を揃える。';
    }

    // Small penalty so speakers rotate naturally and nobody spams in 20-player rooms.
    priority -= spoken * 24;
    if (lastSpeakerId && bot.id === lastSpeakerId) {
      priority -= 40;
    }

    return { botId: bot.id, priority, reasonTag, focusHint };
  });

  ranked.sort((a, b) => b.priority - a.priority);
  return ranked.slice(0, maxQueue);
}

/**
 * Computes a natural batch wave (4-6 speakers) and brisk interval (1.6-3.1s)
 * so 20-player discussions stay lively and readable without API/UI congestion.
 */
export function planDiscussionWave(
  queue: DiscussionQueueItem[],
  aliveCount: number,
  rng: () => number = Math.random
): DiscussionWavePlan {
  const desiredBatch = aliveCount >= 12 ? 6 : aliveCount >= 7 ? 5 : 4;
  const waveSize = Math.max(1, Math.min(6, Math.min(queue.length, desiredBatch)));
  const delayMs = Math.round(1600 + rng() * 1500);
  return {
    waveSize,
    delayMs,
    items: queue.slice(0, waveSize),
  };
}

function getToneEndings(toneLabel: string): {
  selfPronoun: string;
  softEnd: string;
  askEnd: string;
  agreeLead: string;
  denyLead: string;
  calmLead: string;
} {
  if (toneLabel.includes('元気') || toneLabel.includes('明るい') || toneLabel.includes('熱血')) {
    return {
      selfPronoun: '私',
      softEnd: 'だよ！',
      askEnd: '誰か見た？',
      agreeLead: 'なるほどね！',
      denyLead: 'いや、それは違うって！',
      calmLead: 'よし、整理しよう！',
    };
  }
  if (toneLabel.includes('クール') || toneLabel.includes('冷静')) {
    return {
      selfPronoun: '俺',
      softEnd: 'だ。',
      askEnd: '誰か確認したか。',
      agreeLead: '一理あるな。',
      denyLead: '待て、それは思い込みだ。',
      calmLead: '焦らず事実を並べよう。',
    };
  }
  if (toneLabel.includes('関西')) {
    return {
      selfPronoun: 'ワイ',
      softEnd: 'やで。',
      askEnd: '誰か見てへん？',
      agreeLead: 'ほんまそれやな！',
      denyLead: 'ちょい待ち、ちゃうで！',
      calmLead: 'まあ落ち着いて考えよか。',
    };
  }
  if (toneLabel.includes('おっとり') || toneLabel.includes('天然')) {
    return {
      selfPronoun: 'わたし',
      softEnd: 'かもです…',
      askEnd: '見かけた方いますか？',
      agreeLead: 'たしかにそうですねぇ。',
      denyLead: 'えっと、それは違うと思うんです。',
      calmLead: 'ゆっくり確認しましょ〜。',
    };
  }
  if (toneLabel.includes('優等生') || toneLabel.includes('真面目') || toneLabel.includes('委員')) {
    return {
      selfPronoun: '私',
      softEnd: 'でした。',
      askEnd: 'どなたか目撃しましたか？',
      agreeLead: 'その視点は大切ですね。',
      denyLead: '少し誤解があるようです。',
      calmLead: 'まず時系列から整理しましょう。',
    };
  }
  if (toneLabel.includes('ぶっきらぼう') || toneLabel.includes('ツン') || toneLabel.includes('俺')) {
    return {
      selfPronoun: '俺',
      softEnd: 'だった。',
      askEnd: '他には見てないのか？',
      agreeLead: 'まあ、分かる気はする。',
      denyLead: 'は？それは違うだろ。',
      calmLead: '無駄に騒ぐな、情報出せ。',
    };
  }
  return {
    selfPronoun: '私',
    softEnd: 'でした。',
    askEnd: '誰か見かけましたか？',
    agreeLead: 'なるほど、参考になります。',
    denyLead: 'いえ、私はそこにいなかったですよ。',
    calmLead: 'みんなの動きを順番に聞きましょう。',
  };
}

function clampJapaneseLine(text: string, minLen = 48, maxLen = 115, padTail = 'みんなのルートや気になった動きも合わせて教えてくれると助かるな。'): string {
  let out = text.replace(/\s+/g, ' ').trim();
  if (out.length < minLen) {
    out = `${out}${padTail}`;
  }
  if (out.length > maxLen) {
    out = `${out.slice(0, maxLen - 1)}…`;
  }
  return out;
}

/**
 * Built-in personality-driven, cooperative Japanese discussion generator.
 * Produces rich 48-115 character dialogue sharing movement routes, sightings,
 * opinions, reasoning, vouching, and cooperative proposals even without Gemini.
 */
export function generateFallbackDiscussLine(params: {
  bot: PlayerState;
  botRole: RoleId;
  difficulty: CpuDifficulty;
  memory: BotMemory | undefined;
  players: PlayerState[];
  sharedPhotos: PhotoMeta[];
  recentChat: ChatMessage[];
  reasonTag: DiscussionQueueItem['reasonTag'];
  roomName?: string;
  victimName?: string;
  rng?: () => number;
}): { message: string; targetPlayerId: string; confidence: number } {
  const {
    bot,
    botRole,
    difficulty,
    memory,
    players,
    sharedPhotos,
    recentChat,
    reasonTag,
    roomName,
    victimName,
    rng = Math.random,
  } = params;

  const tone = getToneEndings(bot.toneLabel ?? '丁寧');
  const currentRoom = memory?.currentRoomName || '廊下';
  const prevRoom = memory?.recentRooms.slice(-2, -1)[0]?.roomName || currentRoom;
  const latest = [...recentChat].reverse().find((m) => !m.system && !m.ghostOnly && m.senderId !== bot.id);
  const aliveOthers = players.filter((p) => p.alive && p.id !== bot.id);
  const aliveIds = new Set(aliveOthers.map((p) => p.id));
  const partner = aliveOthers.length > 0 ? aliveOthers[Math.floor(rng() * aliveOthers.length)] : null;
  const routeNote =
    prevRoom !== currentRoom
      ? `${prevRoom}から${currentRoom}へ回ってタスクを進めてた`
      : `${currentRoom}のあたりでタスクと周りを確認してた`;

  // Find highest suspicion strictly inside this bot's own memory.
  let topSuspect: { id: string; name: string; score: number; reason: string } | null = null;
  if (memory) {
    for (const [id, s] of Object.entries(memory.suspicions)) {
      if (!aliveIds.has(id)) continue;
      if (!topSuspect || s.score > topSuspect.score) {
        const name = aliveOthers.find((p) => p.id === id)?.name ?? '';
        if (name) {
          topSuspect = {
            id,
            name,
            score: s.score,
            reason: s.reasons[s.reasons.length - 1] ?? '気になる動き',
          };
        }
      }
    }
  }

  // Safe vouch sighting: saw a living player NOT near any body.
  const safeSighting = memory?.sightings
    .slice()
    .reverse()
    .find((s) => !s.nearBody && aliveIds.has(s.playerId));

  // Pranksters subtly deflect without ever naming allies or acting omniscient.
  if (botRole === 'prankster') {
    const coverRoom = prevRoom !== currentRoom ? prevRoom : '教室前の廊下';
    const bait = aliveOthers.find((p) => p.id !== bot.id && p.name !== victimName);
    if (reasonTag === 'accused' && latest) {
      const msg = clampJapaneseLine(
        `${tone.denyLead}${tone.selfPronoun}はずっと${coverRoom}で課題を進めてて現場の方には行ってない${tone.softEnd}${latest.senderName}さんこそ、直前どこを通って誰とすれ違ったか整理してみない？`,
        48,
        115
      );
      return { message: msg, targetPlayerId: '', confidence: 20 };
    }
    if (bait && rng() < (difficulty === 'hard' ? 0.55 : 0.35)) {
      const msg = clampJapaneseLine(
        `${tone.calmLead}${tone.selfPronoun}は${coverRoom}にいたから状況は限られるけど、さっき${bait.name}さんが急ぎ足だったのが少し引っかかった${tone.softEnd}他のみんなはどう思った？`,
        48,
        115
      );
      return { message: msg, targetPlayerId: bait.id, confidence: 35 };
    }
    const msg = clampJapaneseLine(
      `${tone.selfPronoun}は${coverRoom}から${currentRoom}へ移動中だった${tone.softEnd}焦って決めるより、次のターンは2人組で見回れるように動線も合わせておきたいな。`,
      48,
      115
    );
    return { message: msg, targetPlayerId: '', confidence: 10 };
  }

  // Photo evidence line from Newspaper club.
  const myPhoto = [...sharedPhotos].reverse().find((p) => p.photographerId === bot.id);
  if (reasonTag === 'photo' && myPhoto) {
    const subNames = myPhoto.subjects.map((s) => s.name).slice(0, 2).join('さんと');
    const msg = clampJapaneseLine(
      myPhoto.subjects.length > 0
        ? `新聞部の写真を確認してほしい！${myPhoto.roomName}付近で${subNames}さんが写ってて、時間的にも大事な手がかりだと思う${tone.softEnd}本人のルートと矛盾がないか一緒に照らし合わせよう。`
        : `新聞部として${myPhoto.roomName}付近を撮ったけど、その時間帯は誰も映ってなかった${tone.softEnd}別の通路を通った可能性が高いから、他の部屋にいた人の目撃情報が聞きたいな。`,
      48,
      115
    );
    const firstNonBody = myPhoto.subjects.find((s) => !s.isBody && aliveIds.has(s.id));
    return {
      message: msg,
      targetPlayerId: firstNonBody ? firstNonBody.id : '',
      confidence: firstNonBody ? 45 : 15,
    };
  }

  // Direct witness line when bot actually saw someone near a body.
  const seenBody = memory?.bodiesSeen[memory.bodiesSeen.length - 1];
  if (reasonTag === 'witness' && seenBody && seenBody.witnessedNear.length > 0) {
    const near = seenBody.witnessedNear[0];
    if (aliveIds.has(near.playerId)) {
      const msg = clampJapaneseLine(
        `${seenBody.roomName}で${seenBody.victimName}さんの現場を見つけたとき、すぐ近くに${near.playerName}さんがいた${tone.softEnd}決めつけたくはないから、その前後の移動ルートと理由を聞かせてほしいな。`,
        48,
        115
      );
      return {
        message: msg,
        targetPlayerId: near.playerId,
        confidence: difficulty === 'easy' ? 45 : difficulty === 'hard' ? 78 : 62,
      };
    }
  }

  // Defend when accused/mentioned, sharing genuine alibi & inviting cooperation.
  if (reasonTag === 'accused') {
    const extra = safeSighting
      ? `${safeSighting.roomName}で${safeSighting.playerName}さんともすれ違ったから、確認してもらえると助かるよ。`
      : `残念ながら近くで誰ともすれ違わなかったんだ。`;
    const msg = clampJapaneseLine(
      `${tone.denyLead}${tone.selfPronoun}は${routeNote}${tone.softEnd}${extra}よかったらこのあと一緒にペアで回って白を確認し合わない？`,
      48,
      115
    );
    return { message: msg, targetPlayerId: '', confidence: 15 };
  }

  // Scientist cooperative analysis line.
  if (reasonTag === 'scientist') {
    const aliveCount = players.filter((p) => p.alive).length;
    const msg = clampJapaneseLine(
      `保健委員として整理すると生存は今${aliveCount}人${tone.softEnd}${roomName ? `${roomName}付近` : currentRoom}の証言と写真・バイタルの変化を突き合わせて、無理なく容疑者を絞っていこう。${tone.askEnd}`,
      48,
      115
    );
    return {
      message: msg,
      targetPlayerId: topSuspect ? topSuspect.id : '',
      confidence: topSuspect ? Math.min(70, topSuspect.score) : 15,
    };
  }

  // Suspicion line when bot has genuine memory evidence.
  if (topSuspect && topSuspect.score >= (difficulty === 'hard' ? 22 : 28)) {
    const msg = clampJapaneseLine(
      `${tone.agreeLead}${tone.selfPronoun}は${routeNote}んだけど、${topSuspect.name}さんのことは「${topSuspect.reason}」で少し気になってる${tone.softEnd}本人と近くにいた人からも説明を聞きたいな。`,
      48,
      115
    );
    return {
      message: msg,
      targetPlayerId: topSuspect.id,
      confidence: Math.min(85, topSuspect.score),
    };
  }

  // Cooperative vouching line when bot saw someone behaving safely away from bodies.
  if (safeSighting && rng() < 0.65) {
    const buddyOffer = partner && partner.id !== safeSighting.playerId
      ? `次は${partner.name}さんたちとも近くで行動してアリバイを作ろう！`
      : 'このまま2人組でタスクを片付けていくのが安全だと思うよ。';
    const msg = clampJapaneseLine(
      `${tone.selfPronoun}は${routeNote}${tone.softEnd}途中で${safeSighting.roomName}にいた${safeSighting.playerName}さんは普通に動いてたから、今のところ白寄りと見てるよ。${buddyOffer}`,
      48,
      115
    );
    return { message: msg, targetPlayerId: '', confidence: 12 };
  }

  // Reply to latest speaker with opinion + cooperative proposal.
  if (latest && latest.senderName) {
    const pairHint =
      partner && partner.id !== latest.senderId
        ? `次のターンは${latest.senderName}さんか${partner.name}さんとペアで見回ろう。`
        : '次はみんなで固まり気味に動いて安全を確保しよう。';
    const msg = clampJapaneseLine(
      `${latest.senderName}さん、情報ありがとう！${tone.selfPronoun}は${routeNote}けど、まだ決定的な矛盾は見えてない${tone.softEnd}${pairHint}`,
      48,
      115
    );
    return { message: msg, targetPlayerId: '', confidence: 10 };
  }

  const msg = clampJapaneseLine(
    `${tone.calmLead}${tone.selfPronoun}は${routeNote}${tone.softEnd}${victimName ? `${victimName}さん` : '現場'}の近くを通った人や、一緒にいたペアがいたら遠慮なく共有してほしいな！`,
    48,
    115
  );
  return { message: msg, targetPlayerId: '', confidence: 5 };
}

/**
 * Generates a short, cooperative Japanese remark explaining why a CPU cast its vote.
 */
export function generateVotingRemark(params: {
  bot: PlayerState;
  targetId: string;
  targetName?: string;
  reason?: string;
  memory?: BotMemory;
  sharedPhotos?: PhotoMeta[];
}): string {
  const { bot, targetId, targetName, reason, memory, sharedPhotos = [] } = params;
  const tone = getToneEndings(bot.toneLabel ?? '丁寧');

  if (targetId === 'skip' || !targetName) {
    return `${tone.calmLead}まだ材料が足りないから、ここはスキップして次の情報収集とタスク協力に回ろう！`;
  }

  const photoHit = sharedPhotos.some(
    (p) => p.subjects.some((s) => s.isBody) && p.subjects.some((s) => !s.isBody && s.id === targetId)
  );
  if (photoHit) {
    return `写真の手がかりと位置が重なったから、${tone.selfPronoun}は${targetName}さんに入れるよ。誤りがないよう引き続き確認しよう。`;
  }

  const memReason = reason || memory?.suspicions[targetId]?.reasons.slice(-1)[0];
  if (memReason) {
    return `「${memReason}」の点が気になったから、${tone.selfPronoun}は${targetName}さんに投票した${tone.softEnd}他のみんなはどうだった？`;
  }

  return `ここまでの話と動きを合わせて、${tone.selfPronoun}は${targetName}さんに入れてみた${tone.softEnd}`;
}

/**
 * Built-in personality-driven cooperative lobby reply for player chat or rule changes.
 * Always returns 40-90 character natural Japanese.
 */
export function generateFallbackLobbyLine(params: {
  bot: PlayerState;
  trigger: 'chat' | 'rule_change';
  playerText?: string;
  ruleSummary?: string;
  rules?: LobbyRules;
  rng?: () => number;
}): string {
  const { bot, trigger, playerText, ruleSummary, rng = Math.random } = params;
  const tone = getToneEndings(bot.toneLabel ?? '丁寧');

  if (trigger === 'rule_change') {
    const summary = ruleSummary || '新しいルール';
    const templates = [
      `おっ、${summary}に変わったんだね！タスク分担と情報共有をしっかりして、みんなで勝ちにいこう${tone.softEnd}`,
      `了解です、${summary}ですね。妨害が来たらすぐ助け合いながら、一緒に見回ろう！準備いつでもOKです。`,
      `${summary}の調整ありがとう！いいバランスになりそうだし、目撃メモを取りつつ協力して頑張ろう${tone.softEnd}`,
    ];
    return clampJapaneseLine(templates[Math.floor(rng() * templates.length)], 40, 90);
  }

  const clean = (playerText ?? '').trim().slice(0, 20);
  if (clean) {
    const templates = [
      `「${clean}」だね、了解！今回もタスク分担とアリバイ共有を大事にして、みんなで協力して推理しよう${tone.softEnd}`,
      `わかる〜！${clean}って聞くとやる気出るよね。最初はペアで見回りつつタスクを進めよう${tone.softEnd}よろしくね！`,
      `いいね、その意気だよ！怪しい動きや現場を見かけたらすぐ共有するね。準備できたら一緒にスタートしよう！`,
    ];
    return clampJapaneseLine(templates[Math.floor(rng() * templates.length)], 40, 90);
  }

  return clampJapaneseLine(
    `みんな集まってきたね！今回の舞台もタスク分担して、一緒に見回りながら協力してクリアしよう${tone.softEnd}`,
    40,
    90
  );
}

/**
 * Difficulty-aware, evidence-weighted vote fallback that leans on cooperative
 * photo/witness consensus and abstains/skips when evidence is thin.
 */
export function chooseWeightedBotVote(params: {
  bot: PlayerState;
  botRole: RoleId;
  difficulty: CpuDifficulty;
  memory: BotMemory | undefined;
  alivePlayers: PlayerState[];
  roles: Record<string, RoleId>;
  sharedPhotos: PhotoMeta[];
  rng?: () => number;
}): string {
  const {
    bot,
    botRole,
    difficulty,
    memory,
    alivePlayers,
    roles,
    sharedPhotos,
    rng = Math.random,
  } = params;

  const candidates = alivePlayers.filter((p) => p.id !== bot.id);
  if (candidates.length === 0) return 'skip';

  const scoreById = new Map<string, number>();
  for (const c of candidates) {
    scoreById.set(c.id, 0);
  }

  // Factor in private POV suspicion memory.
  if (memory) {
    for (const [id, entry] of Object.entries(memory.suspicions)) {
      if (scoreById.has(id)) {
        scoreById.set(id, (scoreById.get(id) ?? 0) + entry.score);
      }
    }
  }

  // Factor in public newspaper photo evidence (non-body subjects near a scene photo).
  const photoWeight = difficulty === 'hard' ? 28 : difficulty === 'normal' ? 18 : 10;
  for (const photo of sharedPhotos) {
    const hasBody = photo.subjects.some((s) => s.isBody);
    if (!hasBody) continue;
    for (const s of photo.subjects) {
      if (!s.isBody && scoreById.has(s.id)) {
        scoreById.set(s.id, (scoreById.get(s.id) ?? 0) + photoWeight);
      }
    }
  }

  if (botRole === 'prankster') {
    const nonAllies = candidates.filter((c) => roles[c.id] !== 'prankster');
    if (nonAllies.length === 0) return 'skip';
    const sorted = nonAllies
      .map((c) => ({ id: c.id, score: scoreById.get(c.id) ?? 0 }))
      .sort((a, b) => b.score - a.score);
    const skipProb = difficulty === 'hard' ? 0.3 : 0.45;
    if (rng() < skipProb) return 'skip';
    const pool = sorted.slice(0, Math.min(3, sorted.length));
    return pool[Math.floor(rng() * pool.length)].id;
  }

  const threshold = difficulty === 'hard' ? 16 : difficulty === 'normal' ? 24 : 34;
  const eligible = candidates
    .map((c) => ({ id: c.id, score: scoreById.get(c.id) ?? 0 }))
    .filter((x) => x.score >= threshold)
    .sort((a, b) => b.score - a.score);

  if (eligible.length === 0) {
    const skipProb = difficulty === 'hard' ? 0.9 : difficulty === 'normal' ? 0.82 : 0.7;
    if (rng() < skipProb) return 'skip';
    return candidates[Math.floor(rng() * candidates.length)].id;
  }

  // Slight cooperative consensus bias toward the strongest evidence-backed suspect.
  const totalWeight = eligible.reduce((sum, x) => sum + Math.pow(Math.max(10, x.score), 1.25), 0);
  let roll = rng() * totalWeight;
  for (const x of eligible) {
    roll -= Math.pow(Math.max(10, x.score), 1.25);
    if (roll <= 0) return x.id;
  }
  return eligible[0].id;
}
