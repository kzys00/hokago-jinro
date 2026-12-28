import { RectCollider, RoomBounds } from './movement';

export const SCHOOL_WORLD_W = 3040;
export const SCHOOL_WORLD_H = 1920;
export const SCHOOL_WALL_T = 26;
export const SCHOOL_WALL_FACE_H = 44; // oblique 2.5D south-facing wall face drawn inside northern rooms

export type RoomFloorType =
  | 'classroom_wood'
  | 'hallway_wood'
  | 'courtyard_stone'
  | 'library_carpet'
  | 'science_tile'
  | 'infirmary_mint'
  | 'art_plaster'
  | 'broadcast_dark'
  | 'cafeteria_tile'
  | 'entrance_stone'
  | 'staff_carpet';

export interface SchoolRoomDef {
  id: string;
  name: string;
  shortName: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: RoomFloorType;
  accent: string;
  hasChalkboard?: boolean;
  chalkboardTitle?: string;
  mottoText?: string;
  westWindows?: boolean;
}

export interface SchoolWallRect extends RectCollider {
  orientation: 'h' | 'v';
  blocksVision: boolean;
  isOuter?: boolean;
}

export type PropKind =
  | 'desk'
  | 'podium'
  | 'teacher_desk'
  | 'bookshelf'
  | 'study_table'
  | 'lab_bench'
  | 'infirmary_bed'
  | 'easel'
  | 'art_table'
  | 'broadcast_console'
  | 'lunch_table'
  | 'shoebox'
  | 'locker'
  | 'planter'
  | 'bench'
  | 'bell_stand'
  | 'cabinet'
  | 'copier'
  | 'sink';

export interface SchoolProp extends RectCollider {
  kind: PropKind;
  color?: string;
  bookColor?: string;
  hasDetail?: boolean;
  blocksVision?: boolean;
  /** Render offset for oblique Y-sort contact line (defaults to y + h). */
  sortY?: number;
}

export interface OccluderSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface WaypointNode {
  id: string;
  roomId: string;
  x: number;
  y: number;
}

export const SCHOOL_BOUNDS: RoomBounds = {
  minX: 112,
  maxX: 2928,
  minY: 146,
  maxY: 1808,
};

export const COURTYARD_CENTER = { x: 1520, y: 1000 };

