import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, admins } from '../db/schema.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
export const OWNER_ADMIN_EMAIL = 'kakashisensai.456@gmail.com';

export function getJwtSecret(): string {
  return process.env.JWT_SECRET || EPHEMERAL_SECRET;
}

export interface AuthUser {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export function signAppJwt(user: { id: number; email: string; role: string }): string {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    getJwtSecret(),
    { expiresIn: '24h' }
  );
}

export async function upsertFirebaseUser(
  uid: string,
  email: string,
  name?: string
): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const isOwnerAdmin = normalizedEmail === OWNER_ADMIN_EMAIL;
  const displayName = name?.trim() || normalizedEmail.split('@')[0];

  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingByEmail.length > 0) {
    const existing = existingByEmail[0];
    const targetRole = isOwnerAdmin ? 'admin' : existing.role;
    const updated = await db
      .update(users)
      .set({
        uid,
        fullName: existing.fullName || displayName,
        role: targetRole,
      })
      .where(eq(users.id, existing.id))
      .returning();

    if (targetRole === 'admin') {
      await db
        .insert(admins)
        .values({ userId: existing.id, department: 'System Operations', permissionsLevel: 'SUPER_ADMIN' })
        .onConflictDoNothing();
    }

    return {
      id: updated[0].id,
      uid: updated[0].uid,
      email: updated[0].email,
      fullName: updated[0].fullName,
      phone: updated[0].phone || '',
      role: updated[0].role,
      isActive: updated[0].isActive,
    };
  }

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      fullName: displayName,
      role: isOwnerAdmin ? 'admin' : 'user',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { uid },
    })
    .returning();

  const row = inserted[0];
  if (row.role === 'admin') {
    await db
      .insert(admins)
      .values({ userId: row.id, department: 'System Operations', permissionsLevel: 'SUPER_ADMIN' })
      .onConflictDoNothing();
  }

  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone || '',
    role: row.role,
    isActive: row.isActive,
  };
}

export async function resolveAuthUserFromHeader(authHeader?: string): Promise<AuthUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  // Try App JWT first if it matches HS256 format from our server
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { userId: number; email: string };
    if (decoded?.userId) {
      const rows = await db.select().from(users).where(eq(users.id, decoded.userId)).limit(1);
      if (rows.length === 0) return null;
      const u = rows[0];
      return {
        id: u.id,
        uid: u.uid,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone || '',
        role: u.role,
        isActive: u.isActive,
      };
    }
  } catch {
    // Fall through to Firebase ID Token verification
  }

  try {
    const decodedFirebase = await adminAuth.verifyIdToken(token);
    if (!decodedFirebase.email) return null;
    return await upsertFirebaseUser(
      decodedFirebase.uid,
      decodedFirebase.email,
      decodedFirebase.name
    );
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = await resolveAuthUserFromHeader(req.headers.authorization);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'Account is deactivated. Contact support.' });
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const user = await resolveAuthUserFromHeader(req.headers.authorization);
    if (user && user.isActive) {
      req.authUser = user;
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
};
