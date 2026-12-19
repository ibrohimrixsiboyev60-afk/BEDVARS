import * as THREE from 'three';
import type { ArmorTier, ResourceType, SwordTier, TeamId } from '../../shared/types';
import { COSMETIC_ITEMS, TEAM_META } from '../../shared/catalog';

/**
 * Builds a composite multi-part BedWars team bed (frame, legs, mattress, pillow, blanket, banner).
 */
export function buildBedModel(team: TeamId, facing: 'north' | 'south' | 'east' | 'west'): THREE.Group {
  const g = new THREE.Group();
  const teamColor = TEAM_META[team].hex;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d25, roughness: 0.85, metalness: 0 });
  const mattressMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92, metalness: 0 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.88, metalness: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.35, metalness: 0.65 });

  // 4 corner legs
  const legGeo = new THREE.BoxGeometry(0.18, 0.24, 0.18);
  const legCoords = [[-0.4, 0.12, -0.82], [0.4, 0.12, -0.82], [-0.4, 0.12, 0.82], [0.4, 0.12, 0.82]];
  for (const [lx, ly, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    g.add(leg);
  }

  // Wooden base frame
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 1.88), woodMat);
  frame.position.set(0, 0.3, 0);
  frame.castShadow = true;
  frame.receiveShadow = true;
  g.add(frame);

  // Mattress
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.22, 1.76), mattressMat);
  mattress.position.set(0, 0.48, 0);
  g.add(mattress);

  // Team blanket covering lower 70%
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 1.24), blanketMat);
  blanket.position.set(0, 0.5, 0.26);
  blanket.castShadow = true;
  g.add(blanket);

  // Gold stripe trim on blanket
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.08, 0.12), trimMat);
  stripe.position.set(0, 0.58, -0.32);
  g.add(stripe);

  // Pillow
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.36), mattressMat);
  pillow.position.set(0, 0.65, -0.62);
  g.add(pillow);

  // Headboard
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.56, 0.12), woodMat);
  headboard.position.set(0, 0.58, -0.92);
  headboard.castShadow = true;
  g.add(headboard);

  // Team emblem gem atop headboard
  const emblem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({
      color: teamColor,
      emissive: new THREE.Color(teamColor),
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.4,
    }),
  );
  emblem.position.set(0, 0.98, -0.92);
  g.add(emblem);

  // Orient facing toward center
  if (facing === 'south') g.rotation.y = 0;
  if (facing === 'north') g.rotation.y = Math.PI;
  if (facing === 'east') g.rotation.y = Math.PI / 2;
  if (facing === 'west') g.rotation.y = -Math.PI / 2;

  return g;
}

/**
 * Builds a composite glowing resource generator shrine.
 */
export function buildGeneratorModel(type: ResourceType): { group: THREE.Group; crystal: THREE.Mesh; ring: THREE.Mesh } {
  const g = new THREE.Group();
  const colors: Record<ResourceType, { main: number; glow: number }> = {
    iron: { main: 0xe2e8f0, glow: 0x94a3b8 },
    gold: { main: 0xfacc15, glow: 0xf59e0b },
    diamond: { main: 0x38bdf8, glow: 0x0ea5e9 },
    emerald: { main: 0x10b981, glow: 0x059669 },
  };
  const cfg = colors[type];

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.15 });
  const rimMat = new THREE.MeshStandardMaterial({ color: cfg.main, roughness: 0.25, metalness: 0.8 });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.7, 0.18, 8), baseMat);
  plinth.position.y = 0.09;
  plinth.receiveShadow = true;
  g.add(plinth);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.045, 8, 24),
    new THREE.MeshStandardMaterial({
      color: cfg.glow,
      emissive: new THREE.Color(cfg.glow),
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.5,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  g.add(ring);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(type === 'diamond' || type === 'emerald' ? 0.36 : 0.26, 0),
    new THREE.MeshStandardMaterial({
      color: cfg.main,
      emissive: new THREE.Color(cfg.glow),
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.6,
    }),
  );
  crystal.position.y = 1.45;
  crystal.castShadow = true;
  g.add(crystal);

  // Thin vertical pedestal trim
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.12, 8), rimMat);
  trim.position.y = 0.22;
  g.add(trim);

  return { group: g, crystal, ring };
}

