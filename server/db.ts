import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  LeaderboardEntry,
  MatchHistoryEntry,
  PlayerProfile,
  TeamId,
} from '../shared/types.ts';

interface StoredUser extends PlayerProfile {
  passwordHash: string;
  passwordSalt: string;
}

interface PurchaseRecord {
  id: string;
  userId: string;
  itemId: string;
  category: 'skin' | 'effect' | 'accessory';
  priceCoins: number;
  createdAt: string;
}

interface DatabaseState {
  users: StoredUser[];
  matches: MatchHistoryEntry[];
  purchases: PurchaseRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DB_FILE = path.join(DATA_DIR, 'bedwars_db.json');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

let supabase: SupabaseClient | null = null;
if (isSupabaseConfigured) {
  supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let state: DatabaseState = {
  users: [],
  matches: [],
  purchases: [],
};

function ensureLoaded() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      state = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      };
    } catch {
      state = { users: [], matches: [], purchases: [] };
    }
  } else {
    persist();
  }
}

function persist() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

ensureLoaded();

export function toPublicProfile(u: StoredUser): PlayerProfile {
  const { passwordHash: _ph, passwordSalt: _ps, ...pub } = u;
  return pub;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const norm = email.trim().toLowerCase();
  return state.users.find((u) => u.email === norm) ?? null;
}

export async function findUserByUsername(username: string): Promise<StoredUser | null> {
  const norm = username.trim().toLowerCase();
  return state.users.find((u) => u.username.toLowerCase() === norm) ?? null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  return state.users.find((u) => u.id === id) ?? null;
}

export async function createUserAccount(input: {
  email: string;
  username: string;
  password: string;
  avatar?: string;
}): Promise<PlayerProfile> {
  const id = crypto.randomUUID();
  const { hash, salt } = hashPassword(input.password);
  const user: StoredUser = {
    id,
    email: input.email.trim().toLowerCase(),
    username: input.username.trim(),
    avatar: input.avatar || 'warrior',
    level: 1,
    xp: 0,
    coins: 200, // Starter welcome coins
    wins: 0,
    games: 0,
    kills: 0,
    deaths: 0,
    ownedSkins: ['skin_classic'],
    ownedEffects: ['effect_sparks'],
    ownedAccessories: ['acc_none'],
    equippedSkin: 'skin_classic',
    equippedEffect: 'effect_sparks',
    equippedAccessory: 'acc_none',
    createdAt: new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };
  state.users.push(user);
  persist();

  if (supabase) {
    // Best-effort sync to Supabase profiles table when configured
    await supabase.from('profiles').upsert({
      id: user.id,
      email: user.email,
      username: user.username,
      avatar: user.avatar,
      level: user.level,
      xp: user.xp,
      coins: user.coins,
      wins: user.wins,
      games: user.games,
      kills: user.kills,
      deaths: user.deaths,
      owned_skins: user.ownedSkins,
      owned_effects: user.ownedEffects,
      owned_accessories: user.ownedAccessories,
      equipped_skin: user.equippedSkin,
      equipped_effect: user.equippedEffect,
      equipped_accessory: user.equippedAccessory,
    });
  }

  return toPublicProfile(user);
}

