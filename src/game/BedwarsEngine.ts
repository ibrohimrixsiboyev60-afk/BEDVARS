import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ActiveProjectile,
  BlockType,
  GameSettings,
  HotbarItemId,
  PlayerState,
  ResourceType,
  RoomSnapshot,
  TeamId,
  Vec3,
} from '../../shared/types';
import { BLOCK_BREAK_TIME, TEAM_META } from '../../shared/catalog';
import { blockKey, buildBedwarsWorld, WORLD_MIN_Y } from '../../shared/map';
import { createVoxelMaterialLibrary, VoxelMaterialLibrary } from './textures';
import {
  AvatarRig,
  buildBedModel,
  buildCloudCluster,
  buildGeneratorModel,
  buildPlayerAvatar,
  buildShopStall,
  buildSwordMesh,
  updateNameTagSprite,
} from './models';
import { soundEngine } from './audio';

export type SceneMode = 'menu' | 'lobby' | 'playing';

export interface EngineCallbacks {
  onMove: (payload: {
    x: number;
    y: number;
    z: number;
    rotationY: number;
    rotationX: number;
    sprinting: boolean;
  }) => void;
  onAttackPlayer: (targetId: string) => void;
  onPlaceBlock: (x: number, y: number, z: number, kind: 'wool' | 'wood' | 'stone' | 'end_stone' | 'tnt') => void;
  onBreakBlock: (x: number, y: number, z: number) => void;
  onThrowFireball: (dx: number, dy: number, dz: number) => void;
  onUseApple: () => void;
  onPointerLockChange: (locked: boolean) => void;
  onBreakProgress: (progress: number) => void;
  onCrouchChange?: (crouching: boolean) => void;
  onFps: (fps: number) => void;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class BedwarsEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private matLib: VoxelMaterialLibrary;
  private blockGeo = new THREE.BoxGeometry(1, 1, 1);
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);

  // World state
  private blocks = new Map<string, BlockType>();
  private blockMeshes = new Map<string, THREE.Mesh>();
  private staticInstancedGroup = new THREE.Group();
  private dynamicBlockGroup = new THREE.Group();
  private beds = new Map<TeamId, THREE.Group>();
  private generators = new Map<string, { group: THREE.Group; crystal: THREE.Mesh; ring: THREE.Mesh }>();
  private resourceMeshes = new Map<string, THREE.Mesh>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private avatars = new Map<string, AvatarRig>();
  private clouds: THREE.Group[] = [];
  private particles: Particle[] = [];
  private lobbyPlatform = new THREE.Group();
  private fpHandGroup = new THREE.Group();
  private fpHeldMesh: THREE.Object3D | null = null;
  private fpHeldId: string = '';
  private targetHighlight: THREE.LineSegments;
  private raycaster = new THREE.Raycaster();
  private centerNdc = new THREE.Vector2(0, 0);

  // Scene mode & network snapshot
  private mode: SceneMode = 'menu';
  private localUserId: string | null = null;
  private room: RoomSnapshot | null = null;
  private settings: GameSettings = {
    musicEnabled: true,
    soundEnabled: true,
    musicVolume: 0.25,
    soundVolume: 0.65,
    sensitivity: 1.0,
    quality: 'high',
    showFps: false,
  };

  // First-person player kinematics
  private playerPos = new THREE.Vector3(0, 1.2, 32);
  private playerVel = new THREE.Vector3(0, 0, 0);
  private yaw = 0;
  private pitch = -0.05;
  private grounded = false;
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private isLeftDown = false;
  private breakingKey: string | null = null;
  private breakElapsed = 0;
  private swingTime = 0;
  private walkBob = 0;
  private crouchOffset = 0;
  private isCrouching = false;
  private touchCrouch = false;
  private lastMoveSentAt = 0;
  private activeHotbarItem: HotbarItemId = 'wooden_sword';

  // Loop management
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private menuAngle = 0.65;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private sunLight: THREE.DirectionalLight;
  private fireworkTimer = 0;
  private raycastHitMeshes: THREE.Object3D[] = [];
  private raycastMapDirty = true;

  // Bindings for cleanup
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onPointerLockBound: () => void;
  private onContextMenuBound: (e: MouseEvent) => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6fbef7');
    this.scene.fog = new THREE.Fog('#9bd3fb', 58, 165);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 260);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss gracefully
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    // Studio environment reflection for gleaming metal swords & diamond/emerald generators
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Lighting rig: warm golden sunlight + cool sky/earth hemisphere fill + gentle rim
    const hemi = new THREE.HemisphereLight(0xdff2ff, 0x4b6a46, 0.78);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    this.sunLight.position.set(42, 68, 34);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.45);
    rim.position.set(-40, 26, -38);
    this.scene.add(rim);

    // Sky gradient dome + stylized voxel sun
    this.buildSkyAndSun();

    // Procedural voxel materials
    this.matLib = createVoxelMaterialLibrary(this.renderer.capabilities.getMaxAnisotropy());

    this.scene.add(this.staticInstancedGroup);
    this.scene.add(this.dynamicBlockGroup);

    // Build floating archipelago & props
    this.buildWorld();
    this.buildLobbyPlatform();
    this.buildClouds();

    // Target block wireframe highlight
    const hlGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const hlMat = new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.72 });
    this.targetHighlight = new THREE.LineSegments(hlGeo, hlMat);
    this.targetHighlight.visible = false;
    this.scene.add(this.targetHighlight);

    // First-person held item rig mounted to camera
    this.fpHandGroup.position.set(0.42, -0.34, -0.58);
    this.camera.add(this.fpHandGroup);
    this.updateFirstPersonItem('wooden_sword');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input listeners
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onPointerLockBound = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.callbacks.onPointerLockChange(this.pointerLocked);
    };
    this.onContextMenuBound = (e) => {
      if (this.mode === 'playing') e.preventDefault();
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    document.addEventListener('pointerlockchange', this.onPointerLockBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);

    this.lastTime = performance.now();
    this.tick();
  }

  private buildSkyAndSun() {
    // Gradient sky dome shader (no external skybox 404s!)
    const skyGeo = new THREE.SphereGeometry(200, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#2577d9') },
        midColor: { value: new THREE.Color('#6fbef7') },
        horizonColor: { value: new THREE.Color('#d8f0ff') },
        bottomColor: { value: new THREE.Color('#8ec4ef') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = horizonColor;
          if (h > 0.0) {
            col = mix(horizonColor, midColor, smoothstep(0.0, 0.25, h));
            col = mix(col, topColor, smoothstep(0.25, 0.8, h));
          } else {
            col = mix(horizonColor, bottomColor, smoothstep(0.0, -0.5, h));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Glowing Minecraft-inspired square sun
    const sunDisc = new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 2),
      new THREE.MeshBasicMaterial({ color: 0xfff8d6 }),
    );
    sunDisc.position.set(78, 86, 62);
    sunDisc.lookAt(0, 0, 0);
    this.scene.add(sunDisc);
  }

  private buildWorld() {
    const bp = buildBedwarsWorld();
    this.blocks = bp.blocks;

    // Group initial world blocks by type into InstancedMesh for ultra-fast draw calls
    const byType = new Map<BlockType, Vec3[]>();
    for (const [k, type] of bp.blocks.entries()) {
      const [x, y, z] = k.split(',').map(Number);
      let list = byType.get(type);
      if (!list) {
        list = [];
        byType.set(type, list);
      }
      list.push({ x, y, z });
    }

    for (const [type, positions] of byType.entries()) {
      const mat = this.matLib.get(type);
      const isSingleMat = !Array.isArray(mat);
      if (isSingleMat && positions.length > 8) {
        const inst = new THREE.InstancedMesh(this.blockGeo, mat, positions.length);
        inst.receiveShadow = true;
        inst.castShadow = !this.isSoftwareGl && positions.length < 250;
        positions.forEach((p, idx) => {
          _mat4.makeTranslation(p.x, p.y, p.z);
          inst.setMatrixAt(idx, _mat4);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        this.staticInstancedGroup.add(inst);
      } else {
        // Multi-face blocks (grass, log) or small counts use regular meshes
        for (const p of positions) {
          this.addBlockMesh(p.x, p.y, p.z, type, true);
        }
      }
    }

    // Build team beds & shop stalls
    (['red', 'blue', 'green', 'yellow'] as TeamId[]).forEach((teamId) => {
      const t = bp.teams[teamId];
      const bed = buildBedModel(teamId, t.bedFacing);
      bed.position.set(t.bedPos.x, t.bedPos.y - 0.5, t.bedPos.z);
      bed.userData = { isBed: true, team: teamId };
      this.scene.add(bed);
      this.beds.set(teamId, bed);

      const shop = buildShopStall(teamId);
      shop.position.set(t.shopPos.x, t.shopPos.y - 0.5, t.shopPos.z);
      shop.lookAt(0, t.shopPos.y - 0.5, 0);
      this.scene.add(shop);
    });

    // Build generators
    for (const gen of bp.generators) {
      // Avoid duplicating crystal on team iron+gold shared pad
      const key = `${gen.position.x.toFixed(1)},${gen.position.z.toFixed(1)}`;
      if (gen.type === 'gold' && this.generators.has(`pad_${key}`)) continue;
      const gModel = buildGeneratorModel(gen.type);
      gModel.group.position.set(gen.position.x, gen.position.y - 0.7, gen.position.z);
      this.scene.add(gModel.group);
      this.generators.set(gen.type === 'iron' ? `pad_${key}` : gen.id, gModel);
    }

    this.raycastMapDirty = true;
  }

  private buildLobbyPlatform() {
    // Dedicated sky-lobby island far above center for pre-game player avatars
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(14, 1, 14),
      this.matLib.get('stone'),
    );
    platform.position.set(0, 32, 0);
    platform.receiveShadow = true;
    this.lobbyPlatform.add(platform);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(14.4, 0.35, 14.4),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.6 }),
    );
    trim.position.set(0, 31.6, 0);
    this.lobbyPlatform.add(trim);

    // 4 Corner team beacons on lobby deck
    const corners: Array<[number, number, TeamId]> = [
      [-5.5, 5.5, 'red'],
      [5.5, -5.5, 'blue'],
      [5.5, 5.5, 'green'],
      [-5.5, -5.5, 'yellow'],
    ];
    for (const [cx, cz, tid] of corners) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 3.2, 0.8),
        new THREE.MeshStandardMaterial({ color: TEAM_META[tid].hex, roughness: 0.5 }),
      );
      pillar.position.set(cx, 34.1, cz);
      this.lobbyPlatform.add(pillar);
    }
    this.lobbyPlatform.visible = false;
    this.scene.add(this.lobbyPlatform);
  }

  private buildClouds() {
    for (let i = 0; i < 16; i++) {
      const c = buildCloudCluster();
      const angle = (i / 16) * Math.PI * 2;
      const dist = 36 + Math.random() * 58;
      c.position.set(Math.cos(angle) * dist, 18 + Math.random() * 24, Math.sin(angle) * dist);
      c.userData = { speed: 1.2 + Math.random() * 1.4 };
      this.scene.add(c);
      this.clouds.push(c);
    }
  }

  private addBlockMesh(x: number, y: number, z: number, type: BlockType, isStatic = false) {
    const k = blockKey(x, y, z);
    const existing = this.blockMeshes.get(k);
    if (existing) {
      if (existing.userData.blockType === type) return;
      this.dynamicBlockGroup.remove(existing);
      this.blockMeshes.delete(k);
    }
    const mesh = new THREE.Mesh(this.blockGeo, this.matLib.get(type));
    mesh.position.set(x, y, z);
    mesh.castShadow = !this.isSoftwareGl && !isStatic;
    mesh.receiveShadow = true;
    mesh.userData = { bx: x, by: y, bz: z, blockType: type, isBlock: true };
    this.dynamicBlockGroup.add(mesh);
    this.blockMeshes.set(k, mesh);
    this.raycastMapDirty = true;
  }

  private removeBlockMesh(x: number, y: number, z: number) {
    const k = blockKey(x, y, z);
    this.blocks.delete(k);
    const existing = this.blockMeshes.get(k);
    if (existing) {
      this.dynamicBlockGroup.remove(existing);
      this.blockMeshes.delete(k);
      this.raycastMapDirty = true;
    }
    // Note: static instanced island blocks are protected server-side,
    // so only breakable leaves/dynamic blocks need visual removal.
  }

  resetWorld() {
    // Remove all placed/dynamic block meshes
    while (this.dynamicBlockGroup.children.length > 0) {
      this.dynamicBlockGroup.remove(this.dynamicBlockGroup.children[0]);
    }
    this.blockMeshes.clear();

    // Clear dropped resources and projectiles
    for (const mesh of this.resourceMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.resourceMeshes.clear();
    for (const mesh of this.projectileMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.projectileMeshes.clear();

    // Restore original world block map and non-instanced blocks
    const bp = buildBedwarsWorld();
    this.blocks = bp.blocks;
    const byType = new Map<BlockType, Vec3[]>();
    for (const [k, type] of bp.blocks.entries()) {
      const [x, y, z] = k.split(',').map(Number);
      let list = byType.get(type);
      if (!list) {
        list = [];
        byType.set(type, list);
      }
      list.push({ x, y, z });
    }
    for (const [type, positions] of byType.entries()) {
      const mat = this.matLib.get(type);
      const isSingleMat = !Array.isArray(mat);
      if (!(isSingleMat && positions.length > 8)) {
        for (const p of positions) {
          this.addBlockMesh(p.x, p.y, p.z, type, true);
        }
      }
    }

    // Restore all beds visible
    for (const bed of this.beds.values()) {
      bed.visible = true;
    }

    this.raycastMapDirty = true;
  }

  setMode(mode: SceneMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.lobbyPlatform.visible = mode === 'lobby';
    this.fpHandGroup.visible = mode === 'playing';
    this.targetHighlight.visible = false;

    if (mode !== 'playing') {
      this.exitPointerLock();
    } else if (this.room && this.localUserId) {
      const me = this.room.players.find((p) => p.id === this.localUserId);
      if (me) {
        this.playerPos.set(me.position.x, me.position.y, me.position.z);
        this.yaw = me.rotationY;
        this.pitch = 0;
        this.playerVel.set(0, 0, 0);
      }
    }
  }

  setLocalUserId(id: string | null) {
    this.localUserId = id;
  }

  setSettings(settings: GameSettings) {
    this.settings = settings;
    soundEngine.configure(settings);
    const pixelRatio =
      this.isSoftwareGl
        ? 1
        : settings.quality === 'low'
        ? 1
        : settings.quality === 'medium'
        ? Math.min(window.devicePixelRatio || 1, 1.5)
        : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pixelRatio);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.quality !== 'low';
  }

  setActiveHotbarItem(item: HotbarItemId) {
    this.activeHotbarItem = item;
    this.updateFirstPersonItem(item);
  }

  private updateFirstPersonItem(item: HotbarItemId) {
    if (this.fpHeldId === item) return;
    this.fpHeldId = item;
    if (this.fpHeldMesh) {
      this.fpHandGroup.remove(this.fpHeldMesh);
      this.fpHeldMesh = null;
    }

    if (item.endsWith('sword')) {
      const sword = buildSwordMesh(item as 'wooden_sword' | 'stone_sword' | 'iron_sword' | 'diamond_sword');
      sword.scale.setScalar(0.85);
      sword.rotation.set(-0.35, -0.35, 0.25);
      sword.position.set(0, -0.1, 0);
      this.fpHeldMesh = sword;
    } else if (item === 'wool' || item === 'wood' || item === 'stone' || item === 'end_stone' || item === 'tnt') {
      const teamId = this.room?.players.find((p) => p.id === this.localUserId)?.team || 'red';
      const bType: BlockType = item === 'wool' ? TEAM_META[teamId].wool : item;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), this.matLib.get(bType));
      box.rotation.set(0.25, 0.55, 0);
      this.fpHeldMesh = box;
    } else if (item === 'fireball') {
      this.fpHeldMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.2 }),
      );
    } else if (item === 'golden_apple') {
      this.fpHeldMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.2, emissive: 0xb45309, emissiveIntensity: 0.3 }),
      );
    } else {
      // Tools (pickaxe, axe, shears)
      const toolGroup = new THREE.Group();
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.42, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x7c4d25, roughness: 0.85 }),
      );
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(item === 'pickaxe' ? 0.38 : 0.24, 0.1, 0.08),
        new THREE.MeshStandardMaterial({ color: item === 'shears' ? 0xe2e8f0 : 0x94a3b8, metalness: 0.8, roughness: 0.25 }),
      );
      head.position.y = 0.2;
      toolGroup.add(handle, head);
      toolGroup.rotation.set(-0.3, -0.3, 0.2);
      this.fpHeldMesh = toolGroup;
    }
    this.fpHandGroup.add(this.fpHeldMesh);
  }

  applyRoomSnapshot(snapshot: RoomSnapshot) {
    this.room = snapshot;

    // 1. Sync block changes (idempotent)
    for (const ch of snapshot.blockChanges) {
      const k = blockKey(ch.x, ch.y, ch.z);
      if (ch.type === null) {
        this.removeBlockMesh(ch.x, ch.y, ch.z);
      } else if (this.blocks.get(k) !== ch.type) {
        this.blocks.set(k, ch.type);
        this.addBlockMesh(ch.x, ch.y, ch.z, ch.type, false);
      }
    }

    // 2. Sync bed visibility
    (['red', 'blue', 'green', 'yellow'] as TeamId[]).forEach((tId) => {
      const bed = this.beds.get(tId);
      if (bed) bed.visible = snapshot.teams[tId].bedAlive;
    });

    // 3. Sync dropped resources
    const seenRes = new Set<string>();
    for (const r of snapshot.droppedResources) {
      seenRes.add(r.id);
      let mesh = this.resourceMeshes.get(r.id);
      if (!mesh) {
        const col =
          r.type === 'emerald'
            ? 0x10b981
            : r.type === 'diamond'
            ? 0x38bdf8
            : r.type === 'gold'
            ? 0xfacc15
            : 0xe2e8f0;
        mesh = new THREE.Mesh(
          r.type === 'diamond' || r.type === 'emerald'
            ? new THREE.OctahedronGeometry(0.24, 0)
            : new THREE.BoxGeometry(0.32, 0.14, 0.22),
          new THREE.MeshStandardMaterial({
            color: col,
            metalness: 0.72,
            roughness: 0.22,
            emissive: new THREE.Color(col),
            emissiveIntensity: 0.35,
          }),
        );
        mesh.position.set(r.position.x, r.position.y, r.position.z);
        this.scene.add(mesh);
        this.resourceMeshes.set(r.id, mesh);
      }
      mesh.position.set(r.position.x, r.position.y + 0.15, r.position.z);
    }
    for (const [id, mesh] of this.resourceMeshes.entries()) {
      if (!seenRes.has(id)) {
        this.scene.remove(mesh);
        this.resourceMeshes.delete(id);
      }
    }

    // 4. Sync active projectiles (TNT & Fireballs)
    const seenProj = new Set<string>();
    for (const p of snapshot.projectiles) {
      seenProj.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        mesh =
          p.kind === 'tnt'
            ? new THREE.Mesh(this.blockGeo, this.matLib.get('tnt'))
            : new THREE.Mesh(
                new THREE.SphereGeometry(0.36, 12, 12),
                new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.4 }),
              );
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.position.x, p.position.y, p.position.z);
      if (p.kind === 'tnt') {
        const pulse = 1 + Math.sin(performance.now() * 0.025) * 0.08;
        mesh.scale.setScalar(pulse);
      }
    }
    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!seenProj.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // 5. Sync player avatars
    const seenPlayers = new Set<string>();
    const isLobby = snapshot.phase === 'lobby' || snapshot.phase === 'countdown';
    snapshot.players.forEach((p: PlayerState, idx: number) => {
      seenPlayers.add(p.id);
      // Hide local player's own 3D mesh in first-person gameplay mode
      const shouldHideSelf = this.mode === 'playing' && p.id === this.localUserId;
      let rig = this.avatars.get(p.id);
      if (!rig) {
        rig = buildPlayerAvatar({
          username: p.username,
          team: p.team,
          skin: p.skin,
          accessory: p.accessory,
          sword: p.inventory.sword,
          armor: p.inventory.armor,
          hp: p.hp,
          maxHp: p.maxHp,
        });
        rig.group.userData = { playerId: p.id };
        this.scene.add(rig.group);
        this.avatars.set(p.id, rig);
      }

      rig.group.visible = !shouldHideSelf && (isLobby || p.alive);
      if (isLobby) {
        const angle = (idx / Math.max(1, snapshot.players.length)) * Math.PI * 2;
        const r = snapshot.players.length === 1 ? 0 : 3.2;
        rig.group.position.set(Math.cos(angle) * r, 32.5, Math.sin(angle) * r);
        rig.group.rotation.y = angle + Math.PI * 0.5;
      } else {
        rig.group.position.lerp(_vec3A.set(p.position.x, p.position.y - 0.5, p.position.z), 0.45);
        rig.group.rotation.y = p.rotationY;
      }
      updateNameTagSprite(rig.nameTag, p.username, p.team, p.hp, p.maxHp);
      rig.group.userData = { ...rig.group.userData, attackingAt: p.attackingAt, hurtAt: p.hurtAt };
    });

    for (const [id, rig] of this.avatars.entries()) {
      if (!seenPlayers.has(id)) {
        this.scene.remove(rig.group);
        this.avatars.delete(id);
      }
    }
  }

  applyKnockback(vx: number, vy: number, vz: number) {
    this.playerVel.set(vx, vy, vz);
    this.grounded = false;
  }

  respawnAt(pos: Vec3) {
    this.playerPos.set(pos.x, pos.y, pos.z);
    this.playerVel.set(0, 0, 0);
    this.yaw = Math.atan2(-pos.x, -pos.z) + Math.PI;
    this.pitch = 0;
  }

  spawnFx(kind: string, pos?: Vec3, colorHex?: string) {
    if (kind === 'buy') {
      soundEngine.playBuy();
      return;
    }
    if (kind === 'pickup') {
      soundEngine.playPickup(colorHex === 'emerald' ? 'emerald' : colorHex === 'diamond' ? 'diamond' : colorHex === 'gold' ? 'gold' : 'iron');
      return;
    }
    if (kind === 'hit') {
      soundEngine.playHit();
      if (pos) this.spawnParticles(pos, colorHex || '#ef4444', 10, 4.5);
      return;
    }
    if (kind === 'place') {
      soundEngine.playPlace();
      if (pos) this.spawnParticles(pos, '#e2e8f0', 5, 2.2);
      return;
    }
    if (kind === 'break') {
      soundEngine.playBreak();
      if (pos) this.spawnParticles(pos, '#cbd5e1', 12, 4.0);
      return;
    }
    if (kind === 'bed_destroyed') {
      soundEngine.playBedDestroyed();
      if (pos) this.spawnParticles(pos, '#ef4444', 36, 9.0);
      return;
    }
    if (kind === 'explosion') {
      soundEngine.playExplosion();
      if (pos) {
        this.spawnParticles(pos, '#f97316', 28, 9.5);
        this.spawnParticles(pos, '#facc15', 16, 6.5);
      }
      return;
    }
    if (kind === 'victory') {
      soundEngine.playVictory();
      this.fireworkTimer = 7.0;
    }
  }

  private spawnParticles(pos: Vec3, hex: string, count: number, speed: number) {
    const mat = new THREE.MeshBasicMaterial({ color: hex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(pos.x, pos.y, pos.z);
      const scale = 0.5 + Math.random() * 0.9;
      m.scale.setScalar(scale);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2 * speed,
          Math.random() * speed * 1.15 + 1.5,
          (Math.random() - 0.5) * 2 * speed,
        ),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        gravity: 14,
      });
    }
  }

  // Controls helpers (also callable from mobile touch UI)
  requestPointerLock() {
    if (this.mode !== 'playing') return;
    soundEngine.unlock();
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Ignore in sandboxed iframes that block pointer lock
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore
      }
    }
  }

  setTouchMove(x: number, y: number) {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  setTouchCrouch(crouch: boolean) {
    this.touchCrouch = crouch;
  }

  triggerJump() {
    if (this.grounded && this.mode === 'playing') {
      this.playerVel.y = 8.4;
      this.grounded = false;
    }
  }

  triggerPrimaryAction() {
    if (this.mode !== 'playing') return;
    this.swingTime = 0.22;
    this.tryAttackOrStartBreak();
  }

  triggerSecondaryAction() {
    if (this.mode !== 'playing') return;
    this.tryUseOrPlaceItem();
  }

  private handleResize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
    this.keys.add(e.code);
    if (e.code === 'Space' && this.mode === 'playing') {
      e.preventDefault();
      this.triggerJump();
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.mode !== 'playing') return;
    const sens = 0.0022 * this.settings.sensitivity;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.42, 1.42);
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.4, -1.42, 1.42);
    }
  }

  private handleMouseDown(e: MouseEvent) {
    if (this.mode !== 'playing') return;
    soundEngine.unlock();
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLock();
      }
      this.isLeftDown = true;
      this.swingTime = 0.22;
      this.tryAttackOrStartBreak();
    } else if (e.button === 2) {
      this.tryUseOrPlaceItem();
    } else if (e.button === 1) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.isLeftDown = false;
      this.breakingKey = null;
      this.breakElapsed = 0;
      this.callbacks.onBreakProgress(0);
    }
    this.isDraggingLook = false;
  }

  private getRaycastBlockHit() {
    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    this.raycaster.far = 6.2;

    if (this.raycastMapDirty) {
      this.raycastHitMeshes = [...this.dynamicBlockGroup.children, ...this.staticInstancedGroup.children];
      this.raycastMapDirty = false;
    }

    // Also include beds for breaking enemy beds
    const targets: THREE.Object3D[] = [...this.raycastHitMeshes];
    for (const bed of this.beds.values()) {
      if (bed.visible) targets.push(bed);
    }

    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;
    const hit = hits[0];

    // Check if we hit a bed
    let obj: THREE.Object3D | null = hit.object;
    while (obj) {
      if (obj.userData?.isBed) {
        return {
          isBed: true,
          team: obj.userData.team as TeamId,
          bx: Math.round(obj.position.x),
          by: Math.round(obj.position.y + 0.5),
          bz: Math.round(obj.position.z),
          placeX: Math.round(hit.point.x + (hit.face?.normal.x || 0) * 0.5),
          placeY: Math.round(hit.point.y + (hit.face?.normal.y || 0) * 0.5),
          placeZ: Math.round(hit.point.z + (hit.face?.normal.z || 0) * 0.5),
        };
      }
      obj = obj.parent;
    }

    // Compute exact voxel coordinates
    const n = hit.face?.normal ?? _vec3B.set(0, 1, 0);
    const bx = Math.round(hit.point.x - n.x * 0.05);
    const by = Math.round(hit.point.y - n.y * 0.05);
    const bz = Math.round(hit.point.z - n.z * 0.05);
    return {
      isBed: false,
      bx,
      by,
      bz,
      placeX: bx + Math.round(n.x),
      placeY: by + Math.round(n.y),
      placeZ: bz + Math.round(n.z),
    };
  }

  private tryAttackOrStartBreak() {
    // 1. Check enemy players in melee cone first
    this.camera.getWorldDirection(_dir);
    let closestEnemy: { id: string; dist: number } | null = null;
    if (this.room && this.localUserId) {
      const me = this.room.players.find((p) => p.id === this.localUserId);
      if (me && me.alive) {
        for (const p of this.room.players) {
          if (p.id === this.localUserId || !p.alive || p.team === me.team) continue;
          _vec3A.set(p.position.x - this.playerPos.x, p.position.y - this.playerPos.y, p.position.z - this.playerPos.z);
          const dist = _vec3A.length();
          if (dist <= 4.8) {
            _vec3A.normalize();
            if (_vec3A.dot(_dir) > 0.62) {
              if (!closestEnemy || dist < closestEnemy.dist) {
                closestEnemy = { id: p.id, dist };
              }
            }
          }
        }
      }
    }

    if (closestEnemy) {
      this.callbacks.onAttackPlayer(closestEnemy.id);
      return;
    }

    // 2. Otherwise start breaking targeted block / bed
    const hit = this.getRaycastBlockHit();
    if (!hit) return;
    if (hit.isBed) {
      this.callbacks.onBreakBlock(hit.bx, hit.by, hit.bz);
      return;
    }
    this.breakingKey = blockKey(hit.bx, hit.by, hit.bz);
    this.breakElapsed = 0;
  }

  private tryUseOrPlaceItem() {
    const item = this.activeHotbarItem;
    if (item === 'golden_apple') {
      this.callbacks.onUseApple();
      return;
    }
    if (item === 'fireball') {
      this.camera.getWorldDirection(_dir);
      this.callbacks.onThrowFireball(_dir.x, _dir.y, _dir.z);
      this.swingTime = 0.2;
      return;
    }
    if (item === 'wool' || item === 'wood' || item === 'stone' || item === 'end_stone' || item === 'tnt') {
      const hit = this.getRaycastBlockHit();
      if (!hit) return;
      this.callbacks.onPlaceBlock(hit.placeX, hit.placeY, hit.placeZ, item);
      this.swingTime = 0.16;
    }
  }

  private isSolidAt(x: number, y: number, z: number): boolean {
    const k = blockKey(x, y, z);
    return this.blocks.has(k);
  }

  private updateFirstPersonPhysics(dt: number) {
    if (!this.room || !this.localUserId) return;
    const me = this.room.players.find((p) => p.id === this.localUserId);
    if (!me || !me.alive) return;

    const forwardInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      this.touchMove.y;
    const strafeInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      this.touchMove.x;
    const crouching =
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('KeyC') ||
      this.touchCrouch;
    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !crouching;
    const moveSpeed = crouching ? 2.8 : sprinting ? 8.2 : 5.6;

    if (crouching !== this.isCrouching) {
      this.isCrouching = crouching;
      this.callbacks.onCrouchChange?.(crouching);
    }

    // Movement vectors aligned with camera yaw
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let wishX = -sinY * forwardInput + cosY * strafeInput;
    let wishZ = -cosY * forwardInput - sinY * strafeInput;
    const len = Math.hypot(wishX, wishZ);
    if (len > 1) {
      wishX /= len;
      wishZ /= len;
    }

    // Smooth horizontal velocity damping
    const accel = this.grounded ? 16 : 5;
    this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, wishX * moveSpeed, Math.min(1, accel * dt));
    this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, wishZ * moveSpeed, Math.min(1, accel * dt));

    // Gravity
    this.playerVel.y = Math.max(-34, this.playerVel.y - 23 * dt);

    // Move & collide X (with crouch edge-lock so you never fall off blocks!)
    const nextX = this.playerPos.x + this.playerVel.x * dt;
    const blockedByEdgeX =
      crouching &&
      this.grounded &&
      !this.hasGroundUnder(nextX, this.playerPos.y, this.playerPos.z);
    if (!this.collidesXZ(nextX, this.playerPos.y, this.playerPos.z) && !blockedByEdgeX) {
      this.playerPos.x = nextX;
    } else {
      this.playerVel.x = 0;
    }

    // Move & collide Z (with crouch edge-lock!)
    const nextZ = this.playerPos.z + this.playerVel.z * dt;
    const blockedByEdgeZ =
      crouching &&
      this.grounded &&
      !this.hasGroundUnder(this.playerPos.x, this.playerPos.y, nextZ);
    if (!this.collidesXZ(this.playerPos.x, this.playerPos.y, nextZ) && !blockedByEdgeZ) {
      this.playerPos.z = nextZ;
    } else {
      this.playerVel.z = 0;
    }

    // Move & collide Y
    const nextY = this.playerPos.y + this.playerVel.y * dt;
    if (this.playerVel.y <= 0) {
      const feetY = nextY - 0.52;
      const belowBlock =
        this.isSolidAt(Math.round(this.playerPos.x - 0.25), Math.round(feetY), Math.round(this.playerPos.z - 0.25)) ||
        this.isSolidAt(Math.round(this.playerPos.x + 0.25), Math.round(feetY), Math.round(this.playerPos.z - 0.25)) ||
        this.isSolidAt(Math.round(this.playerPos.x - 0.25), Math.round(feetY), Math.round(this.playerPos.z + 0.25)) ||
        this.isSolidAt(Math.round(this.playerPos.x + 0.25), Math.round(feetY), Math.round(this.playerPos.z + 0.25));

      if (belowBlock) {
        this.playerPos.y = Math.round(feetY) + 1.02;
        this.playerVel.y = 0;
        this.grounded = true;
      } else {
        this.playerPos.y = nextY;
        this.grounded = false;
      }
    } else {
      const headY = nextY + 1.3;
      if (this.isSolidAt(Math.round(this.playerPos.x), Math.round(headY), Math.round(this.playerPos.z))) {
        this.playerVel.y = 0;
      } else {
        this.playerPos.y = nextY;
      }
      this.grounded = false;
    }

    // Clamp to avoid going far beneath world void locally
    if (this.playerPos.y < WORLD_MIN_Y - 2) {
      this.playerPos.y = WORLD_MIN_Y - 2;
    }

    // First-person camera transform + smooth crouch eye offset + subtle head bob
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.5) {
      this.walkBob += dt * (sprinting ? 14 : crouching ? 6 : 9.5);
    }
    const bobOffset = Math.sin(this.walkBob) * (this.grounded && horizSpeed > 0.5 ? (crouching ? 0.025 : 0.055) : 0);
    this.crouchOffset = THREE.MathUtils.lerp(this.crouchOffset, crouching ? -0.26 : 0, Math.min(1, dt * 14));

    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + 1.18 + this.crouchOffset + bobOffset,
      this.playerPos.z,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Sprint subtle FOV widening
    const targetFov = sprinting && horizSpeed > 3 ? 80 : crouching ? 69 : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.2) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 8));
      this.camera.updateProjectionMatrix();
    }

    // First-person hand swing animation
    if (this.swingTime > 0) {
      this.swingTime = Math.max(0, this.swingTime - dt);
      const t = 1 - this.swingTime / 0.22;
      this.fpHandGroup.rotation.x = -Math.sin(t * Math.PI) * 1.15;
      this.fpHandGroup.position.z = -0.58 - Math.sin(t * Math.PI) * 0.2;
    } else {
      this.fpHandGroup.rotation.x = Math.sin(this.walkBob) * 0.04;
      this.fpHandGroup.position.y = -0.34 + Math.abs(Math.cos(this.walkBob)) * 0.025;
      this.fpHandGroup.position.z = -0.58;
    }

    // Block target highlight & hold-to-break progress
    const hit = this.getRaycastBlockHit();
    if (hit) {
      this.targetHighlight.visible = true;
      this.targetHighlight.position.set(hit.bx, hit.by, hit.bz);
    } else {
      this.targetHighlight.visible = false;
    }

    if (this.isLeftDown && hit && !hit.isBed) {
      const k = blockKey(hit.bx, hit.by, hit.bz);
      const bType = this.blocks.get(k);
      if (bType) {
        if (this.breakingKey !== k) {
          this.breakingKey = k;
          this.breakElapsed = 0;
        }
        let duration = BLOCK_BREAK_TIME[bType] ?? 1.5;
        // Tool bonus
        const tools = me.inventory.tools;
        if ((bType === 'stone' || bType === 'end_stone' || bType === 'cobble') && tools.includes('pickaxe')) {
          duration /= 2.6;
        } else if ((bType === 'wood' || bType === 'log' || bType === 'planks_dark') && tools.includes('axe')) {
          duration /= 2.8;
        } else if (bType.startsWith('wool') && tools.includes('shears')) {
          duration = 0.16;
        }
        this.breakElapsed += dt;
        this.callbacks.onBreakProgress(Math.min(1, this.breakElapsed / duration));
        if (this.breakElapsed >= duration) {
          this.callbacks.onBreakBlock(hit.bx, hit.by, hit.bz);
          this.breakingKey = null;
          this.breakElapsed = 0;
          this.callbacks.onBreakProgress(0);
        }
      }
    }

    // Network position sync (throttled to ~20 Hz)
    const now = performance.now();
    if (now - this.lastMoveSentAt >= 50) {
      this.lastMoveSentAt = now;
      this.callbacks.onMove({
        x: this.playerPos.x,
        y: this.playerPos.y,
        z: this.playerPos.z,
        rotationY: this.yaw,
        rotationX: this.pitch,
        sprinting,
      });
    }
  }

  private hasGroundUnder(x: number, y: number, z: number): boolean {
    const fy = Math.round(y - 0.62);
    const r = 0.14;
    return (
      this.isSolidAt(Math.round(x - r), fy, Math.round(z - r)) ||
      this.isSolidAt(Math.round(x + r), fy, Math.round(z - r)) ||
      this.isSolidAt(Math.round(x - r), fy, Math.round(z + r)) ||
      this.isSolidAt(Math.round(x + r), fy, Math.round(z + r))
    );
  }

  private collidesXZ(x: number, y: number, z: number): boolean {
    const r = 0.28;
    const minY = Math.round(y);
    const maxY = Math.round(y + 1.0);
    for (let cy = minY; cy <= maxY; cy++) {
      if (
        this.isSolidAt(Math.round(x - r), cy, Math.round(z - r)) ||
        this.isSolidAt(Math.round(x + r), cy, Math.round(z - r)) ||
        this.isSolidAt(Math.round(x - r), cy, Math.round(z + r)) ||
        this.isSolidAt(Math.round(x + r), cy, Math.round(z + r))
      ) {
        return true;
      }
    }
    return false;
  }

  private updateWorldAnimations(dt: number, elapsedSec: number) {
    // Drifting sky clouds
    for (const c of this.clouds) {
      c.position.x += (c.userData.speed as number) * dt;
      if (c.position.x > 105) c.position.x = -105;
    }

    // Rotating generator crystals & pulsing rings
    let gIdx = 0;
    for (const g of this.generators.values()) {
      g.crystal.rotation.y += dt * 1.8;
      g.crystal.position.y = 1.45 + Math.sin(elapsedSec * 2.4 + gIdx) * 0.16;
      g.ring.rotation.z += dt * 0.8;
      gIdx++;
    }

    // Bobbing dropped resources
    for (const m of this.resourceMeshes.values()) {
      m.rotation.y += dt * 2.4;
    }

    // Avatar walk/idle/attack animations
    for (const rig of this.avatars.values()) {
      const atkAt = Number(rig.group.userData?.attackingAt || 0);
      const hurtAt = Number(rig.group.userData?.hurtAt || 0);
      const lastPos = rig.group.userData?.lastAnimPos as THREE.Vector3 | undefined;
      let moveSpeed = 0;
      if (lastPos) {
        moveSpeed = Math.hypot(
          rig.group.position.x - lastPos.x,
          rig.group.position.z - lastPos.z,
        ) / Math.max(0.001, dt);
        lastPos.copy(rig.group.position);
      } else {
        rig.group.userData.lastAnimPos = rig.group.position.clone();
      }

      const walking = moveSpeed > 0.35;
      const walkSwing = walking ? Math.sin(elapsedSec * 11) * 0.65 : 0;
      const swinging = Date.now() - atkAt < 260;
      const hurt = Date.now() - hurtAt < 180;
      rig.leftLeg.rotation.x = walkSwing;
      rig.rightLeg.rotation.x = -walkSwing;
      rig.rightArm.rotation.x = swinging
        ? -1.4 + Math.sin(elapsedSec * 36) * 0.5
        : walking
        ? walkSwing * 0.75
        : Math.sin(elapsedSec * 2.2) * 0.08;
      rig.leftArm.rotation.x = walking
        ? -walkSwing * 0.75
        : -Math.sin(elapsedSec * 2.2) * 0.08;
      (rig.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(hurt ? 0xef4444 : 0x000000);
      (rig.bodyMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = hurt ? 0.65 : 0;
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 4;
      const scale = Math.max(0.01, 1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(scale * 0.9);
    }

    // Victory fireworks celebration
    if (this.fireworkTimer > 0) {
      this.fireworkTimer -= dt;
      if (Math.random() < dt * 3.5) {
        const colors = ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#f472b6', '#38bdf8'];
        this.spawnParticles(
          {
            x: (Math.random() - 0.5) * 34,
            y: 8 + Math.random() * 14,
            z: (Math.random() - 0.5) * 34,
          },
          colors[Math.floor(Math.random() * colors.length)],
          22,
          9.5,
        );
      }
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const elapsedSec = now * 0.001;

    // FPS counter
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      if (this.settings.showFps) {
        this.callbacks.onFps(Math.round(this.fpsFrames / this.fpsAccum));
      }
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.updateWorldAnimations(dt, elapsedSec);

    if (this.mode === 'menu') {
      this.menuAngle += dt * 0.095;
      const radius = 58;
      this.camera.position.set(
        Math.cos(this.menuAngle) * radius,
        24 + Math.sin(elapsedSec * 0.4) * 2.5,
        Math.sin(this.menuAngle) * radius,
      );
      this.camera.lookAt(0, 1.5, 0);
    } else if (this.mode === 'lobby') {
      this.menuAngle += dt * 0.14;
      this.camera.position.set(
        Math.cos(this.menuAngle) * 11.5,
        36.8,
        Math.sin(this.menuAngle) * 11.5,
      );
      this.camera.lookAt(0, 33.4, 0);
    } else {
      this.updateFirstPersonPhysics(dt);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    this.matLib.dispose();
    this.blockGeo.dispose();
    this.particleGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
