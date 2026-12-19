import React, { useState } from 'react';
import { TEAM_META } from '../../shared/catalog';
import type { RoomSnapshot, RoomSummary, TeamId } from '../../shared/types';
import { Bot, Check, Copy, Link2, LogOut, Play, Plus, RefreshCw, Send, Users, X } from 'lucide-react';

interface LobbyScreenProps {
  room: RoomSnapshot | null;
  roomsList: RoomSummary[];
  localUserId: string;
  onQuickJoin: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onRefreshRooms: () => void;
  onToggleReady: (ready: boolean) => void;
  onSwitchTeam: (team: TeamId) => void;
  onStartNow: () => void;
  onAddBot: () => void;
  onFillBots: () => void;
  onRemoveBot: (botId: string) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onBackToMenu: () => void;
}

const TEAMS: TeamId[] = ['red', 'blue', 'green', 'yellow'];

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  room,
  roomsList,
  localUserId,
  onQuickJoin,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onToggleReady,
  onSwitchTeam,
  onStartNow,
  onAddBot,
  onFillBots,
  onRemoveBot,
  onLeaveRoom,
  onSendChat,
  onBackToMenu,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Room Browser View when not inside a room yet
  if (!room) {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-slate-950/55">
        <div className="w-full max-w-3xl rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
                ONLINE MULTIPLAYER LOBBY
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                4 jamoa · Har jamoada 2 nafar o‘yinchi · Xarita: Sky Archipelago
              </p>
            </div>
            <button
              onClick={onBackToMenu}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Bosh menyu
            </button>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
            <button
              onClick={onQuickJoin}
              className="inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              TEZKOR MATCHMAKING
            </button>
            <button
              onClick={onCreateRoom}
              className="inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display font-bold text-sm tracking-wide transition-colors"
            >
              <Plus className="w-4 h-4" />
              YANGI XONA YARATISH
            </button>
          </div>

          {/* Join by Game ID */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim()) onJoinRoom(joinCode.trim().toUpperCase());
            }}
            className="flex gap-2 mb-6"
          >
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Game ID kiriting (masalan: BW-A1B2)"
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap transition-colors"
            >
              QO‘SHILISH
            </button>
          </form>

          {/* Active Rooms List */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-slate-400">Ochiq xonalar</h2>
              <button
                onClick={onRefreshRooms}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yangilash
              </button>
            </div>
            {roomsList.length === 0 ? (
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 py-8 text-center text-sm text-slate-400">
                Hozircha ochiq xonalar yo‘q. Yuqoridan yangi xona yarating yoki boshqa qurilmadan ulaning.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto bw-scroll">
                {roomsList.map((r) => {
                  const isPlaying = r.phase === 'playing';
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-slate-950/75 border border-slate-800"
                    >
                      <div className="flex flex-wrap items-center gap-3 min-w-0">
                        <span className="font-mono font-bold text-sm text-sky-400">{r.id}</span>
                        <span className="text-xs text-slate-300 truncate">{r.hostName}</span>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {r.humanCount} o‘yinchi{r.botCount > 0 ? ` · ${r.botCount} bot` : ''}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            isPlaying ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {isPlaying ? 'O‘yinda · bot o‘rniga' : r.phase === 'countdown' ? 'Boshlanmoqda' : 'Kutilmoqda'}
                        </span>
                      </div>
                      <button
                        onClick={() => onJoinRoom(r.id)}
                        className={`px-3.5 py-1.5 rounded-lg text-slate-950 text-xs font-bold whitespace-nowrap ${
                          isPlaying ? 'bg-amber-400 hover:bg-amber-300' : 'bg-sky-500 hover:bg-sky-400'
                        }`}
                      >
                        {isPlaying ? 'Qo‘shilish' : 'Kirish'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const me = room.players.find((p) => p.id === localUserId);
  const isHost = room.hostId === localUserId;

  const copyText = async (value: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const copyId = async () => {
    if (await copyText(room.id)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const copyInviteLink = async () => {
    const inviteUrl = `${window.location.origin}/?room=${room.id}`;
    if (await copyText(inviteUrl)) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900/90 border border-slate-700/80 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display font-bold text-lg text-white tracking-wide">
                {room.mapName}
              </span>
              <span className="text-slate-500">·</span>
              <button
                onClick={copyId}
                className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-sky-400 hover:text-sky-300"
                title="Game ID nusxalash"
              >
                {room.id}
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={copyInviteLink}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-[11px] font-semibold text-sky-300 transition-colors whitespace-nowrap"
                title="Do‘stni taklif qilish havolasini nusxalash"
              >
                {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                {copiedLink ? 'Nusxalandi!' : 'Havola'}
              </button>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {room.players.length}/{room.maxPlayers}
              </span>
              {room.phase === 'countdown' && (
                <span className="text-amber-400 font-bold">
                  Boshlanishiga: {room.countdownSec}s
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isHost && room.players.length < room.maxPlayers && (
            <>
              <button
                onClick={onAddBot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-display font-bold tracking-wide transition-colors whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5 text-sky-400" />
                + BOT
              </button>
              <button
                onClick={onFillBots}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-500/50 text-sky-300 text-xs font-display font-bold tracking-wide transition-colors whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" />
                BOTLAR (8/8)
              </button>
            </>
          )}
          {isHost && (
            <button
              onClick={onStartNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-display font-bold tracking-wide transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              HOZIR BOSHLASH
            </button>
          )}
          <button
            onClick={() => onToggleReady(!me?.ready)}
            className={`px-5 py-2 rounded-lg text-xs font-display font-bold tracking-wide transition-colors whitespace-nowrap ${
              me?.ready
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
            }`}
          >
            {me?.ready ? 'TAYYOR ✓' : 'READY'}
          </button>
          <button
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-red-500/20 border border-slate-700 hover:border-red-500/50 text-xs font-semibold text-slate-200 hover:text-red-200 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            LEAVE
          </button>
        </div>
      </div>

      {/* Center Countdown Banner */}
      {room.phase === 'countdown' && (
        <div className="pointer-events-none flex justify-center">
          <div className="rounded-2xl bg-slate-950/80 border border-amber-400/50 px-8 py-4 text-center">
            <p className="text-xs font-semibold tracking-widest text-amber-300 uppercase">
              O‘yin boshlanmoqda
            </p>
            <div className="font-display text-6xl font-bold text-white tabular-nums mt-1">
              {room.countdownSec}
            </div>
          </div>
        </div>
      )}

      {/* Bottom: 4 Teams Roster + Lobby Chat */}
      <div className="pointer-events-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {TEAMS.map((tid) => {
            const tm = TEAM_META[tid];
            const members = room.players.filter((p) => p.team === tid);
            const isMyTeam = me?.team === tid;
            const canJoinTeam = !isMyTeam && (members.length < 2 || members.some((m) => m.isBot));
            return (
              <div
                key={tid}
                onClick={() => {
                  if (canJoinTeam) onSwitchTeam(tid);
                }}
                className={`rounded-xl bg-slate-900/90 border p-3 transition-colors ${
                  isMyTeam
                    ? 'border-sky-400/80'
                    : canJoinTeam
                    ? 'border-slate-700/70 hover:border-slate-500 cursor-pointer'
                    : 'border-slate-700/70'
                }`}
                title={canJoinTeam ? `${tm.name} jamoasiga o‘tish` : undefined}
              >
                <div className="flex items-center justify-between gap-1 mb-2 pb-1.5 border-b border-slate-800">
                  <span
                    className="text-[11px] font-display font-bold tracking-wider"
                    style={{ color: tm.color }}
                  >
                    {tm.name}
                  </span>
                  {canJoinTeam && (
                    <span className="text-[9px] text-slate-400 font-semibold">O‘tish</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {[0, 1].map((slot) => {
                    const p = members[slot];
                    return (
                      <div
                        key={slot}
                        className="flex items-center justify-between text-xs py-1 px-2 rounded bg-slate-950/60"
                      >
                        <span className={`flex items-center gap-1 min-w-0 ${p ? 'text-white font-medium' : 'text-slate-600'}`}>
                          <span className="truncate">{p ? p.username : 'Bo‘sh'}</span>
                          {p?.isBot && (
                            <span className="text-[9px] font-mono text-sky-400 shrink-0">BOT</span>
                          )}
                        </span>
                        {p && (
                          <span className="inline-flex items-center gap-1 shrink-0 ml-1">
                            <span
                              className={`text-[10px] font-bold ${
                                p.ready ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              {p.ready ? 'OK' : '...'}
                            </span>
                            {isHost && p.isBot && (
                              <button
                                onClick={() => onRemoveBot(p.id)}
                                className="text-slate-500 hover:text-red-400 transition-colors"
                                title="Botni olib tashlash"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Chat Box */}
        <div className="lg:col-span-5 rounded-xl bg-slate-900/90 border border-slate-700/70 p-3 flex flex-col h-44">
          <div className="flex-1 overflow-y-auto bw-scroll space-y-1 mb-2 pr-1 text-xs">
            {room.chat.map((m) => (
              <div key={m.id} className={m.system ? 'text-amber-300/90 italic' : 'text-slate-200'}>
                {!m.system && (
                  <span
                    className="font-bold mr-1.5"
                    style={{ color: m.team ? TEAM_META[m.team].color : '#38bdf8' }}
                  >
                    {m.senderName}:
                  </span>
                )}
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (chatInput.trim()) {
                onSendChat(chatInput.trim());
                setChatInput('');
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Xabar yozing..."
              maxLength={140}
              className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center justify-center"
              aria-label="Yuborish"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
