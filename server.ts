import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { and, desc, eq, gte, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  admins,
  bookingPassengers,
  bookings,
  cancellations,
  coaches,
  fareRules,
  feedback,
  notifications,
  passengers,
  payments,
  seatLocks,
  seats,
  stations,
  trainRoutes,
  trainSchedules,
  trains,
  users,
} from './src/db/schema.ts';
import { ensureDatabaseSeeded, generateSeatsForCoach } from './src/db/seed.ts';
import { calculateAuthoritativeFare } from './src/lib/fare.ts';
import {
  AuthRequest,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signAppJwt,
} from './src/middleware/auth.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: false,
  })
);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = [
        process.env.APP_URL,
        'http://localhost:3000',
        'http://127.0.0.1:3000',
      ].filter(Boolean);
      if (
        allowed.some((u) => origin.startsWith(u!)) ||
        origin.endsWith('.run.app')
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

const bookingLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking requests. Please wait a moment.' },
});

const findTrainLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many Find My Train requests. Please try again shortly.' },
});

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fencedMatch ? fencedMatch[1] : rawText).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Lazy seed guard on API requests
app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureDatabaseSeeded();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    res.status(503).json({ error: 'Database service is initializing. Please retry in a moment.' });
  }
});

// Helpers
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function generatePnr(): string {
  const randomDigits = crypto.randomInt(100000000, 999999999).toString();
  return `2${randomDigits}`;
}

function generateRef(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function dateLockKey(journeyDate: string): number {
  return parseInt(journeyDate.replace(/-/g, ''), 10) || 20260101;
}

function weekdayShort(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()] || 'Mon';
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

function calcSegmentDuration(dep: string, depDay: number, arr: string, arrDay: number): number {
  const start = (depDay - 1) * 1440 + parseTimeToMinutes(dep);
  const end = (arrDay - 1) * 1440 + parseTimeToMinutes(arr);
  return Math.max(30, end - start);
}

// ==========================================
// 1. HEALTH & AUTH ROUTES
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'RailVista Simulation API' });
});

app.post('/api/auth/register', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password, fullName, phone } = req.body || {};
    if (!email || !isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!fullName || String(fullName).trim().length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(String(password), salt);

    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        fullName: String(fullName).trim(),
        phone: String(phone || '').trim(),
        passwordHash,
        role: 'user',
        isActive: true,
      })
      .returning();

    await db.insert(notifications).values({
      userId: created.id,
      title: 'Welcome to RailVista Simulation',
      message: 'Your railway reservation simulation account is ready. Explore live schedules and interactive seat selection.',
      type: 'SYSTEM',
    });

    const token = signAppJwt({ id: created.id, email: created.email, role: created.role });
    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        phone: created.phone,
        role: created.role,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to register account.' });
  }
});

app.post('/api/auth/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    const user = rows[0];
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
    }

    const matches = await bcrypt.compare(String(password), user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAppJwt({ id: user.id, email: user.email, role: user.role });
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

app.post('/api/auth/session', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/forgot-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = req.body || {};
    if (!email || !isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

    if (rows.length === 0) {
      return res.json({
        message: 'If an account matches this email, a simulated reset verification code has been generated.',
      });
    }

    const resetCode = crypto.randomInt(100000, 999999).toString();
    const resetTokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await db
      .update(users)
      .set({ resetTokenHash, resetTokenExpiresAt: expiresAt })
      .where(eq(users.id, rows[0].id));

    res.json({
      message: 'Simulated password reset code generated (expires in 15 minutes).',
      simulatedResetCode: resetCode,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to initiate password reset.' });
  }
});

app.post('/api/auth/reset-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email, resetCode, newPassword } = req.body || {};
    if (!email || !resetCode || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Email, 6-digit code, and a new password (min 6 chars) are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const tokenHash = crypto.createHash('sha256').update(String(resetCode).trim()).digest('hex');

    const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (
      rows.length === 0 ||
      rows[0].resetTokenHash !== tokenHash ||
      !rows[0].resetTokenExpiresAt ||
      rows[0].resetTokenExpiresAt < new Date()
    ) {
      return res.status(400).json({ error: 'Invalid or expired reset verification code.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(String(newPassword), salt);

    await db
      .update(users)
      .set({ passwordHash, resetTokenHash: null, resetTokenExpiresAt: null })
      .where(eq(users.id, rows[0].id));

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (user.passwordHash) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required.' });
      }
      const valid = await bcrypt.compare(String(currentPassword), user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(String(newPassword), salt);
    await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));

    res.json({ message: 'Password changed successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Unable to update password.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [u] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    const userNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, u.id))
      .orderBy(desc(notifications.createdAt))
      .limit(15);

    let favoriteRoutes: unknown[] = [];
    let recentSearches: unknown[] = [];
    try {
      favoriteRoutes = JSON.parse(u.favoriteRoutes || '[]');
    } catch {
      favoriteRoutes = [];
    }
    try {
      recentSearches = JSON.parse(u.recentSearches || '[]');
    } catch {
      recentSearches = [];
    }

    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone || '',
        role: u.role,
        favoriteRoutes,
        recentSearches,
      },
      notifications: userNotifs,
    });
  } catch (err) {
    console.error('Get me error:', err);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { fullName, phone, favoriteRoutes, recentSearches } = req.body || {};
    const updates: Record<string, unknown> = {};
    if (typeof fullName === 'string' && fullName.trim().length >= 2) {
      updates.fullName = fullName.trim();
    }
    if (typeof phone === 'string') {
      updates.phone = phone.trim();
    }
    if (Array.isArray(favoriteRoutes)) {
      updates.favoriteRoutes = JSON.stringify(favoriteRoutes.slice(0, 10));
    }
    if (Array.isArray(recentSearches)) {
      updates.recentSearches = JSON.stringify(recentSearches.slice(0, 10));
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone || '',
        role: updated.role,
        favoriteRoutes: JSON.parse(updated.favoriteRoutes || '[]'),
        recentSearches: JSON.parse(updated.recentSearches || '[]'),
      },
    });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

app.get('/api/auth/admin-claim-status', async (_req: Request, res: Response) => {
  try {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const existingPasswordAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), sql`${users.passwordHash} IS NOT NULL`))
      .limit(1);

    res.json({
      hasAdminClaimed: existingPasswordAdmins.length > 0,
      requiresPasscode: envPasscode.length > 0,
    });
  } catch (err) {
    console.error('Admin claim status error:', err);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

app.post('/api/auth/claim-admin', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email, fullName, password, passcode } = req.body || {};
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    if (envPasscode.length > 0) {
      if (!passcode || String(passcode) !== envPasscode) {
        return res.status(403).json({ error: 'Invalid admin setup passcode.' });
      }
    } else {
      const existingPasswordAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), sql`${users.passwordHash} IS NOT NULL`))
        .limit(1);
      if (existingPasswordAdmins.length > 0) {
        return res.status(403).json({
          error: 'An admin account has already been claimed. Please sign in with your admin credentials or Google account.',
        });
      }
    }

    if (!email || !isValidEmail(String(email)) || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Valid email and password (min 6 chars) are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(String(password), salt);

    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    let adminUser;
    if (existing.length > 0) {
      const [updated] = await db
        .update(users)
        .set({
          role: 'admin',
          passwordHash,
          fullName: fullName?.trim() || existing[0].fullName,
          isActive: true,
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      adminUser = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          fullName: String(fullName || 'Railway Admin').trim(),
          passwordHash,
          role: 'admin',
          isActive: true,
        })
        .returning();
      adminUser = created;
    }

    await db
      .insert(admins)
      .values({ userId: adminUser.id, department: 'Operations Control', permissionsLevel: 'SUPER_ADMIN' })
      .onConflictDoNothing();

    const token = signAppJwt({ id: adminUser.id, email: adminUser.email, role: adminUser.role });
    res.status(201).json({
      token,
      user: {
        id: adminUser.id,
        email: adminUser.email,
        fullName: adminUser.fullName,
        phone: adminUser.phone || '',
        role: adminUser.role,
      },
    });
  } catch (err) {
    console.error('Claim admin error:', err);
    res.status(500).json({ error: 'Unable to claim admin account.' });
  }
});

// ==========================================
// 2. STATIONS, TRAINS & SEARCH ROUTES
// ==========================================

app.get('/api/stations', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim();
    const rows = q
      ? await db
          .select()
          .from(stations)
          .where(
            or(
              ilike(stations.code, `%${q}%`),
              ilike(stations.name, `%${q}%`),
              ilike(stations.city, `%${q}%`)
            )
          )
          .orderBy(stations.name)
      : await db.select().from(stations).orderBy(stations.name);
    res.json({ stations: rows });
  } catch (err) {
    console.error('Fetch stations error:', err);
    res.status(500).json({ error: 'Failed to load stations.' });
  }
});

app.get('/api/fare-rules', async (_req: Request, res: Response) => {
  try {
    const rules = await db.select().from(fareRules);
    res.json({ fareRules: rules });
  } catch (err) {
    console.error('Fetch fare rules error:', err);
    res.status(500).json({ error: 'Failed to load fare rules.' });
  }
});

app.get('/api/trains', async (_req: Request, res: Response) => {
  try {
    const allStations = await db.select().from(stations);
    const stMap = new Map(allStations.map((s) => [s.id, s]));
    const allTrains = await db.select().from(trains).orderBy(trains.trainNumber);
    const allCoaches = await db.select().from(coaches);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todaySchedules = await db
      .select()
      .from(trainSchedules)
      .where(eq(trainSchedules.journeyDate, todayStr));
    const schedMap = new Map(todaySchedules.map((s) => [s.trainId, s]));

    const result = allTrains.map((t) => {
      const tCoaches = allCoaches.filter((c) => c.trainId === t.id);
      const classes = Array.from(new Set(tCoaches.map((c) => c.travelClass)));
      const sched = schedMap.get(t.id);
      return {
        ...t,
        sourceStation: stMap.get(t.sourceStationId) || null,
        destinationStation: stMap.get(t.destinationStationId) || null,
        classes,
        liveStatus: sched
          ? {
              status: sched.status,
              delayMinutes: sched.delayMinutes,
              currentStationCode: sched.currentStationCode,
            }
          : { status: 'On Time', delayMinutes: 0, currentStationCode: stMap.get(t.sourceStationId)?.code || '' },
      };
    });

    res.json({ trains: result });
  } catch (err) {
    console.error('List trains error:', err);
    res.status(500).json({ error: 'Failed to load trains.' });
  }
});

