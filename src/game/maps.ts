import { MapDefinition, MapId, AABB, TaskKind } from './types';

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
 * Map 1: 教室と廊下 (大幅に拡張)
 * 4 classrooms (13m × 11m each) + Meeting room (12m × 11m) + 6.5m wide main corridor.
 * Door openings: 3.6–4.2m wide.
 */
const CLASSROOM_MAP: MapDefinition = {
  id: 'classroom',
  name: '教室と廊下',
  shortName: '教室と廊下',
  meetingRoomName: '会議室',
  outdoor: false,
  bounds: { minX: -32, maxX: 32, minZ: -14, maxZ: 3.5 },
  spawnCenter: { x: 0, z: 0.4 },
  emergencyButton: { x: 0, z: -5.4, roomName: '会議室' },
  emergencyRadius: 0.72,
  rooms: [
    { id: 'room_1a', name: '1年A組', minX: -32, maxX: -19, minZ: -14, maxZ: -3, color: '#9e7b5b' },
    { id: 'room_1b', name: '1年B組', minX: -19, maxX: -6, minZ: -14, maxZ: -3, color: '#a88462' },
    { id: 'meeting', name: '会議室', minX: -6, maxX: 6, minZ: -14, maxZ: -3, color: '#6ba38d' },
    { id: 'room_2a', name: '2年A組', minX: 6, maxX: 19, minZ: -14, maxZ: -3, color: '#9c7858' },
    { id: 'room_2b', name: '2年B組', minX: 19, maxX: 32, minZ: -14, maxZ: -3, color: '#8f6f51' },
    { id: 'corridor', name: '本館廊下', minX: -32, maxX: 32, minZ: -3, maxZ: 3.5, color: '#cfc6b8' },
  ],
  walls: [
    // Outer shell
    { minX: -32.4, maxX: 32.4, minZ: -14.4, maxZ: -13.6, solidCamera: true }, // North
    { minX: -32.4, maxX: 32.4, minZ: 3.3, maxZ: 3.9, solidCamera: true }, // South (corridor window wall)
    { minX: -32.4, maxX: -31.6, minZ: -14.4, maxZ: 3.9, solidCamera: true }, // West
    { minX: 31.6, maxX: 32.4, minZ: -14.4, maxZ: 3.9, solidCamera: true }, // East
    // Partition walls between rooms (with 3.2m adjoining side doors between 1A↔1B and 2A↔2B)
    { minX: -19.2, maxX: -18.8, minZ: -14, maxZ: -10.0, solidCamera: true },
    { minX: -19.2, maxX: -18.8, minZ: -6.8, maxZ: -3, solidCamera: true },
    { minX: -6.2, maxX: -5.8, minZ: -14, maxZ: -3, solidCamera: true },
    { minX: 5.8, maxX: 6.2, minZ: -14, maxZ: -3, solidCamera: true },
    { minX: 18.8, maxX: 19.2, minZ: -14, maxZ: -10.0, solidCamera: true },
    { minX: 18.8, maxX: 19.2, minZ: -6.8, maxZ: -3, solidCamera: true },
    // South wall of the 5 rooms along corridor (z = -3) with wide 3.8–4.2m doorways
    ...makeRoomWalls(-32, -19, -14, -3, 0.4, [{ side: 's', center: -25.5, width: 3.8 }]).filter(
      (w) => w.minZ > -4
    ),
    ...makeRoomWalls(-19, -6, -14, -3, 0.4, [{ side: 's', center: -12.5, width: 3.8 }]).filter(
      (w) => w.minZ > -4
    ),
    ...makeRoomWalls(-6, 6, -14, -3, 0.4, [{ side: 's', center: 0, width: 4.2 }]).filter(
      (w) => w.minZ > -4
    ),
    ...makeRoomWalls(6, 19, -14, -3, 0.4, [{ side: 's', center: 12.5, width: 3.8 }]).filter(
      (w) => w.minZ > -4
    ),
    ...makeRoomWalls(19, 32, -14, -3, 0.4, [{ side: 's', center: 25.5, width: 3.8 }]).filter(
      (w) => w.minZ > -4
    ),
  ],
  props: [
    // Meeting table (center, well north of emergency pedestal at z=-5.4)
    { minX: -2.4, maxX: 2.4, minZ: -10.8, maxZ: -8.6 },
    // Desks in 1A (center -25.5, spacious aisles ≥ 2.1m)
    { minX: -29.8, maxX: -27.8, minZ: -10.7, maxZ: -9.4 },
    { minX: -23.2, maxX: -21.2, minZ: -10.7, maxZ: -9.4 },
    { minX: -29.8, maxX: -27.8, minZ: -7.1, maxZ: -5.8 },
    { minX: -23.2, maxX: -21.2, minZ: -7.1, maxZ: -5.8 },
    // Desks in 1B (center -12.5)
    { minX: -16.8, maxX: -14.8, minZ: -10.7, maxZ: -9.4 },
    { minX: -10.2, maxX: -8.2, minZ: -10.7, maxZ: -9.4 },
    { minX: -16.8, maxX: -14.8, minZ: -7.1, maxZ: -5.8 },
    { minX: -10.2, maxX: -8.2, minZ: -7.1, maxZ: -5.8 },
    // Desks in 2A (center 12.5)
    { minX: 8.2, maxX: 10.2, minZ: -10.7, maxZ: -9.4 },
    { minX: 14.8, maxX: 16.8, minZ: -10.7, maxZ: -9.4 },
    { minX: 8.2, maxX: 10.2, minZ: -7.1, maxZ: -5.8 },
    { minX: 14.8, maxX: 16.8, minZ: -7.1, maxZ: -5.8 },
    // Desks in 2B (center 25.5)
    { minX: 21.2, maxX: 23.2, minZ: -10.7, maxZ: -9.4 },
    { minX: 27.8, maxX: 29.8, minZ: -10.7, maxZ: -9.4 },
    { minX: 21.2, maxX: 23.2, minZ: -7.1, maxZ: -5.8 },
    { minX: 27.8, maxX: 29.8, minZ: -7.1, maxZ: -5.8 },
  ],
  doors: [
    { id: 'door_1a', label: '1年A組 扉', x: -25.5, z: -3, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'door_1b', label: '1年B組 扉', x: -12.5, z: -3, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'door_2a', label: '2年A組 扉', x: 12.5, z: -3, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'door_2b', label: '2年B組 扉', x: 25.5, z: -3, width: 3.8, depth: 0.45, axis: 'x' },
  ],
  // 12 unique tasks for Classroom map
  taskSpots: [
    { id: 'c_bb_1a', roomId: 'room_1a', roomName: '1年A組', kind: 'blackboard_erase', title: '黒板消し', x: -25.5, z: -12.2 },
    { id: 'c_chalk_1a', roomId: 'room_1a', roomName: '1年A組', kind: 'chalk_refill', title: 'チョーク補充', x: -21.0, z: -12.2 },
    { id: 'c_att_1b', roomId: 'room_1b', roomName: '1年B組', kind: 'attendance_check', title: '出席簿チェック', x: -12.5, z: -12.2 },
    { id: 'c_broom_1b', roomId: 'room_1b', roomName: '1年B組', kind: 'broom_closet', title: '掃除用具入れ整頓', x: -17.2, z: -4.6 },
    { id: 'c_vase_mt', roomId: 'meeting', roomName: '会議室', kind: 'vase_water', title: '花瓶の水やり', x: -4.1, z: -12.0 },
    { id: 'c_print_2a', roomId: 'room_2a', roomName: '2年A組', kind: 'print_sort', title: 'プリント仕分け', x: 12.5, z: -12.2 },
    { id: 'c_clock_2a', roomId: 'room_2a', roomName: '2年A組', kind: 'clock_sync', title: '壁時計の時刻合わせ', x: 8.2, z: -4.6 },
    { id: 'c_desk_2b', roomId: 'room_2b', roomName: '2年B組', kind: 'desk_align', title: '机のズレ直し', x: 25.5, z: -4.8 },
    { id: 'c_win_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'window_lock', title: '窓のカギ閉め', x: -22.5, z: 2.1 },
    { id: 'c_mop_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'hallway_mop', title: '廊下の雑巾がけ', x: -9.0, z: 1.8 },
    { id: 'c_pin_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'poster_pin', title: '掲示物の画鋲留め', x: 9.0, z: 2.1 },
    { id: 'c_lock_cor', roomId: 'corridor', roomName: '本館廊下', kind: 'locker_close', title: 'ロッカー扉閉め', x: 22.5, z: 2.1 },
  ],
  sabotageFixes: [
    { id: 'c_fix_brk', type: 'blackout', label: '配電盤を戻す', roomName: '本館廊下（西）', x: -29.0, z: 0.4 },
    { id: 'c_fix_al1', type: 'alarm', label: '非常ベル解除 A', roomName: '1年A組', x: -30.0, z: -4.8 },
    { id: 'c_fix_al2', type: 'alarm', label: '非常ベル解除 B', roomName: '2年B組', x: 30.0, z: -4.8 },
    { id: 'c_fix_chk', type: 'chalk_fog', label: 'チョーク粉掃除', roomName: '会議室', x: 4.0, z: -12.0 },
  ],
  waypoints: [
    // Wide main corridor spine (z = 0.4)
    { id: 'wc_cor_1a', x: -25.5, z: 0.4, roomId: 'corridor', neighbors: ['wc_cor_1b', 'wc_1a_s'] },
    { id: 'wc_cor_1b', x: -12.5, z: 0.4, roomId: 'corridor', neighbors: ['wc_cor_1a', 'wc_cor_mt', 'wc_1b_s'] },
    { id: 'wc_cor_mt', x: 0, z: 0.4, roomId: 'corridor', neighbors: ['wc_cor_1b', 'wc_cor_2a', 'wc_mt_l', 'wc_mt_r'] },
    { id: 'wc_cor_2a', x: 12.5, z: 0.4, roomId: 'corridor', neighbors: ['wc_cor_mt', 'wc_cor_2b', 'wc_2a_s'] },
    { id: 'wc_cor_2b', x: 25.5, z: 0.4, roomId: 'corridor', neighbors: ['wc_cor_2a', 'wc_2b_s'] },
    // 1A
    { id: 'wc_1a_s', x: -25.5, z: -4.8, roomId: 'room_1a', neighbors: ['wc_cor_1a', 'wc_1a_c'] },
    { id: 'wc_1a_c', x: -25.5, z: -8.4, roomId: 'room_1a', neighbors: ['wc_1a_s', 'wc_1a_n', 'wc_1b_c'] },
    { id: 'wc_1a_n', x: -25.5, z: -12.0, roomId: 'room_1a', neighbors: ['wc_1a_c'] },
    // 1B
    { id: 'wc_1b_s', x: -12.5, z: -4.8, roomId: 'room_1b', neighbors: ['wc_cor_1b', 'wc_1b_c'] },
    { id: 'wc_1b_c', x: -12.5, z: -8.4, roomId: 'room_1b', neighbors: ['wc_1b_s', 'wc_1b_n', 'wc_1a_c'] },
    { id: 'wc_1b_n', x: -12.5, z: -12.0, roomId: 'room_1b', neighbors: ['wc_1b_c'] },
    // Meeting room — flanks around emergency button (0, -5.4) with > 2.8m clearance!
    { id: 'wc_mt_l', x: -3.2, z: -5.4, roomId: 'meeting', neighbors: ['wc_cor_mt', 'wc_mt_nw'] },
    { id: 'wc_mt_r', x: 3.2, z: -5.4, roomId: 'meeting', neighbors: ['wc_cor_mt', 'wc_mt_ne'] },
    { id: 'wc_mt_nw', x: -3.6, z: -11.6, roomId: 'meeting', neighbors: ['wc_mt_l', 'wc_mt_ne'] },
    { id: 'wc_mt_ne', x: 3.6, z: -11.6, roomId: 'meeting', neighbors: ['wc_mt_r', 'wc_mt_nw'] },
    // 2A
    { id: 'wc_2a_s', x: 12.5, z: -4.8, roomId: 'room_2a', neighbors: ['wc_cor_2a', 'wc_2a_c'] },
    { id: 'wc_2a_c', x: 12.5, z: -8.4, roomId: 'room_2a', neighbors: ['wc_2a_s', 'wc_2a_n', 'wc_2b_c'] },
    { id: 'wc_2a_n', x: 12.5, z: -12.0, roomId: 'room_2a', neighbors: ['wc_2a_c'] },
    // 2B
    { id: 'wc_2b_s', x: 25.5, z: -4.8, roomId: 'room_2b', neighbors: ['wc_cor_2b', 'wc_2b_c'] },
    { id: 'wc_2b_c', x: 25.5, z: -8.4, roomId: 'room_2b', neighbors: ['wc_2b_s', 'wc_2b_n', 'wc_2a_c'] },
    { id: 'wc_2b_n', x: 25.5, z: -12.0, roomId: 'room_2b', neighbors: ['wc_2b_c'] },
  ],
};

/**
 * Map 2: 図書室・図工室・音楽室・放送室 (大幅に拡張)
 * 4 special rooms (16m × 12m each) surrounding open central courtyard, framed by a 6m-wide outer corridor.
 */
const SPECIAL_MAP: MapDefinition = {
  id: 'special',
  name: '図書室・図工室・音楽室・放送室',
  shortName: '特別教室棟',
  meetingRoomName: '図書室',
  outdoor: false,
  bounds: { minX: -28, maxX: 28, minZ: -24, maxZ: 24 },
  spawnCenter: { x: 0, z: -12 },
  emergencyButton: { x: 14, z: 12, roomName: '放送室' },
  emergencyRadius: 0.72,
  rooms: [
    { id: 'library', name: '図書室', minX: -22, maxX: -6, minZ: -18, maxZ: -6, color: '#9e7b5b' },
    { id: 'art', name: '図工室', minX: 6, maxX: 22, minZ: -18, maxZ: -6, color: '#c48f6e' },
    { id: 'music', name: '音楽室', minX: -22, maxX: -6, minZ: 6, maxZ: 18, color: '#7a8ea3' },
    { id: 'broadcast', name: '放送室', minX: 6, maxX: 22, minZ: 6, maxZ: 18, color: '#6ba38d' },
    { id: 'corridor_outer', name: '外周廊下', minX: -28, maxX: 28, minZ: -24, maxZ: 24, color: '#cfc6b8' },
  ],
  walls: [
    // Outer corridor shell
    { minX: -28.4, maxX: 28.4, minZ: -24.4, maxZ: -23.6, solidCamera: true },
    { minX: -28.4, maxX: 28.4, minZ: 23.6, maxZ: 24.4, solidCamera: true },
    { minX: -28.4, maxX: -27.6, minZ: -24.4, maxZ: 24.4, solidCamera: true },
    { minX: 27.6, maxX: 28.4, minZ: -24.4, maxZ: 24.4, solidCamera: true },
    // Library (NW: -22..-6, -18..-6 => 16m × 12m)
    ...makeRoomWalls(-22, -6, -18, -6, 0.4, [
      { side: 'n', center: -14, width: 3.8 },
      { side: 'e', center: -12, width: 3.8 },
      { side: 's', center: -14, width: 3.8 },
    ]),
    // Art room (NE: 6..22, -18..-6 => 16m × 12m)
    ...makeRoomWalls(6, 22, -18, -6, 0.4, [
      { side: 'n', center: 14, width: 3.8 },
      { side: 'w', center: -12, width: 3.8 },
      { side: 's', center: 14, width: 3.8 },
    ]),
    // Music room (SW: -22..-6, 6..18 => 16m × 12m)
    ...makeRoomWalls(-22, -6, 6, 18, 0.4, [
      { side: 's', center: -14, width: 3.8 },
      { side: 'e', center: 12, width: 3.8 },
      { side: 'n', center: -14, width: 3.8 },
    ]),
    // Broadcast room (SE: 6..22, 6..18 => 16m × 12m)
    ...makeRoomWalls(6, 22, 6, 18, 0.4, [
      { side: 's', center: 14, width: 3.8 },
      { side: 'w', center: 12, width: 3.8 },
      { side: 'n', center: 14, width: 3.8 },
    ]),
    // Central courtyard planter curb (generous walkway around all 4 sides)
    { minX: -2.4, maxX: 2.4, minZ: -2.4, maxZ: 2.4, solidCamera: false },
  ],
  props: [
    // Library bookshelves
    { minX: -20.5, maxX: -17.5, minZ: -14.8, maxZ: -13.9 },
    { minX: -20.5, maxX: -17.5, minZ: -10.2, maxZ: -9.3 },
    { minX: -11.5, maxX: -8.5, minZ: -15.6, maxZ: -14.7 },
    // Art tables
    { minX: 16.0, maxX: 19.6, minZ: -13.4, maxZ: -11.6 },
    { minX: 9.0, maxX: 12.2, minZ: -10.4, maxZ: -8.8 },
    // Music grand piano & bench
    { minX: -19.8, maxX: -16.8, minZ: 12.2, maxZ: 14.8 },
    // Broadcast console desks
    { minX: 18.2, maxX: 20.6, minZ: 13.8, maxZ: 16.2 },
  ],
  doors: [
    { id: 'sp_door_lib', label: '図書室 扉', x: -14, z: -18, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_art', label: '図工室 扉', x: 14, z: -18, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_mus', label: '音楽室 扉', x: -14, z: 18, width: 3.8, depth: 0.45, axis: 'x' },
    { id: 'sp_door_brd', label: '放送室 扉', x: 14, z: 18, width: 3.8, depth: 0.45, axis: 'x' },
  ],
  // 12 unique tasks (3 per special room)
  taskSpots: [
    // 図書室 (3)
    { id: 's_book', roomId: 'library', roomName: '図書室', kind: 'book_sort', title: '背表紙の並べ替え', x: -19.0, z: -16.2 },
    { id: 's_scan', roomId: 'library', roomName: '図書室', kind: 'barcode_scan', title: '貸出バーコード読取', x: -8.2, z: -8.4 },
    { id: 's_classify', roomId: 'library', roomName: '図書室', kind: 'book_classify', title: '返却本の分類', x: -14.0, z: -8.4 },
    // 図工室 (3)
    { id: 's_color', roomId: 'art', roomName: '図工室', kind: 'color_mix', title: '絵の具の混色', x: 17.8, z: -15.4 },
    { id: 's_wire', roomId: 'art', roomName: '図工室', kind: 'wire_connect', title: '電源コードつなぎ', x: 9.2, z: -15.4 },
    { id: 's_pencil', roomId: 'art', roomName: '図工室', kind: 'pencil_sharpen', title: '鉛筆削り', x: 18.4, z: -8.4 },
    // 音楽室 (3)
    { id: 's_piano', roomId: 'music', roomName: '音楽室', kind: 'piano_memory', title: '光った鍵盤', x: -14.6, z: 14.2 },
    { id: 's_note', roomId: 'music', roomName: '音楽室', kind: 'note_place', title: '五線譜の音符はめ込み', x: -18.8, z: 8.6 },
    { id: 's_tune', roomId: 'music', roomName: '音楽室', kind: 'tuning_needle', title: 'チューニング針合わせ', x: -8.6, z: 8.6 },
    // 放送室 (3)
    { id: 's_mix', roomId: 'broadcast', roomName: '放送室', kind: 'volume_mixer', title: '音量ミキサー調整', x: 10.6, z: 15.8 },
    { id: 's_script', roomId: 'broadcast', roomName: '放送室', kind: 'script_order', title: '放送原稿の並べ替え', x: 19.0, z: 8.6 },
    { id: 's_cd', roomId: 'broadcast', roomName: '放送室', kind: 'cd_check', title: 'CD入れ替え＆再生チェック', x: 8.8, z: 8.6 },
  ],
  sabotageFixes: [
    { id: 's_fix_brk', type: 'blackout', label: '配電盤を戻す', roomName: '外周廊下（西）', x: -25.0, z: 0 },
    { id: 's_fix_al1', type: 'alarm', label: '放送ジャック解除 A', roomName: '放送室', x: 17.6, z: 11.4 },
    { id: 's_fix_al2', type: 'alarm', label: '放送ジャック解除 B', roomName: '音楽室', x: -19.0, z: 16.0 },
    { id: 's_fix_chk', type: 'chalk_fog', label: '粉塵を掃く', roomName: '図工室', x: 14.0, z: -7.8 },
  ],
  waypoints: [
    // Wide outer corridor (6m wide along ±25 / ±21)
    { id: 'ws_nw', x: -25, z: -21, roomId: 'corridor_outer', neighbors: ['ws_n_lib', 'ws_w'] },
    { id: 'ws_n_lib', x: -14, z: -21, roomId: 'corridor_outer', neighbors: ['ws_nw', 'ws_n', 'ws_lib_n'] },
    { id: 'ws_n', x: 0, z: -21, roomId: 'corridor_outer', neighbors: ['ws_n_lib', 'ws_n_art', 'ws_mid_n'] },
    { id: 'ws_n_art', x: 14, z: -21, roomId: 'corridor_outer', neighbors: ['ws_n', 'ws_ne', 'ws_art_n'] },
    { id: 'ws_ne', x: 25, z: -21, roomId: 'corridor_outer', neighbors: ['ws_n_art', 'ws_e'] },
    { id: 'ws_e', x: 25, z: 0, roomId: 'corridor_outer', neighbors: ['ws_ne', 'ws_se', 'ws_mid_e'] },
    { id: 'ws_se', x: 25, z: 21, roomId: 'corridor_outer', neighbors: ['ws_e', 'ws_s_brd'] },
    { id: 'ws_s_brd', x: 14, z: 21, roomId: 'corridor_outer', neighbors: ['ws_se', 'ws_s', 'ws_brd_s'] },
    { id: 'ws_s', x: 0, z: 21, roomId: 'corridor_outer', neighbors: ['ws_s_brd', 'ws_s_mus', 'ws_mid_s'] },
    { id: 'ws_s_mus', x: -14, z: 21, roomId: 'corridor_outer', neighbors: ['ws_s', 'ws_sw', 'ws_mus_s'] },
    { id: 'ws_sw', x: -25, z: 21, roomId: 'corridor_outer', neighbors: ['ws_s_mus', 'ws_w'] },
    { id: 'ws_w', x: -25, z: 0, roomId: 'corridor_outer', neighbors: ['ws_sw', 'ws_nw', 'ws_mid_w'] },
    // Inner crossways around central courtyard
    { id: 'ws_mid_n', x: 0, z: -12, roomId: 'corridor_outer', neighbors: ['ws_n', 'ws_lib_c', 'ws_art_c', 'ws_cy_nw', 'ws_cy_ne'] },
    { id: 'ws_mid_s', x: 0, z: 12, roomId: 'corridor_outer', neighbors: ['ws_s', 'ws_mus_c', 'ws_brd_w', 'ws_cy_sw', 'ws_cy_se'] },
    { id: 'ws_mid_w', x: -14, z: 0, roomId: 'corridor_outer', neighbors: ['ws_w', 'ws_lib_c', 'ws_mus_c', 'ws_cy_nw', 'ws_cy_sw'] },
    { id: 'ws_mid_e', x: 14, z: 0, roomId: 'corridor_outer', neighbors: ['ws_e', 'ws_art_c', 'ws_brd_n', 'ws_cy_ne', 'ws_cy_se'] },
    { id: 'ws_cy_nw', x: -4.2, z: -4.2, roomId: 'corridor_outer', neighbors: ['ws_mid_n', 'ws_mid_w'] },
    { id: 'ws_cy_ne', x: 4.2, z: -4.2, roomId: 'corridor_outer', neighbors: ['ws_mid_n', 'ws_mid_e'] },
    { id: 'ws_cy_sw', x: -4.2, z: 4.2, roomId: 'corridor_outer', neighbors: ['ws_mid_s', 'ws_mid_w'] },
    { id: 'ws_cy_se', x: 4.2, z: 4.2, roomId: 'corridor_outer', neighbors: ['ws_mid_s', 'ws_mid_e'] },
    // Rooms interior
    { id: 'ws_lib_n', x: -14, z: -15.5, roomId: 'library', neighbors: ['ws_n_lib', 'ws_lib_c'] },
    { id: 'ws_lib_c', x: -14, z: -12, roomId: 'library', neighbors: ['ws_lib_n', 'ws_mid_n', 'ws_mid_w'] },
    { id: 'ws_art_n', x: 14, z: -15.5, roomId: 'art', neighbors: ['ws_n_art', 'ws_art_c'] },
    { id: 'ws_art_c', x: 14, z: -12, roomId: 'art', neighbors: ['ws_art_n', 'ws_mid_n', 'ws_mid_e'] },
    { id: 'ws_mus_s', x: -14, z: 15.5, roomId: 'music', neighbors: ['ws_s_mus', 'ws_mus_c'] },
    { id: 'ws_mus_c', x: -14, z: 12, roomId: 'music', neighbors: ['ws_mus_s', 'ws_mid_s', 'ws_mid_w'] },
    // Broadcast room waypoints strictly > 3.0m away from emergency button (14, 12)!
    { id: 'ws_brd_n', x: 14, z: 8.6, roomId: 'broadcast', neighbors: ['ws_mid_e', 'ws_brd_w', 'ws_brd_e'] },
    { id: 'ws_brd_w', x: 10.2, z: 12, roomId: 'broadcast', neighbors: ['ws_mid_s', 'ws_brd_n', 'ws_brd_s'] },
    { id: 'ws_brd_e', x: 17.6, z: 11.4, roomId: 'broadcast', neighbors: ['ws_brd_n', 'ws_brd_s'] },
    { id: 'ws_brd_s', x: 14, z: 15.6, roomId: 'broadcast', neighbors: ['ws_s_brd', 'ws_brd_w', 'ws_brd_e'] },
  ],
};

/**
 * Map 3: 校庭 (54m × 42m 広大グラウンド)
 * Center circle meeting spot, basketball court, sandpit, track, horizontal bar, sports shed, sakura trees.
 */
const SCHOOLYARD_MAP: MapDefinition = {
  id: 'schoolyard',
  name: '校庭',
  shortName: '校庭',
  meetingRoomName: 'センターサークル',
  outdoor: true,
  bounds: { minX: -27, maxX: 27, minZ: -21, maxZ: 21 },
  spawnCenter: { x: 0, z: 4.5 },
  emergencyButton: { x: 0, z: 0, roomName: 'センターサークル' },
  emergencyRadius: 0.72,
  rooms: [
    { id: 'center', name: 'センターサークル', minX: -6, maxX: 6, minZ: -6, maxZ: 6, color: '#cfa97e' },
    { id: 'court', name: 'バスケコート', minX: -24, maxX: -8, minZ: -14, maxZ: 4, color: '#8f9d9e' },
    { id: 'sandpit', name: '砂場・遊具', minX: 9, maxX: 24, minZ: -16, maxZ: -5, color: '#d7be96' },
    { id: 'track', name: 'トラック', minX: -25, maxX: 25, minZ: 6, maxZ: 20, color: '#b98f6b' },
    { id: 'shed', name: '体育倉庫前', minX: 10, maxX: 26, minZ: 2, maxZ: 14, color: '#8c9699' },
    { id: 'sakura', name: '桜並木', minX: -25, maxX: 25, minZ: -20, maxZ: -13, color: '#dfb2b8' },
  ],
  walls: [
    // Perimeter chain-link fence (low collision walls around the 54×42 schoolyard)
    { minX: -27.4, maxX: 27.4, minZ: -21.4, maxZ: -20.6, solidCamera: false },
    { minX: -27.4, maxX: 27.4, minZ: 20.6, maxZ: 21.4, solidCamera: false },
    { minX: -27.4, maxX: -26.6, minZ: -21.4, maxZ: 21.4, solidCamera: false },
    { minX: 26.6, maxX: 27.4, minZ: -21.4, maxZ: 21.4, solidCamera: false },
  ],
  props: [
    // Sports equipment shed (体育倉庫)
    { minX: 19.6, maxX: 25.4, minZ: 4.5, maxZ: 10.5, solidCamera: true },
    // Basketball hoop bases
    { minX: -16.8, maxX: -15.2, minZ: -13.6, maxZ: -12.4 },
    { minX: -16.8, maxX: -15.2, minZ: 2.2, maxZ: 3.4 },
    // Horizontal bar (鉄棒) near sandpit
    { minX: 10.2, maxX: 13.8, minZ: -14.8, maxZ: -14.2 },
    // Benches along sakura walkway
    { minX: -6.8, maxX: -2.8, minZ: -18.5, maxZ: -17.3 },
    { minX: 2.8, maxX: 6.8, minZ: -18.5, maxZ: -17.3 },
    // Cherry tree trunks
    { minX: -20.6, maxX: -19.4, minZ: -18.2, maxZ: -17.0 },
    { minX: -10.6, maxX: -9.4, minZ: -18.2, maxZ: -17.0 },
    { minX: 9.4, maxX: 10.6, minZ: -18.2, maxZ: -17.0 },
    { minX: 19.4, maxX: 20.6, minZ: -18.2, maxZ: -17.0 },
  ],
  doors: [
    { id: 'sy_gate_shed', label: '体育倉庫 扉', x: 19.1, z: 7.5, width: 2.8, depth: 0.45, axis: 'z' },
  ],
  // 11 unique tasks for Schoolyard map
  taskSpots: [
    { id: 'y_line', roomId: 'track', roomName: 'トラック', kind: 'line_draw', title: 'ラインカー白線引き', x: -9.5, z: 12.8 },
    { id: 'y_ball', roomId: 'court', roomName: 'バスケコート', kind: 'ball_gather', title: 'ボール集め', x: -16.0, z: -5.0 },
    { id: 'y_hurdle', roomId: 'track', roomName: 'トラック', kind: 'hurdle_align', title: 'コーン・ハードル配置', x: 8.5, z: 14.5 },
    { id: 'y_sand', roomId: 'sandpit', roomName: '砂場・遊具', kind: 'sand_rake', title: '砂場ならし', x: 16.5, z: -10.2 },
    { id: 'y_leaf', roomId: 'sakura', roomName: '桜並木', kind: 'leaf_sweep', title: '落ち葉掃き', x: -4.8, z: -15.2 },
    { id: 'y_seed', roomId: 'sakura', roomName: '桜並木', kind: 'flower_seed', title: '花壇の種まき＆水やり', x: 4.8, z: -15.2 },
    { id: 'y_mat', roomId: 'sandpit', roomName: '砂場・遊具', kind: 'mat_dust', title: '鉄棒・マットの砂落とし', x: 12.0, z: -12.6 },
    { id: 'y_vault', roomId: 'shed', roomName: '体育倉庫前', kind: 'vault_box', title: '跳び箱の段数セット', x: 13.8, z: 5.2 },
    { id: 'y_score', roomId: 'court', roomName: 'バスケコート', kind: 'scoreboard_set', title: 'スコアボード点数合わせ', x: -22.2, z: -5.0 },
    { id: 'y_faucet', roomId: 'shed', roomName: '体育倉庫前', kind: 'faucet_close', title: '外水道の蛇口締め確認', x: 17.0, z: 12.6 },
    { id: 'y_dial', roomId: 'shed', roomName: '体育倉庫前', kind: 'shed_dial', title: '体育倉庫のダイヤル錠', x: 17.6, z: 7.5 },
  ],
  sabotageFixes: [
    { id: 'y_fix_brk', type: 'blackout', label: 'グラウンド照明復旧', roomName: '体育倉庫前', x: 18.2, z: 11.4 },
    { id: 'y_fix_al1', type: 'alarm', label: '非常サイレン停止 A', roomName: 'バスケコート', x: -22.5, z: -8.5 },
    { id: 'y_fix_al2', type: 'alarm', label: '非常サイレン停止 B', roomName: '砂場・遊具', x: 22.5, z: -10.5 },
    { id: 'y_fix_chk', type: 'chalk_fog', label: '石灰粉を掃く', roomName: 'センターサークル', x: 4.0, z: 2.8 },
  ],
  // Every waypoint strictly > 2.5m outside emergency button (0, 0)
  waypoints: [
    { id: 'wy_cs', x: 0, z: 3.4, roomId: 'center', neighbors: ['wy_cw', 'wy_ce', 'wy_s'] },
    { id: 'wy_cn', x: 0, z: -3.4, roomId: 'center', neighbors: ['wy_cw', 'wy_ce', 'wy_n'] },
    { id: 'wy_cw', x: -3.4, z: 0, roomId: 'center', neighbors: ['wy_cn', 'wy_cs', 'wy_w'] },
    { id: 'wy_ce', x: 3.4, z: 0, roomId: 'center', neighbors: ['wy_cn', 'wy_cs', 'wy_e'] },
    { id: 'wy_n', x: 0, z: -13.0, roomId: 'sakura', neighbors: ['wy_cn', 'wy_nw', 'wy_ne'] },
    { id: 'wy_nw', x: -16, z: -9.5, roomId: 'court', neighbors: ['wy_n', 'wy_w'] },
    { id: 'wy_w', x: -16, z: -0.5, roomId: 'court', neighbors: ['wy_cw', 'wy_nw', 'wy_sw'] },
    { id: 'wy_sw', x: -12, z: 12.2, roomId: 'track', neighbors: ['wy_w', 'wy_s'] },
    { id: 'wy_s', x: 0, z: 13.5, roomId: 'track', neighbors: ['wy_cs', 'wy_sw', 'wy_se'] },
    { id: 'wy_se', x: 12, z: 12.8, roomId: 'track', neighbors: ['wy_s', 'wy_e'] },
    { id: 'wy_e', x: 14, z: 3.8, roomId: 'shed', neighbors: ['wy_ce', 'wy_se', 'wy_ne'] },
    { id: 'wy_ne', x: 16, z: -9.8, roomId: 'sandpit', neighbors: ['wy_n', 'wy_e'] },
  ],
};

export const MAPS: Record<MapId, MapDefinition> = {
  classroom: CLASSROOM_MAP,
  special: SPECIAL_MAP,
  schoolyard: SCHOOLYARD_MAP,
};

export interface TaskCatalogEntry {
  kind: TaskKind;
  title: string;
  mapId: MapId;
  mapLabel: string;
  roomName: string;
}

/** Complete catalog of all 35 unique school tasks across all 3 maps (used by Debug Launcher too). */
export const ALL_TASKS_CATALOG: TaskCatalogEntry[] = (['classroom', 'special', 'schoolyard'] as MapId[]).flatMap(
  (mapId) =>
    MAPS[mapId].taskSpots.map((spot) => ({
      kind: spot.kind,
      title: spot.title,
      mapId,
      mapLabel: MAPS[mapId].shortName,
      roomName: spot.roomName,
    }))
);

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
  for (const r of map.rooms) {
    if (r.id === 'corridor_outer') continue;
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.name;
    }
  }
  const fallback = map.rooms.find((r) => r.id === 'corridor_outer' || r.id === 'corridor');
  return fallback ? fallback.name : map.meetingRoomName;
}
