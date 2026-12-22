import * as THREE from 'three';
import { CarryVisualId, PlayerAppearance } from './types';

export interface StudentRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  hairTailGroup: THREE.Group | null;
  carryAnchor: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ring: THREE.Mesh;
  shadow: THREE.Mesh;
  materials: THREE.Material[];
  carryingVisualId: CarryVisualId | null;
  setBlink: (closed: boolean) => void;
  setGhost: (ghost: boolean) => void;
  setCarrying: (id: CarryVisualId | null) => void;
  dispose: () => void;
}

/**
 * Friendly, approachable stylized Japanese high school student (~1.58m tall, ~3.8 head tall).
 * Uses solid closed geometries with simple embedded black-dot eyes (黒丸の目), gentle matte shading,
 * cozy hair strictly clear of the eyes, and clean non-clipping uniform layers.
 */
export function buildStudentCharacter(
  appearance: PlayerAppearance,
  shadowTex: THREE.Texture
): StudentRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const materials: THREE.Material[] = [];
  const makeMat = (params: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({
      roughness: 0.84,
      metalness: 0.02,
      ...params,
    });
    materials.push(m);
    return m;
  };

  const accentColor = new THREE.Color(appearance.color);
  const isSkirtStyle = appearance.hairStyle === 'bob' || appearance.hairStyle === 'ponytail';

  // Soft warm matte materials — zero glossy uncanny look, zero dark muddy shadow under chin
  const skinMat = makeMat({
    color: 0xf7dac3,
    emissive: 0xffd2b3,
    emissiveIntensity: 0.16,
    roughness: 0.86,
    metalness: 0.0,
  });
  const uniformMat = makeMat({
    color: appearance.useCardigan ? 0x6b5d52 : 0x2f3b4d,
    roughness: 0.86,
  });
  const uniformDarkMat = makeMat({
    color: appearance.useCardigan ? 0x574b42 : 0x232d3b,
    roughness: 0.88,
  });
  const shirtMat = makeMat({ color: 0xf6f3ec, roughness: 0.88 });
  const bottomMat = makeMat({ color: 0x3b4454, roughness: 0.88 });
  const sockMat = makeMat({ color: isSkirtStyle ? 0x2d333f : 0xf1eee7, roughness: 0.88 });
  const shoeMat = makeMat({ color: 0x453026, roughness: 0.56, metalness: 0.06 });
  const soleMat = makeMat({ color: 0x25201e, roughness: 0.8 });
  const eyeMat = makeMat({ color: 0x1b191d, roughness: 0.36, metalness: 0.04 });
  const cheekMat = makeMat({
    color: 0xe69f96,
    emissive: 0xe69f96,
    emissiveIntensity: 0.12,
    roughness: 0.9,
  });
  const hairMat = makeMat({
    color: new THREE.Color(appearance.hairColor),
    roughness: 0.68,
    metalness: 0.04,
  });
  const accentMat = makeMat({ color: accentColor, roughness: 0.6 });
  const goldMat = makeMat({ color: 0xd8b870, roughness: 0.35, metalness: 0.65 });

  // Ground contact shadow + personal-color foot ring
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  materials.push(shadowMat);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 22), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.014;
  root.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(ringMat);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.31, 0.37, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.022;
  root.add(ring);

  // ---------- Simple Solid Articulated Legs (hip y = 0.60, floor flush y = 0.00) ----------
  const makeLeg = (xOff: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.6, 0);

    const thighMat = isSkirtStyle ? skinMat : bottomMat;
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.28, 14), thighMat);
    thigh.position.y = -0.14;
    thigh.castShadow = true;
    hip.add(thigh);

    // Knee group with solid sphere joint so bending never reveals hollow gaps
    const knee = new THREE.Group();
    knee.position.set(0, -0.26, 0);
    hip.add(knee);

    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), isSkirtStyle ? skinMat : bottomMat);
    knee.add(kneeBall);

    if (isSkirtStyle) {
      const upperCalf = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.08, 12), skinMat);
      upperCalf.position.y = -0.04;
      knee.add(upperCalf);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.044, 0.19, 12), sockMat);
      sock.position.y = -0.175;
      sock.castShadow = true;
      knee.add(sock);
    } else {
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.24, 12), bottomMat);
      shin.position.y = -0.12;
      shin.castShadow = true;
      knee.add(shin);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.04, 12), sockMat);
      sock.position.y = -0.255;
      knee.add(sock);
    }

    // Cozy rounded loafer sitting strictly flush on y = 0 (bottom at -0.34 inside knee)
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.024, 0.195), soleMat);
    sole.position.set(0, -0.328, 0.036);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.068, 0.18), shoeMat);
    shoe.position.set(0, -0.292, 0.03);
    shoe.castShadow = true;
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.049, 12, 10), shoeMat);
    toe.scale.set(0.98, 0.72, 1.15);
    toe.position.set(0, -0.294, 0.112);
    knee.add(sole, shoe, toe);

    return { hip, knee };
  };

  const leftLeg = makeLeg(-0.088);
  const rightLeg = makeLeg(0.088);
  bodyGroup.add(leftLeg.hip, rightLeg.hip);

  // ---------- Hips: Simple Solid Skirt or Rounded Slacks Pelvis ----------
  if (isSkirtStyle) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.235, 0.25, 20), bottomMat);
    skirt.position.set(0, 0.56, 0);
    skirt.castShadow = true;
    bodyGroup.add(skirt);
    // Subtle decorative skirt hem band so silhouette looks crisp & cute
    const hemBand = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.238, 0.024, 20), uniformDarkMat);
    hemBand.position.set(0, 0.448, 0);
    bodyGroup.add(hemBand);
  } else {
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.156, 0.16, 18), bottomMat);
    pelvis.scale.set(1.04, 1, 0.78);
    pelvis.position.set(0, 0.62, 0);
    pelvis.castShadow = true;
    bodyGroup.add(pelvis);
  }

  // ---------- Simple Solid Blazer / Cardigan Torso ----------
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.166, 0.39, 22), uniformMat);
  torso.scale.set(1.05, 1, 0.78);
  torso.position.set(0, 0.835, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Smooth rounded shoulder top cap
  const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 14), uniformMat);
  shoulderCap.scale.set(1.06, 0.42, 0.78);
  shoulderCap.position.set(0, 1.02, 0);
  shoulderCap.castShadow = true;
  bodyGroup.add(shoulderCap);

  // Crisp flat white shirt collar ring + clean tiny flat shirt V
  const collarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.102, 0.05, 18), shirtMat);
  collarRing.position.set(0, 1.065, 0);
  bodyGroup.add(collarRing);

  const shirtVShape = new THREE.Shape();
  shirtVShape.moveTo(-0.068, 0.075);
  shirtVShape.lineTo(0.068, 0.075);
  shirtVShape.lineTo(0, -0.075);
  shirtVShape.closePath();
  const shirtVGeo = new THREE.ExtrudeGeometry(shirtVShape, { depth: 0.012, bevelEnabled: false });
  shirtVGeo.center();
  const shirtV = new THREE.Mesh(shirtVGeo, shirtMat);
  shirtV.position.set(0, 0.99, 0.138);
  shirtV.rotation.x = -0.04;
  bodyGroup.add(shirtV);

  // Subtle gold buttons & pocket mark (flush on front z=0.142)
  for (const by of [0.80, 0.72]) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 10), goldMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, by, 0.136);
    bodyGroup.add(btn);
  }
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.016, 0.012), uniformDarkMat);
  pocket.position.set(0.095, 0.935, 0.132);
  bodyGroup.add(pocket);

  // Personal-color ribbon (skirt style) or necktie (slacks style) sitting strictly flush on chest
  if (isSkirtStyle) {
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), accentMat);
    knot.scale.set(1, 0.85, 0.65);
    knot.position.set(0, 1.0, 0.148);
    const wingGeo = new THREE.BoxGeometry(0.056, 0.032, 0.012);
    const wL = new THREE.Mesh(wingGeo, accentMat);
    wL.position.set(-0.034, 1.002, 0.146);
    wL.rotation.z = 0.22;
    const wR = new THREE.Mesh(wingGeo, accentMat);
    wR.position.set(0.034, 1.002, 0.146);
    wR.rotation.z = -0.22;
    const tailGeo = new THREE.BoxGeometry(0.022, 0.072, 0.01);
    const tL = new THREE.Mesh(tailGeo, accentMat);
    tL.position.set(-0.016, 0.958, 0.146);
    tL.rotation.z = -0.18;
    const tR = new THREE.Mesh(tailGeo, accentMat);
    tR.position.set(0.016, 0.958, 0.146);
    tR.rotation.z = 0.18;
    bodyGroup.add(knot, wL, wR, tL, tR);
  } else {
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.014), accentMat);
    knot.position.set(0, 0.998, 0.148);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.115, 0.011), accentMat);
    blade.position.set(0, 0.93, 0.146);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.032, 4), accentMat);
    tip.scale.set(1, 1, 0.44);
    tip.rotation.x = Math.PI;
    tip.rotation.y = Math.PI / 4;
    tip.position.set(0, 0.858, 0.146);
    bodyGroup.add(knot, blade, tip);
  }

  // ---------- Simple Solid Rounded Arms (tucked seamlessly into shoulder cap) ----------
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.178, 0.975, 0);
    shoulder.rotation.z = side * -0.10;

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), uniformMat);
    shoulder.add(cap);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.19, 12), uniformMat);
    upper.position.y = -0.095;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.18, 0);
    shoulder.add(elbow);

    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.049, 10, 8), uniformMat);
    elbow.add(elbowBall);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.044, 0.16, 12), uniformMat);
    forearm.position.y = -0.08;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), skinMat);
    hand.position.y = -0.18;
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm.shoulder, rightArm.shoulder);

  // ---------- Friendly Round Head & Classic Black-Dot Eyes (黒丸の目) ----------
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.09, 0);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.08, 14), skinMat);
  neck.position.set(0, 0.02, 0);
  headGroup.add(neck);

  const HEAD_R = 0.225;
  const HEAD_CY = 0.255;
  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 28, 22), skinMat);
  head.position.set(0, HEAD_CY, 0);
  head.castShadow = true;
  headGroup.add(head);

  // Cute embedded solid black-dot eyes (half-embedded inside head -> zero floating, zero Z-fighting!)
  const eyeGroup = new THREE.Group();
  eyeGroup.position.set(0, HEAD_CY - 0.008, 0);
  headGroup.add(eyeGroup);

  const eyeGeo = new THREE.SphereGeometry(0.026, 14, 12);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.scale.set(0.9, 1.08, 0.56);
  eyeL.position.set(-0.072, 0, 0.212);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.scale.set(0.9, 1.08, 0.56);
  eyeR.position.set(0.072, 0, 0.212);
  eyeGroup.add(eyeL, eyeR);

  // Soft tiny rosy cheeks embedded cleanly into cheeks
  const cheekGeo = new THREE.SphereGeometry(0.028, 12, 8);
  const cheekL = new THREE.Mesh(cheekGeo, cheekMat);
  cheekL.scale.set(1.18, 0.62, 0.28);
  cheekL.position.set(-0.122, HEAD_CY - 0.048, 0.184);
  cheekL.rotation.y = -0.58;
  const cheekR = new THREE.Mesh(cheekGeo, cheekMat);
  cheekR.scale.set(1.18, 0.62, 0.28);
  cheekR.position.set(0.122, HEAD_CY - 0.048, 0.184);
  cheekR.rotation.y = 0.58;
  headGroup.add(cheekL, cheekR);

  // ---------- Clean Solid Hair (Strictly clear of the black-dot eyes!) ----------
  // 1) Rounded dome cap sitting cleanly above eyes (front edge >= HEAD_CY + 0.062)
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.242, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairMat
  );
  hairCap.scale.set(1.01, 1.02, 1.02);
  hairCap.position.set(0, HEAD_CY + 0.015, -0.01);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // 2) Full back hair shell (phi ∈ [0.95π, 2.05π] => strictly behind face plane)
  const backHair = new THREE.Mesh(
    new THREE.SphereGeometry(
      0.244,
      24,
      16,
      Math.PI * 0.95,
      Math.PI * 1.1,
      Math.PI * 0.2,
      Math.PI * 0.58
    ),
    hairMat
  );
  backHair.position.set(0, HEAD_CY + 0.002, -0.014);
  backHair.castShadow = true;
  headGroup.add(backHair);

  // 3) Soft side-hair tufts framing cheeks (well outside eyes at x = ±0.205)
  const sideGeo = new THREE.CapsuleGeometry(0.036, appearance.hairStyle === 'bob' ? 0.17 : 0.09, 6, 10);
  const sideL = new THREE.Mesh(sideGeo, hairMat);
  sideL.position.set(-0.206, HEAD_CY - (appearance.hairStyle === 'bob' ? 0.055 : 0.01), 0.025);
  sideL.rotation.z = appearance.hairStyle === 'bob' ? -0.14 : -0.08;
  const sideR = new THREE.Mesh(sideGeo, hairMat);
  sideR.position.set(0.206, HEAD_CY - (appearance.hairStyle === 'bob' ? 0.055 : 0.01), 0.025);
  sideR.rotation.z = appearance.hairStyle === 'bob' ? 0.14 : 0.08;
  headGroup.add(sideL, sideR);

  // 4) Smooth continuous curved forehead fringe tucked cleanly above the black-dot eyes
  if (appearance.hairStyle === 'center') {
    const sideArcGeo = new THREE.SphereGeometry(0.236, 20, 12, Math.PI * 0.12, Math.PI * 0.34, Math.PI * 0.26, Math.PI * 0.16);
    const fL = new THREE.Mesh(sideArcGeo, hairMat);
    fL.position.set(-0.008, HEAD_CY + 0.016, 0.008);
    fL.rotation.z = 0.06;
    const fR = new THREE.Mesh(
      new THREE.SphereGeometry(0.236, 20, 12, Math.PI * 0.54, Math.PI * 0.34, Math.PI * 0.26, Math.PI * 0.16),
      hairMat
    );
    fR.position.set(0.008, HEAD_CY + 0.016, 0.008);
    fR.rotation.z = -0.06;
    headGroup.add(fL, fR);
  } else {
    const fringe = new THREE.Mesh(
      new THREE.SphereGeometry(0.238, 28, 12, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.23, Math.PI * 0.18),
      hairMat
    );
    fringe.position.set(0, HEAD_CY + 0.02, 0.006);
    headGroup.add(fringe);
  }

  let hairTailGroup: THREE.Group | null = null;
  if (appearance.hairStyle === 'bob') {
    const bobBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.225, 0.242, 0.21, 20, 1, false, Math.PI * 0.5, Math.PI * 1.0),
      hairMat
    );
    bobBack.position.set(0, HEAD_CY - 0.088, -0.025);
    bobBack.castShadow = true;
    headGroup.add(bobBack);
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.018, 0.018), accentMat);
    pin.position.set(0.142, HEAD_CY + 0.125, 0.155);
    pin.rotation.set(-0.2, 0.58, -0.26);
    headGroup.add(pin);
  } else if (appearance.hairStyle === 'ponytail') {
    const scrunchie = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.016, 8, 16), accentMat);
    scrunchie.position.set(0, HEAD_CY + 0.088, -0.238);
    scrunchie.rotation.x = 0.45;
    headGroup.add(scrunchie);

    hairTailGroup = new THREE.Group();
    hairTailGroup.position.set(0, HEAD_CY + 0.08, -0.248);
    const tailUpper = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), hairMat);
    tailUpper.scale.set(0.95, 1.38, 0.95);
    tailUpper.position.set(0, -0.05, -0.045);
    tailUpper.rotation.x = 0.4;
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.064, 0.23, 12), hairMat);
    tailTip.position.set(0, -0.18, -0.075);
    tailTip.rotation.x = Math.PI + 0.22;
    hairTailGroup.add(tailUpper, tailTip);
    headGroup.add(hairTailGroup);
  }

  // Optional cute round glasses placed clearly in front of the black-dot eyes
  if (appearance.hasGlasses || appearance.hairStyle === 'glasses_short') {
    const frameMat = makeMat({ color: 0x3b3532, roughness: 0.35, metalness: 0.55 });
    const gL = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0055, 8, 20), frameMat);
    gL.position.set(-0.072, HEAD_CY - 0.008, 0.232);
    const gR = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0055, 8, 20), frameMat);
    gR.position.set(0.072, HEAD_CY - 0.008, 0.232);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.008), frameMat);
    bridge.position.set(0, HEAD_CY - 0.002, 0.234);
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.007, 0.16), frameMat);
    templeL.position.set(-0.122, HEAD_CY - 0.002, 0.15);
    templeL.rotation.y = 0.12;
    const templeR = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.007, 0.16), frameMat);
    templeR.position.set(0.122, HEAD_CY - 0.002, 0.15);
    templeR.rotation.y = -0.12;
    headGroup.add(gL, gR, bridge, templeL, templeR);
  }

  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.78, 0.34);
  bodyGroup.add(carryAnchor);

  let currentCarryId: CarryVisualId | null = null;
  let currentCarryGroup: THREE.Group | null = null;

  const disposeObjectTree = (grp: THREE.Group) => {
    const mats = new Set<THREE.Material>();
    grp.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => mats.add(m));
        } else if (mesh.material) {
          mats.add(mesh.material);
        }
      }
    });
    mats.forEach((m) => m.dispose());
  };

  const setCarrying = (id: CarryVisualId | null) => {
    if (id === currentCarryId) return;
    if (currentCarryGroup) {
      carryAnchor.remove(currentCarryGroup);
      disposeObjectTree(currentCarryGroup);
      currentCarryGroup = null;
    }
    currentCarryId = id;
    if (id) {
      const prop = buildCarryPropMesh(id);
      carryAnchor.add(prop);
      currentCarryGroup = prop;
    }
  };

  const setBlink = (closed: boolean) => {
    eyeGroup.scale.y = closed ? 0.14 : 1.0;
  };

  const setGhost = (ghost: boolean) => {
    for (const m of materials) {
      if (m === shadowMat || m === ringMat) continue;
      m.transparent = ghost;
      m.opacity = ghost ? 0.36 : 1.0;
      m.depthWrite = !ghost;
    }
    ring.visible = !ghost;
    shadow.visible = !ghost;
  };

  const rig: StudentRig = {
    root,
    bodyGroup,
    headGroup,
    hairTailGroup,
    carryAnchor,
    armL: leftArm.shoulder,
    armR: rightArm.shoulder,
    elbowL: leftArm.elbow,
    elbowR: rightArm.elbow,
    legL: leftLeg.hip,
    legR: rightLeg.hip,
    kneeL: leftLeg.knee,
    kneeR: rightLeg.knee,
    ring,
    shadow,
    materials,
    get carryingVisualId() {
      return currentCarryId;
    },
    setBlink,
    setGhost,
    setCarrying,
    dispose() {
      setCarrying(null);
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      materials.forEach((m) => m.dispose());
    },
  };
  return rig;
}

