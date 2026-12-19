import React from 'react';
import { TEAM_META } from '../../shared/catalog';
import type { RoomSnapshot } from '../../shared/types';
import { Trophy, Skull, RotateCcw, Home } from 'lucide-react';

interface MatchEndOverlayProps {
  room: RoomSnapshot;
  localUserId: string;
  onRestartRoom: () => void;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const MatchEndOverlay: React.FC<MatchEndOverlayProps> = ({
  room,
  localUserId,
  onRestartRoom,
  onPlayAgain,
  onMainMenu,
}) => {
  const me = room.players.find((p) => p.id === localUserId);
  const isHost = room.hostId === localUserId;
  const won = Boolean(me && room.winnerTeam && me.team === room.winnerTeam);
  const winMeta = room.winnerTeam ? TEAM_META[room.winnerTeam] : null;
  const sortedPlayers = [...room.players].sort((a, b) => b.kills - a.kills || b.bedsBroken - a.bedsBroken);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75">
      <div className="w-full max-w-2xl rounded-2xl bg-slate-900/95 border border-slate-700 shadow-2xl p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-800 mb-4">
            {won ? (
              <Trophy className="w-9 h-9 text-amber-400" />
            ) : (
              <Skull className="w-9 h-9 text-red-400" />
            )}
          </div>
          <h1
            className={`font-display text-4xl sm:text-5xl font-bold tracking-wider ${
              won ? 'text-amber-400' : 'text-red-400'
            }`}
          >
            {won ? 'WINNER' : 'DEFEAT'}
          </h1>
          {winMeta && (
            <p className="mt-2 text-sm font-semibold" style={{ color: winMeta.color }}>
              G‘olib jamoa: {winMeta.name} ({winMeta.labelUz})
            </p>
          )}
        </div>

        <div className="rounded-xl overflow-hidden border border-slate-800 mb-6">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/80 text-xs text-slate-400">
              <tr>
                <th className="py-2.5 px-4">O‘yinchi</th>
                <th className="py-2.5 px-3">Jamoa</th>
                <th className="py-2.5 px-3 text-right">Kill</th>
                <th className="py-2.5 px-3 text-right">Death</th>
                <th className="py-2.5 px-4 text-right">Coin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sortedPlayers.map((p) => {
                const tm = TEAM_META[p.team];
                return (
                  <tr
                    key={p.id}
                    className={p.id === localUserId ? 'bg-sky-500/10' : 'bg-slate-900/40'}
                  >
                    <td className="py-2.5 px-4 font-semibold text-white">
                      {p.username}
                      {p.id === localUserId && <span className="ml-1.5 text-[11px] text-sky-400">(Siz)</span>}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold" style={{ color: tm.color }}>
                      {tm.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">{p.kills}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">{p.deaths}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-400">+{p.coinsEarned}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {isHost && (
            <button
              onClick={onRestartRoom}
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              QAYTA BOSHLASH
            </button>
          )}
          <button
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            {isHost ? 'YANGI XONA' : 'PLAY AGAIN'}
          </button>
          <button
            onClick={onMainMenu}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-display font-bold text-sm tracking-wide transition-colors"
          >
            <Home className="w-4 h-4" />
            MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
};
