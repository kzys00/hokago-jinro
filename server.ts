import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const app = express();
app.use(express.json({ limit: '64kb' }));

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TIMEOUT_MS = 7000;
const GEMINI_MIN_INTERVAL_MS = 1800;
const GEMINI_MAX_IN_FLIGHT = 2;
const GEMINI_RATE_LIMIT_COOLDOWN_MS = 60_000;

let lastGeminiCallAt = 0;
let geminiInFlight = 0;
let geminiCooldownUntil = 0;

function hasConfiguredApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  if (!hasConfiguredApiKey()) {
    const err = new Error('GEMINI_API_KEY is not configured.');
    (err as Error & { status?: number; code?: string }).status = 503;
    (err as Error & { status?: number; code?: string }).code = 'GEMINI_KEY_MISSING';
    throw err;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRateLimitError(raw: string, status?: number): boolean {
  if (status === 429) return true;
  return /rate\s*exceed|rate\s*limit|too\s*many\s*requests|resource_exhausted|quota|\b429\b/i.test(raw);
}

function checkGeminiGate(): { blocked: true; code: string; retryAfterSec: number; message: string } | { blocked: false } {
  if (!hasConfiguredApiKey()) {
    return {
      blocked: true,
      code: 'GEMINI_KEY_MISSING',
      retryAfterSec: 120,
      message: '内蔵の協力AIで会話を続けています。',
    };
  }
  const now = Date.now();
  if (now < geminiCooldownUntil) {
    return {
      blocked: true,
      code: 'RATE_LIMITED',
      retryAfterSec: Math.max(5, Math.ceil((geminiCooldownUntil - now) / 1000)),
      message: '通信制限を回避するため、内蔵の協力AIで会話を続けています。',
    };
  }
  if (geminiInFlight >= GEMINI_MAX_IN_FLIGHT || now - lastGeminiCallAt < GEMINI_MIN_INTERVAL_MS) {
    return {
      blocked: true,
      code: 'BUSY',
      retryAfterSec: 3,
      message: '内蔵の協力AIでテンポよく会話を続けています。',
    };
  }
  return { blocked: false };
}

async function runGeminiGuarded<T>(fn: (ai: GoogleGenAI) => Promise<T>): Promise<T> {
  const ai = getGeminiClient();
  geminiInFlight += 1;
  lastGeminiCallAt = Date.now();
  try {
    return await withTimeout(fn(ai), GEMINI_TIMEOUT_MS);
  } finally {
    geminiInFlight = Math.max(0, geminiInFlight - 1);
  }
}

async function withTimeout<T>(promise: Promise<T>, ms = GEMINI_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Gemini request timed out');
          (err as Error & { status?: number; code?: string }).status = 504;
          (err as Error & { status?: number; code?: string }).code = 'GEMINI_TIMEOUT';
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function clampStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function mapGeminiError(err: unknown): { code: string; retryAfterSec: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusFromErr = (err as { status?: number })?.status;
  const codeFromErr = (err as { code?: string })?.code;

  if (codeFromErr === 'GEMINI_KEY_MISSING') {
    return {
      code: 'GEMINI_KEY_MISSING',
      retryAfterSec: 120,
      message: '内蔵の協力AIで会話を続けています。',
    };
  }
  if (codeFromErr === 'GEMINI_TIMEOUT') {
    return {
      code: 'GEMINI_TIMEOUT',
      retryAfterSec: 10,
      message: '応答待ちを避けて、内蔵の協力AIで会話を続けています。',
    };
  }
  if (isRateLimitError(raw, statusFromErr)) {
    geminiCooldownUntil = Date.now() + GEMINI_RATE_LIMIT_COOLDOWN_MS;
    return {
      code: 'RATE_LIMITED',
      retryAfterSec: Math.ceil(GEMINI_RATE_LIMIT_COOLDOWN_MS / 1000),
      message: '利用上限に達したため、内蔵の協力AIに自動で切り替えました。',
    };
  }
  if (
    statusFromErr === 403 ||
    /permission_denied|api_key_invalid|\b403\b/i.test(raw)
  ) {
    return {
      code: 'API_KEY_INVALID',
      retryAfterSec: 120,
      message: '内蔵の協力AIで会話を続けています。',
    };
  }
  return {
    code: 'GEMINI_UPSTREAM_ERROR',
    retryAfterSec: 15,
    message: '内蔵の協力AIで会話を続けています。',
  };
}

interface DiscussPlayerInfo {
  id: string;
  name: string;
  alive: boolean;
}

interface DiscussChatLine {
  senderName: string;
  text: string;
}

interface DiscussMemoryPayload {
  currentRoom: string;
  visitedRooms: string[];
  sightingsText: string[];
  bodiesSeenText: string[];
  topSuspicions: Array<{ playerId: string; score: number; reasons: string[] }>;
}

interface PhotoSummaryPayload {
  photographerName: string;
  roomName: string;
  elapsedSec: number;
  subjectsText: string;
}

function sanitizePlayers(raw: unknown): DiscussPlayerInfo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .map((p) => {
      const obj = p as Record<string, unknown>;
      return {
        id: clampStr(obj.id, 64),
        name: clampStr(obj.name, 24),
        alive: Boolean(obj.alive),
      };
    })
    .filter((p) => p.id && p.name);
}

function sanitizeChat(raw: unknown): DiscussChatLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-14)
    .map((c) => {
      const obj = c as Record<string, unknown>;
      return {
        senderName: clampStr(obj.senderName, 24),
        text: clampStr(obj.text, 140),
      };
    })
    .filter((c) => c.senderName && c.text);
}

