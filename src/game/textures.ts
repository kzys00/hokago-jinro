import { PALETTE } from './palette';

export interface CachedPatterns {
  woodFloor: CanvasPattern | null;
  chalkboard: CanvasPattern | null;
  wainscot: CanvasPattern | null;
  plaster: CanvasPattern | null;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createWoodFloorCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(4207);

  ctx.fillStyle = PALETTE.floorBase;
  ctx.fillRect(0, 0, c.width, c.height);

  const plankH = 24;
  const rows = Math.ceil(c.height / plankH);
  for (let r = 0; r < rows; r++) {
    const y = r * plankH;
    const offset = (r % 2) * 64 + Math.floor(rng() * 18);
    for (let x = -128; x < c.width + 128; x += 128) {
      const px = x + offset;
      const shade = (rng() - 0.5) * 14;
      const rCol = Math.min(255, Math.max(0, 184 + shade));
      const gCol = Math.min(255, Math.max(0, 148 + shade * 0.85));
      const bCol = Math.min(255, Math.max(0, 111 + shade * 0.65));
      ctx.fillStyle = `rgb(${rCol | 0},${gCol | 0},${bCol | 0})`;
      ctx.fillRect(px, y, 127, plankH - 1);

      // Subtle wood grain fibers
      ctx.strokeStyle = 'rgba(115, 87, 62, 0.14)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 3; g++) {
        const gy = y + 4 + g * 6 + (rng() - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(px + 2, gy);
        ctx.bezierCurveTo(px + 42, gy + (rng() - 0.5) * 2, px + 84, gy + (rng() - 0.5) * 2, px + 125, gy);
        ctx.stroke();
      }

      // Vertical seam
      ctx.fillStyle = 'rgba(92, 66, 42, 0.28)';
      ctx.fillRect(px + 127, y, 1.2, plankH);
    }
    // Horizontal groove
    ctx.fillStyle = 'rgba(84, 60, 39, 0.26)';
    ctx.fillRect(0, y + plankH - 1, c.width, 1);

    // Subtle wax sheen highlight
    ctx.fillStyle = 'rgba(255, 240, 214, 0.05)';
    ctx.fillRect(0, y + 1, c.width, 2);
  }
  return c;
}

function createChalkboardCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(8813);

  ctx.fillStyle = PALETTE.chalkboard;
  ctx.fillRect(0, 0, c.width, c.height);

  // Chalk dust eraser smudges
  for (let i = 0; i < 28; i++) {
    const x = rng() * c.width;
    const y = rng() * c.height;
    const rx = 20 + rng() * 44;
    const ry = 8 + rng() * 18;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, `rgba(241, 239, 234, ${0.02 + rng() * 0.035})`);
    g.addColorStop(1, 'rgba(241, 239, 234, 0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine matte noise speckles
  for (let i = 0; i < 650; i++) {
    const nx = rng() * c.width;
    const ny = rng() * c.height;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(nx, ny, 1.5, 1.5);
  }
  return c;
}

function createWainscotCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PALETTE.wallLower;
  ctx.fillRect(0, 0, c.width, c.height);

  for (let x = 0; x < c.width; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(115,87,62,0.06)';
    ctx.fillRect(x, 0, 15, c.height);
    ctx.fillStyle = 'rgba(115,87,62,0.18)';
    ctx.fillRect(x + 15, 0, 1, c.height);
  }
  return c;
}

function createPlasterCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(2199);

  ctx.fillStyle = PALETTE.wallUpper;
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(130,115,96,0.045)';
    ctx.fillRect(rng() * c.width, rng() * c.height, 2, 2);
  }
  return c;
}

export function buildCachedPatterns(ctx: CanvasRenderingContext2D): CachedPatterns {
  return {
    woodFloor: ctx.createPattern(createWoodFloorCanvas(), 'repeat'),
    chalkboard: ctx.createPattern(createChalkboardCanvas(), 'repeat'),
    wainscot: ctx.createPattern(createWainscotCanvas(), 'repeat'),
    plaster: ctx.createPattern(createPlasterCanvas(), 'repeat'),
  };
}
