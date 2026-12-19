import { BlockType, GeneratorState, TeamId, TeamState, Vec3 } from './types';
import { TEAM_META } from './catalog';

export const WORLD_MIN_Y = -20;
export const WORLD_MAX_Y = 26;
export const WORLD_BOUND_XZ = 54;

export function blockKey(x: number, y: number, z: number): string {
  return `${Math.round(x)},${Math.round(y)},${Math.round(z)}`;
}

export function parseBlockKey(key: string): Vec3 {
  const [x, y, z] = key.split(',').map(Number);
  return { x, y, z };
}

export interface WorldBlueprint {
  blocks: Map<string, BlockType>;
  protectedKeys: Set<string>;
  teams: Record<TeamId, TeamState>;
  generators: GeneratorState[];
}

function setBlock(
  map: Map<string, BlockType>,
  protectedKeys: Set<string>,
  x: number,
  y: number,
  z: number,
  type: BlockType,
  isProtected = true,
) {
  const k = blockKey(x, y, z);
  map.set(k, type);
  if (isProtected) protectedKeys.add(k);
}

function buildFloatingIsland(
  map: Map<string, BlockType>,
  protectedKeys: Set<string>,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  rz: number,
  depth: number,
  topBlock: BlockType,
  accentBlock?: BlockType,
) {
  for (let dx = -rx; dx <= rx; dx++) {
    for (let dz = -rz; dz <= rz; dz++) {
      const norm = (dx * dx) / ((rx + 0.5) * (rx + 0.5)) + (dz * dz) / ((rz + 0.5) * (rz + 0.5));
      if (norm > 1.0) continue;

      const isEdge = norm > 0.72;
      const topType = isEdge && accentBlock ? accentBlock : topBlock;
      setBlock(map, protectedKeys, cx + dx, cy, cz + dz, topType, true);

      // Tapered rocky underside
      const localDepth = Math.max(1, Math.round((1 - norm) * depth) + (((dx * 7 + dz * 13) & 1)));
      for (let d = 1; d <= localDepth; d++) {
        const block: BlockType = d === 1 ? 'dirt' : d % 3 === 0 ? 'cobble' : 'stone';
        setBlock(map, protectedKeys, cx + dx, cy - d, cz + dz, block, true);
      }
    }
  }
}

function buildVoxelTree(
  map: Map<string, BlockType>,
  protectedKeys: Set<string>,
  x: number,
  baseY: number,
  z: number,
  height = 4,
) {
  for (let i = 1; i <= height; i++) {
    setBlock(map, protectedKeys, x, baseY + i, z, 'log', true);
  }
  const top = baseY + height;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      setBlock(map, protectedKeys, x + dx, top, z + dz, 'leaves', false);
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
        setBlock(map, protectedKeys, x + dx, top + 1, z + dz, 'leaves', false);
      }
    }
  }
  setBlock(map, protectedKeys, x, top + 2, z, 'leaves', false);
}

/**
 * Generates the exact deterministic BedWars sky-island archipelago.
 * Shared by both the server-authoritative game engine and the Three.js renderer.
 */
