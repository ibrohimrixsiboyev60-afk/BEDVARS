import React, { useEffect, useState } from 'react';
import type { GameSettings } from '../../shared/types';
import { ArrowLeft, Database, Maximize, Volume2, VolumeX } from 'lucide-react';

interface SettingsViewProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onBack: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ settings, onChange, onBack }) => {
  const [supabaseConnected, setSupabaseConnected] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((d) => setSupabaseConnected(Boolean(d.supabaseConfigured)))
      .catch(() => setSupabaseConnected(false));
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bw-scroll rounded-2xl bg-slate-900/95 border border-slate-700 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
            SOZLAMALAR
          </h1>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Ortga
          </button>
        </div>

        <div className="space-y-5">
          {/* Audio Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => onChange({ ...settings, musicEnabled: !settings.musicEnabled })}
              className={`flex items-center justify-between px-4 py-3 rounded-xl border text-sm font-semibold transition-colors ${
                settings.musicEnabled
                  ? 'bg-sky-500/15 border-sky-500/50 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {settings.musicEnabled ? <Volume2 className="w-4 h-4 text-sky-400" /> : <VolumeX className="w-4 h-4" />}
                Musiqa
              </span>
              <span className="font-mono text-xs">{settings.musicEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              onClick={() => onChange({ ...settings, soundEnabled: !settings.soundEnabled })}
              className={`flex items-center justify-between px-4 py-3 rounded-xl border text-sm font-semibold transition-colors ${
                settings.soundEnabled
                  ? 'bg-sky-500/15 border-sky-500/50 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {settings.soundEnabled ? <Volume2 className="w-4 h-4 text-sky-400" /> : <VolumeX className="w-4 h-4" />}
                Ovoz effektlari
              </span>
              <span className="font-mono text-xs">{settings.soundEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {/* Sliders */}
          <div className="space-y-4 rounded-xl bg-slate-950/70 border border-slate-800 p-4">
            <label className="block">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Musiqa balandligi</span>
                <span className="font-mono tabular-nums text-sky-400">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) => onChange({ ...settings, musicVolume: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Ovoz balandligi</span>
                <span className="font-mono tabular-nums text-sky-400">{Math.round(settings.soundVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.soundVolume}
                onChange={(e) => onChange({ ...settings, soundVolume: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Sichqoncha sezgirligi</span>
                <span className="font-mono tabular-nums text-sky-400">{settings.sensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={settings.sensitivity}
                onChange={(e) => onChange({ ...settings, sensitivity: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
          </div>

          {/* Graphics & FPS */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-950/70 border border-slate-800 p-4">
            <div>
              <div className="text-xs text-slate-300 mb-2">Grafika sifati</div>
              <div className="flex gap-1.5">
                {(['low', 'medium', 'high'] as const).map((q) => (
                  <button
                    key={q}
                    onClick={() => onChange({ ...settings, quality: q })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                      settings.quality === q
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => onChange({ ...settings, showFps: !settings.showFps })}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold border ${
                  settings.showFps
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                FPS: {settings.showFps ? 'ON' : 'OFF'}
              </button>
              <button
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
              >
                <Maximize className="w-3.5 h-3.5" />
                Fullscreen
              </button>
            </div>
          </div>

          {/* Supabase Connection Guide */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 text-xs leading-relaxed text-slate-300">
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-white inline-flex items-center gap-1.5">
                <Database className="w-4 h-4 text-sky-400" />
                Baza va Supabase ulanishi
              </span>
              <span className="font-mono text-[11px] text-amber-400">
                {supabaseConnected ? 'Supabase ulangan' : 'Server JSON bazasi faol'}
              </span>
            </div>
            <p className="text-slate-400">
              Hozirgi vaqtda barcha foydalanuvchilar, coinlar, leaderboard va real-time multiplayer serverda saqlanmoqda. Agar o‘z Supabase loyihangizni ulamoqchi bo‘lsangiz:
            </p>
            <ol className="list-decimal list-inside mt-2 space-y-1 text-slate-300">
              <li>Supabase SQL Editor’da <code className="font-mono text-sky-300">supabase/schema.sql</code> faylini ishga tushiring.</li>
              <li>Server muhitiga <code className="font-mono text-sky-300">SUPABASE_URL</code> va <code className="font-mono text-sky-300">SUPABASE_SERVICE_ROLE_KEY</code> qo‘shing.</li>
              <li>Serverni qayta ishga tushiring — barcha natijalar va RLS himoyalangan profillar avtomatik Supabase’ga sinxronlanadi.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
