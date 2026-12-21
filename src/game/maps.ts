import { MapDefinition, MapId, AABB } from './types';

function makeRoomWalls(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  t: number,
  gaps: Array<{ side: 'n' | 's' | 'w' | 'e'; center: number; width: number }>
): AABB[] {
  const walls: AABB[] = [];
  const addSegment = (
    side: 'n' | 's' | 'w' | 'e',
    a: number,
    b: number
  ) => {
    if (b - a < 0.2) return;
    if (side === 'n') {
      walls.push({ minX: a, maxX: b, minZ: minZ - t / 2, maxZ: minZ + t / 2, solidCamera: true });
    } else if (side === 's') {
      walls.push({ minX: a, maxX: b, minZ: maxZ - t / 2, maxZ: maxZ + t / 2, solidCamera: true });
    } else if (side === 'w') {
      walls.push({ minX: minX - t / 2, maxX: minX + t / 2, minZ: a, maxZ: b, solidCamera: true });
    } else {
      walls.push({ minX: maxX - t / 2, maxX: maxX + t / 2, minZ: a, maxZ: b, solidCamera: true });
    }
  };

  (['n', 's', 'w', 'e'] as const).forEach((side) => {
    const start = side === 'n' || side === 's' ? minX : minZ;
    const end = side === 'n' || side === 's' ? maxX : maxZ;
    const sideGaps = gaps
      .filter((g) => g.side === side)
      .sort((a, b) => a.center - b.center);
    let cursor = start;
    for (const g of sideGaps) {
      const gStart = Math.max(start, g.center - g.width / 2);
      const gEnd = Math.min(end, g.center + g.width / 2);
      addSegment(side, cursor, gStart);
      cursor = Math.max(cursor, gEnd);
    }
    addSegment(side, cursor, end);
  });

  return walls;
}

/**
 * Map 1: 教室と廊下
 * 4 classrooms (2 pairs symmetrically flanking central Meeting Room) connected by 1 main corridor.
 */