/**
 * Creates a floating name + health bar canvas sprite above a player avatar.
 */
export function makeNameTagSprite(username: string, team: TeamId, hp: number, maxHp: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const teamColor = TEAM_META[team].color;

  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(16, 6, 224, 34);
  ctx.fillStyle = teamColor;
  ctx.fillRect(16, 6, 8, 34);

  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(username.slice(0, 14), 132, 23);

  // HP Bar
  const pct = Math.max(0, Math.min(1, hp / maxHp));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(36, 44, 184, 10);
  ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#eab308' : '#ef4444';
  ctx.fillRect(38, 46, Math.round(180 * pct), 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.1, 0.52, 1);
  sprite.userData = { canvas: c, ctx, tex, username, team, hp };
  return sprite;
}

export function updateNameTagSprite(sprite: THREE.Sprite, username: string, team: TeamId, hp: number, maxHp: number) {
  const ud = sprite.userData as {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    username: string;
    team: TeamId;
    hp: number;
  };
  if (ud.username === username && ud.team === team && Math.abs(ud.hp - hp) < 0.1) return;
  ud.username = username;
  ud.team = team;
  ud.hp = hp;
  const { ctx, canvas: c, tex } = ud;
  const teamColor = TEAM_META[team].color;

  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(16, 6, 224, 34);
  ctx.fillStyle = teamColor;
  ctx.fillRect(16, 6, 8, 34);

  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(username.slice(0, 14), 132, 23);

  const pct = Math.max(0, Math.min(1, hp / maxHp));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(36, 44, 184, 10);
  ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#eab308' : '#ef4444';
  ctx.fillRect(38, 46, Math.round(180 * pct), 6);
  tex.needsUpdate = true;
}

export interface AvatarRig {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  head: THREE.Group;
  swordMesh: THREE.Group;
  bodyMesh: THREE.Mesh;
  nameTag: THREE.Sprite;
  swordTier: SwordTier;
  armorTier: ArmorTier;
}

export function buildSwordMesh(tier: SwordTier): THREE.Group {
  const g = new THREE.Group();
  const bladeColor =
    tier === 'diamond_sword'
      ? 0x38bdf8
      : tier === 'iron_sword'
      ? 0xe2e8f0
      : tier === 'stone_sword'
      ? 0x94a3b8
      : 0xb47b44;
  const isMetal = tier === 'diamond_sword' || tier === 'iron_sword';

  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.24, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.9 }),
  );
  handle.position.y = 0.08;
  g.add(handle);

  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.06, 0.09),
    new THREE.MeshStandardMaterial({ color: tier === 'diamond_sword' ? 0xf59e0b : 0x475569, roughness: 0.35, metalness: 0.7 }),
  );
  guard.position.y = 0.21;
  g.add(guard);

  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.58, 0.045),
    new THREE.MeshStandardMaterial({
      color: bladeColor,
      roughness: isMetal ? 0.2 : 0.75,
      metalness: isMetal ? 0.8 : 0.05,
      emissive: tier === 'diamond_sword' ? new THREE.Color(0x0284c7) : new THREE.Color(0x000000),
      emissiveIntensity: tier === 'diamond_sword' ? 0.3 : 0,
    }),
  );
  blade.position.y = 0.52;
  blade.castShadow = true;
  g.add(blade);

  return g;
}

