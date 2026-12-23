import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ActiveSabotage,
  AppScreen,
  AssignedTask,
  DebugBotPath,
  LabelProjection,
  LobbyRules,
  MapId,
  PlayerState,
  VictimBody,
} from './types';
import { LOBBY_BOUNDS, LOBBY_COLLIDERS, MAPS, getRoomNameAt } from './maps';
import { DEFAULT_EMERGENCY_RADIUS, getMapAllColliders, lerpAngle } from './ai';
import {
  applyJoystickDeadzone,
  clampDeltaTime,
  expDamp,
  expDampAlpha,
  getActiveTaskCoord,
  normalizeMoveInput,
  rayAABBIntersection,
  smoothCameraDistanceAsymmetric,
  stepSlidingCollision,
  stepVelocityInertia,
} from './rules';
import { createProceduralTextures, ProceduralTextureSet, renderLobbyBlackboard } from './textures';
import {
  buildBasketballHoop,
  buildCherryTree,
  buildClassroomSlidingDoor,
  buildClassroomTrashAndBroom,
  buildDetailedLockerBank,
  buildEmergencyPedestal,
  buildFluorescentFixture,
  buildHangingRoomSign,
  buildSchoolDeskSet,
  buildSpeakerBox,
  buildStudentCharacter,
  buildTaskMarker,
  buildTeacherPodium,
  buildVictimEssayProp,
  buildWallLightSwitch,
  StudentRig,
} from './models';
import { schoolAudio } from './audio';

export interface EngineCallbacks {
  onLocalMove: (x: number, z: number, yaw: number, moving: boolean, roomName: string) => void;
  onLabelsUpdate: (labels: LabelProjection[]) => void;
  onQuickAction: (key: 'task' | 'report' | 'kill' | 'emergency' | 'photo') => void;
  onPointerLockChange?: (locked: boolean) => void;
  onFaceViewChange?: (active: boolean) => void;
  onToggleFullMap?: () => void;
  onCarryBump?: (intensity: number) => void;
}

export interface EngineRenderSnapshot {
  screen: AppScreen;
  rules: LobbyRules;
  countdown: number | null;
  players: PlayerState[];
  localPlayerId: string;
  myTasks: AssignedTask[];
  victims: VictimBody[];
  sabotage: ActiveSabotage | null;
  editingBlackboard: boolean;
  cameraSensitivity: number;
  allowMovement: boolean;
  isWolfLocal?: boolean;
  debugVisualize?: boolean;
  debugBotPaths?: DebugBotPath[];
}

