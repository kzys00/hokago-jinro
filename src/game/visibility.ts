import { OccluderSegment } from './schoolMap';

export interface VisPoint {
  x: number;
  y: number;
  angle: number;
}

/**
 * Ray vs segment intersection.
 * Returns ray distance `t >= 0` or `Infinity` when parallel / missed.
 */
function raySegmentDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: OccluderSegment
): number {
  const sx = seg.bx - seg.ax;
  const sy = seg.by - seg.ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return Infinity;

  const qpx = seg.ax - ox;
  const qpy = seg.ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  if (t < 0) return Infinity;

  const u = (qpx * dy - qpy * dx) / denom;
  if (u < -1e-6 || u > 1 + 1e-6) return Infinity;

  return t;
}

/** Checks whether segment `(ax, ay) -> (bx, by)` is unblocked by vision occluders. */
export function hasLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  segments: OccluderSegment[]
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-3) return true;
  const ndx = dx / dist;
  const ndy = dy / dist;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const t = raySegmentDistance(ax, ay, ndx, ndy, s);
    if (t > 0.5 && t < dist - 0.5) return false;
  }
  return true;
}

/** Filters occluders intersecting the bounding box around the player's vision circle. */
export function collectNearbyOccluders(
  ox: number,
  oy: number,
  radius: number,
  allSegments: OccluderSegment[]
): OccluderSegment[] {
  const minX = ox - radius;
  const maxX = ox + radius;
  const minY = oy - radius;
  const maxY = oy + radius;
  const out: OccluderSegment[] = [];

  for (let i = 0; i < allSegments.length; i++) {
    const s = allSegments[i];
    if (Math.max(s.ax, s.bx) < minX) continue;
    if (Math.min(s.ax, s.bx) > maxX) continue;
    if (Math.max(s.ay, s.by) < minY) continue;
    if (Math.min(s.ay, s.by) > maxY) continue;
    out.push(s);
  }
  return out;
}

/**
 * Computes a crisp 2D raycast visibility polygon centered at `(ox, oy)` clamped to `radius`.
 * Casts corner rays (angle ± eps) toward nearby wall endpoints plus uniform ring rays
 * so open courtyards stay round while walls cast crisp shadows.
 */
export function computeVisibilityPolygon(
  ox: number,
  oy: number,
  radius: number,
  allSegments: OccluderSegment[],
  ringRayCount = 56
): VisPoint[] {
  const pad = radius * 1.12;
  const local = collectNearbyOccluders(ox, oy, pad, allSegments);
  const angles: number[] = [];

  for (let i = 0; i < ringRayCount; i++) {
    angles.push(-Math.PI + (i / ringRayCount) * Math.PI * 2);
  }

  const eps = 0.00075;
  for (let i = 0; i < local.length; i++) {
    const s = local[i];
    const a1 = Math.atan2(s.ay - oy, s.ax - ox);
    const a2 = Math.atan2(s.by - oy, s.bx - ox);
    angles.push(a1 - eps, a1, a1 + eps);
    angles.push(a2 - eps, a2, a2 + eps);
  }

  angles.sort((a, b) => a - b);

  const pts: VisPoint[] = [];
  let prevAngle = -999;

  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    if (angle - prevAngle < 0.00025) continue;
    prevAngle = angle;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let minT = radius;

    for (let j = 0; j < local.length; j++) {
      const t = raySegmentDistance(ox, oy, dx, dy, local[j]);
      if (t < minT) minT = t;
    }

    pts.push({
      x: ox + dx * minT,
      y: oy + dy * minT,
      angle,
    });
  }

  return pts;
}

/** Tests whether a target character position lies within vision radius and clear LOS. */
export function isTargetVisible(
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  radius: number,
  allSegments: OccluderSegment[]
): boolean {
  const dist = Math.hypot(tx - ox, ty - oy);
  if (dist > radius) return false;
  const local = collectNearbyOccluders(ox, oy, Math.max(radius, dist) + 20, allSegments);
  return hasLineOfSight(ox, oy, tx, ty, local);
}
