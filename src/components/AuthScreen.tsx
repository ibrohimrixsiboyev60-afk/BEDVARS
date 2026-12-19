import React, { useState } from 'react';
import { BedwarsLogo } from './BedwarsLogo';
import type { PlayerProfile } from '../../shared/types';
import { ArrowLeft, KeyRound, Mail, User } from 'lucide-react';

interface AuthScreenProps {
  onAuthenticated: (token: string, profile: PlayerProfile) => void;
  onCancel?: () => void;
}

type AuthTab = 'login' | 'register' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated, onCancel }) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (tab === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Kirishda xatolik.');
        onAuthenticated(data.token, data.profile);
      } else if (tab === 'register') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, username, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Ro‘yxatdan o‘tishda xatolik.');
        onAuthenticated(data.token, data.profile);
      } else {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Parolni tiklashda xatolik.');
        setInfo(data.message || 'Parol yangilandi! Endi tizimga kiring.');
        setTab('login');
        setPassword('');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65">
      <div className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-slate-700/70 shadow-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <BedwarsLogo compact />
          {onCancel && (
            <button
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Ortga
            </button>
          )}
        </div>

        {/* Segmented Auth Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/80 mb-6">
          {(
            [
              { id: 'login', label: 'Kirish' },
              { id: 'register', label: 'Ro‘yxat' },
              { id: 'reset', label: 'Tiklash' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
                setInfo(null);
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {tab === 'login' ? 'Email yoki Username' : 'Email manzil'}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={tab === 'login' ? 'text' : 'email'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@bedwars.gg"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
              />
            </div>
          </div>

          {tab === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Username (o‘yin nomi)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={18}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="SkyWarrior"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {tab === 'reset' ? 'Yangi parol' : 'Parol'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-display font-bold tracking-wide text-sm transition-colors"
          >
            {loading
              ? 'Yuklanmoqda...'
              : tab === 'login'
              ? 'O‘YINGA KIRISH'
              : tab === 'register'
              ? 'AKKAUNT YARATISH'
              : 'PAROLNI YANGILASH'}
          </button>
        </form>

        <p className="mt-5 text-[11px] leading-relaxed text-slate-400 text-center">
          Har bir yangi o‘yinchi avtomatik unikal ID va boshlang‘ich <span className="text-amber-400 font-semibold">200 Coin</span> oladi.
        </p>
      </div>
    </div>
  );
};
