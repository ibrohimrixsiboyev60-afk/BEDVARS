import React, { useEffect, useState } from 'react';
import type { LeaderboardEntry } from '../../shared/types';
import { ArrowLeft, Trophy } from 'lucide-react';

interface LeaderboardViewProps {
  onBack: () => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ onBack }) => {
  const [sort, setSort] = useState<'wins' | 'kills' | 'level' | 'coins'>('wins');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/leaderboard?sort=${sort}`)
      .then((r) => r.json())
      .then((d) => setEntries(Array.isArray(d.entries) ? d.entries : []))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [sort]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto bw-scroll rounded-2xl bg-slate-900/95 border border-slate-700 p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <Trophy className="w-7 h-7 text-amber-400" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
              LEADERBOARD
            </h1>
          </div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Ortga
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mb-5">
          {(
            [
              { id: 'wins', label: 'Eng ko‘p g‘alaba' },
              { id: 'kills', label: 'Eng ko‘p kill' },
              { id: 'level', label: 'Eng yuqori level' },
              { id: 'coins', label: 'Eng ko‘p coin' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSort(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                sort === t.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Reyting yuklanmoqda...</div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400 rounded-xl bg-slate-950/60 border border-slate-800">
            Hali o‘yinchilar statistikasi yo‘q. Ro‘yxatdan o‘ting va birinchi o‘rinni egallang!
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950 text-xs text-slate-400">
                <tr>
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">O‘yinchi</th>
                  <th className="py-3 px-3 text-right">Level</th>
                  <th className="py-3 px-3 text-right">G‘alaba</th>
                  <th className="py-3 px-3 text-right">Kill</th>
                  <th className="py-3 px-3 text-right">Win Rate</th>
                  <th className="py-3 px-4 text-right">Coins</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {entries.map((e, idx) => (
                  <tr key={e.id} className="bg-slate-900/50 hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-bold tabular-nums text-amber-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">{e.username}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-400">{e.level}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">{e.wins}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-white">{e.kills}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">{e.winRate}%</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-400">{e.coins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
