import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.ts';

export type Role = 'admin' | 'manager' | 'cashier' | 'technician';

export const ALL_PERMISSIONS = [
  'dashboard.view',
  'pos.use',
  'sales.view',
  'sales.cancel',
  'sales.discount',
  'inventory.view',
  'inventory.manage',
  'inventory.edit_cost',
  'inventory.adjust_stock',
  'spare_parts.view',
  'spare_parts.manage',
  'repairs.view',
  'repairs.manage',
  'repairs.consume_parts',
  'purchases.view',
  'purchases.manage',
  'customers.view',
  'customers.manage',
  'suppliers.view',
  'suppliers.manage',
  'debts.view',
  'debts.manage',
  'returns.manage',
  'warranties.view',
  'warranties.manage',
  'cash.manage',
  'expenses.view',
  'expenses.manage',
  'reports.view',
  'reports.profit',
  'users.manage',
  'settings.manage',
  'backup.manage',
  'data.reset',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLE_PRESETS: Record<Role, Permission[]> = {
  admin: [...ALL_PERMISSIONS],
  manager: ALL_PERMISSIONS.filter((p) => !['users.manage', 'data.reset'].includes(p)),
  cashier: [
    'dashboard.view',
    'pos.use',
    'sales.view',
    'sales.discount',
    'inventory.view',
    'spare_parts.view',
    'repairs.view',
    'customers.view',
    'customers.manage',
    'debts.view',
    'debts.manage',
    'returns.manage',
    'warranties.view',
    'cash.manage',
    'expenses.view',
  ],
  technician: [
    'dashboard.view',
    'inventory.view',
    'spare_parts.view',
    'spare_parts.manage',
    'repairs.view',
    'repairs.manage',
    'repairs.consume_parts',
    'warranties.view',
    'warranties.manage',
    'customers.view',
  ],
};

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  permissions: string[];
  active: number;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return { token, expiresAt: expires.toISOString() };
}

export function deleteSession(token: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getUserFromToken(token: string): AuthUser | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.role, u.permissions_json, u.active, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: number;
        username: string;
        full_name: string;
        role: Role;
        permissions_json: string;
        active: number;
        expires_at: string;
      }
    | undefined;

  if (!row || !row.active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  let permissions: string[] = [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = ROLE_PRESETS[row.role] || [];
  }
  if (row.role === 'admin') {
    permissions = [...ALL_PERMISSIONS];
  }

  return {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    permissions,
    active: row.active,
  };
}

export function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = getUserFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  req.user = user;
  next();
}

export function hasPerm(user: AuthUser | undefined, perm: Permission): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.permissions.includes(perm);
}

export function requirePerm(perm: Permission) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!hasPerm(req.user, perm)) {
      res.status(403).json({ error: `Permission denied: ${perm}` });
      return;
    }
    next();
  };
}

export function logActivity(
  user: AuthUser | undefined,
  action: string,
  entityType = '',
  entityId: string | number = '',
  details = ''
): void {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO activity_logs (user_id, user_name, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      user?.id ?? null,
      user?.full_name || user?.username || 'System',
      action,
      entityType,
      String(entityId),
      details,
      new Date().toISOString()
    );
  } catch {
    // non-fatal
  }
}