function sanitizePhotos(raw: unknown): PhotoSummaryPayload[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-6)
    .map((p) => {
      const obj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
      return {
        photographerName: clampStr(obj.photographerName, 24),
        roomName: clampStr(obj.roomName, 32),
        elapsedSec:
          typeof obj.elapsedSec === 'number' && Number.isFinite(obj.elapsedSec)
            ? Math.max(0, Math.min(3600, Math.round(obj.elapsedSec)))
            : 0,
        subjectsText: clampStr(obj.subjectsText, 80),
      };
    })
    .filter((p) => p.roomName);
}

function sanitizeDifficulty(raw: unknown): string {
  const val = clampStr(raw, 12);
  if (val === 'easy') return 'やさしい（親しみやすく協力的）';
  if (val === 'hard') return 'つよい（論理的で情報整理が得意・協力的）';
  return 'ふつう（協力的でバランス重視）';
}

function sanitizeMemory(raw: unknown): DiscussMemoryPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const strList = (arr: unknown, maxItems: number, maxLen: number) =>
    Array.isArray(arr)
      ? arr.slice(0, maxItems).map((s) => clampStr(s, maxLen)).filter(Boolean)
      : [];

  const topSuspicions = Array.isArray(obj.topSuspicions)
    ? obj.topSuspicions
        .slice(0, 4)
        .map((s) => {
          const item = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return {
            playerId: clampStr(item.playerId, 64),
            score:
              typeof item.score === 'number' && Number.isFinite(item.score)
                ? Math.max(0, Math.min(100, Math.round(item.score)))
                : 0,
            reasons: strList(item.reasons, 3, 60),
          };
        })
        .filter((s) => s.playerId)
    : [];

  return {
    currentRoom: clampStr(obj.currentRoom, 32) || '校舎のどこか',
    visitedRooms: strList(obj.visitedRooms, 6, 32),
    sightingsText: strList(obj.sightingsText, 8, 90),
    bodiesSeenText: strList(obj.bodiesSeenText, 4, 120),
    topSuspicions,
  };
}

function resolveSuspectPlayerId(
  suspectName: string,
  rawTargetId: string,
  botId: string,
  players: DiscussPlayerInfo[]
): string {
  const aliveOthers = players.filter((p) => p.alive && p.id !== botId);
  const aliveIds = new Set(aliveOthers.map((p) => p.id));
  if (rawTargetId && aliveIds.has(rawTargetId)) return rawTargetId;
  if (!suspectName || suspectName === 'null' || suspectName === 'なし') return '';
  const exact = aliveOthers.find((p) => p.name === suspectName);
  if (exact) return exact.id;
  const partial = aliveOthers.find(
    (p) => suspectName.includes(p.name) || p.name.includes(suspectName)
  );
  return partial ? partial.id : '';
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: hasConfiguredApiKey(),
    coolingDown: Date.now() < geminiCooldownUntil,
  });
});

