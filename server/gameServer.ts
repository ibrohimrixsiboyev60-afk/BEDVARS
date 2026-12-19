import crypto from 'crypto';
import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ActiveProjectile,
  BlockType,
  ChatMessage,
  DroppedResource,
  GeneratorState,
  HotbarItemId,
  KillFeedEvent,
  PlayerInventory,
  PlayerState,
  ResourceType,
  RoomPhase,
  RoomSnapshot,
  RoomSummary,
  TeamId,
  TeamState,
  Vec3,
} from '../shared/types.ts';
import {
  ARMOR_REDUCTION,
  MAP_NAME,
  SHOP_ITEMS,
  SWORD_DAMAGE,
  TEAM_META,
} from '../shared/catalog.ts';
import {
  blockKey,
  buildBedwarsWorld,
  WORLD_BOUND_XZ,
  WORLD_MAX_Y,
  WORLD_MIN_Y,
} from '../shared/map.ts';
import { verifyToken } from './auth.ts';
import { findUserById, recordMatchResult } from './db.ts';

const TEAM_ORDER: TeamId[] = ['red', 'blue', 'green', 'yellow'];
const MAX_PLAYERS_PER_ROOM = 8;
const MAX_PLAYERS_PER_TEAM = 2;
const COUNTDOWN_SECONDS = 15;
const RESPAWN_SECONDS = 4;
const BOT_NAMES = [
  'Sardor_AI',
  'Temur_Bot',
  'Jasur_Pro',
  'Aziz_PvP',
  'Bekzod_Sky',
  'Otabek_Bed',
  'Dilshod_Rush',
  'Kamol_Guard',
];
const BOT_SKINS = ['skin_classic', 'skin_obsidian', 'skin_solar', 'skin_emerald'];
const BOT_ACCESSORIES = ['acc_none', 'acc_crown', 'acc_halo', 'acc_horns'];

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  username: string;
  avatar: string;
  skin: string;
  effect: string;
  accessory: string;
  roomId: string | null;
  lastChatAt: number;
}

interface InternalRoom {
  id: string;
  mapName: string;
  phase: RoomPhase;
  hostId: string;
  createdAt: number;
  countdownEndAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
  winnerTeam: TeamId | null;
  startingTeamCount: number;
  resultSaved: boolean;