export function buildPlayerAvatar(opts: {
  username: string;
  team: TeamId;
  skin: string;
  accessory: string;
  sword: SwordTier;
  armor: ArmorTier;
  hp: number;
  maxHp: number;
}): AvatarRig {
  const group = new THREE.Group();
  const teamColor = TEAM_META[opts.team].hex;
  const skinMeta = COSMETIC_ITEMS.find((c) => c.id === opts.skin);
  const tunicColor = skinMeta && skinMeta.id !== 'skin_classic'
    ? new THREE.Color(skinMeta.color).getHex()
    : teamColor;

  const skinToneMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.72 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: tunicColor, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });

  // Pivot legs at hip (y=0.72)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.72, 0);
  const lLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), pantsMat);
  lLegMesh.position.y = -0.36;
  lLegMesh.castShadow = true;
  leftLeg.add(lLegMesh);
  group.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.72, 0);
  const rLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), pantsMat);
  rLegMesh.position.y = -0.36;
  rLegMesh.castShadow = true;
  rightLeg.add(rLegMesh);
  group.add(rightLeg);

  // Torso
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.7, 0.28), tunicMat);
  bodyMesh.position.set(0, 1.07, 0);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // Team chest sash for instant friend/foe readability
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.3), trimMat);
  sash.position.set(0, 1.15, 0);
  group.add(sash);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.66, 0);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), skinToneMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  const hair = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.14, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x2c1d13, roughness: 0.9 }),
  );
  hair.position.y = 0.2;
  head.add(hair);

  // Eyes facing -Z (forward)
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), eyeMat);
  leftEye.position.set(-0.11, 0.02, -0.24);
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), eyeMat);
  rightEye.position.set(0.11, 0.02, -0.24);
  head.add(leftEye, rightEye);

  // Cosmetic Accessories
  if (opts.accessory === 'acc_crown') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.85, emissive: 0xb45309, emissiveIntensity: 0.2 }),
    );
    crown.position.y = 0.32;
    head.add(crown);
  } else if (opts.accessory === 'acc_halo') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.035, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.2 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.42;
    head.add(halo);
  } else if (opts.accessory === 'acc_horns') {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.2 });
    const hL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 6), hornMat);
    hL.position.set(-0.28, 0.28, 0);
    hL.rotation.z = 0.65;
    const hR = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 6), hornMat);
    hR.position.set(0.28, 0.28, 0);
    hR.rotation.z = -0.65;
    head.add(hL, hR);
  }

  group.add(head);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.39, 1.32, 0);
  const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.64, 0.22), tunicMat);
  lArmMesh.position.y = -0.24;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  group.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.39, 1.32, 0);
  const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.64, 0.22), tunicMat);
  rArmMesh.position.y = -0.24;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);

  const swordMesh = buildSwordMesh(opts.sword);
  swordMesh.position.set(0, -0.5, -0.18);
  swordMesh.rotation.x = -Math.PI / 2.6;
  rightArm.add(swordMesh);
  group.add(rightArm);

  // Name Tag Sprite
  const nameTag = makeNameTagSprite(opts.username, opts.team, opts.hp, opts.maxHp);
  nameTag.position.y = 2.38;
  group.add(nameTag);

  return {
    group,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    head,
    swordMesh,
    bodyMesh,
    nameTag,
    swordTier: opts.sword,
    armorTier: opts.armor,
  };
}

/**
 * Builds the Merchant Stall / Shop NPC figure on each team island.
 */
export function buildShopStall(team: TeamId): THREE.Group {
  const g = new THREE.Group();
  const teamColor = TEAM_META[team].hex;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d25, roughness: 0.85 });
  const awningMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.8 });

  // Counter
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.7), woodMat);
  counter.position.set(0, 0.45, 0);
  counter.castShadow = true;
  g.add(counter);

  // Corner posts
  const postGeo = new THREE.BoxGeometry(0.12, 2.0, 0.12);
  const p1 = new THREE.Mesh(postGeo, woodMat);
  p1.position.set(-0.62, 1.0, -0.25);
  const p2 = new THREE.Mesh(postGeo, woodMat);
  p2.position.set(0.62, 1.0, -0.25);
  g.add(p1, p2);

  // Slanted awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.1), awningMat);
  awning.position.set(0, 2.05, 0.05);
  awning.rotation.x = 0.15;
  awning.castShadow = true;
  g.add(awning);

  // Glowing shop gem sign
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), goldMat);
  gem.position.set(0, 2.45, 0);
  g.add(gem);

  // Stylised voxel merchant behind counter
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.72, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }),
  );
  torso.position.set(0, 1.15, -0.35);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.42, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.75 }),
  );
  head.position.set(0, 1.72, -0.35);
  g.add(torso, head);

  return g;
}

/**
 * Builds floating low-poly voxel clouds for sky-island atmosphere.
 */
export function buildCloudCluster(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.98,
    metalness: 0,
    transparent: true,
    opacity: 0.88,
  });

  const blocks = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < blocks; i++) {
    const w = 4 + Math.random() * 6;
    const h = 1.4 + Math.random() * 1.2;
    const d = 3 + Math.random() * 5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 5);
    g.add(m);
  }
  return g;
}