/** 10 flagship rooms + central courtyard + hallways forming clean loops and sightlines. */
export const SCHOOL_ROOMS: SchoolRoomDef[] = [
  // ── North Wing ──
  {
    id: 'class_2a',
    name: '2年A組',
    shortName: '2A',
    x: 80,
    y: 80,
    w: 900,
    h: 500,
    floor: 'classroom_wood',
    accent: '#5B82A6',
    hasChalkboard: true,
    chalkboardTitle: '2年A組 · 文化祭準備',
    mottoText: '誠実勤勉',
    westWindows: true,
  },
  {
    id: 'staff',
    name: '職員室',
    shortName: '職員室',
    x: 980,
    y: 80,
    w: 1080,
    h: 500,
    floor: 'staff_carpet',
    accent: '#8E739B',
    hasChalkboard: true,
    chalkboardTitle: '本日の連絡事項 · 下校17:00',
  },
  {
    id: 'class_2b',
    name: '2年B組',
    shortName: '2B',
    x: 2060,
    y: 80,
    w: 900,
    h: 500,
    floor: 'classroom_wood',
    accent: '#D4655A',
    hasChalkboard: true,
    chalkboardTitle: '2年B組 · 放課後HR',
    mottoText: '自主自律',
  },

  // ── Hallways ──
  {
    id: 'hall_north',
    name: '北廊下',
    shortName: '北廊下',
    x: 80,
    y: 580,
    w: 2880,
    h: 180,
    floor: 'hallway_wood',
    accent: '#9E7B5B',
    westWindows: true,
  },
  {
    id: 'hall_west',
    name: '西渡り廊下',
    shortName: '西廊下',
    x: 740,
    y: 760,
    w: 200,
    h: 480,
    floor: 'hallway_wood',
    accent: '#9E7B5B',
  },
  {
    id: 'hall_east',
    name: '東渡り廊下',
    shortName: '東廊下',
    x: 2100,
    y: 760,
    w: 200,
    h: 480,
    floor: 'hallway_wood',
    accent: '#9E7B5B',
  },
  {
    id: 'hall_south',
    name: '南廊下',
    shortName: '南廊下',
    x: 80,
    y: 1240,
    w: 2880,
    h: 180,
    floor: 'hallway_wood',
    accent: '#9E7B5B',
    westWindows: true,
  },

  // ── Middle Wing ──
  {
    id: 'library',
    name: '図書室',
    shortName: '図書室',
    x: 80,
    y: 760,
    w: 660,
    h: 480,
    floor: 'library_carpet',
    accent: '#6BA38D',
    westWindows: true,
  },
  {
    id: 'courtyard',
    name: '中庭・時計広場',
    shortName: '中庭',
    x: 940,
    y: 760,
    w: 1160,
    h: 480,
    floor: 'courtyard_stone',
    accent: '#E5B94E',
  },
  {
    id: 'science',
    name: '理科室',
    shortName: '理科室',
    x: 2300,
    y: 760,
    w: 660,
    h: 480,
    floor: 'science_tile',
    accent: '#5897A3',
    hasChalkboard: true,
    chalkboardTitle: '実験手順 · 換気注意',
  },

  // ── South Wing ──
  {
    id: 'art',
    name: '美術室',
    shortName: '美術室',
    x: 80,
    y: 1420,
    w: 680,
    h: 420,
    floor: 'art_plaster',
    accent: '#C97F5A',
    westWindows: true,
  },
  {
    id: 'broadcast',
    name: '放送室',
    shortName: '放送室',
    x: 760,
    y: 1420,
    w: 520,
    h: 420,
    floor: 'broadcast_dark',
    accent: '#7C8594',
  },
  {
    id: 'entrance',
    name: '昇降口',
    shortName: '昇降口',
    x: 1280,
    y: 1420,
    w: 480,
    h: 420,
    floor: 'entrance_stone',
    accent: '#A98A68',
  },
  {
    id: 'infirmary',
    name: '保健室',
    shortName: '保健室',
    x: 1760,
    y: 1420,
    w: 520,
    h: 420,
    floor: 'infirmary_mint',
    accent: '#6BA38D',
  },
  {
    id: 'cafeteria',
    name: '配膳室・給食',
    shortName: '配膳室',
    x: 2280,
    y: 1420,
    w: 680,
    h: 420,
    floor: 'cafeteria_tile',
    accent: '#E5B94E',
  },
];

function wallH(id: string, x1: number, x2: number, yCenter: number, isOuter = false): SchoolWallRect {
  return {
    id,
    x: Math.min(x1, x2),
    y: yCenter - SCHOOL_WALL_T / 2,
    w: Math.abs(x2 - x1),
    h: SCHOOL_WALL_T,
    orientation: 'h',
    blocksVision: true,
    isOuter,
  };
}

function wallV(id: string, y1: number, y2: number, xCenter: number, isOuter = false): SchoolWallRect {
  return {
    id,
    x: xCenter - SCHOOL_WALL_T / 2,
    y: Math.min(y1, y2),
    w: SCHOOL_WALL_T,
    h: Math.abs(y2 - y1),
    orientation: 'v',
    blocksVision: true,
    isOuter,
  };
}

/**
 * Shared wall layout with generous doorways (140–200px wide) so 20 players & A* CPUs
 * glide smoothly between every wing without snagging or jamming.
 */