app.get('/api/trains/search', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const fromCode = String(req.query.from || '').trim().toUpperCase();
    const toCode = String(req.query.to || '').trim().toUpperCase();
    const journeyDate = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
    const classFilter = String(req.query.class || 'ALL').trim().toUpperCase();
    const trainTypeFilter = String(req.query.type || 'ALL').trim();
    const passengerCount = Math.max(1, Math.min(6, parseInt(String(req.query.passengers || '1'), 10) || 1));

    if (!fromCode || !toCode) {
      return res.status(400).json({ error: 'Source and destination stations are required.' });
    }
    if (fromCode === toCode) {
      return res.status(400).json({ error: 'Source and destination stations cannot be the same.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
      return res.status(400).json({ error: 'Invalid journey date format (expected YYYY-MM-DD).' });
    }

    const [fromSt] = await db.select().from(stations).where(eq(stations.code, fromCode)).limit(1);
    const [toSt] = await db.select().from(stations).where(eq(stations.code, toCode)).limit(1);
    if (!fromSt || !toSt) {
      return res.status(404).json({ error: 'One or both selected stations were not found.' });
    }

    // Record recent search for authenticated users
    if (req.authUser) {
      try {
        const [u] = await db.select().from(users).where(eq(users.id, req.authUser.id)).limit(1);
        const existingRecent: { from: string; to: string; date: string }[] = JSON.parse(u.recentSearches || '[]');
        const nextRecent = [
          { from: fromCode, to: toCode, date: journeyDate },
          ...existingRecent.filter((r) => !(r.from === fromCode && r.to === toCode)),
        ].slice(0, 6);
        await db.update(users).set({ recentSearches: JSON.stringify(nextRecent) }).where(eq(users.id, u.id));
      } catch {
        // non-blocking
      }
    }

    // Clean expired seat locks first
    await db.delete(seatLocks).where(lt(seatLocks.expiresAt, new Date()));

    const allStations = await db.select().from(stations);
    const stMap = new Map(allStations.map((s) => [s.id, s]));
    const rules = await db.select().from(fareRules);
    const ruleMap = new Map(rules.map((r) => [r.travelClass, r]));

    const activeTrains = await db.select().from(trains).where(eq(trains.isActive, true));
    const allRoutes = await db.select().from(trainRoutes).orderBy(trainRoutes.stopOrder);
    const allCoaches = await db.select().from(coaches);
    const schedules = await db
      .select()
      .from(trainSchedules)
      .where(eq(trainSchedules.journeyDate, journeyDate));
    const schedMap = new Map(schedules.map((s) => [s.trainId, s]));

    // Booked seats & active locks for journeyDate
    const occupiedSeats = await db
      .select({
        trainId: bookingPassengers.trainId,
        seatId: bookingPassengers.seatId,
      })
      .from(bookingPassengers)
      .where(
        and(
          eq(bookingPassengers.journeyDate, journeyDate),
          inArray(bookingPassengers.passengerStatus, ['CNF', 'RAC']),
          sql`${bookingPassengers.seatId} IS NOT NULL`
        )
      );

    const activeLocks = await db
      .select({
        trainId: seatLocks.trainId,
        seatId: seatLocks.seatId,
      })
      .from(seatLocks)
      .where(and(eq(seatLocks.journeyDate, journeyDate), gte(seatLocks.expiresAt, new Date())));

    const allSeats = await db.select().from(seats);
    const seatsByCoach = new Map<number, number[]>();
    for (const s of allSeats) {
      const list = seatsByCoach.get(s.coachId) || [];
      list.push(s.id);
      seatsByCoach.set(s.coachId, list);
    }

    const dayShort = weekdayShort(journeyDate);
    const results = [];

    for (const t of activeTrains) {
      if (trainTypeFilter !== 'ALL' && t.trainType !== trainTypeFilter) continue;

      const tRoutes = allRoutes.filter((r) => r.trainId === t.id);
      const fromStop = tRoutes.find((r) => r.stationId === fromSt.id);
      const toStop = tRoutes.find((r) => r.stationId === toSt.id);
      if (!fromStop || !toStop || fromStop.stopOrder >= toStop.stopOrder) continue;

      const tCoaches = allCoaches.filter((c) => c.trainId === t.id);
      const occupiedSet = new Set([
        ...occupiedSeats.filter((o) => o.trainId === t.id && o.seatId).map((o) => o.seatId!),
        ...activeLocks.filter((l) => l.trainId === t.id).map((l) => l.seatId),
      ]);

      const segmentDistance = Math.max(50, toStop.distanceFromSourceKm - fromStop.distanceFromSourceKm);
      const segmentDuration = calcSegmentDuration(
        fromStop.departureTime,
        fromStop.dayNumber,
        toStop.arrivalTime,
        toStop.dayNumber
      );

      const classMap = new Map<string, { totalSeats: number; availableSeats: number }>();
      for (const c of tCoaches) {
        const cSeatIds = seatsByCoach.get(c.id) || [];
        const free = cSeatIds.filter((sid) => !occupiedSet.has(sid)).length;
        const prev = classMap.get(c.travelClass) || { totalSeats: 0, availableSeats: 0 };
        classMap.set(c.travelClass, {
          totalSeats: prev.totalSeats + cSeatIds.length,
          availableSeats: prev.availableSeats + free,
        });
      }

      if (classFilter !== 'ALL' && !classMap.has(classFilter)) continue;

      const isSuperfast = ['Rajdhani', 'Shatabdi', 'Vande Bharat', 'Superfast'].includes(t.trainType);
      const classAvailability = Array.from(classMap.entries()).map(([cls, counts]) => {
        const rule = ruleMap.get(cls);
        const fare = rule
          ? calculateAuthoritativeFare(rule, segmentDistance, passengerCount, isSuperfast)
          : null;
        return {
          travelClass: cls,
          className: rule?.className || cls,
          totalSeats: counts.totalSeats,
          availableSeats: counts.availableSeats,
          availabilityStatus:
            counts.availableSeats >= passengerCount
              ? `AVL ${counts.availableSeats}`
              : counts.availableSeats > 0
                ? `PARTIAL ${counts.availableSeats}`
                : 'RAC / WL',
          perPassengerFare: fare ? fare.perPassengerBase : 0,
          totalFare: fare ? fare.totalFare : 0,
        };
      });

      const sched = schedMap.get(t.id);
      const intermediateStops = tRoutes
        .filter((r) => r.stopOrder >= fromStop.stopOrder && r.stopOrder <= toStop.stopOrder)
        .map((r) => ({
          ...r,
          station: stMap.get(r.stationId)!,
        }));

      results.push({
        id: t.id,
        trainNumber: t.trainNumber,
        name: t.name,
        trainType: t.trainType,
        isDemoData: t.isDemoData,
        operatingDays: t.operatingDays,
        runsOnSelectedDate: t.operatingDays.includes(dayShort),
        fromStation: fromSt,
        toStation: toSt,
        departureTime: fromStop.departureTime,
        arrivalTime: toStop.arrivalTime,
        durationMinutes: segmentDuration,
        distanceKm: segmentDistance,
        intermediateStopsCount: Math.max(0, intermediateStops.length - 2),
        intermediateStops,
        classes: classAvailability,
        liveStatus: sched
          ? { status: sched.status, delayMinutes: sched.delayMinutes, currentStationCode: sched.currentStationCode }
          : { status: 'On Time', delayMinutes: 0, currentStationCode: fromSt.code },
      });
    }

    res.json({
      query: { from: fromSt, to: toSt, journeyDate, passengerCount },
      trains: results,
    });
  } catch (err) {
    console.error('Search trains error:', err);
    res.status(500).json({ error: 'Unable to search trains.' });
  }
});

app.get('/api/trains/:id', async (req: Request, res: Response) => {
  try {
    const trainId = parseInt(req.params.id, 10);
    if (!trainId) return res.status(400).json({ error: 'Invalid train ID.' });

    const [train] = await db.select().from(trains).where(eq(trains.id, trainId)).limit(1);
    if (!train) return res.status(404).json({ error: 'Train not found.' });

    const journeyDate = String(req.query.date || new Date().toISOString().slice(0, 10));
    const allStations = await db.select().from(stations);
    const stMap = new Map(allStations.map((s) => [s.id, s]));

    const routeRows = await db
      .select()
      .from(trainRoutes)
      .where(eq(trainRoutes.trainId, trainId))
      .orderBy(trainRoutes.stopOrder);

    const routeWithStations = routeRows.map((r) => ({
      ...r,
      station: stMap.get(r.stationId)!,
    }));

    const fromCode = String(req.query.from || '').toUpperCase();
    const toCode = String(req.query.to || '').toUpperCase();
    const fromStop = routeWithStations.find((r) => r.station.code === fromCode) || routeWithStations[0];
    const toStop =
      routeWithStations.find((r) => r.station.code === toCode) ||
      routeWithStations[routeWithStations.length - 1];

    const segmentDistance = Math.max(
      50,
      (toStop?.distanceFromSourceKm || train.distanceKm) - (fromStop?.distanceFromSourceKm || 0)
    );

    const coachRows = await db
      .select()
      .from(coaches)
      .where(eq(coaches.trainId, trainId))
      .orderBy(coaches.coachOrder);

    const rules = await db.select().from(fareRules);
    const ruleMap = new Map(rules.map((r) => [r.travelClass, r]));
    const isSuperfast = ['Rajdhani', 'Shatabdi', 'Vande Bharat', 'Superfast'].includes(train.trainType);

    const occupied = await db
      .select({ seatId: bookingPassengers.seatId })
      .from(bookingPassengers)
      .where(
        and(
          eq(bookingPassengers.trainId, trainId),
          eq(bookingPassengers.journeyDate, journeyDate),
          inArray(bookingPassengers.passengerStatus, ['CNF', 'RAC']),
          sql`${bookingPassengers.seatId} IS NOT NULL`
        )
      );
    const occupiedSet = new Set(occupied.map((o) => o.seatId!));

    const allTrainSeats = await db
      .select()
      .from(seats)
      .where(
        coachRows.length > 0
          ? inArray(
              seats.coachId,
              coachRows.map((c) => c.id)
            )
          : sql`false`
      );

    const classSummary = new Map<string, { totalSeats: number; availableSeats: number; coaches: string[] }>();
    for (const c of coachRows) {
      const cSeats = allTrainSeats.filter((s) => s.coachId === c.id);
      const avail = cSeats.filter((s) => !occupiedSet.has(s.id)).length;
      const cur = classSummary.get(c.travelClass) || { totalSeats: 0, availableSeats: 0, coaches: [] };
      cur.totalSeats += cSeats.length;
      cur.availableSeats += avail;
      cur.coaches.push(c.coachCode);
      classSummary.set(c.travelClass, cur);
    }

    const faresByClass = Array.from(classSummary.entries()).map(([cls, info]) => {
      const rule = ruleMap.get(cls);
      return {
        travelClass: cls,
        className: rule?.className || cls,
        coaches: info.coaches,
        totalSeats: info.totalSeats,
        availableSeats: info.availableSeats,
        breakdown: rule ? calculateAuthoritativeFare(rule, segmentDistance, 1, isSuperfast) : null,
      };
    });

    const [sched] = await db
      .select()
      .from(trainSchedules)
      .where(and(eq(trainSchedules.trainId, trainId), eq(trainSchedules.journeyDate, journeyDate)))
      .limit(1);

    res.json({
      train: {
        ...train,
        sourceStation: stMap.get(train.sourceStationId),
        destinationStation: stMap.get(train.destinationStationId),
      },
      route: routeWithStations,
      coaches: coachRows,
      faresByClass,
      segmentDistance,
      liveStatus: sched || {
        status: 'On Time',
        delayMinutes: 0,
        currentStationCode: routeWithStations[0]?.station.code || '',
      },
    });
  } catch (err) {
    console.error('Get train details error:', err);
    res.status(500).json({ error: 'Failed to load train details.' });
  }
});