/**
 * 12 distinct multi-part procedural 3D carry prop meshes held in front of student's hands.
 * Origin sits roughly at the center of grip so it aligns naturally with carryAnchor (0, 0.78, 0.34).
 */
export function buildCarryPropMesh(visualId: CarryVisualId): THREE.Group {
  const g = new THREE.Group();
  const mk = (color: number, roughness = 0.65, metalness = 0.05) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  switch (visualId) {
    case 'prints': {
      // Stacked print bundles + kraft wrapper + yellow masking tape strips
      const paper = mk(0xf6f3eb, 0.92);
      const band = mk(0xc49f6e, 0.85);
      const tape = mk(0xe8c456, 0.55);
      for (let i = 0; i < 3; i++) {
        const ream = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.24), paper);
        ream.position.set(i === 1 ? 0.015 : -0.01, -0.055 + i * 0.068, 0);
        ream.rotation.y = (i - 1) * 0.06;
        ream.castShadow = true;
        g.add(ream);
      }
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.09, 0.09), band);
      wrap.position.set(0, 0.01, 0);
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.21, 0.245), tape);
      t1.position.set(-0.08, 0.01, 0);
      const t2 = t1.clone();
      t2.position.x = 0.08;
      g.add(wrap, t1, t2);
      break;
    }
    case 'balls': {
      // Green PE wire basket holding basketball, volleyball & soccer ball
      const basketMat = mk(0x3f7c66, 0.6, 0.2);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.28), basketMat);
      base.position.y = -0.09;
      g.add(base);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.016, 6, 4), basketMat);
      rim.rotation.set(Math.PI / 2, 0, Math.PI / 4);
      rim.scale.set(1.22, 0.96, 1);
      rim.position.y = 0.07;
      g.add(rim);
      const postGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6);
      for (const [px, pz] of [[-0.16, -0.12], [0.16, -0.12], [-0.16, 0.12], [0.16, 0.12]]) {
        const post = new THREE.Mesh(postGeo, basketMat);
        post.position.set(px, -0.01, pz);
        g.add(post);
      }
      const bball = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), mk(0xd4713b, 0.72));
      bball.position.set(-0.08, 0.02, -0.01);
      const vball = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), mk(0xf4f1e6, 0.65));
      vball.position.set(0.09, 0.025, 0.02);
      const sball = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mk(0x3c434d, 0.65));
      sball.position.set(0.01, 0.1, -0.02);
      g.add(bball, vball, sball);
      break;
    }
    case 'books': {
      // Cardboard crate with colorful upright/stacked library books
      const boxMat = mk(0xb89268, 0.88);
      const crateBottom = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.26), boxMat);
      crateBottom.position.y = -0.04;
      crateBottom.castShadow = true;
      g.add(crateBottom);
      const colors = [0x9e3b38, 0x3b5878, 0x3f7c66, 0xd4a44a, 0x6b5278];
      colors.forEach((col, i) => {
        const h = 0.2 + (i % 3) * 0.032;
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.052, h, 0.2), mk(col, 0.74));
        bk.position.set(-0.12 + i * 0.06, 0.05 + h * 0.28, 0);
        bk.rotation.z = (i - 2) * 0.04;
        g.add(bk);
      });
      break;
    }
    case 'instrument': {
      // Dark wooden instrument hard case with brass latches & curved handle
      const caseMat = mk(0x3a2b25, 0.52, 0.15);
      const brass = mk(0xd8b865, 0.32, 0.72);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.14), caseMat);
      body.position.y = -0.01;
      body.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.022, 0.148), brass);
      trim.position.y = 0.02;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 14, Math.PI), mk(0x1f1918, 0.5));
      handle.position.set(0, 0.1, 0);
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.02), brass);
      l1.position.set(-0.14, 0.02, 0.075);
      const l2 = l1.clone();
      l2.position.x = 0.14;
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 12), brass);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0, -0.03, 0.074);
      g.add(body, trim, handle, l1, l2, badge);
      break;
    }
    case 'reagents': {
      // Lab caddy with foam block & 4 glowing pastel glass flasks
      const caddyMat = mk(0x6e8599, 0.55, 0.25);
      const foam = mk(0xe8e4dc, 0.94);
      const caddy = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.24), caddyMat);
      caddy.position.y = -0.06;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.05, 0.21), foam);
      pad.position.y = -0.005;
      g.add(caddy, pad);
      const liquids = [0x5bc0d4, 0xd4655a, 0xf5ce52, 0x6ba38d];
      liquids.forEach((col, i) => {
        const x = -0.105 + i * 0.07;
        const tube = new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.028, 0.17, 10),
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 0.22,
            roughness: 0.2,
            metalness: 0.08,
            transparent: true,
            opacity: 0.88,
          })
        );
        tube.position.set(x, 0.08, 0);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.028, 10), mk(0x2e343d, 0.6));
        cap.position.set(x, 0.175, 0);
        g.add(tube, cap);
      });
      break;
    }
    case 'tray': {
      // Wooden tea tray with two teacups, cake plate & folded napkin
      const trayMat = mk(0x8a6445, 0.62);
      const ceramic = mk(0xf5f2eb, 0.35);
      const tea = mk(0x6b915e, 0.28);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.28), trayMat);
      base.position.y = -0.03;
      base.castShadow = true;
      const rimN = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.02), trayMat);
      rimN.position.set(0, -0.01, -0.13);
      const rimS = rimN.clone();
      rimS.position.z = 0.13;
      const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.28), trayMat);
      rimW.position.set(-0.2, -0.01, 0);
      const rimE = rimW.clone();
      rimE.position.x = 0.2;
      g.add(base, rimN, rimS, rimW, rimE);
      for (const cx of [-0.11, 0.11]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.075, 12), ceramic);
        cup.position.set(cx, 0.015, -0.04);
        const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 10), tea);
        liq.position.set(cx, 0.048, -0.04);
        g.add(cup, liq);
      }
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.055, 0.018, 14), ceramic);
      plate.position.set(0, -0.008, 0.055);
      const napkin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.09), mk(0xd4655a, 0.85));
      napkin.position.set(0, -0.01, -0.06);
      napkin.rotation.y = 0.35;
      g.add(plate, napkin);
      break;
    }
    case 'artset': {
      // Art supply box + palette + paint tubes + miniature plaster bust
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.25), mk(0xc4b8a4, 0.8));
      box.position.y = -0.04;
      box.castShadow = true;
      const palette = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.016, 12), mk(0xd4b080, 0.72));
      palette.scale.set(1.15, 1, 0.82);
      palette.position.set(-0.07, 0.04, 0.03);
      palette.rotation.y = 0.3;
      const bustBase = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.08, 10), mk(0xf0eee8, 0.86));
      bustBase.position.set(0.1, 0.07, -0.02);
      const bustHead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mk(0xf0eee8, 0.86));
      bustHead.scale.set(0.85, 1.15, 0.9);
      bustHead.position.set(0.1, 0.145, -0.02);
      g.add(box, palette, bustBase, bustHead);
      const cols = [0xd4655a, 0x5b82a6, 0xf5ce52];
      cols.forEach((c, i) => {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.085, 8), mk(c, 0.4));
        tube.rotation.z = Math.PI / 2;
        tube.position.set(-0.08, 0.058, -0.06 + i * 0.034);
        g.add(tube);
      });
      break;
    }
    case 'micreel': {
      // Broadcast orange/slate cable reel drum + coiled black cable + 2 wireless mics
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.22), mk(0x303642, 0.5, 0.4));
      frame.position.y = -0.1;
      const flangeL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.022, 16), mk(0xd4655a, 0.45));
      flangeL.rotation.z = Math.PI / 2;
      flangeL.position.set(-0.08, 0.04, 0);
      const flangeR = flangeL.clone();
      flangeR.position.x = 0.08;
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.135, 16), mk(0x1f2228, 0.78));
      coil.rotation.z = Math.PI / 2;
      coil.position.set(0, 0.04, 0);
      const crank = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.025), mk(0xf5ce52, 0.45));
      crank.position.set(0.105, 0.075, 0.055);
      const mic1 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.14, 8), mk(0x4c5460, 0.4, 0.6));
      mic1.position.set(-0.125, 0.08, -0.04);
      const micTop = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mk(0x282d36, 0.7, 0.5));
      micTop.position.set(-0.125, 0.155, -0.04);
      g.add(frame, flangeL, flangeR, coil, crank, mic1, micTop);
      break;
    }
    case 'firstaid': {
      // Classic white metal medical kit with red cross emblem & chrome handle
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.22), mk(0xf2efe9, 0.42, 0.2));
      body.position.y = -0.01;
      body.castShadow = true;
      const crossMat = mk(0xc94238, 0.45);
      const cH = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.012), crossMat);
      cH.position.set(0, -0.005, 0.112);
      const cV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.012), crossMat);
      cV.position.set(0, -0.005, 0.112);
      const cHBack = cH.clone();
      cHBack.position.z = -0.112;
      const cVBack = cV.clone();
      cVBack.position.z = -0.112;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 14, Math.PI), mk(0x8c96a0, 0.3, 0.75));
      handle.position.set(0, 0.09, 0);
      g.add(body, cH, cV, cHBack, cVBack, handle);
      break;
    }
    case 'mop': {
      // Blue rectangular school mop bucket + water surface + angled wooden mop stick
      const bucketMat = mk(0x3f759e, 0.48);
      const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.24), bucketMat);
      bucket.position.y = -0.03;
      bucket.castShadow = true;
      const water = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.2), mk(0x7cc4db, 0.18, 0.12));
      water.rotation.x = -Math.PI / 2;
      water.position.y = 0.082;
      const wringer = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.23), mk(0xf5ce52, 0.55));
      wringer.position.set(0.1, 0.09, 0);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.74, 8), mk(0xc29864, 0.7));
      stick.position.set(-0.08, 0.24, 0.02);
      stick.rotation.z = 0.26;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.11), mk(0xeae5d8, 0.92));
      head.position.set(-0.02, -0.01, 0.02);
      g.add(bucket, water, wringer, stick, head);
      break;
    }
    case 'flyers': {
      // Corrugated box taped crosswise with colorful peeking flyer edges
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.26), mk(0xc29666, 0.85));
      box.position.y = -0.01;
      box.castShadow = true;
      const tapeMat = mk(0xe8d9a0, 0.52);
      const tX = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.035, 0.045), tapeMat);
      tX.position.set(0, 0.095, 0);
      const tZ = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.265), tapeMat);
      tZ.position.set(0, 0.095, 0);
      const flyerA = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.016, 0.14), mk(0xd4655a, 0.72));
      flyerA.position.set(-0.05, 0.11, -0.02);
      flyerA.rotation.y = 0.22;
      const flyerB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.12), mk(0x6ba38d, 0.72));
      flyerB.position.set(0.06, 0.116, 0.03);
      flyerB.rotation.y = -0.18;
      g.add(box, tX, tZ, flyerA, flyerB);
      break;
    }
    case 'exams': {
      // Sealed cream security exam bag with red strap, wax seal & brass lock clasp
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.11), mk(0xefe8d6, 0.76));
      bag.position.y = 0.0;
      bag.castShadow = true;
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.385, 0.09, 0.116), mk(0xd9ceb4, 0.78));
      flap.position.set(0, 0.09, 0.002);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.27, 0.122), mk(0xb84036, 0.55));
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.055, 0.03), mk(0xd8b865, 0.3, 0.75));
      lock.position.set(0, 0.03, 0.068);
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.015, 14), mk(0xc93b32, 0.42));
      seal.rotation.x = Math.PI / 2;
      seal.position.set(0.1, 0.065, 0.062);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 6, 12, Math.PI), mk(0x8a6d4b, 0.65));
      handle.position.set(0, 0.132, 0);
      g.add(bag, flap, strap, lock, seal, handle);
      break;
    }
  }
  return g;
}