const CLASSROOM_MAP: MapDefinition = {
  id: 'classroom',
  name: '教室と廊下',
  shortName: '教室と廊下',
  meetingRoomName: '会議室',
  outdoor: false,
  bounds: { minX: -24, maxX: 24, minZ: -14, maxZ: 12 },
  spawnCenter: { x: 0, z: -2 },
  emergencyButton: { x: 0, z: -2.2, roomName: '会議室' },
  rooms: [
    { id: 'room_1a', name: '1年A組', minX: -24, maxX: -14, minZ: -14, maxZ: -1, color: '#9e7b5b' },
    { id: 'room_1b', name: '1年B組', minX: -14, maxX: -5, minZ: -14, maxZ: -1, color: '#a88462' },
    { id: 'meeting', name: '会議室', minX: -5, maxX: 5, minZ: -14, maxZ: -1, color: '#6ba38d' },
    { id: 'room_2a', name: '2年A組', minX: 5, maxX: 14, minZ: -14, maxZ: -1, color: '#9c7858' },
    { id: 'room_2b', name: '2年B組', minX: 14, maxX: 24, minZ: -14, maxZ: -1, color: '#8f6f51' },
    { id: 'corridor', name: '本館廊下', minX: -24, maxX: 24, minZ: -1, maxZ: 9, color: '#cfc6b8' },
  ],
  walls: [
    // Outer shell
    { minX: -24.4, maxX: 24.4, minZ: -14.4, maxZ: -13.6, solidCamera: true }, // North
    { minX: -24.4, maxX: 24.4, minZ: 8.6, maxZ: 9.4, solidCamera: true }, // South (corridor window wall)
    { minX: -24.4, maxX: -23.6, minZ: -14.4, maxZ: 9.4, solidCamera: true }, // West
    { minX: 23.6, maxX: 24.4, minZ: -14.4, maxZ: 9.4, solidCamera: true }, // East
    // Partition walls between rooms (with doors into corridor & subtle adjoining doors)
    { minX: -14.2, maxX: -13.8, minZ: -14, maxZ: -6, solidCamera: true },
    { minX: -14.2, maxX: -13.8, minZ: -3, maxZ: -1, solidCamera: true },
    { minX: -5.2, maxX: -4.8, minZ: -14, maxZ: -1, solidCamera: true },
    { minX: 4.8, maxX: 5.2, minZ: -14, maxZ: -1, solidCamera: true },
    { minX: 13.8, maxX: 14.2, minZ: -14, maxZ: -6, solidCamera: true },
    { minX: 13.8, maxX: 14.2, minZ: -3, maxZ: -1, solidCamera: true },
    // South wall of the 5 rooms along corridor (z = -1) with wide 3.2m doorways
    ...makeRoomWalls(-24, -14, -14, -1, 0.4, [{ side: 's', center: -19, width: 3.4 }]).filter(
      (w) => w.minZ > -2
    ),
    ...makeRoomWalls(-14, -5, -14, -1, 0.4, [{ side: 's', center: -9.5, width: 3.4 }]).filter(
      (w) => w.minZ > -2
    ),
    ...makeRoomWalls(-5, 5, -14, -1, 0.4, [{ side: 's', center: 0, width: 4.2 }]).filter(
      (w) => w.minZ > -2
    ),
    ...makeRoomWalls(5, 14, -14, -1, 0.4, [{ side: 's', center: 9.5, width: 3.4 }]).filter(
      (w) => w.minZ > -2
    ),
    ...makeRoomWalls(14, 24, -14, -1, 0.4, [{ side: 's', center: 19, width: 3.4 }]).filter(
      (w) => w.minZ > -2
    ),
  ],
  props: [
    // Meeting table (center)
    { minX: -2.1, maxX: 2.1, minZ: -9.0, maxZ: -5.8 },
    // Desks in 1A
    { minX: -22.2, maxX: -20.2, minZ: -10.5, maxZ: -9.2 },
    { minX: -18.6, maxX: -16.6, minZ: -10.5, maxZ: -9.2 },
    { minX: -22.2, maxX: -20.2, minZ: -7.2, maxZ: -5.9 },
    { minX: -18.6, maxX: -16.6, minZ: -7.2, maxZ: -5.9 },
    // Desks in 1B
    { minX: -12.4, maxX: -10.4, minZ: -10.5, maxZ: -9.2 },
    { minX: -8.6, maxX: -6.6, minZ: -10.5, maxZ: -9.2 },
    { minX: -12.4, maxX: -10.4, minZ: -7.2, maxZ: -5.9 },
    // Desks in 2A
    { minX: 6.6, maxX: 8.6, minZ: -10.5, maxZ: -9.2 },
    { minX: 10.4, maxX: 12.4, minZ: -10.5, maxZ: -9.2 },
    { minX: 10.4, maxX: 12.4, minZ: -7.2, maxZ: -5.9 },
    // Desks in 2B
    { minX: 16.6, maxX: 18.6, minZ: -10.5, maxZ: -9.2 },
    { minX: 20.2, maxX: 22.2, minZ: -10.5, maxZ: -9.2 },
    { minX: 16.6, maxX: 18.6, minZ: -7.2, maxZ: -5.9 },
    { minX: 20.2, maxX: 22.2, minZ: -7.2, maxZ: -5.9 },
  ],
  doors: [
    { id: 'door_1a', label: '1年A組 扉', x: -19, z: -1, width: 3.4, depth: 0.45, axis: 'x' },
    { id: 'door_1b', label: '1年B組 扉', x: -9.5, z: -1, width: 3.4, depth: 0.45, axis: 'x' },
    { id: 'door_2a', label: '2年A組 扉', x: 9.5, z: -1, width: 3.4, depth: 0.45, axis: 'x' },
    { id: 'door_2b', label: '2年B組 扉', x: 19, z: -1, width: 3.4, depth: 0.45, axis: 'x' },
  ],
  taskSpots: [
    { id: 'c_bb_1a', roomId: 'room_1a', roomName: '1年A組', kind: 'blackboard_erase', title: '黒板消し', x: -19, z: -12.3 },
    { id: 'c_att_1b', roomId: 'room_1b', roomName: '1年B組', kind: 'attendance_check', title: '出席簿チェック', x: -9.5, z: -12.1 },
    { id: 'c_print_2a', roomId: 'room_2a', roomName: '2年A組', kind: 'print_sort', title: 'プリント仕分け', x: 9.5, z: -12.1 },
    { id: 'c_win_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'window_lock', title: '窓のカギ閉め', x: -15, z: 7.4 },
    { id: 'c_lock_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'locker_close', title: 'ロッカー整理', x: 15, z: 7.4 },
    { id: 'c_desk_2b', roomId: 'room_2b', roomName: '2年B組', kind: 'desk_align', title: '机のズレ直し', x: 19, z: -4.2 },
  ],
  sabotageFixes: [
    { id: 'c_fix_brk', type: 'blackout', label: '配電盤を戻す', roomName: '本館廊下（西）', x: -21.5, z: 4.0 },
    { id: 'c_fix_al1', type: 'alarm', label: '非常ベル解除 A', roomName: '1年A組', x: -22.2, z: -3.2 },
    { id: 'c_fix_al2', type: 'alarm', label: '非常ベル解除 B', roomName: '2年B組', x: 22.2, z: -3.2 },
    { id: 'c_fix_chk', type: 'chalk_fog', label: 'チョーク粉掃除', roomName: '会議室', x: 0, z: -12.1 },
  ],
  waypoints: [
    { id: 'wc_cor_w', x: -19, z: 3.2, roomId: 'corridor', neighbors: ['wc_cor_1b', 'wc_1a_d'] },
    { id: 'wc_cor_1b', x: -9.5, z: 3.2, roomId: 'corridor', neighbors: ['wc_cor_w', 'wc_cor_c', 'wc_1b_d'] },
    { id: 'wc_cor_c', x: 0, z: 3.2, roomId: 'corridor', neighbors: ['wc_cor_1b', 'wc_cor_2a', 'wc_mt_d'] },
    { id: 'wc_cor_2a', x: 9.5, z: 3.2, roomId: 'corridor', neighbors: ['wc_cor_c', 'wc_cor_e', 'wc_2a_d'] },
    { id: 'wc_cor_e', x: 19, z: 3.2, roomId: 'corridor', neighbors: ['wc_cor_2a', 'wc_2b_d'] },
    { id: 'wc_1a_d', x: -19, z: -3.8, roomId: 'room_1a', neighbors: ['wc_cor_w', 'wc_1a_n'] },
    { id: 'wc_1a_n', x: -19, z: -12.0, roomId: 'room_1a', neighbors: ['wc_1a_d'] },
    { id: 'wc_1b_d', x: -9.5, z: -3.8, roomId: 'room_1b', neighbors: ['wc_cor_1b', 'wc_1b_n'] },
    { id: 'wc_1b_n', x: -9.5, z: -12.0, roomId: 'room_1b', neighbors: ['wc_1b_d'] },
    { id: 'wc_mt_d', x: 0, z: -3.2, roomId: 'meeting', neighbors: ['wc_cor_c', 'wc_mt_e', 'wc_mt_w'] },
    { id: 'wc_mt_e', x: 3.4, z: -7.5, roomId: 'meeting', neighbors: ['wc_mt_d'] },
    { id: 'wc_mt_w', x: -3.4, z: -7.5, roomId: 'meeting', neighbors: ['wc_mt_d'] },
    { id: 'wc_2a_d', x: 9.5, z: -3.8, roomId: 'room_2a', neighbors: ['wc_cor_2a', 'wc_2a_n'] },
    { id: 'wc_2a_n', x: 9.5, z: -12.0, roomId: 'room_2a', neighbors: ['wc_2a_d'] },
    { id: 'wc_2b_d', x: 19, z: -3.8, roomId: 'room_2b', neighbors: ['wc_cor_e', 'wc_2b_n'] },
    { id: 'wc_2b_n', x: 19, z: -12.0, roomId: 'room_2b', neighbors: ['wc_2b_d'] },
  ],
};

/**
 * Map 2: 図書室・図工室・音楽室・放送室
 * 4 spacious special rooms surrounding a central courtyard, encircled by a wide square outer corridor.
 * Meeting room: 図書室. Emergency button: 放送室.
 */
const SPECIAL_MAP: MapDefinition = {
  id: 'special',
  name: '図書室・図工室・音楽室・放送室',
  shortName: '特別教室棟',
  meetingRoomName: '図書室',
  outdoor: false,
  bounds: { minX: -22, maxX: 22, minZ: -22, maxZ: 22 },
  spawnCenter: { x: 0, z: -11 },
  emergencyButton: { x: 11, z: 11, roomName: '放送室' },
  rooms: [
    { id: 'library', name: '図書室', minX: -16, maxX: -4, minZ: -16, maxZ: -4, color: '#9e7b5b' },
    { id: 'art', name: '図工室', minX: 4, maxX: 16, minZ: -16, maxZ: -4, color: '#c48f6e' },
    { id: 'music', name: '音楽室', minX: -16, maxX: -4, minZ: 4, maxZ: 16, color: '#7a8ea3' },
    { id: 'broadcast', name: '放送室', minX: 4, maxX: 16, minZ: 4, maxZ: 16, color: '#6ba38d' },
    { id: 'corridor_outer', name: '外周廊下', minX: -22, maxX: 22, minZ: -22, maxZ: 22, color: '#cfc6b8' },
  ],
  walls: [
    // Outer corridor shell
    { minX: -22.4, maxX: 22.4, minZ: -22.4, maxZ: -21.6, solidCamera: true },
    { minX: -22.4, maxX: 22.4, minZ: 21.6, maxZ: 22.4, solidCamera: true },
    { minX: -22.4, maxX: -21.6, minZ: -22.4, maxZ: 22.4, solidCamera: true },
    { minX: 21.6, maxX: 22.4, minZ: -22.4, maxZ: 22.4, solidCamera: true },
    // Library (NW: -16..-4, -16..-4)
    ...makeRoomWalls(-16, -4, -16, -4, 0.4, [
      { side: 'n', center: -10, width: 3.8 },
      { side: 'e', center: -10, width: 3.8 },
      { side: 's', center: -10, width: 3.6 },
    ]),
    // Art room (NE: 4..16, -16..-4)
    ...makeRoomWalls(4, 16, -16, -4, 0.4, [
      { side: 'n', center: 10, width: 3.8 },
      { side: 'w', center: -10, width: 3.8 },
      { side: 's', center: 10, width: 3.6 },
    ]),
    // Music room (SW: -16..-4, 4..16)
    ...makeRoomWalls(-16, -4, 4, 16, 0.4, [
      { side: 's', center: -10, width: 3.8 },
      { side: 'e', center: 10, width: 3.8 },
      { side: 'n', center: -10, width: 3.6 },
    ]),
    // Broadcast room (SE: 4..16, 4..16)
    ...makeRoomWalls(4, 16, 4, 16, 0.4, [
      { side: 's', center: 10, width: 3.8 },
      { side: 'w', center: 10, width: 3.8 },
      { side: 'n', center: 10, width: 3.6 },
    ]),
    // Central courtyard low planter curb (players walk around the courtyard crossways)
    { minX: -2.2, maxX: 2.2, minZ: -2.2, maxZ: 2.2, solidCamera: false },
  ],
  props: [
    // Library bookshelves
    { minX: -14.8, maxX: -12.6, minZ: -13.6, maxZ: -12.8 },
    { minX: -14.8, maxX: -12.6, minZ: -7.8, maxZ: -7.0 },
    // Art tables
    { minX: 11.4, maxX: 14.2, minZ: -12.8, maxZ: -11.2 },
    // Music piano
    { minX: -14.4, maxX: -11.8, minZ: 11.8, maxZ: 13.8 },
    // Broadcast desk
    { minX: 7.4, maxX: 9.8, minZ: 13.4, maxZ: 14.6 },
  ],
  doors: [
    { id: 'sp_door_lib', label: '図書室 扉', x: -10, z: -16, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_art', label: '図工室 扉', x: 10, z: -16, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_mus', label: '音楽室 扉', x: -10, z: 16, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_brd', label: '放送室 扉', x: 10, z: 16, width: 3.8, depth: 0.45, axis: 'x' },
  ],
  taskSpots: [
    { id: 's_book', roomId: 'library', roomName: '図書室', kind: 'book_sort', title: '背表紙の並べ替え', x: -11.6, z: -13.8 },
    { id: 's_scan', roomId: 'library', roomName: '図書室', kind: 'barcode_scan', title: '貸出バーコード', x: -7.0, z: -6.4 },
    { id: 's_color', roomId: 'art', roomName: '図工室', kind: 'color_mix', title: '絵の具の混色', x: 12.6, z: -9.6 },
    { id: 's_wire', roomId: 'art', roomName: '図工室', kind: 'wire_connect', title: '配線つなぎ', x: 6.4, z: -13.8 },
    { id: 's_piano', roomId: 'music', roomName: '音楽室', kind: 'piano_memory', title: '鍵盤の記憶タップ', x: -10.4, z: 12.8 },
    { id: 's_mix', roomId: 'broadcast', roomName: '放送室', kind: 'volume_mixer', title: '音量ミキサー調整', x: 8.6, z: 12.0 },
    { id: 's_chime', roomId: 'broadcast', roomName: '放送室', kind: 'chime_switch', title: 'チャイム起動', x: 13.8, z: 6.8 },
  ],
  sabotageFixes: [
    { id: 's_fix_brk', type: 'blackout', label: '配電盤を戻す', roomName: '外周廊下（西）', x: -19.2, z: 0 },
    { id: 's_fix_al1', type: 'alarm', label: '放送ジャック解除 A', roomName: '放送室', x: 14.0, z: 13.6 },
    { id: 's_fix_al2', type: 'alarm', label: '放送ジャック解除 B', roomName: '音楽室', x: -14.0, z: 6.2 },
    { id: 's_fix_chk', type: 'chalk_fog', label: '粉塵を掃く', roomName: '図工室', x: 10, z: -6.2 },
  ],
  waypoints: [
    { id: 'ws_nw', x: -19, z: -19, roomId: 'corridor_outer', neighbors: ['ws_n', 'ws_w'] },
    { id: 'ws_n', x: 0, z: -19, roomId: 'corridor_outer', neighbors: ['ws_nw', 'ws_ne', 'ws_mid_n'] },
    { id: 'ws_ne', x: 19, z: -19, roomId: 'corridor_outer', neighbors: ['ws_n', 'ws_e'] },
    { id: 'ws_e', x: 19, z: 0, roomId: 'corridor_outer', neighbors: ['ws_ne', 'ws_se', 'ws_mid_e'] },
    { id: 'ws_se', x: 19, z: 19, roomId: 'corridor_outer', neighbors: ['ws_e', 'ws_s'] },
    { id: 'ws_s', x: 0, z: 19, roomId: 'corridor_outer', neighbors: ['ws_se', 'ws_sw', 'ws_mid_s'] },
    { id: 'ws_sw', x: -19, z: 19, roomId: 'corridor_outer', neighbors: ['ws_s', 'ws_w'] },
    { id: 'ws_w', x: -19, z: 0, roomId: 'corridor_outer', neighbors: ['ws_sw', 'ws_nw', 'ws_mid_w'] },
    { id: 'ws_mid_n', x: 0, z: -10, roomId: 'corridor_outer', neighbors: ['ws_n', 'ws_lib', 'ws_art'] },
    { id: 'ws_mid_s', x: 0, z: 10, roomId: 'corridor_outer', neighbors: ['ws_s', 'ws_mus', 'ws_brd'] },
    { id: 'ws_mid_w', x: -10, z: 0, roomId: 'corridor_outer', neighbors: ['ws_w', 'ws_lib', 'ws_mus'] },
    { id: 'ws_mid_e', x: 10, z: 0, roomId: 'corridor_outer', neighbors: ['ws_e', 'ws_art', 'ws_brd'] },
    { id: 'ws_lib', x: -10, z: -10, roomId: 'library', neighbors: ['ws_mid_n', 'ws_mid_w'] },
    { id: 'ws_art', x: 10, z: -10, roomId: 'art', neighbors: ['ws_mid_n', 'ws_mid_e'] },
    { id: 'ws_mus', x: -10, z: 10, roomId: 'music', neighbors: ['ws_mid_s', 'ws_mid_w'] },
    { id: 'ws_brd', x: 10, z: 10, roomId: 'broadcast', neighbors: ['ws_mid_s', 'ws_mid_e'] },
  ],
};

/**
 * Map 3: 校庭
 * Large open-air schoolyard framed by chain-link fences, cherry trees, sports shed, sandpit, hoops, benches.
 * Meeting spot: Center Circle.
 */
const SCHOOLYARD_MAP: MapDefinition = {
  id: 'schoolyard',
  name: '校庭',
  shortName: '校庭',
  meetingRoomName: 'センターサークル',
  outdoor: true,
  bounds: { minX: -28, maxX: 28, minZ: -24, maxZ: 24 },
  spawnCenter: { x: 0, z: 5 },
  emergencyButton: { x: 0, z: 0, roomName: 'センターサークル' },
  rooms: [
    { id: 'center', name: 'センターサークル', minX: -6, maxX: 6, minZ: -6, maxZ: 6, color: '#cfa97e' },
    { id: 'court', name: 'バスケコート', minX: -24, maxX: -8, minZ: -16, maxZ: 4, color: '#8f9d9e' },
    { id: 'sandpit', name: '砂場・遊具', minX: 10, maxX: 24, minZ: -18, maxZ: -6, color: '#d7be96' },
    { id: 'track', name: 'トラック', minX: -26, maxX: 26, minZ: 6, maxZ: 22, color: '#b98f6b' },
    { id: 'shed', name: '体育倉庫前', minX: 10, maxX: 26, minZ: 2, maxZ: 14, color: '#8c9699' },
    { id: 'sakura', name: '桜並木', minX: -26, maxX: 26, minZ: -23, maxZ: -15, color: '#dfb2b8' },
  ],
  walls: [
    // Perimeter chain-link fence (low collision walls around the schoolyard; outdoor terrain extends beyond!)
    { minX: -28.4, maxX: 28.4, minZ: -24.4, maxZ: -23.6, solidCamera: false },
    { minX: -28.4, maxX: 28.4, minZ: 23.6, maxZ: 24.4, solidCamera: false },
    { minX: -28.4, maxX: -27.6, minZ: -24.4, maxZ: 24.4, solidCamera: false },
    { minX: 27.6, maxX: 28.4, minZ: -24.4, maxZ: 24.4, solidCamera: false },
  ],
  props: [
    // Sports equipment shed
    { minX: 19.5, maxX: 25.5, minZ: 4.5, maxZ: 10.5, solidCamera: true },
    // Basketball hoop bases
    { minX: -16.8, maxX: -15.2, minZ: -15.6, maxZ: -14.4 },
    { minX: -16.8, maxX: -15.2, minZ: 2.4, maxZ: 3.6 },
    // Benches
    { minX: -6.2, maxX: -2.2, minZ: -20.5, maxZ: -19.2 },
    { minX: 2.2, maxX: 6.2, minZ: -20.5, maxZ: -19.2 },
    // Cherry tree trunks
    { minX: -20.6, maxX: -19.4, minZ: -20.6, maxZ: -19.4 },
    { minX: -10.6, maxX: -9.4, minZ: -20.6, maxZ: -19.4 },
    { minX: 10.4, maxX: 11.6, minZ: -20.6, maxZ: -19.4 },
    { minX: 20.4, maxX: 21.6, minZ: -20.6, maxZ: -19.4 },
  ],
  doors: [
    { id: 'sy_gate_shed', label: '体育倉庫 扉', x: 18.8, z: 7.5, width: 2.8, depth: 0.45, axis: 'z' },
  ],
  taskSpots: [
    { id: 'y_line', roomId: 'track', roomName: 'トラック', kind: 'line_draw', title: 'ライン引き', x: -8, z: 14 },
    { id: 'y_ball', roomId: 'court', roomName: 'バスケコート', kind: 'ball_gather', title: 'ボール回収', x: -16, z: -6 },
    { id: 'y_hurdle', roomId: 'track', roomName: 'トラック', kind: 'hurdle_align', title: 'ハードル配置', x: 8, z: 16 },
    { id: 'y_sand', roomId: 'sandpit', roomName: '砂場・遊具', kind: 'sand_rake', title: '砂場ならし', x: 16, z: -12 },
    { id: 'y_leaf', roomId: 'sakura', roomName: '桜並木', kind: 'sand_rake', title: '落ち葉掃除', x: 0, z: -18 },
    { id: 'y_ball2', roomId: 'shed', roomName: '体育倉庫前', kind: 'ball_gather', title: '倉庫ボール片付け', x: 16.5, z: 7.5 },
  ],
  sabotageFixes: [
    { id: 'y_fix_brk', type: 'blackout', label: 'グラウンド照明復旧', roomName: '体育倉庫前', x: 18.2, z: 11.8 },
    { id: 'y_fix_al1', type: 'alarm', label: '非常サイレン停止 A', roomName: 'バスケコート', x: -23, z: -6 },
    { id: 'y_fix_al2', type: 'alarm', label: '非常サイレン停止 B', roomName: '砂場・遊具', x: 22.5, z: -11 },
    { id: 'y_fix_chk', type: 'chalk_fog', label: '石灰粉を掃く', roomName: 'センターサークル', x: 3.8, z: 2.2 },
  ],
  waypoints: [
    { id: 'wy_c', x: 0, z: 2.5, roomId: 'center', neighbors: ['wy_n', 'wy_s', 'wy_w', 'wy_e'] },
    { id: 'wy_n', x: 0, z: -14, roomId: 'sakura', neighbors: ['wy_c', 'wy_nw', 'wy_ne'] },
    { id: 'wy_nw', x: -16, z: -11, roomId: 'court', neighbors: ['wy_n', 'wy_w'] },
    { id: 'wy_w', x: -16, z: -1, roomId: 'court', neighbors: ['wy_c', 'wy_nw', 'wy_sw'] },
    { id: 'wy_sw', x: -12, z: 13, roomId: 'track', neighbors: ['wy_w', 'wy_s'] },
    { id: 'wy_s', x: 0, z: 14, roomId: 'track', neighbors: ['wy_c', 'wy_sw', 'wy_se'] },
    { id: 'wy_se', x: 12, z: 14, roomId: 'track', neighbors: ['wy_s', 'wy_e'] },
    { id: 'wy_e', x: 14, z: 4, roomId: 'shed', neighbors: ['wy_c', 'wy_se', 'wy_ne'] },
    { id: 'wy_ne', x: 16, z: -11, roomId: 'sandpit', neighbors: ['wy_n', 'wy_e'] },
  ],
};

export const MAPS: Record<MapId, MapDefinition> = {
  classroom: CLASSROOM_MAP,
  special: SPECIAL_MAP,
  schoolyard: SCHOOLYARD_MAP,
};

export const LOBBY_BOUNDS = { minX: -6.8, maxX: 6.8, minZ: -4.2, maxZ: 5.2 };
export const LOBBY_COLLIDERS: AABB[] = [
  // Teacher podium in front of blackboard
  { minX: -1.1, maxX: 1.1, minZ: -4.1, maxZ: -3.2 },
  // Two rows of nostalgic wooden desks (wide aisles around them)
  { minX: -4.2, maxX: -2.4, minZ: -0.6, maxZ: 0.4 },
  { minX: 2.4, maxX: 4.2, minZ: -0.6, maxZ: 0.4 },
  { minX: -4.2, maxX: -2.4, minZ: 2.4, maxZ: 3.4 },
  { minX: 2.4, maxX: 4.2, minZ: 2.4, maxZ: 3.4 },
];

export function getRoomNameAt(map: MapDefinition, x: number, z: number): string {
  // Check specific rooms before fallback corridor
  for (const r of map.rooms) {
    if (r.id === 'corridor_outer') continue;
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.name;
    }
  }
  const fallback = map.rooms.find((r) => r.id === 'corridor_outer' || r.id === 'corridor');
  return fallback ? fallback.name : map.meetingRoomName;
}