export const SCHOOL_WALLS: SchoolWallRect[] = [
  // Outer campus perimeter
  wallH('outer_n', 67, 2973, 80, true),
  wallH('outer_s', 67, 2973, 1840, true),
  wallV('outer_w', 67, 1853, 80, true),
  wallV('outer_e', 67, 1853, 2960, true),

  // North wing vertical dividers
  wallV('div_2a_staff', 80, 580, 980),
  wallV('div_staff_2b', 80, 580, 2060),

  // North wing bottom wall (y = 580) with wide doors
  // 2A door: 450..590 (140px)
  wallH('nw_2a_l', 80, 450, 580),
  wallH('nw_2a_r', 590, 980, 580),
  // Staff doors: 1200..1340 and 1700..1840 (140px each)
  wallH('nw_st_l', 980, 1200, 580),
  wallH('nw_st_m', 1340, 1700, 580),
  wallH('nw_st_r', 1840, 2060, 580),
  // 2B door: 2440..2580 (140px)
  wallH('nw_2b_l', 2060, 2440, 580),
  wallH('nw_2b_r', 2580, 2960, 580),

  // Library (x: 80..740, y: 760..1240)
  // North door: 340..480 (140px)
  wallH('lib_n_l', 80, 340, 760),
  wallH('lib_n_r', 480, 740, 760),
  // South solid wall
  wallH('lib_s', 80, 740, 1240),
  // East door into West Hall: 930..1070 (140px)
  wallV('lib_e_t', 760, 930, 740),
  wallV('lib_e_b', 1070, 1240, 740),

  // Courtyard low architectural corner pillars (framing the open plaza with clear flanking sightlines)
  wallH('cy_nw', 940, 1080, 760),
  wallH('cy_ne', 1960, 2100, 760),
  wallH('cy_sw', 940, 1080, 1240),
  wallH('cy_se', 1960, 2100, 1240),
  wallV('cy_wn', 760, 860, 940),
  wallV('cy_ws', 1140, 1240, 940),
  wallV('cy_en', 760, 860, 2100),
  wallV('cy_es', 1140, 1240, 2100),

  // Science lab (x: 2300..2960, y: 760..1240)
  // North door: 2560..2700 (140px)
  wallH('sci_n_l', 2300, 2560, 760),
  wallH('sci_n_r', 2700, 2960, 760),
  // South solid wall
  wallH('sci_s', 2300, 2960, 1240),
  // West door into East Hall: 930..1070 (140px)
  wallV('sci_w_t', 760, 930, 2300),
  wallV('sci_w_b', 1070, 1240, 2300),

  // South wing top wall (y = 1420) with generous doors
  // Art door: 350..490
  wallH('sw_art_l', 80, 350, 1420),
  wallH('sw_art_r', 490, 760, 1420),
  // Broadcast door: 950..1090
  wallH('sw_bc_l', 760, 950, 1420),
  wallH('sw_bc_r', 1090, 1280, 1420),
  // Entrance wide foyer opening: 1420..1620 (200px)
  wallH('sw_en_l', 1280, 1420, 1420),
  wallH('sw_en_r', 1620, 1760, 1420),
  // Infirmary door: 1950..2090
  wallH('sw_inf_l', 1760, 1950, 1420),
  wallH('sw_inf_r', 2090, 2280, 1420),
  // Cafeteria door: 2550..2690
  wallH('sw_caf_l', 2280, 2550, 1420),
  wallH('sw_caf_r', 2690, 2960, 1420),

  // South wing vertical dividers
  wallV('div_art_bc', 1420, 1840, 760),
  wallV('div_bc_en', 1420, 1840, 1280),
  wallV('div_en_inf', 1420, 1840, 1760),
  wallV('div_inf_caf', 1420, 1840, 2280),
];

function buildClassroomDesks(prefix: string, startX: number, startY: number): SchoolProp[] {
  const out: SchoolProp[] = [];
  const bookColors = ['#5B82A6', '#D4655A', '#6BA38D', '#E5B94E', '#8E739B'];
  let idx = 0;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      // Leave generous central aisle between col 1 & 2
      const gapX = col >= 2 ? 92 : 0;
      const dx = startX + col * 144 + gapX;
      const dy = startY + row * 124;
      const hasBook = (idx + row) % 2 === 0;
      out.push({
        id: `${prefix}_desk_${idx}`,
        kind: 'desk',
        x: dx,
        y: dy,
        w: 96,
        h: 48,
        hasDetail: hasBook,
        bookColor: bookColors[idx % bookColors.length],
      });
      idx++;
    }
  }
  return out;
}

