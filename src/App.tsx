import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BedwarsEngine } from './game/BedwarsEngine';
import { soundEngine } from './game/audio';
import { BedwarsLogo } from './components/BedwarsLogo';
import { AuthScreen } from './components/AuthScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameHud } from './components/GameHud';
import { ItemShopModal } from './components/ItemShopModal';
import { MatchEndOverlay } from './components/MatchEndOverlay';
import { ProfileView } from './components/ProfileView';
import { CosmeticsShopView } from './components/CosmeticsShopView';
import { LeaderboardView } from './components/LeaderboardView';
import { SettingsView } from './components/SettingsView';
import type {
  GameSettings,
  HotbarItemId,
  PlayerProfile,
  RoomSnapshot,
  RoomSummary,
} from '../shared/types';
import { LogIn, LogOut, Play, Settings, ShoppingBag, Trophy, User } from 'lucide-react';

type ActivePage = 'menu' | 'auth' | 'lobby' | 'profile' | 'shop' | 'leaderboard' | 'settings';

const SETTINGS_KEY = 'bedwars_settings_v1';

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return {
        musicEnabled: true,
        soundEnabled: true,
        musicVolume: 0.25,
        soundVolume: 0.65,
        sensitivity: 1.0,
        quality: 'high',
        showFps: false,
        ...JSON.parse(raw),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    musicEnabled: true,
    soundEnabled: true,
    musicVolume: 0.25,
    soundVolume: 0.65,
    sensitivity: 1.0,
    quality: 'high',
    showFps: false,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BedwarsEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [page, setPage] = useState<ActivePage>('menu');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [roomsList, setRoomsList] = useState<RoomSummary[]>([]);
  const [shopOpen, setShopOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState(0);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [breakProgress, setBreakProgress] = useState(0);
  const [crouching, setCrouching] = useState(false);
  const [fps, setFps] = useState(60);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [toast, setToast] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;
  const pageRef = useRef<ActivePage>(page);
  pageRef.current = page;
  const pendingRoomRef = useRef<string | null>(null);

  // Capture ?room=BW-XXXX invite parameter on first load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const invite = params.get('room')?.trim().toUpperCase();
      if (invite && /^BW-[A-Z0-9]{3,8}$/.test(invite)) {
        pendingRoomRef.current = invite;
        setPage('auth');
      }
    } catch {
      // Ignore URL parse issues
    }
  }, []);

  const showToast = useCallback((kind: 'success' | 'error' | 'info', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const refreshProfile = useCallback(async (activeToken?: string | null) => {
    const t = activeToken ?? tokenRef.current;
    if (!t) return;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  // Initialize Three.js 3D Engine ONCE in isolated container
  useEffect(() => {
    if (!mountRef.current || engineRef.current) return;
    const engine = new BedwarsEngine(mountRef.current, {
      onMove: (payload) => sendWs({ type: 'move', ...payload }),
      onAttackPlayer: (targetId) => sendWs({ type: 'attack', targetId }),
      onPlaceBlock: (x, y, z, kind) => sendWs({ type: 'place_block', x, y, z, kind }),
      onBreakBlock: (x, y, z) => sendWs({ type: 'break_block', x, y, z }),
      onThrowFireball: (dx, dy, dz) => sendWs({ type: 'throw_fireball', dx, dy, dz }),
      onUseApple: () => sendWs({ type: 'use_apple' }),
      onPointerLockChange: setPointerLocked,
      onBreakProgress: setBreakProgress,
      onCrouchChange: setCrouching,
      onFps: setFps,
    });
    engine.setSettings(settings);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendWs]);

  // Apply settings updates live
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
    engineRef.current?.setSettings(settings);
  }, [settings]);

  // Sync 3D engine mode based on room phase & active page
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setLocalUserId(profile?.id ?? null);
    if (room?.phase === 'playing') {
      engine.setMode('playing');
    } else if (room && (room.phase === 'lobby' || room.phase === 'countdown')) {
      engine.setMode('lobby');
    } else {
      engine.setMode('menu');
    }
  }, [room?.phase, room?.id, profile?.id]);

  // WebSocket lifecycle with automatic reconnection
  useEffect(() => {
    if (!token) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let closedByUser = false;

    const connect = () => {
      if (closedByUser || !tokenRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: tokenRef.current }));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }

        const t = String(msg.type || '');
        if (t === 'auth_ok') {
          if (Array.isArray(msg.rooms)) setRoomsList(msg.rooms as RoomSummary[]);
          if (pendingRoomRef.current) {
            const inviteId = pendingRoomRef.current;
            pendingRoomRef.current = null;
            ws.send(JSON.stringify({ type: 'join_room', roomId: inviteId }));
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('room');
              window.history.replaceState({}, '', url.pathname + url.search);
            } catch {
              // Ignore history errors
            }
          }
        } else if (t === 'rooms_list') {
          if (Array.isArray(msg.rooms)) setRoomsList(msg.rooms as RoomSummary[]);
        } else if (t === 'joined_room' || t === 'room_state') {
          const snap = msg.room as RoomSnapshot;
          setRoom(snap);
          engineRef.current?.applyRoomSnapshot(snap);
          if (snap.phase === 'ended') {
            engineRef.current?.exitPointerLock();
            void refreshProfile();
          }
          if (t === 'joined_room') {
            if (snap.phase === 'playing') {
              setShopOpen(false);
              setActiveSlot(0);
              setPage('menu');
              engineRef.current?.setActiveHotbarItem('wooden_sword');
            } else {
              setPage('lobby');
            }
          }
        } else if (t === 'left_room') {
          setRoom(null);
          setShopOpen(false);
          if (Array.isArray(msg.rooms)) setRoomsList(msg.rooms as RoomSummary[]);
        } else if (t === 'knockback') {
          engineRef.current?.applyKnockback(
            Number(msg.vx || 0),
            Number(msg.vy || 0),
            Number(msg.vz || 0),
          );
        } else if (t === 'respawn') {
          const pos = msg.pos as { x: number; y: number; z: number };
          if (pos) engineRef.current?.respawnAt(pos);
        } else if (t === 'fx') {
          const kind = String(msg.kind || '');
          const pos = msg.pos as { x: number; y: number; z: number } | undefined;
          const color = typeof msg.resource === 'string' ? msg.resource : (msg.color as string | undefined);
          engineRef.current?.spawnFx(kind, pos, color);
          if (kind === 'match_start' || kind === 'match_restart') {
            if (kind === 'match_restart') {
              engineRef.current?.resetWorld();
            }
            setShopOpen(false);
            setActiveSlot(0);
            setPage('menu');
            engineRef.current?.setActiveHotbarItem('wooden_sword');
          }
        } else if (t === 'toast') {
          showToast(
            (msg.kind as 'success' | 'error' | 'info') || 'info',
            String(msg.text || ''),
          );
        } else if (t === 'error') {
          showToast('error', String(msg.message || 'Xatolik yuz berdi.'));
        }
      };

      ws.onclose = () => {
        if (!closedByUser && tokenRef.current) {
          reconnectTimerRef.current = window.setTimeout(connect, 2200);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      wsRef.current = null;
    };
  }, [token, refreshProfile, showToast]);

  // Global in-game keyboard shortcuts (E shop, 1-9 hotbar, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (room?.phase !== 'playing' || !profile) return;

      if (e.code === 'KeyE') {
        e.preventDefault();
        setShopOpen((prev) => {
          const next = !prev;
          if (next) engineRef.current?.exitPointerLock();
          return next;
        });
      } else if (e.code === 'Escape' && shopOpen) {
        setShopOpen(false);
      } else if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const me = room.players.find((p) => p.id === profile.id);
        if (!me || idx < 0) return;
        const inv = me.inventory;
        const list: HotbarItemId[] = [inv.sword, 'wool', 'wood', 'stone', 'end_stone', ...inv.tools];
        if (inv.specials.tnt > 0) list.push('tnt');
        if (inv.specials.fireball > 0) list.push('fireball');
        if (inv.specials.golden_apple > 0) list.push('golden_apple');
        if (idx < list.length) {
          setActiveSlot(idx);
          engineRef.current?.setActiveHotbarItem(list[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [room, profile, shopOpen]);

  const handleAuthenticated = (newToken: string, newProfile: PlayerProfile) => {
    soundEngine.unlock();
    setToken(newToken);
    setProfile(newProfile);
    setPage('menu');
    showToast('success', `Xush kelibsiz, ${newProfile.username}!`);
  };

  const handleLogout = async () => {
    if (room) sendWs({ type: 'leave_room' });
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setProfile(null);
    setRoom(null);
    setShopOpen(false);
    setPage('menu');
  };

  const navigateProtected = (target: ActivePage) => {
    soundEngine.unlock();
    if (!profile && target !== 'settings' && target !== 'leaderboard') {
      setPage('auth');
      return;
    }
    if (target === 'lobby') {
      sendWs({ type: 'list_rooms' });
    }
    setPage(target);
  };

  const meInRoom = room?.players.find((p) => p.id === profile?.id);

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* Live 3D Sky Archipelago Canvas (always mounted, never torn down!) */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* Subtle gradient scrim on landing page for WCAG AA readability */}
      {!room && page === 'menu' && (
        <div className="fixed inset-0 z-10 pointer-events-none bg-gradient-to-b from-slate-950/45 via-slate-950/20 to-slate-950/65" />
      )}

      {/* Toast Notifications */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div
            className={`rounded-xl px-4 py-2 text-xs font-semibold border shadow-lg ${
              toast.kind === 'error'
                ? 'bg-red-950/95 border-red-500/60 text-red-200'
                : toast.kind === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
                : 'bg-slate-900/95 border-sky-500/50 text-sky-200'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* LANDING PAGE */}
      {!room && page === 'menu' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 pointer-events-none">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-4 pointer-events-auto">
            <BedwarsLogo compact />
            <div className="flex items-center gap-3">
              {profile ? (
                <>
                  <button
                    onClick={() => setPage('profile')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-white transition-colors"
                  >
                    <User className="w-3.5 h-3.5 text-sky-400" />
                    <span>{profile.username}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-amber-400 font-mono tabular-nums">{profile.coins}</span>
                  </button>
                  <button
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900/80 hover:bg-red-500/20 border border-slate-700/80 hover:border-red-500/50 text-xs font-semibold text-slate-200 hover:text-red-200 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    LOGOUT
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setPage('auth')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-600 text-xs font-bold text-white transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-sky-400" />
                  LOGIN
                </button>
              )}
            </div>
          </header>

          {/* Center Hero Anchor */}
          <main className="flex flex-col items-center text-center pointer-events-auto my-auto">
            <BedwarsLogo />

            <button
              onClick={() => navigateProtected('lobby')}
              className="mt-8 inline-flex items-center gap-3 px-12 py-4 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-display font-bold text-2xl tracking-wider shadow-[0_12px_36px_rgba(14,165,233,0.45)] transition-all"
            >
              <Play className="w-6 h-6 fill-current" />
              PLAY
            </button>

            <nav className="mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              <button
                onClick={() => navigateProtected('profile')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-xs font-display font-bold tracking-wider text-white transition-colors"
              >
                <User className="w-4 h-4 text-sky-400" />
                PROFILE
              </button>
              <button
                onClick={() => navigateProtected('shop')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-xs font-display font-bold tracking-wider text-white transition-colors"
              >
                <ShoppingBag className="w-4 h-4 text-amber-400" />
                SHOP
              </button>
              <button
                onClick={() => setPage('leaderboard')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-xs font-display font-bold tracking-wider text-white transition-colors"
              >
                <Trophy className="w-4 h-4 text-emerald-400" />
                LEADERBOARD
              </button>
              <button
                onClick={() => setPage('settings')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-xs font-display font-bold tracking-wider text-white transition-colors"
              >
                <Settings className="w-4 h-4 text-slate-300" />
                SETTINGS
              </button>
            </nav>
          </main>

          <footer className="text-center text-xs text-slate-200/80 pointer-events-none">
            4 jamoa · 8 o‘yinchi · Real-time 3D multiplayer
          </footer>
        </div>
      )}

      {/* AUTH SCREEN */}
      {page === 'auth' && !profile && (
        <AuthScreen
          onAuthenticated={handleAuthenticated}
          onCancel={() => setPage('menu')}
        />
      )}

      {/* LOBBY (Room Browser OR Active 3D Waiting Room) */}
      {profile && ((!room && page === 'lobby') || (room && (room.phase === 'lobby' || room.phase === 'countdown'))) && (
        <LobbyScreen
          room={room}
          roomsList={roomsList}
          localUserId={profile.id}
          onQuickJoin={() => sendWs({ type: 'quick_join' })}
          onCreateRoom={() => sendWs({ type: 'create_room' })}
          onJoinRoom={(id) => sendWs({ type: 'join_room', roomId: id })}
          onRefreshRooms={() => sendWs({ type: 'list_rooms' })}
          onToggleReady={(ready) => sendWs({ type: 'set_ready', ready })}
          onSwitchTeam={(team) => sendWs({ type: 'switch_team', team })}
          onStartNow={() => sendWs({ type: 'start_now' })}
          onAddBot={() => sendWs({ type: 'add_bot' })}
          onFillBots={() => sendWs({ type: 'fill_bots' })}
          onRemoveBot={(botId) => sendWs({ type: 'remove_bot', botId })}
          onLeaveRoom={() => {
            sendWs({ type: 'leave_room' });
            setPage('lobby');
          }}
          onSendChat={(text) => sendWs({ type: 'chat', text })}
          onBackToMenu={() => setPage('menu')}
        />
      )}

      {/* ACTIVE GAME HUD */}
      {profile && room && room.phase === 'playing' && (
        <>
          <GameHud
            room={room}
            localUserId={profile.id}
            activeSlot={activeSlot}
            breakProgress={breakProgress}
            crouching={crouching}
            pointerLocked={pointerLocked}
            showFps={settings.showFps}
            fps={fps}
            onSelectSlot={(idx, itemId) => {
              setActiveSlot(idx);
              engineRef.current?.setActiveHotbarItem(itemId);
            }}
            onOpenShop={() => {
              engineRef.current?.exitPointerLock();
              setShopOpen(true);
            }}
            onRestartMatch={() => {
              setShopOpen(false);
              sendWs({ type: 'restart_match' });
            }}
            onLeaveRoom={() => {
              engineRef.current?.exitPointerLock();
              setShopOpen(false);
              sendWs({ type: 'leave_room' });
              setPage('lobby');
            }}
            onRequestLock={() => engineRef.current?.requestPointerLock()}
            onTouchMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
            onTouchCrouch={(c) => engineRef.current?.setTouchCrouch(c)}
            onTouchJump={() => engineRef.current?.triggerJump()}
            onTouchAttack={() => engineRef.current?.triggerPrimaryAction()}
            onTouchPlace={() => engineRef.current?.triggerSecondaryAction()}
          />
          {shopOpen && meInRoom && (
            <ItemShopModal
              inventory={meInRoom.inventory}
              onBuy={(itemId) => sendWs({ type: 'shop_buy', itemId })}
              onClose={() => setShopOpen(false)}
            />
          )}
        </>
      )}

      {/* MATCH END OVERLAY */}
      {profile && room && room.phase === 'ended' && (
        <MatchEndOverlay
          room={room}
          localUserId={profile.id}
          onRestartRoom={() => sendWs({ type: 'restart_match' })}
          onPlayAgain={() => {
            sendWs({ type: 'quick_join' });
            setPage('lobby');
          }}
          onMainMenu={() => {
            sendWs({ type: 'leave_room' });
            setRoom(null);
            setPage('menu');
          }}
        />
      )}

      {/* PROFILE */}
      {page === 'profile' && profile && token && (
        <ProfileView
          profile={profile}
          token={token}
          onProfileUpdated={setProfile}
          onBack={() => setPage('menu')}
        />
      )}

      {/* COSMETICS SHOP */}
      {page === 'shop' && profile && token && (
        <CosmeticsShopView
          profile={profile}
          token={token}
          onProfileUpdated={setProfile}
          onBack={() => setPage('menu')}
        />
      )}

      {/* LEADERBOARD */}
      {page === 'leaderboard' && <LeaderboardView onBack={() => setPage('menu')} />}

      {/* SETTINGS */}
      {page === 'settings' && (
        <SettingsView
          settings={settings}
          onChange={setSettings}
          onBack={() => setPage('menu')}
        />
      )}
    </div>
  );
}
