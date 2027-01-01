export type AppScreen = 'title' | 'lobby' | 'playing' | 'meeting' | 'gameover';

export type RoleId = 'student' | 'prankster' | 'newspaper' | 'engineer' | 'scientist';

export type KillRangeId = 'short' | 'normal' | 'long';

export type TaskBarMode = 'always' | 'meeting' | 'hidden';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

export type MapId = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';

export type TaskScope = 'common' | 'map';

export type TaskEngineTag =
  | 'dragSnap'
  | 'scrubErase'
  | 'precisionDial'
  | 'circuitWire'
  | 'balanceHold'
  | 'waveSync'
  | 'sequenceMemory'
  | 'ruleSort'
  | 'orderPuzzle'
  | 'codeDecode'
  | 'timingStop'
  | 'tiltPhysics';

export type CarryVisualId =
  | 'print_stack'
  | 'firstaid_box'
  | 'broom_bucket'
  | 'box'
  | 'tray'
  | 'flask_rack'
  | 'book_bundle'
  | 'paint_kit'
  | 'lantern'
  | 'clipboard'
  | 'exam_bag'
  | 'reagent_case'
  | 'ball_basket'
  | 'archive_box'
  | 'mic_reel'
  | 'swim_basket'
  | 'instrument_case'
  | 'film_case'
  | 'art_crate'
  | 'book_cart';

export interface TaskZone {
  id: string;
  roomId: string;
  roomName: string;
  label: string;
  x: number;
  y: number;
  radius?: number;
}

export interface PlayerTaskProgress {
  taskId: string;
  stage: 'todo' | 'carrying' | 'done';
  isCommon: boolean;
}

export type HairStyleId =
  | 'bob'
  | 'short'
  | 'ponytail'
  | 'twintail'
  | 'wavy'
  | 'parted'
  | 'spiky'
  | 'bun'
  | 'fluffy'
  | 'side_braid'
  | 'mash'
  | 'two_block'
  | 'wolf'
  | 'buzz'
  | 'all_back'
  | 'swept';

export type LayerStyleId = 'none' | 'vest' | 'cardigan';
export type BottomStyleId = 'slacks' | 'skirt';
export type NeckStyleId = 'none' | 'tie' | 'ribbon';
export type SockLengthId = 'short' | 'mid' | 'high';
export type AccessoryId = 'none' | 'glasses' | 'hairpin' | 'armband';

export interface PlayerAppearance {
  color: string; // Personal ring / pin color
  genderPreset: 'female' | 'male' | 'neutral';
  hairStyle: HairStyleId;
  hairColor: string;
  skinTone: string;
  eyeColor: string;
  blazerOn: boolean;
  layerStyle: LayerStyleId;
  layerColor: string;
  bottomStyle: BottomStyleId;
  neckStyle: NeckStyleId;
  neckColor: string;
  sockLength: SockLengthId;
  accessory: AccessoryId;
}

export interface CpuPersonality {
  id: string;
  name: string;
  toneLabel: string; // 丁寧 / 元気 / クール / おっとり / 関西弁 / 優等生 / 文系 等
  behavior: 'task_rush' | 'patrol' | 'buddy' | 'solo';
  speedMul: number;
  appearance: PlayerAppearance;
}

export interface LobbyRules {
  /** 1. 参加人数: 4〜20人 */
  maxPlayers: number;
  /** 2. イタズラ屋人数: 1〜3人（人数に応じた妥当上限あり） */
  pranksterCount: number;
  /** 3. 新聞部人数: 0〜2人 */
  newspaperCount: number;
  /** 3. 整備委員（ベント使用可）人数: 0〜2人 */
  engineerCount: number;
  /** 3. 保健委員（バイタル確認可）人数: 0〜2人 */
  scientistCount: number;
  /** マップ選択 (m1..m7) */
  mapId: MapId;
  /** 4a. 共通タスク数: 0〜3個（全員に同一ID配布） */
  commonTaskCount: number;
  /** 4b. 個別タスク数: 1〜10個（各プレイヤー重複なしランダム配布） */
  individualTaskCount: number;
  /** 4. 個人あたり合計タスク数（互換用: commonTaskCount + individualTaskCount） */
  taskCount: number;
  /** 5. キルクールダウン（イタズラCD）: 10〜45秒 */
  killCooldownSec: number;
  /** 6. キル射程: 短 / 普通 / 長 */
  killRange: KillRangeId;
  /** 7. 生徒の視界: 0.5x〜1.5x */
  studentVision: number;
  /** 7. イタズラ屋の視界: 0.5x〜1.5x */
  pranksterVision: number;
  /** 8. 緊急会議の回数（1人あたり）: 0〜3回 */
  emergencyUses: number;
  /** 8. 緊急クールダウン: 10〜30秒 */
  emergencyCooldownSec: number;
  /** 9. 議論時間: 0〜180秒（0秒で即投票） */
  discussionSec: number;
  /** 9. 投票時間: 15〜180秒 */
  votingSec: number;
  /** 10. 追放時の役職公開 (Confirm Ejects) */
  confirmEjects: boolean;
  /** 11. 匿名投票 (Anonymous Votes) */
  anonymousVotes: boolean;
  /** 12. タスクバー反映タイミング */
  taskBarMode: TaskBarMode;
  /** 13. CPUの強さ */
  cpuDifficulty: CpuDifficulty;
}