export const SCHOOL_PROPS: SchoolProp[] = [
  // ── 2年A組 (80..980, 80..580) ──
  { id: '2a_podium', kind: 'podium', x: 462, y: 170, w: 124, h: 42 },
  ...buildClassroomDesks('2a', 176, 276),
  { id: '2a_locker', kind: 'locker', x: 912, y: 210, w: 40, h: 170 },

  // ── 職員室 (980..2060, 80..580) ──
  { id: 'st_td1', kind: 'teacher_desk', x: 1110, y: 230, w: 150, h: 74, bookColor: '#5B82A6' },
  { id: 'st_td2', kind: 'teacher_desk', x: 1380, y: 230, w: 150, h: 74, bookColor: '#D4655A' },
  { id: 'st_td3', kind: 'teacher_desk', x: 1650, y: 230, w: 150, h: 74, bookColor: '#6BA38D' },
  { id: 'st_td4', kind: 'teacher_desk', x: 1380, y: 378, w: 150, h: 74, bookColor: '#E5B94E' },
  { id: 'st_cab1', kind: 'cabinet', x: 1018, y: 175, w: 54, h: 120 },
  { id: 'st_copier', kind: 'copier', x: 1940, y: 190, w: 80, h: 64 },
  { id: 'st_plant', kind: 'planter', x: 1966, y: 470, w: 48, h: 48 },

  // ── 2年B組 (2060..2960, 80..580) ──
  { id: '2b_podium', kind: 'podium', x: 2448, y: 170, w: 124, h: 42 },
  ...buildClassroomDesks('2b', 2140, 276),
  { id: '2b_locker', kind: 'locker', x: 2886, y: 210, w: 40, h: 170 },

  // ── 図書室 (80..740, 760..1240) ── tall shelves block vision for cozy stealth!
  { id: 'lib_bs1', kind: 'bookshelf', x: 166, y: 856, w: 138, h: 46, blocksVision: true },
  { id: 'lib_bs2', kind: 'bookshelf', x: 166, y: 1006, w: 138, h: 46, blocksVision: true },
  { id: 'lib_bs3', kind: 'bookshelf', x: 488, y: 856, w: 138, h: 46, blocksVision: true },
  { id: 'lib_bs4', kind: 'bookshelf', x: 488, y: 1006, w: 138, h: 46, blocksVision: true },
  { id: 'lib_tbl1', kind: 'study_table', x: 300, y: 1126, w: 150, h: 52 },
  { id: 'lib_plant', kind: 'planter', x: 122, y: 1152, w: 46, h: 46 },

  // ── 中庭・時計広場 (940..2100, 760..1240) ──
  { id: 'cy_bell', kind: 'bell_stand', x: 1476, y: 958, w: 88, h: 66 },
  { id: 'cy_b1', kind: 'bench', x: 1164, y: 874, w: 128, h: 38 },
  { id: 'cy_b2', kind: 'bench', x: 1748, y: 874, w: 128, h: 38 },
  { id: 'cy_b3', kind: 'bench', x: 1164, y: 1094, w: 128, h: 38 },
  { id: 'cy_b4', kind: 'bench', x: 1748, y: 1094, w: 128, h: 38 },
  { id: 'cy_p1', kind: 'planter', x: 1020, y: 816, w: 54, h: 54 },
  { id: 'cy_p2', kind: 'planter', x: 1966, y: 816, w: 54, h: 54 },
  { id: 'cy_p3', kind: 'planter', x: 1020, y: 1136, w: 54, h: 54 },
  { id: 'cy_p4', kind: 'planter', x: 1966, y: 1136, w: 54, h: 54 },

  // ── 理科室 (2300..2960, 760..1240) ──
  { id: 'sci_lab1', kind: 'lab_bench', x: 2400, y: 906, w: 172, h: 58 },
  { id: 'sci_lab2', kind: 'lab_bench', x: 2684, y: 906, w: 172, h: 58 },
  { id: 'sci_lab3', kind: 'lab_bench', x: 2400, y: 1076, w: 172, h: 58 },
  { id: 'sci_lab4', kind: 'lab_bench', x: 2684, y: 1076, w: 172, h: 58 },
  { id: 'sci_cab', kind: 'cabinet', x: 2882, y: 820, w: 46, h: 120 },

  // ── 美術室 (80..760, 1420..1840) ──
  { id: 'art_tbl', kind: 'art_table', x: 300, y: 1620, w: 220, h: 74 },
  { id: 'art_e1', kind: 'easel', x: 164, y: 1548, w: 48, h: 48 },
  { id: 'art_e2', kind: 'easel', x: 590, y: 1548, w: 48, h: 48 },
  { id: 'art_sink', kind: 'sink', x: 642, y: 1742, w: 86, h: 44 },

  // ── 放送室 (760..1280, 1420..1840) ──
  { id: 'bc_console', kind: 'broadcast_console', x: 890, y: 1598, w: 240, h: 66 },
  { id: 'bc_cab', kind: 'cabinet', x: 800, y: 1510, w: 48, h: 140 },

  // ── 昇降口 (1280..1760, 1420..1840) ──
  { id: 'en_sb1', kind: 'shoebox', x: 1326, y: 1554, w: 50, h: 196 },
  { id: 'en_sb2', kind: 'shoebox', x: 1666, y: 1554, w: 50, h: 196 },
  { id: 'en_p1', kind: 'planter', x: 1492, y: 1732, w: 56, h: 52 },

  // ── 保健室 (1760..2280, 1420..1840) ──
  { id: 'inf_bed1', kind: 'infirmary_bed', x: 1844, y: 1550, w: 80, h: 134 },
  { id: 'inf_bed2', kind: 'infirmary_bed', x: 2116, y: 1550, w: 80, h: 134 },
  { id: 'inf_cab', kind: 'cabinet', x: 1986, y: 1742, w: 80, h: 48 },

  // ── 配膳室・給食 (2280..2960, 1420..1840) ──
  { id: 'caf_t1', kind: 'lunch_table', x: 2374, y: 1580, w: 196, h: 66 },
  { id: 'caf_t2', kind: 'lunch_table', x: 2662, y: 1580, w: 196, h: 66 },
  { id: 'caf_t3', kind: 'lunch_table', x: 2496, y: 1712, w: 224, h: 60 },
  { id: 'caf_sink', kind: 'sink', x: 2816, y: 1474, w: 96, h: 44 },

  // ── Hallway accents ──
  { id: 'hn_p1', kind: 'planter', x: 842, y: 616, w: 46, h: 46 },
  { id: 'hn_p2', kind: 'planter', x: 2152, y: 616, w: 46, h: 46 },
  { id: 'hs_b1', kind: 'bench', x: 580, y: 1344, w: 120, h: 36 },
  { id: 'hs_b2', kind: 'bench', x: 2340, y: 1344, w: 120, h: 36 },
];