/** Composite rounded Japanese school desk + matching chair sitting flush on y=0. */
export function buildSchoolDeskSet(woodTopMat: THREE.Material, metalMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.72), woodTopMat);
  top.position.y = 0.74;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  // Under-desk tray
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.56), metalMat);
  tray.position.y = 0.64;
  g.add(tray);

  // 4 steel legs
  const legGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6);
  const legPos: [number, number][] = [
    [-0.48, -0.28],
    [0.48, -0.28],
    [-0.48, 0.28],
    [0.48, 0.28],
  ];
  for (const [lx, lz] of legPos) {
    const leg = new THREE.Mesh(legGeo, metalMat);
    leg.position.set(lx, 0.36, lz);
    leg.castShadow = true;
    g.add(leg);
  }

  // Chair tucked slightly behind desk (+Z side)
  const chair = new THREE.Group();
  chair.position.set(0, 0, 0.52);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.54), woodTopMat);
  seat.position.y = 0.44;
  seat.castShadow = true;
  chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.04), woodTopMat);
  back.position.set(0, 0.76, 0.25);
  back.castShadow = true;
  chair.add(back);
  const cLegGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6);
  for (const [cx, cz] of [
    [-0.25, -0.2],
    [0.25, -0.2],
    [-0.25, 0.2],
    [0.25, 0.2],
  ]) {
    const cl = new THREE.Mesh(cLegGeo, metalMat);
    cl.position.set(cx, 0.22, cz);
    chair.add(cl);
  }
  const uprightL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 6), metalMat);
  uprightL.position.set(-0.25, 0.62, 0.25);
  const uprightR = uprightL.clone();
  uprightR.position.x = 0.25;
  chair.add(uprightL, uprightR);
  g.add(chair);
  return g;
}

