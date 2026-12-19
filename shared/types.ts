export type TeamId = 'red' | 'blue' | 'green' | 'yellow';

export type BlockType =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'cobble'
  | 'wood'
  | 'log'
  | 'leaves'
  | 'end_stone'
  | 'obsidian'
  | 'gold_block'
  | 'diamond_block'
  | 'emerald_block'
  | 'iron_block'
  | 'wool_red'
  | 'wool_blue'
  | 'wool_green'
  | 'wool_yellow'
  | 'wool_white'
  | 'sandstone'
  | 'tnt'
  | 'planks_dark';

export type ResourceType = 'iron' | 'gold' | 'diamond' | 'emerald';

export type SwordTier = 'wooden_sword' | 'stone_sword' | 'iron_sword' | 'diamond_sword';
export type ArmorTier = 'none' | 'chain_armor' | 'iron_armor' | 'diamond_armor';
export type ToolId = 'pickaxe' | 'axe' | 'shears';
export type SpecialId = 'tnt' | 'fireball' | 'golden_apple';

export type HotbarItemId =
  | SwordTier
  | ToolId
  | SpecialId
  | 'wool'
  | 'wood'
  | 'stone'
  | 'end_stone';

export interface PlayerInventory {
  iron: number;
  gold: number;
  diamond: number;
  emerald: number;
  sword: SwordTier;
  armor: ArmorTier;
  tools: ToolId[];
  blocks: {
    wool: number;
    wood: number;
    stone: number;
    end_stone: number;
  };
  specials: {
    tnt: number;
    fireball: number;
    golden_apple: number;
  };
}

export interface PlayerProfile {
  id: string;
  email: string;
  username: string;
  avatar: string;
  level: number;
  xp: number;
  coins: number;
  wins: number;
  games: number;
  kills: number;
  deaths: number;
  ownedSkins: string[];
  ownedEffects: string[];
  ownedAccessories: string[];
  equippedSkin: string;
  equippedEffect: string;
  equippedAccessory: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  id: string;
  username: string;
  avatar: string;
  level: number;
  coins: number;
  wins: number;
  games: number;
  kills: number;
  deaths: number;
  winRate: number;
}

export interface MatchHistoryEntry {
  id: string;
  roomId: string;
  mapName: string;
  winnerTeam: TeamId;
  durationSec: number;
  createdAt: string;
  players: Array<{
    userId: string;
    username: string;
    team: TeamId;
    kills: number;
    deaths: number;
    bedsBroken: number;
    coinsEarned: number;
    won: boolean;
  }>;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerState {
  id: string;
  username: string;
  avatar: string;
  team: TeamId;
  skin: string;
  effect: string;
  accessory: string;
  position: Vec3;
  rotationY: number;
  rotationX: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  eliminated: boolean;
  respawnTimer: number;
  ready: boolean;
  connected: boolean;
  isBot?: boolean;
  kills: number;
  deaths: number;
  bedsBroken: number;
  coinsEarned: number;
  sprinting: boolean;
  attackingAt: number;
  hurtAt: number;
  activeSlot: number;
  heldItem: HotbarItemId;
  inventory: PlayerInventory;
}

export interface TeamState {
  id: TeamId;
  name: string;
  color: string;
  bedAlive: boolean;
  bedPos: Vec3;
  bedFacing: 'north' | 'south' | 'east' | 'west';
  spawnPos: Vec3;
  shopPos: Vec3;
  alivePlayers: number;
}

export interface GeneratorState {
  id: string;
  type: ResourceType;
  position: Vec3;
  intervalSec: number;
  team?: TeamId;
  nextSpawnAt: number;
}

export interface DroppedResource {
  id: string;
  type: ResourceType;
  amount: number;
  position: Vec3;
}

export interface ActiveProjectile {
  id: string;
  kind: 'tnt' | 'fireball';
  ownerId: string;
  ownerTeam: TeamId;
  position: Vec3;
  velocity: Vec3;
  fuseAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  team?: TeamId;
  text: string;
  system?: boolean;
  timestamp: number;
}

export interface KillFeedEvent {
  id: string;
  text: string;
  team?: TeamId;
  kind: 'kill' | 'bed' | 'elimination' | 'info' | 'win';
  timestamp: number;
}

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'ended';

export interface RoomSummary {
  id: string;
  mapName: string;
  phase: RoomPhase;
  playerCount: number;
  humanCount: number;
  botCount: number;
  hostName: string;
  maxPlayers: number;
  createdAt: number;
}

export interface RoomSnapshot {
  id: string;
  mapName: string;
  phase: RoomPhase;
  maxPlayers: number;
  hostId: string;
  countdownSec: number;
  matchElapsedSec: number;
  winnerTeam: TeamId | null;
  players: PlayerState[];
  teams: Record<TeamId, TeamState>;
  generators: GeneratorState[];
  droppedResources: DroppedResource[];
  projectiles: ActiveProjectile[];
  blockChanges: Array<{ x: number; y: number; z: number; type: BlockType | null }>;
  chat: ChatMessage[];
  events: KillFeedEvent[];
  serverTime: number;
}

export interface GameSettings {
  musicEnabled: boolean;
  soundEnabled: boolean;
  musicVolume: number;
  soundVolume: number;
  sensitivity: number;
  quality: 'low' | 'medium' | 'high';
  showFps: boolean;
}

export interface ShopItem {
  id: string;
  category: 'blocks' | 'weapons' | 'armor' | 'tools' | 'special';
  name: string;
  description: string;
  cost: {
    type: ResourceType;
    amount: number;
  };
  amount?: number;
  icon: string;
  damage?: number;
  defense?: number;
}

export interface CosmeticItem {
  id: string;
  category: 'skin' | 'effect' | 'accessory';
  name: string;
  description: string;
  priceCoins: number;
  color: string;
  secondaryColor?: string;
}