// ==========================================
// 3. SEAT LAYOUT & LOCKING ROUTES
// ==========================================

app.get('/api/trains/:id/seats', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const trainId = parseInt(req.params.id, 10);
    if (!Number.isInteger(trainId) || trainId <= 0) {
      return res.status(400).json({ error: 'Invalid train ID.' });
    }
    const journeyDate = String(req.query.date || new Date().toISOString().slice(0, 10));
    const travelClass = String(req.query.class || '').toUpperCase();

    await db.delete(seatLocks).where(lt(seatLocks.expiresAt, new Date()));

    const coachConditions = [eq(coaches.trainId, trainId)];
    if (travelClass) {
      coachConditions.push(eq(coaches.travelClass, travelClass));
    }

    const coachList = await db
      .select()
      .from(coaches)
      .where(and(...coachConditions))
      .orderBy(coaches.coachOrder);

    if (coachList.length === 0) {
      return res.json({ coaches: [] });
    }

    const seatList = await db
      .select()
      .from(seats)
      .where(
        inArray(
          seats.coachId,
          coachList.map((c) => c.id)
        )
      )
      .orderBy(seats.seatNumber);

    const bookedRows = await db
      .select({ seatId: bookingPassengers.seatId })
      .from(bookingPassengers)
      .where(
        and(
          eq(bookingPassengers.trainId, trainId),
          eq(bookingPassengers.journeyDate, journeyDate),
          inArray(bookingPassengers.passengerStatus, ['CNF', 'RAC']),
          sql`${bookingPassengers.seatId} IS NOT NULL`
        )
      );
    const bookedSet = new Set(bookedRows.map((b) => b.seatId!));

    const lockRows = await db
      .select()
      .from(seatLocks)
      .where(and(eq(seatLocks.trainId, trainId), eq(seatLocks.journeyDate, journeyDate), gte(seatLocks.expiresAt, new Date())));
    const lockMap = new Map(lockRows.map((l) => [l.seatId, l]));

    const payload = coachList.map((c) => ({
      ...c,
      seats: seatList
        .filter((s) => s.coachId === c.id)
        .map((s) => {
          const lock = lockMap.get(s.id);
          let status: 'AVAILABLE' | 'BOOKED' | 'LOCKED' = 'AVAILABLE';
          let lockedByMe = false;
          if (bookedSet.has(s.id)) {
            status = 'BOOKED';
          } else if (lock) {
            status = 'LOCKED';
            lockedByMe = Boolean(req.authUser && lock.userId === req.authUser.id);
          }
          return {
            ...s,
            status,
            lockedByMe,
            lockExpiresAt: lock ? lock.expiresAt : null,
          };
        }),
    }));

    res.json({ coaches: payload });
  } catch (err) {
    console.error('Get seats error:', err);
    res.status(500).json({ error: 'Unable to fetch coach seat layout.' });
  }
});

