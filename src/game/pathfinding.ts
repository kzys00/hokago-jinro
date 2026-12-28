import { PLAYER_HIT_RADIUS, RectCollider, circleIntersectsRect } from './movement';
import { SCHOOL_WORLD_H, SCHOOL_WORLD_W } from './schoolMap';

export interface GridPoint {
  x: number;
  y: number;
}

export interface NavGrid {
  cellSize: number;
  cols: number;
  rows: number;
  worldW: number;
  worldH: number;
  blocked: Uint8Array;
}

/**
 * Builds a precomputed navigation grid for ultra-fast (<0.5ms) A* routing.
 * Obstacles are inflated by `radius` so CPUs smoothly clear doorway jambs & desks.
 */
export function buildNavGrid(
  colliders: RectCollider[],
  cellSize = 40,
  worldW = SCHOOL_WORLD_W,
  worldH = SCHOOL_WORLD_H,
  radius = PLAYER_HIT_RADIUS + 3
): NavGrid {
  const cols = Math.ceil(worldW / cellSize);
  const rows = Math.ceil(worldH / cellSize);
  const blocked = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const cy = r * cellSize + cellSize / 2;
    for (let c = 0; c < cols; c++) {
      const cx = c * cellSize + cellSize / 2;
      let hit = false;
      for (let i = 0; i < colliders.length; i++) {
        if (circleIntersectsRect(cx, cy, radius, colliders[i])) {
          hit = true;
          break;
        }
      }
      if (hit) blocked[r * cols + c] = 1;
    }
  }

  return { cellSize, cols, rows, worldW, worldH, blocked };
}

function isWalkableCell(grid: NavGrid, c: number, r: number): boolean {
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return false;
  return grid.blocked[r * grid.cols + c] === 0;
}

/** Finds nearest walkable grid cell around `(c, r)` if a spawn/target hugs a desk edge. */
function findNearestWalkable(grid: NavGrid, c: number, r: number, maxRad = 5): { c: number; r: number } | null {
  const cc = Math.max(0, Math.min(grid.cols - 1, c));
  const rr = Math.max(0, Math.min(grid.rows - 1, r));
  if (isWalkableCell(grid, cc, rr)) return { c: cc, r: rr };
  for (let d = 1; d <= maxRad; d++) {
    for (let dr = -d; dr <= d; dr++) {
      for (let dc = -d; dc <= d; dc++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue;
        const nc = cc + dc;
        const nr = rr + dr;
        if (isWalkableCell(grid, nc, nr)) return { c: nc, r: nr };
      }
    }
  }
  return null;
}

/** Checks straight-line grid clearance between two world coordinates for natural path smoothing. */
export function hasWalkableLine(grid: NavGrid, ax: number, ay: number, bx: number, by: number): boolean {
  const dist = Math.hypot(bx - ax, by - ay);
  if (dist < 1) return true;
  const step = Math.max(8, grid.cellSize * 0.35);
  const steps = Math.ceil(dist / step);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wx = ax + (bx - ax) * t;
    const wy = ay + (by - ay) * t;
    const c = Math.floor(wx / grid.cellSize);
    const r = Math.floor(wy / grid.cellSize);
    if (!isWalkableCell(grid, c, r)) return false;
  }
  return true;
}

const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.4142],
  [-1, 1, 1.4142],
  [1, -1, 1.4142],
  [-1, -1, 1.4142],
];

/**
 * Computes a smooth, obstacle-free A* path between world positions.
 * Includes diagonal corner-cutting protection and LOS string-pulling.
 */
export function findPathAStar(
  grid: NavGrid,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): GridPoint[] {
  const startRaw = findNearestWalkable(
    grid,
    Math.floor(startX / grid.cellSize),
    Math.floor(startY / grid.cellSize)
  );
  const goalRaw = findNearestWalkable(
    grid,
    Math.floor(goalX / grid.cellSize),
    Math.floor(goalY / grid.cellSize)
  );
  if (!startRaw || !goalRaw) return [];

  const total = grid.cols * grid.rows;
  const startIdx = startRaw.r * grid.cols + startRaw.c;
  const goalIdx = goalRaw.r * grid.cols + goalRaw.c;
  if (startIdx === goalIdx) {
    return [
      {
        x: goalRaw.c * grid.cellSize + grid.cellSize / 2,
        y: goalRaw.r * grid.cellSize + grid.cellSize / 2,
      },
    ];
  }

  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const fScore = new Float32Array(total);
  fScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  // Compact binary min-heap for fast A* extraction
  const heap: number[] = [startIdx];
  inOpen[startIdx] = 1;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalRaw.c - startRaw.c, goalRaw.r - startRaw.r);

  const heapPush = (idx: number) => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]] <= fScore[heap[i]]) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };

  const heapPop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < n && fScore[heap[l]] < fScore[heap[s]]) s = l;
        if (r < n && fScore[heap[r]] < fScore[heap[s]]) s = r;
        if (s === i) break;
        const tmp = heap[i];
        heap[i] = heap[s];
        heap[s] = tmp;
        i = s;
      }
    }
    return top;
  };

  let found = false;
  while (heap.length > 0) {
    const current = heapPop();
    if (current === goalIdx) {
      found = true;
      break;
    }
    if (closed[current]) continue;
    closed[current] = 1;

    const cc = current % grid.cols;
    const cr = (current / grid.cols) | 0;

    for (let i = 0; i < DIRS.length; i++) {
      const [dc, dr, cost] = DIRS[i];
      const nc = cc + dc;
      const nr = cr + dr;
      if (!isWalkableCell(grid, nc, nr)) continue;

      // Prevent squeezing diagonally between wall corners
      if (dc !== 0 && dr !== 0) {
        if (!isWalkableCell(grid, cc + dc, cr) || !isWalkableCell(grid, cc, cr + dr)) {
          continue;
        }
      }

      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx]) continue;

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalRaw.c - nc, goalRaw.r - nr);
        if (!inOpen[nIdx]) {
          inOpen[nIdx] = 1;
          heapPush(nIdx);
        }
      }
    }
  }

  if (!found) return [];

  const rawPoints: GridPoint[] = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const c = cur % grid.cols;
    const r = (cur / grid.cols) | 0;
    rawPoints.push({
      x: c * grid.cellSize + grid.cellSize / 2,
      y: r * grid.cellSize + grid.cellSize / 2,
    });
    cur = cameFrom[cur];
  }
  rawPoints.reverse();

  return smoothPath(grid, startX, startY, rawPoints);
}

/** String-pulling pass turns boxy grid steps into natural diagonal walking paths. */
function smoothPath(grid: NavGrid, startX: number, startY: number, points: GridPoint[]): GridPoint[] {
  if (points.length <= 2) return points;
  const out: GridPoint[] = [];
  let anchorX = startX;
  let anchorY = startY;
  let idx = 0;

  while (idx < points.length) {
    let furthest = idx;
    for (let j = points.length - 1; j > idx; j--) {
      if (hasWalkableLine(grid, anchorX, anchorY, points[j].x, points[j].y)) {
        furthest = j;
        break;
      }
    }
    const chosen = points[furthest];
    out.push(chosen);
    anchorX = chosen.x;
    anchorY = chosen.y;
    idx = furthest + 1;
  }

  return out;
}
