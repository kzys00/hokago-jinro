export type AppScreen =
  | 'title'
  | 'lobby'
  | 'playing'
  | 'meeting'
  | 'night'
  | 'gameover';

export type MapId = 'classroom' | 'special' | 'schoolyard';

export type GameModeId = 'night_class' | 'festival_realtime';

export type RoleId =
  | 'student'
  | 'saboteur'
  | 'prankster'
  | 'seer'
  | 'monitor'
  | 'newspaper';

export type HairStyle = 'bob' | 'short' | 'ponytail' | 'center' | 'glasses_short';

export type SabotageType = 'blackout' | 'alarm' | 'door_lock' | 'chalk_fog';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

export type ForcedRoleOption = 'random' | RoleId;

export type TaskDifficulty = 'easy' | 'normal' | 'hard';

export type CarryStage = 'pickup' | 'midway' | 'dropoff' | 'done';

export type CarryVisualId =
  | 'prints'
  | 'balls'
  | 'books'
  | 'instrument'
  | 'reagents'
  | 'tray'
  | 'artset'
  | 'micreel'
  | 'firstaid'
  | 'mop'
  | 'flyers'
  | 'exams';

export type CarryTaskKind =
  | 'carry_prints'
  | 'carry_balls'
  | 'carry_books'
  | 'carry_instrument'
  | 'carry_reagents'
  | 'carry_tray'
  | 'carry_artset'
  | 'carry_micreel'
  | 'carry_firstaid'
  | 'carry_mop'
  | 'carry_flyers'
  | 'carry_exams';

export type TaskKind =
  // 教室と廊下 (12)
  | 'blackboard_erase'
  | 'attendance_check'
  | 'print_sort'
  | 'window_lock'
  | 'locker_close'
  | 'desk_align'
  | 'chalk_refill'
  | 'vase_water'
  | 'clock_sync'
  | 'hallway_mop'
  | 'poster_pin'
  | 'broom_closet'
  // 特別教室棟 (12)
  | 'book_sort'
  | 'barcode_scan'
  | 'book_classify'
  | 'color_mix'
  | 'wire_connect'
  | 'pencil_sharpen'
  | 'piano_memory'
  | 'note_place'
  | 'tuning_needle'
  | 'volume_mixer'
  | 'script_order'
  | 'cd_check'
  // 校庭 (11)
  | 'line_draw'
  | 'ball_gather'
  | 'hurdle_align'
  | 'sand_rake'
  | 'leaf_sweep'
  | 'flower_seed'
  | 'mat_dust'
  | 'vault_box'
  | 'scoreboard_set'
  | 'faucet_close'
  | 'shed_dial'
  // 運搬タスク全12種 (Part B-1)
  | CarryTaskKind
  // 固有タスク前半25種 (Part B-2)
  | SpecialTaskB2Kind
  // 固有タスク中盤18種 (Part B-3)
  | SpecialTaskB3Kind
  // 固有タスク後半20種 (Part B-4)
  | SpecialTaskB4Kind;

export type SpecialTaskB4Kind =
  // E. 体育館・武道場・プール棟系 (8種)
  | 'gym_light'
  | 'gym_cable'
  | 'gym_hoop'
  | 'gym_tatami'
  | 'gym_armor'
  | 'gym_pool_ph'
  | 'gym_rope'
  | 'gym_lockerkey'
  // F. 屋上＆最上階系 (6種)
  | 'rf_valve'
  | 'rf_telescope'
  | 'rf_timer'
  | 'rf_sign'
  | 'rf_projector'
  | 'rf_darkroom'
  // G. 大学風・別館＆食堂アトリウム系 (6種)
  | 'un_ticket'
  | 'un_counter'
  | 'un_feedback'
  | 'un_clockgear'
  | 'un_seminar'
  | 'un_coffee';

export type SpecialTaskB3Kind =
  // C. 校庭・グラウンド系 (10種)
  | 'yd_line'
  | 'yd_net'
  | 'yd_vault'
  | 'yd_hurdle'
  | 'yd_scoreboard'
  | 'yd_sand'
  | 'yd_leaves'
  | 'yd_flower'
  | 'yd_faucet'
  | 'yd_shedlock'
  // D. 「ロ」の字・購買・生徒会系 (8種)
  | 'cm_register'
  | 'cm_vending'
  | 'cm_budget'
  | 'cm_poster'
  | 'cm_shoes'
  | 'cm_board'
  | 'cm_umbrella'
  | 'cm_stamp';