app.post('/api/seats/lock', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { trainId, journeyDate, seatIds } = req.body || {};
    if (!trainId || !journeyDate || !Array.isArray(seatIds) || seatIds.length === 0 || seatIds.length > 6) {
      return res.status(400).json({ error: 'Select between 1 and 6 seats to lock.' });
    }

    const numericSeatIds = seatIds.map((id: unknown) => Number(id)).filter((n: number) => Number.isInteger(n) && n > 0);
    if (numericSeatIds.length !== seatIds.length) {
      return res.status(400).json({ error: 'Invalid seat IDs provided.' });
    }

    const lockToken = generateRef('LOCK');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${Number(trainId)}, ${dateLockKey(String(journeyDate))})`);
      await tx.delete(seatLocks).where(lt(seatLocks.expiresAt, new Date()));

      // Clear previous locks held by this user for this train+date
      await tx
        .delete(seatLocks)
        .where(
          and(
            eq(seatLocks.trainId, Number(trainId)),
            eq(seatLocks.journeyDate, String(journeyDate)),
            eq(seatLocks.userId, req.authUser!.id)
          )
        );

      const alreadyBooked = await tx
        .select({ seatId: bookingPassengers.seatId })
        .from(bookingPassengers)
        .where(
          and(
            eq(bookingPassengers.trainId, Number(trainId)),
            eq(bookingPassengers.journeyDate, String(journeyDate)),
            inArray(bookingPassengers.passengerStatus, ['CNF', 'RAC']),
            inArray(bookingPassengers.seatId, numericSeatIds)
          )
        );
      if (alreadyBooked.length > 0) {
        throw new Error('CONFLICT:One or more selected seats have already been booked.');
      }

      const lockedByOthers = await tx
        .select({ seatId: seatLocks.seatId })
        .from(seatLocks)
        .where(
          and(
            eq(seatLocks.trainId, Number(trainId)),
            eq(seatLocks.journeyDate, String(journeyDate)),
            inArray(seatLocks.seatId, numericSeatIds),
            ne(seatLocks.userId, req.authUser!.id),
            gte(seatLocks.expiresAt, new Date())
          )
        );
      if (lockedByOthers.length > 0) {
        throw new Error('CONFLICT:One or more selected seats are temporarily reserved by another user.');
      }

      await tx.insert(seatLocks).values(
        numericSeatIds.map((seatId: number) => ({
          trainId: Number(trainId),
          journeyDate: String(journeyDate),
          seatId,
          userId: req.authUser!.id,
          lockToken,
          expiresAt,
        }))
      );
    });

    res.json({ lockToken, expiresAt, seatIds: numericSeatIds });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to lock seats.';
    if (msg.startsWith('CONFLICT:')) {
      return res.status(409).json({ error: msg.replace('CONFLICT:', '') });
    }
    console.error('Seat lock error:', err);
    res.status(500).json({ error: 'Unable to temporarily lock selected seats.' });
  }
});

app.post('/api/seats/unlock', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { trainId, journeyDate } = req.body || {};
    if (!trainId || !journeyDate) {
      return res.status(400).json({ error: 'trainId and journeyDate are required.' });
    }
    await db
      .delete(seatLocks)
      .where(
        and(
          eq(seatLocks.trainId, Number(trainId)),
          eq(seatLocks.journeyDate, String(journeyDate)),
          eq(seatLocks.userId, req.authUser!.id)
        )
      );
    res.json({ released: true });
  } catch (err) {
    console.error('Unlock error:', err);
    res.status(500).json({ error: 'Failed to release seat locks.' });
  }
});

// ==========================================
// 4. FARE CALCULATION & BOOKINGS
// ==========================================

app.post('/api/fare/calculate', async (req: Request, res: Response) => {
  try {
    const { trainId, sourceCode, destCode, travelClass, passengerCount } = req.body || {};
    const [train] = await db.select().from(trains).where(eq(trains.id, Number(trainId))).limit(1);
    if (!train) return res.status(404).json({ error: 'Train not found.' });

    const [rule] = await db
      .select()
      .from(fareRules)
      .where(eq(fareRules.travelClass, String(travelClass || '').toUpperCase()))
      .limit(1);
    if (!rule) return res.status(404).json({ error: 'Travel class fare rule not found.' });

    const routeRows = await db.select().from(trainRoutes).where(eq(trainRoutes.trainId, train.id));
    const stRows = await db.select().from(stations);
    const stById = new Map(stRows.map((s) => [s.id, s]));

    const srcStop = routeRows.find((r) => stById.get(r.stationId)?.code === String(sourceCode || '').toUpperCase());
    const dstStop = routeRows.find((r) => stById.get(r.stationId)?.code === String(destCode || '').toUpperCase());

    const distanceKm =
      srcStop && dstStop && dstStop.stopOrder > srcStop.stopOrder
        ? Math.max(50, dstStop.distanceFromSourceKm - srcStop.distanceFromSourceKm)
        : train.distanceKm;

    const isSuperfast = ['Rajdhani', 'Shatabdi', 'Vande Bharat', 'Superfast'].includes(train.trainType);
    const breakdown = calculateAuthoritativeFare(
      rule,
      distanceKm,
      Number(passengerCount || 1),
      isSuperfast
    );

    res.json({ breakdown, rule });
  } catch (err) {
    console.error('Calculate fare error:', err);
    res.status(500).json({ error: 'Unable to calculate fare.' });
  }
});

app.post('/api/bookings', requireAuth, bookingLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const {
      trainId,
      sourceCode,
      destCode,
      journeyDate,
      travelClass,
      passengers: passengerInputs,
      selectedSeatIds = [],
      bookingMode = 'SEAT', // 'SEAT' | 'RAC' | 'WL'
      paymentMethod = 'UPI',
      simulateFailure = false,
      contactEmail,
      contactPhone,
    } = req.body || {};

    if (!trainId || !sourceCode || !destCode || !journeyDate || !travelClass) {
      return res.status(400).json({ error: 'Missing required journey details.' });
    }
    if (!Array.isArray(passengerInputs) || passengerInputs.length === 0 || passengerInputs.length > 6) {
      return res.status(400).json({ error: 'Provide between 1 and 6 passengers.' });
    }

    for (const p of passengerInputs) {
      if (!p.fullName || String(p.fullName).trim().length < 2) {
        return res.status(400).json({ error: 'Each passenger must have a valid full name.' });
      }
      const ageNum = Number(p.age);
      if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
        return res.status(400).json({ error: 'Each passenger age must be between 1 and 120.' });
      }
      if (!['Male', 'Female', 'Other'].includes(String(p.gender))) {
        return res.status(400).json({ error: 'Invalid passenger gender selection.' });
      }
    }

    const emailToUse = String(contactEmail || req.authUser!.email).trim();
    const phoneToUse = String(contactPhone || req.authUser!.phone || '9876543210').trim();
    if (!isValidEmail(emailToUse)) {
      return res.status(400).json({ error: 'Please provide a valid contact email.' });
    }

    const validMethods = ['UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING', 'DEMO_WALLET'];
    if (!validMethods.includes(String(paymentMethod))) {
      return res.status(400).json({ error: 'Invalid simulated payment method.' });
    }

    const [train] = await db.select().from(trains).where(eq(trains.id, Number(trainId))).limit(1);
    if (!train) return res.status(404).json({ error: 'Selected train not found.' });

    const [srcSt] = await db
      .select()
      .from(stations)
      .where(eq(stations.code, String(sourceCode).toUpperCase()))
      .limit(1);
    const [dstSt] = await db
      .select()
      .from(stations)
      .where(eq(stations.code, String(destCode).toUpperCase()))
      .limit(1);
    if (!srcSt || !dstSt || srcSt.id === dstSt.id) {
      return res.status(400).json({ error: 'Invalid source or destination station.' });
    }

    const routeRows = await db.select().from(trainRoutes).where(eq(trainRoutes.trainId, train.id));
    const srcStop = routeRows.find((r) => r.stationId === srcSt.id);
    const dstStop = routeRows.find((r) => r.stationId === dstSt.id);
    if (!srcStop || !dstStop || srcStop.stopOrder >= dstStop.stopOrder) {
      return res.status(400).json({ error: 'Selected train does not serve this station sequence.' });
    }

    const [rule] = await db
      .select()
      .from(fareRules)
      .where(eq(fareRules.travelClass, String(travelClass).toUpperCase()))
      .limit(1);
    if (!rule) return res.status(400).json({ error: 'Invalid travel class.' });

    const segmentDistance = Math.max(50, dstStop.distanceFromSourceKm - srcStop.distanceFromSourceKm);
    const isSuperfast = ['Rajdhani', 'Shatabdi', 'Vande Bharat', 'Superfast'].includes(train.trainType);
    const fare = calculateAuthoritativeFare(rule, segmentDistance, passengerInputs.length, isSuperfast);

    // Handle simulated payment failure cleanly
    if (simulateFailure) {
      const failedTxnId = generateRef('TXN-FAIL');
      return res.status(402).json({
        error: 'Simulated payment gateway declined the transaction (demo test mode). No seats were booked.',
        paymentStatus: 'FAILED',
        transactionId: failedTxnId,
        amount: fare.totalFare,
      });
    }

    const createdBooking = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${train.id}, ${dateLockKey(String(journeyDate))})`
      );
      await tx.delete(seatLocks).where(lt(seatLocks.expiresAt, new Date()));

      // Ensure train schedule row exists
      let [schedule] = await tx
        .select()
        .from(trainSchedules)
        .where(and(eq(trainSchedules.trainId, train.id), eq(trainSchedules.journeyDate, String(journeyDate))))
        .limit(1);

      if (!schedule) {
        [schedule] = await tx
          .insert(trainSchedules)
          .values({
            trainId: train.id,
            journeyDate: String(journeyDate),
            status: 'On Time',
            delayMinutes: 0,
            currentStationCode: srcSt.code,
          })
          .returning();
      }

      const coachRows = await tx
        .select()
        .from(coaches)
        .where(and(eq(coaches.trainId, train.id), eq(coaches.travelClass, rule.travelClass)))
        .orderBy(coaches.coachOrder);

      const coachMap = new Map(coachRows.map((c) => [c.id, c]));
      const validSeatRows =
        coachRows.length > 0
          ? await tx
              .select()
              .from(seats)
              .where(inArray(seats.coachId, coachRows.map((c) => c.id)))
              .orderBy(seats.seatNumber)
          : [];
      const validSeatMap = new Map(validSeatRows.map((s) => [s.id, s]));

      const bookedRows = await tx
        .select({ seatId: bookingPassengers.seatId })
        .from(bookingPassengers)
        .where(
          and(
            eq(bookingPassengers.trainId, train.id),
            eq(bookingPassengers.journeyDate, String(journeyDate)),
            inArray(bookingPassengers.passengerStatus, ['CNF', 'RAC']),
            sql`${bookingPassengers.seatId} IS NOT NULL`
          )
        );
      const bookedSet = new Set(bookedRows.map((b) => b.seatId!));

      const otherLocks = await tx
        .select({ seatId: seatLocks.seatId })
        .from(seatLocks)
        .where(
          and(
            eq(seatLocks.trainId, train.id),
            eq(seatLocks.journeyDate, String(journeyDate)),
            ne(seatLocks.userId, req.authUser!.id),
            gte(seatLocks.expiresAt, new Date())
          )
        );
      const lockedSet = new Set(otherLocks.map((l) => l.seatId));

      let assignedSeats: { seatId: number | null; coachCode: string; seatNumber: number | null; berthType: string; status: string; waitlistPos: number | null }[] = [];
      let overallBookingStatus = 'CONFIRMED';

      if (bookingMode === 'RAC') {
        overallBookingStatus = 'RAC';
        const existingRac = await tx
          .select({ id: bookingPassengers.id })
          .from(bookingPassengers)
          .where(
            and(
              eq(bookingPassengers.trainId, train.id),
              eq(bookingPassengers.journeyDate, String(journeyDate)),
              eq(bookingPassengers.passengerStatus, 'RAC')
            )
          );
        assignedSeats = passengerInputs.map((_, idx) => ({
          seatId: null,
          coachCode: coachRows[0]?.coachCode || 'S1',
          seatNumber: null,
          berthType: 'SL',
          status: 'RAC',
          waitlistPos: existingRac.length + idx + 1,
        }));
      } else if (bookingMode === 'WL') {
        overallBookingStatus = 'WL';
        const existingWl = await tx
          .select({ id: bookingPassengers.id })
          .from(bookingPassengers)
          .where(
            and(
              eq(bookingPassengers.trainId, train.id),
              eq(bookingPassengers.journeyDate, String(journeyDate)),
              eq(bookingPassengers.passengerStatus, 'WL')
            )
          );
        assignedSeats = passengerInputs.map((_, idx) => ({
          seatId: null,
          coachCode: '',
          seatNumber: null,
          berthType: '',
          status: 'WL',
          waitlistPos: existingWl.length + idx + 1,
        }));
      } else {
        // Explicit seat selection or auto-assignment from available seats
        const requestedIds = (selectedSeatIds as number[]).map(Number).filter((n) => Number.isInteger(n) && n > 0);
        if (requestedIds.length > 0) {
          if (requestedIds.length !== passengerInputs.length) {
            throw new Error('BAD_REQUEST:Selected seat count must match passenger count.');
          }
          for (const sid of requestedIds) {
            const seatRow = validSeatMap.get(sid);
            if (!seatRow) {
              throw new Error('BAD_REQUEST:Selected seat does not belong to this train and class.');
            }
            if (bookedSet.has(sid) || lockedSet.has(sid)) {
              throw new Error('CONFLICT:One or more selected seats were just reserved. Please pick different seats.');
            }
            const coachRow = coachMap.get(seatRow.coachId)!;
            assignedSeats.push({
              seatId: seatRow.id,
              coachCode: coachRow.coachCode,
              seatNumber: seatRow.seatNumber,
              berthType: seatRow.berthType,
              status: 'CNF',
              waitlistPos: null,
            });
          }
        } else {
          const freeSeats = validSeatRows.filter((s) => !bookedSet.has(s.id) && !lockedSet.has(s.id));
          if (freeSeats.length >= passengerInputs.length) {
            for (let i = 0; i < passengerInputs.length; i++) {
              const s = freeSeats[i];
              const c = coachMap.get(s.coachId)!;
              assignedSeats.push({
                seatId: s.id,
                coachCode: c.coachCode,
                seatNumber: s.seatNumber,
                berthType: s.berthType,
                status: 'CNF',
                waitlistPos: null,
              });
            }
          } else {
            overallBookingStatus = 'WL';
            assignedSeats = passengerInputs.map((_, idx) => ({
              seatId: null,
              coachCode: '',
              seatNumber: null,
              berthType: '',
              status: 'WL',
              waitlistPos: idx + 1,
            }));
          }
        }
      }

      const pnr = generatePnr();
      const [booking] = await tx
        .insert(bookings)
        .values({
          pnr,
          userId: req.authUser!.id,
          trainId: train.id,
          scheduleId: schedule.id,
          sourceStationId: srcSt.id,
          destinationStationId: dstSt.id,
          journeyDate: String(journeyDate),
          travelClass: rule.travelClass,
          bookingStatus: overallBookingStatus,
          baseFare: fare.baseFare,
          distanceFare: fare.distanceFare,
          classCharge: fare.classCharge,
          reservationCharge: fare.reservationCharge,
          taxAmount: fare.taxAmount,
          convenienceFee: fare.convenienceFee,
          totalFare: fare.totalFare,
          contactEmail: emailToUse,
          contactPhone: phoneToUse,
        })
        .returning();

      const bpRows = await tx
        .insert(bookingPassengers)
        .values(
          passengerInputs.map((p: { fullName: string; age: number; gender: string; berthPreference?: string }, idx: number) => {
            const seatAssign = assignedSeats[idx];
            return {
              bookingId: booking.id,
              trainId: train.id,
              journeyDate: String(journeyDate),
              fullName: String(p.fullName).trim(),
              age: Number(p.age),
              gender: String(p.gender),
              berthPreference: String(p.berthPreference || 'No Preference'),
              coachCode: seatAssign.coachCode,
              seatId: seatAssign.seatId,
              seatNumber: seatAssign.seatNumber,
              berthType: seatAssign.berthType,
              passengerStatus: seatAssign.status,
              waitlistPosition: seatAssign.waitlistPos,
            };
          })
        )
        .returning();

      const transactionId = generateRef('TXN');
      const [payment] = await tx
        .insert(payments)
        .values({
          bookingId: booking.id,
          userId: req.authUser!.id,
          transactionId,
          paymentMethod: String(paymentMethod),
          amount: fare.totalFare,
          status: 'SUCCESS',
          gatewayReference: generateRef('SIM-GW'),
          isSimulated: true,
        })
        .returning();

      // Clear user's locks for this train+date
      await tx
        .delete(seatLocks)
        .where(
          and(
            eq(seatLocks.trainId, train.id),
            eq(seatLocks.journeyDate, String(journeyDate)),
            eq(seatLocks.userId, req.authUser!.id)
          )
        );

      await tx.insert(notifications).values({
        userId: req.authUser!.id,
        title: `Booking ${overallBookingStatus}: PNR ${pnr}`,
        message: `Simulated reservation on ${train.trainNumber} ${train.name} (${srcSt.code} → ${dstSt.code}) for ${journeyDate} is ${overallBookingStatus}.`,
        type: 'BOOKING',
      });

      return { booking, passengers: bpRows, payment };
    });

    res.status(201).json({
      ...createdBooking,
      train,
      sourceStation: srcSt,
      destinationStation: dstSt,
      departureTime: srcStop.departureTime,
      arrivalTime: dstStop.arrivalTime,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to complete booking.';
    if (msg.startsWith('CONFLICT:')) {
      return res.status(409).json({ error: msg.replace('CONFLICT:', '') });
    }
    if (msg.startsWith('BAD_REQUEST:')) {
      return res.status(400).json({ error: msg.replace('BAD_REQUEST:', '') });
    }
    console.error('Create booking error:', err);
    res.status(500).json({ error: 'Booking transaction failed. Please try again.' });
  }
});

