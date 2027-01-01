import { CpuDifficulty } from './types';
import { PhotoEvidenceSummary } from './aiDiscussion';

const REQUEST_TIMEOUT_MS = 7000;
let clientCooldownUntilMs = 0;

export function isGeminiCoolingDown(): boolean {
  return Date.now() < clientCooldownUntilMs;
}

export function resetGeminiCooldown(): void {
  clientCooldownUntilMs = 0;
}

function applyCooldownFromPayload(data: Record<string, unknown>, status: number): void {
  const code = typeof data.code === 'string' ? data.code : '';
  const retrySec =
    typeof data.retryAfterSec === 'number' && Number.isFinite(data.retryAfterSec)
      ? Math.max(3, Math.min(300, data.retryAfterSec))
      : 0;

  if (code === 'RATE_LIMITED' || status === 429) {
    clientCooldownUntilMs = Date.now() + Math.max(45, retrySec || 60) * 1000;
    return;
  }
  if (code === 'GEMINI_KEY_MISSING' || code === 'API_KEY_INVALID' || status === 503 || status === 403) {
    clientCooldownUntilMs = Date.now() + 180_000;
    return;
  }
  if (code === 'BUSY') {
    clientCooldownUntilMs = Date.now() + 2500;
    return;
  }
  if (retrySec > 0) {
    clientCooldownUntilMs = Date.now() + retrySec * 1000;
  }
}

export interface CpuLobbyRequest {
  botId: string;
  botName: string;
  toneLabel: string;
  cpuDifficulty: CpuDifficulty;
  trigger: 'chat' | 'rule_change';
  playerText?: string;
  ruleSummary?: string;
  recentChat: Array<{ senderName: string; text: string }>;
}

export type CpuLobbyResult =
  | { ok: true; message: string }
  | { ok: false; fallback?: boolean; error: string; code?: string; status: number };

export interface CpuDiscussRequest {
  botId: string;
  botName: string;
  toneLabel: string;
  cpuDifficulty: CpuDifficulty;
  botRole: string;
  allyNames: string[];
  reason: 'report' | 'emergency';
  victimName?: string;
  roomName?: string;
  players: Array<{ id: string; name: string; alive: boolean }>;
  recentChat: Array<{ senderName: string; text: string }>;
  memory: {
    currentRoom: string;
    visitedRooms: string[];
    sightingsText: string[];
    bodiesSeenText: string[];
    topSuspicions: Array<{ playerId: string; score: number; reasons: string[] }>;
  };
  photoEvidence?: PhotoEvidenceSummary[];
  latestSpeakerName?: string;
  focusHint?: string;
}

export type CpuDiscussResult =
  | { ok: true; message: string; suspect: string | null; targetPlayerId: string; confidence: number }
  | { ok: false; fallback?: boolean; error: string; code?: string; status: number };

export interface CpuVoteRequest {
  botId: string;
  botName: string;
  toneLabel: string;
  cpuDifficulty: CpuDifficulty;
  botRole: string;
  allyIds: string[];
  players: Array<{ id: string; name: string; alive: boolean }>;
  recentChat: Array<{ senderName: string; text: string }>;
  memory: {
    currentRoom: string;
    visitedRooms: string[];
    sightingsText: string[];
    bodiesSeenText: string[];
    topSuspicions: Array<{ playerId: string; score: number; reasons: string[] }>;
  };
  photoEvidence?: PhotoEvidenceSummary[];
}

export type CpuVoteResult =
  | { ok: true; targetId: string; reason: string }
  | { ok: false; fallback?: boolean; error: string; code?: string; status: number };

