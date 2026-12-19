import React, { useState } from 'react';
import { SHOP_ITEMS } from '../../shared/catalog';
import type { PlayerInventory, ResourceType, ShopItem } from '../../shared/types';
import { X, Shield, Sword, Wrench, Box, Flame, Package } from 'lucide-react';

interface ItemShopModalProps {
  inventory: PlayerInventory;
  onBuy: (itemId: string) => void;
  onClose: () => void;
}

const RESOURCE_STYLE: Record<ResourceType, { label: string; color: string }> = {
  iron: { label: 'Iron', color: 'text-slate-200' },
  gold: { label: 'Gold', color: 'text-amber-400' },
  diamond: { label: 'Diamond', color: 'text-sky-400' },
  emerald: { label: 'Emerald', color: 'text-emerald-400' },
};

function renderItemGlyph(id: string) {
  if (id === 'wool') return <div className="w-9 h-9 rounded bg-slate-100 border-2 border-slate-300" />;
  if (id === 'wood') return <div className="w-9 h-9 rounded bg-amber-700 border-2 border-amber-900" />;
  if (id === 'stone') return <div className="w-9 h-9 rounded bg-slate-500 border-2 border-slate-600" />;
  if (id === 'end_stone') return <div className="w-9 h-9 rounded bg-amber-200 border-2 border-amber-300" />;
  if (id === 'stone_sword') return <Sword className="w-8 h-8 text-slate-300" />;
  if (id === 'iron_sword') return <Sword className="w-8 h-8 text-slate-100" />;
  if (id === 'diamond_sword') return <Sword className="w-8 h-8 text-sky-400" />;
  if (id === 'chain_armor') return <Shield className="w-8 h-8 text-slate-300" />;
  if (id === 'iron_armor') return <Shield className="w-8 h-8 text-slate-100" />;
  if (id === 'diamond_armor') return <Shield className="w-8 h-8 text-sky-400" />;
  if (id === 'tnt') return <div className="w-9 h-9 rounded bg-red-600 flex items-center justify-center text-[10px] font-bold text-white border border-red-400">TNT</div>;
  if (id === 'fireball') return <Flame className="w-8 h-8 text-orange-400" />;
  if (id === 'golden_apple') return <div className="w-8 h-8 rounded-full bg-amber-400 border-2 border-yellow-200 shadow-inner" />;
  return <Wrench className="w-8 h-8 text-slate-200" />;
}

export const ItemShopModal: React.FC<ItemShopModalProps> = ({ inventory, onBuy, onClose }) => {
  const [tab, setTab] = useState<'blocks' | 'weapons' | 'armor' | 'tools' | 'special' | 'inventory'>('blocks');

  const tabs = [
    { id: 'blocks', label: 'Blocks', icon: Box },
    { id: 'weapons', label: 'Weapons', icon: Sword },
    { id: 'armor', label: 'Armor', icon: Shield },
    { id: 'tools', label: 'Tools', icon: Wrench },
    { id: 'special', label: 'Special', icon: Flame },
    { id: 'inventory', label: 'Inventar', icon: Package },
  ] as const;

  const filtered = SHOP_ITEMS.filter((i) => i.category === tab);

  const isOwned = (item: ShopItem): boolean => {
    const swordOrder = ['wooden_sword', 'stone_sword', 'iron_sword', 'diamond_sword'];
    const armorOrder = ['none', 'chain_armor', 'iron_armor', 'diamond_armor'];
    if (item.category === 'weapons') return swordOrder.indexOf(inventory.sword) >= swordOrder.indexOf(item.id);
    if (item.category === 'armor') return armorOrder.indexOf(inventory.armor) >= armorOrder.indexOf(item.id);
    if (item.category === 'tools') return inventory.tools.includes(item.id as 'pickaxe' | 'axe' | 'shears');
    return false;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-white">ITEM SHOP & INVENTAR</h2>
            <div className="flex items-center gap-4 mt-1 text-xs font-mono tabular-nums">
              <span className="text-slate-200">Iron: {inventory.iron}</span>
              <span className="text-amber-400">Gold: {inventory.gold}</span>
              <span className="text-sky-400">Diamond: {inventory.diamond}</span>
              <span className="text-emerald-400">Emerald: {inventory.emerald}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
            aria-label="Yopish"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 px-6 py-3 border-b border-slate-800 overflow-x-auto bw-scroll">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  tab === t.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800/70 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto bw-scroll flex-1">
          {tab === 'inventory' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4">
                <h3 className="text-xs font-semibold text-slate-400 mb-3">Qurol va Zirh</h3>
                <div className="space-y-2 text-sm text-white">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Qilich</span>
                    <span className="font-semibold capitalize">{inventory.sword.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Zirh</span>
                    <span className="font-semibold capitalize">{inventory.armor === 'none' ? 'Yo‘q' : inventory.armor.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Asboblar</span>
                    <span className="font-semibold capitalize">{inventory.tools.length ? inventory.tools.join(', ') : 'Yo‘q'}</span>
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4">
                <h3 className="text-xs font-semibold text-slate-400 mb-3">Bloklar va Maxsus</h3>
                <div className="space-y-2 text-sm text-white font-mono tabular-nums">
                  <div className="flex justify-between"><span className="font-sans text-slate-400">Wool</span><span>{inventory.blocks.wool}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">Wood</span><span>{inventory.blocks.wood}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">Stone</span><span>{inventory.blocks.stone}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">End Stone</span><span>{inventory.blocks.end_stone}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">TNT</span><span>{inventory.specials.tnt}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">Fireball</span><span>{inventory.specials.fireball}</span></div>
                  <div className="flex justify-between"><span className="font-sans text-slate-400">Golden Apple</span><span>{inventory.specials.golden_apple}</span></div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((item) => {
                const owned = isOwned(item);
                const canAfford = inventory[item.cost.type] >= item.cost.amount;
                const res = RESOURCE_STYLE[item.cost.type];
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                        {renderItemGlyph(item.id)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white truncate">{item.name}</h3>
                        <p className="text-xs text-slate-400 mt-0.5 leading-snug">{item.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                      <span className={`text-xs font-mono font-bold tabular-nums ${res.color}`}>
                        {item.cost.amount} {res.label}
                      </span>
                      <button
                        disabled={owned || !canAfford}
                        onClick={() => onBuy(item.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                          owned
                            ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                            : canAfford
                            ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {owned ? 'Olingan' : 'Sotib olish'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-slate-950/40">
          <span>Yopish uchun <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">E</kbd> yoki <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">ESC</kbd> bosing</span>
          <button onClick={onClose} className="text-sky-400 hover:text-sky-300 font-semibold">O‘yinga qaytish</button>
        </div>
      </div>
    </div>
  );
};