// ==========================================
// 5. PNR LOOKUP, MY BOOKINGS & CANCELLATION
// ==========================================

async function hydrateBookingRecord(bookingRow: typeof bookings.$inferSelect) {
  const [train] = await db.select().from(trains).where(eq(trains.id, bookingRow.trainId)).limit(1);
  const [srcSt] = await db.select().from(stations).where(eq(stations.id, bookingRow.sourceStationId)).limit(1);
  const [dstSt] = await db.select().from(stations).where(eq(stations.id, bookingRow.destinationStationId)).limit(1);
  const routeRows = await db.select().from(trainRoutes).where(eq(trainRoutes.trainId, bookingRow.trainId));
  const srcStop = routeRows.find((r) => r.stationId === bookingRow.sourceStationId);
  const dstStop = routeRows.find((r) => r.stationId === bookingRow.destinationStationId);

  const paxRows = await db
    .select()
    .from(bookingPassengers)
    .where(eq(bookingPassengers.bookingId, bookingRow.id));

  const payRows = await db
    .select()
    .from(payments)
    .where(eq(payments.bookingId, bookingRow.id))
    .orderBy(desc(payments.createdAt));

  const cancelRows = await db
    .select()
    .from(cancellations)
    .where(eq(cancellations.bookingId, bookingRow.id))
    .limit(1);

  return {
    ...bookingRow,
    train,
    sourceStation: srcSt,
    destinationStation: dstSt,
    departureTime: srcStop?.departureTime || train?.departureTime || '',
    arrivalTime: dstStop?.arrivalTime || train?.arrivalTime || '',
    passengers: paxRows,
    payment: payRows[0] || null,
    cancellation: cancelRows[0] || null,
  };
}

app.get('/api/pnr/:pnr', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const pnr = String(req.params.pnr || '').trim();
    if (!/^\d{10}$/.test(pnr)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit numeric PNR number.' });
    }

    const rows = await db.select().from(bookings).where(eq(bookings.pnr, pnr)).limit(1);
    if (rows.length === 0) {
      return res.status(404).json({ error: `No simulated reservation found for PNR ${pnr}.` });
    }

    const hydrated = await hydrateBookingRecord(rows[0]);
    const isOwnerOrAdmin =
      req.authUser && (req.authUser.id === rows[0].userId || req.authUser.role === 'admin');

    res.json({
      booking: {
        ...hydrated,
        contactEmail: isOwnerOrAdmin ? hydrated.contactEmail : 'Protected',
        contactPhone: isOwnerOrAdmin ? hydrated.contactPhone : 'Protected',
        canManage: Boolean(isOwnerOrAdmin),
      },
    });
  } catch (err) {
    console.error('PNR lookup error:', err);
    res.status(500).json({ error: 'Unable to fetch PNR status.' });
  }
});

app.get('/api/bookings/my', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.userId, req.authUser!.id))
      .orderBy(desc(bookings.createdAt));

    const hydrated = await Promise.all(userBookings.map((b) => hydrateBookingRecord(b)));
    const todayStr = new Date().toISOString().slice(0, 10);

    const summary = {
      total: hydrated.length,
      upcoming: hydrated.filter((b) => b.bookingStatus !== 'CANCELLED' && b.journeyDate >= todayStr).length,
      completed: hydrated.filter((b) => b.bookingStatus !== 'CANCELLED' && b.journeyDate < todayStr).length,
      cancelled: hydrated.filter((b) => b.bookingStatus === 'CANCELLED').length,
    };

    res.json({ bookings: hydrated, summary });
  } catch (err) {
    console.error('My bookings error:', err);
    res.status(500).json({ error: 'Failed to load your bookings.' });
  }
});

app.post('/api/bookings/:id/cancel', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const bookingId = parseInt(req.params.id, 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: 'Invalid booking ID.' });
    }
    const reason = String(req.body?.reason || 'Change in travel plans').trim();

    const [existing] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });

    if (existing.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to cancel this booking.' });
    }
    if (existing.bookingStatus === 'CANCELLED') {
      return res.status(400).json({ error: 'This booking has already been cancelled.' });
    }

    const [rule] = await db
      .select()
      .from(fareRules)
      .where(eq(fareRules.travelClass, existing.travelClass))
      .limit(1);
    const feePct = rule?.cancellationFeePercent ?? 15;
    const cancellationCharge = Math.round(existing.totalFare * (feePct / 100) * 100) / 100;
    const refundAmount = Math.max(0, Math.round((existing.totalFare - cancellationCharge) * 100) / 100);
    const cancellationRef = generateRef('CAN');

    const result = await db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({ bookingStatus: 'CANCELLED' })
        .where(eq(bookings.id, bookingId));

      await tx
        .update(bookingPassengers)
        .set({ passengerStatus: 'CAN', seatId: null })
        .where(eq(bookingPassengers.bookingId, bookingId));

      await tx
        .update(payments)
        .set({ status: 'REFUNDED' })
        .where(eq(payments.bookingId, bookingId));

      const [cancelRecord] = await tx
        .insert(cancellations)
        .values({
          bookingId,
          userId: existing.userId,
          cancellationRef,
          reason,
          originalAmount: existing.totalFare,
          cancellationCharge,
          refundAmount,
          refundStatus: 'PROCESSED',
        })
        .returning();

      await tx.insert(notifications).values({
        userId: existing.userId,
        title: `Ticket Cancelled: PNR ${existing.pnr}`,
        message: `Ref ${cancellationRef}. Simulated refund of ₹${refundAmount.toFixed(2)} processed after ₹${cancellationCharge.toFixed(2)} cancellation fee.`,
        type: 'CANCELLATION',
      });

      return cancelRecord;
    });

    res.json({ cancellation: result });
  } catch (err) {
    console.error('Cancel booking error:', err);
    res.status(500).json({ error: 'Unable to process ticket cancellation.' });
  }
});

// ==========================================
// 6. SAVED PASSENGERS, NOTIFICATIONS & FEEDBACK
// ==========================================

app.get('/api/passengers', requireAuth, async (req: AuthRequest, res: Response) => {
  const rows = await db.select().from(passengers).where(eq(passengers.userId, req.authUser!.id));
  res.json({ passengers: rows });
});

app.post('/api/passengers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { fullName, age, gender, berthPreference, seatPreference, contactPhone, contactEmail } = req.body || {};
    if (!fullName || !age || !gender) {
      return res.status(400).json({ error: 'Name, age, and gender are required.' });
    }
    const [created] = await db
      .insert(passengers)
      .values({
        userId: req.authUser!.id,
        fullName: String(fullName).trim(),
        age: Number(age),
        gender: String(gender),
        berthPreference: String(berthPreference || 'No Preference'),
        seatPreference: String(seatPreference || 'Any'),
        contactPhone: String(contactPhone || ''),
        contactEmail: String(contactEmail || ''),
      })
      .returning();
    res.status(201).json({ passenger: created });
  } catch (err) {
    console.error('Save passenger error:', err);
    res.status(500).json({ error: 'Unable to save passenger.' });
  }
});

app.delete('/api/passengers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const paxId = parseInt(req.params.id, 10);
  if (!Number.isInteger(paxId) || paxId <= 0) {
    return res.status(400).json({ error: 'Invalid passenger ID.' });
  }
  await db
    .delete(passengers)
    .where(and(eq(passengers.id, paxId), eq(passengers.userId, req.authUser!.id)));
  res.json({ deleted: true });
});

app.post('/api/notifications/read', requireAuth, async (req: AuthRequest, res: Response) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.userId, req.authUser!.id));
  res.json({ ok: true });
});

app.post('/api/feedback', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { name, email, subject, rating, message } = req.body || {};
    if (!name || !email || !isValidEmail(String(email)) || !subject || !message) {
      return res.status(400).json({ error: 'All feedback fields and a valid email are required.' });
    }
    const [created] = await db
      .insert(feedback)
      .values({
        userId: req.authUser?.id || null,
        name: String(name).trim(),
        email: String(email).trim(),
        subject: String(subject).trim(),
        rating: Math.max(1, Math.min(5, Number(rating || 5))),
        message: String(message).trim(),
      })
      .returning();
    res.status(201).json({ feedback: created });
  } catch (err) {
    console.error('Feedback error:', err);
    res.status(500).json({ error: 'Unable to submit feedback.' });
  }
});

// ==========================================
// 7. ADMIN DASHBOARD ROUTES
// ==========================================