export async function updateUserPassword(email: string, newPassword: string): Promise<boolean> {
  const user = await findUserByEmail(email);
  if (!user) return false;
  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  persist();
  return true;
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<Pick<PlayerProfile, 'username' | 'avatar' | 'equippedSkin' | 'equippedEffect' | 'equippedAccessory'>>,
): Promise<PlayerProfile | null> {
  const user = await findUserById(userId);
  if (!user) return null;

  if (patch.username) {
    user.username = patch.username.trim();
  }
  if (patch.avatar) {
    user.avatar = patch.avatar;
  }
  if (patch.equippedSkin && user.ownedSkins.includes(patch.equippedSkin)) {
    user.equippedSkin = patch.equippedSkin;
  }
  if (patch.equippedEffect && user.ownedEffects.includes(patch.equippedEffect)) {
    user.equippedEffect = patch.equippedEffect;
  }
  if (patch.equippedAccessory && user.ownedAccessories.includes(patch.equippedAccessory)) {
    user.equippedAccessory = patch.equippedAccessory;
  }

  persist();

  if (supabase) {
    await supabase
      .from('profiles')
      .update({
        username: user.username,
        avatar: user.avatar,
        equipped_skin: user.equippedSkin,
        equipped_effect: user.equippedEffect,
        equipped_accessory: user.equippedAccessory,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);
  }

  return toPublicProfile(user);
}

export async function purchaseCosmetic(
  userId: string,
  itemId: string,
  category: 'skin' | 'effect' | 'accessory',
  priceCoins: number,
): Promise<{ ok: boolean; error?: string; profile?: PlayerProfile }> {
  const user = await findUserById(userId);
  if (!user) return { ok: false, error: 'Foydalanuvchi topilmadi.' };

  const ownedList =
    category === 'skin'
      ? user.ownedSkins
      : category === 'effect'
      ? user.ownedEffects
      : user.ownedAccessories;

  if (ownedList.includes(itemId)) {
    return { ok: false, error: 'Bu buyum allaqachon sotib olingan.' };
  }
  if (user.coins < priceCoins) {
    return { ok: false, error: 'Coin yetarli emas.' };
  }

  user.coins -= priceCoins;
  ownedList.push(itemId);
  if (category === 'skin') user.equippedSkin = itemId;
  if (category === 'effect') user.equippedEffect = itemId;
  if (category === 'accessory') user.equippedAccessory = itemId;

  const purchase: PurchaseRecord = {
    id: crypto.randomUUID(),
    userId,
    itemId,
    category,
    priceCoins,
    createdAt: new Date().toISOString(),
  };
  state.purchases.push(purchase);
  persist();

  if (supabase) {
    await supabase.from('profiles').update({
      coins: user.coins,
      owned_skins: user.ownedSkins,
      owned_effects: user.ownedEffects,
      owned_accessories: user.ownedAccessories,
      equipped_skin: user.equippedSkin,
      equipped_effect: user.equippedEffect,
      equipped_accessory: user.equippedAccessory,
      updated_at: new Date().toISOString(),
    }).eq('id', user.id);
    await supabase.from('purchases').insert({
      user_id: userId,
      item_id: itemId,
      category,
      price_coins: priceCoins,
    });
  }

  return { ok: true, profile: toPublicProfile(user) };
}

export async function recordMatchResult(entry: {
  roomId: string;
  mapName: string;
  winnerTeam: TeamId;
  durationSec: number;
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
}): Promise<MatchHistoryEntry> {
  const match: MatchHistoryEntry = {
    id: crypto.randomUUID(),
    roomId: entry.roomId,
    mapName: entry.mapName,
    winnerTeam: entry.winnerTeam,
    durationSec: entry.durationSec,
    createdAt: new Date().toISOString(),
    players: entry.players,
  };

  state.matches.unshift(match);
  if (state.matches.length > 100) {
    state.matches = state.matches.slice(0, 100);
  }

  for (const p of entry.players) {
    const user = state.users.find((u) => u.id === p.userId);
    if (!user) continue;
    user.games += 1;
    if (p.won) user.wins += 1;
    user.kills += p.kills;
    user.deaths += p.deaths;
    user.coins += Math.max(0, Math.round(p.coinsEarned));
    const xpGain = (p.won ? 120 : 40) + p.kills * 25 + p.bedsBroken * 60;
    user.xp += xpGain;
    while (user.xp >= user.level * 150) {
      user.xp -= user.level * 150;
      user.level += 1;
      user.coins += 50; // Level-up bonus!
    }

    if (supabase) {
      await supabase.from('profiles').update({
        games: user.games,
        wins: user.wins,
        kills: user.kills,
        deaths: user.deaths,
        coins: user.coins,
        xp: user.xp,
        level: user.level,
        updated_at: new Date().toISOString(),
      }).eq('id', user.id);
    }
  }

  persist();

  if (supabase) {
    await supabase.from('match_history').insert({
      id: match.id,
      room_id: match.roomId,
      map_name: match.mapName,
      winner_team: match.winnerTeam,
      duration_sec: match.durationSec,
    });
    if (match.players.length > 0) {
      await supabase.from('game_results').insert(
        match.players.map((p) => ({
          match_id: match.id,
          user_id: p.userId,
          username: p.username,
          team: p.team,
          kills: p.kills,
          deaths: p.deaths,
          beds_broken: p.bedsBroken,
          coins_earned: p.coinsEarned,
          won: p.won,
        })),
      );
    }
  }

  return match;
}

export async function getLeaderboard(
  sortBy: 'wins' | 'kills' | 'level' | 'coins' = 'wins',
): Promise<LeaderboardEntry[]> {
  const entries: LeaderboardEntry[] = state.users.map((u) => ({
    id: u.id,
    username: u.username,
    avatar: u.avatar,
    level: u.level,
    coins: u.coins,
    wins: u.wins,
    games: u.games,
    kills: u.kills,
    deaths: u.deaths,
    winRate: u.games > 0 ? Math.round((u.wins / u.games) * 100) : 0,
  }));

  entries.sort((a, b) => {
    if (sortBy === 'kills') return b.kills - a.kills || b.wins - a.wins;
    if (sortBy === 'level') return b.level - a.level || b.wins - a.wins;
    if (sortBy === 'coins') return b.coins - a.coins || b.wins - a.wins;
    return b.wins - a.wins || b.kills - a.kills;
  });

  return entries.slice(0, 50);
}

export async function getUserMatchHistory(userId: string): Promise<MatchHistoryEntry[]> {
  return state.matches
    .filter((m) => m.players.some((p) => p.userId === userId))
    .slice(0, 20);
}
