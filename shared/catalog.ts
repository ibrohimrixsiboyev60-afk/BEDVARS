import { CosmeticItem, ShopItem, SwordTier, ArmorTier, TeamId } from './types';

export const TEAM_META: Record<
  TeamId,
  { name: string; labelUz: string; color: string; hex: number; dark: string; wool: 'wool_red' | 'wool_blue' | 'wool_green' | 'wool_yellow' }
> = {
  red: { name: 'RED TEAM', labelUz: 'QIZIL JAMOA', color: '#ef4444', hex: 0xef4444, dark: '#991b1b', wool: 'wool_red' },
  blue: { name: 'BLUE TEAM', labelUz: 'KO‘K JAMOA', color: '#3b82f6', hex: 0x3b82f6, dark: '#1e40af', wool: 'wool_blue' },
  green: { name: 'GREEN TEAM', labelUz: 'YASHIL JAMOA', color: '#22c55e', hex: 0x22c55e, dark: '#166534', wool: 'wool_green' },
  yellow: { name: 'YELLOW TEAM', labelUz: 'SARIQ JAMOA', color: '#eab308', hex: 0xeab308, dark: '#a16207', wool: 'wool_yellow' },
};

export const SWORD_DAMAGE: Record<SwordTier, number> = {
  wooden_sword: 4,
  stone_sword: 5.5,
  iron_sword: 7,
  diamond_sword: 9,
};

export const ARMOR_REDUCTION: Record<ArmorTier, number> = {
  none: 0,
  chain_armor: 0.25,
  iron_armor: 0.42,
  diamond_armor: 0.58,
};

export const BLOCK_BREAK_TIME: Record<string, number> = {
  wool_red: 0.45,
  wool_blue: 0.45,
  wool_green: 0.45,
  wool_yellow: 0.45,
  wool_white: 0.45,
  wood: 1.1,
  planks_dark: 1.1,
  log: 1.3,
  leaves: 0.35,
  stone: 2.0,
  cobble: 2.0,
  end_stone: 2.6,
  sandstone: 1.6,
  tnt: 0.2,
  bed: 1.2,
};

export const SHOP_ITEMS: ShopItem[] = [
  // BLOCKS
  {
    id: 'wool',
    category: 'blocks',
    name: 'Wool ×16',
    description: 'Tez ko‘prik qurish va boshlang‘ich himoya bloki',
    cost: { type: 'iron', amount: 8 },
    amount: 16,
    icon: 'wool',
  },
  {
    id: 'wood',
    category: 'blocks',
    name: 'Wood ×16',
    description: 'Karavot uchun o‘rta darajali mustahkam yog‘och blok',
    cost: { type: 'iron', amount: 16 },
    amount: 16,
    icon: 'wood',
  },
  {
    id: 'stone',
    category: 'blocks',
    name: 'Stone ×12',
    description: 'Mustahkam tosh qal’a bloki (Pickaxe bilan sinadi)',
    cost: { type: 'iron', amount: 24 },
    amount: 12,
    icon: 'stone',
  },
  {
    id: 'end_stone',
    category: 'blocks',
    name: 'End Stone ×12',
    description: 'Portlashga chidamli kuchli karavot himoya bloki',
    cost: { type: 'iron', amount: 24 },
    amount: 12,
    icon: 'end_stone',
  },

  // WEAPONS
  {
    id: 'stone_sword',
    category: 'weapons',
    name: 'Stone Sword',
    description: 'Tezkor boshlang‘ich jang qilichi',
    cost: { type: 'iron', amount: 10 },
    icon: 'stone_sword',
    damage: 5.5,
  },
  {
    id: 'iron_sword',
    category: 'weapons',
    name: 'Iron Sword',
    description: 'Kuchli zarba beruvchi temir qilich',
    cost: { type: 'gold', amount: 7 },
    icon: 'iron_sword',
    damage: 7,
  },
  {
    id: 'diamond_sword',
    category: 'weapons',
    name: 'Diamond Sword',
    description: 'Eng kuchli afsonaviy olmos qilich',
    cost: { type: 'emerald', amount: 4 },
    icon: 'diamond_sword',
    damage: 9,
  },

  // ARMOR
  {
    id: 'chain_armor',
    category: 'armor',
    name: 'Chain Armor',
    description: 'Zararni 25% kamaytiradi (doimiy)',
    cost: { type: 'iron', amount: 40 },
    icon: 'chain_armor',
    defense: 25,
  },
  {
    id: 'iron_armor',
    category: 'armor',
    name: 'Iron Armor',
    description: 'Zararni 42% kamaytiradi (doimiy)',
    cost: { type: 'gold', amount: 12 },
    icon: 'iron_armor',
    defense: 42,
  },
  {
    id: 'diamond_armor',
    category: 'armor',
    name: 'Diamond Armor',
    description: 'Zararni 58% kamaytiradi (doimiy)',
    cost: { type: 'emerald', amount: 6 },
    icon: 'diamond_armor',
    defense: 58,
  },

  // TOOLS
  {
    id: 'pickaxe',
    category: 'tools',
    name: 'Pickaxe',
    description: 'Stone va End Stone bloklarini 2.6× tez sindiradi',
    cost: { type: 'iron', amount: 10 },
    icon: 'pickaxe',
  },
  {
    id: 'axe',
    category: 'tools',
    name: 'Axe',
    description: 'Yog‘och bloklarni 2.8× tez sindiradi',
    cost: { type: 'iron', amount: 10 },
    icon: 'axe',
  },
  {
    id: 'shears',
    category: 'tools',
    name: 'Shears',
    description: 'Wool bloklarini deyarli bir zumda kesadi',
    cost: { type: 'iron', amount: 20 },
    icon: 'shears',
  },

  // SPECIAL
  {
    id: 'tnt',
    category: 'special',
    name: 'TNT',
    description: 'Qo‘yilgandan 2.8 soniyada portlaydi va himoyani buzadi',
    cost: { type: 'gold', amount: 4 },
    amount: 1,
    icon: 'tnt',
  },
  {
    id: 'fireball',
    category: 'special',
    name: 'Fireball',
    description: 'Uzoqdan otiladigan olov shar',
    cost: { type: 'iron', amount: 40 },
    amount: 1,
    icon: 'fireball',
  },
  {
    id: 'golden_apple',
    category: 'special',
    name: 'Golden Apple',
    description: 'Tezda +12 HP jon tiklaydi',
    cost: { type: 'gold', amount: 3 },
    amount: 1,
    icon: 'golden_apple',
  },
];