app.post('/api/cpu/lobby', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const botId = clampStr(body.botId, 64);
    const botName = clampStr(body.botName, 24);
    const toneLabel = clampStr(body.toneLabel, 16) || '丁寧';
    const difficultyLabel = sanitizeDifficulty(body.cpuDifficulty);
    const trigger = clampStr(body.trigger, 20) === 'rule_change' ? 'rule_change' : 'chat';
    const playerText = clampStr(body.playerText, 90);
    const ruleSummary = clampStr(body.ruleSummary, 90);
    const recentChat = sanitizeChat(body.recentChat);

    if (!botId || !botName) {
      res.status(400).json({ error: 'Invalid lobby request payload.' });
      return;
    }

    const gate = checkGeminiGate();
    if (gate.blocked) {
      res.json({ ok: false, fallback: true, code: gate.code, retryAfterSec: gate.retryAfterSec, error: gate.message });
      return;
    }

    const interaction = await runGeminiGuarded((ai) =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: [
          'あなたは夕暮れの学校を舞台にした人狼風ゲーム「放課後ノ人狼」の待機ロビーにいる、とても協力的なCPU生徒です。',
          `名前: ${botName} / 口調: ${toneLabel} / 強さ: ${difficultyLabel}`,
          '【絶対ルール】',
          '- 1〜2文、45〜85文字程度の自然で親しみやすい日本語で返答する。',
          '- タスク協力や情報共有の意気込みを自然に含める。',
          '- 「AI」「LLM」「システム」などのメタ発言は禁止。',
        ].join('\n'),
        input: [
          trigger === 'rule_change'
            ? `【出来事】ホストがルールを変更した: ${ruleSummary || '設定更新'}`
            : `【プレイヤーの発言】${playerText || 'よろしく！'}`,
          recentChat.length > 0
            ? `【直近チャット】\n${recentChat.slice(-5).map((c) => `${c.senderName}: ${c.text}`).join('\n')}`
            : '',
          '次の1発言をJSON {"message":"45〜85文字"} で出力してください。',
        ]
          .filter(Boolean)
          .join('\n\n'),
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              message: { type: 'string', description: 'Natural Japanese lobby line (45-85 chars).' },
            },
            required: ['message'],
          },
        },
      })
    );

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as { message?: unknown };
    const message = clampStr(parsed.message, 120);
    if (!message) {
      res.json({ ok: false, fallback: true, code: 'EMPTY_RESPONSE', retryAfterSec: 10, error: '内蔵の協力AIで会話を続けています。' });
      return;
    }
    res.json({ ok: true, message });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.json({ ok: false, fallback: true, code: mapped.code, retryAfterSec: mapped.retryAfterSec, error: mapped.message });
  }
});

