import React, { useState } from 'react';
import { COSMETIC_ITEMS } from '../../shared/catalog';
import type { CosmeticItem, PlayerProfile } from '../../shared/types';
import { ArrowLeft, Coins, Check } from 'lucide-react';

interface CosmeticsShopViewProps {
  profile: PlayerProfile;
  token: string;
  onProfileUpdated: (profile: PlayerProfile) => void;
  onBack: () => void;
}

export const CosmeticsShopView: React.FC<CosmeticsShopViewProps> = ({
  profile,
  token,
  onProfileUpdated,
  onBack,
}) => {
  const [tab, setTab] = useState<'skin' | 'effect' | 'accessory'>('skin');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = COSMETIC_ITEMS.filter((i) => i.category === tab);

  const isOwned = (item: CosmeticItem) => {
    if (item.category === 'skin') return profile.ownedSkins.includes(item.id);
    if (item.category === 'effect') return profile.ownedEffects.includes(item.id);
    return profile.ownedAccessories.includes(item.id);
  };

  const isEquipped = (item: CosmeticItem) => {
    if (item.category === 'skin') return profile.equippedSkin === item.id;
    if (item.category === 'effect') return profile.equippedEffect === item.id;
    return profile.equippedAccessory === item.id;
  };

  const handleAction = async (item: CosmeticItem) => {
    setBusyId(item.id);
    setError(null);
    setFeedback(null);
    try {
      if (isOwned(item)) {
        const patch =
          item.category === 'skin'
            ? { equippedSkin: item.id }
            : item.category === 'effect'
            ? { equippedEffect: item.id }
            : { equippedAccessory: item.id };
        const res = await fetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Tanlashda xatolik.');
        onProfileUpdated(data.profile);
        setFeedback(`${item.name} jihozlandi!`);
      } else {
        const res = await fetch('/api/cosmetics/buy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ itemId: item.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Sotib olishda xatolik.');
        onProfileUpdated(data.profile);
        setFeedback(`${item.name} sotib olindi va jihozlandi!`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto bw-scroll rounded-2xl bg-slate-900/95 border border-slate-700 p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
              COIN SHOP (BEZAKLAR)
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              G‘alabalar orqali yig‘ilgan doimiy Coin balansiga skin va effektlar sotib oling
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 border border-amber-500/40 font-mono font-bold text-sm text-amber-400 tabular-nums">
              <Coins className="w-4 h-4" />
              {profile.coins}
            </div>
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Ortga
            </button>
          </div>
        </div>

        <div className="flex gap-2 mb-5">
          {(
            [
              { id: 'skin', label: 'Skinlar' },
              { id: 'effect', label: 'Effektlar' },
              { id: 'accessory', label: 'Bezaklar' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                tab === t.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && <div className="mb-4 rounded-lg bg-red-500/15 border border-red-500/40 px-4 py-2 text-xs text-red-200">{error}</div>}
        {feedback && <div className="mb-4 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-4 py-2 text-xs text-emerald-200">{feedback}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const owned = isOwned(item);
            const equipped = isEquipped(item);
            return (
              <div
                key={item.id}
                className="rounded-xl bg-slate-950/75 border border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div
                    className="w-full h-24 rounded-lg mb-4 flex items-center justify-center border border-white/10"
                    style={{
                      background: `linear-gradient(135deg, ${item.color}, ${item.secondaryColor || '#0f172a'})`,
                    }}
                  >
                    <div className="w-10 h-10 rounded-md bg-white/20 border-2 border-white/60" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">{item.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">{item.description}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                  <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                    {owned ? 'Mavjud' : `${item.priceCoins} Coins`}
                  </span>
                  <button
                    disabled={equipped || busyId === item.id || (!owned && profile.coins < item.priceCoins)}
                    onClick={() => handleAction(item)}
                    className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : owned
                        ? 'bg-slate-700 hover:bg-slate-600 text-white'
                        : profile.coins >= item.priceCoins
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {equipped ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Tanlangan
                      </>
                    ) : owned ? (
                      'Jihozlash'
                    ) : (
                      'Sotib olish'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
