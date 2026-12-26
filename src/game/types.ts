export type AppScreen = 'title' | 'lobby' | 'playing' | 'meeting' | 'gameover';

export type RoleId = 'student' | 'prankster' | 'newspaper' | 'seer';

export type KillRangeId = 'short' | 'normal' | 'long';

export type TaskBarMode = 'always' | 'meeting' | 'hidden';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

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
  | 'side_braid';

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
  /** 3. 占い師人数: 0〜2人 */
  seerCount: number;
  /** 4. 個人あたりタスク数: 3〜10個 */
  taskCount: number;
  /** 5. キルクールダウン（反省文CD）: 10〜45秒 */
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
  /** 9. 議論時間: 15〜120秒 */
  discussionSec: number;
  /** 9. 投票時間: 15〜120秒 */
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

export interface PublicSyncState {
  screen: AppScreen;
  roomCode: string;
  isSolo: boolean;
  rules: LobbyRules;
  players: PlayerState[];
  countdown: number | null;
  chat: ChatMessage[];
  phaseNote: string;
}

export interface PrivateRolePacket {
  role: RoleId;
  allies: string[];
  taskIds: string[];
}

export type NetMessage =
  | { type: 'join_request'; name: string; appearance: PlayerAppearance }
  | { type: 'join_reject'; reason: string }
  | { type: 'state_sync'; state: PublicSyncState }
  | { type: 'role_assign'; packet: PrivateRolePacket }
  | {
      type: 'player_move';
      x: number;
      y: number;
      facing: number;
      moving: boolean;
      editingBoard: boolean;
    }
  | { type: 'appearance_update'; appearance: PlayerAppearance }
  | { type: 'chat_send'; text: string; ghostOnly?: boolean }
  | { type: 'host_closing' };