export type SpecialTaskB2Kind =
  // A. 本館・教室棟系 (10種)
  | 'cls_chalkboard'
  | 'cls_attendance'
  | 'cls_grading'
  | 'cls_windows'
  | 'cls_locker'
  | 'cls_desks'
  | 'cls_clock'
  | 'cls_collate'
  | 'cls_vent'
  | 'cls_lostfound'
  // B. 特別教室棟・回廊系 (15種)
  | 'lib_ddc'
  | 'lib_scanner'
  | 'lib_repair'
  | 'art_mix'
  | 'art_frame'
  | 'art_sketch'
  | 'mus_piano'
  | 'mus_score'
  | 'mus_tuner'
  | 'bc_mixer'
  | 'bc_script'
  | 'bc_cd'
  | 'sci_microscope'
  | 'sci_balance'
  | 'sci_label';

export interface StageCoord {
  x: number;
  z: number;
  roomName: string;
  label: string;
}

export interface DebugBotPath {
  id: string;
  points: Array<{ x: number; z: number }>;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  /** Optional tag for dynamic door locking */
  doorId?: string;
  /** If true, blocks camera raycast too */
  solidCamera?: boolean;
}

export interface RoomZone {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  color: string;
}

export interface TaskSpot {
  id: string;
  roomId: string;
  roomName: string;
  kind: TaskKind;
  title: string;
  x: number;
  z: number;
  category?: string;
  mapTags?: MapId[];
  difficulty?: TaskDifficulty;
  isCarry?: boolean;
  carryVisualId?: CarryVisualId;
  steps?: number;
  pickup?: StageCoord;
  midway?: StageCoord;
  dropoff?: StageCoord;
}

export interface SabotageFixSpot {
  id: string;
  type: SabotageType;
  label: string;
  roomName: string;
  x: number;
  z: number;
}

export interface Waypoint {
  id: string;
  x: number;
  z: number;
  roomId: string;
  neighbors: string[];
}

export interface DoorDef {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  axis: 'x' | 'z';
}

export interface MapDefinition {
  id: MapId;
  name: string;
  shortName: string;
  meetingRoomName: string;
  outdoor: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawnCenter: { x: number; z: number };
  emergencyButton: { x: number; z: number; roomName: string };
  emergencyRadius?: number;
  rooms: RoomZone[];
  walls: AABB[];
  props: AABB[];
  doors: DoorDef[];
  taskSpots: TaskSpot[];
  sabotageFixes: SabotageFixSpot[];
  waypoints: Waypoint[];
}

export interface RoleCounts {
  saboteur: number;
  prankster: number;
  seer: number;
  monitor: number;
  newspaper: number;
}

export interface LobbyRules {
  mapId: MapId;
  modeId: GameModeId;
  maxPlayers: number;
  taskCount: number;
  taskDifficulty?: TaskDifficulty;
  roles: RoleCounts;
}

export interface PlayerAppearance {
  color: string;
  colorName: string;
  hairStyle: HairStyle;
  hairColor: string;
  useCardigan: boolean;
  hasGlasses: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  appearance: PlayerAppearance;
  x: number;
  y: number;
  z: number;
  yaw: number;
  moving: boolean;
  editingBoard: boolean;
  alive: boolean;
  connected: boolean;
  tasksCompleted: number;
  tasksTotal: number;
  /** Only populated locally or revealed at gameover */
  role?: RoleId;
  bubbleText?: string;
  bubbleUntil?: number;
  kills?: number;
  protects?: number;
  history?: string[];
  /** Synced 3D carry item mesh shown in front of player's hands */
  carryingVisualId?: CarryVisualId | null;
}

export interface VictimBody {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  x: number;
  z: number;
  roomName: string;
  reported: boolean;
  createdAt: number;
}

