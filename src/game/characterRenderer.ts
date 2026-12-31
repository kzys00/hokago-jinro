import { CarryVisualId, PlayerAppearance } from './types';
import { PALETTE } from './palette';

export interface CharacterRenderOptions {
  appearance: PlayerAppearance;
  facing: number; // -1 left, +1 right
  moving: boolean;
  speedRatio?: number;
  walkPhase?: number;
  elapsed: number;
  blinkSeed?: number;
  editingBoard?: boolean;
  carryingVisual?: CarryVisualId | null;
  isLocal?: boolean;
  scale?: number;
  showRing?: boolean;
  showShadow?: boolean;
  nameLabel?: string;
  isHost?: boolean;
  bubbleText?: string;
  bubbleActive?: boolean;
  isGhost?: boolean;
}

/** Shifts a hex color brighter (+amount) or darker (-amount) for clean cel-shading. */
export function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  if (amount >= 0) {
    return `rgb(${clampByte(r + (255 - r) * amount)}, ${clampByte(g + (255 - g) * amount)}, ${clampByte(b + (255 - b) * amount)})`;
  }
  const f = 1 + amount;
  return `rgb(${clampByte(r * f)}, ${clampByte(g * f)}, ${clampByte(b * f)})`;
}

/**
 * Shared high-detail 2.5D stylized Japanese student renderer (2.3-head cute chibi proportion).
 * Used identically inside BOTH the live classroom Canvas AND the real-time full-length mirror UI.
 */