/** Composite Cherry Blossom Tree with sculpted trunk and layered low-poly petal canopy. */
export function buildCherryTree(trunkMat: THREE.Material, petalMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.8, 8), trunkMat);
  trunk.position.y = 1.4;
  trunk.castShadow = true;
  g.add(trunk);

  const branch1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.8, 6), trunkMat);
  branch1.position.set(0.55, 2.6, 0.2);
  branch1.rotation.z = -0.6;
  const branch2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.6, 6), trunkMat);
  branch2.position.set(-0.5, 2.7, -0.35);
  branch2.rotation.z = 0.55;
  g.add(branch1, branch2);

  const puffs: Array<[number, number, number, number]> = [
    [0, 3.8, 0, 1.75],
    [1.2, 3.25, 0.55, 1.2],
    [-1.15, 3.4, -0.45, 1.28],
    [0.45, 3.35, -1.05, 1.15],
    [-0.55, 3.25, 1.0, 1.1],
    [0.15, 4.65, 0.15, 1.05],
  ];
  for (const [px, py, pz, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), petalMat);
    puff.position.set(px, py, pz);
    puff.scale.set(1.06, 0.82, 1.04);
    puff.castShadow = true;
    g.add(puff);
  }
  return g;
}

/** Cute seated victim prop buried in 100-sheet reflection essay stacks (文化祭 mode). */
export function buildVictimEssayProp(color: string, name: string): THREE.Group {
  const g = new THREE.Group();
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.9 });
  const accentMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.5 });
  const uniformMat = new THREE.MeshStandardMaterial({ color: 0x2e3a4b, roughness: 0.85 });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x9e7b5b, roughness: 0.72 });

  // Small reflection desk
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.65), deskMat);
  desk.position.y = 0.68;
  g.add(desk);
  const legGeo = new THREE.BoxGeometry(0.05, 0.68, 0.05);
  for (const [lx, lz] of [[-0.48, -0.25], [0.48, -0.25], [-0.48, 0.25], [0.48, 0.25]]) {
    const l = new THREE.Mesh(legGeo, uniformMat);
    l.position.set(lx, 0.34, lz);
    g.add(l);
  }

  // Towering stacks of 100 reflection essays!
  const stacks: [number, number, number][] = [
    [-0.32, 0.14, 0.38],
    [0.34, -0.08, 0.44],
    [0.05, 0.18, 0.26],
  ];
  for (const [sx, sz, h] of stacks) {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.36), paperMat);
    stack.position.set(sx, 0.71 + h / 2, sz);
    stack.rotation.y = (sx + sz) * 0.6;
    stack.castShadow = true;
    g.add(stack);
  }

  // Slumped student silhouette
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.42, 10), uniformMat);
  body.position.set(0, 0.52, -0.45);
  body.rotation.x = 0.35;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), accentMat);
  head.position.set(0, 0.8, -0.34);
  g.add(head);

  // Floating subtle warning diamond
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.MeshBasicMaterial({ color: 0xd4655a })
  );
  beacon.position.y = 1.65;
  beacon.name = `victim_beacon_${name}`;
  g.add(beacon);

  return g;
}