export interface AssignedTask {
  spotId: string;
  kind: TaskKind;
  title: string;
  roomName: string;
  x: number;
  z: number;
  completed: boolean;
  category?: string;
  difficulty?: TaskDifficulty;
  isCarry?: boolean;
  carryVisualId?: CarryVisualId;
  carryStage?: CarryStage;
  steps?: number;
  pickup?: StageCoord;
  midway?: StageCoord;
  dropoff?: StageCoord;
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

export interface PhotoEvidence {
  id: string;
  photographerId: string;
  photographerName: string;
  dataUrl: string;
  location: string;
  timeLabel: string;
  submitted: boolean;
  filmNo?: number;
}

export interface RoleRevealInfo {
  role: RoleId;
  allyNames: string[];
}

export interface ActiveSabotage {
  type: SabotageType;
  label: string;
  remainingSec: number;
  totalSec: number;
  fixedSpotIds: string[];
  requiredSpotIds: string[];
  lockedDoorIds?: string[];
}

export interface MeetingState {
  reason: 'emergency' | 'report' | 'morning_hr';
  callerName: string;
  victimName?: string;
  victimRoom?: string;
  phase: 'discuss' | 'vote' | 'tally' | 'result';
  remainingSec: number;
  votes: Record<string, string>; // voterId -> targetId | 'skip'
  ejectedId: string | null;
  ejectedName: string | null;
  ejectedWasWolf: boolean | null;
  ejectedRole?: RoleId | null;
  showRoleOnEject?: boolean;
  tie: boolean;
  submittedPhotos: PhotoEvidence[];
  morningSummary?: string;
  morningHighlight?: 'victim' | 'saved' | 'none';
}

export interface GameResult {
  winner: 'students' | 'wolves';
  reason: string;
  modeId: GameModeId;
  mapId: MapId;
  players: Array<{
    id: string;
    name: string;
    color: string;
    appearance?: PlayerAppearance;
    role: RoleId;
    alive: boolean;
    tasksCompleted: number;
    tasksTotal: number;
    kills?: number;
    protects?: number;
    isBot: boolean;
  }>;
  photos: PhotoEvidence[];
}

export interface SeerReport {
  targetId: string;
  targetName: string;
  isWolf: boolean;
  dayOrPhase: string;
}

export interface PublicSyncState {
  screen: AppScreen;
  roomCode: string;
  rules: LobbyRules;
  players: PlayerState[];
  countdown: number | null;
  phaseLabel: string;
  isNight: boolean;
  dayNumber: number;
  phaseTimer: number;
  taskProgressDone: number;
  taskProgressTotal: number;
  victims: VictimBody[];
  sabotage: ActiveSabotage | null;
  meeting: MeetingState | null;
  result: GameResult | null;
  chat: ChatMessage[];
  lastToast: { id: number; text: string; tone: 'info' | 'warn' | 'danger' | 'success' } | null;
  emergencyUsesLeft?: number;
}

export interface WitnessEvent {
  time: number;
  observerId: string;
  targetId: string;
  targetName: string;
  roomName: string;
  suspicious?: boolean;
}

export interface LabelProjection {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  opacity: number;
  scale: number;
  alive: boolean;
  isHost: boolean;
  isLocal: boolean;
  bubbleText?: string;
  isVictim?: boolean;
}

export interface GameSettings {
  volume: number;
  muted: boolean;
  cameraSensitivity: number;
  cpuDifficulty?: CpuDifficulty;
  forcedRole?: ForcedRoleOption;
  taskDifficulty?: TaskDifficulty;
}

export type NetMessage =
  | { type: 'join_request'; name: string; appearance?: PlayerAppearance }
  | { type: 'join_reject'; reason: string }
  | { type: 'state_sync'; state: PublicSyncState }
  | { type: 'role_assign'; role: RoleId; tasks: AssignedTask[]; allies: string[] }
  | { type: 'player_move'; x: number; z: number; yaw: number; moving: boolean; editingBoard: boolean }
  | { type: 'player_carry'; carryingVisualId: CarryVisualId | null }
  | { type: 'chat_send'; text: string; ghostOnly: boolean }
  | { type: 'task_done'; spotId: string }
  | { type: 'task_stage'; spotId: string; stage: CarryStage }
  | { type: 'action_kill'; targetId: string }
  | { type: 'action_report'; victimId: string }
  | { type: 'action_emergency' }
  | { type: 'action_sabotage'; sabotageType: SabotageType }
  | { type: 'action_fix_sabotage'; spotId: string }
  | { type: 'action_seer'; targetId: string }
  | { type: 'seer_result'; report: SeerReport }
  | { type: 'action_protect'; targetId: string }
  | { type: 'action_vote'; targetId: string }
  | { type: 'action_submit_photo'; photo: PhotoEvidence }
  | { type: 'night_submit'; action: 'kill' | 'seer' | 'protect' | 'skip'; targetId?: string }
  | { type: 'host_closing' };
