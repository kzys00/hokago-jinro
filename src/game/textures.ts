import * as THREE from 'three';
import { LobbyRules, PlayerAppearance } from './types';
import { MAPS } from './maps';
import { getActiveRolesForMode, roleDisplayName, validateRules } from './rules';

export interface ProceduralTextureSet {
  woodFloor: THREE.CanvasTexture;
  woodFloorRough: THREE.CanvasTexture;
  wallPlaster: THREE.CanvasTexture;
  ceilingTile: THREE.CanvasTexture;
  corridorTile: THREE.CanvasTexture;
  schoolyardGround: THREE.CanvasTexture;
  blackboardStatic: THREE.CanvasTexture;
  lobbyBlackboard: THREE.CanvasTexture;
  lobbyBlackboardCanvas: HTMLCanvasElement;
  clockFace: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  slidingDoor: THREE.CanvasTexture;
  sunsetSky: THREE.CanvasTexture;
  bulletinBoard: THREE.CanvasTexture;
  classMotto: THREE.CanvasTexture;
  createRoomSign: (label: string) => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createWoodFloorTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  const [rc, rctx] = makeCanvas(512, 512);
  const rand = seededRand(42);

  ctx.fillStyle = '#b48d68';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#888888';
  rctx.fillRect(0, 0, 512, 512);

  const plankH = 32;
  for (let row = 0; row < 16; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 85 + Math.floor(rand() * 24);
    for (let seg = -1; seg < 4; seg++) {
      const x = seg * 170 + offset;
      const shade = (rand() - 0.5) * 14;
      const r = Math.min(255, Math.max(0, 180 + shade));
      const g = Math.min(255, Math.max(0, 141 + shade * 0.8));
      const b = Math.min(255, Math.max(0, 104 + shade * 0.6));
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(x, y, 169, plankH - 1);

      // Subtle waxed school-hallway floor sheen
      const rv = 92 + Math.floor(rand() * 44);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, 169, plankH - 1);

      // Clean wood grain lines
      ctx.strokeStyle = 'rgba(92, 60, 34, 0.11)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const gy = y + 4 + rand() * (plankH - 8);
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + 55, gy + (rand() - 0.5) * 2.5, x + 115, gy + (rand() - 0.5) * 2.5, x + 169, gy);
        ctx.stroke();
      }

      // Crisp plank seams
      ctx.fillStyle = 'rgba(72, 48, 28, 0.32)';
      ctx.fillRect(x, y + plankH - 1, 170, 1.2);
      ctx.fillRect(x, y, 1.2, plankH);
      rctx.fillStyle = '#cfcfcf';
      rctx.fillRect(x, y + plankH - 1, 170, 1.2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rc);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAniso;

  return { map, roughness };
}