/** Exact movement colliders (walls + prop footprints) shared across player, A* and tests. */
export const SCHOOL_COLLIDERS: RectCollider[] = [
  ...SCHOOL_WALLS,
  ...SCHOOL_PROPS.map((p) => ({
    id: p.id,
    x: p.x + 2,
    y: p.y + 4,
    w: Math.max(8, p.w - 4),
    h: Math.max(8, p.h - 6),
  })),
];

function rectToSegments(r: RectCollider): OccluderSegment[] {
  const x1 = r.x;
  const y1 = r.y;
  const x2 = r.x + r.w;
  const y2 = r.y + r.h;
  return [
    { ax: x1, ay: y1, bx: x2, by: y1 },
    { ax: x2, ay: y1, bx: x2, by: y2 },
    { ax: x2, ay: y2, bx: x1, by: y2 },
    { ax: x1, ay: y2, bx: x1, by: y1 },
  ];
}

/** 2D raycast vision occluder segments from all solid walls and tall library shelves. */
export const SCHOOL_VISION_SEGMENTS: OccluderSegment[] = [
  ...SCHOOL_WALLS.filter((w) => w.blocksVision).flatMap(rectToSegments),
  ...SCHOOL_PROPS.filter((p) => p.blocksVision).flatMap(rectToSegments),
];