app.post('/api/cpu/discuss', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const botId = clampStr(body.botId, 64);
    const botName = clampStr(body.botName, 24);
    const toneLabel = clampStr(body.toneLabel, 16) || '丁寧';
    const difficultyLabel = sanitizeDifficulty(body.cpuDifficulty);
    const botRole = clampStr(body.botRole, 20) || 'student';
    const allyNames = Array.isArray(body.allyNames)
      ? body.allyNames.slice(0, 4).map((s) => clampStr(s, 24)).filter(Boolean)
      : [];
    const reason = clampStr(body.reason, 16) === 'emergency' ? 'emergency' : 'report';
    const victimName = clampStr(body.victimName, 24);
    const roomName = clampStr(body.roomName, 32);
    const players = sanitizePlayers(body.players);
    const recentChat = sanitizeChat(body.recentChat);
    const memory = sanitizeMemory(body.memory);
    const photoEvidence = sanitizePhotos(body.photoEvidence);
    const latestSpeakerName = clampStr(body.latestSpeakerName, 24);
    const focusHint = clampStr(body.focusHint, 120);

    if (!botId || !botName || players.length === 0) {
      res.status(400).json({ error: 'Invalid discuss request payload.' });
      return;
    }

    const gate = checkGeminiGate();
    if (gate.blocked) {
      res.json({ ok: false, fallback: true, code: gate.code, retryAfterSec: gate.retryAfterSec, error: gate.message });
      return;
    }

    const aliveNames = players.filter((p) => p.alive).map((p) => p.name);
    const playerNameById = new Map(players.map((p) => [p.id, p.name]));
    const suspicionLines = memory.topSuspicions.map(
      (s) => `${playerNameById.get(s.playerId) ?? s.playerId} (疑惑度${s.score}): ${s.reasons.join(' / ')}`
    );
    const photoLines = photoEvidence.map(
      (p) => `${p.photographerName}が${p.roomName}（開始${p.elapsedSec}秒）を撮影: ${p.subjectsText}`
    );

    const roleDirective =
      botRole === 'prankster'
        ? `あなたの秘密の陣営: イタズラ屋（犯人側）。仲間: ${allyNames.length > 0 ? allyNames.join('、') : 'なし'}。正体は絶対隠すこと。表面上は協力的に振る舞い、自分の移動ルートと「こう思う」という意見を語りつつ、自然に話題を広げたり質問を振る。証拠ゼロでの断定は避ける。`
        : botRole === 'newspaper'
          ? 'あなたの陣営: 新聞部（生徒側・協力的）。撮った写真の内容と他の人の証言を照らし合わせ、自分の考えと次の見回り提案を積極的に話す。'
          : botRole === 'scientist'
            ? 'あなたの陣営: 保健委員（生徒側・協力的）。生存状況や現場の発見タイミングを分かりやすく整理し、みんなの意見を集めて一緒に推理する。'
            : 'あなたの陣営: 生徒陣営（市民側・協力的）。他の人の正体は知らない。「自分の目撃メモ」「提出写真」「会議チャット」だけで推理し、白寄りの人や気になった人、次にペアで見回る提案を積極的に話す。';

    const systemInstruction = [
      'あなたは夕暮れの学校を舞台にした人狼風推理ゲーム「放課後ノ人狼」の、とても協力的で思考をしっかり話すCPU生徒です。',
      `名前: ${botName} / 口調: ${toneLabel} / 強さ: ${difficultyLabel}`,
      `生存者: ${aliveNames.join('、')}`,
      roleDirective,
      '【絶対ルール】',
      '- 2文前後、55〜105文字の自然な日本語で、自分の情報・意見・思考をしっかり話す。',
      '- 必ず次のうち2つ以上を含める：①自分が通った部屋/見かけた人、②今の推理・意見（なぜ白寄り/気になる/まだスキップ寄りか）、③直前の発言者への反応や協力提案（ペア行動・確認の問いかけ）。',
      '- 「AI」「LLM」「メモリ」「システム」などのメタ発言は絶対禁止。',
      '- 自分の目で見ていないことや写真に無いことは断言しない。',
      '- suspect には疑っている生存者の「名前」または null を返す。',
    ].join('\n');

    const chatText =
      recentChat.length > 0
        ? recentChat.map((c) => `${c.senderName}: ${c.text}`).join('\n')
        : '（まだ発言なし）';

    const inputPrompt = [
      reason === 'report'
        ? `【会議理由】${roomName || '校舎のどこか'}で${victimName || '生徒'}のイタズラ現場が発見された。`
        : '【会議理由】緊急会議が招集された。',
      `【自分の現在地/通った部屋】${memory.visitedRooms.join(' → ') || memory.currentRoom}`,
      `【自分の目撃メモ（これだけが事実）】\n${memory.sightingsText.length > 0 ? memory.sightingsText.map((s) => `- ${s}`).join('\n') : '- まだ誰ともすれ違っていない'}`,
      memory.bodiesSeenText.length > 0
        ? `【トラップ現場の目撃】\n${memory.bodiesSeenText.map((s) => `- ${s}`).join('\n')}`
        : '【トラップ現場の目撃】なし（自分では現場を見ていない）',
      photoLines.length > 0
        ? `【会議に提出された新聞部の写真】\n${photoLines.map((s) => `- ${s}`).join('\n')}`
        : '【会議に提出された新聞部の写真】なし',
      suspicionLines.length > 0
        ? `【自分の中の気になる点】\n${suspicionLines.map((s) => `- ${s}`).join('\n')}`
        : '【自分の中の気になる点】まだ特定できるほどではない（慎重に考えている）',
      `【ここまでの会議チャット】\n${chatText}`,
      latestSpeakerName ? `【直前の発言者】${latestSpeakerName} の意見に反応しつつ自分の思考も付け加える。` : '',
      focusHint ? `【会話の方向ヒント】${focusHint}` : '',
      '次の1発言をJSON {"message":"55〜105文字","suspect":"名前 or null","confidence":0〜100} で出力してください。',
    ]
      .filter(Boolean)
      .join('\n\n');

    const interaction = await runGeminiGuarded((ai) =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: systemInstruction,
        input: inputPrompt,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              message: { type: 'string', description: 'Rich cooperative Japanese meeting line (55-105 chars).' },
              suspect: { type: ['string', 'null'], description: 'Alive player name suspected, or null.' },
              confidence: { type: 'integer', description: '0 to 100 confidence in suspect.' },
            },
            required: ['message', 'suspect', 'confidence'],
          },
        },
      })
    );

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      message?: unknown;
      suspect?: unknown;
      targetPlayerId?: unknown;
      confidence?: unknown;
    };

    const message = clampStr(parsed.message, 125);
    if (!message) {
      res.json({ ok: false, fallback: true, code: 'EMPTY_RESPONSE', retryAfterSec: 10, error: '内蔵の協力AIで会話を続けています。' });
      return;
    }

    const suspectName = typeof parsed.suspect === 'string' ? clampStr(parsed.suspect, 24) : '';
    const rawTargetId = clampStr(parsed.targetPlayerId, 64);
    const targetPlayerId = resolveSuspectPlayerId(suspectName, rawTargetId, botId, players);
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.max(0, Math.min(100, Math.round(parsed.confidence)))
        : 0;

    res.json({
      ok: true,
      message,
      suspect: targetPlayerId ? (playerNameById.get(targetPlayerId) ?? null) : null,
      targetPlayerId,
      confidence,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.json({ ok: false, fallback: true, code: mapped.code, retryAfterSec: mapped.retryAfterSec, error: mapped.message });
  }
});

