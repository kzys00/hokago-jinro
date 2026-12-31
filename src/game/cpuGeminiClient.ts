export interface CpuDiscussRequest {
  botId: string;
  botName: string;
  toneLabel: string;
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
  latestSpeakerName?: string;
  focusHint?: string;
}

export type CpuDiscussResult =
  | { ok: true; message: string; targetPlayerId: string; confidence: number }
  | { ok: false; error: string; code?: string; status: number };

export interface CpuVoteRequest {
  botId: string;
  botName: string;
  toneLabel: string;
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
}

export type CpuVoteResult =
  | { ok: true; targetId: string; reason: string }
  | { ok: false; error: string; code?: string; status: number };

export async function requestCpuDiscuss(payload: CpuDiscussRequest): Promise<CpuDiscussResult> {
  try {
    const res = await fetch('/api/cpu/discuss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof data.code === 'string' ? data.code : undefined,
        error: typeof data.error === 'string' ? data.error : `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      message: typeof data.message === 'string' ? data.message : '',
      targetPlayerId: typeof data.targetPlayerId === 'string' ? data.targetPlayerId : '',
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function requestCpuVote(payload: CpuVoteRequest): Promise<CpuVoteResult> {
  try {
    const res = await fetch('/api/cpu/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof data.code === 'string' ? data.code : undefined,
        error: typeof data.error === 'string' ? data.error : `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      targetId: typeof data.targetId === 'string' ? data.targetId : 'skip',
      reason: typeof data.reason === 'string' ? data.reason : '',
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