/** Task station beacon marker (subtle glowing amber/sage ring + floating icon diamond). */
export function buildTaskMarker(color = 0xf5ce52): THREE.Group {
  const g = new THREE.Group();
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.04;
  g.add(baseRing);

  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: 0x5b6472, roughness: 0.45, metalness: 0.6 })
  );
  stand.position.y = 0.45;
  g.add(stand);

  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.65, roughness: 0.25 })
  );
  diamond.position.y = 1.28;
  diamond.userData.spin = true;
  g.add(diamond);
  return g;
}

/** Emergency meeting button pedestal. */
export function buildEmergencyPedestal(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.64, 0.92, 12),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.7, metalness: 0.1 })
  );
  base.position.y = 0.46;
  base.castShadow = true;
  g.add(base);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0x2e3a4b, roughness: 0.4, metalness: 0.45 })
  );
  collar.position.y = 0.94;
  g.add(collar);

  const btn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.34, 0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0xd4655a, emissive: 0x8a2e25, emissiveIntensity: 0.55, roughness: 0.3 })
  );
  btn.position.y = 1.04;
  g.add(btn);

  return g;
}

export function buildBasketballHoop(): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x56606b, roughness: 0.4, metalness: 0.7 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.5 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4655a, roughness: 0.35, metalness: 0.6 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.8, 10), metalMat);
  pole.position.y = 1.9;
  pole.castShadow = true;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.95), metalMat);
  arm.position.set(0, 3.4, 0.42);
  g.add(arm);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.12, 0.08), boardMat);
  board.position.set(0, 3.5, 0.9);
  board.castShadow = true;
  g.add(board);
  const sq = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.095), rimMat);
  sq.position.set(0, 3.3, 0.9);
  g.add(sq);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 18), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 3.08, 1.24);
  g.add(rim);
  return g;
}