// Pre-allocated scratch vectors to avoid GC inside requestAnimationFrame
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    (gl as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SchoolGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private worldGroup = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private particlesGroup = new THREE.Group();
  private debugGroup = new THREE.Group();
  private debugEnvKey = '';
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;

  // Lights
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private playerLamp: THREE.PointLight;
  private ceilingLights: THREE.MeshBasicMaterial[] = [];
  private lightShafts: THREE.Mesh[] = [];
  private curtains: THREE.Mesh[] = [];
  private dustPoints: THREE.Points | null = null;
  private sakuraPoints: THREE.Points | null = null;
  // Pooled footstep dust puffs (zero per-frame GC allocations)
  private footDustPoints: THREE.Points | null = null;
  private footDustPos = new Float32Array(48 * 3);
  private footDustVel = new Float32Array(48 * 3);
  private footDustLife = new Float32Array(48);
  private footDustCursor = 0;
  private footDustEmitAccum = 0;

  // Dynamic maps & actors
  private currentEnvKey = '';
  private lastBoardSig = '';
  private actors: Map<
    string,
    { rig: StudentRig; sig: string; walkPhase: number; nextBlinkAt: number; blinkUntil: number }
  > = new Map();
  private taskMeshes: Map<string, { group: THREE.Group; stageKey: string }> = new Map();
  private victimMeshes: Map<string, THREE.Group> = new Map();
  private sabotageMeshes: Map<string, THREE.Group> = new Map();
  private doorMeshes: Map<string, { group: THREE.Group; width: number }> = new Map();

  // Smooth Third-Person Camera with look-ahead, asymmetric wall collision & drag inertia
  private camYaw = 0; // 0 = looking along -Z (toward blackboard)
  private targetCamYaw = 0;
  private camYawVel = 0;
  private camPitch = -0.24; // gentle overhead angle for readable 3rd-person view
  private targetCamPitch = -0.24;
  private camPitchVel = 0;
  private camDist = 4.2;
  private camFocus = new THREE.Vector3(0, 1.32, 3.9);
  private camWorldPos = new THREE.Vector3(0.5, 2.55, 5.1);
  private pointerDragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private faceInspectMode = false;
  private touchDragging = false;
  private activeTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private keys = new Set<string>();
  private joyRaw = { x: 0, y: 0 };
  private joySmooth = { x: 0, y: 0 };
  private localPos = { x: 0, z: 3.9, yaw: Math.PI };
  private localVel = { x: 0, z: 0 };
  private localSpeed = 0;
  private bobPhase = 0;
  private footstepAccum = 0;
  private carryBumpCooldown = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private labelAccum = 0;
  private moveReportAccum = 0;
  private snap: EngineRenderSnapshot;
  private callbacks: EngineCallbacks;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, initialSnap: EngineRenderSnapshot, callbacks: EngineCallbacks) {
    this.container = container;
    this.snap = initialSnap;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc9886e);
    this.scene.fog = new THREE.FogExp2(0xc9886e, 0.024);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.2, 160);
    this.camera.position.set(0.5, 2.55, 5.1);
    this.camera.lookAt(-0.4, 1.85, -3.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Zero-dependency procedural studio environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    // Lighting rig: Golden-hour sunset key + cool sky/warm ground hemisphere + soft fill
    this.hemiLight = new THREE.HemisphereLight(0xf6c6a2, 0x5c5368, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffcb94, 1.85);
    this.keyLight.position.set(-14, 12, 10);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(this.isSoftwareGl ? 512 : 2048, this.isSoftwareGl ? 512 : 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 90;
    const d = 36;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x8aa1c4, 0.55);
    this.fillLight.position.set(12, 8, -10);
    this.scene.add(this.fillLight);

    // Warm flashlight/lamp following local player in night/blackout
    this.playerLamp = new THREE.PointLight(0xffe6b8, 0, 14, 1.6);
    this.playerLamp.position.set(0, 2.6, 0);
    this.scene.add(this.playerLamp);

    this.scene.add(this.worldGroup, this.actorsGroup, this.dynamicGroup, this.particlesGroup, this.debugGroup);

    this.ensureEnvironment();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.tick();
  }

  public updateSnapshot(next: EngineRenderSnapshot) {
    const prevScreen = this.snap.screen;
    this.snap = next;

    // Reset local spawn coordinate smoothly when switching between lobby and game map
    if (prevScreen !== next.screen) {
      this.faceInspectMode = false;
      this.callbacks.onFaceViewChange?.(false);
      this.localVel.x = 0;
      this.localVel.z = 0;
      this.localSpeed = 0;
      this.camYawVel = 0;
      this.camPitchVel = 0;
      if (next.screen === 'lobby') {
        this.localPos = { x: 0, z: 3.9, yaw: Math.PI };
        this.camYaw = 0;
        this.targetCamYaw = 0;
        this.camPitch = -0.22;
        this.targetCamPitch = -0.22;
        this.camDist = 3.9;
        this.camFocus.set(0, 1.24, 3.9);
      } else if (next.screen === 'playing' && (prevScreen === 'lobby' || prevScreen === 'gameover')) {
        const map = MAPS[next.rules.mapId];
        const lp = next.players.find((p) => p.id === next.localPlayerId);
        const sx = lp ? lp.x : map.spawnCenter.x;
        const sz = lp ? lp.z : map.spawnCenter.z + 2;
        this.localPos = { x: sx, z: sz, yaw: Math.PI };
        this.camYaw = 0;
        this.targetCamYaw = 0;
        this.camPitch = -0.18;
        this.targetCamPitch = -0.18;
        this.camDist = 4.65;
        this.camFocus.set(sx + 0.42, 1.32, sz);
        this.camWorldPos.set(sx + 0.42, 2.05, sz + 2.2);
      }
    }

    this.ensureEnvironment();
    this.updateBlackboardIfNeeded();
    this.syncActors();
    this.syncDynamicMarkers();
    this.syncDebugOverlay();
    this.updateAtmosphere();
  }

  public toggleFaceInspectMode(): boolean {
    this.faceInspectMode = !this.faceInspectMode;
    this.callbacks.onFaceViewChange?.(this.faceInspectMode);
    return this.faceInspectMode;
  }

  public requestFpsLock() {
    // Part 1 uses smooth inertial drag rotation for the third-person camera
    // so rotation works seamlessly on both desktop browsers and touchscreens.
    this.callbacks.onPointerLockChange?.(false);
  }

  public setJoystick(x: number, y: number) {
    this.joyRaw.x = x;
    this.joyRaw.y = y;
  }

  public setLocalPosition(x: number, z: number, yaw = 0) {
    this.localPos.x = x;
    this.localPos.z = z;
    this.localPos.yaw = yaw;
    this.localVel.x = 0;
    this.localVel.z = 0;
    this.localSpeed = 0;
    this.camFocus.set(x, 1.3, z);
  }

  public getLocalPosition() {
    return { ...this.localPos };
  }

  /** Capture 320x180 compressed JPEG directly from the live 3D canvas for Newspaper Club! */
  public capturePhotoDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    const tmp = document.createElement('canvas');
    tmp.width = 320;
    tmp.height = 180;
    const ctx = tmp.getContext('2d')!;
    ctx.drawImage(this.renderer.domElement, 0, 0, 320, 180);
    // Subtle retro polaroid film timestamp watermark
    ctx.fillStyle = 'rgba(245, 206, 82, 0.9)';
    ctx.font = '600 11px monospace';
    ctx.fillText('PRESS · AFTER SCHOOL', 10, 170);
    return tmp.toDataURL('image/jpeg', 0.52);
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => {
              if (!this.isSharedTextureMat(mat)) mat.dispose();
            });
          } else if (m.material && !this.isSharedTextureMat(m.material)) {
            m.material.dispose();
          }
        }
      });
    }
  }

  private isSharedTextureMat(_mat: THREE.Material) {
    return false;
  }

  private ensureEnvironment() {
    const key =
      this.snap.screen === 'title' || this.snap.screen === 'lobby'
        ? 'lobby'
        : `map:${this.snap.rules.mapId}`;
    if (key === this.currentEnvKey) return;
    this.currentEnvKey = key;
    this.lastBoardSig = '';

    this.clearGroup(this.worldGroup);
    this.clearGroup(this.particlesGroup);
    this.ceilingLights = [];
    this.lightShafts = [];
    this.curtains = [];
    this.dustPoints = null;
    this.sakuraPoints = null;
    this.footDustPoints = null;
    this.footDustLife.fill(0);
    this.doorMeshes.clear();

    if (key === 'lobby') {
      this.buildLobbyClassroom();
    } else {
      this.buildGameMap(this.snap.rules.mapId);
    }
    this.footDustPoints = this.createFootDustPool();
    this.particlesGroup.add(this.footDustPoints);
    this.updateAtmosphere();
    this.updateBlackboardIfNeeded();
  }

  private buildLobbyClassroom() {
    const g = this.worldGroup;

    // Clean waxed wood flooring
    this.textures.woodFloor.repeat.set(4.5, 4.0);
    this.textures.woodFloorRough.repeat.set(4.5, 4.0);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodFloor,
      roughnessMap: this.textures.woodFloorRough,
      roughness: 0.62,
      metalness: 0.06,
      color: 0xffffff,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 14.2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 1.8);
    floor.receiveShadow = true;
    g.add(floor);

    // Bright clean plaster walls with wood wainscoting
    this.textures.wallPlaster.repeat.set(3.2, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.wallPlaster,
      roughness: 0.86,
      metalness: 0.0,
      color: 0xffffff,
    });
    const woodTrim = new THREE.MeshStandardMaterial({ color: 0x73573e, roughness: 0.62 });
    const darkWoodTrim = new THREE.MeshStandardMaterial({ color: 0x5c4430, roughness: 0.58 });
    const plasterBeamMat = new THREE.MeshBasicMaterial({ color: 0xe3dcd0 });
    const plasterBeamUndersideMat = new THREE.MeshBasicMaterial({ color: 0xd6cec1 });

    // Back/North wall behind blackboard
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.4, 0.3), wallMat);
    northWall.position.set(0, 2.2, -5.2);
    northWall.receiveShadow = true;
    g.add(northWall);

    // East wall built with proper openings for Front & Rear classroom sliding doors!
    // Front door centered at z = -2.95 (width 2.05), Rear door centered at z = 5.45 (width 2.05)
    const eastSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 1.25), wallMat);
    eastSeg1.position.set(7.6, 2.2, -4.6); // -5.225 .. -3.975
    const eastSegMid = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 6.35), wallMat);
    eastSegMid.position.set(7.6, 2.2, 1.25); // -1.925 .. 4.425
    const eastSegRear = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 2.35), wallMat);
    eastSegRear.position.set(7.6, 2.2, 7.65); // 6.475 .. 8.825
    // Wall header strips above the 2.67m-tall sliding door + transom units
    const eastHeadFront = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.72, 2.15), wallMat);
    eastHeadFront.position.set(7.6, 3.55, -2.95);
    const eastHeadRear = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.72, 2.15), wallMat);
    eastHeadRear.position.set(7.6, 3.55, 5.45);
    g.add(eastSeg1, eastSegMid, eastSegRear, eastHeadFront, eastHeadRear);

    // Authentic Front & Rear Japanese sliding doors (前後2枚引き戸 + 欄間ガラス)
    const frontDoor = buildClassroomSlidingDoor({
      doorTex: this.textures.slidingDoor,
      width: 2.05,
      height: 2.15,
      transomHeight: 0.52,
      openGap: 0.62,
      includeCorridorBackdrop: true,
    });
    frontDoor.rotation.y = -Math.PI / 2;
    frontDoor.position.set(7.52, 0, -2.95);
    g.add(frontDoor);

    const rearDoor = buildClassroomSlidingDoor({
      doorTex: this.textures.slidingDoor,
      width: 2.05,
      height: 2.15,
      transomHeight: 0.52,
      openGap: 0.25,
      includeCorridorBackdrop: true,
    });
    rearDoor.rotation.y = -Math.PI / 2;
    rearDoor.position.set(7.52, 0, 5.45);
    g.add(rearDoor);

    // Overhead "2年B組" plaque beside front door + wall light switch
    const classSignTex = this.textures.createRoomSign('2年B組');
    const signPlaque = buildHangingRoomSign(classSignTex);
    signPlaque.rotation.y = -Math.PI / 2;
    signPlaque.position.set(7.38, 2.86, -2.95);
    g.add(signPlaque);

    const lightSwitch = buildWallLightSwitch();
    lightSwitch.rotation.y = -Math.PI / 2;
    lightSwitch.position.set(7.44, 1.32, -1.62);
    g.add(lightSwitch);

    // Acoustic tile ceiling + structural concrete cross-beams + crown molding
    this.textures.ceilingTile.repeat.set(5, 4.5);
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(15.6, 14.4),
      new THREE.MeshBasicMaterial({ map: this.textures.ceilingTile, color: 0xf6f3ee, side: THREE.DoubleSide })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 4.32, 1.8);
    g.add(ceiling);

    for (const bz of [-2.4, 1.8, 5.8]) {
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(15.2, 0.16, 0.34),
        [
          plasterBeamMat,
          plasterBeamMat,
          plasterBeamMat,
          plasterBeamUndersideMat,
          plasterBeamMat,
          plasterBeamMat,
        ]
      );
      beam.position.set(0, 4.24, bz);
      g.add(beam);
    }
    const crownNorth = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.1, 0.14), plasterBeamUndersideMat);
    crownNorth.position.set(0, 4.27, -5.04);
    g.add(crownNorth);

    // South wall far back so chase camera never sits behind it
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.4, 0.3), wallMat);
    southWall.position.set(0, 2.2, 8.8);
    g.add(southWall);

    // Rear bulletin board on south wall + class notice feel
    const rearCork = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.65),
      new THREE.MeshStandardMaterial({ map: this.textures.bulletinBoard, roughness: 0.85, color: 0xffffff })
    );
    rearCork.rotation.y = Math.PI;
    rearCork.position.set(0, 1.95, 8.62);
    g.add(rearCork);

    // West wall with crisp multi-pane aluminum/wood sunset windows & deep sill
    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x6f5946, roughness: 0.58, metalness: 0.1 });
    const sillMat = new THREE.MeshStandardMaterial({ color: 0x8d6e50, roughness: 0.55 });
    const wBottom = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.08, 14.0), wallMat);
    wBottom.position.set(-7.6, 0.54, 1.8);
    const wTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.88, 14.0), wallMat);
    wTop.position.set(-7.6, 3.96, 1.8);
    const wSill = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 13.8), sillMat);
    wSill.position.set(-7.48, 1.08, 1.8);
    const wHead = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 13.8), winFrameMat);
    wHead.position.set(-7.52, 3.52, 1.8);
    g.add(wBottom, wTop, wSill, wHead);

    // Main structural window pillars + thinner sliding sash mullions + transom bar
    for (const pz of [-5.0, -1.6, 1.8, 5.2, 8.5]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.46, 0.28), winFrameMat);
      pillar.position.set(-7.6, 2.3, pz);
      g.add(pillar);
    }
    for (const mz of [-3.3, 0.1, 3.5, 6.85]) {
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.42, 0.07), winFrameMat);
      sash.position.set(-7.6, 2.3, mz);
      g.add(sash);
    }
    const midTransom = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 13.6), winFrameMat);
    midTransom.position.set(-7.6, 2.92, 1.8);
    g.add(midTransom);

    // Subtle reflective window glass tint
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffe8cc,
      transparent: true,
      opacity: 0.14,
      roughness: 0.1,
      metalness: 0.2,
      depthWrite: false,
    });
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 2.42), glassMat);
    glassPane.rotation.y = Math.PI / 2;
    glassPane.position.set(-7.62, 2.3, 1.8);
    g.add(glassPane);

    // Rich sunset sky backdrop with mountain/roof silhouettes outside windows
    const skyBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 12),
      new THREE.MeshBasicMaterial({ map: this.textures.sunsetSky, color: 0xffffff })
    );
    skyBackdrop.rotation.y = Math.PI / 2;
    skyBackdrop.position.set(-14.2, 2.9, 1.2);
    g.add(skyBackdrop);

    // Curtain rail + softly gathered translucent cream curtains
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 13.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x9fa5ac, roughness: 0.35, metalness: 0.7 })
    );
    rail.rotation.x = Math.PI / 2;
    rail.position.set(-7.25, 3.6, 1.8);
    g.add(rail);

    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xfbf4e8,
      transparent: true,
      opacity: 0.54,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    for (const cz of [-4.65, -1.55, 1.85, 5.15]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 2.68, 1, 6), curtainMat);
      c.position.set(-7.22, 2.28, cz);
      c.rotation.y = Math.PI / 2 + 0.09;
      this.curtains.push(c);
      g.add(c);
    }

    // Refined golden-hour light shafts spilling across wooden desks
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0xffd6a6,
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const sz of [-2.8, 0.4, 3.6]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7.6), shaftMat);
      shaft.position.set(-3.9, 1.85, sz);
      shaft.rotation.z = 0.88;
      shaft.rotation.x = 0.06;
      this.lightShafts.push(shaft);
      g.add(shaft);
    }

    // Slate-green Lobby Blackboard (live CanvasTexture!) with refined frame + chalk sticks
    const boardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 2.8),
      new THREE.MeshStandardMaterial({
        map: this.textures.lobbyBlackboard,
        roughness: 0.86,
        metalness: 0.02,
        color: 0xffffff,
      })
    );
    boardMesh.position.set(0, 2.22, -5.0);
    g.add(boardMesh);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(7.08, 0.13, 0.14), woodTrim);
    frameTop.position.set(0, 3.66, -4.98);
    const frameTray = new THREE.Mesh(new THREE.BoxGeometry(7.08, 0.12, 0.28), woodTrim);
    frameTray.position.set(0, 0.78, -4.9);
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.98, 0.14), woodTrim);
    frameL.position.set(-3.47, 2.22, -4.98);
    const frameR = frameL.clone();
    frameR.position.x = 3.47;
    g.add(frameTop, frameTray, frameL, frameR);

    // Little chalk sticks & eraser resting on blackboard tray
    const trayChalk1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.95 })
    );
    trayChalk1.rotation.z = Math.PI / 2;
    trayChalk1.position.set(-1.8, 0.86, -4.84);
    const trayChalk2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: 0xf5ce52, roughness: 0.95 })
    );
    trayChalk2.rotation.z = Math.PI / 2;
    trayChalk2.position.set(-1.45, 0.86, -4.84);
    const trayEraser = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.075, 0.11),
      new THREE.MeshStandardMaterial({ color: 0xc28a58, roughness: 0.75 })
    );
    trayEraser.position.set(1.6, 0.88, -4.84);
    g.add(trayChalk1, trayChalk2, trayEraser);

    // Authentic Teacher Podium (教卓) with rollbook, chalk box, eraser
    const podium = buildTeacherPodium(woodTrim, darkWoodTrim);
    podium.position.set(0, 0, -3.65);
    g.add(podium);

    // Wall clock centered cleanly above blackboard
    const clockRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.028, 8, 24),
      darkWoodTrim
    );
    clockRim.position.set(0, 3.96, -4.96);
    const clock = new THREE.Mesh(
      new THREE.CircleGeometry(0.31, 24),
      new THREE.MeshStandardMaterial({ map: this.textures.clockFace, roughness: 0.35, color: 0xffffff })
    );
    clock.position.set(0, 3.96, -4.95);
    g.add(clockRim, clock);

    // Retro PA Broadcast Speaker above-left of blackboard + Class Motto above-right
    const speaker = buildSpeakerBox();
    speaker.position.set(-5.05, 3.65, -4.92);
    g.add(speaker);

    const mottoFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 0.58, 0.07),
      darkWoodTrim
    );
    mottoFrame.position.set(4.8, 3.55, -4.97);
    const mottoFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.62, 0.46),
      new THREE.MeshStandardMaterial({ map: this.textures.classMotto, roughness: 0.55, color: 0xffffff })
    );
    mottoFace.position.set(4.8, 3.55, -4.92);
    g.add(mottoFrame, mottoFace);

    // Cork bulletin board neatly mounted between front door & lockers on East wall
    const eastCorkFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 2.2), woodTrim);
    eastCorkFrame.position.set(7.4, 2.02, -0.35);
    const eastCork = new THREE.Mesh(
      new THREE.PlaneGeometry(2.06, 1.24),
      new THREE.MeshStandardMaterial({ map: this.textures.bulletinBoard, roughness: 0.86, color: 0xffffff })
    );
    eastCork.rotation.y = -Math.PI / 2;
    eastCork.position.set(7.35, 2.02, -0.35);
    g.add(eastCorkFrame, eastCork);

    // Detailed 4-unit student locker bank with bags on top along East wall
    const lockers = buildDetailedLockerBank(4, 1.56);
    lockers.rotation.y = -Math.PI / 2;
    lockers.position.set(7.16, 0, 2.45);
    g.add(lockers);

    // Recycling bins + broom tucked cleanly near rear door, fire extinguisher near front corner
    const trashCorner = buildClassroomTrashAndBroom();
    trashCorner.rotation.y = -Math.PI / 2;
    trashCorner.position.set(7.16, 0, 7.15);
    g.add(trashCorner);

    const ext = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.56, 12),
      new THREE.MeshStandardMaterial({ color: 0xc24c42, roughness: 0.35, metalness: 0.3 })
    );
    ext.position.set(7.15, 0.28, -4.45);
    g.add(ext);

    // Desks & chairs flanking center aisle (matches LOBBY_COLLIDERS exactly!)
    const deskWood = new THREE.MeshStandardMaterial({ color: 0xb58d63, roughness: 0.62 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.38, metalness: 0.65 });
    const deskCoords: [number, number][] = [
      [-3.3, -0.1],
      [3.3, -0.1],
      [-3.3, 2.9],
      [3.3, 2.9],
    ];
    deskCoords.forEach(([dx, dz], idx) => {
      const set = buildSchoolDeskSet(deskWood, metalMat);
      set.position.set(dx, 0, dz);
      // Add a neat open/closed notebook on a couple desks for lived-in realism
      if (idx === 0 || idx === 3) {
        const nb = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, 0.025, 0.34),
          new THREE.MeshStandardMaterial({ color: idx === 0 ? 0x5b82a6 : 0xe5d8bd, roughness: 0.72 })
        );
        nb.position.set(idx === 0 ? -0.18 : 0.22, 0.785, -0.05);
        nb.rotation.y = idx === 0 ? 0.16 : -0.12;
        set.add(nb);
      }
      g.add(set);
    });

    // Suspended dual-tube Japanese school fluorescent fixtures
    const fixtureMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
    this.ceilingLights.push(fixtureMat);
    for (const fx of [-3.4, 3.4]) {
      for (const fz of [-1.2, 2.8]) {
        const lamp = buildFluorescentFixture(fixtureMat);
        lamp.position.set(fx, 4.08, fz);
        g.add(lamp);
      }
    }

    // Subtle sunlit floating chalk dust motes
    this.dustPoints = this.createDustParticles(100, 14, 4, 10, 0xffe4b8);
    this.particlesGroup.add(this.dustPoints);
  }

  private buildGameMap(mapId: MapId) {
    const map = MAPS[mapId];
    const g = this.worldGroup;

    const w = map.bounds.maxX - map.bounds.minX;
    const h = map.bounds.maxZ - map.bounds.minZ;
    const cx = (map.bounds.minX + map.bounds.maxX) / 2;
    const cz = (map.bounds.minZ + map.bounds.maxZ) / 2;

    if (map.outdoor) {
      // Extended natural ground beyond fence so outdoor yard never floats in void!
      this.textures.schoolyardGround.repeat.set(16, 16);
      const groundMat = new THREE.MeshStandardMaterial({
        map: this.textures.schoolyardGround,
        roughness: 0.94,
        metalness: 0.0,
        color: 0xffffff,
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, 0, 0);
      ground.receiveShadow = true;
      g.add(ground);

      // Court surface & chalk lines (west side of 54x42 schoolyard)
      const court = new THREE.Mesh(
        new THREE.PlaneGeometry(15, 16),
        new THREE.MeshStandardMaterial({ color: 0x7f9394, roughness: 0.86 })
      );
      court.rotation.x = -Math.PI / 2;
      court.position.set(-16, 0.025, -5);
      court.receiveShadow = true;
      g.add(court);

      // Sandpit (east north)
      const sand = new THREE.Mesh(
        new THREE.BoxGeometry(10, 0.14, 7),
        new THREE.MeshStandardMaterial({ color: 0xd9c29c, roughness: 0.98 })
      );
      sand.position.set(16.5, 0.04, -10.5);
      sand.receiveShadow = true;
      g.add(sand);

      // Horizontal bar (鉄棒)
      const barMat = new THREE.MeshStandardMaterial({ color: 0x4b5c6b, roughness: 0.35, metalness: 0.72 });
      for (const px of [10.4, 12.0, 13.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8), barMat);
        post.position.set(px, 0.75, -14.5);
        g.add(post);
      }
      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 8), barMat);
      crossbar.rotation.z = Math.PI / 2;
      crossbar.position.set(12.0, 1.42, -14.5);
      g.add(crossbar);

      // Center circle chalk ring
      const circle = new THREE.Mesh(
        new THREE.RingGeometry(4.2, 4.45, 48),
        new THREE.MeshBasicMaterial({ color: 0xf1efea, side: THREE.DoubleSide })
      );
      circle.rotation.x = -Math.PI / 2;
      circle.position.set(0, 0.03, 0);
      g.add(circle);

      // Track oval lines
      const trackRect = new THREE.Mesh(
        new THREE.RingGeometry(10.8, 11.08, 48),
        new THREE.MeshBasicMaterial({ color: 0xf1efea, side: THREE.DoubleSide, transparent: true, opacity: 0.76 })
      );
      trackRect.rotation.x = -Math.PI / 2;
      trackRect.scale.set(1.9, 0.52, 1);
      trackRect.position.set(0, 0.028, 13.0);
      g.add(trackRect);

      // Chain-link perimeter fences (54m × 42m)
      const postMat = new THREE.MeshStandardMaterial({ color: 0x5c6870, roughness: 0.4, metalness: 0.72 });
      const meshFenceMat = new THREE.MeshStandardMaterial({
        color: 0x7d8a92,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      });
      const fenceSpecs: Array<[number, number, number, number, number]> = [
        [0, 1.4, -21, 54, 0],
        [0, 1.4, 21, 54, 0],
        [-27, 1.4, 0, 42, Math.PI / 2],
        [27, 1.4, 0, 42, Math.PI / 2],
      ];
      for (const [fx, fy, fz, len, ry] of fenceSpecs) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.8), meshFenceMat);
        panel.position.set(fx, fy, fz);
        panel.rotation.y = ry;
        g.add(panel);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), postMat);
        rail.position.set(fx, 2.75, fz);
        rail.rotation.y = ry;
        g.add(rail);
      }

      // Cherry blossom trees lining north walkway + outside backdrop grove
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4637, roughness: 0.92 });
      const petalMat = new THREE.MeshStandardMaterial({ color: 0xf1b8c2, roughness: 0.78 });
      const treeSpots: [number, number][] = [
        [-20, -17.6],
        [-10, -17.6],
        [10, -17.6],
        [20, -17.6],
        [-34, -14],
        [-35, 10],
        [34, -8],
        [35, 14],
        [-12, -30],
        [8, -31],
      ];
      for (const [tx, tz] of treeSpots) {
        const tree = buildCherryTree(trunkMat, petalMat);
        tree.position.set(tx, 0, tz);
        g.add(tree);
      }

      // Basketball hoops
      const h1 = buildBasketballHoop();
      h1.position.set(-16, 0, -13);
      const h2 = buildBasketballHoop();
      h2.position.set(-16, 0, 2.8);
      h2.rotation.y = Math.PI;
      g.add(h1, h2);

      // Sports equipment shed (体育倉庫)
      const shedMat = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, roughness: 0.85 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x4b5c6b, roughness: 0.5, metalness: 0.25 });
      const shed = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.2, 6.0), shedMat);
      shed.position.set(22.5, 1.6, 7.5);
      shed.castShadow = true;
      shed.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.35, 6.8), roofMat);
      roof.position.set(22.5, 3.35, 7.5);
      g.add(shed, roof);

      // Benches along sakura walkway
      const benchMat = new THREE.MeshStandardMaterial({ color: 0x8f6b4a, roughness: 0.75 });
      for (const bx of [-4.8, 4.8]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.16, 1.0), benchMat);
        b.position.set(bx, 0.5, -17.9);
        b.castShadow = true;
        g.add(b);
      }

      // Falling sakura petals
      this.sakuraPoints = this.createDustParticles(150, 54, 8, 42, 0xf7cdd4);
      this.particlesGroup.add(this.sakuraPoints);
    } else {
      // Indoor corridor floor base
      this.textures.corridorTile.repeat.set(Math.ceil(w / 4), Math.ceil(h / 4));
      const baseFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(w + 1, h + 1),
        new THREE.MeshStandardMaterial({
          map: this.textures.corridorTile,
          roughness: 0.78,
          metalness: 0.02,
          color: 0xffffff,
        })
      );
      baseFloor.rotation.x = -Math.PI / 2;
      baseFloor.position.set(cx, 0, cz);
      baseFloor.receiveShadow = true;
      g.add(baseFloor);

      // Room wood flooring patches offset +0.02 on Y to prevent Z-fighting
      this.textures.woodFloor.repeat.set(3, 3);
      const roomFloorMat = new THREE.MeshStandardMaterial({
        map: this.textures.woodFloor,
        roughness: 0.72,
        color: 0xffffff,
      });
      for (const room of map.rooms) {
        if (room.id === 'corridor' || room.id === 'corridor_outer') continue;
        const rw = room.maxX - room.minX;
        const rd = room.maxZ - room.minZ;
        const rf = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.1, rd - 0.1), roomFloorMat);
        rf.rotation.x = -Math.PI / 2;
        rf.position.set((room.minX + room.maxX) / 2, 0.02, (room.minZ + room.maxZ) / 2);
        rf.receiveShadow = true;
        g.add(rf);
      }

      // Walls built directly from authoritative AABB definitions!
      this.textures.wallPlaster.repeat.set(1.8, 1);
      const wallMat = new THREE.MeshStandardMaterial({
        map: this.textures.wallPlaster,
        roughness: 0.88,
        color: 0xffffff,
      });
      const wallH = 3.2;
      for (const wall of map.walls) {
        const ww = Math.max(0.18, wall.maxX - wall.minX);
        const wd = Math.max(0.18, wall.maxZ - wall.minZ);
        const isPlanter = wall.solidCamera === false && mapId === 'special';
        const mh = isPlanter ? 0.6 : wallH;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(ww, mh, wd),
          isPlanter ? new THREE.MeshStandardMaterial({ color: 0x8e7c6a, roughness: 0.85 }) : wallMat
        );
        mesh.position.set((wall.minX + wall.maxX) / 2, mh / 2, (wall.minZ + wall.maxZ) / 2);
        mesh.castShadow = !isPlanter;
        mesh.receiveShadow = true;
        g.add(mesh);
      }

      // Special map central courtyard tree
      if (mapId === 'special') {
        const lawn = new THREE.Mesh(
          new THREE.PlaneGeometry(7.2, 7.2),
          new THREE.MeshStandardMaterial({ color: 0x7b9870, roughness: 0.96 })
        );
        lawn.rotation.x = -Math.PI / 2;
        lawn.position.set(0, 0.03, 0);
        g.add(lawn);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4637, roughness: 0.9 });
        const petalMat = new THREE.MeshStandardMaterial({ color: 0xf1b8c2, roughness: 0.78 });
        const tree = buildCherryTree(trunkMat, petalMat);
        tree.scale.setScalar(0.85);
        g.add(tree);
      }

      // Props (desks, tables, blackboards)
      const deskWood = new THREE.MeshStandardMaterial({ color: 0xa8825c, roughness: 0.7 });
      const metalMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.45, metalness: 0.58 });
      const bbMat = new THREE.MeshStandardMaterial({
        map: this.textures.blackboardStatic,
        roughness: 0.86,
        color: 0xffffff,
      });

      if (mapId === 'classroom') {
        const woodTrim = new THREE.MeshStandardMaterial({ color: 0x73573e, roughness: 0.65 });
        const darkTrim = new THREE.MeshStandardMaterial({ color: 0x5c4430, roughness: 0.6 });
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8ec });
        this.ceilingLights.push(lampMat);

        // Classrooms (13×11m each, meeting room 12×11m, centered at -25.5/-12.5/0/12.5/25.5)
        const roomMeta: Array<{ x: number; label: string; hasBoard: boolean }> = [
          { x: -25.5, label: '1年A組', hasBoard: true },
          { x: -12.5, label: '1年B組', hasBoard: true },
          { x: 0, label: '会議室', hasBoard: false },
          { x: 12.5, label: '2年A組', hasBoard: true },
          { x: 25.5, label: '2年B組', hasBoard: true },
        ];
        for (const rm of roomMeta) {
          // Overhead hanging room sign facing the wide corridor
          const sign = buildHangingRoomSign(this.textures.createRoomSign(rm.label));
          sign.position.set(rm.x, 2.9, -2.76);
          g.add(sign);

          // Ceiling fluorescent light in each room
          const roomLamp = buildFluorescentFixture(lampMat);
          roomLamp.position.set(rm.x, 3.12, -8.5);
          g.add(roomLamp);

          if (rm.hasBoard) {
            const bb = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.95), bbMat);
            bb.position.set(rm.x, 1.85, -13.52);
            const tray = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 0.22), woodTrim);
            tray.position.set(rm.x, 0.86, -13.45);
            const topF = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.08, 0.09), woodTrim);
            topF.position.set(rm.x, 2.84, -13.5);
            const clock = new THREE.Mesh(
              new THREE.CircleGeometry(0.28, 20),
              new THREE.MeshStandardMaterial({ map: this.textures.clockFace, roughness: 0.4, color: 0xffffff })
            );
            clock.position.set(rm.x, 3.06, -13.48);
            const speaker = buildSpeakerBox();
            speaker.scale.setScalar(0.8);
            speaker.position.set(rm.x - 3.3, 2.65, -13.48);
            const podium = buildTeacherPodium(woodTrim, darkTrim);
            podium.scale.setScalar(0.88);
            podium.position.set(rm.x, 0, -12.35);
            g.add(bb, tray, topF, clock, speaker, podium);
          } else {
            // Meeting room bulletin board + framed class motto (strictly clear Z & Y to prevent Z-fighting)
            const frame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.98, 0.08), woodTrim);
            frame.position.set(0, 1.82, -13.54);
            const board = new THREE.Mesh(
              new THREE.PlaneGeometry(4.2, 1.8),
              new THREE.MeshStandardMaterial({ map: this.textures.bulletinBoard, roughness: 0.85, color: 0xffffff })
            );
            board.position.set(0, 1.82, -13.485);
            const motto = new THREE.Mesh(
              new THREE.PlaneGeometry(2.0, 0.56),
              new THREE.MeshStandardMaterial({ map: this.textures.classMotto, roughness: 0.55, color: 0xffffff })
            );
            motto.position.set(0, 3.16, -13.49);
            g.add(frame, board, motto);
          }
        }

        // Corridor fluorescent fixtures & south corridor sunset windows + sky glow (6.5m wide corridor)
        for (const cxLight of [-24, -12, 0, 12, 24]) {
          const hLamp = buildFluorescentFixture(lampMat);
          hLamp.position.set(cxLight, 3.12, 0.25);
          g.add(hLamp);
        }
        const corSky = new THREE.Mesh(
          new THREE.PlaneGeometry(68, 8),
          new THREE.MeshBasicMaterial({ map: this.textures.sunsetSky, color: 0xffffff })
        );
        corSky.rotation.y = Math.PI;
        corSky.position.set(0, 2.4, 6.8);
        g.add(corSky);
        // Corridor sunset window mullions along south wall (z = 3.25)
        const corWinMat = new THREE.MeshBasicMaterial({ color: 0xffd5a6, transparent: true, opacity: 0.34 });
        for (const wx of [-26, -16, -6, 4, 14, 24]) {
          const winGlow = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.55), corWinMat);
          winGlow.rotation.y = Math.PI;
          winGlow.position.set(wx, 2.1, 3.25);
          g.add(winGlow);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.09, 0.25), woodTrim);
          sill.position.set(wx, 1.32, 3.2);
          g.add(sill);
        }
        // Subtle corridor light shafts
        const corShaftMat = new THREE.MeshBasicMaterial({
          color: 0xffd2a0,
          transparent: true,
          opacity: 0.075,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        for (const sx of [-18, 0, 18]) {
          const s = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6.4), corShaftMat);
          s.position.set(sx, 1.5, 0.4);
          s.rotation.x = -0.82;
          this.lightShafts.push(s);
          g.add(s);
        }

        // Student lockers along corridor south wall & neat trash/broom corner
        const corLockers = buildDetailedLockerBank(4, 1.48);
        corLockers.position.set(-20.5, 0, 2.95);
        corLockers.rotation.y = Math.PI;
        const corLockers2 = buildDetailedLockerBank(4, 1.48);
        corLockers2.position.set(20.5, 0, 2.95);
        corLockers2.rotation.y = Math.PI;
        const trash = buildClassroomTrashAndBroom();
        trash.position.set(-29.5, 0, 2.65);
        g.add(corLockers, corLockers2, trash);

        // Render desks matching props AABBs
        for (const p of map.props) {
          const pw = p.maxX - p.minX;
          const pd = p.maxZ - p.minZ;
          const px = (p.minX + p.maxX) / 2;
          const pz = (p.minZ + p.maxZ) / 2;
          if (pw > 3.5) {
            const mt = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.09, pd), deskWood);
            mt.position.set(px, 0.78, pz);
            mt.castShadow = true;
            g.add(mt);
            for (const lx of [px - pw / 2 + 0.25, px + pw / 2 - 0.25]) {
              for (const lz of [pz - pd / 2 + 0.25, pz + pd / 2 - 0.25]) {
                const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.1), metalMat);
                leg.position.set(lx, 0.38, lz);
                g.add(leg);
              }
            }
          } else {
            const set = buildSchoolDeskSet(deskWood, metalMat);
            set.position.set(px, 0, pz);
            g.add(set);
          }
        }
      } else {
        // Special map distinct furniture silhouettes + room signs & fluorescent lamps
        const spLampMat = new THREE.MeshBasicMaterial({ color: 0xfff8ec });
        this.ceilingLights.push(spLampMat);
        const spMeta: Array<{ x: number; z: number; label: string }> = [
          { x: -14, z: -12, label: '図書室' },
          { x: 14, z: -12, label: '図工室' },
          { x: -14, z: 12, label: '音楽室' },
          { x: 14, z: 12, label: '放送室' },
        ];
        for (const sm of spMeta) {
          const lamp = buildFluorescentFixture(spLampMat);
          lamp.position.set(sm.x, 3.12, sm.z);
          g.add(lamp);
          const sign = buildHangingRoomSign(this.textures.createRoomSign(sm.label));
          sign.position.set(sm.x, 2.86, sm.z < 0 ? -18.28 : 18.28);
          if (sm.z > 0) sign.rotation.y = Math.PI;
          g.add(sign);
        }
        for (const p of map.props) {
          const pw = p.maxX - p.minX;
          const pd = p.maxZ - p.minZ;
          const px = (p.minX + p.maxX) / 2;
          const pz = (p.minZ + p.maxZ) / 2;
          const isShelf = px < -6 && pz < -6;
          const isPiano = px < -6 && pz > 6;
          const mh = isShelf ? 2.2 : isPiano ? 1.15 : 0.88;
          const col = isPiano ? 0x26262c : isShelf ? 0x73573e : 0xa68362;
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(pw, mh, pd),
            new THREE.MeshStandardMaterial({ color: col, roughness: isPiano ? 0.25 : 0.78 })
          );
          mesh.position.set(px, mh / 2, pz);
          mesh.castShadow = true;
          g.add(mesh);
        }
      }

      // Dust particles
      this.dustPoints = this.createDustParticles(120, w, 3.2, h, 0xffe4b8);
      this.particlesGroup.add(this.dustPoints);
    }

    // Authentic wood-and-glass sliding doors in every doorway (open normally, slide shut during door_lock sabotage!)
    for (const d of map.doors) {
      const doorGroup = buildClassroomSlidingDoor({
        doorTex: this.textures.slidingDoor,
        width: d.width,
        height: 2.38,
        transomHeight: 0.62,
        openGap: d.width * 0.4,
      });
      doorGroup.position.set(d.x, 0, d.z);
      if (d.axis === 'z') {
        doorGroup.rotation.y = Math.PI / 2;
      }
      this.doorMeshes.set(d.id, { group: doorGroup, width: d.width });
      g.add(doorGroup);
    }

    // Emergency Meeting Pedestal
    const ped = buildEmergencyPedestal();
    ped.position.set(map.emergencyButton.x, 0, map.emergencyButton.z);
    g.add(ped);
  }

  private createDustParticles(count: number, spanX: number, spanY: number, spanZ: number, color: number) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spanX;
      pos[i * 3 + 1] = 0.5 + Math.random() * spanY;
      pos[i * 3 + 2] = (Math.random() - 0.5) * spanZ;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size: color === 0xf7cdd4 ? 0.16 : 0.085,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private createFootDustPool(): THREE.Points {
    const count = this.footDustLife.length;
    for (let i = 0; i < count; i++) {
      this.footDustPos[i * 3] = 0;
      this.footDustPos[i * 3 + 1] = -99;
      this.footDustPos[i * 3 + 2] = 0;
      this.footDustLife[i] = 0;
    }
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.footDustPos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);

    // Soft radial puff sprite rendered on Canvas2D (zero external assets)
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(244, 236, 220, 0.92)');
    grad.addColorStop(0.55, 'rgba(222, 206, 184, 0.42)');
    grad.addColorStop(1, 'rgba(222, 206, 184, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.PointsMaterial({
      map: tex,
      size: 0.36,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      color: this.currentEnvKey !== 'lobby' && MAPS[this.snap.rules.mapId].outdoor ? 0xe6d2b5 : 0xefe7d8,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private emitFootDust(x: number, z: number, speedRatio: number) {
    const idx = this.footDustCursor;
    this.footDustCursor = (this.footDustCursor + 1) % this.footDustLife.length;
    const angle = Math.random() * Math.PI * 2;
    const spread = 0.08 + Math.random() * 0.14;
    this.footDustPos[idx * 3] = x + Math.cos(angle) * spread;
    this.footDustPos[idx * 3 + 1] = 0.08 + Math.random() * 0.06;
    this.footDustPos[idx * 3 + 2] = z + Math.sin(angle) * spread;
    this.footDustVel[idx * 3] = (Math.random() - 0.5) * 0.42 * speedRatio;
    this.footDustVel[idx * 3 + 1] = 0.32 + Math.random() * 0.25;
    this.footDustVel[idx * 3 + 2] = (Math.random() - 0.5) * 0.42 * speedRatio;
    this.footDustLife[idx] = 0.38 + Math.random() * 0.22;
  }

  private updateFootDust(dt: number) {
    if (!this.footDustPoints) return;
    const attr = this.footDustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const drag = Math.exp(-3.4 * dt);
    let dirty = false;
    for (let i = 0; i < this.footDustLife.length; i++) {
      const life = this.footDustLife[i];
      if (life <= 0) continue;
      dirty = true;
      const nextLife = life - dt;
      this.footDustLife[i] = nextLife;
      if (nextLife <= 0) {
        this.footDustPos[i * 3 + 1] = -99;
      } else {
        this.footDustVel[i * 3] *= drag;
        this.footDustVel[i * 3 + 1] = this.footDustVel[i * 3 + 1] * drag - 0.18 * dt;
        this.footDustVel[i * 3 + 2] *= drag;
        this.footDustPos[i * 3] += this.footDustVel[i * 3] * dt;
        this.footDustPos[i * 3 + 1] = Math.max(0.03, this.footDustPos[i * 3 + 1] + this.footDustVel[i * 3 + 1] * dt);
        this.footDustPos[i * 3 + 2] += this.footDustVel[i * 3 + 2] * dt;
      }
    }
    if (dirty) attr.needsUpdate = true;
  }

  private updateBlackboardIfNeeded() {
    if (this.currentEnvKey !== 'lobby') return;
    const sig = JSON.stringify({
      r: this.snap.rules,
      c: this.snap.countdown,
      n: this.snap.players.length,
    });
    if (sig === this.lastBoardSig) return;
    this.lastBoardSig = sig;
    renderLobbyBlackboard(
      this.textures.lobbyBlackboardCanvas,
      this.snap.rules,
      this.snap.countdown,
      this.snap.players.length
    );
    this.textures.lobbyBlackboard.needsUpdate = true;
  }

  private updateAtmosphere() {
    const isBlackout = this.snap.sabotage?.type === 'blackout';
    const isChalkFog = this.snap.sabotage?.type === 'chalk_fog';
    const map = MAPS[this.snap.rules.mapId];
    const outdoorDay = this.currentEnvKey !== 'lobby' && map.outdoor && !isBlackout;

    if (isBlackout) {
      const wolfBoost = Boolean(this.snap.isWolfLocal);
      this.scene.background = new THREE.Color(0x141a28);
      this.scene.fog = new THREE.FogExp2(0x141a28, wolfBoost ? 0.032 : 0.078);
      this.hemiLight.color.setHex(0x4b5c82);
      this.hemiLight.groundColor.setHex(0x1a1d28);
      this.hemiLight.intensity = wolfBoost ? 0.56 : 0.34;
      this.keyLight.color.setHex(0x6e85b8);
      this.keyLight.intensity = wolfBoost ? 0.5 : 0.32;
      this.fillLight.intensity = wolfBoost ? 0.28 : 0.16;
      this.playerLamp.distance = wolfBoost ? 24 : 15;
      this.playerLamp.intensity = wolfBoost ? 5.2 : 3.8;
      this.ceilingLights.forEach((m) => m.color.setHex(0x2d3340));
      this.lightShafts.forEach((s) => (s.visible = false));
    } else if (isChalkFog) {
      this.scene.background = new THREE.Color(0xd9d6ce);
      this.scene.fog = new THREE.FogExp2(0xd9d6ce, 0.068);
      this.hemiLight.color.setHex(0xf4efe6);
      this.hemiLight.groundColor.setHex(0x887f74);
      this.hemiLight.intensity = 0.85;
      this.keyLight.color.setHex(0xf5dfc4);
      this.keyLight.intensity = 1.0;
      this.playerLamp.intensity = 0;
      this.lightShafts.forEach((s) => (s.visible = true));
    } else if (outdoorDay) {
      this.scene.background = new THREE.Color(0xe9b08e);
      this.scene.fog = new THREE.FogExp2(0xe9b08e, 0.0085);
      this.hemiLight.color.setHex(0xf8cfad);
      this.hemiLight.groundColor.setHex(0x8c7058);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.setHex(0xffcb94);
      this.keyLight.intensity = 1.9;
      this.fillLight.intensity = 0.55;
      this.playerLamp.intensity = 0;
    } else {
      // Clear crisp after-school golden hour across expanded rooms & corridors!
      this.scene.background = new THREE.Color(0x8c6d74);
      this.scene.fog = new THREE.FogExp2(0x8c6d74, 0.012);
      this.hemiLight.color.setHex(0xf5c39c);
      this.hemiLight.groundColor.setHex(0x5b5066);
      this.hemiLight.intensity = 0.96;
      this.keyLight.color.setHex(0xffc98e);
      this.keyLight.intensity = 1.85;
      this.fillLight.intensity = 0.55;
      this.playerLamp.intensity = 0;
      this.ceilingLights.forEach((m) => m.color.setHex(0xf4f0e4));
      this.lightShafts.forEach((s) => (s.visible = true));
    }
  }

  private syncActors() {
    const aliveIds = new Set(this.snap.players.map((p) => p.id));
    // Remove disconnected actors
    for (const [id, entry] of this.actors.entries()) {
      if (!aliveIds.has(id)) {
        this.actorsGroup.remove(entry.rig.root);
        entry.rig.dispose();
        this.actors.delete(id);
      }
    }

    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const localIsAlive = localPlayer?.alive ?? true;

    for (const p of this.snap.players) {
      const sig = JSON.stringify(p.appearance);
      let entry = this.actors.get(p.id);
      if (!entry || entry.sig !== sig) {
        if (entry) {
          this.actorsGroup.remove(entry.rig.root);
          entry.rig.dispose();
        }
        const rig = buildStudentCharacter(p.appearance, this.textures.contactShadow);
        this.actorsGroup.add(rig.root);
        entry = {
          rig,
          sig,
          walkPhase: Math.random() * 6,
          nextBlinkAt: this.elapsed + 1.8 + Math.random() * 3.5,
          blinkUntil: 0,
        };
        this.actors.set(p.id, entry);
      }

      // Third-person view: local character body is always visible & grounded!
      const isLocal = p.id === this.snap.localPlayerId;
      const isGhost = !p.alive;
      entry.rig.root.visible =
        this.snap.screen !== 'title' &&
        (!isGhost || !localIsAlive || isLocal);
      entry.rig.setGhost(isGhost);
      entry.rig.setCarrying(isGhost ? null : (p.carryingVisualId ?? null));

      if (isLocal) {
        entry.rig.root.position.set(this.localPos.x, 0, this.localPos.z);
        entry.rig.root.rotation.y = this.localPos.yaw;
      } else {
        entry.rig.root.position.lerp(_v3.set(p.x, 0, p.z), 0.25);
        entry.rig.root.rotation.y = p.yaw;
      }
    }
  }

  private syncDynamicMarkers() {
    const showInGame = this.snap.screen === 'playing' || this.snap.screen === 'meeting';
    const activeMap = new Map<string, { x: number; z: number; color: number; stageKey: string }>();
    if (showInGame) {
      for (const t of this.snap.myTasks) {
        if (t.completed) continue;
        const coord = getActiveTaskCoord(t);
        let color = 0xf5ce52;
        if (t.isCarry) {
          if (t.carryStage === 'midway') color = 0x5bc0d4;
          else if (t.carryStage === 'dropoff') color = 0xe8833a;
          else color = 0xf5b942;
        }
        activeMap.set(t.spotId, {
          x: coord.x,
          z: coord.z,
          color,
          stageKey: `${t.carryStage ?? 'reg'}:${coord.x.toFixed(1)},${coord.z.toFixed(1)}`,
        });
      }
    }

    for (const [id, entry] of this.taskMeshes.entries()) {
      const target = activeMap.get(id);
      if (!target || target.stageKey !== entry.stageKey) {
        this.dynamicGroup.remove(entry.group);
        this.taskMeshes.delete(id);
      }
    }
    for (const [id, target] of activeMap.entries()) {
      if (this.taskMeshes.has(id)) continue;
      const m = buildTaskMarker(target.color);
      m.position.set(target.x, 0, target.z);
      this.dynamicGroup.add(m);
      this.taskMeshes.set(id, { group: m, stageKey: target.stageKey });
    }

    // Victim essay-stack props
    const wantedVictims = new Set(
      showInGame ? this.snap.victims.filter((v) => !v.reported).map((v) => v.id) : []
    );
    for (const [id, m] of this.victimMeshes.entries()) {
      if (!wantedVictims.has(id)) {
        this.dynamicGroup.remove(m);
        this.victimMeshes.delete(id);
      }
    }
    if (showInGame) {
      for (const v of this.snap.victims) {
        if (v.reported || this.victimMeshes.has(v.id)) continue;
        const m = buildVictimEssayProp(v.color, v.playerName);
        m.position.set(v.x, 0, v.z);
        this.dynamicGroup.add(m);
        this.victimMeshes.set(v.id, m);
      }
    }

    // Sabotage fix beacons
    const wantedFixes = new Set(
      showInGame && this.snap.sabotage
        ? this.snap.sabotage.requiredSpotIds.filter((id) => !this.snap.sabotage!.fixedSpotIds.includes(id))
        : []
    );
    for (const [id, m] of this.sabotageMeshes.entries()) {
      if (!wantedFixes.has(id)) {
        this.dynamicGroup.remove(m);
        this.sabotageMeshes.delete(id);
      }
    }
    if (showInGame && this.snap.sabotage) {
      const map = MAPS[this.snap.rules.mapId];
      for (const fId of wantedFixes) {
        if (this.sabotageMeshes.has(fId)) continue;
        const spot = map.sabotageFixes.find((s) => s.id === fId);
        if (!spot) continue;
        const m = buildTaskMarker(0xd4655a);
        m.position.set(spot.x, 0, spot.z);
        this.dynamicGroup.add(m);
        this.sabotageMeshes.set(fId, m);
      }
    }

    // Animate sliding classroom doors: tucked wide open normally, shut tightly during door_lock sabotage!
    const locked = new Set(this.snap.sabotage?.lockedDoorIds ?? []);
    for (const [id, entry] of this.doorMeshes.entries()) {
      const isLocked = locked.has(id);
      const panelB = entry.group.getObjectByName('door_panel_b');
      if (panelB) {
        const panelW = entry.width * 0.53;
        const closedX = entry.width / 2 - panelW / 2 - 0.01;
        const openGap = isLocked ? 0 : Math.min(entry.width * 0.42, entry.width * 0.4);
        panelB.position.x = closedX - openGap;
      }
    }
  }

  private syncDebugOverlay() {
    const show = Boolean(this.snap.debugVisualize) && this.snap.screen !== 'title' && this.snap.screen !== 'lobby';
    this.debugGroup.visible = show;
    if (!show) return;

    const envKey = `${this.snap.rules.mapId}:${(this.snap.sabotage?.lockedDoorIds ?? []).join(',')}`;
    // Remove previous path lines cleanly while keeping static collider overlays cached per map
    const pathsToRemove = this.debugGroup.children.filter((c) => c.userData.isPathLine);
    pathsToRemove.forEach((c) => {
      this.debugGroup.remove(c);
      if ((c as THREE.Line).geometry) (c as THREE.Line).geometry.dispose();
    });

    if (this.debugEnvKey !== envKey) {
      this.debugEnvKey = envKey;
      this.clearGroup(this.debugGroup);
      const map = MAPS[this.snap.rules.mapId];
      // Red cylinder visualizing strict emergency button collider
      const emR = map.emergencyRadius ?? DEFAULT_EMERGENCY_RADIUS;
      const emGeo = new THREE.CylinderGeometry(emR, emR, 1.35, 18);
      const emMat = new THREE.MeshBasicMaterial({
        color: 0xff4b42,
        transparent: true,
        opacity: 0.34,
        wireframe: false,
        depthWrite: false,
      });
      const emCyl = new THREE.Mesh(emGeo, emMat);
      emCyl.position.set(map.emergencyButton.x, 0.68, map.emergencyButton.z);
      this.debugGroup.add(emCyl);

      // Cyan wireframe outlines for all formal map colliders
      const cyanMat = new THREE.LineBasicMaterial({ color: 0x3ce0ff });
      const colliders = getMapAllColliders(map, this.snap.sabotage?.lockedDoorIds ?? []);
      for (const b of colliders) {
        const bw = Math.max(0.1, b.maxX - b.minX);
        const bd = Math.max(0.1, b.maxZ - b.minZ);
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(bw, 0.45, bd));
        const wire = new THREE.LineSegments(edges, cyanMat);
        wire.position.set((b.minX + b.maxX) / 2, 0.25, (b.minZ + b.maxZ) / 2);
        this.debugGroup.add(wire);
      }
    }

    // Yellow CPU BFS steering paths
    if (this.snap.debugBotPaths) {
      const pathMat = new THREE.LineBasicMaterial({ color: 0xf5ce52 });
      for (const bp of this.snap.debugBotPaths) {
        if (bp.points.length < 2) continue;
        const pts = bp.points.map((pt) => new THREE.Vector3(pt.x, 0.35, pt.z));
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), pathMat);
        line.userData.isPathLine = true;
        this.debugGroup.add(line);
      }
    }
  }

  private getActiveColliders() {
    if (this.snap.screen === 'lobby' || this.snap.screen === 'title') {
      return { colliders: LOBBY_COLLIDERS, bounds: LOBBY_BOUNDS };
    }
    const map = MAPS[this.snap.rules.mapId];
    return {
      colliders: getMapAllColliders(map, this.snap.sabotage?.lockedDoorIds ?? []),
      bounds: map.bounds,
    };
  }

  private stepSimulation(dt: number) {
    this.elapsed += dt;

    // Gentle sway on curtains
    for (let i = 0; i < this.curtains.length; i++) {
      this.curtains[i].rotation.z = Math.sin(this.elapsed * 0.9 + i * 1.4) * 0.04;
    }

    // Drift dust / sakura petals
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.025;
      this.dustPoints.position.y = Math.sin(this.elapsed * 0.35) * 0.12;
    }
    if (this.sakuraPoints) {
      const attr = this.sakuraPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - dt * 0.75;
        let x = attr.getX(i) + Math.sin(this.elapsed + i) * dt * 0.4;
        if (y < 0.2) {
          y = 7.8;
          x = (Math.random() - 0.5) * 52;
        }
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    }

    // Spin task/sabotage diamonds
    this.taskMeshes.forEach((entry) => {
      entry.group.children.forEach((c) => {
        if (c.userData.spin) {
          c.rotation.y += dt * 1.8;
          c.position.y = 1.28 + Math.sin(this.elapsed * 2.8) * 0.1;
        }
      });
    });
    this.sabotageMeshes.forEach((m) => {
      m.children.forEach((c) => {
        if (c.userData.spin) {
          c.rotation.y += dt * 3.2;
          c.position.y = 1.28 + Math.sin(this.elapsed * 5.0) * 0.14;
        }
      });
    });

    if (this.carryBumpCooldown > 0) this.carryBumpCooldown = Math.max(0, this.carryBumpCooldown - dt);

    // Local player movement: exponential inertia + normalized diagonal + deadzone + sliding AABB collision
    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const localCarryId = localPlayer?.alive ? (localPlayer.carryingVisualId ?? null) : null;
    const maxSpeed = localCarryId ? 5.6 * 0.92 : 5.6;

    // Smooth raw virtual joystick input with 0.12 deadzone to suppress thumb jitter
    const dz = applyJoystickDeadzone(this.joyRaw.x, this.joyRaw.y);
    const joyAlpha = expDampAlpha(18, dt);
    this.joySmooth.x += (dz.x - this.joySmooth.x) * joyAlpha;
    this.joySmooth.y += (dz.y - this.joySmooth.y) * joyAlpha;
    if (Math.hypot(this.joySmooth.x, this.joySmooth.y) < 0.005) {
      this.joySmooth.x = 0;
      this.joySmooth.y = 0;
    }

    let dirX = 0;
    let dirZ = 0;
    if (this.snap.allowMovement && !this.snap.editingBlackboard) {
      let ix = this.joySmooth.x;
      let iy = this.joySmooth.y;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;

      const norm = normalizeMoveInput(ix, iy);
      if (norm.mag > 0.01) {
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        // Move relative to current camera yaw
        dirX = norm.x * cosY + norm.y * sinY;
        dirZ = -norm.x * sinY + norm.y * cosY;
      }
    }

    const inertia = stepVelocityInertia(this.localVel.x, this.localVel.z, dirX, dirZ, maxSpeed, dt);
    this.localVel.x = inertia.vx;
    this.localVel.z = inertia.vz;

    if (inertia.speed > 0.02) {
      const isGhost = localPlayer && !localPlayer.alive && this.snap.screen === 'playing';
      const { colliders, bounds } = this.getActiveColliders();
      if (isGhost) {
        const nx = Math.max(bounds.minX + 0.5, Math.min(bounds.maxX - 0.5, this.localPos.x + this.localVel.x * dt));
        const nz = Math.max(bounds.minZ + 0.5, Math.min(bounds.maxZ - 0.5, this.localPos.z + this.localVel.z * dt));
        this.localPos.x = nx;
        this.localPos.z = nz;
        this.localSpeed = Math.hypot(this.localVel.x, this.localVel.z);
      } else {
        const res = stepSlidingCollision(
          this.localPos.x,
          this.localPos.z,
          this.localVel.x,
          this.localVel.z,
          dt,
          0.42,
          colliders,
          bounds
        );
        if (
          res.bumpDist > 0.045 &&
          this.carryBumpCooldown <= 0 &&
          (localCarryId === 'reagents' || localCarryId === 'tray')
        ) {
          this.carryBumpCooldown = 0.65;
          this.callbacks.onCarryBump?.(Math.min(1, res.bumpDist * 8));
        }
        this.localPos.x = res.x;
        this.localPos.z = res.z;
        this.localVel.x = res.vx;
        this.localVel.z = res.vz;
        this.localSpeed = Math.hypot(res.vx, res.vz);
      }
    } else {
      this.localSpeed = 0;
    }

    const moving = this.localSpeed > 0.18;
    const speedRatio = Math.min(1, this.localSpeed / maxSpeed);

    // Smoothly turn character body to face movement direction in 3rd-person view
    if (this.localSpeed > 0.25 && !this.snap.editingBlackboard) {
      const targetYaw = Math.atan2(this.localVel.x, this.localVel.z);
      this.localPos.yaw = lerpAngle(this.localPos.yaw, targetYaw, expDampAlpha(14, dt));
    }

    // Synced walk cycle bob, footstep audio & pooled foot dust puffs
    if (moving) {
      this.bobPhase += dt * (4.5 + speedRatio * 7.2);
      this.footstepAccum += this.localSpeed * dt;
      if (this.footstepAccum >= 1.72) {
        this.footstepAccum = 0;
        const isOutdoor = this.currentEnvKey !== 'lobby' && MAPS[this.snap.rules.mapId].outdoor;
        schoolAudio.playFootstep(isOutdoor);
        this.emitFootDust(this.localPos.x, this.localPos.z, speedRatio);
      }
      this.footDustEmitAccum += dt * speedRatio;
      if (speedRatio > 0.35 && this.footDustEmitAccum >= 0.14) {
        this.footDustEmitAccum = 0;
        this.emitFootDust(this.localPos.x, this.localPos.z, speedRatio);
      }
    } else {
      this.footstepAccum = Math.min(this.footstepAccum, 0.9);
    }
    this.updateFootDust(dt);

    // Smooth inertial drag rotation for 3rd-person camera
    if (!this.pointerDragging && !this.touchDragging) {
      if (Math.abs(this.camYawVel) > 1e-4 || Math.abs(this.camPitchVel) > 1e-4) {
        this.targetCamYaw += this.camYawVel * dt;
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + this.camPitchVel * dt, -0.82, 0.32);
        const dragDecay = Math.exp(-9.5 * dt);
        this.camYawVel *= dragDecay;
        this.camPitchVel *= dragDecay;
      }
    }
    this.camYaw = expDamp(this.camYaw, this.targetCamYaw, 15.5, dt);
    this.camPitch = expDamp(this.camPitch, this.targetCamPitch, 15.5, dt);

    // Update lamp to follow player
    this.playerLamp.position.set(this.localPos.x, 2.5, this.localPos.z);

    // Animate all student rigs
    for (const p of this.snap.players) {
      const entry = this.actors.get(p.id);
      if (!entry) continue;
      const isLocal = p.id === this.snap.localPlayerId;
      const isMoving = isLocal ? moving : p.moving;
      const actorSpeedScale = isLocal ? Math.max(0.25, speedRatio) : 1.0;
      const isWriting = p.editingBoard || (isLocal && this.snap.editingBlackboard);
      const isCarrying = Boolean(entry.rig.carryingVisualId) && p.alive;

      if (isLocal) {
        entry.rig.root.visible = this.snap.screen !== 'title';
        entry.rig.root.position.set(this.localPos.x, 0, this.localPos.z);
        entry.rig.root.rotation.y = this.localPos.yaw;
      } else {
        entry.rig.root.position.lerp(_v3.set(p.x, 0, p.z), expDampAlpha(10, dt));
        entry.rig.root.rotation.y = lerpAngle(entry.rig.root.rotation.y, p.yaw, expDampAlpha(9, dt));
      }

      // Natural periodic blinking animation!
      if (this.elapsed >= entry.nextBlinkAt) {
        entry.blinkUntil = this.elapsed + 0.13;
        entry.nextBlinkAt = this.elapsed + 2.8 + Math.random() * 3.2;
      }
      entry.rig.setBlink(this.elapsed < entry.blinkUntil);

      if (isWriting) {
        // Host chalk-writing animation facing blackboard!
        entry.rig.root.position.set(0, 0, -4.18);
        entry.rig.root.rotation.y = Math.PI;
        entry.rig.armR.rotation.x = -1.35 + Math.sin(this.elapsed * 5.2) * 0.14;
        entry.rig.armR.rotation.z = Math.cos(this.elapsed * 3.8) * 0.18;
        entry.rig.elbowR.rotation.x = -0.35;
        entry.rig.armL.rotation.x = -0.25;
        entry.rig.armL.rotation.z = 0.1;
        entry.rig.elbowL.rotation.x = -0.15;
        entry.rig.legL.rotation.x = 0;
        entry.rig.legR.rotation.x = 0;
        entry.rig.kneeL.rotation.x = 0;
        entry.rig.kneeR.rotation.x = 0;
        entry.rig.bodyGroup.position.y = Math.sin(this.elapsed * 2.2) * 0.012;
      } else if (isMoving) {
        entry.walkPhase += dt * (isCarrying ? 10.2 : 11.2) * actorSpeedScale;
        const s = Math.sin(entry.walkPhase) * actorSpeedScale;
        entry.rig.legL.rotation.x = s * (isCarrying ? 0.44 : 0.5);
        entry.rig.legR.rotation.x = -s * (isCarrying ? 0.44 : 0.5);
        entry.rig.kneeL.rotation.x = Math.max(0, -s) * 0.62;
        entry.rig.kneeR.rotation.x = Math.max(0, s) * 0.62;
        if (isCarrying) {
          entry.rig.armL.rotation.x = -0.82 + Math.sin(entry.walkPhase) * 0.04;
          entry.rig.armR.rotation.x = -0.82 - Math.sin(entry.walkPhase) * 0.04;
          entry.rig.armL.rotation.z = 0.18;
          entry.rig.armR.rotation.z = -0.18;
          entry.rig.elbowL.rotation.x = -0.68;
          entry.rig.elbowR.rotation.x = -0.68;
          entry.rig.carryAnchor.position.y = 0.78 + Math.abs(Math.cos(entry.walkPhase)) * 0.025 * actorSpeedScale;
          entry.rig.carryAnchor.rotation.z = s * 0.035;
        } else {
          entry.rig.armL.rotation.x = -s * 0.44;
          entry.rig.armR.rotation.x = s * 0.44;
          entry.rig.armL.rotation.z = 0.1;
          entry.rig.armR.rotation.z = -0.1;
          entry.rig.elbowL.rotation.x = -0.18 - Math.max(0, -s) * 0.25;
          entry.rig.elbowR.rotation.x = -0.18 - Math.max(0, s) * 0.25;
        }
        entry.rig.bodyGroup.position.y = Math.abs(Math.cos(entry.walkPhase)) * 0.038 * actorSpeedScale;
        if (entry.rig.hairTailGroup) {
          entry.rig.hairTailGroup.rotation.x = 0.18 + Math.abs(s) * 0.16;
          entry.rig.hairTailGroup.rotation.z = s * 0.12;
        }
      } else {
        // Gentle idle breathing & hair sway
        const settle = Math.exp(-10 * dt);
        entry.rig.legL.rotation.x *= settle;
        entry.rig.legR.rotation.x *= settle;
        entry.rig.kneeL.rotation.x *= settle;
        entry.rig.kneeR.rotation.x *= settle;
        if (isCarrying) {
          entry.rig.armL.rotation.x = THREE.MathUtils.lerp(entry.rig.armL.rotation.x, -0.82, 1 - settle);
          entry.rig.armR.rotation.x = THREE.MathUtils.lerp(entry.rig.armR.rotation.x, -0.82, 1 - settle);
          entry.rig.armL.rotation.z = THREE.MathUtils.lerp(entry.rig.armL.rotation.z, 0.18, 1 - settle);
          entry.rig.armR.rotation.z = THREE.MathUtils.lerp(entry.rig.armR.rotation.z, -0.18, 1 - settle);
          entry.rig.elbowL.rotation.x = THREE.MathUtils.lerp(entry.rig.elbowL.rotation.x, -0.68, 1 - settle);
          entry.rig.elbowR.rotation.x = THREE.MathUtils.lerp(entry.rig.elbowR.rotation.x, -0.68, 1 - settle);
          entry.rig.carryAnchor.position.y = 0.78 + Math.sin(this.elapsed * 2.2 + entry.walkPhase) * 0.008;
          entry.rig.carryAnchor.rotation.z *= settle;
        } else {
          entry.rig.armL.rotation.x *= settle;
          entry.rig.armR.rotation.x *= settle;
          entry.rig.armL.rotation.z = THREE.MathUtils.lerp(entry.rig.armL.rotation.z, 0.1, 1 - settle);
          entry.rig.armR.rotation.z = THREE.MathUtils.lerp(entry.rig.armR.rotation.z, -0.1, 1 - settle);
          entry.rig.elbowL.rotation.x = THREE.MathUtils.lerp(entry.rig.elbowL.rotation.x, -0.08, 1 - settle);
          entry.rig.elbowR.rotation.x = THREE.MathUtils.lerp(entry.rig.elbowR.rotation.x, -0.08, 1 - settle);
        }
        entry.rig.bodyGroup.position.y = Math.sin(this.elapsed * 2.0 + entry.walkPhase) * 0.012;
        if (entry.rig.hairTailGroup) {
          entry.rig.hairTailGroup.rotation.x = Math.sin(this.elapsed * 1.6 + entry.walkPhase) * 0.04;
          entry.rig.hairTailGroup.rotation.z = Math.cos(this.elapsed * 1.2 + entry.walkPhase) * 0.045;
        }
      }
    }

    // Report local position at ~12Hz
    this.moveReportAccum += dt;
    if (this.moveReportAccum >= 0.08 && this.snap.screen !== 'title') {
      this.moveReportAccum = 0;
      const roomName =
        this.currentEnvKey === 'lobby'
          ? '2年B組（放課後）'
          : getRoomNameAt(MAPS[this.snap.rules.mapId], this.localPos.x, this.localPos.z);
      this.callbacks.onLocalMove(this.localPos.x, this.localPos.z, this.localPos.yaw, moving, roomName);
    }

    // Smooth camera choreography
    const damp = expDampAlpha(10, dt);
    if (this.snap.screen === 'title') {
      // Gentle atmospheric sunset classroom pan showcasing blackboard, sliding door, sunset window & ceiling lamps
      const px = Math.sin(this.elapsed * 0.2) * 1.4 - 0.1;
      const pz = 5.45 + Math.cos(this.elapsed * 0.16) * 0.35;
      this.camera.position.lerp(_camPos.set(px, 2.28, pz), damp * 0.6);
      this.camera.lookAt(_camTarget.set(0.85, 1.85, -3.5));
    } else if (this.snap.editingBlackboard && this.currentEnvKey === 'lobby') {
      // Smooth zoom right up to the live chalk blackboard!
      this.camera.position.lerp(_camPos.set(0, 2.25, -0.35), damp);
      this.camera.lookAt(_camTarget.set(0, 2.22, -5.0));
    } else if (this.faceInspectMode) {
      // Front-facing inspection camera (shows your full friendly character AND held 3D carry item!)
      const fx = Math.sin(this.localPos.yaw);
      const fz = Math.cos(this.localPos.yaw);
      const dist = 3.15;
      const cx = this.localPos.x + fx * dist;
      const cz = this.localPos.z + fz * dist;
      this.camera.position.lerp(_camPos.set(cx, 1.48, cz), damp);
      this.camera.lookAt(_camTarget.set(this.localPos.x, 1.05, this.localPos.z));
    } else {
      // Third-person over-the-shoulder chase camera with velocity look-ahead,
      // subtle micro-bob, gentle corridor lift, and asymmetric raycast pull-in/out.
      const baseDist = this.currentEnvKey === 'lobby' ? 4.05 : 4.65;
      const microBobY = moving ? Math.abs(Math.sin(this.bobPhase)) * 0.02 * speedRatio : 0;

      // Subtle right-shoulder offset in gameplay so the character never blocks the hallway ahead
      const shoulderMag = this.currentEnvKey === 'lobby' ? 0 : 0.42;
      const rightX = Math.cos(this.camYaw) * shoulderMag;
      const rightZ = -Math.sin(this.camYaw) * shoulderMag;

      // Subtle look-ahead in direction of travel (clamped so it never whips around)
      const leadX = THREE.MathUtils.clamp(this.localVel.x * 0.22, -0.85, 0.85);
      const leadZ = THREE.MathUtils.clamp(this.localVel.z * 0.22, -0.85, 0.85);
      const targetFocusX = this.localPos.x + leadX + rightX;
      const targetFocusY = (this.currentEnvKey === 'lobby' ? 1.24 : 1.32) + microBobY;
      const targetFocusZ = this.localPos.z + leadZ + rightZ;

      const focusAlpha = expDampAlpha(9.5, dt);
      this.camFocus.x += (targetFocusX - this.camFocus.x) * focusAlpha;
      this.camFocus.y += (targetFocusY - this.camFocus.y) * focusAlpha;
      this.camFocus.z += (targetFocusZ - this.camFocus.z) * focusAlpha;

      const cosP = Math.cos(this.camPitch);
      const dirBackX = Math.sin(this.camYaw) * cosP;
      const dirBackY = -Math.sin(this.camPitch);
      const dirBackZ = Math.cos(this.camYaw) * cosP;

      // Raycast along XZ backward direction to avoid walls & corners cleanly
      const horizLen = Math.hypot(dirBackX, dirBackZ);
      let desiredDist = baseDist;
      if (horizLen > 1e-4) {
        const rx = dirBackX / horizLen;
        const rz = dirBackZ / horizLen;
        const maxRayDist = baseDist * horizLen;
        const { colliders } = this.getActiveColliders();
        let minHit = maxRayDist;
        for (const box of colliders) {
          if (box.solidCamera === false) continue;
          const hit = rayAABBIntersection(this.localPos.x, this.localPos.z, rx, rz, minHit, box);
          if (hit !== null && hit < minHit) {
            minHit = hit;
          }
        }
        desiredDist = Math.max(1.3, Math.min(baseDist, (minHit - 0.26) / horizLen));
      }

      // Asymmetric smoothing: snap inward swiftly, glide back outward gently
      this.camDist = smoothCameraDistanceAsymmetric(this.camDist, desiredDist, dt);

      // Gentle height lift when a rear wall pulls the camera close, preserving the sightline ahead
      const wallLiftY =
        this.currentEnvKey === 'lobby' ? 0 : Math.max(0, (2.6 - this.camDist) * 0.22);

      const desiredCamX = this.camFocus.x + dirBackX * this.camDist;
      const desiredCamY = Math.max(
        1.15,
        Math.min(3.1, this.camFocus.y + dirBackY * this.camDist + wallLiftY)
      );
      const desiredCamZ = this.camFocus.z + dirBackZ * this.camDist;

      const posAlpha = expDampAlpha(13.5, dt);
      this.camWorldPos.x += (desiredCamX - this.camWorldPos.x) * posAlpha;
      this.camWorldPos.y += (desiredCamY - this.camWorldPos.y) * posAlpha;
      this.camWorldPos.z += (desiredCamZ - this.camWorldPos.z) * posAlpha;

      this.camera.position.copy(this.camWorldPos);
      this.camera.lookAt(this.camFocus);
    }

    // Project 3D name labels & speech bubbles (throttled ~12Hz)
    this.labelAccum += dt;
    if (this.labelAccum >= 0.08 && this.snap.screen !== 'title') {
      this.labelAccum = 0;
      this.camera.updateMatrixWorld();
      this.emitLabels();
    }
  }

  private emitLabels() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const now = Date.now();
    const out: LabelProjection[] = [];
    const localPlayer = this.snap.players.find((p) => p.id === this.snap.localPlayerId);
    const localIsAlive = localPlayer?.alive ?? true;

    for (const p of this.snap.players) {
      const isLocal = p.id === this.snap.localPlayerId;
      // Show own name tag only when actively speaking (never over forehead in face inspection)
      if (isLocal && !this.snap.editingBlackboard && !(p.bubbleUntil && p.bubbleUntil > now)) continue;
      if (!p.alive && localIsAlive && !isLocal) continue;
      const entry = this.actors.get(p.id);
      if (!entry) continue;
      _v3.copy(entry.rig.root.position);
      _v3.y += 1.82;
      const dist = _v3.distanceTo(this.camera.position);
      if (dist > 28) continue;

      _v3b.copy(_v3).project(this.camera);
      if (_v3b.z < -1 || _v3b.z > 1) continue;

      const sx = (_v3b.x * 0.5 + 0.5) * w;
      const sy = (-_v3b.y * 0.5 + 0.5) * h;
      const opacity = THREE.MathUtils.clamp(1.25 - dist / 24, 0.25, 1);
      const scale = THREE.MathUtils.clamp(1.08 - dist * 0.022, 0.72, 1.0);

      out.push({
        id: p.id,
        name: p.name,
        color: p.appearance.color,
        x: sx,
        y: sy,
        opacity,
        scale,
        alive: p.alive,
        isHost: p.isHost,
        isLocal: p.id === this.snap.localPlayerId,
        bubbleText: p.bubbleUntil && p.bubbleUntil > now ? p.bubbleText : undefined,
      });
    }

    // Victim body labels
    for (const v of this.snap.victims) {
      if (v.reported) continue;
      _v3.set(v.x, 2.0, v.z);
      const dist = _v3.distanceTo(this.camera.position);
      if (dist > 22) continue;
      _v3b.copy(_v3).project(this.camera);
      if (_v3b.z < -1 || _v3b.z > 1) continue;
      out.push({
        id: `victim_${v.id}`,
        name: `${v.playerName}（反省文中）`,
        color: '#d4655a',
        x: (_v3b.x * 0.5 + 0.5) * w,
        y: (-_v3b.y * 0.5 + 0.5) * h,
        opacity: THREE.MathUtils.clamp(1.2 - dist / 20, 0.35, 1),
        scale: 0.9,
        alive: false,
        isHost: false,
        isLocal: false,
        isVictim: true,
      });
    }

    this.callbacks.onLabelsUpdate(out);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = clampDeltaTime(rawDt);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys.add(e.code);

    if ((this.snap.screen === 'lobby' || this.snap.screen === 'playing') && e.code === 'KeyV') {
      this.toggleFaceInspectMode();
    }

    if (this.snap.screen === 'playing') {
      if (e.code === 'KeyE') this.callbacks.onQuickAction('task');
      if (e.code === 'KeyR') this.callbacks.onQuickAction('report');
      if (e.code === 'KeyQ') this.callbacks.onQuickAction('kill');
      if (e.code === 'KeyF') this.callbacks.onQuickAction('emergency');
      if (e.code === 'KeyC') this.callbacks.onQuickAction('photo');
      if (e.code === 'KeyM') this.callbacks.onToggleFullMap?.();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.pointerDragging = false;
    this.activePointerId = null;
    this.touchDragging = false;
    this.activeTouchId = null;
    this.joyRaw.x = 0;
    this.joyRaw.y = 0;
    this.joySmooth.x = 0;
    this.joySmooth.y = 0;
  };

  private onVisibilityChange = () => {
    if (!document.hidden) {
      this.lastTime = performance.now();
    } else {
      this.keys.clear();
      this.pointerDragging = false;
      this.touchDragging = false;
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    schoolAudio.unlock();
    if (e.pointerType === 'touch') return; // handled by right-half touch handlers
    if (!this.snap.allowMovement || this.snap.editingBlackboard) return;
    this.pointerDragging = true;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYawVel = 0;
    this.camPitchVel = 0;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDragging || this.activePointerId !== e.pointerId) return;
    if (!this.snap.allowMovement || this.snap.editingBlackboard) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0052 * this.snap.cameraSensitivity;
    this.targetCamYaw -= dx * sens;
    this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch - dy * sens, -0.82, 0.32);
    // Feed subtle inertia velocity for smooth glide on release
    this.camYawVel = -dx * sens * 26;
    this.camPitchVel = -dy * sens * 18;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.activePointerId !== e.pointerId) return;
    this.pointerDragging = false;
    this.activePointerId = null;
  };

  private onTouchStart = (e: TouchEvent) => {
    if (e.target !== this.renderer.domElement) return;
    schoolAudio.unlock();
    const t = Array.from(e.changedTouches).find((tt) => tt.clientX > window.innerWidth * 0.42);
    if (!t) return;
    this.touchDragging = true;
    this.activeTouchId = t.identifier;
    this.lastTouchX = t.clientX;
    this.lastTouchY = t.clientY;
    this.camYawVel = 0;
    this.camPitchVel = 0;
  };

  private onTouchMove = (e: TouchEvent) => {
    if (!this.touchDragging || this.activeTouchId === null) return;
    const t = Array.from(e.changedTouches).find((tt) => tt.identifier === this.activeTouchId);
    if (!t) return;
    const dx = t.clientX - this.lastTouchX;
    const dy = t.clientY - this.lastTouchY;
    this.lastTouchX = t.clientX;
    this.lastTouchY = t.clientY;
    const sens = 0.0062 * this.snap.cameraSensitivity;
    this.targetCamYaw -= dx * sens;
    this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch - dy * sens, -0.82, 0.32);
    this.camYawVel = -dx * sens * 24;
    this.camPitchVel = -dy * sens * 16;
  };

  private onTouchEnd = (e: TouchEvent) => {
    if (this.activeTouchId === null) return;
    const ended = Array.from(e.changedTouches).some((tt) => tt.identifier === this.activeTouchId);
    if (ended) {
      this.touchDragging = false;
      this.activeTouchId = null;
    }
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.addEventListener('touchstart', this.onTouchStart, { passive: true });
    window.addEventListener('touchmove', this.onTouchMove, { passive: true });
    window.addEventListener('touchend', this.onTouchEnd);
    window.addEventListener('touchcancel', this.onTouchEnd);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
    this.resizeObserver.observe(this.container);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('touchcancel', this.onTouchEnd);
    this.resizeObserver?.disconnect();

    this.actors.forEach((entry) => entry.rig.dispose());
    this.actors.clear();
    this.clearGroup(this.worldGroup);
    this.clearGroup(this.dynamicGroup);
    this.clearGroup(this.particlesGroup);
    this.clearGroup(this.debugGroup);
    this.textures.dispose();
    this.renderer.dispose();
  }
}
