import React, { useState } from 'react';
import { TEAM_META } from '../../shared/catalog';
import type { HotbarItemId, RoomSnapshot, TeamId } from '../../shared/types';
import { Bed, Heart, LogOut, RotateCcw, ShoppingBag, Skull, Swords, Flame, Box, Wrench } from 'lucide-react';

interface GameHudProps {
  room: RoomSnapshot;
  localUserId: string;
  activeSlot: number;
  breakProgress: number;
  crouching: boolean;
  pointerLocked: boolean;
  showFps: boolean;
  fps: number;
  onSelectSlot: (slotIndex: number, itemId: HotbarItemId) => void;
  onOpenShop: () => void;
  onRestartMatch: () => void;
  onLeaveRoom: () => void;
  onRequestLock: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchCrouch: (crouch: boolean) => void;
  onTouchJump: () => void;
  onTouchAttack: () => void;
  onTouchPlace: () => void;
}

const TEAMS: TeamId[] = ['red', 'blue', 'green', 'yellow'];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  room,
  localUserId,
  activeSlot,
  breakProgress,
  crouching,
  pointerLocked,
  showFps,
  fps,
  onSelectSlot,
  onOpenShop,
  onRestartMatch,
  onLeaveRoom,
  onRequestLock,
  onTouchMove,
  onTouchCrouch,
  onTouchJump,
  onTouchAttack,
  onTouchPlace,
}) => {
  const [confirmRestart, setConfirmRestart] = useState(false);
  const me = room.players.find((p) => p.id === localUserId);
  if (!me) return null;
  const isHost = room.hostId === localUserId;
  const inv = me.inventory;

  // Build hotbar items dynamically from player's authoritative inventory
  const hotbar: Array<{ id: HotbarItemId; label: string; count?: number; color: string; kind: 'sword' | 'block' | 'tool' | 'special' }> = [
    { id: inv.sword, label: inv.sword.replace('_sword', '').toUpperCase(), color: inv.sword === 'diamond_sword' ? '#38bdf8' : inv.sword === 'iron_sword' ? '#e2e8f0' : inv.sword === 'stone_sword' ? '#94a3b8' : '#b47b44', kind: 'sword' },
    { id: 'wool', label: 'WOOL', count: inv.blocks.wool, color: TEAM_META[me.team].color, kind: 'block' },
    { id: 'wood', label: 'WOOD', count: inv.blocks.wood, color: '#b47b44', kind: 'block' },
    { id: 'stone', label: 'STONE', count: inv.blocks.stone, color: '#94a3b8', kind: 'block' },
    { id: 'end_stone', label: 'END', count: inv.blocks.end_stone, color: '#fde68a', kind: 'block' },
  ];
  inv.tools.forEach((t) => {
    hotbar.push({ id: t, label: t.toUpperCase(), color: '#cbd5e1', kind: 'tool' });
  });
  if (inv.specials.tnt > 0) hotbar.push({ id: 'tnt', label: 'TNT', count: inv.specials.tnt, color: '#ef4444', kind: 'special' });
  if (inv.specials.fireball > 0) hotbar.push({ id: 'fireball', label: 'FIRE', count: inv.specials.fireball, color: '#f97316', kind: 'special' });
  if (inv.specials.golden_apple > 0) hotbar.push({ id: 'golden_apple', label: 'APPLE', count: inv.specials.golden_apple, color: '#facc15', kind: 'special' });

  const hpPct = Math.max(0, Math.min(100, (me.hp / me.maxHp) * 100));

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Row: Resources Left | Team Beds Center | Events & FPS Right */}
      <div className="flex items-start justify-between gap-2">
        {/* Resources + Kills */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-700/70 px-3.5 py-2.5 text-xs font-mono tabular-nums space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300">Iron</span>
            <span className="font-bold text-white">{inv.iron}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-amber-300">Gold</span>
            <span className="font-bold text-amber-400">{inv.gold}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-sky-300">Diamond</span>
            <span className="font-bold text-sky-400">{inv.diamond}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-emerald-300">Emerald</span>
            <span className="font-bold text-emerald-400">{inv.emerald}</span>
          </div>
          <div className="pt-1 mt-1 border-t border-slate-800 flex items-center justify-between gap-4">
            <span className="text-slate-400 inline-flex items-center gap-1"><Skull className="w-3 h-3" />Kills</span>
            <span className="font-bold text-white">{me.kills}</span>
          </div>
        </div>

        {/* Team Bed Status + Match Timer */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="rounded-xl bg-slate-950/80 border border-slate-700/70 px-4 py-1.5 flex items-center gap-4 text-xs">
            <span className="font-mono font-bold text-white tabular-nums">
              {formatTimer(room.matchElapsedSec)}
            </span>
            <span className="text-slate-600">|</span>
            {TEAMS.map((tid) => {
              const t = room.teams[tid];
              const tm = TEAM_META[tid];
              return (
                <div key={tid} className="flex items-center gap-1.5" title={tm.name}>
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: tm.color }}
                  />
                  {t.bedAlive ? (
                    <Bed className="w-3.5 h-3.5 text-white" />
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400 font-mono tabular-nums">
                      {t.alivePlayers > 0 ? t.alivePlayers : '×'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!pointerLocked && me.alive && (
            <button
              onClick={onRequestLock}
              className="pointer-events-auto rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-sky-500/50 px-3 py-1 text-[11px] font-semibold text-sky-300 transition-colors"
            >
              Sichqonchani qulflash uchun ekranga bosing
            </button>
          )}
        </div>

        {/* Match Actions + Kill / Bed Event Feed + Optional FPS */}
        <div className="flex flex-col items-end gap-1.5 max-w-[270px]">
          <div className="pointer-events-auto flex items-center gap-1.5">
            {isHost && !confirmRestart && (
              <button
                onClick={() => setConfirmRestart(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-950/85 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-400/60 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition-colors"
                title="O‘yinni boshqattan boshlash"
              >
                <RotateCcw className="w-3 h-3" />
                Qayta
              </button>
            )}
            {isHost && confirmRestart && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-950/95 border border-amber-400/60 px-2 py-0.5 text-[11px]">
                <span className="text-amber-200 font-medium mr-0.5">Qayta?</span>
                <button
                  onClick={() => {
                    setConfirmRestart(false);
                    onRestartMatch();
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Ha
                </button>
                <button
                  onClick={() => setConfirmRestart(false)}
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                >
                  Yo‘q
                </button>
              </div>
            )}
            <button
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-950/85 hover:bg-red-500/20 border border-slate-700 hover:border-red-400/60 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-red-200 transition-colors"
              title="Xonadan chiqish"
            >
              <LogOut className="w-3 h-3" />
              Chiqish
            </button>
          </div>
          {showFps && (
            <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-1 text-[11px] font-mono tabular-nums text-emerald-400">
              {fps} FPS
            </div>
          )}
          <div className="space-y-1 flex flex-col items-end">
            {room.events.slice(-4).map((ev) => (
              <div
                key={ev.id}
                className="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-1 text-[11px] font-medium text-right text-slate-100"
                style={ev.team ? { borderColor: `${TEAM_META[ev.team].color}88` } : undefined}
              >
                {ev.text}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Center Crosshair & Break Progress */}
      <div className="flex flex-col items-center justify-center">
        {!me.alive ? (
          <div className="rounded-2xl bg-slate-950/90 border border-red-500/60 px-6 py-4 text-center">
            <h2 className="font-display text-2xl font-bold text-red-400">
              {me.eliminated ? 'SIZ O‘YINDAN CHIQDINGIZ' : 'QAYTA TIRILISH...'}
            </h2>
            {!me.eliminated && (
              <p className="font-mono text-4xl font-bold text-white tabular-nums mt-1">
                {Math.ceil(me.respawnTimer)}s
              </p>
            )}
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="w-5 h-5 flex items-center justify-center">
              <div className="w-4 h-[2px] bg-white/90 shadow" />
              <div className="h-4 w-[2px] bg-white/90 shadow absolute" />
            </div>
            {breakProgress > 0.02 && (
              <div className="absolute -bottom-6 w-20 h-1.5 rounded-full bg-slate-950/85 overflow-hidden border border-slate-600">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.round(breakProgress * 100)}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Row: Mobile Controls + Health Bar + Hotbar */}
      <div className="flex flex-col items-center gap-2">
        {/* Touch controls shown on mobile / small screens */}
        <div className="w-full flex sm:hidden items-end justify-between px-1 pb-1 pointer-events-auto">
          <div className="grid grid-cols-3 gap-1">
            <div />
            <button
              onTouchStart={() => onTouchMove(0, -1)}
              onTouchEnd={() => onTouchMove(0, 0)}
              className="w-11 h-11 rounded-lg bg-slate-950/75 border border-slate-600 text-white text-xs font-bold"
            >
              W
            </button>
            <div />
            <button
              onTouchStart={() => onTouchMove(-1, 0)}
              onTouchEnd={() => onTouchMove(0, 0)}
              className="w-11 h-11 rounded-lg bg-slate-950/75 border border-slate-600 text-white text-xs font-bold"
            >
              A
            </button>
            <button
              onTouchStart={() => onTouchMove(0, 1)}
              onTouchEnd={() => onTouchMove(0, 0)}
              className="w-11 h-11 rounded-lg bg-slate-950/75 border border-slate-600 text-white text-xs font-bold"
            >
              S
            </button>
            <button
              onTouchStart={() => onTouchMove(1, 0)}
              onTouchEnd={() => onTouchMove(0, 0)}
              className="w-11 h-11 rounded-lg bg-slate-950/75 border border-slate-600 text-white text-xs font-bold"
            >
              D
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => onTouchCrouch(!crouching)}
              className={`w-12 h-12 rounded-xl border text-white text-[10px] font-bold ${
                crouching ? 'bg-amber-500 border-amber-300 text-slate-950' : 'bg-slate-800/85 border-slate-500'
              }`}
            >
              O‘TIR
            </button>
            <button
              onTouchStart={onTouchAttack}
              className="w-12 h-12 rounded-xl bg-red-600/85 border border-red-400 text-white text-[10px] font-bold"
            >
              HIT
            </button>
            <button
              onTouchStart={onTouchPlace}
              className="w-12 h-12 rounded-xl bg-sky-600/85 border border-sky-400 text-white text-[10px] font-bold"
            >
              PUT
            </button>
            <button
              onTouchStart={onTouchJump}
              className="w-12 h-12 rounded-xl bg-slate-800/85 border border-slate-500 text-white text-[10px] font-bold"
            >
              JMP
            </button>
          </div>
        </div>

        {/* Health Bar + Crouch Hint */}
        <div className="w-64 sm:w-96 flex items-center gap-2">
          <Heart className="w-4 h-4 text-red-500 fill-red-500 shrink-0" />
          <div className="flex-1 h-3 rounded-full bg-slate-950/90 border border-slate-700 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-red-500 to-rose-400 transition-all duration-150"
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <span className="text-xs font-mono font-bold text-white tabular-nums w-10 text-right">
            {Math.ceil(me.hp)}/{me.maxHp}
          </span>
          {crouching && (
            <span className="text-[10px] font-bold text-amber-300 whitespace-nowrap">
              O‘TIRISH
            </span>
          )}
        </div>
        <div className="hidden sm:block text-[10px] text-slate-300/80 font-medium">
          Ctrl / C: O‘tirish (tushib ketmaslik) · Shift: Yugurish · E: Do‘kon
        </div>

        {/* Hotbar + Shop Button */}
        <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-xl bg-slate-950/85 border border-slate-700/80 max-w-full overflow-x-auto">
          {hotbar.map((slot, idx) => {
            const active = activeSlot === idx;
            return (
              <button
                key={`${slot.id}_${idx}`}
                onClick={() => onSelectSlot(idx, slot.id)}
                className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg flex flex-col items-center justify-center shrink-0 transition-all ${
                  active
                    ? 'bg-sky-500/25 border-2 border-sky-400'
                    : 'bg-slate-900/80 border border-slate-700 hover:border-slate-500'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono text-slate-400">
                  {idx + 1}
                </span>
                {slot.kind === 'sword' && <Swords className="w-5 h-5" style={{ color: slot.color }} />}
                {slot.kind === 'block' && (
                  <Box className="w-5 h-5" style={{ color: slot.color }} />
                )}
                {slot.kind === 'tool' && <Wrench className="w-5 h-5" style={{ color: slot.color }} />}
                {slot.kind === 'special' && <Flame className="w-5 h-5" style={{ color: slot.color }} />}
                <span className="text-[9px] font-semibold text-slate-200 leading-tight mt-0.5">
                  {slot.label}
                </span>
                {slot.count !== undefined && (
                  <span className="absolute bottom-0.5 right-1 text-[10px] font-mono font-bold text-white tabular-nums">
                    {slot.count}
                  </span>
                )}
              </button>
            );
          })}

          <button
            onClick={onOpenShop}
            className="h-12 sm:h-14 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex flex-col items-center justify-center gap-0.5 shrink-0 ml-1"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>[E] DO‘KON</span>
          </button>
        </div>
      </div>
    </div>
  );
};