export function createWallPlasterTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(99);

  // Clean cream upper plaster wall
  ctx.fillStyle = '#efeae0';
  ctx.fillRect(0, 0, 512, 332);

  // Very subtle plaster texture (kept airy and clean)
  for (let i = 0; i < 900; i++) {
    const x = rand() * 512;
    const y = rand() * 332;
    const alpha = 0.015 + rand() * 0.022;
    ctx.fillStyle = rand() > 0.5 ? `rgba(130,116,98,${alpha})` : `rgba(255,254,250,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle top crown molding shadow
  ctx.fillStyle = 'rgba(92,76,58,0.12)';
  ctx.fillRect(0, 0, 512, 8);

  // Clean cypress wooden chair rail (見切り材)
  ctx.fillStyle = '#7e6045';
  ctx.fillRect(0, 326, 512, 16);
  ctx.fillStyle = '#9e7d5d';
  ctx.fillRect(0, 328, 512, 4);
  ctx.fillStyle = '#5c4430';
  ctx.fillRect(0, 340, 512, 3);

  // Lower warm wood wainscoting panels (腰壁)
  ctx.fillStyle = '#c4a787';
  ctx.fillRect(0, 343, 512, 147);
  for (let i = 0; i < 16; i++) {
    const x = i * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(98,70,44,0.06)' : 'rgba(255,248,238,0.07)';
    ctx.fillRect(x, 343, 30, 147);
    ctx.fillStyle = 'rgba(84,60,38,0.18)';
    ctx.fillRect(x + 30, 343, 2, 147);
  }

  // Crisp baseboard (巾木)
  ctx.fillStyle = '#624b38';
  ctx.fillRect(0, 490, 512, 22);
  ctx.fillStyle = '#7c624b';
  ctx.fillRect(0, 490, 512, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createCorridorTileTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(7);
  ctx.fillStyle = '#d4cdc0';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const alt = (x + y) % 2 === 0;
      const v = (rand() - 0.5) * 10;
      ctx.fillStyle = alt
        ? `rgb(${212 + v},${205 + v},${192 + v})`
        : `rgb(${198 + v},${191 + v},${178 + v})`;
      ctx.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
    }
  }
  ctx.strokeStyle = 'rgba(110,104,96,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 64, 0);
    ctx.lineTo(i * 64, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * 64);
    ctx.lineTo(512, i * 64);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSchoolyardGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(303);
  ctx.fillStyle = '#c4a782';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 2.5;
    ctx.fillStyle =
      rand() > 0.45
        ? `rgba(148, 114, 78, ${0.12 + rand() * 0.14})`
        : `rgba(226, 206, 174, ${0.12 + rand() * 0.14})`;
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createClockTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3b332d';
  ctx.lineWidth = 10;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const r1 = i % 3 === 0 ? 84 : 94;
    const r2 = 106;
    ctx.strokeStyle = '#2e3a4b';
    ctx.lineWidth = i % 3 === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
    ctx.lineTo(128 + Math.cos(a) * r2, 128 + Math.sin(a) * r2);
    ctx.stroke();
  }
  // 16:40 golden hour hands
  ctx.strokeStyle = '#2e3a4b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + 48, 128 + 30);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 - 64, 128 + 44);
  ctx.stroke();
  ctx.fillStyle = '#d4655a';
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(20, 18, 24, 0.58)');
  grad.addColorStop(0.55, 'rgba(20, 18, 24, 0.24)');
  grad.addColorStop(1, 'rgba(20, 18, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawChalkBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#283b33';
  ctx.fillRect(0, 0, w, h);
  const rand = seededRand(515);
  // Subtle chalk smudge clouds
  for (let i = 0; i < 24; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 40 + rand() * 140;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
    grad.addColorStop(0, 'rgba(241,239,234,0.032)');
    grad.addColorStop(1, 'rgba(241,239,234,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Right vertical date column (classic Japanese classroom touch)
  ctx.strokeStyle = 'rgba(241,239,234,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w - 92, 24);
  ctx.lineTo(w - 92, h - 24);
  ctx.stroke();

  ctx.fillStyle = 'rgba(241,239,234,0.75)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = 'center';
  const chars = ['日', '直', '', '放', '課', '後', '係'];
  chars.forEach((ch, idx) => {
    if (ch) ctx.fillText(ch, w - 46, 70 + idx * 36);
  });
}

export function createStaticBlackboardTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  drawChalkBackground(ctx, 1024, 512);
  ctx.fillStyle = 'rgba(241,239,234,0.88)';
  ctx.font = '700 44px "Klee One", "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('今日の連絡事項', 64, 110);
  ctx.strokeStyle = 'rgba(245,206,82,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(60, 128);
  ctx.lineTo(420, 124);
  ctx.stroke();
  ctx.font = '500 30px "Klee One", "Zen Kaku Gothic New", sans-serif';
  ctx.fillStyle = 'rgba(241,239,234,0.78)';
  ctx.fillText('・下校時刻：17:00 完全下校', 68, 200);
  ctx.fillText('・窓のカギと黒板消しを忘れずに', 68, 260);
  ctx.fillStyle = '#f5ce52';
  ctx.fillText('・怪しい行動を見かけたら会議室へ', 68, 320);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Updates the live 3D lobby blackboard CanvasTexture whenever host changes rules! */
export function renderLobbyBlackboard(
  canvas: HTMLCanvasElement,
  rules: LobbyRules,
  countdown: number | null,
  playerCount: number
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  drawChalkBackground(ctx, w, h);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f1efea';
  ctx.font = '700 38px "Klee One", "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('放課後ホームルーム  ルール設定', 46, 62);

  // Thin chalk divider
  ctx.strokeStyle = 'rgba(241,239,234,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 80);
  ctx.lineTo(w - 115, 80);
  ctx.stroke();

  const drawOption = (label: string, x: number, y: number, active: boolean) => {
    ctx.font = active
      ? '700 24px "Klee One", "Zen Kaku Gothic New", sans-serif'
      : '500 23px "Klee One", "Zen Kaku Gothic New", sans-serif';
    ctx.fillStyle = active ? '#f5ce52' : 'rgba(241,239,234,0.82)';
    ctx.fillText(label, x, y);
    if (active) {
      const m = ctx.measureText(label);
      ctx.strokeStyle = '#f5ce52';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x - 2, y + 8);
      ctx.lineTo(x + m.width + 2, y + 5);
      ctx.stroke();
    }
  };

  // Map
  ctx.fillStyle = 'rgba(241,239,234,0.68)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('① マップ', 48, 128);
  drawOption('教室と廊下', 180, 128, rules.mapId === 'classroom');
  drawOption('特別教室棟', 345, 128, rules.mapId === 'special');
  drawOption('校庭', 515, 128, rules.mapId === 'schoolyard');

  // Mode
  ctx.fillStyle = 'rgba(241,239,234,0.68)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('② モード', 48, 188);
  drawOption('夜だけキル（通常授業）', 180, 188, rules.modeId === 'night_class');
  drawOption('いつでもキル（文化祭）', 480, 188, rules.modeId === 'festival_realtime');

  // Players & tasks
  ctx.fillStyle = 'rgba(241,239,234,0.68)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('③ 参加人数', 48, 248);
  ctx.fillStyle = '#f5ce52';
  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillText(`${rules.maxPlayers}名`, 190, 248);
  ctx.fillStyle = 'rgba(241,239,234,0.65)';
  ctx.font = '500 20px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(`（現在 ${playerCount}名）`, 265, 248);

  ctx.fillStyle = 'rgba(241,239,234,0.68)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('④ タスク数', 440, 248);
  ctx.fillStyle = '#f5ce52';
  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillText(`${rules.taskCount}個`, 575, 248);

  // Roles
  const { wolf, specials } = getActiveRolesForMode(rules.modeId);
  const v = validateRules(rules);
  ctx.fillStyle = 'rgba(241,239,234,0.68)';
  ctx.font = '600 22px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText('⑤ 役職配分', 48, 314);
  const roleParts = [
    `生徒 ${v.studentCount}`,
    `${roleDisplayName(wolf)} ${rules.roles[wolf]}`,
    ...specials.map((s) => `${roleDisplayName(s)} ${rules.roles[s]}`),
  ];
  ctx.fillStyle = '#f1efea';
  ctx.font = '600 24px "Klee One", "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(roleParts.join('  ／  '), 180, 314);

  // Selected map info note
  const mapInfo = MAPS[rules.mapId];
  ctx.fillStyle = 'rgba(241,239,234,0.62)';
  ctx.font = '500 20px "Klee One", "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(`集合・会議場所：${mapInfo.meetingRoomName}`, 48, 382);
  ctx.fillText(
    `脱落ルール：${rules.modeId === 'night_class' ? '居残り' : '反省文100枚'}`,
    48,
    420
  );

  // Countdown badge or Decide stamp
  if (countdown !== null) {
    ctx.fillStyle = '#f5ce52';
    ctx.font = '700 54px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`START ${countdown}`, w - 130, 446);
  } else {
    ctx.strokeStyle = '#f5ce52';
    ctx.lineWidth = 3;
    ctx.strokeRect(w - 280, 398, 145, 58);
    ctx.fillStyle = '#f5ce52';
    ctx.font = '700 28px "Klee One", "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('決定', w - 207, 437);
  }
}

export function createCeilingTileTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(88);
  ctx.fillStyle = '#ece8df';
  ctx.fillRect(0, 0, 512, 512);

  // Acoustic panel grid (4x4 per repeat)
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      const px = col * 128;
      const py = r * 128;
      const shade = (rand() - 0.5) * 5;
      ctx.fillStyle = `rgb(${(236 + shade) | 0},${(232 + shade) | 0},${(223 + shade) | 0})`;
      ctx.fillRect(px + 2, py + 2, 124, 124);

      // Subtle bevel grid line
      ctx.strokeStyle = 'rgba(130, 124, 114, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, 126, 126);

      // Fine acoustic pinholes
      ctx.fillStyle = 'rgba(135, 128, 118, 0.18)';
      for (let i = 0; i < 42; i++) {
        const hx = px + 10 + rand() * 108;
        const hy = py + 10 + rand() * 108;
        ctx.fillRect(hx, hy, 2, 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Authentic Japanese school wood-and-glass sliding door panel texture (引き戸). */
export function createSlidingDoorTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 1024);
  // Outer aluminum/wood frame
  ctx.fillStyle = '#7c5d42';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle vertical wood grain along stiles
  const rand = seededRand(2024);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(60,40,22,0.08)' : 'rgba(220,188,150,0.06)';
    ctx.fillRect(rand() * 512, 0, 2 + rand() * 4, 1024);
  }

  // Lower laminated warm ash panel
  const lowGrad = ctx.createLinearGradient(0, 520, 512, 980);
  lowGrad.addColorStop(0, '#c6a580');
  lowGrad.addColorStop(1, '#ae8a64');
  ctx.fillStyle = lowGrad;
  ctx.fillRect(44, 510, 424, 462);
  ctx.strokeStyle = '#5d432c';
  ctx.lineWidth = 6;
  ctx.strokeRect(44, 510, 424, 462);

  // Subtle vertical paneling on lower half
  ctx.strokeStyle = 'rgba(84, 58, 36, 0.2)';
  ctx.lineWidth = 2;
  for (let x = 86; x < 460; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 514);
    ctx.lineTo(x, 968);
    ctx.stroke();
  }

  // Bottom metallic kick plate
  ctx.fillStyle = '#9aa1a8';
  ctx.fillRect(36, 976, 440, 32);

  // Upper glass window (translucent frosted sky reflection feel)
  const glassGrad = ctx.createLinearGradient(44, 48, 468, 470);
  glassGrad.addColorStop(0, '#d8e4e6');
  glassGrad.addColorStop(0.45, '#e8eef0');
  glassGrad.addColorStop(1, '#f4dfc8');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(44, 48, 424, 424);

  // Diagonal light sheen on glass
  ctx.fillStyle = 'rgba(255, 252, 244, 0.34)';
  ctx.beginPath();
  ctx.moveTo(80, 48);
  ctx.lineTo(220, 48);
  ctx.lineTo(90, 472);
  ctx.lineTo(44, 472);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(260, 48);
  ctx.lineTo(310, 48);
  ctx.lineTo(180, 472);
  ctx.lineTo(130, 472);
  ctx.closePath();
  ctx.fill();

  // Horizontal & vertical window sash mullions (格子)
  ctx.fillStyle = '#7c5d42';
  ctx.fillRect(44, 252, 424, 16);
  ctx.fillRect(248, 48, 16, 424);
  ctx.strokeStyle = '#5d432c';
  ctx.lineWidth = 6;
  ctx.strokeRect(44, 48, 424, 424);

  // Recessed stainless finger pull handle on both edges
  const drawPull = (x: number) => {
    ctx.fillStyle = '#5a6068';
    ctx.fillRect(x, 540, 22, 118);
    ctx.fillStyle = '#b4bcc4';
    ctx.strokeStyle = '#3f454c';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 540, 22, 118);
  };
  drawPull(14);
  drawPull(476);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Rich filmic golden-hour sunset sky seen outside classroom windows. */
export function createSunsetSkyTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#625e84');
  grad.addColorStop(0.32, '#a77880');
  grad.addColorStop(0.62, '#e49f78');
  grad.addColorStop(0.84, '#f7c994');
  grad.addColorStop(1.0, '#fbe2b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft low sun glow
  const sun = ctx.createRadialGradient(540, 330, 12, 540, 330, 260);
  sun.addColorStop(0, 'rgba(255, 248, 225, 0.92)');
  sun.addColorStop(0.35, 'rgba(255, 212, 155, 0.45)');
  sun.addColorStop(1, 'rgba(255, 190, 140, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 1024, 512);

  // Delicate pink-gold cloud wisps
  const rand = seededRand(77);
  for (let i = 0; i < 16; i++) {
    const cx = rand() * 1024;
    const cy = 90 + rand() * 190;
    const cw = 90 + rand() * 180;
    const ch = 8 + rand() * 14;
    ctx.fillStyle = `rgba(255, 224, 194, ${0.18 + rand() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant hazy mountain / town silhouette
  ctx.fillStyle = '#6c5a6c';
  ctx.beginPath();
  ctx.moveTo(0, 512);
  ctx.lineTo(0, 405);
  for (let x = 0; x <= 1024; x += 48) {
    const y = 392 + Math.sin(x * 0.012) * 18 + Math.cos(x * 0.031) * 10;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(1024, 512);
  ctx.closePath();
  ctx.fill();

  // Closer tree line & neighboring school roof silhouette
  ctx.fillStyle = '#4e4252';
  ctx.beginPath();
  ctx.moveTo(0, 512);
  for (let x = 0; x <= 1024; x += 32) {
    const r = x > 320 && x < 540 ? 404 : 428 + Math.sin(x * 0.09) * 10;
    ctx.lineTo(x, r);
  }
  ctx.lineTo(1024, 512);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Classroom cork bulletin board with pinned flyers, schedule, and duty chart. */
export function createBulletinBoardTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  const rand = seededRand(909);
  ctx.fillStyle = '#be966a';
  ctx.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92,62,36,0.16)' : 'rgba(232,196,154,0.14)';
    ctx.fillRect(rand() * 512, rand() * 320, 3, 2);
  }

  const drawPaper = (x: number, y: number, w: number, h: number, tilt: number, col: string, title: string, pinCol: string) => {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(tilt);
    ctx.fillStyle = 'rgba(40,28,16,0.22)';
    ctx.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
    ctx.fillStyle = col;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#33404f';
    ctx.font = '700 18px "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 0, -h / 2 + 28);
    ctx.fillStyle = 'rgba(51,64,79,0.32)';
    for (let ly = -h / 2 + 46; ly < h / 2 - 14; ly += 14) {
      ctx.fillRect(-w / 2 + 16, ly, w - 32, 3);
    }
    ctx.fillStyle = pinCol;
    ctx.beginPath();
    ctx.arc(0, -h / 2 + 9, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawPaper(28, 28, 138, 180, -0.04, '#f7f3eb', '時間割', '#d4655a');
  drawPaper(188, 22, 136, 152, 0.03, '#f5ebd1', '掃除当番', '#5b82a6');
  drawPaper(346, 36, 136, 178, -0.025, '#e8f1eb', '文化祭案内', '#6ba38d');
  drawPaper(168, 192, 168, 102, 0.02, '#f9eef0', '委員会だより', '#e5b94e');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Framed calligraphy class motto displayed above the blackboard. */
export function createClassMottoTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#f6f1e6';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#d4c8b4';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = '#2d333b';
  ctx.font = '700 64px "Klee One", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('自 主 自 律', 256, 84);
  // Tiny red hanko seal
  ctx.fillStyle = '#c24c42';
  ctx.fillRect(436, 98, 26, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Hanging corridor room nameplate sign (e.g. 1年A組, 2年B組). */
export function createRoomSignTexture(label: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 112);
  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, 256, 112);
  ctx.fillStyle = '#2e3a4b';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 98, 256, 14);
  ctx.strokeStyle = '#5c4b3c';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 106);
  ctx.fillStyle = '#232c38';
  ctx.font = '700 42px "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-resolution 512x512 transparent CanvasTexture for sculpted student head front face.
 * Draws eyebrows, eyelashes, multi-layer gradient irises, catchlights, subtle nose bridge,
 * soft rosy blush, and gentle smile (or calm closed eyelids when blinking).
 */
export function createFaceTexture(
  appearance: PlayerAppearance,
  closed = false
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // Derive natural iris hue harmonious with student's personal color
  const baseIris = new THREE.Color(appearance.color);
  // Darken & slightly enrich so iris feels warm and readable rather than neon
  const irisDark = baseIris.clone().multiplyScalar(0.36).getStyle();
  const irisMid = baseIris.clone().multiplyScalar(0.72).getStyle();
  const irisGlow = baseIris.clone().lerp(new THREE.Color(0xfff4e0), 0.35).getStyle();
  const browColor = new THREE.Color(appearance.hairColor).multiplyScalar(0.78).getStyle();

  const drawEye = (cx: number, cy: number, flip: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip, 1);

    if (closed) {
      // Gentle curved closed eyelash line (natural blink)
      ctx.strokeStyle = '#2a2220';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, 8);
      ctx.quadraticCurveTo(0, 26, 48, 4);
      ctx.stroke();

      // Delicate lower crease hint
      ctx.strokeStyle = 'rgba(130, 88, 72, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-28, 22);
      ctx.quadraticCurveTo(0, 30, 28, 22);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Soft upper eyelid crease shadow
    ctx.strokeStyle = 'rgba(148, 98, 76, 0.38)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-40, -36);
    ctx.quadraticCurveTo(2, -54, 42, -32);
    ctx.stroke();

    // Crisp sclera (warm off-white, not harsh digital #fff)
    ctx.fillStyle = '#faf6f0';
    ctx.beginPath();
    ctx.moveTo(-48, 6);
    ctx.quadraticCurveTo(-40, -34, 4, -36);
    ctx.quadraticCurveTo(44, -34, 48, 8);
    ctx.quadraticCurveTo(38, 36, 0, 36);
    ctx.quadraticCurveTo(-36, 36, -48, 6);
    ctx.closePath();
    ctx.fill();

    // Clip iris inside eye aperture
    ctx.save();
    ctx.clip();

    // Soft upper sclera shadow cast by eyelashes
    const lidGrad = ctx.createLinearGradient(0, -38, 0, -2);
    lidGrad.addColorStop(0, 'rgba(110, 92, 108, 0.34)');
    lidGrad.addColorStop(1, 'rgba(110, 92, 108, 0)');
    ctx.fillStyle = lidGrad;
    ctx.fillRect(-52, -40, 104, 40);

    // Iris vertical gradient (anime-school jewel look)
    const irisGrad = ctx.createLinearGradient(0, -30, 0, 34);
    irisGrad.addColorStop(0.0, irisDark);
    irisGrad.addColorStop(0.55, irisMid);
    irisGrad.addColorStop(1.0, irisGlow);
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(2, 4, 30, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark iris rim
    ctx.strokeStyle = irisDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(2, 4, 29, 33, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Pupil
    ctx.fillStyle = '#1b1822';
    ctx.beginPath();
    ctx.ellipse(2, 2, 12, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm crescent glow near lower iris
    ctx.fillStyle = 'rgba(255, 245, 224, 0.55)';
    ctx.beginPath();
    ctx.ellipse(4, 22, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Primary & secondary specular catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-11, -13, 10, 8, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(16, 14, 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Upper thick expressive eyelash arch
    ctx.strokeStyle = '#261f1e';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-50, 8);
    ctx.quadraticCurveTo(-40, -34, 4, -36);
    ctx.quadraticCurveTo(44, -34, 52, 4);
    ctx.stroke();

    // Outer eyelash wing flicker
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(46, -6);
    ctx.lineTo(58, -12);
    ctx.stroke();

    // Subtle delicate lower lash line
    ctx.strokeStyle = 'rgba(54, 40, 36, 0.48)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-26, 35);
    ctx.quadraticCurveTo(2, 39, 30, 33);
    ctx.stroke();

    ctx.restore();
  };

  // Left & Right Eyes (character sits straight-on in UV space)
  drawEye(162, 232, -1);
  drawEye(350, 232, 1);

  // Expressive Eyebrows (cleanly above eyes)
  ctx.strokeStyle = browColor;
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(116, 162);
  ctx.quadraticCurveTo(162, 146, 206, 158);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(306, 158);
  ctx.quadraticCurveTo(350, 146, 396, 162);
  ctx.stroke();

  // Soft rosy anime cheeks (gentle blush below eyes, never sticker-like circles)
  const drawBlush = (bx: number, by: number) => {
    const grad = ctx.createRadialGradient(bx, by, 6, bx, by, 44);
    grad.addColorStop(0, 'rgba(232, 134, 126, 0.34)');
    grad.addColorStop(0.55, 'rgba(232, 134, 126, 0.14)');
    grad.addColorStop(1, 'rgba(232, 134, 126, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(bx, by, 44, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(128, 304);
  drawBlush(384, 304);

  // Subtle nose bridge shadow & tiny warm tip highlight
  ctx.strokeStyle = 'rgba(150, 102, 82, 0.42)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 276);
  ctx.lineTo(252, 308);
  ctx.lineTo(260, 314);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 248, 238, 0.42)';
  ctx.beginPath();
  ctx.ellipse(256, 294, 4, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle confident school-life smile
  ctx.strokeStyle = '#9e5c54';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(222, 368);
  ctx.quadraticCurveTo(256, 390, 290, 368);
  ctx.stroke();
  // Subtle lower lip shadow
  ctx.strokeStyle = 'rgba(182, 116, 106, 0.32)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(240, 396);
  ctx.quadraticCurveTo(256, 404, 272, 396);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  const wood = createWoodFloorTextures(maxAniso);
  const wallPlaster = createWallPlasterTexture(maxAniso);
  const ceilingTile = createCeilingTileTexture(maxAniso);
  const corridorTile = createCorridorTileTexture(maxAniso);
  const schoolyardGround = createSchoolyardGroundTexture(maxAniso);
  const blackboardStatic = createStaticBlackboardTexture();
  const [lobbyBlackboardCanvas] = makeCanvas(1024, 512);
  const lobbyBlackboard = new THREE.CanvasTexture(lobbyBlackboardCanvas);
  lobbyBlackboard.colorSpace = THREE.SRGBColorSpace;
  lobbyBlackboard.anisotropy = maxAniso;
  const clockFace = createClockTexture();
  const contactShadow = createContactShadowTexture();
  const slidingDoor = createSlidingDoorTexture(maxAniso);
  const sunsetSky = createSunsetSkyTexture();
  const bulletinBoard = createBulletinBoardTexture();
  const classMotto = createClassMottoTexture();
  const signCache: THREE.CanvasTexture[] = [];

  return {
    woodFloor: wood.map,
    woodFloorRough: wood.roughness,
    wallPlaster,
    ceilingTile,
    corridorTile,
    schoolyardGround,
    blackboardStatic,
    lobbyBlackboard,
    lobbyBlackboardCanvas,
    clockFace,
    contactShadow,
    slidingDoor,
    sunsetSky,
    bulletinBoard,
    classMotto,
    createRoomSign(label: string) {
      const tex = createRoomSignTexture(label);
      signCache.push(tex);
      return tex;
    },
    dispose() {
      wood.map.dispose();
      wood.roughness.dispose();
      wallPlaster.dispose();
      ceilingTile.dispose();
      corridorTile.dispose();
      schoolyardGround.dispose();
      blackboardStatic.dispose();
      lobbyBlackboard.dispose();
      clockFace.dispose();
      contactShadow.dispose();
      slidingDoor.dispose();
      sunsetSky.dispose();
      bulletinBoard.dispose();
      classMotto.dispose();
      signCache.forEach((t) => t.dispose());
    },
  };
}