  players: Map<string, PlayerState>;
  disconnectedAt: Map<string, number>;
  teams: Record<TeamId, TeamState>;
  generators: GeneratorState[];
  droppedResources: DroppedResource[];
  projectiles: ActiveProjectile[];
  blocks: Map<string, BlockType>;
  protectedKeys: Set<string>;
  blockChanges: Map<string, { x: number; y: number; z: number; type: BlockType | null }>;
  chat: ChatMessage[];
  events: KillFeedEvent[];
  lastAttackBy: Map<string, number>;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, InternalRoom>();

function makeRoomId(): string {
  return `BW-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function defaultInventory(): PlayerInventory {
  return {
    iron: 0,
    gold: 0,
    diamond: 0,
    emerald: 0,
    sword: 'wooden_sword',
    armor: 'none',
    tools: [],
    blocks: {
      wool: 16, // Give starter wool so players can immediately build!
      wood: 0,
      stone: 0,
      end_stone: 0,
    },
    specials: {
      tnt: 0,
      fireball: 0,
      golden_apple: 0,
    },
  };
}

function createRoom(hostId: string): InternalRoom {
  const blueprint = buildBedwarsWorld();
  const id = makeRoomId();
  const room: InternalRoom = {
    id,
    mapName: MAP_NAME,
    phase: 'lobby',
    hostId,
    createdAt: Date.now(),
    countdownEndAt: null,
    startedAt: null,
    endedAt: null,
    winnerTeam: null,
    startingTeamCount: 0,
    resultSaved: false,
    players: new Map(),
    disconnectedAt: new Map(),
    teams: blueprint.teams,
    generators: blueprint.generators,
    droppedResources: [],
    projectiles: [],
    blocks: blueprint.blocks,
    protectedKeys: blueprint.protectedKeys,
    blockChanges: new Map(),
    chat: [],
    events: [],
    lastAttackBy: new Map(),
  };
  rooms.set(id, room);
  return room;
}

function pushEvent(room: InternalRoom, text: string, kind: KillFeedEvent['kind'], team?: TeamId) {
  room.events.push({
    id: crypto.randomUUID(),
    text,
    kind,
    team,
    timestamp: Date.now(),
  });
  if (room.events.length > 24) {
    room.events = room.events.slice(-24);
  }
}

function pushChat(room: InternalRoom, msg: Omit<ChatMessage, 'id' | 'timestamp'>) {
  room.chat.push({
    ...msg,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
  });
  if (room.chat.length > 60) {
    room.chat = room.chat.slice(-60);
  }
}

function pickBalancedTeam(room: InternalRoom): TeamId {
  const counts: Record<TeamId, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const p of room.players.values()) {
    counts[p.team] += 1;
  }
  const available = TEAM_ORDER.filter((t) => counts[t] < MAX_PLAYERS_PER_TEAM);
  if (available.length === 0) return 'red';
  available.sort((a, b) => counts[a] - counts[b]);
  return available[0];
}

function getRoomSnapshot(room: InternalRoom): RoomSnapshot {
  const now = Date.now();
  const teamCounts: Record<TeamId, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const p of room.players.values()) {
    if (!p.eliminated) teamCounts[p.team] += 1;
  }
  const teamsCopy = {
    red: { ...room.teams.red, alivePlayers: teamCounts.red },
    blue: { ...room.teams.blue, alivePlayers: teamCounts.blue },
    green: { ...room.teams.green, alivePlayers: teamCounts.green },
    yellow: { ...room.teams.yellow, alivePlayers: teamCounts.yellow },
  };

  return {
    id: room.id,
    mapName: room.mapName,
    phase: room.phase,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    hostId: room.hostId,
    countdownSec:
      room.phase === 'countdown' && room.countdownEndAt
        ? Math.max(0, Math.ceil((room.countdownEndAt - now) / 1000))
        : 0,
    matchElapsedSec:
      room.startedAt && (room.phase === 'playing' || room.phase === 'ended')
        ? Math.max(0, Math.floor(((room.endedAt ?? now) - room.startedAt) / 1000))
        : 0,
    winnerTeam: room.winnerTeam,
    players: Array.from(room.players.values()),
    teams: teamsCopy,
    generators: room.generators,
    droppedResources: room.droppedResources,
    projectiles: room.projectiles,
    blockChanges: Array.from(room.blockChanges.values()),
    chat: room.chat.slice(-40),
    events: room.events.slice(-12),
    serverTime: now,
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: InternalRoom, payload: unknown) {
  for (const player of room.players.values()) {
    const client = clients.get(player.id);
    if (client && client.roomId === room.id) {
      sendJson(client.ws, payload);
    }
  }
}

function broadcastSnapshot(room: InternalRoom) {
  broadcastRoom(room, { type: 'room_state', room: getRoomSnapshot(room) });
}

function broadcastRoomsList() {
  const list = getPublicRoomsList();
  for (const client of clients.values()) {
    if (!client.roomId) {
      sendJson(client.ws, { type: 'rooms_list', rooms: list });
    }
  }
}

function findActiveRoomForUser(userId: string): InternalRoom | undefined {
  for (const room of rooms.values()) {
    if (room.players.has(userId) && room.phase !== 'ended') {
      return room;
    }
  }
  return undefined;
}

function startMatch(room: InternalRoom) {
  const now = Date.now();
  // If starting alone with no opponents, automatically populate teams with AI bots
  if (room.players.size < 2) {
    fillRoomWithBots(room);
    pushChat(room, {
      senderId: 'system',
      senderName: 'System',
      system: true,
      text: 'Jamoalarni to‘ldirish uchun AI botlar qo‘shildi!',
    });
  }

  room.phase = 'playing';
  room.countdownEndAt = null;
  room.startedAt = now;
  room.endedAt = null;
  room.winnerTeam = null;
  room.resultSaved = false;

  const activeTeams = new Set<TeamId>();
  for (const p of room.players.values()) {
    activeTeams.add(p.team);
    const spawn = room.teams[p.team].spawnPos;
    p.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    // Face toward center island
    p.rotationY = Math.atan2(-spawn.x, -spawn.z) + Math.PI;
    p.rotationX = 0;
    p.hp = p.maxHp;
    p.alive = true;
    p.eliminated = false;
    p.respawnTimer = 0;
    p.kills = 0;
    p.deaths = 0;
    p.bedsBroken = 0;
    p.coinsEarned = 0;
    p.inventory = defaultInventory();
    p.heldItem = 'wooden_sword';
    p.activeSlot = 0;
  }
  room.startingTeamCount = activeTeams.size;

  for (const g of room.generators) {
    g.nextSpawnAt = now + g.intervalSec * 500;
  }

  pushEvent(room, 'O‘yin boshlandi! Karavotingizni himoya qiling!', 'info');
  broadcastRoom(room, { type: 'fx', kind: 'match_start' });
  broadcastSnapshot(room);
  broadcastRoomsList();
}

function restartMatch(room: InternalRoom) {
  const now = Date.now();
  const blueprint = buildBedwarsWorld();
  room.blocks = blueprint.blocks;
  room.protectedKeys = blueprint.protectedKeys;
  room.teams = blueprint.teams;
  room.generators = blueprint.generators;
  room.blockChanges.clear();
  room.droppedResources = [];
  room.projectiles = [];
  room.events = [];
  room.lastAttackBy.clear();

  room.phase = 'playing';
  room.countdownEndAt = null;
  room.startedAt = now;
  room.endedAt = null;
  room.winnerTeam = null;
  room.resultSaved = false;

  const activeTeams = new Set<TeamId>();
  for (const p of room.players.values()) {
    activeTeams.add(p.team);
    const spawn = room.teams[p.team].spawnPos;
    p.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    p.rotationY = Math.atan2(-spawn.x, -spawn.z) + Math.PI;
    p.rotationX = 0;
    p.hp = p.maxHp;
    p.alive = true;
    p.eliminated = false;
    p.respawnTimer = 0;
    p.kills = 0;
    p.deaths = 0;
    p.bedsBroken = 0;
    p.coinsEarned = 0;
    p.inventory = defaultInventory();
    p.heldItem = 'wooden_sword';
    p.activeSlot = 0;
  }
  room.startingTeamCount = activeTeams.size;

  for (const g of room.generators) {
    g.nextSpawnAt = now + g.intervalSec * 500;
  }

  pushEvent(room, 'O‘yin boshqattan boshlandi!', 'info');
  pushChat(room, {
    senderId: 'system',
    senderName: 'System',
    system: true,
    text: 'O‘yin boshqattan boshlandi! Barcha karavotlar va xarita tiklandi.',
  });
  broadcastRoom(room, { type: 'fx', kind: 'match_restart' });
  for (const p of room.players.values()) {
    if (p.isBot) continue;
    const c = clients.get(p.id);
    if (c && c.roomId === room.id) {
      sendJson(c.ws, { type: 'respawn', pos: p.position });
    }
  }
  broadcastSnapshot(room);
  broadcastRoomsList();
}

function addPlayerToRoom(room: InternalRoom, client: ConnectedClient) {
  const existing = room.players.get(client.userId);
  if (existing) {
    existing.connected = true;
    room.disconnectedAt.delete(client.userId);
    client.roomId = room.id;
    sendJson(client.ws, { type: 'joined_room', room: getRoomSnapshot(room) });
    broadcastSnapshot(room);
    return;
  }

  // If room is already playing, allow a real friend to take over a bot's slot
  if (room.phase === 'playing') {
    const botToReplace = Array.from(room.players.values()).find((p) => p.isBot);
    if (!botToReplace) {
      sendJson(client.ws, { type: 'error', message: 'Bu o‘yin allaqachon boshlangan va bo‘sh joy yo‘q.' });
      return;
    }
    const spawn = room.teams[botToReplace.team].spawnPos;
    const replacement: PlayerState = {
      ...botToReplace,
      id: client.userId,
      username: client.username,
      avatar: client.avatar,
      skin: client.skin,
      effect: client.effect,
      accessory: client.accessory,
      isBot: false,
      connected: true,
      ready: true,
      position: botToReplace.alive ? { ...botToReplace.position } : { ...spawn },
    };
    room.players.delete(botToReplace.id);
    room.players.set(client.userId, replacement);
    client.roomId = room.id;
    pushChat(room, {
      senderId: 'system',
      senderName: 'System',
      system: true,
      text: `${client.username} (${TEAM_META[replacement.team].name}) ${botToReplace.username} o‘rniga o‘yinga qo‘shildi!`,
    });
    sendJson(client.ws, { type: 'joined_room', room: getRoomSnapshot(room) });
    sendJson(client.ws, { type: 'respawn', pos: replacement.position });
    broadcastSnapshot(room);
    broadcastRoomsList();
    return;
  }

  if (room.phase === 'ended') {
    sendJson(client.ws, { type: 'error', message: 'Bu o‘yin yakunlangan.' });
    return;
  }

  // In lobby/countdown, if room is full with bots, replace a bot so a real friend can always join
  if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
    const botToEvict = Array.from(room.players.values()).find((p) => p.isBot);
    if (botToEvict) {
      room.players.delete(botToEvict.id);
      pushChat(room, {
        senderId: 'system',
        senderName: 'System',
        system: true,
        text: `${client.username} qo‘shilishi uchun ${botToEvict.username} bo‘shatildi.`,
      });
    } else {
      sendJson(client.ws, { type: 'error', message: 'Xona to‘la (8/8).' });
      return;
    }
  }

  const team = pickBalancedTeam(room);
  const spawnOffsetAngle = (room.players.size / MAX_PLAYERS_PER_ROOM) * Math.PI * 2;
  const player: PlayerState = {
    id: client.userId,
    username: client.username,
    avatar: client.avatar,
    team,
    skin: client.skin,
    effect: client.effect,
    accessory: client.accessory,
    position: {
      x: Math.cos(spawnOffsetAngle) * 3.5,
      y: 1.0,
      z: Math.sin(spawnOffsetAngle) * 3.5,
    },
    rotationY: spawnOffsetAngle + Math.PI,
    rotationX: 0,
    hp: 20,
    maxHp: 20,
    alive: true,
    eliminated: false,
    respawnTimer: 0,
    ready: false,
    connected: true,
    kills: 0,
    deaths: 0,
    bedsBroken: 0,
    coinsEarned: 0,
    sprinting: false,
    attackingAt: 0,
    hurtAt: 0,
    activeSlot: 0,
    heldItem: 'wooden_sword',
    inventory: defaultInventory(),
  };

  room.players.set(client.userId, player);
  client.roomId = room.id;
  pushChat(room, {
    senderId: 'system',
    senderName: 'System',
    system: true,
    text: `${client.username} (${TEAM_META[team].name}) lobbyga qo‘shildi.`,
  });

  sendJson(client.ws, { type: 'joined_room', room: getRoomSnapshot(room) });
  broadcastSnapshot(room);
  broadcastRoomsList();
}

function removePlayerFromRoom(client: ConnectedClient, explicitLeave: boolean) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) {
    client.roomId = null;
    return;
  }

  const player = room.players.get(client.userId);
  if (!player) {
    client.roomId = null;
    return;
  }

  if (explicitLeave || room.phase === 'lobby' || room.phase === 'countdown') {
    room.players.delete(client.userId);
    room.disconnectedAt.delete(client.userId);
    pushChat(room, {
      senderId: 'system',
      senderName: 'System',
      system: true,
      text: `${player.username} xonadan chiqdi.`,
    });
    if (room.hostId === client.userId) {
      const nextHuman = Array.from(room.players.values()).find((p) => !p.isBot);
      const next = nextHuman || (room.players.values().next().value as PlayerState | undefined);
      if (next) room.hostId = next.id;
    }
    if (room.phase === 'countdown') {
      const anyHumanReady = Array.from(room.players.values()).some((p) => !p.isBot && p.ready);
      if (!anyHumanReady) {
        room.phase = 'lobby';
        room.countdownEndAt = null;
      }
    }
  } else {
    // Allow 45-second reconnection during active match
    player.connected = false;
    room.disconnectedAt.set(client.userId, Date.now());
  }

  client.roomId = null;
  const hasHumans = Array.from(room.players.values()).some((p) => !p.isBot);
  if ((!hasHumans || room.players.size === 0) && room.phase !== 'playing') {
    rooms.delete(room.id);
    broadcastRoomsList();
    return;
  }
  if (!hasHumans && room.phase === 'playing') {
    rooms.delete(room.id);
    broadcastRoomsList();
    return;
  }
  broadcastSnapshot(room);
  broadcastRoomsList();
}

function addBotToRoom(room: InternalRoom, preferredTeam?: TeamId): boolean {
  if (room.players.size >= MAX_PLAYERS_PER_ROOM) return false;
  if (room.phase !== 'lobby' && room.phase !== 'countdown') return false;

  const usedNames = new Set(Array.from(room.players.values()).map((p) => p.username));
  const baseName = BOT_NAMES.find((n) => !usedNames.has(n)) || `Bot_${Math.floor(Math.random() * 999)}`;

  let team: TeamId = preferredTeam || pickBalancedTeam(room);
  const teamCount = Array.from(room.players.values()).filter((p) => p.team === team).length;
  if (teamCount >= MAX_PLAYERS_PER_TEAM) {
    team = pickBalancedTeam(room);
  }

  const botId = `bot_${crypto.randomBytes(4).toString('hex')}`;
  const angle = (room.players.size / MAX_PLAYERS_PER_ROOM) * Math.PI * 2;
  const bot: PlayerState = {
    id: botId,
    username: baseName,
    avatar: 'knight',
    team,
    skin: BOT_SKINS[room.players.size % BOT_SKINS.length],
    effect: 'effect_sparks',
    accessory: BOT_ACCESSORIES[room.players.size % BOT_ACCESSORIES.length],
    position: {
      x: Math.cos(angle) * 3.5,
      y: 1.0,
      z: Math.sin(angle) * 3.5,
    },
    rotationY: angle + Math.PI,
    rotationX: 0,
    hp: 20,
    maxHp: 20,
    alive: true,
    eliminated: false,
    respawnTimer: 0,
    ready: true,
    connected: true,
    isBot: true,
    kills: 0,
    deaths: 0,
    bedsBroken: 0,
    coinsEarned: 0,
    sprinting: false,
    attackingAt: 0,
    hurtAt: 0,
    activeSlot: 0,
    heldItem: 'wooden_sword',
    inventory: defaultInventory(),
  };

  room.players.set(botId, bot);
  pushChat(room, {
    senderId: 'system',
    senderName: 'System',
    system: true,
    text: `${bot.username} (${TEAM_META[team].name}) qo‘shildi.`,
  });
  return true;
}

function fillRoomWithBots(room: InternalRoom): number {
  let added = 0;
  // First ensure every team has at least 1 player
  for (const t of TEAM_ORDER) {
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) break;
    const count = Array.from(room.players.values()).filter((p) => p.team === t).length;
    if (count === 0 && addBotToRoom(room, t)) {
      added += 1;
    }
  }
  // Then fill remaining slots up to 8/8
  while (room.players.size < MAX_PLAYERS_PER_ROOM) {
    if (!addBotToRoom(room)) break;
    added += 1;
  }
  return added;
}

function removeBotFromRoom(room: InternalRoom, botId: string): boolean {
  if (room.phase !== 'lobby' && room.phase !== 'countdown') return false;
  const p = room.players.get(botId);
  if (!p || !p.isBot) return false;
  room.players.delete(botId);
  pushChat(room, {
    senderId: 'system',
    senderName: 'System',
    system: true,
    text: `${p.username} olib tashlandi.`,
  });
  return true;
}

function updateBotsAI(room: InternalRoom, now: number) {
  const dt = 0.1; // tickRooms runs every 100ms
  for (const bot of room.players.values()) {
    if (!bot.isBot || !bot.alive) continue;

    // 1. Passive bot shopping upgrades when carrying resources
    const inv = bot.inventory;
    if (inv.blocks.wool < 10 && inv.iron >= 8) {
      handleShopBuy(room, bot, 'wool');
    } else if (inv.sword === 'wooden_sword' && inv.iron >= 10) {
      handleShopBuy(room, bot, 'stone_sword');
    } else if (inv.armor === 'none' && inv.iron >= 40) {
      handleShopBuy(room, bot, 'chain_armor');
    } else if (inv.sword === 'stone_sword' && inv.gold >= 7) {
      handleShopBuy(room, bot, 'iron_sword');
    } else if (inv.armor === 'chain_armor' && inv.gold >= 12) {
      handleShopBuy(room, bot, 'iron_armor');
    }

    // 2. Choose objective: defend own bed > chase nearby enemy > raid enemy bed > center
    const myTeam = room.teams[bot.team];
    let targetPos: Vec3 | null = null;
    let targetEnemy: PlayerState | null = null;
    let targetBedTeam: TeamId | null = null;

    // Nearest enemy player
    let closestEnemyDist = Infinity;
    for (const other of room.players.values()) {
      if (!other.alive || other.team === bot.team) continue;
      const d = Math.hypot(other.position.x - bot.position.x, other.position.z - bot.position.z);
      if (d < closestEnemyDist) {
        closestEnemyDist = d;
        targetEnemy = other;
      }
    }

    // Defend own bed if enemy is close to our island
    const enemyNearMyBed =
      myTeam.bedAlive &&
      targetEnemy &&
      Math.hypot(targetEnemy.position.x - myTeam.bedPos.x, targetEnemy.position.z - myTeam.bedPos.z) < 11;

    if (enemyNearMyBed && targetEnemy) {
      targetPos = targetEnemy.position;
    } else if (targetEnemy && closestEnemyDist < 10) {
      targetPos = targetEnemy.position;
    } else {
      // Find closest surviving enemy bed
      let bestBedDist = Infinity;
      for (const tid of TEAM_ORDER) {
        if (tid === bot.team) continue;
        const ts = room.teams[tid];
        if (!ts.bedAlive) continue;
        const d = Math.hypot(ts.bedPos.x - bot.position.x, ts.bedPos.z - bot.position.z);
        if (d < bestBedDist) {
          bestBedDist = d;
          targetBedTeam = tid;
          targetPos = ts.bedPos;
        }
      }
      // Fallback: hunt remaining alive enemy player
      if (!targetPos && targetEnemy) {
        targetPos = targetEnemy.position;
      }
      // Fallback: patrol center island
      if (!targetPos) {
        targetPos = { x: 0, y: 1.2, z: 0 };
      }
    }

    // 3. Melee attack enemy player if within range
    if (targetEnemy && closestEnemyDist <= 3.3) {
      const lastAtk = room.lastAttackBy.get(bot.id) ?? 0;
      if (now - lastAtk >= 720) {
        room.lastAttackBy.set(bot.id, now);
        bot.attackingAt = now;
        const baseDmg = SWORD_DAMAGE[bot.inventory.sword] * 0.72; // Fair bot balance
        const reduction = ARMOR_REDUCTION[targetEnemy.inventory.armor];
        const finalDmg = Math.max(1, baseDmg * (1 - reduction));
        targetEnemy.hp = Math.max(0, targetEnemy.hp - finalDmg);
        targetEnemy.hurtAt = now;

        const tc = clients.get(targetEnemy.id);
        if (tc) {
          const dx = targetEnemy.position.x - bot.position.x;
          const dz = targetEnemy.position.z - bot.position.z;
          const len = Math.max(0.1, Math.hypot(dx, dz));
          sendJson(tc.ws, {
            type: 'knockback',
            vx: (dx / len) * 5.8,
            vy: 3.6,
            vz: (dz / len) * 5.8,
          });
        }

        broadcastRoom(room, {
          type: 'fx',
          kind: 'hit',
          pos: { x: targetEnemy.position.x, y: targetEnemy.position.y + 1.1, z: targetEnemy.position.z },
          damage: Number(finalDmg.toFixed(1)),
          attackerId: bot.id,
          targetId: targetEnemy.id,
          effect: bot.effect,
        });

        if (targetEnemy.hp <= 0) {
          killPlayer(room, targetEnemy, bot);
          checkVictory(room);
        }
      }
    }

    // 4. Destroy enemy bed if right beside it (after initial 12s opening period)
    const matchAgeMs = room.startedAt ? now - room.startedAt : 0;
    if (targetBedTeam && matchAgeMs > 12000) {
      const bedPos = room.teams[targetBedTeam].bedPos;
      const bedDist = Math.hypot(bedPos.x - bot.position.x, bedPos.z - bot.position.z);
      if (bedDist <= 2.6) {
        const lastAtk = room.lastAttackBy.get(bot.id) ?? 0;
        if (now - lastAtk >= 850) {
          room.lastAttackBy.set(bot.id, now);
          bot.attackingAt = now;
          destroyBed(room, targetBedTeam, bot);
        }
      }
    }

    // 5. Move toward target & auto-bridge across sky void with wool!
    if (targetPos) {
      const dx = targetPos.x - bot.position.x;
      const dz = targetPos.z - bot.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.8) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const speed = dist > 10 ? 4.4 : 3.6;
        bot.rotationY = Math.atan2(-dirX, -dirZ);
        bot.sprinting = dist > 10;

        const nextX = bot.position.x + dirX * speed * dt;
        const nextZ = bot.position.z + dirZ * speed * dt;
        const bx = Math.round(nextX);
        const bz = Math.round(nextZ);
        const groundKey = blockKey(bx, 0, bz);
        // Also fill the step right under the bot's feet for solid diagonal bridges
        const curBx = Math.round(bot.position.x);
        const curBz = Math.round(bot.position.z);
        const bridgeCells: Array<[number, number]> = [[bx, bz], [bx, curBz], [curBx, bz]];

        for (const [px, pz] of bridgeCells) {
          const gk = blockKey(px, 0, pz);
          if (!room.blocks.has(gk) && Math.abs(px) < WORLD_BOUND_XZ - 2 && Math.abs(pz) < WORLD_BOUND_XZ - 2) {
            if (bot.inventory.blocks.wool <= 0) {
              bot.inventory.blocks.wool = 8;
            }
            const woolType = TEAM_META[bot.team].wool;
            bot.inventory.blocks.wool -= 1;
            room.blocks.set(gk, woolType);
            room.blockChanges.set(gk, { x: px, y: 0, z: pz, type: woolType });
            bot.heldItem = 'wool';
            if (px === bx && pz === bz) {
              broadcastRoom(room, { type: 'fx', kind: 'place', pos: { x: px, y: 0, z: pz }, blockType: woolType });
            }
          }
        }
        if (room.blocks.has(groundKey)) {
          bot.heldItem = bot.inventory.sword;
        }

        // Small hop if climbing onto an obstacle block at y=1
        const headBlock = room.blocks.has(blockKey(bx, 1, bz));
        bot.position.x = Math.max(-WORLD_BOUND_XZ + 1, Math.min(WORLD_BOUND_XZ - 1, nextX));
        bot.position.z = Math.max(-WORLD_BOUND_XZ + 1, Math.min(WORLD_BOUND_XZ - 1, nextZ));
        bot.position.y = headBlock ? 2.05 : 1.05;
      } else {
        bot.sprinting = false;
      }
    }
  }
}

function evaluateCountdown(room: InternalRoom) {
  const anyHumanReady = Array.from(room.players.values()).some((p) => !p.isBot && p.ready);
  if (room.phase === 'lobby') {
    if (anyHumanReady) {
      room.phase = 'countdown';
      room.countdownEndAt = Date.now() + COUNTDOWN_SECONDS * 1000;
      pushChat(room, {
        senderId: 'system',
        senderName: 'System',
        system: true,
        text: '15 soniyadan so‘ng o‘yin boshlanadi!',
      });
      broadcastRoomsList();
    }
  } else if (room.phase === 'countdown') {
    if (!anyHumanReady) {
      room.phase = 'lobby';
      room.countdownEndAt = null;
      broadcastRoomsList();
    } else if (room.countdownEndAt && Date.now() >= room.countdownEndAt) {
      startMatch(room);
    }
  }
}

function killPlayer(room: InternalRoom, victim: PlayerState, killer?: PlayerState, reason?: string) {
  if (!victim.alive) return;
  victim.alive = false;
  victim.hp = 0;
  victim.deaths += 1;

  // Transfer 30% of victim's iron/gold to killer on kill
  if (killer && killer.id !== victim.id) {
    killer.kills += 1;
    killer.coinsEarned += 20;
    const lootIron = Math.floor(victim.inventory.iron * 0.4);
    const lootGold = Math.floor(victim.inventory.gold * 0.4);
    killer.inventory.iron += lootIron;
    killer.inventory.gold += lootGold;
    broadcastRoom(room, {
      type: 'fx',
      kind: 'kill',
      pos: victim.position,
      color: TEAM_META[killer.team].color,
      killerId: killer.id,
      victimId: victim.id,
    });
  }

  victim.inventory.iron = 0;
  victim.inventory.gold = 0;
  victim.inventory.diamond = 0;
  victim.inventory.emerald = 0;

  const teamState = room.teams[victim.team];
  if (teamState.bedAlive) {
    victim.respawnTimer = RESPAWN_SECONDS;
    const msg = killer
      ? `${killer.username} → ${victim.username}`
      : `${victim.username} ${reason || 'bo‘shliqqa tushib ketdi'}`;
    pushEvent(room, msg, 'kill', victim.team);
  } else {
    victim.eliminated = true;
    victim.respawnTimer = 0;
    const msg = killer
      ? `FINAL KILL: ${killer.username} → ${victim.username}`
      : `ELIMINATED: ${victim.username}`;
    pushEvent(room, msg, 'elimination', victim.team);
  }
}

async function finishMatch(room: InternalRoom, winnerTeam: TeamId) {
  if (room.phase === 'ended' || room.resultSaved) return;
  room.phase = 'ended';
  room.endedAt = Date.now();
  room.winnerTeam = winnerTeam;
  room.resultSaved = true;

  const durationSec = room.startedAt ? Math.max(1, Math.floor((room.endedAt - room.startedAt) / 1000)) : 0;

  const humanResults = Array.from(room.players.values())
    .filter((p) => !p.isBot)
    .map((p) => {
      const won = p.team === winnerTeam;
      const bonusCoins = won ? 100 : 25;
      p.coinsEarned += bonusCoins;
      return {
        userId: p.id,
        username: p.username,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        bedsBroken: p.bedsBroken,
        coinsEarned: p.coinsEarned,
        won,
      };
    });

  // Also calculate display coinsEarned for bots in scoreboard
  for (const p of room.players.values()) {
    if (p.isBot) {
      p.coinsEarned += p.team === winnerTeam ? 100 : 25;
    }
  }

  pushEvent(room, `${TEAM_META[winnerTeam].name} G‘OLIB BO‘LDI!`, 'win', winnerTeam);
  broadcastRoom(room, { type: 'fx', kind: 'victory', winnerTeam });
  broadcastSnapshot(room);

  if (humanResults.length > 0) {
    try {
      await recordMatchResult({
        roomId: room.id,
        mapName: room.mapName,
        winnerTeam,
        durationSec,
        players: humanResults,
      });
    } catch (err) {
      console.error('Failed to persist match result:', err);
    }
  }
}

function checkVictory(room: InternalRoom) {
  if (room.phase !== 'playing') return;

  // Never end the match while two or more competing teams still have their beds intact!
  const activeBeds = new Set<TeamId>();
  const startingTeams = new Set<TeamId>();
  for (const p of room.players.values()) {
    startingTeams.add(p.team);
    if (room.teams[p.team].bedAlive) {
      activeBeds.add(p.team);
    }
  }
  if (startingTeams.size >= 2 && activeBeds.size > 1) {
    return;
  }

  const survivingTeams = new Set<TeamId>();
  for (const p of room.players.values()) {
    if (room.teams[p.team].bedAlive || !p.eliminated) {
      survivingTeams.add(p.team);
    }
  }

  // Only end automatically when >= 2 teams started, <= 1 bed remains, and <= 1 team survives
  if (room.startingTeamCount >= 2 && survivingTeams.size <= 1) {
    const winner = survivingTeams.values().next().value as TeamId | undefined;
    if (winner) {
      void finishMatch(room, winner);
    }
  } else if (room.startingTeamCount === 1 && !activeBeds.size && survivingTeams.size === 0) {
    const anyTeam = Array.from(room.players.values())[0]?.team || 'red';
    void finishMatch(room, anyTeam);
  }
}

function destroyBed(room: InternalRoom, teamId: TeamId, breaker: PlayerState) {
  const team = room.teams[teamId];
  if (!team.bedAlive || breaker.team === teamId) return;
  team.bedAlive = false;
  breaker.bedsBroken += 1;
  breaker.coinsEarned += 45;

  pushEvent(
    room,
    `${TEAM_META[teamId].name} KARAVOTI ${breaker.username} tomonidan yo‘q qilindi!`,
    'bed',
    teamId,
  );
  broadcastRoom(room, {
    type: 'fx',
    kind: 'bed_destroyed',
    team: teamId,
    pos: team.bedPos,
    breaker: breaker.username,
  });
  checkVictory(room);
}

function explodeAt(room: InternalRoom, pos: Vec3, ownerId: string, radius: number) {
  const owner = room.players.get(ownerId);
  // Destroy unprotected non-endstone (or weak) blocks in radius
  const rCeil = Math.ceil(radius);
  for (let dx = -rCeil; dx <= rCeil; dx++) {
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dz = -rCeil; dz <= rCeil; dz++) {
        const dist = Math.hypot(dx, dy, dz);
        if (dist > radius) continue;
        const bx = Math.round(pos.x) + dx;
        const by = Math.round(pos.y) + dy;
        const bz = Math.round(pos.z) + dz;
        const k = blockKey(bx, by, bz);
        if (room.protectedKeys.has(k)) continue;
        const b = room.blocks.get(k);
        if (!b) continue;
        if (b === 'end_stone' && dist > radius * 0.55) continue;
        room.blocks.delete(k);
        room.blockChanges.set(k, { x: bx, y: by, z: bz, type: null });
      }
    }
  }

  // Damage nearby players (no friendly fire except slight self knockback)
  for (const p of room.players.values()) {
    if (!p.alive) continue;
    const dist = Math.hypot(p.position.x - pos.x, p.position.y - pos.y, p.position.z - pos.z);
    if (dist > radius + 1.4) continue;
    if (owner && p.team === owner.team && p.id !== owner.id) continue;
    const rawDmg = (1 - dist / (radius + 2)) * 9;
    const reduction = ARMOR_REDUCTION[p.inventory.armor];
    const dmg = Math.max(1, rawDmg * (1 - reduction));
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtAt = Date.now();
    const client = clients.get(p.id);
    if (client) {
      const nx = (p.position.x - pos.x) / Math.max(0.2, dist);
      const nz = (p.position.z - pos.z) / Math.max(0.2, dist);
      sendJson(client.ws, {
        type: 'knockback',
        vx: nx * 10,
        vy: 6.5,
        vz: nz * 10,
      });
    }
    if (p.hp <= 0) {
      killPlayer(room, p, owner, 'portlashda halok bo‘ldi');
    }
  }

  broadcastRoom(room, { type: 'fx', kind: 'explosion', pos, radius });
  checkVictory(room);
}

function handleShopBuy(room: InternalRoom, player: PlayerState, itemId: string) {
  const item = SHOP_ITEMS.find((s) => s.id === itemId);
  if (!item) return;

  const inv = player.inventory;
  if (inv[item.cost.type] < item.cost.amount) {
    const c = clients.get(player.id);
    if (c) sendJson(c.ws, { type: 'toast', kind: 'error', text: 'Resurs yetarli emas!' });
    return;
  }

  // Prevent re-buying identical/lower weapon or armor
  const swordOrder = ['wooden_sword', 'stone_sword', 'iron_sword', 'diamond_sword'];
  const armorOrder = ['none', 'chain_armor', 'iron_armor', 'diamond_armor'];

  if (item.category === 'weapons') {
    if (swordOrder.indexOf(inv.sword) >= swordOrder.indexOf(item.id)) {
      const c = clients.get(player.id);
      if (c) sendJson(c.ws, { type: 'toast', kind: 'info', text: 'Sizda allaqachon bu yoki kuchliroq qilich bor.' });
      return;
    }
    inv[item.cost.type] -= item.cost.amount;
    inv.sword = item.id as PlayerInventory['sword'];
    player.heldItem = inv.sword;
  } else if (item.category === 'armor') {
    if (armorOrder.indexOf(inv.armor) >= armorOrder.indexOf(item.id)) {
      const c = clients.get(player.id);
      if (c) sendJson(c.ws, { type: 'toast', kind: 'info', text: 'Sizda allaqachon bu yoki kuchliroq zirh bor.' });
      return;
    }
    inv[item.cost.type] -= item.cost.amount;
    inv.armor = item.id as PlayerInventory['armor'];
  } else if (item.category === 'tools') {
    if (inv.tools.includes(item.id as 'pickaxe' | 'axe' | 'shears')) {
      const c = clients.get(player.id);
      if (c) sendJson(c.ws, { type: 'toast', kind: 'info', text: 'Bu asbob sizda allaqachon mavjud.' });
      return;
    }
    inv[item.cost.type] -= item.cost.amount;
    inv.tools.push(item.id as 'pickaxe' | 'axe' | 'shears');
  } else if (item.category === 'blocks') {
    inv[item.cost.type] -= item.cost.amount;
    const key = item.id as keyof PlayerInventory['blocks'];
    inv.blocks[key] += item.amount || 12;
  } else if (item.category === 'special') {
    inv[item.cost.type] -= item.cost.amount;
    const key = item.id as keyof PlayerInventory['specials'];
    inv.specials[key] += item.amount || 1;
  }

  const c = clients.get(player.id);
  if (c) {
    sendJson(c.ws, { type: 'fx', kind: 'buy', itemId: item.id });
    sendJson(c.ws, { type: 'toast', kind: 'success', text: `${item.name} sotib olindi!` });
  }
  broadcastSnapshot(room);
}

function tickRooms() {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.phase === 'lobby' || room.phase === 'countdown') {
      evaluateCountdown(room);
      if (room.phase === 'countdown') {
        broadcastSnapshot(room);
      }
      continue;
    }

    if (room.phase !== 'playing') continue;

    // 1. Clean up long-disconnected players (45s grace period; never eliminate while bed is alive)
    for (const [uid, discTime] of room.disconnectedAt.entries()) {
      if (now - discTime > 45_000) {
        const p = room.players.get(uid);
        if (p && !room.teams[p.team].bedAlive) {
          p.eliminated = true;
          p.alive = false;
        }
        room.disconnectedAt.delete(uid);
      }
    }

    // 2. Respawn timers
    for (const p of room.players.values()) {
      if (!p.alive && !p.eliminated && p.respawnTimer > 0) {
        p.respawnTimer = Math.max(0, p.respawnTimer - 0.1);
        if (p.respawnTimer <= 0) {
          const spawn = room.teams[p.team].spawnPos;
          p.alive = true;
          p.hp = p.maxHp;
          p.position = { x: spawn.x, y: spawn.y, z: spawn.z };
          p.rotationY = Math.atan2(-spawn.x, -spawn.z) + Math.PI;
          const c = clients.get(p.id);
          if (c) sendJson(c.ws, { type: 'respawn', pos: p.position });
        }
      }
      // Void fall check
      if (p.alive && p.position.y < WORLD_MIN_Y + 4) {
        killPlayer(room, p, undefined, 'bo‘shliqqa tushib ketdi');
      }
    }

    // 3. Generators spawn resources
    for (const gen of room.generators) {
      if (now >= gen.nextSpawnAt) {
        gen.nextSpawnAt = now + gen.intervalSec * 1000;
        const cap = gen.type === 'iron' ? 8 : gen.type === 'gold' ? 4 : 3;
        const nearby = room.droppedResources.filter(
          (r) =>
            r.type === gen.type &&
            Math.hypot(r.position.x - gen.position.x, r.position.z - gen.position.z) < 2.2,
        );
        if (nearby.length < cap) {
          room.droppedResources.push({
            id: crypto.randomUUID(),
            type: gen.type,
            amount: 1,
            position: {
              x: gen.position.x + (Math.random() - 0.5) * 0.9,
              y: gen.position.y,
              z: gen.position.z + (Math.random() - 0.5) * 0.9,
            },
          });
        }
      }
    }

    // 4. Resource pickups
    if (room.droppedResources.length > 0) {
      const remaining: DroppedResource[] = [];
      for (const res of room.droppedResources) {
        let picked = false;
        for (const p of room.players.values()) {
          if (!p.alive) continue;
          const dist = Math.hypot(
            p.position.x - res.position.x,
            p.position.z - res.position.z,
          );
          if (dist < 2.1 && Math.abs(p.position.y - res.position.y) < 3.0) {
            p.inventory[res.type] += res.amount;
            picked = true;
            const c = clients.get(p.id);
            if (c) sendJson(c.ws, { type: 'fx', kind: 'pickup', resource: res.type });
            break;
          }
        }
        if (!picked) remaining.push(res);
      }
      room.droppedResources = remaining;
    }

    // 5. Projectiles (TNT & Fireball)
    if (room.projectiles.length > 0) {
      const kept: ActiveProjectile[] = [];
      for (const proj of room.projectiles) {
        if (proj.kind === 'fireball') {
          proj.position.x += proj.velocity.x * 0.1;
          proj.position.y += proj.velocity.y * 0.1;
          proj.position.z += proj.velocity.z * 0.1;
          const k = blockKey(proj.position.x, proj.position.y, proj.position.z);
          const hitBlock = room.blocks.has(k);
          let hitPlayer = false;
          for (const p of room.players.values()) {
            if (!p.alive || p.team === proj.ownerTeam) continue;
            if (Math.hypot(p.position.x - proj.position.x, p.position.y + 1 - proj.position.y, p.position.z - proj.position.z) < 1.3) {
              hitPlayer = true;
              break;
            }
          }
          if (hitBlock || hitPlayer || now >= proj.fuseAt) {
            explodeAt(room, proj.position, proj.ownerId, 2.8);
          } else {
            kept.push(proj);
          }
        } else {
          // TNT
          if (now >= proj.fuseAt) {
            explodeAt(room, proj.position, proj.ownerId, 3.6);
          } else {
            kept.push(proj);
          }
        }
      }
      room.projectiles = kept;
    }

    // 6. Run server-side AI bots
    updateBotsAI(room, now);

    checkVictory(room);
    broadcastSnapshot(room);
  }
}

export function getPublicRoomsList(): RoomSummary[] {
  return Array.from(rooms.values())
    .filter((r) => {
      if (r.phase === 'lobby' || r.phase === 'countdown') return true;
      // Show active matches that still have a bot slot real players can take over
      if (r.phase === 'playing') {
        return Array.from(r.players.values()).some((p) => p.isBot);
      }
      return false;
    })
    .map((r) => {
      const playersArr = Array.from(r.players.values());
      const botCount = playersArr.filter((p) => p.isBot).length;
      const humanCount = playersArr.length - botCount;
      const hostName = r.players.get(r.hostId)?.username || 'Player';
      return {
        id: r.id,
        mapName: r.mapName,
        phase: r.phase,
        playerCount: playersArr.length,
        humanCount,
        botCount,
        hostName,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        createdAt: r.createdAt,
      };
    });
}

export function attachGameServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const interval = setInterval(tickRooms, 100);
  wss.on('close', () => clearInterval(interval));

  wss.on('connection', (ws) => {
    let authedClient: ConnectedClient | null = null;

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth') {
        const userId = verifyToken(String(msg.token || ''));
        if (!userId) {
          sendJson(ws, { type: 'auth_error', message: 'Sessiya muddati tugagan.' });
          return;
        }
        const user = await findUserById(userId);
        if (!user) {
          sendJson(ws, { type: 'auth_error', message: 'Foydalanuvchi topilmadi.' });
          return;
        }
        // Disconnect stale socket for same user if exists
        const prev = clients.get(user.id);
        if (prev && prev.ws !== ws) {
          prev.ws.close();
        }

        const activeRoom = prev?.roomId ? rooms.get(prev.roomId) : findActiveRoomForUser(user.id);
        authedClient = {
          ws,
          userId: user.id,
          username: user.username,
          avatar: user.avatar,
          skin: user.equippedSkin,
          effect: user.equippedEffect,
          accessory: user.equippedAccessory,
          roomId: activeRoom?.id ?? null,
          lastChatAt: 0,
        };
        clients.set(user.id, authedClient);
        sendJson(ws, { type: 'auth_ok', userId: user.id, rooms: getPublicRoomsList() });

        // Auto-resume if player was in an active match (even after WS reconnect)
        if (activeRoom && activeRoom.players.has(user.id)) {
          addPlayerToRoom(activeRoom, authedClient);
        } else {
          authedClient.roomId = null;
        }
        return;
      }

      if (!authedClient) {
        sendJson(ws, { type: 'error', message: 'Avval tizimga kiring.' });
        return;
      }

      if (type === 'list_rooms') {
        sendJson(ws, { type: 'rooms_list', rooms: getPublicRoomsList() });
        return;
      }

      if (type === 'create_room') {
        if (authedClient.roomId) removePlayerFromRoom(authedClient, true);
        const room = createRoom(authedClient.userId);
        addPlayerToRoom(room, authedClient);
        return;
      }

      if (type === 'quick_join') {
        if (authedClient.roomId) removePlayerFromRoom(authedClient, true);
        let candidate: InternalRoom | undefined;
        for (const r of rooms.values()) {
          if ((r.phase === 'lobby' || r.phase === 'countdown') && r.players.size < MAX_PLAYERS_PER_ROOM) {
            candidate = r;
            break;
          }
        }
        if (!candidate) candidate = createRoom(authedClient.userId);
        addPlayerToRoom(candidate, authedClient);
        return;
      }

      if (type === 'join_room') {
        const roomId = String(msg.roomId || '').trim().toUpperCase();
        const room = rooms.get(roomId);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Xona topilmadi: ${roomId}` });
          return;
        }
        if (authedClient.roomId && authedClient.roomId !== roomId) {
          removePlayerFromRoom(authedClient, true);
        }
        addPlayerToRoom(room, authedClient);
        return;
      }

      if (type === 'leave_room') {
        removePlayerFromRoom(authedClient, true);
        sendJson(ws, { type: 'left_room', rooms: getPublicRoomsList() });
        return;
      }

      if (!authedClient.roomId) return;
      const room = rooms.get(authedClient.roomId);
      if (!room) return;
      const player = room.players.get(authedClient.userId);
      if (!player) return;

      if (type === 'set_ready' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        player.ready = Boolean(msg.ready);
        evaluateCountdown(room);
        broadcastSnapshot(room);
        return;
      }

      if (type === 'start_now' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        if (room.hostId === player.id) {
          startMatch(room);
        }
        return;
      }

      if (type === 'restart_match' && (room.phase === 'playing' || room.phase === 'ended')) {
        if (room.hostId === player.id) {
          restartMatch(room);
        } else {
          sendJson(ws, { type: 'toast', kind: 'error', text: 'Faqat xona yaratuvchisi o‘yinni boshqattan boshlay oladi.' });
        }
        return;
      }

      if (type === 'switch_team' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        const targetTeam = String(msg.team || '') as TeamId;
        if (!TEAM_ORDER.includes(targetTeam) || player.team === targetTeam) return;
        const targetMembers = Array.from(room.players.values()).filter((p) => p.team === targetTeam);
        if (targetMembers.length < MAX_PLAYERS_PER_TEAM) {
          player.team = targetTeam;
          pushChat(room, {
            senderId: 'system',
            senderName: 'System',
            system: true,
            text: `${player.username} ${TEAM_META[targetTeam].name} jamoasiga o‘tdi.`,
          });
          broadcastSnapshot(room);
        } else {
          const botInTeam = targetMembers.find((p) => p.isBot);
          if (botInTeam) {
            const oldTeam = player.team;
            player.team = targetTeam;
            botInTeam.team = oldTeam;
            pushChat(room, {
              senderId: 'system',
              senderName: 'System',
              system: true,
              text: `${player.username} ${TEAM_META[targetTeam].name} jamoasiga o‘tdi.`,
            });
            broadcastSnapshot(room);
          } else {
            sendJson(ws, { type: 'toast', kind: 'error', text: 'Bu jamoa to‘la (2/2)!' });
          }
        }
        return;
      }

      if (type === 'add_bot' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        if (room.hostId === player.id) {
          if (addBotToRoom(room)) {
            evaluateCountdown(room);
            broadcastSnapshot(room);
            broadcastRoomsList();
          }
        }
        return;
      }

      if (type === 'fill_bots' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        if (room.hostId === player.id) {
          fillRoomWithBots(room);
          evaluateCountdown(room);
          broadcastSnapshot(room);
          broadcastRoomsList();
        }
        return;
      }

      if (type === 'remove_bot' && (room.phase === 'lobby' || room.phase === 'countdown')) {
        if (room.hostId === player.id) {
          removeBotFromRoom(room, String(msg.botId || ''));
          broadcastSnapshot(room);
          broadcastRoomsList();
        }
        return;
      }

      if (type === 'chat') {
        const now = Date.now();
        if (now - authedClient.lastChatAt < 400) return;
        const text = String(msg.text || '').trim().slice(0, 160);
        if (!text) return;
        authedClient.lastChatAt = now;
        pushChat(room, {
          senderId: player.id,
          senderName: player.username,
          team: player.team,
          text,
        });
        broadcastSnapshot(room);
        return;
      }

      if (type === 'move' && (room.phase === 'playing' || room.phase === 'lobby' || room.phase === 'countdown')) {
        if (!player.alive && room.phase === 'playing') return;
        const x = Number(msg.x);
        const y = Number(msg.y);
        const z = Number(msg.z);
        const ry = Number(msg.rotationY);
        const rx = Number(msg.rotationX);
        if ([x, y, z, ry, rx].every((n) => Number.isFinite(n))) {
          player.position.x = Math.max(-WORLD_BOUND_XZ, Math.min(WORLD_BOUND_XZ, x));
          player.position.y = Math.max(WORLD_MIN_Y, Math.min(WORLD_MAX_Y, y));
          player.position.z = Math.max(-WORLD_BOUND_XZ, Math.min(WORLD_BOUND_XZ, z));
          player.rotationY = ry;
          player.rotationX = rx;
          player.sprinting = Boolean(msg.sprinting);
          if (typeof msg.heldItem === 'string') {
            player.heldItem = msg.heldItem as HotbarItemId;
          }
          if (typeof msg.activeSlot === 'number') {
            player.activeSlot = msg.activeSlot;
          }
        }
        return;
      }

      if (room.phase !== 'playing' || !player.alive) return;

      if (type === 'attack') {
        const targetId = String(msg.targetId || '');
        const target = room.players.get(targetId);
        if (!target || !target.alive || target.id === player.id) return;
        if (target.team === player.team) return; // Friendly fire disabled!

        const now = Date.now();
        const last = room.lastAttackBy.get(player.id) ?? 0;
        if (now - last < 320) return;

        const dist = Math.hypot(
          target.position.x - player.position.x,
          target.position.y - player.position.y,
          target.position.z - player.position.z,
        );
        if (dist > 5.0) return;

        room.lastAttackBy.set(player.id, now);
        player.attackingAt = now;

        const baseDmg = SWORD_DAMAGE[player.inventory.sword];
        const reduction = ARMOR_REDUCTION[target.inventory.armor];
        const finalDmg = Math.max(1, baseDmg * (1 - reduction));
        target.hp = Math.max(0, target.hp - finalDmg);
        target.hurtAt = now;

        const tc = clients.get(target.id);
        if (tc) {
          const dx = target.position.x - player.position.x;
          const dz = target.position.z - player.position.z;
          const len = Math.max(0.1, Math.hypot(dx, dz));
          sendJson(tc.ws, {
            type: 'knockback',
            vx: (dx / len) * 7.5,
            vy: 4.2,
            vz: (dz / len) * 7.5,
          });
        }

        broadcastRoom(room, {
          type: 'fx',
          kind: 'hit',
          pos: { x: target.position.x, y: target.position.y + 1.1, z: target.position.z },
          damage: Number(finalDmg.toFixed(1)),
          attackerId: player.id,
          targetId: target.id,
          effect: player.effect,
        });

        if (target.hp <= 0) {
          killPlayer(room, target, player);
          checkVictory(room);
        }
        return;
      }

      if (type === 'place_block') {
        const bx = Math.round(Number(msg.x));
        const by = Math.round(Number(msg.y));
        const bz = Math.round(Number(msg.z));
        const kind = String(msg.kind || '') as 'wool' | 'wood' | 'stone' | 'end_stone' | 'tnt';
        if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) return;
        if (by < -4 || by > WORLD_MAX_Y - 2 || Math.abs(bx) > WORLD_BOUND_XZ - 2 || Math.abs(bz) > WORLD_BOUND_XZ - 2) {
          return;
        }
        const dist = Math.hypot(bx - player.position.x, by - player.position.y, bz - player.position.z);
        if (dist > 6.8) return;

        const k = blockKey(bx, by, bz);
        if (room.blocks.has(k)) return;

        // TNT special placement
        if (kind === 'tnt') {
          if (player.inventory.specials.tnt <= 0) return;
          player.inventory.specials.tnt -= 1;
          room.projectiles.push({
            id: crypto.randomUUID(),
            kind: 'tnt',
            ownerId: player.id,
            ownerTeam: player.team,
            position: { x: bx, y: by, z: bz },
            velocity: { x: 0, y: 0, z: 0 },
            fuseAt: Date.now() + 2800,
          });
          broadcastRoom(room, { type: 'fx', kind: 'place', pos: { x: bx, y: by, z: bz } });
          broadcastSnapshot(room);
          return;
        }

        if (!['wool', 'wood', 'stone', 'end_stone'].includes(kind)) return;
        if (player.inventory.blocks[kind] <= 0) return;

        const blockType: BlockType =
          kind === 'wool' ? TEAM_META[player.team].wool : kind;
        player.inventory.blocks[kind] -= 1;
        room.blocks.set(k, blockType);
        room.blockChanges.set(k, { x: bx, y: by, z: bz, type: blockType });
        broadcastRoom(room, { type: 'fx', kind: 'place', pos: { x: bx, y: by, z: bz }, blockType });
        broadcastSnapshot(room);
        return;
      }

      if (type === 'break_block') {
        const bx = Math.round(Number(msg.x));
        const by = Math.round(Number(msg.y));
        const bz = Math.round(Number(msg.z));
        if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) return;
        const dist = Math.hypot(bx - player.position.x, by - player.position.y, bz - player.position.z);
        if (dist > 6.8) return;

        // Check if player hit an enemy bed
        for (const tId of TEAM_ORDER) {
          const team = room.teams[tId];
          if (!team.bedAlive) continue;
          const bedDist = Math.hypot(bx - team.bedPos.x, by - team.bedPos.y, bz - team.bedPos.z);
          if (bedDist <= 1.25) {
            destroyBed(room, tId, player);
            broadcastSnapshot(room);
            return;
          }
        }

        const k = blockKey(bx, by, bz);
        if (room.protectedKeys.has(k)) return;
        const existing = room.blocks.get(k);
        if (!existing) return;

        room.blocks.delete(k);
        room.blockChanges.set(k, { x: bx, y: by, z: bz, type: null });
        broadcastRoom(room, {
          type: 'fx',
          kind: 'break',
          pos: { x: bx, y: by, z: bz },
          blockType: existing,
        });
        broadcastSnapshot(room);
        return;
      }

      if (type === 'throw_fireball') {
        if (player.inventory.specials.fireball <= 0) return;
        const dirX = Number(msg.dx);
        const dirY = Number(msg.dy);
        const dirZ = Number(msg.dz);
        const len = Math.hypot(dirX, dirY, dirZ);
        if (!Number.isFinite(len) || len < 0.01) return;
        player.inventory.specials.fireball -= 1;
        const speed = 19;
        room.projectiles.push({
          id: crypto.randomUUID(),
          kind: 'fireball',
          ownerId: player.id,
          ownerTeam: player.team,
          position: {
            x: player.position.x + (dirX / len) * 1.1,
            y: player.position.y + 1.4 + (dirY / len) * 0.6,
            z: player.position.z + (dirZ / len) * 1.1,
          },
          velocity: {
            x: (dirX / len) * speed,
            y: (dirY / len) * speed,
            z: (dirZ / len) * speed,
          },
          fuseAt: Date.now() + 4000,
        });
        broadcastRoom(room, { type: 'fx', kind: 'fireball_launch', pos: player.position });
        broadcastSnapshot(room);
        return;
      }

      if (type === 'use_apple') {
        if (player.inventory.specials.golden_apple <= 0) return;
        if (player.hp >= player.maxHp) return;
        player.inventory.specials.golden_apple -= 1;
        player.hp = Math.min(player.maxHp, player.hp + 12);
        broadcastRoom(room, { type: 'fx', kind: 'heal', playerId: player.id, pos: player.position });
        broadcastSnapshot(room);
        return;
      }

      if (type === 'shop_buy') {
        handleShopBuy(room, player, String(msg.itemId || ''));
        return;
      }
    });

    ws.on('close', () => {
      if (authedClient) {
        const current = clients.get(authedClient.userId);
        if (current && current.ws === ws) {
          removePlayerFromRoom(authedClient, false);
          clients.delete(authedClient.userId);
        }
      }
    });
  });
}
