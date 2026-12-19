import React, { useEffect, useState } from 'react';
import { AVATAR_OPTIONS, TEAM_META } from '../../shared/catalog';
import type { MatchHistoryEntry, PlayerProfile } from '../../shared/types';
import { ArrowLeft, Coins, Save, Shield, Trophy } from 'lucide-react';

interface ProfileViewProps {
  profile: PlayerProfile;
  token: string;
  onProfileUpdated: (profile: PlayerProfile) => void;
  onBack: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  token,
  onProfileUpdated,
  onBack,
}) => {
  const [username, setUsername] = useState(profile.username);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchHistoryEntry[]>([]);

  useEffect(() => {
    fetch('/api/matches', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => setMatches(Array.isArray(d.matches) ? d.matches : []))
      .catch(() => {});
  }, [token]);

  const winRate = profile.games > 0 ? Math.round((profile.wins / profile.games) * 100) : 0;
  const xpGoal = profile.level * 150;
  const xpPct = Math.min(100, Math.round((profile.xp / xpGoal) * 100));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username, avatar }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Saqlashda xatolik.');
      onProfileUpdated(data.profile);
      setMsg('Profil muvaffaqiyatli saqlandi!');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bw-scroll rounded-2xl bg-slate-900/95 border border-slate-700 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
            O‘YINCHI PROFILI
          </h1>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Ortga
          </button>
        </div>

        {/* Summary Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Level', value: profile.level, color: 'text-sky-400' },
            { label: 'Coins', value: profile.coins, color: 'text-amber-400' },
            { label: 'Total Wins', value: profile.wins, color: 'text-emerald-400' },
            { label: 'Total Games', value: profile.games, color: 'text-white' },
            { label: 'Kills / Deaths', value: `${profile.kills}/${profile.deaths}`, color: 'text-slate-200' },
            { label: 'Win Rate', value: `${winRate}%`, color: 'text-sky-300' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5"
            >
              <div className="text-[11px] text-slate-400">{stat.label}</div>
              <div className={`font-display text-2xl font-bold tabular-nums mt-1 ${stat.color}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* XP Bar */}
        <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 mb-6">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-slate-300 font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-400" />
              Level {profile.level} tajriba (XP)
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {profile.xp} / {xpGoal}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-sky-400 transition-all" style={{ width: `${xpPct}%` }} />
          </div>
          <p className="text-[11px] text-slate-500 mt-2 font-mono">ID: {profile.id}</p>
        </div>

        {/* Edit Profile Form */}
        <form onSubmit={handleSave} className="rounded-xl bg-slate-950/75 border border-slate-800 p-5 mb-6 space-y-4">
          <h2 className="text-sm font-bold text-white">Profil sozlamalari</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={3}
                maxLength={18}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Avatar</label>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_OPTIONS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAvatar(a)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                      avatar === a
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}
          </button>
        </form>

        {/* Match History */}
        <div>
          <h2 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            Oxirgi o‘yinlar tarixi
          </h2>
          {matches.length === 0 ? (
            <p className="text-xs text-slate-400 rounded-xl bg-slate-950/60 border border-slate-800 p-5">
              Hali yakunlangan o‘yinlar mavjud emas. PLAY tugmasini bosib ilk jangni boshlang!
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">Xona</th>
                    <th className="py-2.5 px-3">Natija</th>
                    <th className="py-2.5 px-3">Jamoa</th>
                    <th className="py-2.5 px-3 text-right">Kill / Death</th>
                    <th className="py-2.5 px-4 text-right">Coin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {matches.map((m) => {
                    const me = m.players.find((p) => p.userId === profile.id);
                    if (!me) return null;
                    return (
                      <tr key={m.id} className="bg-slate-900/50">
                        <td className="py-2.5 px-4 font-mono text-slate-300">{m.roomId}</td>
                        <td className={`py-2.5 px-3 font-bold ${me.won ? 'text-emerald-400' : 'text-red-400'}`}>
                          {me.won ? 'G‘ALABA' : 'MAG‘LUBIYAT'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold" style={{ color: TEAM_META[me.team].color }}>
                          {TEAM_META[me.team].name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">
                          {me.kills} / {me.deaths}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-400 inline-flex items-center justify-end gap-1 w-full">
                          <Coins className="w-3 h-3" />+{me.coinsEarned}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