app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const allUsers = await db.select().from(users);
    const allTrains = await db.select().from(trains);
    const allBookings = await db.select().from(bookings);
    const allPayments = await db.select().from(payments);
    const allStations = await db.select().from(stations);
    const stMap = new Map(allStations.map((s) => [s.id, s]));

    const confirmedBookings = allBookings.filter((b) => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'RAC');
    const cancelledBookings = allBookings.filter((b) => b.bookingStatus === 'CANCELLED');
    const simulatedRevenue = allPayments
      .filter((p) => p.status === 'SUCCESS')
      .reduce((acc, p) => acc + p.amount, 0);

    // Daily stats (last 7 days)
    const dailyMap = new Map<string, { bookings: number; revenue: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), { bookings: 0, revenue: 0 });
    }
    for (const b of allBookings) {
      const key = new Date(b.createdAt).toISOString().slice(0, 10);
      if (dailyMap.has(key)) {
        const entry = dailyMap.get(key)!;
        entry.bookings += 1;
        if (b.bookingStatus !== 'CANCELLED') entry.revenue += b.totalFare;
      }
    }

    // Popular routes
    const routeCounts = new Map<string, number>();
    for (const b of allBookings) {
      const src = stMap.get(b.sourceStationId)?.code || 'SRC';
      const dst = stMap.get(b.destinationStationId)?.code || 'DST';
      const key = `${src} → ${dst}`;
      routeCounts.set(key, (routeCounts.get(key) || 0) + 1);
    }
    const popularRoutes = Array.from(routeCounts.entries())
      .map(([route, count]) => ({ route, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Class distribution
    const classCounts = new Map<string, number>();
    for (const b of allBookings) {
      classCounts.set(b.travelClass, (classCounts.get(b.travelClass) || 0) + 1);
    }

    res.json({
      kpis: {
        totalUsers: allUsers.length,
        totalTrains: allTrains.length,
        totalBookings: allBookings.length,
        confirmedTickets: confirmedBookings.length,
        cancelledTickets: cancelledBookings.length,
        simulatedRevenue: Math.round(simulatedRevenue * 100) / 100,
      },
      dailyStats: Array.from(dailyMap.entries()).map(([date, val]) => ({ date, ...val })),
      popularRoutes,
      classDistribution: Array.from(classCounts.entries()).map(([travelClass, count]) => ({ travelClass, count })),
    });
  } catch (err) {
    console.error('Admin analytics error:', err);
    res.status(500).json({ error: 'Unable to load admin analytics.' });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt));
  res.json({ users: rows });
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const { fullName, phone, role, isActive } = req.body || {};
    const updates: Record<string, unknown> = {};
    if (typeof fullName === 'string' && fullName.trim()) updates.fullName = fullName.trim();
    if (typeof phone === 'string') updates.phone = phone.trim();
    if (role === 'user' || role === 'admin') updates.role = role;
    if (typeof isActive === 'boolean') updates.isActive = isActive;

    const [updated] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    res.json({ user: updated });
  } catch (err) {
    console.error('Admin user update error:', err);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

app.post('/api/admin/stations', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, city, state, zone, platforms } = req.body || {};
    if (!code || !name || !city || !state) {
      return res.status(400).json({ error: 'Code, name, city, and state are required.' });
    }
    const [created] = await db
      .insert(stations)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        city: String(city).trim(),
        state: String(state).trim(),
        zone: String(zone || 'NR').trim().toUpperCase(),
        platforms: Number(platforms || 4),
      })
      .returning();
    res.status(201).json({ station: created });
  } catch (err) {
    console.error('Add station error:', err);
    res.status(409).json({ error: 'Station code already exists or invalid fields.' });
  }
});

app.put('/api/admin/stations/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid station ID.' });
    }
    const { name, city, state, zone, platforms } = req.body || {};
    const [updated] = await db
      .update(stations)
      .set({
        name: String(name).trim(),
        city: String(city).trim(),
        state: String(state).trim(),
        zone: String(zone || 'NR').trim().toUpperCase(),
        platforms: Number(platforms || 4),
      })
      .where(eq(stations.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Station not found.' });
    res.json({ station: updated });
  } catch (err) {
    console.error('Update station error:', err);
    res.status(500).json({ error: 'Unable to update station.' });
  }
});

app.delete('/api/admin/stations/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid station ID.' });
    }
    await db.delete(stations).where(eq(stations.id, id));
    res.json({ deleted: true });
  } catch {
    res.status(409).json({ error: 'Cannot delete station currently referenced by active trains or bookings.' });
  }
});

app.post('/api/admin/trains', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const {
      trainNumber,
      name,
      trainType,
      sourceStationId,
      destinationStationId,
      departureTime,
      arrivalTime,
      durationMinutes,
      distanceKm,
      operatingDays,
      stops = [],
      coaches: coachSpecs = [
        { coachCode: 'A1', travelClass: '2A', totalSeats: 24 },
        { coachCode: 'B1', travelClass: '3A', totalSeats: 32 },
        { coachCode: 'S1', travelClass: 'SL', totalSeats: 40 },
      ],
    } = req.body || {};

    if (!trainNumber || !name || !sourceStationId || !destinationStationId || Number(sourceStationId) === Number(destinationStationId)) {
      return res.status(400).json({ error: 'Valid train number, name, and distinct stations are required.' });
    }

    const createdTrain = await db.transaction(async (tx) => {
      const [train] = await tx
        .insert(trains)
        .values({
          trainNumber: String(trainNumber).trim(),
          name: String(name).trim(),
          trainType: String(trainType || 'Express'),
          sourceStationId: Number(sourceStationId),
          destinationStationId: Number(destinationStationId),
          departureTime: String(departureTime || '08:00'),
          arrivalTime: String(arrivalTime || '18:00'),
          durationMinutes: Number(durationMinutes || 600),
          distanceKm: Number(distanceKm || 500),
          operatingDays: String(operatingDays || 'Mon,Tue,Wed,Thu,Fri,Sat,Sun'),
          isActive: true,
          isDemoData: true,
        })
        .returning();

      const routeStops =
        Array.isArray(stops) && stops.length >= 2
          ? stops
          : [
              {
                stationId: Number(sourceStationId),
                stopOrder: 1,
                arrivalTime: String(departureTime || '08:00'),
                departureTime: String(departureTime || '08:00'),
                haltMinutes: 0,
                distanceFromSourceKm: 0,
                platformNumber: '1',
                dayNumber: 1,
              },
              {
                stationId: Number(destinationStationId),
                stopOrder: 2,
                arrivalTime: String(arrivalTime || '18:00'),
                departureTime: String(arrivalTime || '18:00'),
                haltMinutes: 0,
                distanceFromSourceKm: Number(distanceKm || 500),
                platformNumber: '1',
                dayNumber: 1,
              },
            ];

      await tx.insert(trainRoutes).values(
        routeStops.map((st: Record<string, unknown>, idx: number) => ({
          trainId: train.id,
          stationId: Number(st.stationId),
          stopOrder: idx + 1,
          arrivalTime: String(st.arrivalTime || departureTime || '08:00'),
          departureTime: String(st.departureTime || arrivalTime || '08:00'),
          haltMinutes: Number(st.haltMinutes || 0),
          distanceFromSourceKm: Number(st.distanceFromSourceKm || 0),
          platformNumber: String(st.platformNumber || '1'),
          dayNumber: Number(st.dayNumber || 1),
        }))
      );

      for (let i = 0; i < coachSpecs.length; i++) {
        const spec = coachSpecs[i];
        const [c] = await tx
          .insert(coaches)
          .values({
            trainId: train.id,
            coachCode: String(spec.coachCode).toUpperCase(),
            travelClass: String(spec.travelClass).toUpperCase(),
            totalSeats: Number(spec.totalSeats || 32),
            coachOrder: i + 1,
          })
          .returning();
        await tx.insert(seats).values(generateSeatsForCoach(c.id, c.travelClass, c.totalSeats));
      }

      return train;
    });

    res.status(201).json({ train: createdTrain });
  } catch (err) {
    console.error('Create train error:', err);
    res.status(409).json({ error: 'Train number already exists or invalid configuration.' });
  }
});

app.put('/api/admin/trains/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid train ID.' });
    }
    const { name, trainType, departureTime, arrivalTime, durationMinutes, distanceKm, operatingDays, isActive } = req.body || {};
    const updates: Record<string, unknown> = {};
    if (name) updates.name = String(name).trim();
    if (trainType) updates.trainType = String(trainType);
    if (departureTime) updates.departureTime = String(departureTime);
    if (arrivalTime) updates.arrivalTime = String(arrivalTime);
    if (durationMinutes) updates.durationMinutes = Number(durationMinutes);
    if (distanceKm) updates.distanceKm = Number(distanceKm);
    if (operatingDays) updates.operatingDays = String(operatingDays);
    if (typeof isActive === 'boolean') updates.isActive = isActive;

    const [updated] = await db.update(trains).set(updates).where(eq(trains.id, id)).returning();
    if (!updated) return res.status(404).json({ error: 'Train not found.' });
    res.json({ train: updated });
  } catch (err) {
    console.error('Update train error:', err);
    res.status(500).json({ error: 'Unable to update train.' });
  }
});

app.delete('/api/admin/trains/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid train ID.' });
    }
    await db.delete(trains).where(eq(trains.id, id));
    res.json({ deleted: true });
  } catch {
    res.status(409).json({ error: 'Cannot delete train with existing booking history. Deactivate it instead.' });
  }
});

app.patch('/api/admin/schedules', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { trainId, journeyDate, status, delayMinutes, currentStationCode } = req.body || {};
    if (!trainId || !journeyDate) {
      return res.status(400).json({ error: 'trainId and journeyDate are required.' });
    }
    const [upserted] = await db
      .insert(trainSchedules)
      .values({
        trainId: Number(trainId),
        journeyDate: String(journeyDate),
        status: String(status || 'On Time'),
        delayMinutes: Number(delayMinutes || 0),
        currentStationCode: String(currentStationCode || ''),
      })
      .onConflictDoUpdate({
        target: [trainSchedules.trainId, trainSchedules.journeyDate],
        set: {
          status: String(status || 'On Time'),
          delayMinutes: Number(delayMinutes || 0),
          currentStationCode: String(currentStationCode || ''),
        },
      })
      .returning();
    res.json({ schedule: upserted });
  } catch (err) {
    console.error('Update schedule error:', err);
    res.status(500).json({ error: 'Unable to update schedule.' });
  }
});

app.post('/api/admin/coaches', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { trainId, coachCode, travelClass, totalSeats } = req.body || {};
    if (!trainId || !coachCode || !travelClass || !totalSeats) {
      return res.status(400).json({ error: 'All coach fields are required.' });
    }
    const [created] = await db
      .insert(coaches)
      .values({
        trainId: Number(trainId),
        coachCode: String(coachCode).trim().toUpperCase(),
        travelClass: String(travelClass).trim().toUpperCase(),
        totalSeats: Math.max(8, Math.min(72, Number(totalSeats))),
        coachOrder: 10,
      })
      .returning();
    await db.insert(seats).values(generateSeatsForCoach(created.id, created.travelClass, created.totalSeats));
    res.status(201).json({ coach: created });
  } catch (err) {
    console.error('Add coach error:', err);
    res.status(409).json({ error: 'Coach code already exists on this train.' });
  }
});

app.get('/api/admin/bookings', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const pnrQuery = String(req.query.pnr || '').trim();
    const rows = pnrQuery
      ? await db.select().from(bookings).where(ilike(bookings.pnr, `%${pnrQuery}%`)).orderBy(desc(bookings.createdAt))
      : await db.select().from(bookings).orderBy(desc(bookings.createdAt)).limit(50);
    const hydrated = await Promise.all(rows.map((b) => hydrateBookingRecord(b)));
    res.json({ bookings: hydrated });
  } catch (err) {
    console.error('Admin bookings error:', err);
    res.status(500).json({ error: 'Failed to load bookings.' });
  }
});