/** Curated walkable room points for A* roaming CPUs & future Phase 4 task placements. */
export const SCHOOL_WAYPOINTS: WaypointNode[] = [
  { id: 'wp_2a_front', roomId: 'class_2a', x: 520, y: 236 },
  { id: 'wp_2a_mid', roomId: 'class_2a', x: 520, y: 468 },
  { id: 'wp_2a_door', roomId: 'class_2a', x: 520, y: 520 },
  { id: 'wp_st_l', roomId: 'staff', x: 1270, y: 368 },
  { id: 'wp_st_r', roomId: 'staff', x: 1770, y: 368 },
  { id: 'wp_st_top', roomId: 'staff', x: 1520, y: 185 },
  { id: 'wp_2b_front', roomId: 'class_2b', x: 2510, y: 236 },
  { id: 'wp_2b_mid', roomId: 'class_2b', x: 2510, y: 468 },
  { id: 'wp_hn_w', roomId: 'hall_north', x: 420, y: 670 },
  { id: 'wp_hn_cl', roomId: 'hall_north', x: 1270, y: 670 },
  { id: 'wp_hn_cr', roomId: 'hall_north', x: 1770, y: 670 },
  { id: 'wp_hn_e', roomId: 'hall_north', x: 2630, y: 670 },
  { id: 'wp_lib_n', roomId: 'library', x: 410, y: 816 },
  { id: 'wp_lib_c', roomId: 'library', x: 392, y: 970 },
  { id: 'wp_lib_s', roomId: 'library', x: 540, y: 1152 },
  { id: 'wp_cy_nw', roomId: 'courtyard', x: 1220, y: 960 },
  { id: 'wp_cy_ne', roomId: 'courtyard', x: 1820, y: 960 },
  { id: 'wp_cy_sw', roomId: 'courtyard', x: 1320, y: 1080 },
  { id: 'wp_cy_se', roomId: 'courtyard', x: 1720, y: 1080 },
  { id: 'wp_sci_c', roomId: 'science', x: 2628, y: 1018 },
  { id: 'wp_sci_n', roomId: 'science', x: 2630, y: 840 },
  { id: 'wp_sci_s', roomId: 'science', x: 2628, y: 1178 },
  { id: 'wp_hs_w', roomId: 'hall_south', x: 420, y: 1330 },
  { id: 'wp_hs_c', roomId: 'hall_south', x: 1520, y: 1330 },
  { id: 'wp_hs_e', roomId: 'hall_south', x: 2620, y: 1330 },
  { id: 'wp_art_c', roomId: 'art', x: 420, y: 1546 },
  { id: 'wp_art_s', roomId: 'art', x: 340, y: 1746 },
  { id: 'wp_bc_c', roomId: 'broadcast', x: 1020, y: 1524 },
  { id: 'wp_bc_s', roomId: 'broadcast', x: 1020, y: 1740 },
  { id: 'wp_en_c', roomId: 'entrance', x: 1520, y: 1620 },
  { id: 'wp_inf_c', roomId: 'infirmary', x: 2020, y: 1618 },
  { id: 'wp_caf_n', roomId: 'cafeteria', x: 2620, y: 1510 },
  { id: 'wp_caf_s', roomId: 'cafeteria', x: 2400, y: 1740 },
];

/** Returns room spawn coordinates arranged around the sunlit central courtyard bell. */
export function getCourtyardSpawns(count: number): Array<{ x: number; y: number; facing: number }> {
  const out: Array<{ x: number; y: number; facing: number }> = [];
  const inner = Math.min(10, count);
  for (let i = 0; i < count; i++) {
    if (i < inner) {
      const a = (i / Math.max(1, inner)) * Math.PI * 2 - Math.PI / 2 + Math.PI / Math.max(1, inner);
      const x = COURTYARD_CENTER.x + Math.cos(a) * 152;
      const y = COURTYARD_CENTER.y + Math.sin(a) * 124;
      out.push({ x: Math.round(x), y: Math.round(y), facing: x < COURTYARD_CENTER.x ? 1 : -1 });
    } else {
      const oi = i - inner;
      const ot = Math.max(1, count - inner);
      const a = (oi / ot) * Math.PI * 2 + Math.PI / ot;
      const x = COURTYARD_CENTER.x + Math.cos(a) * 268;
      const y = COURTYARD_CENTER.y + Math.sin(a) * 168;
      out.push({ x: Math.round(x), y: Math.round(y), facing: x < COURTYARD_CENTER.x ? 1 : -1 });
    }
  }
  return out;
}

/** Identifies the named room/hallway containing world coordinate (x, y). */
export function getRoomAt(x: number, y: number): SchoolRoomDef {
  for (const r of SCHOOL_ROOMS) {
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
      return r;
    }
  }
  return SCHOOL_ROOMS.find((r) => r.id === 'courtyard')!;
}