/**
 * Authentic Japanese school double sliding door (前後2枚引き戸) with outer jamb frame,
 * floor metal track, overhead transom glass (欄間), and two wood-and-glass sliding panels.
 * Facing +Z by default (local X = width along wall, local Z = wall thickness).
 */
export function buildClassroomSlidingDoor(params: {
  doorTex: THREE.Texture;
  frameColor?: number;
  width?: number;
  height?: number;
  transomHeight?: number;
  openGap?: number; // 0 = closed, 0.55 = invitingly ajar
  includeCorridorBackdrop?: boolean;
}): THREE.Group {
  const {
    doorTex,
    frameColor = 0x6b5039,
    width = 2.05,
    height = 2.15,
    transomHeight = 0.52,
    openGap = 0,
    includeCorridorBackdrop = false,
  } = params;

  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.65, metalness: 0.05 });
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x9aa2aa, roughness: 0.35, metalness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({
    map: doorTex,
    roughness: 0.55,
    metalness: 0.04,
    color: 0xffffff,
  });
  const transomGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecee,
    emissive: 0xffe4bf,
    emissiveIntensity: 0.14,
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.74,
  });

  const depth = 0.22;
  const totalH = height + transomHeight;

  // Optional warm sunlit hallway glimpse behind the doorway
  if (includeCorridorBackdrop) {
    const hallBack = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.06, totalH - 0.04),
      new THREE.MeshBasicMaterial({ color: 0xd9cbb7 })
    );
    hallBack.position.set(0, totalH / 2, -0.14);
    g.add(hallBack);
    // Subtle dark hallway wainscoting band visible through the ajar gap
    const hallWain = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.06, 0.85),
      new THREE.MeshBasicMaterial({ color: 0xa68c6e })
    );
    hallWain.position.set(0, 0.425, -0.135);
    g.add(hallWain);
    // Crisp hallway floor line
    const hallFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.06, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xbfb6a6 })
    );
    hallFloor.position.set(0, 0.08, -0.13);
    g.add(hallFloor);
  }

  // Outer door frame jambs & headers
  const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, totalH + 0.06, depth + 0.08), frameMat);
  leftJamb.position.set(-width / 2 - 0.03, (totalH + 0.06) / 2, 0);
  const rightJamb = leftJamb.clone();
  rightJamb.position.x = width / 2 + 0.03;

  const midHeader = new THREE.Mesh(new THREE.BoxGeometry(width + 0.18, 0.1, depth + 0.08), frameMat);
  midHeader.position.set(0, height + 0.02, 0);

  const topHeader = new THREE.Mesh(new THREE.BoxGeometry(width + 0.18, 0.1, depth + 0.08), frameMat);
  topHeader.position.set(0, totalH + 0.04, 0);

  // Metal bottom sliding track rail
  const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, 0.16), trackMat);
  bottomRail.position.set(0, 0.018, 0);

  g.add(leftJamb, rightJamb, midHeader, topHeader, bottomRail);

  // Overhead transom frosted glass window (欄間)
  if (transomHeight > 0.1) {
    const transom = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, transomHeight - 0.06, 0.04), transomGlassMat);
    transom.position.set(0, height + transomHeight / 2 + 0.02, 0);
    g.add(transom);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, transomHeight - 0.04, 0.07), frameMat);
    mullion.position.set(0, height + transomHeight / 2 + 0.02, 0);
    g.add(mullion);
  }

  // Double sliding door panels on front & back tracks
  const panelW = width * 0.53;
  const panelH = height - 0.03;
  const maxSlide = Math.min(openGap, width * 0.42);

  const panelA = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, 0.045), doorMat);
  panelA.name = 'door_panel_a';
  panelA.position.set(-width / 2 + panelW / 2 + 0.01, panelH / 2 + 0.02, 0.035);
  panelA.castShadow = true;
  panelA.receiveShadow = true;

  const panelB = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, 0.045), doorMat);
  panelB.name = 'door_panel_b';
  panelB.position.set(width / 2 - panelW / 2 - 0.01 - maxSlide, panelH / 2 + 0.02, -0.035);
  panelB.castShadow = true;
  panelB.receiveShadow = true;

  g.add(panelA, panelB);
  return g;
}

