import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const app = express();
app.use(express.json({ limit: '64kb' }));

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

function hasConfiguredApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  if (!hasConfiguredApiKey()) {
    const err = new Error('GEMINI_API_KEY is not configured. Set it in Settings > Secrets.');
    (err as Error & { status?: number; code?: string }).status = 503;
    (err as Error & { status?: number; code?: string }).code = 'GEMINI_KEY_MISSING';
    throw err;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function clampStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function mapGeminiError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusFromErr = (err as { status?: number })?.status;
  const codeFromErr = (err as { code?: string })?.code;

  if (codeFromErr === 'GEMINI_KEY_MISSING') {
    return {
      status: 503,
      code: 'GEMINI_KEY_MISSING',
      message: 'Gemini APIキーが未設定です。Settings > Secrets で設定してください。',
    };
  }
  if (statusFromErr === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Gemini APIの利用上限に達しました。しばらく待つか Settings > Secrets でプランを確認してください。',
    };
  }
  if (
    statusFromErr === 403 ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'Gemini APIキーの権限または設定を確認してください（Settings > Secrets）。',
    };
  }
  return {
    status: typeof statusFromErr === 'number' && statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: 'Gemini応答の取得に失敗しました。少し時間を置いて再度お試しください。',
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

function sanitizePlayers(raw: unknown): DiscussPlayerInfo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 16)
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
        text: clampStr(obj.text, 100),
      };
    })
    .filter((c) => c.senderName && c.text);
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
            score: typeof item.score === 'number' && Number.isFinite(item.score) ? Math.max(0, Math.min(100, Math.round(item.score))) : 0,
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

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, geminiConfigured: hasConfiguredApiKey() });
});