app.put('/api/admin/fare-rules/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid fare rule ID.' });
    }
    const { baseFare, perKmRate, reservationCharge, superfastCharge, gstPercent, convenienceFee, cancellationFeePercent } = req.body || {};
    const [updated] = await db
      .update(fareRules)
      .set({
        baseFare: Number(baseFare),
        perKmRate: Number(perKmRate),
        reservationCharge: Number(reservationCharge),
        superfastCharge: Number(superfastCharge),
        gstPercent: Number(gstPercent),
        convenienceFee: Number(convenienceFee),
        cancellationFeePercent: Number(cancellationFeePercent),
        updatedAt: new Date(),
      })
      .where(eq(fareRules.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Fare rule not found.' });
    res.json({ fareRule: updated });
  } catch (err) {
    console.error('Update fare rule error:', err);
    res.status(500).json({ error: 'Unable to update fare rule.' });
  }
});

app.get('/api/admin/feedback', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  const rows = await db.select().from(feedback).orderBy(desc(feedback.createdAt));
  res.json({ feedback: rows });
});

app.patch('/api/admin/feedback/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid feedback ID.' });
  }
  const [updated] = await db
    .update(feedback)
    .set({ status: String(req.body?.status || 'REVIEWED') })
    .where(eq(feedback.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'Feedback entry not found.' });
  res.json({ feedback: updated });
});

// ==========================================
// 7B. FIND MY TRAIN (LIVE SCHEDULE & LOCATION)
// ==========================================

app.post('/api/find-my-train', findTrainLimiter, async (req: Request, res: Response) => {
  try {
    const rawQuery = String(req.body?.query || '').trim();
    const dayParam = String(req.body?.day || 'today').trim().toLowerCase();

    if (rawQuery.length < 2 || rawQuery.length > 80) {
      return res.status(400).json({ error: 'Please enter a valid train number or train name (2–80 characters).' });
    }

    const now = new Date();
    const targetDate = new Date(now);
    if (dayParam === 'yesterday') targetDate.setUTCDate(now.getUTCDate() - 1);
    else if (dayParam === 'tomorrow') targetDate.setUTCDate(now.getUTCDate() + 1);
    const journeyDate = /^\d{4}-\d{2}-\d{2}$/.test(dayParam)
      ? dayParam
      : targetDate.toISOString().slice(0, 10);

    // 1. Check PostgreSQL demonstration timetable for matching trains
    const matchedSimTrains = await db
      .select()
      .from(trains)
      .where(or(ilike(trains.trainNumber, `%${rawQuery}%`), ilike(trains.name, `%${rawQuery}%`)))
      .limit(5);

    const allStations = await db.select().from(stations);
    const stMap = new Map(allStations.map((s) => [s.id, s]));

    const simulationMatches = await Promise.all(
      matchedSimTrains.map(async (t) => {
        const stops = await db
          .select()
          .from(trainRoutes)
          .where(eq(trainRoutes.trainId, t.id))
          .orderBy(trainRoutes.stopOrder);
        const [sched] = await db
          .select()
          .from(trainSchedules)
          .where(and(eq(trainSchedules.trainId, t.id), eq(trainSchedules.journeyDate, journeyDate)))
          .limit(1);
        const trainCoaches = await db
          .select()
          .from(coaches)
          .where(eq(coaches.trainId, t.id))
          .orderBy(coaches.coachOrder);

        const currentCode = sched?.currentStationCode || stMap.get(t.sourceStationId)?.code || '';
        const currentOrder = stops.find((s) => s.stationId && stMap.get(s.stationId)?.code === currentCode)?.stopOrder ?? 1;

        return {
          id: t.id,
          trainNumber: t.trainNumber,
          name: t.name,
          trainType: t.trainType,
          source: stMap.get(t.sourceStationId)?.name || '',
          sourceCode: stMap.get(t.sourceStationId)?.code || '',
          destination: stMap.get(t.destinationStationId)?.name || '',
          destinationCode: stMap.get(t.destinationStationId)?.code || '',
          departureTime: t.departureTime,
          arrivalTime: t.arrivalTime,
          distanceKm: t.distanceKm,
          operatingDays: t.operatingDays,
          coachComposition: ['ENG', 'EOG', ...trainCoaches.map((c) => `${c.coachCode}(${c.travelClass})`), 'EOG'],
          liveStatus: sched
            ? {
                status: sched.status,
                delayMinutes: sched.delayMinutes,
                currentStationCode: currentCode,
              }
            : {
                status: 'On Time',
                delayMinutes: 0,
                currentStationCode: currentCode,
              },
          stops: stops.map((s) => {
            const st = stMap.get(s.stationId);
            return {
              stopNumber: s.stopOrder,
              stationCode: st?.code || '',
              stationName: st?.name || '',
              arrivalTime: s.arrivalTime,
              departureTime: s.departureTime,
              haltMinutes: s.haltMinutes > 0 ? `${s.haltMinutes}m` : 'Origin/End',
              distanceKm: `${s.distanceFromSourceKm} km`,
              day: `Day ${s.dayNumber}`,
              platform: `PF ${s.platformNumber}`,
              status:
                s.stopOrder < currentOrder
                  ? 'departed'
                  : s.stopOrder === currentOrder
                    ? 'current'
                    : 'upcoming',
            };
          }),
        };
      })
    );

    // 2. Build safe external official & live-tracking portal links (including whereismytrain.org.in)
    const digitsMatch = rawQuery.match(/\b(\d{4,5})\b/);
    const trainDigits = digitsMatch ? digitsMatch[1] : '';
    const portalLinks = [
      {
        label: trainDigits ? `WhereIsMyTrain.org.in (${trainDigits})` : 'WhereIsMyTrain.org.in Live Tracker',
        url: trainDigits
          ? `https://whereismytrain.org.in/?trainNo=${trainDigits}`
          : 'https://whereismytrain.org.in/#track',
        description: 'Open directly on WhereIsMyTrain.org.in for live running status',
      },
      {
        label: 'NTES Official Live Train Status',
        url: 'https://enquiry.indianrail.gov.in/mntes/',
        description: 'Official Indian Railways National Train Enquiry System',
      },
      {
        label: trainDigits ? `Where Is Train ${trainDigits} (RailYatri)` : 'Live Train Running Map (RailYatri)',
        url: trainDigits
          ? `https://www.railyatri.in/live-train-status/${trainDigits}`
          : 'https://www.railyatri.in/live-train-status',
        description: 'Public live train running location & platform updates',
      },
      {
        label: trainDigits ? `Train ${trainDigits} Schedule (ConfirmTkt)` : 'Train Running Status (ConfirmTkt)',
        url: trainDigits
          ? `https://www.confirmtkt.com/train-running-status/${trainDigits}`
          : 'https://www.confirmtkt.com/train-running-status',
        description: 'Real-world timetable, halts, and live running status',
      },
    ];

    // 3. Real-time grounded schedule & location lookup via Gemini Search Grounding
    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        query: rawQuery,
        journeyDate,
        simulationMatches,
        portalLinks,
        liveLookup: null,
        sources: [],
        liveError: 'Live web lookup requires GEMINI_API_KEY in Settings > Secrets. Showing matching demonstration schedules and official tracker links.',
      });
    }

    try {
      const prompt = `Look up the real-world railway schedule and latest live running status/location for train "${rawQuery}" for journey date ${journeyDate} (${dayParam}).
Return ONLY a JSON object inside a \`\`\`json code fence with these exact fields (use "Not available" or empty array if unknown, never invent unverified stops):
{
  "trainNumber": "string",
  "trainName": "string",
  "trainType": "string",
  "source": "string",
  "destination": "string",
  "runningDays": "string",
  "liveStatus": {
    "statusText": "string (e.g., Running On Time / Delayed by X min / Scheduled / Not started)",
    "currentLocation": "string (latest reported station or corridor position)",
    "lastUpdated": "string",
    "delayMinutes": 0,
    "nextStation": "string"
  },
  "stops": [
    {
      "stopNumber": 1,
      "stationCode": "string",
      "stationName": "string",
      "arrivalTime": "string",
      "departureTime": "string",
      "haltMinutes": "string",
      "distanceKm": "string",
      "day": "string",
      "platform": "string",
      "status": "departed | current | upcoming | unknown"
    }
  ],
  "summary": "2-sentence plain summary of schedule and current/expected location"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a railway timetable and live running status assistant. Use Google Search to find accurate public train schedules, intermediate stops, running days, and latest available running status/location for the requested train. Never fabricate coordinates or station stops.',
        },
      });

      const rawText = response.text || '';
      const parsed = extractJsonObject(rawText);

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: { title: string; uri: string }[] = [];
      const seenUris = new Set<string>();
      for (const ch of chunks) {
        const uri = ch?.web?.uri;
        const title = ch?.web?.title;
        if (uri && isSafeHttpUrl(uri) && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({ title: String(title || uri), uri });
        }
      }

      return res.json({
        query: rawQuery,
        journeyDate,
        simulationMatches,
        portalLinks,
        liveLookup: parsed,
        liveRawText: parsed ? null : rawText,
        sources,
        liveError: null,
      });
    } catch (aiErr: unknown) {
      console.error('Find My Train Gemini lookup error:', aiErr);
      const rawMsg = aiErr instanceof Error ? aiErr.message : 'Unable to reach live search lookup.';
      let friendlyMsg = 'Live web lookup is currently unavailable.';
      if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
        friendlyMsg =
          'Live web lookup quota reached for the attached API key (check Settings > Secrets). Use the official NTES, RailYatri, and ConfirmTkt live tracking links or the demonstration timetable below.';
      } else if (rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('403') || rawMsg.includes('400')) {
        friendlyMsg =
          'Live web lookup requires a valid Gemini API key in Settings > Secrets. Use the official live tracking links or the demonstration timetable below.';
      }
      return res.json({
        query: rawQuery,
        journeyDate,
        simulationMatches,
        portalLinks,
        liveLookup: null,
        sources: [],
        liveError: friendlyMsg,
      });
    }
  } catch (err) {
    console.error('Find My Train error:', err);
    res.status(500).json({ error: 'Unable to look up train schedule and location.' });
  }
});

app.get('/api/find-train/suggest', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim();
    const matchedTrains = q
      ? await db
          .select()
          .from(trains)
          .where(or(ilike(trains.trainNumber, `%${q}%`), ilike(trains.name, `%${q}%`)))
          .limit(8)
      : await db.select().from(trains).limit(8);

    const matchedStations = q
      ? await db
          .select()
          .from(stations)
          .where(
            or(
              ilike(stations.code, `%${q}%`),
              ilike(stations.name, `%${q}%`),
              ilike(stations.city, `%${q}%`)
            )
          )
          .limit(8)
      : await db.select().from(stations).limit(8);

    res.json({
      trains: matchedTrains.map((t) => ({
        id: t.id,
        trainNumber: t.trainNumber,
        name: t.name,
        trainType: t.trainType,
      })),
      stations: matchedStations.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        city: s.city,
      })),
    });
  } catch (err) {
    console.error('Suggest error:', err);
    res.status(500).json({ error: 'Failed to load suggestions.' });
  }
});

app.get('/api/find-train/between', async (req: Request, res: Response) => {
  try {
    const rawFrom = String(req.query.from || '').trim();
    const rawTo = String(req.query.to || '').trim();
    if (!rawFrom || !rawTo) {
      return res.status(400).json({ error: 'Both departure and destination station codes are required.' });
    }

    const allStations = await db.select().from(stations);
    const resolveSt = (input: string) => {
      const upper = input.toUpperCase();
      const lower = input.toLowerCase();
      return (
        allStations.find((s) => s.code === upper) ||
        allStations.find((s) => s.name.toLowerCase() === lower || s.city.toLowerCase() === lower) ||
        allStations.find((s) => s.name.toLowerCase().includes(lower) || s.city.toLowerCase().includes(lower))
      );
    };

    const fromSt = resolveSt(rawFrom);
    const toSt = resolveSt(rawTo);
    const fromCode = fromSt?.code || rawFrom.toUpperCase();
    const toCode = toSt?.code || rawTo.toUpperCase();

    if (fromCode === toCode) {
      return res.status(400).json({ error: 'Departure and destination stations must be different.' });
    }

    const externalBetweenUrl = `https://whereismytrain.org.in/?from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}`;
    if (!fromSt || !toSt) {
      return res.json({
        from: fromCode,
        to: toCode,
        trains: [],
        externalBetweenUrl,
      });
    }

    const allTrains = await db.select().from(trains).where(eq(trains.isActive, true));
    const allRoutes = await db.select().from(trainRoutes);
    const allCoaches = await db.select().from(coaches);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayScheds = await db
      .select()
      .from(trainSchedules)
      .where(eq(trainSchedules.journeyDate, todayStr));
    const schedMap = new Map(todayScheds.map((s) => [s.trainId, s]));

    const matches = [];
    for (const t of allTrains) {
      const tStops = allRoutes.filter((r) => r.trainId === t.id).sort((a, b) => a.stopOrder - b.stopOrder);
      const fromStop = tStops.find((s) => s.stationId === fromSt.id);
      const toStop = tStops.find((s) => s.stationId === toSt.id);
      if (!fromStop || !toStop || fromStop.stopOrder >= toStop.stopOrder) continue;

      const tCoaches = allCoaches.filter((c) => c.trainId === t.id);
      const sched = schedMap.get(t.id);
      matches.push({
        id: t.id,
        trainNumber: t.trainNumber,
        name: t.name,
        trainType: t.trainType,
        fromStation: { code: fromSt.code, name: fromSt.name },
        toStation: { code: toSt.code, name: toSt.name },
        departureTime: fromStop.departureTime,
        arrivalTime: toStop.arrivalTime,
        durationMinutes: calcSegmentDuration(fromStop.departureTime, fromStop.dayNumber, toStop.arrivalTime, toStop.dayNumber),
        distanceKm: Math.max(10, toStop.distanceFromSourceKm - fromStop.distanceFromSourceKm),
        operatingDays: t.operatingDays,
        classes: Array.from(new Set(tCoaches.map((c) => c.travelClass))),
        liveStatus: sched
          ? { status: sched.status, delayMinutes: sched.delayMinutes, currentStationCode: sched.currentStationCode }
          : { status: 'On Time', delayMinutes: 0, currentStationCode: fromSt.code },
      });
    }

    res.json({
      from: fromCode,
      to: toCode,
      fromName: fromSt.name,
      toName: toSt.name,
      trains: matches,
      externalBetweenUrl,
    });
  } catch (err) {
    console.error('Between stations error:', err);
    res.status(500).json({ error: 'Unable to find trains between stations.' });
  }
});

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