/** Authentic Japanese teacher podium (教卓) with chalk box, chalk sticks, eraser, and rollbook. */
export function buildTeacherPodium(woodMat: THREE.Material, darkTrimMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  // Base kickplate
  const kick = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.1, 0.72), darkTrimMat);
  kick.position.set(0, 0.05, 0);
  g.add(kick);

  // Main body cabinet
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.82, 0.68), woodMat);
  body.position.set(0, 0.51, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Recessed front modesty frame trim
  const trimTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.04), darkTrimMat);
  trimTop.position.set(0, 0.82, 0.345);
  const trimBot = trimTop.clone();
  trimBot.position.y = 0.24;
  const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.62, 0.04), darkTrimMat);
  trimL.position.set(-0.69, 0.53, 0.345);
  const trimR = trimL.clone();
  trimR.position.x = 0.69;
  g.add(trimTop, trimBot, trimL, trimR);

  // Overhanging laminated desktop
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.07, 0.84), darkTrimMat);
  top.position.set(0, 0.955, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  // Attendance book (出席簿)
  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.032, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x3b5878, roughness: 0.72 })
  );
  book.position.set(-0.36, 1.005, 0.05);
  book.rotation.y = 0.14;
  g.add(book);

  // Chalk box & tiny chalk sticks
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.06, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xd9cbb4, roughness: 0.85 })
  );
  box.position.set(0.42, 1.02, -0.06);
  g.add(box);

  // Yellow & white chalk sticks resting on podium edge
  const chalkW = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.09, 6),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.95 })
  );
  chalkW.rotation.z = Math.PI / 2;
  chalkW.position.set(0.24, 1.0, 0.12);
  const chalkY = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.085, 6),
    new THREE.MeshStandardMaterial({ color: 0xf5ce52, roughness: 0.95 })
  );
  chalkY.rotation.z = Math.PI / 2 + 0.18;
  chalkY.rotation.y = 0.25;
  chalkY.position.set(0.28, 1.0, 0.04);
  g.add(chalkW, chalkY);

  // Classic orange-and-wood chalkboard eraser (黒板消し)
  const eraserWood = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.045, 0.075),
    new THREE.MeshStandardMaterial({ color: 0xc28a58, roughness: 0.7 })
  );
  eraserWood.position.set(0.58, 1.01, 0.14);
  eraserWood.rotation.y = -0.22;
  const eraserFelt = new THREE.Mesh(
    new THREE.BoxGeometry(0.155, 0.018, 0.072),
    new THREE.MeshStandardMaterial({ color: 0xd97d52, roughness: 0.95 })
  );
  eraserFelt.position.set(0.58, 1.036, 0.14);
  eraserFelt.rotation.y = -0.22;
  g.add(eraserWood, eraserFelt);

  return g;
}

