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

  // Personal color ring on floor
  if (showRing) {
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

  // Soft contact shadow
  if (showShadow) {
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

  // ── 1. BACK HAIR (flows behind shoulders & torso) ──
  ctx.save();
  ctx.scale(dir, 1);
  drawBackHair(ctx, a, hairDark, outline, hairSway);
  ctx.restore();

  // ── 2. LEGS, SOCKS & LOAFERS ──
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

  // ── 3. BOTTOMS (Pleated Skirt or Tailored Slacks) ──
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
  ctx.restore(); // end body bob/tilt transform

  // ── 8. OVERHEAD NAME TAG & SPEECH BUBBLE ──
  if (nameLabel) {
    ctx.font = 'bold 11.5px sans-serif';
    const label = isHost ? `★ ${nameLabel}` : nameLabel;
    const tw = ctx.measureText(label).width;
    const tagY = -102 - bob * 0.35;
    ctx.fillStyle = isLocal ? 'rgba(22, 28, 40, 0.90)' : 'rgba(22, 28, 40, 0.72)';
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 7, tagY - 9.5, tw + 14, 19, 5);
    ctx.fill();
    ctx.fillStyle = isLocal ? PALETTE.chalkYellow : PALETTE.chalkWhite;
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