app.get('/api/find-train/nearby', async (req: Request, res: Response) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const limitParam = Math.min(16, Math.max(1, parseInt(String(req.query.limit || '6'), 10) || 6));

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    }

    const [allStations, activeTrains, allRoutes] = await Promise.all([
      db.select().from(stations),
      db.select().from(trains).where(eq(trains.isActive, true)),
      db.select().from(trainRoutes),
    ]);

    const trainMap = new Map(activeTrains.map((t) => [t.id, t]));
    const stMap = new Map(allStations.map((s) => [s.id, s]));

    const ranked = allStations
      .filter((s) => typeof s.latitude === 'number' && typeof s.longitude === 'number')
      .map((s) => {
        const distKm = haversineDistanceKm(lat, lng, s.latitude!, s.longitude!);
        const stopsAtStation = allRoutes.filter((r) => r.stationId === s.id && trainMap.has(r.trainId));
        const uniqueTrainIds = Array.from(new Set(stopsAtStation.map((r) => r.trainId)));
        const sampleTrains = uniqueTrainIds.slice(0, 3).map((tid) => {
          const tr = trainMap.get(tid)!;
          const stop = stopsAtStation.find((r) => r.trainId === tid)!;
          const dst = stMap.get(tr.destinationStationId);
          return {
            id: tr.id,
            trainNumber: tr.trainNumber,
            name: tr.name,
            departureTime: stop.departureTime,
            destinationCode: dst?.code || '',
          };
        });
        return {
          id: s.id,
          code: s.code,
          name: s.name,
          city: s.city,
          state: s.state,
          zone: s.zone,
          platforms: s.platforms,
          latitude: s.latitude,
          longitude: s.longitude,
          distanceKm: distKm,
          trainCount: uniqueTrainIds.length,
          sampleTrains,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limitParam);

    res.json({
      location: { lat, lng },
      nearestStations: ranked,
    });
  } catch (err) {
    console.error('Nearby stations error:', err);
    res.status(500).json({ error: 'Unable to find stations near your location.' });
  }
});

app.get('/api/find-train/station-board', async (req: Request, res: Response) => {
  try {
    const rawStation = String(req.query.station || '').trim();
    const roleFilter = String(req.query.role || 'ALL').trim().toUpperCase();

    if (!rawStation) {
      return res.status(400).json({ error: 'Please provide a station name, city, or code.' });
    }

    const allStations = await db.select().from(stations);
    const parenMatch = rawStation.match(/\(([A-Za-z]{2,5})\)/);
    const cleaned = parenMatch ? parenMatch[1] : rawStation;
    const upper = cleaned.toUpperCase();
    const lower = cleaned.toLowerCase();

    const targetStation =
      allStations.find((s) => s.code === upper) ||
      allStations.find((s) => s.name.toLowerCase() === lower || s.city.toLowerCase() === lower) ||
      allStations.find(
        (s) =>
          s.name.toLowerCase().includes(lower) ||
          s.city.toLowerCase().includes(lower) ||
          s.code.toLowerCase().includes(lower)
      );

    if (!targetStation) {
      return res.status(404).json({ error: `No railway station found matching "${rawStation}".` });
    }

    const [activeTrains, allRoutes, allCoaches, todayScheds] = await Promise.all([
      db.select().from(trains).where(eq(trains.isActive, true)),
      db.select().from(trainRoutes),
      db.select().from(coaches),
      db.select().from(trainSchedules).where(eq(trainSchedules.journeyDate, new Date().toISOString().slice(0, 10))),
    ]);

    const stMap = new Map(allStations.map((s) => [s.id, s]));
    const schedMap = new Map(todayScheds.map((s) => [s.trainId, s]));

    const boardEntries = [];
    for (const t of activeTrains) {
      const tStops = allRoutes
        .filter((r) => r.trainId === t.id)
        .sort((a, b) => a.stopOrder - b.stopOrder);
      const stopIndex = tStops.findIndex((r) => r.stationId === targetStation.id);
      if (stopIndex === -1) continue;

      const stop = tStops[stopIndex];
      const role: 'ORIGIN' | 'PASSING' | 'TERMINATING' =
        stopIndex === 0
          ? 'ORIGIN'
          : stopIndex === tStops.length - 1
            ? 'TERMINATING'
            : 'PASSING';

      if (roleFilter !== 'ALL' && role !== roleFilter) continue;

      const originSt = stMap.get(t.sourceStationId);
      const destSt = stMap.get(t.destinationStationId);
      const sched = schedMap.get(t.id);
      const tCoaches = allCoaches.filter((c) => c.trainId === t.id);

      boardEntries.push({
        id: t.id,
        trainNumber: t.trainNumber,
        name: t.name,
        trainType: t.trainType,
        role,
        origin: originSt ? { code: originSt.code, name: originSt.name, city: originSt.city } : null,
        finalDestination: destSt ? { code: destSt.code, name: destSt.name, city: destSt.city } : null,
        arrivalTime: stop.arrivalTime,
        departureTime: stop.departureTime,
        haltMinutes: stop.haltMinutes,
        platformNumber: stop.platformNumber,
        dayNumber: stop.dayNumber,
        operatingDays: t.operatingDays,
        classes: Array.from(new Set(tCoaches.map((c) => c.travelClass))),
        liveStatus: sched
          ? { status: sched.status, delayMinutes: sched.delayMinutes, currentStationCode: sched.currentStationCode }
          : { status: 'On Time', delayMinutes: 0, currentStationCode: originSt?.code || targetStation.code },
      });
    }

    boardEntries.sort((a, b) => {
      const timeA = a.role === 'TERMINATING' ? a.arrivalTime : a.departureTime;
      const timeB = b.role === 'TERMINATING' ? b.arrivalTime : b.departureTime;
      return timeA.localeCompare(timeB);
    });

    const externalLinks = [
      {
        label: `${targetStation.code} Live Station (WhereIsMyTrain)`,
        url: `https://whereismytrain.org.in/?station=${encodeURIComponent(targetStation.code)}`,
        description: 'Open real-world station arrivals & departures on WhereIsMyTrain',
      },
      {
        label: `${targetStation.name} Arrivals / Departures (ConfirmTkt)`,
        url: `https://www.confirmtkt.com/station/${encodeURIComponent(targetStation.code.toLowerCase())}`,
        description: 'Live platform updates and upcoming trains at this station',
      },
      {
        label: 'NTES Live Station Board',
        url: 'https://enquiry.indianrail.gov.in/mntes/',
        description: 'Official Indian Railways live station arrival & departure tracker',
      },
    ];

    res.json({
      station: targetStation,
      totalTrains: boardEntries.length,
      trains: boardEntries,
      externalLinks,
    });
  } catch (err) {
    console.error('Station board error:', err);
    res.status(500).json({ error: 'Unable to load trains for this station.' });
  }
});

// ==========================================
// 8. VITE / STATIC SERVING
// ==========================================

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RailVista server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