export interface VentDef {
  id: string;
  label: string;
  roomId: string;
  x: number;
  y: number;
  links: string[];
}

/** Three connected maintenance vent loops (West / Center / East wings). */
export const SCHOOL_VENTS: VentDef[] = [
  // West Wing loop
  { id: 'vent_2a', label: '2A前', roomId: 'class_2a', x: 220, y: 196, links: ['vent_lib', 'vent_art'] },
  { id: 'vent_lib', label: '図書室奥', roomId: 'library', x: 646, y: 1152, links: ['vent_2a', 'vent_art'] },
  { id: 'vent_art', label: '美術室隅', roomId: 'art', x: 178, y: 1736, links: ['vent_2a', 'vent_lib'] },

  // Center Wing loop
  { id: 'vent_staff', label: '職員室隅', roomId: 'staff', x: 1844, y: 486, links: ['vent_bc', 'vent_inf'] },
  { id: 'vent_bc', label: '放送室裏', roomId: 'broadcast', x: 1192, y: 1730, links: ['vent_staff', 'vent_inf'] },
  { id: 'vent_inf', label: '保健室前', roomId: 'infirmary', x: 2020, y: 1528, links: ['vent_staff', 'vent_bc'] },

  // East Wing loop
  { id: 'vent_2b', label: '2B前', roomId: 'class_2b', x: 2790, y: 196, links: ['vent_sci', 'vent_caf'] },
  { id: 'vent_sci', label: '理科室前', roomId: 'science', x: 2374, y: 826, links: ['vent_2b', 'vent_caf'] },
  { id: 'vent_caf', label: '配膳室奥', roomId: 'cafeteria', x: 2864, y: 1742, links: ['vent_2b', 'vent_sci'] },
];

export interface SabotagePanelDef {
  id: string;
  sabotageId: 'blackout' | 'bell_alarm' | 'comms';
  roomId: string;
  label: string;
  x: number;
  y: number;
}

/** Interactive repair panels placed clearly inside accessible room spaces. */
export const SABOTAGE_PANELS: SabotagePanelDef[] = [
  { id: 'panel_blackout', sabotageId: 'blackout', roomId: 'broadcast', label: '配電盤（停電復旧）', x: 1012, y: 1520 },
  { id: 'panel_bell_staff', sabotageId: 'bell_alarm', roomId: 'staff', label: '非常ベル解除', x: 1180, y: 486 },
  { id: 'panel_bell_en', sabotageId: 'bell_alarm', roomId: 'entrance', label: '非常ベル解除', x: 1520, y: 1620 },
  { id: 'panel_comms', sabotageId: 'comms', roomId: 'science', label: '放送機器リセット', x: 2628, y: 826 },
];

export interface LockableDoorDef extends RectCollider {
  wing: 'north' | 'mid' | 'south';
  label: string;
  orientation: 'h';
}

/** Sliding wooden classroom doors that can be locked temporarily via sabotage. */
export const LOCKABLE_DOORS: LockableDoorDef[] = [
  { id: 'door_2a', wing: 'north', label: '2年A組', orientation: 'h', x: 450, y: 580 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_staff_l', wing: 'north', label: '職員室(西)', orientation: 'h', x: 1200, y: 580 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_staff_r', wing: 'north', label: '職員室(東)', orientation: 'h', x: 1700, y: 580 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_2b', wing: 'north', label: '2年B組', orientation: 'h', x: 2440, y: 580 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_lib_n', wing: 'mid', label: '図書室', orientation: 'h', x: 340, y: 760 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_sci_n', wing: 'mid', label: '理科室', orientation: 'h', x: 2560, y: 760 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_art', wing: 'south', label: '美術室', orientation: 'h', x: 350, y: 1420 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_bc', wing: 'south', label: '放送室', orientation: 'h', x: 950, y: 1420 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_inf', wing: 'south', label: '保健室', orientation: 'h', x: 1950, y: 1420 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
  { id: 'door_caf', wing: 'south', label: '配膳室', orientation: 'h', x: 2550, y: 1420 - SCHOOL_WALL_T / 2, w: 140, h: SCHOOL_WALL_T },
];

export const EMERGENCY_BELL_POS = { x: 1520, y: 992 };
