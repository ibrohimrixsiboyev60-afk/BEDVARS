import * as THREE from 'three';
import type { BlockType } from '../../shared/types';

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function makeCanvas(size = 32): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function paintNoiseBlock(
  ctx: CanvasRenderingContext2D,
  baseHex: string,
  variance: number,
  seed: number,
  size = 32,
  borderDarken = 0.1,
) {
  const base = new THREE.Color(baseHex);
  const step = 2; // 16x16 crisp voxel cells on a 32x32 canvas
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const n = (hash((x + seed * 17) * 19 + (y + seed * 31) * 7) - 0.5) * 2 * variance;
      const isBorder = x === 0 || y === 0 || x >= size - step || y >= size - step;
      const bShift = isBorder ? -borderDarken : 0;
      const r = Math.min(1, Math.max(0, base.r + n + bShift));
      const g = Math.min(1, Math.max(0, base.g + n + bShift));
      const b = Math.min(1, Math.max(0, base.b + n + bShift));
      ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
      ctx.fillRect(x, y, step, step);
    }
  }
}

function finishTexture(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, maxAniso || 1);
  tex.needsUpdate = true;
  return tex;
}

export interface VoxelMaterialLibrary {
  get: (type: BlockType) => THREE.Material | THREE.Material[];
  dispose: () => void;
}