async function fetchJsonSafe(
  url: string,
  payload: unknown,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{ status: number; okHttp: boolean; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const rawText = await res.text().catch(() => '');
    let data: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
    } catch {
      // Upstream gateway returned plain text such as "Rate exceeded." — sanitize strictly!
      if (res.status === 429 || /rate\s*exceed|rate\s*limit|too\s*many/i.test(rawText)) {
        data = {
          ok: false,
          fallback: true,
          code: 'RATE_LIMITED',
          retryAfterSec: 60,
          error: '利用上限を回避するため、内蔵の協力AIで会話を続けています。',
        };
      }
    }
    return { status: res.status, okHttp: res.ok, data };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestCpuLobbyReply(payload: CpuLobbyRequest): Promise<CpuLobbyResult> {
  if (isGeminiCoolingDown()) {
    return { ok: false, fallback: true, status: 0, code: 'COOLDOWN', error: '内蔵の協力AIで会話を続けています。' };
  }
  try {
    const { status, okHttp, data } = await fetchJsonSafe('/api/cpu/lobby', payload);
    if (!okHttp || data.ok === false || data.fallback === true) {
      applyCooldownFromPayload(data, status);
      return {
        ok: false,
        fallback: true,
        status,
        code: typeof data.code === 'string' ? data.code : status === 429 ? 'RATE_LIMITED' : undefined,
        error: '内蔵の協力AIで会話を続けています。',
      };
    }
    const message = typeof data.message === 'string' ? data.message : '';
    if (!message) {
      return { ok: false, fallback: true, status, code: 'EMPTY', error: '内蔵の協力AIで会話を続けています。' };
    }
    return { ok: true, message };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    clientCooldownUntilMs = Date.now() + 12_000;
    return {
      ok: false,
      fallback: true,
      status: 0,
      code: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
      error: '内蔵の協力AIで会話を続けています。',
    };
  }
}

export async function requestCpuDiscuss(payload: CpuDiscussRequest): Promise<CpuDiscussResult> {
  if (isGeminiCoolingDown()) {
    return { ok: false, fallback: true, status: 0, code: 'COOLDOWN', error: '内蔵の協力AIで議論を続けています。' };
  }
  try {
    const { status, okHttp, data } = await fetchJsonSafe('/api/cpu/discuss', payload);
    if (!okHttp || data.ok === false || data.fallback === true) {
      applyCooldownFromPayload(data, status);
      return {
        ok: false,
        fallback: true,
        status,
        code: typeof data.code === 'string' ? data.code : status === 429 ? 'RATE_LIMITED' : undefined,
        error: '内蔵の協力AIで議論を続けています。',
      };
    }
    const message = typeof data.message === 'string' ? data.message : '';
    if (!message) {
      return { ok: false, fallback: true, status, code: 'EMPTY', error: '内蔵の協力AIで議論を続けています。' };
    }
    return {
      ok: true,
      message,
      suspect: typeof data.suspect === 'string' ? data.suspect : null,
      targetPlayerId: typeof data.targetPlayerId === 'string' ? data.targetPlayerId : '',
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    clientCooldownUntilMs = Date.now() + 12_000;
    return {
      ok: false,
      fallback: true,
      status: 0,
      code: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
      error: '内蔵の協力AIで議論を続けています。',
    };
  }
}

export async function requestCpuVote(payload: CpuVoteRequest): Promise<CpuVoteResult> {
  if (isGeminiCoolingDown()) {
    return { ok: false, fallback: true, status: 0, code: 'COOLDOWN', error: '内蔵の協力AIで判断しました。' };
  }
  try {
    const { status, okHttp, data } = await fetchJsonSafe('/api/cpu/vote', payload);
    if (!okHttp || data.ok === false || data.fallback === true) {
      applyCooldownFromPayload(data, status);
      return {
        ok: false,
        fallback: true,
        status,
        code: typeof data.code === 'string' ? data.code : status === 429 ? 'RATE_LIMITED' : undefined,
        error: '内蔵の協力AIで判断しました。',
      };
    }
    return {
      ok: true,
      targetId: typeof data.targetId === 'string' ? data.targetId : 'skip',
      reason: typeof data.reason === 'string' ? data.reason : '',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    clientCooldownUntilMs = Date.now() + 12_000;
    return {
      ok: false,
      fallback: true,
      status: 0,
      code: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
      error: '内蔵の協力AIで判断しました。',
    };
  }
}