/** Detailed Japanese school rear student locker bank with door seams, vent slots, and top bags. */
export function buildDetailedLockerBank(count = 4, height = 1.62): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b2, roughness: 0.58, metalness: 0.18 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xd8d1c4, roughness: 0.52, metalness: 0.16 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x7b756b, roughness: 0.6 });
  const bagMats = [
    new THREE.MeshStandardMaterial({ color: 0x2e3a4b, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.75 }),
    new THREE.MeshStandardMaterial({ color: 0x526b62, roughness: 0.8 }),
  ];

  const unitW = 0.88;
  const totalW = unitW * count;
  const depth = 0.52;

  // Outer carcass + top lip
  const carcass = new THREE.Mesh(new THREE.BoxGeometry(totalW, height, depth), bodyMat);
  carcass.position.y = height / 2;
  carcass.castShadow = true;
  carcass.receiveShadow = true;
  g.add(carcass);

  const topLip = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.06, 0.055, depth + 0.06), seamMat);
  topLip.position.y = height + 0.025;
  g.add(topLip);

  // Individual locker doors + handles + vents + nameplates
  for (let i = 0; i < count; i++) {
    const lx = -totalW / 2 + unitW / 2 + i * unitW;
    const door = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.05, height - 0.12, 0.03), doorMat);
    door.position.set(lx, height / 2, depth / 2 + 0.01);
    g.add(door);

    // Handle bar
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.045), seamMat);
    handle.position.set(lx + unitW * 0.34, height * 0.56, depth / 2 + 0.032);
    g.add(handle);

    // Nameplate card
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.6 })
    );
    plate.position.set(lx, height * 0.78, depth / 2 + 0.028);
    g.add(plate);

    // Ventilation slits
    for (let v = 0; v < 3; v++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.02), seamMat);
      slit.position.set(lx, 0.24 + v * 0.05, depth / 2 + 0.028);
      g.add(slit);
    }

    // Occasional school bag neatly stored on top
    if (i === 1 || i === 2) {
      const bag = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.25, 0.16),
        bagMats[i % bagMats.length]
      );
      bag.position.set(lx + (i === 1 ? -0.1 : 0.08), height + 0.175, 0.02);
      bag.rotation.y = i === 1 ? 0.18 : -0.12;
      bag.castShadow = true;
      g.add(bag);
    }
  }
  return g;
}

/** Retro wooden wall-mounted school PA speaker box. */
export function buildSpeakerBox(): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.36, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x8d6e50, roughness: 0.65 })
  );
  g.add(box);
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.26, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x3f3c38, roughness: 0.9 })
  );
  grille.position.z = 0.11;
  g.add(grille);
  return g;
}

/** Suspended dual-tube Japanese school fluorescent light fixture. */
export function buildFluorescentFixture(tubeMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const housingMat = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.45, metalness: 0.2 });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.65 });

  // Ceiling drop rods
  for (const rx of [-0.88, 0.88]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 6), rodMat);
    rod.position.set(rx, 0.12, 0);
    g.add(rod);
  }
  // White reflector trough
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.075, 0.34), housingMat);
  housing.position.y = 0;
  g.add(housing);
  // Two bright glowing tubes
  for (const tz of [-0.085, 0.085]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.22, 8), tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(0, -0.048, tz);
    g.add(tube);
  }
  return g;
}

/** Projecting corridor classroom nameplate sign plaque (e.g. 1年A組, 2年B組). */
export function buildHangingRoomSign(signTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.35, metalness: 0.6 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, color: 0xffffff });

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.16), metalMat);
  bracket.position.set(0, 0, -0.08);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 0.045), [
    metalMat,
    metalMat,
    metalMat,
    metalMat,
    faceMat,
    faceMat,
  ]);
  g.add(bracket, plate);
  return g;
}

/** Clean school recycling bins + leaning classroom broom. */
export function buildClassroomTrashAndBroom(): THREE.Group {
  const g = new THREE.Group();
  const bins: Array<[number, number, number]> = [
    [-0.22, 0x5b82a6, 0.56], // plastic/pet
    [0.22, 0x6ba38d, 0.56],  // paper
  ];
  for (const [bx, col, h] of bins) {
    const bin = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, h, 0.3),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.58 })
    );
    bin.position.set(bx, h / 2, 0);
    bin.castShadow = true;
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(0.39, 0.07, 0.33),
      new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.6 })
    );
    lid.position.set(bx, h + 0.03, 0);
    g.add(bin, lid);
  }
  // Leaning broom beside bins
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 1.32, 6),
    new THREE.MeshStandardMaterial({ color: 0xa68056, roughness: 0.72 })
  );
  handle.position.set(0.56, 0.66, -0.04);
  handle.rotation.z = -0.1;
  const bristles = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.18, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xcbb07c, roughness: 0.95 })
  );
  bristles.position.set(0.62, 0.09, -0.04);
  bristles.rotation.z = -0.1;
  g.add(handle, bristles);
  return g;
}

/** Wall light switch plate placed next to classroom sliding doors. */
export function buildWallLightSwitch(): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.22, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.4 })
  );
  const btn = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.045, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.5 })
  );
  btn.position.y = 0.03;
  const btn2 = btn.clone();
  btn2.position.y = -0.03;
  g.add(plate, btn, btn2);
  return g;
}