export function buildBedwarsWorld(): WorldBlueprint {
  const blocks = new Map<string, BlockType>();
  const protectedKeys = new Set<string>();

  // 1. Center Emerald Island (0, 0, 0)
  buildFloatingIsland(blocks, protectedKeys, 0, 0, 0, 9, 9, 6, 'grass', 'sandstone');

  // Stone plaza cross in center
  for (let i = -6; i <= 6; i++) {
    setBlock(blocks, protectedKeys, i, 0, 0, 'stone', true);
    setBlock(blocks, protectedKeys, 0, 0, i, 'stone', true);
    setBlock(blocks, protectedKeys, i, 0, 1, 'cobble', true);
    setBlock(blocks, protectedKeys, i, 0, -1, 'cobble', true);
    setBlock(blocks, protectedKeys, 1, 0, i, 'cobble', true);
    setBlock(blocks, protectedKeys, -1, 0, i, 'cobble', true);
  }

  // Center raised monument pedestal
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      setBlock(blocks, protectedKeys, dx, 1, dz, Math.abs(dx) === 2 || Math.abs(dz) === 2 ? 'stone' : 'emerald_block', true);
    }
  }
  // 4 corner pillars on center monument
  const pillarCoords = [[-2, -2], [2, -2], [-2, 2], [2, 2]];
  for (const [px, pz] of pillarCoords) {
    setBlock(blocks, protectedKeys, px, 2, pz, 'cobble', true);
    setBlock(blocks, protectedKeys, px, 3, pz, 'cobble', true);
    setBlock(blocks, protectedKeys, px, 4, pz, 'gold_block', true);
  }

  // Center diagonal decorative trees
  buildVoxelTree(blocks, protectedKeys, 6, 0, 6, 4);
  buildVoxelTree(blocks, protectedKeys, -6, 0, -6, 4);
  buildVoxelTree(blocks, protectedKeys, 6, 0, -6, 3);
  buildVoxelTree(blocks, protectedKeys, -6, 0, 6, 3);

  // 2. Four Diamond Islands (diagonals)
  const diamondCoords: Array<{ id: string; x: number; z: number }> = [
    { id: 'gen_dia_ne', x: 22, z: -22 },
    { id: 'gen_dia_nw', x: -22, z: -22 },
    { id: 'gen_dia_se', x: 22, z: 22 },
    { id: 'gen_dia_sw', x: -22, z: 22 },
  ];

  const generators: GeneratorState[] = [
    // 4 Emerald generators at center
    { id: 'gen_eme_n', type: 'emerald', position: { x: 0, y: 1.2, z: -5 }, intervalSec: 20, nextSpawnAt: 0 },
    { id: 'gen_eme_s', type: 'emerald', position: { x: 0, y: 1.2, z: 5 }, intervalSec: 20, nextSpawnAt: 0 },
    { id: 'gen_eme_e', type: 'emerald', position: { x: 5, y: 1.2, z: 0 }, intervalSec: 20, nextSpawnAt: 0 },
    { id: 'gen_eme_w', type: 'emerald', position: { x: -5, y: 1.2, z: 0 }, intervalSec: 20, nextSpawnAt: 0 },
  ];

  for (const d of diamondCoords) {
    buildFloatingIsland(blocks, protectedKeys, d.x, 0, d.z, 4, 4, 4, 'stone', 'cobble');
    setBlock(blocks, protectedKeys, d.x, 0, d.z, 'diamond_block', true);
    // Small diamond shrine corners
    setBlock(blocks, protectedKeys, d.x + 2, 1, d.z + 2, 'cobble', true);
    setBlock(blocks, protectedKeys, d.x - 2, 1, d.z - 2, 'cobble', true);
    generators.push({
      id: d.id,
      type: 'diamond',
      position: { x: d.x, y: 1.2, z: d.z },
      intervalSec: 12,
      nextSpawnAt: 0,
    });
  }

  // 3. Four Team Islands (RED +Z, BLUE -Z, GREEN +X, YELLOW -X)
  const teamLayouts: Array<{
    id: TeamId;
    cx: number;
    cz: number;
    bedOffset: Vec3;
    bedFacing: 'north' | 'south' | 'east' | 'west';
    spawnOffset: Vec3;
    genOffset: Vec3;
    shopOffset: Vec3;
    treeOffset: Vec3;
    bridgeDir: Vec3;
  }> = [
    {
      id: 'red',
      cx: 0,
      cz: 32,
      bedOffset: { x: 0, y: 1, z: -2 },
      bedFacing: 'south',
      spawnOffset: { x: 0, y: 1.2, z: 3 },
      genOffset: { x: 0, y: 1.2, z: 5.5 },
      shopOffset: { x: -4.5, y: 1, z: 1.5 },
      treeOffset: { x: 5, y: 0, z: 4 },
      bridgeDir: { x: 0, y: 0, z: -1 },
    },
    {
      id: 'blue',
      cx: 0,
      cz: -32,
      bedOffset: { x: 0, y: 1, z: 2 },
      bedFacing: 'north',
      spawnOffset: { x: 0, y: 1.2, z: -3 },
      genOffset: { x: 0, y: 1.2, z: -5.5 },
      shopOffset: { x: 4.5, y: 1, z: -1.5 },
      treeOffset: { x: -5, y: 0, z: -4 },
      bridgeDir: { x: 0, y: 0, z: 1 },
    },
    {
      id: 'green',
      cx: 32,
      cz: 0,
      bedOffset: { x: -2, y: 1, z: 0 },
      bedFacing: 'east',
      spawnOffset: { x: 3, y: 1.2, z: 0 },
      genOffset: { x: 5.5, y: 1.2, z: 0 },
      shopOffset: { x: 1.5, y: 1, z: 4.5 },
      treeOffset: { x: 4, y: 0, z: -5 },
      bridgeDir: { x: -1, y: 0, z: 0 },
    },
    {
      id: 'yellow',
      cx: -32,
      cz: 0,
      bedOffset: { x: 2, y: 1, z: 0 },
      bedFacing: 'west',
      spawnOffset: { x: -3, y: 1.2, z: 0 },
      genOffset: { x: -5.5, y: 1.2, z: 0 },
      shopOffset: { x: -1.5, y: 1, z: -4.5 },
      treeOffset: { x: -4, y: 0, z: 5 },
      bridgeDir: { x: 1, y: 0, z: 0 },
    },
  ];

  const teams = {} as Record<TeamId, TeamState>;

  for (const layout of teamLayouts) {
    const meta = TEAM_META[layout.id];
    buildFloatingIsland(blocks, protectedKeys, layout.cx, 0, layout.cz, 7, 7, 5, 'grass', meta.wool);

    // Team wool floor pad around bed & forge area
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        setBlock(blocks, protectedKeys, layout.cx + dx, 0, layout.cz + dz, meta.wool, true);
      }
    }
    // Iron forge recess
    const gx = Math.round(layout.cx + layout.genOffset.x);
    const gz = Math.round(layout.cz + layout.genOffset.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        setBlock(blocks, protectedKeys, gx + dx, 0, gz + dz, dx === 0 && dz === 0 ? 'iron_block' : 'planks_dark', true);
      }
    }

    // Starter bridge stub pointing toward center (gap left for players to bridge!)
    for (let step = 7; step <= 11; step++) {
      const bx = layout.cx + layout.bridgeDir.x * step;
      const bz = layout.cz + layout.bridgeDir.z * step;
      setBlock(blocks, protectedKeys, bx, 0, bz, 'wood', true);
      // Side rail blocks on the first 2 tiles
      if (step <= 8) {
        if (layout.bridgeDir.x === 0) {
          setBlock(blocks, protectedKeys, bx - 1, 0, bz, meta.wool, true);
          setBlock(blocks, protectedKeys, bx + 1, 0, bz, meta.wool, true);
        } else {
          setBlock(blocks, protectedKeys, bx, 0, bz - 1, meta.wool, true);
          setBlock(blocks, protectedKeys, bx, 0, bz + 1, meta.wool, true);
        }
      }
    }

    // Decorative back wall pillars for silhouette readability
    const tx = layout.cx + layout.treeOffset.x;
    const tz = layout.cz + layout.treeOffset.z;
    buildVoxelTree(blocks, protectedKeys, tx, 0, tz, 4);

    // Shopkeeper platform
    const sx = Math.round(layout.cx + layout.shopOffset.x);
    const sz = Math.round(layout.cz + layout.shopOffset.z);
    setBlock(blocks, protectedKeys, sx, 0, sz, 'wood', true);

    teams[layout.id] = {
      id: layout.id,
      name: meta.name,
      color: meta.color,
      bedAlive: true,
      bedPos: {
        x: layout.cx + layout.bedOffset.x,
        y: layout.bedOffset.y,
        z: layout.cz + layout.bedOffset.z,
      },
      bedFacing: layout.bedFacing,
      spawnPos: {
        x: layout.cx + layout.spawnOffset.x,
        y: layout.spawnOffset.y,
        z: layout.cz + layout.spawnOffset.z,
      },
      shopPos: {
        x: sx,
        y: 1,
        z: sz,
      },
      alivePlayers: 0,
    };

    // Team Iron & Gold Generators
    generators.push({
      id: `gen_${layout.id}_iron`,
      type: 'iron',
      position: { x: layout.cx + layout.genOffset.x, y: 1.2, z: layout.cz + layout.genOffset.z },
      intervalSec: 1.6,
      team: layout.id,
      nextSpawnAt: 0,
    });
    generators.push({
      id: `gen_${layout.id}_gold`,
      type: 'gold',
      position: { x: layout.cx + layout.genOffset.x, y: 1.2, z: layout.cz + layout.genOffset.z },
      intervalSec: 5.5,
      team: layout.id,
      nextSpawnAt: 0,
    });
  }

  return { blocks, protectedKeys, teams, generators };
}