export interface PlayerState {
  id: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  toneLabel?: string;
  appearance: PlayerAppearance;
  x: number;
  y: number;
  facing: number; // -1 left, +1 right
  moving: boolean;
  editingBoard: boolean;
  alive: boolean;
  connected: boolean;
  carryingTaskId?: string | null;
  bubbleText?: string;
  bubbleUntil?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor?: string;
  text: string;
  timestamp: number;
  system?: boolean;
  ghostOnly?: boolean;
}

export type SabotageId = 'blackout' | 'bell_alarm' | 'comms' | 'door_lock';

export type WinReason = 'crew_eject' | 'prankster_parity' | 'sabotage_timeout' | 'task_complete';

export type WinTeam = 'crew' | 'prankster';

export interface BodyEvidence {
  id: string;
  victimId: string;
  victimName: string;
  victimColor: string;
  victimAppearance: PlayerAppearance;
  killerId: string;
  roomId: string;
  roomName: string;
  x: number;
  y: number;
  timestamp: number;
  reported: boolean;
}

export interface SabotageState {
  id: SabotageId;
  startedAt: number;
  /** Seconds remaining for critical countdown (bell_alarm) or lock duration (door_lock). */
  remainingSec: number | null;
  /** Locked door IDs when id === 'door_lock'. */
  lockedDoorIds?: string[];
  label: string;
}

export interface PhotoMeta {
  id: string;
  photoIndex: number;
  photographerId: string;
  photographerName: string;
  roomName: string;
  timestamp: number;
  elapsedSec: number;
  width: number;
  height: number;
  sizeBytes: number;
  subjects: Array<{
    id: string;
    name: string;
    color: string;
    isBody: boolean;
  }>;
  /** Publicly shared in meeting once called. */
  shared: boolean;
}

export interface PhotoEvidence extends PhotoMeta {
  /** Base64 JPEG data URL (~800x450, auto-compressed under ~180KB). */
  dataUrl: string;
}

export interface VitalsEntry {
  id: string;
  name: string;
  color: string;
  status: 'ok' | 'trapped' | 'absent';
}

export interface MeetingState {
  phase: 'intro' | 'discussion' | 'voting' | 'tally';
  reason: 'report' | 'emergency';
  callerId: string;
  callerName: string;
  reportedVictimName?: string;
  reportedVictimColor?: string;
  reportedRoomName?: string;
  timerSec: number;
  /** Host-authoritative Unix ms timestamp when current phase ends. */
  phaseEndAt: number;
  /** Total duration in seconds for current phase progress bar. */
  phaseTotalSec: number;
  /** Optional early tally finish timestamp (~0.8s after all living players confirm). */
  earlyFinishAt?: number | null;
  /** Map voterId -> targetPlayerId or 'skip'. */
  votes: Record<string, string>;
  ejectedId: string | null;
  ejectedName: string | null;
  ejectedRole: RoleId | null;
  tallySummary: string;
  wasTie: boolean;
  sharedPhotos: PhotoMeta[];
}

export interface GameOverState {
  winner: WinTeam;
  reason: WinReason;
  reasonText: string;
  roles: Record<string, RoleId>;
  survivors: number;
  totalPlayers: number;
  durationSec: number;
  photos: PhotoMeta[];
}

export interface PublicSyncState {
  screen: AppScreen;
  roomCode: string;
  isSolo: boolean;
  rules: LobbyRules;
  players: PlayerState[];
  countdown: number | null;
  chat: ChatMessage[];
  phaseNote: string;
  /** Phase 4 live match state */
  bodies: BodyEvidence[];
  sabotage: SabotageState | null;
  meeting: MeetingState | null;
  gameOver: GameOverState | null;
  tasksCompleted: number;
  tasksTotal: number;
}

export interface PrivateRolePacket {
  role: RoleId;
  allies: string[];
  taskIds: string[];
  commonTaskIds: string[];
  mapId: MapId;
}

export interface BotSyncEntry {
  id: string;
  x: number;
  y: number;
  facing: number;
  moving: boolean;
  carryingTaskId?: string | null;
  bubbleText?: string;
  bubbleUntil?: number;
}

export type NetMessage =
  | { type: 'join_request'; name: string; appearance: PlayerAppearance }
  | { type: 'join_reject'; reason: string }
  | { type: 'state_sync'; state: PublicSyncState }
  | { type: 'bots_sync'; bots: BotSyncEntry[] }
  | { type: 'role_assign'; packet: PrivateRolePacket }
  | {
      type: 'player_move';
      x: number;
      y: number;
      facing: number;
      moving: boolean;
      editingBoard: boolean;
      carryingTaskId?: string | null;
    }
  | { type: 'appearance_update'; appearance: PlayerAppearance }
  | { type: 'chat_send'; text: string; ghostOnly?: boolean }
  | { type: 'action_kill'; targetId: string }
  | { type: 'action_report'; bodyId: string }
  | { type: 'action_emergency' }
  | { type: 'action_sabotage'; sabotageId: SabotageId; wing?: 'north' | 'mid' | 'south' }
  | { type: 'action_repair'; sabotageId: SabotageId }
  | { type: 'task_step_complete'; taskId: string; stage: 'carrying' | 'done' }
  | { type: 'carrying_update'; carryingTaskId: string | null }
  | { type: 'action_photo'; meta: PhotoMeta }
  | { type: 'photo_chunk_start'; transferId: string; meta: PhotoMeta; totalChunks: number }
  | { type: 'photo_chunk'; transferId: string; idx: number; chunk: string }
  | { type: 'vote_cast'; targetId: string }
  | { type: 'host_closing' };