export function drawStudentCharacter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: CharacterRenderOptions
) {
  const {
    appearance: a,
    facing,
    moving,
    elapsed,
    editingBoard = false,
    carryingVisual = null,
    isLocal = false,
    scale = 1,
    showRing = true,
    showShadow = true,
    nameLabel,
    isHost = false,
    bubbleText,
    bubbleActive = false,
    isGhost = false,
  } = opts;

  const speedRatio = moving ? Math.min(1, opts.speedRatio ?? 0.9) : 0;
  const phase = opts.walkPhase ?? elapsed * 9.2;
  const blinkSeed = opts.blinkSeed ?? 0;
  const dir = facing < 0 ? -1 : 1;

  // Expressive organic breathing & stride bounce
  const idleBreath = Math.sin(elapsed * 2.3 + blinkSeed * 1.1) * 1.25;
  const strideBounce = moving ? Math.abs(Math.sin(phase)) * (3.8 * speedRatio) : 0;
  const bob = moving ? strideBounce : idleBreath;
  const tilt = moving ? Math.sin(phase) * 0.045 * speedRatio : Math.sin(elapsed * 1.4 + blinkSeed) * 0.01;
  const legSwing = moving ? Math.sin(phase) * 6.0 * speedRatio : 0;
  const armSwing = moving ? Math.sin(phase) * 4.5 * speedRatio : 0;
  const hairSway = moving
    ? Math.sin(phase - 0.8) * 3.8 * speedRatio
    : Math.sin(elapsed * 1.8 + blinkSeed) * 1.3;
  const blinkVal = Math.sin(elapsed * 1.32 + blinkSeed * 3.17);
  const blinking = blinkVal > 0.968;

  const outline = '#26232B';
  const hairDark = shadeHex(a.hairColor, -0.24);
  const hairLight = shadeHex(a.hairColor, 0.28);
  const skinShadow = shadeHex(a.skinTone, -0.14);
  const blazerMain = '#2E3B52';
  const blazerShade = '#202A3D';
  const skirtMain = '#313F57';
  const skirtShade = '#232E42';
  const shirtMain = '#F6F3EC';
  const shirtShade = '#E2DDD2';
  const sockMain = '#F3F0E9';
  const shoeMain = '#4B3427';
  const shoeHighlight = '#6B4E3C';

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const ghostPulse = isGhost ? 0.5 + 0.5 * Math.sin(elapsed * 3.1 + blinkSeed) : 0;

  // Ethereal cyan-white ghost aura & drifting wisps (behind silhouette)
  if (isGhost) {
    const aura = ctx.createRadialGradient(0, -40, 8, 0, -40, 48 + ghostPulse * 6);
    aura.addColorStop(0, 'rgba(195, 240, 255, 0.42)');
    aura.addColorStop(0.55, 'rgba(130, 208, 245, 0.16)');
    aura.addColorStop(1, 'rgba(130, 208, 245, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(0, -42, 48 + ghostPulse * 6, 56 + ghostPulse * 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Softly rising miniature spirit wisps around the ghost
    for (let w = 0; w < 3; w++) {
      const wt = elapsed * 1.45 + w * 2.1 + blinkSeed;
      const wx = Math.sin(wt * 1.3 + w) * (20 + w * 4);
      const wy = -12 - ((wt * 14) % 58);
      const wr = 2.1 + (w % 2) * 1.1;
      const wa = Math.max(0, Math.sin(((wt * 14) % 58) / 58 * Math.PI)) * 0.65;
      ctx.fillStyle = `rgba(218, 247, 255, ${wa.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(wx, wy, wr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Personal color ring on floor (ethereal dashed spirit ring for ghosts)
  if (showRing) {
    if (isGhost) {
      ctx.save();
      ctx.strokeStyle = 'rgba(176, 232, 255, 0.78)';
      ctx.lineWidth = isLocal ? 2.4 : 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(0, 4, 21 + ghostPulse * 2.5, 8 + ghostPulse * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else {
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = isLocal ? 0.92 : 0.62;
      ctx.lineWidth = isLocal ? 3.2 : 2.3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (isLocal) {
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = a.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 20, 7.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // Soft contact shadow (omitted for weightless ghosts)
  if (showShadow && !isGhost) {
    const sScale = 1 - Math.min(0.18, strideBounce * 0.032);
    ctx.fillStyle = 'rgba(24, 18, 13, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 18 * sScale, 7.2 * sScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Character body pivoted softly around feet
  ctx.save();
  ctx.translate(0, -bob);
  ctx.rotate(tilt);

  // Ghost spectral transparency
  if (isGhost) {
    ctx.globalAlpha = 0.74;
  }

  // ── 1. BACK HAIR (flows behind shoulders & torso) ──
  ctx.save();
  ctx.scale(dir, 1);
  drawBackHair(ctx, a, hairDark, outline, hairSway);
  ctx.restore();

  // ── 2. LEGS, SOCKS & LOAFERS — or WAVY GHOST TAIL HEM ──
  if (isGhost) {
    const wave1 = Math.sin(elapsed * 5.2 + blinkSeed) * 3.8;
    const wave2 = Math.cos(elapsed * 4.4 + blinkSeed + 1.2) * 3.2;
    const tailGrad = ctx.createLinearGradient(0, -28, 0, 4);
    tailGrad.addColorStop(0, 'rgba(218, 244, 255, 0.92)');
    tailGrad.addColorStop(0.65, 'rgba(170, 224, 248, 0.65)');
    tailGrad.addColorStop(1, 'rgba(170, 224, 248, 0)');
    ctx.fillStyle = tailGrad;
    ctx.strokeStyle = 'rgba(130, 198, 228, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-14.5, -26);
    ctx.lineTo(14.5, -26);
    ctx.quadraticCurveTo(18 + wave1 * 0.4, -10, 14 + wave2 * 0.5, -2);
    ctx.quadraticCurveTo(9, 4 + wave1 * 0.55, 5, -5);
    ctx.quadraticCurveTo(1, 5 - wave2 * 0.6, -4, -5);
    ctx.quadraticCurveTo(-9, 3 - wave1 * 0.55, -14 + wave2 * 0.4, -3);
    ctx.quadraticCurveTo(-18 - wave1 * 0.3, -10, -14.5, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    const sockH = a.sockLength === 'high' ? 14 : a.sockLength === 'mid' ? 10 : 5.5;
    const drawLeg = (lx: number, swingY: number) => {
      ctx.save();
      ctx.translate(lx, swingY * 0.45);
      // Exposed skin calf
      ctx.fillStyle = a.skinTone;
      ctx.fillRect(-3.6, -24, 7.2, 18);
      // Sock
      ctx.fillStyle = sockMain;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.2;
      ctx.fillRect(-3.8, -6 - sockH, 7.6, sockH);
      ctx.strokeRect(-3.8, -6 - sockH, 7.6, sockH);
      // Subtle dark cuff line for high socks
      if (a.sockLength === 'high') {
        ctx.fillStyle = shadeHex(a.neckColor, -0.15);
        ctx.fillRect(-3.8, -6 - sockH, 7.6, 2);
      }
      // Brown leather loafer
      ctx.fillStyle = shoeMain;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-4.6 + dir * 0.8, -7.2, 9.6, 7.2, [3.2, 3.2, 2.2, 2.2]);
      ctx.fill();
      ctx.stroke();
      // Shoe sheen
      ctx.fillStyle = shoeHighlight;
      ctx.fillRect(-2.6 + dir * 0.8, -6.1, 4.4, 1.8);
      ctx.restore();
    };

    drawLeg(-5.6, -legSwing);
    drawLeg(5.6, legSwing);
  }

  // ── 3. BOTTOMS (Pleated Skirt or Tailored Slacks — softened translucent for ghosts) ──
  if (!isGhost) {
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = outline;
    if (a.bottomStyle === 'skirt') {
      const hemSway = hairSway * 0.35;
      ctx.fillStyle = skirtMain;
      ctx.beginPath();
      ctx.moveTo(-12.5, -26);
      ctx.lineTo(12.5, -26);
      ctx.lineTo(16.8 + hemSway, -12.5);
      ctx.lineTo(-16.8 + hemSway, -12.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pleat shading folds
      ctx.strokeStyle = skirtShade;
      ctx.lineWidth = 1.4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4.4, -25.2);
        ctx.lineTo(i * 5.8 + hemSway * 0.8, -13.2);
        ctx.stroke();
      }
      // Subtle skirt hem trim stripe
      ctx.strokeStyle = 'rgba(241, 239, 234, 0.22)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-15.5 + hemSway, -15.0);
      ctx.lineTo(15.5 + hemSway, -15.0);
      ctx.stroke();
    } else {
      // Neat school slacks with subtle crease
      ctx.fillStyle = skirtMain;
      ctx.beginPath();
      ctx.roundRect(-10.8, -26.5, 9.4, 18.5 - Math.max(0, legSwing * 0.3), 2.5);
      ctx.roundRect(1.4, -26.5, 9.4, 18.5 + Math.min(0, legSwing * 0.3), 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = skirtShade;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-6.2, -25);
      ctx.lineTo(-6.2, -10);
      ctx.moveTo(6.2, -25);
      ctx.lineTo(6.2, -10);
      ctx.stroke();
    }
  }

  // ── 4. ARMS (Back/Side arms with uniform sleeves) ──
  const sleeveColor = a.blazerOn
    ? blazerMain
    : a.layerStyle === 'cardigan'
    ? a.layerColor
    : shirtMain;
  const sleeveShade = shadeHex(sleeveColor, -0.14);

  const drawArm = (side: -1 | 1, swingY: number, raisedChalk = false) => {
    ctx.save();
    if (raisedChalk) {
      ctx.translate(side * 14, -42);
      ctx.rotate(side * -1.1);
      ctx.fillStyle = sleeveColor;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-3.5, 0, 7, 17, 3.5);
      ctx.fill();
      ctx.stroke();
      // Little hand + yellow chalk
      ctx.fillStyle = a.skinTone;
      ctx.beginPath();
      ctx.arc(0, 18.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.chalkYellow;
      ctx.fillRect(-1.5, 20.5, 5.5, 3.2);
      ctx.restore();
      return;
    }

    ctx.translate(side * 15, -43);
    ctx.rotate(side * (-0.08 + swingY * 0.032));
    ctx.fillStyle = side === -1 ? sleeveShade : sleeveColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-3.4, 0, 6.8, 17, 3.4);
    ctx.fill();
    ctx.stroke();

    // Cuff peeking out on blazer
    if (a.blazerOn) {
      ctx.fillStyle = shirtMain;
      ctx.fillRect(-3.0, 14.2, 6.0, 2.2);
    }

    // Armband accessory (student council / discipline committee!)
    if (a.accessory === 'armband' && side === -1) {
      ctx.fillStyle = '#D4655A';
      ctx.fillRect(-3.6, 5.2, 7.2, 5.2);
      ctx.strokeStyle = '#F5CE52';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2.5, 7.8);
      ctx.lineTo(2.5, 7.8);
      ctx.stroke();
    }

    // Hand
    ctx.fillStyle = a.skinTone;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 18.3, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const isCarrying = Boolean(carryingVisual && !editingBoard);
  if (!isCarrying) {
    drawArm(-1, armSwing, false);
    drawArm(1, -armSwing, editingBoard);
  }

  // ── 5. TORSO (Layered Shirt + Vest/Cardigan + Optional Blazer + Neckwear) ──
  ctx.fillStyle = a.blazerOn
    ? blazerMain
    : a.layerStyle !== 'none'
    ? a.layerColor
    : shirtMain;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-14.2, -47.5, 28.4, 24.5, [9, 9, 5, 5]);
  ctx.fill();
  ctx.stroke();

  // Inner layer V-opening (vest or cardigan!)
  if (a.blazerOn) {
    // Lapel shadow side
    ctx.fillStyle = blazerShade;
    ctx.beginPath();
    ctx.moveTo(-12, -23.5);
    ctx.lineTo(-12, -46);
    ctx.lineTo(-6, -46);
    ctx.lineTo(-6, -23.5);
    ctx.closePath();
    ctx.fill();

    // Inner V shape (knit layer or crisp shirt)
    ctx.fillStyle = a.layerStyle !== 'none' ? a.layerColor : shirtMain;
    ctx.beginPath();
    ctx.moveTo(-6.8, -47);
    ctx.lineTo(6.8, -47);
    ctx.lineTo(0, -29.5);
    ctx.closePath();
    ctx.fill();

    // Crisp blazer lapels
    ctx.fillStyle = blazerMain;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, -47);
    ctx.lineTo(-2.5, -35);
    ctx.lineTo(-9.5, -38.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(7, -47);
    ctx.lineTo(2.5, -35);
    ctx.lineTo(9.5, -38.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tiny brass buttons & pocket crest
    ctx.fillStyle = PALETTE.mustard;
    ctx.beginPath();
    ctx.arc(0, -28, 1.35, 0, Math.PI * 2);
    ctx.arc(0, -25, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = a.color;
    ctx.fillRect(5.2, -37.2, 4.4, 3.2);
  } else if (a.layerStyle !== 'none') {
    // Subtle ribbed knit bottom hem
    ctx.fillStyle = shadeHex(a.layerColor, -0.14);
    ctx.fillRect(-13.2, -26.5, 26.4, 2.8);
    if (a.layerStyle === 'cardigan') {
      // Cardigan buttons down center
      ctx.fillStyle = '#F7F3EA';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, -34 + i * 4.6, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Pure school shirt subtle crease shade
    ctx.fillStyle = shirtShade;
    ctx.fillRect(-13.4, -27.5, 26.8, 3.5);
  }

  // White collar triangle peeking at top of torso
  ctx.fillStyle = shirtMain;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-6.2, -47.2);
  ctx.lineTo(6.2, -47.2);
  ctx.lineTo(0, -36.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Neckwear (Ribbon or Tie)
  if (a.neckStyle === 'ribbon') {
    ctx.fillStyle = a.neckColor;
    ctx.strokeStyle = shadeHex(a.neckColor, -0.28);
    ctx.lineWidth = 1.1;
    // Left wing
    ctx.beginPath();
    ctx.moveTo(0, -40.5);
    ctx.lineTo(-7.2, -44);
    ctx.lineTo(-6.4, -36.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right wing
    ctx.beginPath();
    ctx.moveTo(0, -40.5);
    ctx.lineTo(7.2, -44);
    ctx.lineTo(6.4, -36.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Hanging ribbon tails
    ctx.beginPath();
    ctx.moveTo(-1.2, -39.5);
    ctx.lineTo(-4.2, -32.2);
    ctx.lineTo(-1.0, -33.2);
    ctx.closePath();
    ctx.moveTo(1.2, -39.5);
    ctx.lineTo(4.2, -32.2);
    ctx.lineTo(1.0, -33.2);
    ctx.closePath();
    ctx.fill();
    // Knot center
    ctx.fillStyle = shadeHex(a.neckColor, 0.14);
    ctx.beginPath();
    ctx.arc(0, -40.2, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (a.neckStyle === 'tie') {
    ctx.fillStyle = a.neckColor;
    ctx.strokeStyle = shadeHex(a.neckColor, -0.28);
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-2.5, -42.5);
    ctx.lineTo(2.5, -42.5);
    ctx.lineTo(1.8, -39.5);
    ctx.lineTo(3.4, -29.0);
    ctx.lineTo(0, -25.4);
    ctx.lineTo(-3.4, -29.0);
    ctx.lineTo(-1.8, -39.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Soft neck stem
  ctx.fillStyle = skinShadow;
  ctx.fillRect(-3.6, -49.5, 7.2, 4.5);

  // ── 5b. CARRIED 2.5D PARCEL & BOTH-HANDS CRADLE (synced to stride bob) ──
  if (isCarrying && carryingVisual) {
    const carryBob = moving ? Math.sin(phase * 2) * 1.1 : Math.sin(elapsed * 2.5 + blinkSeed) * 0.6;
    drawCarriedItem(ctx, carryingVisual, dir, carryBob, a.skinTone, sleeveColor, outline);
  }

  // ── 6. HEAD, FACE, EXPRESSIVE EYES & BLUSH ──
  ctx.save();
  ctx.translate(dir * 0.8, -63.5);

  // Subtle ears peeking from hair sides
  ctx.fillStyle = a.skinTone;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(-18.2, 3.5, 3.4, 0, Math.PI * 2);
  ctx.arc(18.2, 3.5, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Slightly soft chibi head shape
  ctx.fillStyle = a.skinTone;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18.8, 17.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle jaw / under-chin shadow
  ctx.fillStyle = skinShadow;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.ellipse(0, 13.8, 10.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Directional face offset gives lively 2.5D head turning
  const faceShift = dir * 1.4;

  // Soft subtle warm blush cheeks (gentle, gender-neutral warmth)
  ctx.fillStyle = 'rgba(220, 134, 118, 0.20)';
  ctx.beginPath();
  ctx.ellipse(faceShift - 10.2, 6.4, 3.2, 1.65, 0, 0, Math.PI * 2);
  ctx.ellipse(faceShift + 10.2, 6.4, 3.2, 1.65, 0, 0, Math.PI * 2);
  ctx.fill();

  // Relaxed, cute, gender-neutral rounded bead eyes (no anime sparkles/lashes)
  const eyeCenterY = 2.4;
  const eyeOffsetX = 7.1;
  const drawEye = (ex: number) => {
    if (blinking) {
      ctx.strokeStyle = '#2A252C';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 2.6, eyeCenterY + 0.4);
      ctx.quadraticCurveTo(ex, eyeCenterY + 1.5, ex + 2.6, eyeCenterY + 0.4);
      ctx.stroke();
      return;
    }

    const pupilX = ex + dir * 0.35;
    // Matte softly tinted oval eye using chosen eyeColor without harsh sclera/sparkles
    ctx.fillStyle = shadeHex(a.eyeColor, -0.18);
    ctx.strokeStyle = '#26232B';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(pupilX, eyeCenterY, 2.55, 2.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gentle muted upper shade gives soft relaxed depth instead of shiny glare
    ctx.fillStyle = 'rgba(28, 24, 32, 0.24)';
    ctx.beginPath();
    ctx.ellipse(pupilX, eyeCenterY - 0.85, 1.9, 1.25, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Subtle soft lower-half matte tint so selected eye colors stay readable & lively
    ctx.fillStyle = shadeHex(a.eyeColor, 0.14);
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.ellipse(pupilX, eyeCenterY + 1.15, 1.35, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  drawEye(faceShift - eyeOffsetX);
  drawEye(faceShift + eyeOffsetX);

  // Relaxed easygoing little smile
  ctx.strokeStyle = '#5D423A';
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(faceShift - 2.4, 8.6);
  ctx.quadraticCurveTo(faceShift, 10.1, faceShift + 2.4, 8.6);
  ctx.stroke();

  // Casual, gently curved short brows
  ctx.strokeStyle = hairDark;
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(faceShift - 8.9, -3.2);
  ctx.quadraticCurveTo(faceShift - 7.1, -3.7, faceShift - 5.2, -3.2);
  ctx.moveTo(faceShift + 5.2, -3.2);
  ctx.quadraticCurveTo(faceShift + 7.1, -3.7, faceShift + 8.9, -3.2);
  ctx.stroke();

  // Round glasses accessory (if equipped)
  if (a.accessory === 'glasses') {
    ctx.strokeStyle = '#3E3630';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(faceShift - eyeOffsetX, eyeCenterY, 5.2, 0, Math.PI * 2);
    ctx.arc(faceShift + eyeOffsetX, eyeCenterY, 5.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(faceShift - 1.9, eyeCenterY);
    ctx.lineTo(faceShift + 1.9, eyeCenterY);
    ctx.moveTo(faceShift - eyeOffsetX - 5.2, eyeCenterY - 0.5);
    ctx.lineTo(-17.8, -0.2);
    ctx.moveTo(faceShift + eyeOffsetX + 5.2, eyeCenterY - 0.5);
    ctx.lineTo(17.8, -0.2);
    ctx.stroke();
    // Subtle soft glass glint
    ctx.strokeStyle = 'rgba(255,255,255,0.40)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(faceShift - 9.8, 0.1);
    ctx.lineTo(faceShift - 8.0, -1.3);
    ctx.moveTo(faceShift + 4.4, 0.1);
    ctx.lineTo(faceShift + 6.2, -1.3);
    ctx.stroke();
  }

  // ── 7. FRONT HAIR & SPECULAR ANGEL RING ──
  ctx.save();
  ctx.scale(dir, 1);
  drawFrontHair(ctx, a, hairLight, outline, hairSway);
  ctx.restore();

  // Hairpin accessory (if equipped)
  if (a.accessory === 'hairpin') {
    ctx.save();
    ctx.translate(faceShift + 8.5, -8.5);
    ctx.rotate(0.28);
    ctx.fillStyle = PALETTE.terra;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-4.5, -1.8, 9, 3.6, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.chalkYellow;
    ctx.beginPath();
    ctx.arc(2.5, 0, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end head transform

  // Soft radial pale spirit sheen + floating halo ring above head for ghosts
  if (isGhost) {
    const sheen = ctx.createRadialGradient(0, -48, 4, 0, -48, 34);
    sheen.addColorStop(0, 'rgba(218, 245, 255, 0.24)');
    sheen.addColorStop(0.65, 'rgba(182, 232, 252, 0.10)');
    sheen.addColorStop(1, 'rgba(182, 232, 252, 0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.ellipse(0, -48, 28, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = '#E8FAFF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, -88 + Math.sin(elapsed * 3.8 + blinkSeed) * 1.8, 12.5, 3.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130, 212, 248, 0.72)';
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.ellipse(0, -88 + Math.sin(elapsed * 3.8 + blinkSeed) * 1.8, 12.5, 3.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore(); // end body bob/tilt transform

  // ── 8. OVERHEAD NAME TAG & SPEECH BUBBLE ──
  if (nameLabel) {
    ctx.font = 'bold 11.5px sans-serif';
    const baseLabel = isHost ? `★ ${nameLabel}` : nameLabel;
    const label = isGhost && !baseLabel.includes('幽霊') ? `幽霊・${baseLabel}` : baseLabel;
    const tw = ctx.measureText(label).width;
    const tagY = (isGhost ? -108 : -102) - bob * 0.35;
    if (isGhost) {
      ctx.fillStyle = 'rgba(20, 42, 62, 0.80)';
      ctx.strokeStyle = 'rgba(168, 232, 255, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-tw / 2 - 8, tagY - 9.5, tw + 16, 19, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E2F8FF';
    } else {
      ctx.fillStyle = isLocal ? 'rgba(22, 28, 40, 0.90)' : 'rgba(22, 28, 40, 0.72)';
      ctx.beginPath();
      ctx.roundRect(-tw / 2 - 7, tagY - 9.5, tw + 14, 19, 5);
      ctx.fill();
      ctx.fillStyle = isLocal ? PALETTE.chalkYellow : PALETTE.chalkWhite;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, tagY);

    if (bubbleActive && bubbleText) {
      const txt = bubbleText.slice(0, 26);
      ctx.font = 'bold 11px sans-serif';
      const bw = Math.max(46, ctx.measureText(txt).width + 18);
      const by = tagY - 38;
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = PALETTE.woodDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, by, bw, 24, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.inkDark;
      ctx.fillText(txt, 0, by + 12);
    }
  }

  ctx.restore();
}

function drawBackHair(
  ctx: CanvasRenderingContext2D,
  a: PlayerAppearance,
  hairDark: string,
  outline: string,
  sway: number
) {
  ctx.fillStyle = hairDark;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.6;

  switch (a.hairStyle) {
    case 'bob':
      ctx.beginPath();
      ctx.moveTo(-21, -66);
      ctx.quadraticCurveTo(-24, -46, -18, -42);
      ctx.lineTo(18, -42);
      ctx.quadraticCurveTo(24, -46, 21, -66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;

    case 'ponytail':
      // High flowing ponytail behind head
      ctx.beginPath();
      ctx.moveTo(-14, -71);
      ctx.quadraticCurveTo(-30 + sway * 0.6, -70, -28 + sway, -44);
      ctx.quadraticCurveTo(-21 + sway * 0.8, -36, -17 + sway * 0.3, -48);
      ctx.quadraticCurveTo(-18, -60, -10, -64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Scrunchie tie
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.ellipse(-15, -69, 4.4, 3.2, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'twintail':
      // Symmetrical bouncing twin tails
      ctx.beginPath();
      ctx.moveTo(-18, -64);
      ctx.quadraticCurveTo(-30 + sway * 0.5, -52, -25 + sway, -32);
      ctx.quadraticCurveTo(-18 + sway * 0.4, -36, -16, -56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, -64);
      ctx.quadraticCurveTo(30 + sway * 0.5, -52, 25 + sway, -32);
      ctx.quadraticCurveTo(18 + sway * 0.4, -36, 16, -56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tiny twin ribbons
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.arc(-18.5, -64, 3.2, 0, Math.PI * 2);
      ctx.arc(18.5, -64, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'wavy':
      ctx.beginPath();
      ctx.moveTo(-21, -68);
      ctx.bezierCurveTo(-27, -54, -22 + sway * 0.6, -40, -24 + sway, -28);
      ctx.quadraticCurveTo(-10 + sway * 0.5, -23, 0 + sway * 0.4, -26);
      ctx.quadraticCurveTo(12 + sway * 0.5, -22, 24 + sway, -28);
      ctx.bezierCurveTo(22 + sway * 0.6, -40, 27, -54, 21, -68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;

    case 'bun':
      ctx.beginPath();
      ctx.arc(-11, -83, 8.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.ellipse(-9, -76, 5.2, 2.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'fluffy':
      ctx.beginPath();
      ctx.arc(-16, -56, 8.5, 0, Math.PI * 2);
      ctx.arc(16, -56, 8.5, 0, Math.PI * 2);
      ctx.arc(-12, -48, 7.2, 0, Math.PI * 2);
      ctx.arc(12, -48, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'side_braid':
      // Back drape + thick woven side braid over shoulder
      ctx.beginPath();
      ctx.moveTo(-20, -64);
      ctx.lineTo(20, -64);
      ctx.quadraticCurveTo(22, -44, 15, -40);
      ctx.lineTo(-15, -40);
      ctx.quadraticCurveTo(-22, -44, -20, -64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Woven braid segments down front-right side
      ctx.fillStyle = a.hairColor;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(-14.5 + i * 1.1 + sway * 0.2, -48 + i * 6.5, 4.4, 3.8, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = a.neckColor;
      ctx.beginPath();
      ctx.arc(-10.5 + sway * 0.25, -24, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'wolf':
      // Feathered layered wolf tail locks flaring behind neck & jaw
      ctx.beginPath();
      ctx.moveTo(-20, -64);
      ctx.lineTo(-24 + sway * 0.35, -45);
      ctx.lineTo(-19 + sway * 0.5, -36);
      ctx.lineTo(-13 + sway * 0.3, -44);
      ctx.lineTo(-7 + sway * 0.45, -33);
      ctx.lineTo(0 + sway * 0.3, -41);
      ctx.lineTo(8 + sway * 0.45, -33);
      ctx.lineTo(14 + sway * 0.3, -44);
      ctx.lineTo(20 + sway * 0.5, -36);
      ctx.lineTo(24 + sway * 0.35, -45);
      ctx.lineTo(20, -64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;

    case 'two_block':
      // Tight tapered undercut sides behind ears
      ctx.fillStyle = shadeHex(a.hairColor, 0.08);
      ctx.beginPath();
      ctx.arc(0, -62, 18.9, Math.PI * 0.88, Math.PI * 2.12);
      ctx.fill();
      ctx.stroke();
      break;

    case 'buzz':
    case 'all_back':
      // Clean tight cropped nape
      ctx.beginPath();
      ctx.arc(0, -63, 18.8, Math.PI * 0.96, Math.PI * 2.04);
      ctx.fill();
      ctx.stroke();
      break;

    case 'mash':
      // Soft rounded mushroom nape hugging cheeks slightly
      ctx.beginPath();
      ctx.moveTo(-20.5, -66);
      ctx.quadraticCurveTo(-22, -52, -16, -48);
      ctx.lineTo(16, -48);
      ctx.quadraticCurveTo(22, -52, 20.5, -66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;

    case 'swept':
      // Neat layered collar edge
      ctx.beginPath();
      ctx.moveTo(-19.5, -64);
      ctx.lineTo(-19, -49);
      ctx.quadraticCurveTo(-12, -46, -6, -49);
      ctx.lineTo(16, -49);
      ctx.quadraticCurveTo(20, -53, 19.5, -64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;

    default:
      // short / parted / spiky have clean cropped nape behind ears
      ctx.beginPath();
      ctx.arc(0, -62, 19.8, Math.PI * 0.85, Math.PI * 2.15);
      ctx.fill();
      ctx.stroke();
      break;
  }
}

function drawFrontHair(
  ctx: CanvasRenderingContext2D,
  a: PlayerAppearance,
  hairLight: string,
  outline: string,
  sway: number
) {
  ctx.fillStyle = a.hairColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.6;

  // Base crown dome
  ctx.beginPath();
  ctx.arc(0, -3.5, 20.6, Math.PI * 0.94, Math.PI * 2.06);

  switch (a.hairStyle) {
    case 'bob':
      ctx.lineTo(20.5, 11);
      ctx.quadraticCurveTo(16, 13, 14, -1);
      ctx.quadraticCurveTo(7, -6, 1, -1.5);
      ctx.quadraticCurveTo(-6, -7, -14, -0.5);
      ctx.quadraticCurveTo(-16, 13, -20.5, 11);
      break;

    case 'short':
      ctx.lineTo(19, 3);
      ctx.quadraticCurveTo(13, -4, 7, -1);
      ctx.quadraticCurveTo(1, -8, -5, -1.5);
      ctx.quadraticCurveTo(-11, -5, -19, 3);
      break;

    case 'parted':
      ctx.lineTo(19.5, 5);
      ctx.quadraticCurveTo(15, -3, 6, -5.5);
      ctx.lineTo(1, -1.5);
      ctx.lineTo(-1, -11);
      ctx.lineTo(-3, -1.5);
      ctx.lineTo(-8, -5.5);
      ctx.quadraticCurveTo(-15, -3, -19.5, 5);
      break;

    case 'spiky':
      ctx.lineTo(22.5, -2);
      ctx.lineTo(18.5, 4);
      ctx.lineTo(12, -4);
      ctx.lineTo(7, 2);
      ctx.lineTo(0, -7);
      ctx.lineTo(-6, 1.5);
      ctx.lineTo(-13, -4);
      ctx.lineTo(-19, 4);
      ctx.lineTo(-22.5, -3);
      break;

    case 'fluffy':
      ctx.quadraticCurveTo(23, 5, 16, 8);
      ctx.quadraticCurveTo(11, -3, 5, -0.5);
      ctx.quadraticCurveTo(0, -6.5, -5, -0.5);
      ctx.quadraticCurveTo(-11, -3, -16, 8);
      ctx.quadraticCurveTo(-23, 5, -20.5, -3);
      break;

    case 'mash':
      // Smooth rounded trendy mushroom bangs hugging temples
      ctx.lineTo(20.6, 5.5);
      ctx.quadraticCurveTo(18.5, 9, 15.5, 4);
      ctx.quadraticCurveTo(12, 1.5, 7, 2.2);
      ctx.quadraticCurveTo(0, 3.6, -7, 2.0);
      ctx.quadraticCurveTo(-12, 1.5, -15.5, 4.2);
      ctx.quadraticCurveTo(-18.5, 9, -20.6, 5.5);
      break;

    case 'two_block':
      // Voluminous swept-top crown with crisp high-shaved temple undercut
      ctx.lineTo(18.6, -2);
      ctx.lineTo(15, -1);
      ctx.quadraticCurveTo(9, -6.5, 2, -2);
      ctx.quadraticCurveTo(-3, -7.5, -9, -1);
      ctx.quadraticCurveTo(-13, 3.5, -16.2, 2.5);
      ctx.lineTo(-18.6, -2);
      break;

    case 'wolf':
      // Sharp shaggy layered bangs + longer side locks framing jaw
      ctx.lineTo(21.5, 9);
      ctx.lineTo(16.8, 12.5);
      ctx.lineTo(14.5, -0.5);
      ctx.lineTo(9.5, 3.5);
      ctx.lineTo(5.5, -3.5);
      ctx.lineTo(0.5, 1.8);
      ctx.lineTo(-4.5, -4);
      ctx.lineTo(-9.5, 2.8);
      ctx.lineTo(-14.5, -0.5);
      ctx.lineTo(-16.8, 12.5);
      ctx.lineTo(-21.5, 9);
      break;

    case 'buzz':
      // Sporty ultra-short matte crew cut exposing forehead & ears cleanly
      ctx.beginPath();
      ctx.arc(0, -2.0, 19.2, Math.PI * 1.04, Math.PI * 1.96);
      ctx.lineTo(17.5, -4.5);
      ctx.quadraticCurveTo(10, -13.5, 0, -14.0);
      ctx.quadraticCurveTo(-10, -13.5, -17.5, -4.5);
      break;

    case 'all_back':
      // Sleek swept-back hair exposing forehead & crisp hairline
      ctx.lineTo(19.2, -1);
      ctx.quadraticCurveTo(15, -10.5, 9, -10.8);
      ctx.quadraticCurveTo(4, -8.5, 0, -12.6);
      ctx.quadraticCurveTo(-4, -8.5, -9, -10.8);
      ctx.quadraticCurveTo(-15, -10.5, -19.2, -1);
      break;

    case 'swept':
      // Dramatic asymmetrical diagonal bangs swept neatly across one side
      ctx.lineTo(20.2, 5.5);
      ctx.quadraticCurveTo(16.5, 7.5, 12.5, -2.5);
      ctx.quadraticCurveTo(5, 4.5, -6, 6.2);
      ctx.quadraticCurveTo(-14, 7.2, -17.5, 2.5);
      ctx.lineTo(-20.2, 4.5);
      break;

    case 'wavy':
    case 'side_braid':
    case 'ponytail':
    case 'twintail':
    case 'bun':
    default:
      ctx.lineTo(20, 6);
      ctx.quadraticCurveTo(16, 8, 13.5, -1.5);
      ctx.quadraticCurveTo(6.5, -7, 0.5, -1);
      ctx.quadraticCurveTo(-5, -7.5, -13, -1);
      ctx.quadraticCurveTo(-16, 8, -20, 6);
      break;
  }

  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle combed-back contour lines for all_back
  if (a.hairStyle === 'all_back') {
    ctx.strokeStyle = shadeHex(a.hairColor, -0.22);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-8, -11.5);
    ctx.quadraticCurveTo(-6, -18, -2, -21);
    ctx.moveTo(0, -12.6);
    ctx.quadraticCurveTo(1, -18.5, 2, -22);
    ctx.moveTo(8, -11.5);
    ctx.quadraticCurveTo(7, -18, 4, -21);
    ctx.stroke();
  }

  // Playful ahoge tuft on top for spiky/fluffy
  if (a.hairStyle === 'spiky' || a.hairStyle === 'fluffy') {
    ctx.fillStyle = a.hairColor;
    ctx.beginPath();
    ctx.moveTo(-2, -23.5);
    ctx.quadraticCurveTo(4 + sway * 0.25, -31.5, 8 + sway * 0.35, -26);
    ctx.quadraticCurveTo(3, -24, 1, -22.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Subtle buzz fade stipple (matte sporty texture instead of glossy halo)
  if (a.hairStyle === 'buzz') {
    ctx.fillStyle = hairLight;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.ellipse(0, -17, 10, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }

  // Soft matte crown highlight (relaxed illustrated tone instead of glossy angel ring)
  ctx.strokeStyle = hairLight;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -4.5, 14.5, Math.PI * 1.24, Math.PI * 1.52);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -4.5, 14.5, Math.PI * 1.68, Math.PI * 1.78);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCarriedItem(
  ctx: CanvasRenderingContext2D,
  visual: CarryVisualId,
  dir: number,
  carryBob: number,
  skinTone: string,
  sleeveColor: string,
  outline: string
) {
  ctx.save();
  ctx.translate(dir * 4, -30 + carryBob);

  // Slight horizontal drop shadow on torso
  ctx.fillStyle = 'rgba(24, 18, 13, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 8, 13, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  switch (visual) {
    case 'print_stack': {
      // Neatly strapped cream worksheet stack
      ctx.fillStyle = '#E6DFD3';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-12, -7, 24, 14, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(-10, -9, 20, 10);
      ctx.strokeRect(-10, -9, 20, 10);
      ctx.fillStyle = '#D4655A';
      ctx.fillRect(-2, -9, 4, 16);
      ctx.fillStyle = 'rgba(38,46,61,0.35)';
      ctx.fillRect(-8, -5, 5, 1.5);
      ctx.fillRect(4, -5, 5, 1.5);
      ctx.fillRect(-8, -2, 5, 1.5);
      break;
    }
    case 'firstaid_box': {
      // White medical case with crisp red cross & handle
      ctx.fillStyle = '#F7F2E7';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-12, -9, 24, 17, 3);
      ctx.fill();
      ctx.stroke();
      // Top handle
      ctx.strokeStyle = '#6B7280';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.lineTo(-4, -12.5);
      ctx.lineTo(4, -12.5);
      ctx.lineTo(4, -9);
      ctx.stroke();
      // Latch clasps
      ctx.fillStyle = '#9E7B5B';
      ctx.fillRect(-8, -9.5, 3, 3.2);
      ctx.fillRect(5, -9.5, 3, 3.2);
      // Red cross
      ctx.fillStyle = '#D4655A';
      ctx.fillRect(-2, -5.5, 4, 10);
      ctx.fillRect(-5, -2.5, 10, 4);
      break;
    }
    case 'broom_bucket': {
      // Wooden mop leaning behind the bucket
      ctx.save();
      ctx.rotate(-0.28);
      ctx.fillStyle = '#9E7B5B';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.3;
      ctx.fillRect(4, -24, 3.6, 26);
      ctx.strokeRect(4, -24, 3.6, 26);
      ctx.fillStyle = '#E6DFD3';
      ctx.beginPath();
      ctx.roundRect(1, -27, 9.5, 5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Blue water bucket
      ctx.fillStyle = '#5B82A6';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-11, -6);
      ctx.lineTo(10, -6);
      ctx.lineTo(8, 9);
      ctx.lineTo(-9, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Water sheen at rim
      ctx.fillStyle = '#8CC2E0';
      ctx.beginPath();
      ctx.ellipse(-0.5, -5.5, 9.2, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'box': {
      ctx.fillStyle = '#B79573';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-12, -10, 24, 18, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9E7B5B';
      ctx.fillRect(-12, -10, 24, 6);
      ctx.strokeRect(-12, -10, 24, 6);
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-3, -10, 6, 18);
      break;
    }
    case 'archive_box': {
      // File tabs peeking out of open top before tape band
      const tabCols = ['#5B82A6', '#D4655A', '#6BA38D', '#F5CE52'];
      tabCols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.1;
        ctx.fillRect(-10 + i * 5.2, -13, 4.6, 7);
        ctx.strokeRect(-10 + i * 5.2, -13, 4.6, 7);
      });
      // Cardboard banker's archive box
      ctx.fillStyle = '#C9A87C';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-13, -8, 26, 17, 2);
      ctx.fill();
      ctx.stroke();
      // White label card & horizontal packing tape
      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(-8, -3, 16, 7);
      ctx.fillStyle = '#73573E';
      ctx.fillRect(-6, -1, 12, 1.4);
      ctx.fillRect(-6, 1.6, 8, 1.4);
      ctx.fillStyle = 'rgba(245,206,82,0.85)';
      ctx.fillRect(-13, -8, 26, 3.2);
      break;
    }
    case 'mic_reel': {
      // Cable drum reel with orange flange & 2 microphones tucked on top
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D97B38';
      ctx.beginPath();
      ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E2D27';
      ctx.beginPath();
      ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
      ctx.fill();
      // 2 handheld mics peeking above the drum
      [-5, 5].forEach((mx) => {
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(mx - 1.5, -13, 3, 7);
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(mx, -13.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      break;
    }
    case 'swim_basket': {
      // Blue/yellow kickboards & pull buoy inside mesh poolside basket
      ctx.fillStyle = '#F5CE52';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.2;
      ctx.fillRect(-10, -13, 9, 8);
      ctx.strokeRect(-10, -13, 9, 8);
      ctx.fillStyle = '#5B82A6';
      ctx.fillRect(-1, -14, 9, 9);
      ctx.strokeRect(-1, -14, 9, 9);
      ctx.fillStyle = '#6BA38D';
      ctx.beginPath();
      ctx.arc(7, -10, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Ventilated white-cyan swim basket
      ctx.fillStyle = 'rgba(140, 194, 224, 0.8)';
      ctx.strokeStyle = '#262E3D';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-12.5, -5);
      ctx.lineTo(12.5, -5);
      ctx.lineTo(10, 9.5);
      ctx.lineTo(-10, 9.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(247,242,231,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-11, 2);
      ctx.lineTo(11, 2);
      ctx.stroke();
      break;
    }
    case 'instrument_case': {
      // Hardshell charcoal instrument case with brass latches & curved handle
      ctx.fillStyle = '#2B303A';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-14, -7.5, 28, 16, 4.5);
      ctx.fill();
      ctx.stroke();
      // Subtle molded rib
      ctx.strokeStyle = '#4B5563';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-11, 0.5);
      ctx.lineTo(11, 0.5);
      ctx.stroke();
      // Handle on top
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-5, -12, 10, 5.5, 2.2);
      ctx.stroke();
      // 3 brass latches
      ctx.fillStyle = '#F5CE52';
      [-8, 0, 8].forEach((lx) => {
        ctx.fillRect(lx - 1.6, -5.2, 3.2, 3.2);
      });
      break;
    }
    case 'film_case': {
      // Brushed aluminum light-tight film case with subtle diagonal sheen & orange badge
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-12.5, -8, 25, 16.5, 3.5);
      ctx.fill();
      ctx.stroke();
      // Dark lid rim
      ctx.fillStyle = '#64748B';
      ctx.fillRect(-12, -3.5, 24, 3);
      // Black/yellow film canisters peek tag
      ctx.fillStyle = '#1E2D27';
      ctx.fillRect(-7, 2, 14, 4.2);
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-6, 2.8, 5, 2.6);
      // Handle
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-4.5, -12, 9, 4.5, 2);
      ctx.stroke();
      break;
    }
    case 'art_crate': {
      // Wooden art supply crate with plaster bust silhouette & paint tubes peeking
      ctx.fillStyle = '#EFECE4';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(-5, -10.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D4655A';
      ctx.fillRect(2, -13, 3.2, 7.5);
      ctx.fillStyle = '#5B82A6';
      ctx.fillRect(6, -12, 3.2, 6.5);
      // Slatted pine crate
      ctx.fillStyle = '#B88D5E';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-13, -6, 26, 15.5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#7A5934';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-12, -0.5);
      ctx.lineTo(12, -0.5);
      ctx.moveTo(-12, 4.5);
      ctx.lineTo(12, 4.5);
      ctx.stroke();
      break;
    }
    case 'book_cart': {
      // Two-tier atrium return cart with colorful book spines
      const colors = ['#D4655A', '#5B82A6', '#6BA38D', '#F5CE52'];
      colors.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.fillRect(-10 + i * 5, -13.5, 4.2, 8);
      });
      ctx.fillStyle = '#94A3B8';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-13, -6, 26, 14, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.fillRect(-11.5, -1, 23, 2.2);
      // Wheels
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(-8, 9.5, 2.4, 0, Math.PI * 2);
      ctx.arc(8, 9.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'exam_bag': {
      // Kraft sealed exam envelope bag with crimson flap string & red seal
      ctx.fillStyle = '#C9A87C';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-12, -10, 24, 19, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B38E5F';
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(12, -10);
      ctx.lineTo(10, -2);
      ctx.lineTo(-10, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D4655A';
      ctx.beginPath();
      ctx.arc(0, -1, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6E2B25';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 2.3);
      ctx.lineTo(0, 6.5);
      ctx.stroke();
      break;
    }
    case 'ball_basket': {
      // Steel-mesh PE ball basket with basketball, volleyball, and soccer ball peeking out
      ctx.fillStyle = '#E08B3E';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-6, -8, 5.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F2E7';
      ctx.beginPath();
      ctx.arc(6, -8, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3B6DA6';
      ctx.fillRect(3.5, -9, 5, 1.8);
      ctx.fillStyle = '#F5F5F0';
      ctx.beginPath();
      ctx.arc(0, -10.5, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#262E3D';
      ctx.beginPath();
      ctx.arc(0, -10.5, 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Wire basket body
      ctx.fillStyle = 'rgba(75, 102, 128, 0.72)';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12.5, -6);
      ctx.lineTo(12.5, -6);
      ctx.lineTo(10, 9.5);
      ctx.lineTo(-10, 9.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(235, 243, 247, 0.65)';
      ctx.lineWidth = 1;
      for (let gx = -6; gx <= 6; gx += 6) {
        ctx.beginPath();
        ctx.moveTo(gx, -5.5);
        ctx.lineTo(gx * 0.8, 9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-11, 1.5);
      ctx.lineTo(11, 1.5);
      ctx.stroke();
      break;
    }
    case 'tray': {
      ctx.fillStyle = '#5B82A6';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-14, -4, 28, 10, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F2E7';
      ctx.beginPath();
      ctx.arc(-6, -5, 4.5, 0, Math.PI * 2);
      ctx.arc(5, -5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5CE52';
      ctx.beginPath();
      ctx.arc(-6, -5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'flask_rack': {
      ctx.fillStyle = '#73573E';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.fillRect(-12, -2, 24, 10);
      ctx.strokeRect(-12, -2, 24, 10);
      const colors = ['#6BA38D', '#F5CE52', '#5B82A6'];
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = '#EBF3F5';
        ctx.fillRect(i * 7 - 2.5, -11, 5, 11);
        ctx.fillStyle = colors[i + 1];
        ctx.fillRect(i * 7 - 2, -6, 4, 6);
        ctx.strokeRect(i * 7 - 2.5, -11, 5, 11);
      }
      break;
    }
    case 'reagent_case': {
      // Silver aluminum transport case with dark latches, hazard stripe & visible colored vials
      ctx.fillStyle = '#C8D0D6';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-13, -10, 26, 18, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2A343D';
      ctx.fillRect(-10, -7, 20, 6);
      const vColors = ['#5B82A6', '#F5CE52', '#D4655A', '#6BA38D'];
      vColors.forEach((vc, idx) => {
        ctx.fillStyle = vc;
        ctx.fillRect(-8 + idx * 4.5, -6, 3, 4.5);
      });
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-12, 2, 24, 2.4);
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(-9, 4.5, 4, 3);
      ctx.fillRect(5, 4.5, 4, 3);
      break;
    }
    case 'book_bundle': {
      const cols = ['#5B82A6', '#D4655A', '#6BA38D'];
      cols.forEach((c, idx) => {
        ctx.fillStyle = c;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.3;
        ctx.fillRect(-11, -9 + idx * 5.2, 22, 5);
        ctx.strokeRect(-11, -9 + idx * 5.2, 22, 5);
        ctx.fillStyle = '#F7F2E7';
        ctx.fillRect(7, -8 + idx * 5.2, 3, 3);
      });
      break;
    }
    case 'paint_kit': {
      ctx.fillStyle = '#E6DFD3';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-12, -8, 24, 15, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D4655A';
      ctx.fillRect(-9, -4, 4, 7);
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-3, -4, 4, 7);
      ctx.fillStyle = '#5B82A6';
      ctx.fillRect(3, -4, 4, 7);
      break;
    }
    case 'lantern': {
      ctx.fillStyle = '#F5CE52';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-6, -10, 12, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5CC';
      ctx.beginPath();
      ctx.arc(0, -2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4B433C';
      ctx.fillRect(-7, -11, 14, 3);
      ctx.fillRect(-7, 4, 14, 3);
      break;
    }
    case 'clipboard': {
      ctx.fillStyle = '#9E7B5B';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-9, -11, 18, 20, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F2E7';
      ctx.fillRect(-7, -8, 14, 15);
      ctx.fillStyle = '#5B6470';
      ctx.fillRect(-4, -12, 8, 4);
      break;
    }
  }

  // Both forearms hugging the carried parcel sides
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.fillStyle = sleeveColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(side === -1 ? -16 : 9, -8, 7, 13, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = skinTone;
    ctx.beginPath();
    ctx.arc(side * 12, 1.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