export const COSMETIC_ITEMS: CosmeticItem[] = [
  // Skins
  { id: 'skin_classic', category: 'skin', name: 'Sky Knight', description: 'Standart jamoaviy ritsar qiyofasi', priceCoins: 0, color: '#38bdf8', secondaryColor: '#1e293b' },
  { id: 'skin_obsidian', category: 'skin', name: 'Obsidian Guard', description: 'Qora bazalt va oltin hoshiyali zirh', priceCoins: 250, color: '#1e293b', secondaryColor: '#f59e0b' },
  { id: 'skin_solar', category: 'skin', name: 'Solar Champion', description: 'Yorqin quyosh nuri va oq mato qiyofasi', priceCoins: 450, color: '#f97316', secondaryColor: '#fef3c7' },
  { id: 'skin_emerald', category: 'skin', name: 'Emerald Phantom', description: 'Zumrad kristal rangidagi jangchi', priceCoins: 650, color: '#10b981', secondaryColor: '#064e3b' },

  // Effects
  { id: 'effect_sparks', category: 'effect', name: 'Gold Sparks', description: 'Standart zarba va g‘alaba uchqunlari', priceCoins: 0, color: '#facc15' },
  { id: 'effect_frost', category: 'effect', name: 'Frost Nova', description: 'Muz kristalli zarba va yo‘q qilish effekti', priceCoins: 300, color: '#38bdf8' },
  { id: 'effect_blaze', category: 'effect', name: 'Blaze Storm', description: 'Alangali portlash va g‘alaba mushaklari', priceCoins: 500, color: '#fb7185' },

  // Accessories
  { id: 'acc_none', category: 'accessory', name: 'None', description: 'Qo‘shimcha bezaksiz', priceCoins: 0, color: '#64748b' },
  { id: 'acc_crown', category: 'accessory', name: 'Royal Crown', description: 'G‘oliblar uchun oltin toj', priceCoins: 350, color: '#eab308' },
  { id: 'acc_halo', category: 'accessory', name: 'Sky Halo', description: 'Bosh uzra nurli halqa', priceCoins: 400, color: '#22d3ee' },
  { id: 'acc_horns', category: 'accessory', name: 'Viking Horns', description: 'Kuchli jangchi shoxlari', priceCoins: 550, color: '#e2e8f0' },
];

export const AVATAR_OPTIONS = [
  'warrior',
  'knight',
  'archer',
  'mage',
  'ninja',
  'captain',
];

export const MAP_NAME = 'Sky Archipelago';