app.post('/api/cpu/discuss', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const botId = clampStr(body.botId, 64);
    const botName = clampStr(body.botName, 24);
    const toneLabel = clampStr(body.toneLabel, 16) || '丁寧';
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
    const latestSpeakerName = clampStr(body.latestSpeakerName, 24);
    const focusHint = clampStr(body.focusHint, 80);

    if (!botId || !botName || players.length === 0) {
      res.status(400).json({ error: 'Invalid discuss request payload.' });
      return;
    }

    const aliveNames = players.filter((p) => p.alive).map((p) => p.name);
    const playerNameById = new Map(players.map((p) => [p.id, p.name]));
    const suspicionLines = memory.topSuspicions.map(
      (s) => `${playerNameById.get(s.playerId) ?? s.playerId} (疑惑度${s.score}): ${s.reasons.join(' / ')}`
    );

    const roleDirective =
      botRole === 'prankster'
        ? `あなたの秘密の陣営: イタズラ屋（犯人側）。仲間: ${allyNames.length > 0 ? allyNames.join('、') : 'なし'}。正体は絶対隠すこと。自分がいた場所を自然に誤魔化す・他の人に質問を振る・別の生徒にさりげなく疑いを向けるなど巧妙に振る舞う。ただし証拠ゼロの断定はしすぎない。`
        : `あなたの陣営: 生徒陣営（市民側）。他の人の本当の役職は知らない。絶対に「自分の目撃メモ」と「会議チャット」だけで推測すること。目撃情報がなければ素直に「まだ見ていない」「誰か近くに行かなかった？」と他の人やプレイヤーに問いかける。`;

    const systemInstruction = [
      'あなたは夕暮れの学校を舞台にした人狼風推理ゲーム「放課後ノ人狼」のCPU生徒です。',
      `名前: ${botName} / 口調: ${toneLabel} / 生存者: ${aliveNames.join('、')}`,
      roleDirective,
      '【絶対ルール】',
      '- 1〜2文、40〜68文字程度の自然な日本語で発言する。',
      '- 「AI」「LLM」「メモリ」「システム」などのメタ発言は絶対禁止。',
      '- 直前の発言者や他の生存者の名前を呼びかけて、会話や情報交換（質問・返答・反論・同意・目撃報告）をする。',
      '- プレイヤーに情報提供したり、逆に「どこにいましたか？」と尋ねたりする。',
      '- 自分の目で見ていないことは断言しない。勘で犯人を当てずっぽうに名指ししない。',
      '- targetPlayerId は疑っている生存者ID、または特定できなければ空文字 "" にする。',
    ].join('\n');

    const chatText =
      recentChat.length > 0
        ? recentChat.map((c) => `${c.senderName}: ${c.text}`).join('\n')
        : '（まだ発言なし）';

    const aliveIdsText = players
      .filter((p) => p.alive && p.id !== botId)
      .map((p) => `${p.id}: ${p.name}`)
      .join(' / ');
    const inputPrompt = [
      reason === 'report'
        ? `【会議理由】${roomName || '校舎のどこか'}で${victimName || '生徒'}のイタズラ現場が発見された。`
        : '【会議理由】緊急会議が招集された。',
      aliveIdsText ? `【他の生存者ID】${aliveIdsText}` : '',
      `【自分の現在地/通った部屋】${memory.visitedRooms.join(' → ') || memory.currentRoom}`,
      `【自分の目撃メモ（これだけが事実）】\n${memory.sightingsText.length > 0 ? memory.sightingsText.map((s) => `- ${s}`).join('\n') : '- まだ誰ともすれ違っていない'}`,
      memory.bodiesSeenText.length > 0
        ? `【トラップ現場の目撃】\n${memory.bodiesSeenText.map((s) => `- ${s}`).join('\n')}`
        : '【トラップ現場の目撃】なし（自分では現場を見ていない）',
      suspicionLines.length > 0
        ? `【自分の中の気になる点】\n${suspicionLines.map((s) => `- ${s}`).join('\n')}`
        : '【自分の中の気になる点】まだ特定できるほどではない',
      `【ここまでの会議チャット】\n${chatText}`,
      latestSpeakerName ? `【直前の発言者】${latestSpeakerName} に自然に反応してもよい。` : '',
      focusHint ? `【会話の方向ヒント】${focusHint}` : '',
      '次の1発言をJSONで出力してください。',
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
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
            message: { type: 'string', description: 'Natural Japanese meeting line (40-68 chars).' },
            targetPlayerId: { type: 'string', description: 'Alive player id suspected, or empty string.' },
            confidence: { type: 'integer', description: '0 to 100 confidence in targetPlayerId.' },
          },
          required: ['message', 'targetPlayerId', 'confidence'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      message?: unknown;
      targetPlayerId?: unknown;
      confidence?: unknown;
    };

    const message = clampStr(parsed.message, 90);
    if (!message) {
      res.status(502).json({ error: 'Gemini returned an empty dialogue response.' });
      return;
    }

    const aliveIds = new Set(players.filter((p) => p.alive && p.id !== botId).map((p) => p.id));
    const rawTarget = clampStr(parsed.targetPlayerId, 64);
    const targetPlayerId = aliveIds.has(rawTarget) ? rawTarget : '';
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.max(0, Math.min(100, Math.round(parsed.confidence)))
        : 0;

    res.json({ message, targetPlayerId, confidence });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/cpu/vote', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const botId = clampStr(body.botId, 64);
    const botName = clampStr(body.botName, 24);
    const toneLabel = clampStr(body.toneLabel, 16) || '丁寧';
    const botRole = clampStr(body.botRole, 20) || 'student';
    const allyIds = Array.isArray(body.allyIds)
      ? body.allyIds.slice(0, 4).map((s) => clampStr(s, 64)).filter(Boolean)
      : [];
    const players = sanitizePlayers(body.players);
    const recentChat = sanitizeChat(body.recentChat);
    const memory = sanitizeMemory(body.memory);

    const aliveCandidates = players.filter((p) => p.alive && p.id !== botId);
    if (!botId || !botName || aliveCandidates.length === 0) {
      res.status(400).json({ error: 'Invalid vote request payload.' });
      return;
    }

    const candidateText = aliveCandidates.map((p) => `- ${p.id}: ${p.name}`).join('\n');
    const chatText =
      recentChat.length > 0
        ? recentChat.map((c) => `${c.senderName}: ${c.text}`).join('\n')
        : '（発言なし）';

    const roleDirective =
      botRole === 'prankster'
        ? `あなたはイタズラ屋（犯人側）。仲間ID: ${allyIds.join(', ') || 'なし'}。仲間に投票しないこと。議論で疑われている生徒、またはskipを自然に選ぶ。`
        : 'あなたは生徒陣営（市民側）。他の人の正体は知らない。自分の目撃情報と議論内容だけから投票する。決定的な根拠がなければ積極的に "skip" を選ぶ。';

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: [
        `あなたは学校人狼ゲームのCPU生徒「${botName}」（口調:${toneLabel}）です。`,
        roleDirective,
        'targetId には候補IDまたは "skip" のいずれか1つだけを返すこと。',
      ].join('\n'),
      input: [
        `【投票候補（自分以外）】\n${candidateText}\n- skip: スキップ`,
        `【自分の目撃メモ】\n${memory.sightingsText.join(' / ') || '目撃なし'}\n${memory.bodiesSeenText.join(' / ') || '現場目撃なし'}`,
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
            reason: { type: 'string', description: 'Short Japanese rationale (under 40 chars).' },
          },
          required: ['targetId', 'reason'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as { targetId?: unknown; reason?: unknown };
    const candidateIds = new Set(aliveCandidates.map((p) => p.id));
    const rawTarget = clampStr(parsed.targetId, 64);
    const targetId = rawTarget === 'skip' || candidateIds.has(rawTarget) ? rawTarget : 'skip';
    const reason = clampStr(parsed.reason, 60) || '議論を踏まえて判断';

    res.json({ targetId, reason });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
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
