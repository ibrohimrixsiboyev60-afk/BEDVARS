import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  createUserAccount,
  findUserByEmail,
  findUserByUsername,
  getLeaderboard,
  getUserMatchHistory,
  isSupabaseConfigured,
  purchaseCosmetic,
  toPublicProfile,
  updateUserPassword,
  updateUserProfile,
  verifyPassword,
} from './server/db.ts';
import { AuthedRequest, issueToken, requireAuth } from './server/auth.ts';
import { attachGameServer, getPublicRoomsList } from './server/gameServer.ts';
import { AVATAR_OPTIONS, COSMETIC_ITEMS } from './shared/catalog.ts';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Simple API health & backend mode info
  app.get('/api/status', (_req, res) => {
    res.json({
      ok: true,
      databaseMode: isSupabaseConfigured ? 'supabase' : 'persistent_local',
      supabaseConfigured: isSupabaseConfigured,
    });
  });

  // AUTH ROUTES
  app.post('/api/auth/register', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');

      if (!email || !email.includes('@') || email.length > 120) {
        res.status(400).json({ error: 'Yaroqli email manzilini kiriting.' });
        return;
      }
      if (!/^[a-zA-Z0-9_]{3,18}$/.test(username)) {
        res.status(400).json({
          error: 'Username 3–18 ta belgi (harf, raqam yoki _) bo‘lishi kerak.',
        });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
        return;
      }

      if (await findUserByEmail(email)) {
        res.status(409).json({ error: 'Bu email allaqachon ro‘yxatdan o‘tgan.' });
        return;
      }
      if (await findUserByUsername(username)) {
        res.status(409).json({ error: 'Bu username allaqachon band.' });
        return;
      }

      const profile = await createUserAccount({ email, username, password });
      const token = issueToken(profile.id);
      res.status(201).json({ token, profile });
    } catch {
      res.status(500).json({ error: 'Ro‘yxatdan o‘tishda xatolik yuz berdi.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const identifier = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!identifier || !password) {
        res.status(400).json({ error: 'Email/username va parolni kiriting.' });
        return;
      }

      const user =
        (await findUserByEmail(identifier)) || (await findUserByUsername(identifier));
      if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
        res.status(401).json({ error: 'Email yoki parol noto‘g‘ri.' });
        return;
      }

      const token = issueToken(user.id);
      res.json({ token, profile: toPublicProfile(user) });
    } catch {
      res.status(500).json({ error: 'Tizimga kirishda xatolik yuz berdi.' });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const newPassword = String(req.body?.newPassword || '');
      if (!email.includes('@') || newPassword.length < 6) {
        res.status(400).json({ error: 'Yaroqli email va kamida 6 belgili yangi parol kiriting.' });
        return;
      }
      const updated = await updateUserPassword(email, newPassword);
      if (!updated) {
        res.status(404).json({ error: 'Bu email bilan foydalanuvchi topilmadi.' });
        return;
      }
      res.json({ ok: true, message: 'Parol muvaffaqiyatli yangilandi.' });
    } catch {
      res.status(500).json({ error: 'Parolni tiklashda xatolik yuz berdi.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ profile: req.userProfile });
  });

  // PROFILE & STATS
  app.put('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const usernameRaw = req.body?.username;
      const avatarRaw = req.body?.avatar;
      const equippedSkin = req.body?.equippedSkin;
      const equippedEffect = req.body?.equippedEffect;
      const equippedAccessory = req.body?.equippedAccessory;

      const patch: Record<string, string> = {};
      if (typeof usernameRaw === 'string') {
        const u = usernameRaw.trim();
        if (!/^[a-zA-Z0-9_]{3,18}$/.test(u)) {
          res.status(400).json({ error: 'Username 3–18 ta belgi (harf, raqam yoki _) bo‘lishi kerak.' });
          return;
        }
        const existing = await findUserByUsername(u);
        if (existing && existing.id !== req.userId) {
          res.status(409).json({ error: 'Bu username band.' });
          return;
        }
        patch.username = u;
      }
      if (typeof avatarRaw === 'string' && AVATAR_OPTIONS.includes(avatarRaw)) {
        patch.avatar = avatarRaw;
      }
      if (typeof equippedSkin === 'string') patch.equippedSkin = equippedSkin;
      if (typeof equippedEffect === 'string') patch.equippedEffect = equippedEffect;
      if (typeof equippedAccessory === 'string') patch.equippedAccessory = equippedAccessory;

      const updated = await updateUserProfile(req.userId!, patch);
      if (!updated) {
        res.status(404).json({ error: 'Profil topilmadi.' });
        return;
      }
      res.json({ profile: updated });
    } catch {
      res.status(500).json({ error: 'Profilni yangilashda xatolik yuz berdi.' });
    }
  });

  app.get('/api/matches', requireAuth, async (req: AuthedRequest, res) => {
    const matches = await getUserMatchHistory(req.userId!);
    res.json({ matches });
  });

  // COSMETICS SHOP (Server-side Coin validation)
  app.get('/api/cosmetics', (_req, res) => {
    res.json({ items: COSMETIC_ITEMS });
  });

  app.post('/api/cosmetics/buy', requireAuth, async (req: AuthedRequest, res) => {
    const itemId = String(req.body?.itemId || '');
    const item = COSMETIC_ITEMS.find((c) => c.id === itemId);
    if (!item) {
      res.status(404).json({ error: 'Buyum topilmadi.' });
      return;
    }
    const result = await purchaseCosmetic(
      req.userId!,
      item.id,
      item.category,
      item.priceCoins,
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile });
  });

  // LEADERBOARD
  app.get('/api/leaderboard', async (req, res) => {
    const rawSort = String(req.query.sort || 'wins');
    const sortBy = (['wins', 'kills', 'level', 'coins'].includes(rawSort)
      ? rawSort
      : 'wins') as 'wins' | 'kills' | 'level' | 'coins';
    const entries = await getLeaderboard(sortBy);
    res.json({ entries });
  });

  // ROOMS
  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomsList() });
  });

  const httpServer = http.createServer(app);
  attachGameServer(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BEDWARS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