app.post('/api/cpu/vote', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const botId = clampStr(body.botId, 64);
    const botName = clampStr(body.botName, 24);
    const toneLabel = clampStr(body.toneLabel, 16) || '丁寧';
    const difficultyLabel = sanitizeDifficulty(body.cpuDifficulty);
    const botRole = clampStr(body.botRole, 20) || 'student';
    const allyIds = Array.isArray(body.allyIds)
      ? body.allyIds.slice(0, 4).map((s) => clampStr(s, 64)).filter(Boolean)
      : [];
    const players = sanitizePlayers(body.players);
    const recentChat = sanitizeChat(body.recentChat);
    const memory = sanitizeMemory(body.memory);
    const photoEvidence = sanitizePhotos(body.photoEvidence);

    const aliveCandidates = players.filter((p) => p.alive && p.id !== botId);
    if (!botId || !botName || aliveCandidates.length === 0) {
      res.status(400).json({ error: 'Invalid vote request payload.' });
      return;
    }

    const gate = checkGeminiGate();
    if (gate.blocked) {
      res.json({ ok: false, fallback: true, code: gate.code, retryAfterSec: gate.retryAfterSec, error: gate.message });
      return;
    }

    const candidateText = aliveCandidates.map((p) => `- ${p.id}: ${p.name}`).join('\n');
    const chatText =
      recentChat.length > 0
        ? recentChat.map((c) => `${c.senderName}: ${c.text}`).join('\n')
        : '（発言なし）';
    const photoText =
      photoEvidence.length > 0
        ? photoEvidence.map((p) => `- ${p.photographerName}: ${p.roomName}（${p.elapsedSec}秒）→ ${p.subjectsText}`).join('\n')
        : 'なし';

    const roleDirective =
      botRole === 'prankster'
        ? `あなたはイタズラ屋（犯人側）。仲間ID: ${allyIds.join(', ') || 'なし'}。仲間に投票しないこと。議論で疑われている生徒、またはskipを自然に選ぶ。`
        : 'あなたは生徒陣営（市民側・協力的）。他の人の正体は知らない。自分の目撃情報・提出写真・みんなの議論を総合して投票する。決定的な根拠がなければ積極的に "skip" を選ぶ。';

    const interaction = await runGeminiGuarded((ai) =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: [
          `あなたは学校人狼ゲームのCPU生徒「${botName}」（口調:${toneLabel} / 強さ:${difficultyLabel}）です。`,
          roleDirective,
          'targetId には候補IDまたは "skip" のいずれか1つだけを返すこと。',
        ].join('\n'),
        input: [
          `【投票候補（自分以外）】\n${candidateText}\n- skip: スキップ`,
          `【自分の目撃メモ】\n${memory.sightingsText.join(' / ') || '目撃なし'}\n${memory.bodiesSeenText.join(' / ') || '現場目撃なし'}`,
          `【提出された写真】\n${photoText}`,
          `【議論チャット】\n${chatText}`,
          '投票先と一言理由をJSONで出力してください。',
        ].join('\n\n'),
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              targetId: { type: 'string', description: 'Candidate player id or "skip".' },
              reason: { type: 'string', description: 'Short Japanese rationale (under 45 chars).' },
            },
            required: ['targetId', 'reason'],
          },
        },
      })
    );

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as { targetId?: unknown; reason?: unknown };
    const candidateIds = new Set(aliveCandidates.map((p) => p.id));
    const rawTarget = clampStr(parsed.targetId, 64);
    const targetId = rawTarget === 'skip' || candidateIds.has(rawTarget) ? rawTarget : 'skip';
    const reason = clampStr(parsed.reason, 60) || '議論を踏まえて判断しました。';

    res.json({ ok: true, targetId, reason });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.json({ ok: false, fallback: true, code: mapped.code, retryAfterSec: mapped.retryAfterSec, error: mapped.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