export function createVoxelMaterialLibrary(maxAniso: number): VoxelMaterialLibrary {
  const textures: THREE.Texture[] = [];
  const materials = new Map<BlockType, THREE.Material | THREE.Material[]>();
  const disposableMats: THREE.Material[] = [];

  const trackTex = (c: HTMLCanvasElement) => {
    const t = finishTexture(c, maxAniso);
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Grass top & side
  const [gTopC, gTop] = makeCanvas();
  paintNoiseBlock(gTop, '#5db747', 0.08, 1, 32, 0.05);
  const grassTopTex = trackTex(gTopC);

  const [gSideC, gSide] = makeCanvas();
  paintNoiseBlock(gSide, '#85583a', 0.07, 2, 32, 0.06);
  // Overhanging lush grass fringe
  for (let x = 0; x < 32; x += 2) {
    const h = 6 + Math.floor(hash(x * 13) * 5) * 2;
    gSide.fillStyle = x % 4 === 0 ? '#4ca338' : '#5db747';
    gSide.fillRect(x, 0, 2, h);
    gSide.fillStyle = '#3f8c2d';
    gSide.fillRect(x, h - 2, 2, 2);
  }
  const grassSideTex = trackTex(gSideC);

  const [dirtC, dirt] = makeCanvas();
  paintNoiseBlock(dirt, '#85583a', 0.08, 3, 32, 0.05);
  const dirtTex = trackTex(dirtC);

  const grassTopMat = trackMat(new THREE.MeshStandardMaterial({ map: grassTopTex, roughness: 0.92, metalness: 0 }));
  const grassSideMat = trackMat(new THREE.MeshStandardMaterial({ map: grassSideTex, roughness: 0.92, metalness: 0 }));
  const dirtMat = trackMat(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95, metalness: 0 }));
  materials.set('grass', [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat]);
  materials.set('dirt', dirtMat);

  // Stone
  const [stoneC, stoneCtx] = makeCanvas();
  paintNoiseBlock(stoneCtx, '#8b939c', 0.07, 4, 32, 0.07);
  materials.set('stone', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(stoneC), roughness: 0.85, metalness: 0.04 })));

  // Cobblestone
  const [cobbleC, cobbleCtx] = makeCanvas();
  paintNoiseBlock(cobbleCtx, '#6c747f', 0.11, 5, 32, 0.1);
  cobbleCtx.fillStyle = '#474f59';
  cobbleCtx.fillRect(0, 10, 32, 2);
  cobbleCtx.fillRect(0, 22, 32, 2);
  cobbleCtx.fillRect(14, 0, 2, 10);
  cobbleCtx.fillRect(6, 12, 2, 10);
  cobbleCtx.fillRect(22, 12, 2, 10);
  cobbleCtx.fillRect(16, 24, 2, 8);
  materials.set('cobble', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(cobbleC), roughness: 0.9, metalness: 0.05 })));

  // Wood planks
  const makeWood = (base: string, line: string, seed: number) => {
    const [c, ctx] = makeCanvas();
    paintNoiseBlock(ctx, base, 0.05, seed, 32, 0.04);
    ctx.fillStyle = line;
    for (let y = 7; y < 32; y += 8) ctx.fillRect(0, y, 32, 2);
    ctx.fillRect(16, 0, 1, 7);
    ctx.fillRect(8, 9, 1, 6);
    ctx.fillRect(24, 17, 1, 6);
    return trackMat(new THREE.MeshStandardMaterial({ map: trackTex(c), roughness: 0.78, metalness: 0 }));
  };
  materials.set('wood', makeWood('#c4935a', '#8c6132', 6));
  materials.set('planks_dark', makeWood('#69472b', '#422b18', 7));

  // Log
  const [logC, logCtx] = makeCanvas();
  paintNoiseBlock(logCtx, '#634224', 0.06, 8, 32, 0.05);
  for (let x = 2; x < 32; x += 6) {
    logCtx.fillStyle = '#472d16';
    logCtx.fillRect(x, 0, 2, 32);
  }
  const [logTopC, logTopCtx] = makeCanvas();
  paintNoiseBlock(logTopCtx, '#b58958', 0.06, 9, 32, 0.14);
  logTopCtx.strokeStyle = '#634224';
  logTopCtx.lineWidth = 4;
  logTopCtx.strokeRect(2, 2, 28, 28);
  logTopCtx.strokeRect(8, 8, 16, 16);
  const logSideMat = trackMat(new THREE.MeshStandardMaterial({ map: trackTex(logC), roughness: 0.9, metalness: 0 }));
  const logTopMat = trackMat(new THREE.MeshStandardMaterial({ map: trackTex(logTopC), roughness: 0.85, metalness: 0 }));
  materials.set('log', [logSideMat, logSideMat, logTopMat, logTopMat, logSideMat, logSideMat]);

  // Leaves
  const [leafC, leafCtx] = makeCanvas();
  paintNoiseBlock(leafCtx, '#35943c', 0.11, 10, 32, 0.08);
  materials.set('leaves', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(leafC), roughness: 0.94, metalness: 0 })));

  // End Stone
  const [endC, endCtx] = makeCanvas();
  paintNoiseBlock(endCtx, '#e8e4a9', 0.08, 11, 32, 0.08);
  endCtx.fillStyle = '#c4be76';
  endCtx.fillRect(6, 6, 6, 4);
  endCtx.fillRect(18, 14, 8, 6);
  endCtx.fillRect(8, 22, 6, 4);
  materials.set('end_stone', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(endC), roughness: 0.88, metalness: 0 })));

  // Sandstone
  const [sandC, sandCtx] = makeCanvas();
  paintNoiseBlock(sandCtx, '#e0c688', 0.06, 12, 32, 0.06);
  sandCtx.fillStyle = '#bfa260';
  sandCtx.fillRect(0, 14, 32, 2);
  sandCtx.fillRect(0, 26, 32, 2);
  materials.set('sandstone', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(sandC), roughness: 0.9, metalness: 0 })));

  // Obsidian
  const [obsC, obsCtx] = makeCanvas();
  paintNoiseBlock(obsCtx, '#1c1528', 0.06, 13, 32, 0.05);
  obsCtx.fillStyle = '#3c255e';
  obsCtx.fillRect(6, 4, 4, 6);
  obsCtx.fillRect(20, 18, 4, 6);
  materials.set('obsidian', trackMat(new THREE.MeshStandardMaterial({ map: trackTex(obsC), roughness: 0.4, metalness: 0.2 })));

  // Metallic ore/beacon blocks
  const makeOreBlock = (hex: string, hi: string, lo: string, seed: number, emissiveHex?: string) => {
    const [c, ctx] = makeCanvas();
    paintNoiseBlock(ctx, hex, 0.05, seed, 32, 0.14);
    ctx.strokeStyle = hi;
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, 26, 26);
    ctx.fillStyle = lo;
    ctx.fillRect(8, 20, 16, 4);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(c),
        roughness: 0.22,
        metalness: 0.72,
        emissive: emissiveHex ? new THREE.Color(emissiveHex) : new THREE.Color(0x000000),
        emissiveIntensity: emissiveHex ? 0.25 : 0,
      }),
    );
  };
  materials.set('iron_block', makeOreBlock('#d8dde3', '#ffffff', '#94a3b8', 14));
  materials.set('gold_block', makeOreBlock('#facc15', '#fef08a', '#b45309', 15, '#f59e0b'));
  materials.set('diamond_block', makeOreBlock('#38bdf8', '#e0f2fe', '#0284c7', 16, '#0ea5e9'));
  materials.set('emerald_block', makeOreBlock('#10b981', '#a7f3d0', '#047857', 17, '#10b981'));

  // Team wool blocks
  const makeWool = (hex: string, seed: number) => {
    const [c, ctx] = makeCanvas();
    paintNoiseBlock(ctx, hex, 0.06, seed, 32, 0.08);
    return trackMat(new THREE.MeshStandardMaterial({ map: trackTex(c), roughness: 0.96, metalness: 0 }));
  };
  materials.set('wool_red', makeWool('#ef4444', 21));
  materials.set('wool_blue', makeWool('#3b82f6', 22));
  materials.set('wool_green', makeWool('#22c55e', 23));
  materials.set('wool_yellow', makeWool('#eab308', 24));
  materials.set('wool_white', makeWool('#f1f5f9', 25));

  // TNT
  const [tntC, tntCtx] = makeCanvas();
  paintNoiseBlock(tntCtx, '#dc2626', 0.06, 30, 32, 0.08);
  tntCtx.fillStyle = '#f8fafc';
  tntCtx.fillRect(0, 10, 32, 12);
  tntCtx.fillStyle = '#111827';
  tntCtx.font = 'bold 11px monospace';
  tntCtx.textAlign = 'center';
  tntCtx.textBaseline = 'middle';
  tntCtx.fillText('TNT', 16, 16);
  const tntSide = trackMat(new THREE.MeshStandardMaterial({ map: trackTex(tntC), roughness: 0.65, metalness: 0 }));
  const [tntTopC, tntTopCtx] = makeCanvas();
  paintNoiseBlock(tntTopCtx, '#b91c1c', 0.07, 31, 32, 0.14);
  tntTopCtx.fillStyle = '#475569';
  tntTopCtx.fillRect(10, 10, 12, 12);
  const tntTop = trackMat(new THREE.MeshStandardMaterial({ map: trackTex(tntTopC), roughness: 0.8, metalness: 0 }));
  materials.set('tnt', [tntSide, tntSide, tntTop, tntTop, tntSide, tntSide]);

  return {
    get: (type: BlockType) => materials.get(type) ?? dirtMat,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
