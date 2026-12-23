import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_PERMISSIONS,
  ROLE_PRESETS,
  type AuthedRequest,
  type Role,
  createSession,
  deleteSession,
  extractBearer,
  hashPassword,
  logActivity,
  requireAuth,
  requirePerm,
  verifyPassword,
} from '../auth.ts';
import {
  closeDb,
  createBackup,
  getAllSettings,
  getDb,
  paths,
  restoreFromBackup,
  setSetting,
} from '../db.ts';
import { saveBase64Image } from '../helpers.ts';

export const authUsersRouter = Router();

// Public: check whether first-run setup is needed
authUsersRouter.get('/auth/status', (_req, res) => {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  const settings = getAllSettings();
  res.json({
    needsSetup: countRow.cnt === 0,
    storeName: settings.store_name || 'PIPO mobilePOS',
    storeLogo: settings.store_logo || '',
    language: settings.language || 'en',
  });
});

// Public ONE-TIME bootstrap route: locks itself once the first admin exists
authUsersRouter.post('/auth/setup', (req, res) => {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) {
    res.status(409).json({ error: 'Administrator account is already configured.' });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const fullName = String(req.body?.full_name || username).trim();
  const password = String(req.body?.password || '');
  const storeName = String(req.body?.store_name || '').trim();
  const language = ['en', 'fr', 'ar'].includes(req.body?.language) ? req.body.language : 'en';

  if (username.length < 3) {
    res.status(400).json({ error: 'Username must be at least 3 characters.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO users (username, full_name, password_hash, role, permissions_json, active, created_at, last_login_at)
       VALUES (?, ?, ?, 'admin', ?, 1, ?, ?)`
    )
    .run(username, fullName || username, hashPassword(password), JSON.stringify(ALL_PERMISSIONS), now, now);

  if (storeName) {
    setSetting('store_name', storeName);
  }
  setSetting('language', language);

  const userId = Number(info.lastInsertRowid);
  const { token, expiresAt } = createSession(userId);
  const user = {
    id: userId,
    username,
    full_name: fullName || username,
    role: 'admin' as Role,
    permissions: [...ALL_PERMISSIONS],
    active: 1,
  };
  logActivity(user, 'auth.setup', 'user', userId, 'Initialized administrator account');
  res.status(201).json({ token, expiresAt, user, settings: getAllSettings() });
});

// Public login
authUsersRouter.post('/auth/login', (req, res) => {
  const db = getDb();
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get(username) as
    | {
        id: number;
        username: string;
        full_name: string;
        password_hash: string;
        role: Role;
        permissions_json: string;
        active: number;
      }
    | undefined;

  if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, row.id);
  const { token, expiresAt } = createSession(row.id);

  let permissions: string[] = [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = ROLE_PRESETS[row.role] || [];
  }
  if (row.role === 'admin') permissions = [...ALL_PERMISSIONS];

  const user = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    permissions,
    active: row.active,
  };
  logActivity(user, 'auth.login', 'user', row.id, 'User signed in');
  res.json({ token, expiresAt, user, settings: getAllSettings() });
});

authUsersRouter.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  const token = extractBearer(req);
  if (token) deleteSession(token);
  logActivity(req.user, 'auth.logout', 'user', req.user?.id || '');
  res.json({ ok: true });
});

authUsersRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user, settings: getAllSettings() });
});

// Permission metadata
authUsersRouter.get('/meta/permissions', requireAuth, (_req, res) => {
  res.json({ allPermissions: ALL_PERMISSIONS, rolePresets: ROLE_PRESETS });
});

// Users CRUD
authUsersRouter.get('/users', requireAuth, requirePerm('users.manage'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, username, full_name, role, permissions_json, active, created_at, last_login_at FROM users ORDER BY id ASC'
    )
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      permissions:
        r.role === 'admin'
          ? [...ALL_PERMISSIONS]
          : (() => {
              try {
                return JSON.parse(String(r.permissions_json || '[]'));
              } catch {
                return [];
              }
            })(),
    }))
  );
});

// Minimal list of technicians/employees for dropdowns (available to repairs/expenses viewers)
authUsersRouter.get('/users/options', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, username, full_name, role FROM users WHERE active = 1 ORDER BY full_name ASC')
    .all();
  res.json(rows);
});

authUsersRouter.post('/users', requireAuth, requirePerm('users.manage'), (req: AuthedRequest, res) => {
  const db = getDb();
  const username = String(req.body?.username || '').trim();
  const fullName = String(req.body?.full_name || '').trim();
  const password = String(req.body?.password || '');
  const role = String(req.body?.role || 'cashier') as Role;

  if (!username || username.length < 3) {
    res.status(400).json({ error: 'Username must be at least 3 characters.' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (!['admin', 'manager', 'cashier', 'technician'].includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }

  const dup = db
    .prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE')
    .get(username);
  if (dup) {
    res.status(409).json({ error: 'Username already exists.' });
    return;
  }

  const permissions =
    role === 'admin'
      ? [...ALL_PERMISSIONS]
      : Array.isArray(req.body?.permissions)
        ? req.body.permissions.filter((p: string) =>
            (ALL_PERMISSIONS as readonly string[]).includes(p)
          )
        : ROLE_PRESETS[role];

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO users (username, full_name, password_hash, role, permissions_json, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    )
    .run(username, fullName || username, hashPassword(password), role, JSON.stringify(permissions), now);

  logActivity(req.user, 'users.create', 'user', Number(info.lastInsertRowid), `Created ${username} (${role})`);
  res.status(201).json({ id: Number(info.lastInsertRowid), username, full_name: fullName || username, role, permissions, active: 1 });
});

authUsersRouter.put('/users/:id', requireAuth, requirePerm('users.manage'), (req: AuthedRequest, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | { id: number; username: string; role: Role; active: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const fullName = String(req.body?.full_name ?? existing.username).trim();
  const role = (['admin', 'manager', 'cashier', 'technician'].includes(req.body?.role)
    ? req.body.role
    : existing.role) as Role;
  const active = req.body?.active === undefined ? existing.active : req.body.active ? 1 : 0;

  if (existing.id === req.user?.id && !active) {
    res.status(400).json({ error: 'You cannot deactivate your own account.' });
    return;
  }

  const permissions =
    role === 'admin'
      ? [...ALL_PERMISSIONS]
      : Array.isArray(req.body?.permissions)
        ? req.body.permissions.filter((p: string) =>
            (ALL_PERMISSIONS as readonly string[]).includes(p)
          )
        : ROLE_PRESETS[role];

  db.prepare(
    'UPDATE users SET full_name = ?, role = ?, permissions_json = ?, active = ? WHERE id = ?'
  ).run(fullName, role, JSON.stringify(permissions), active, id);

  if (req.body?.password && String(req.body.password).length >= 6) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(String(req.body.password)),
      id
    );
  }
  if (!active) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  logActivity(req.user, 'users.update', 'user', id, `Updated ${existing.username} (${role}, active=${active})`);
  res.json({ ok: true });
});

authUsersRouter.get('/activity-logs', requireAuth, requirePerm('users.manage'), (req, res) => {
  const db = getDb();
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const rows = db
    .prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?')
    .all(limit);
  res.json(rows);
});

// Settings
authUsersRouter.get('/settings', requireAuth, (_req, res) => {
  res.json(getAllSettings());
});

authUsersRouter.put('/settings', requireAuth, (req: AuthedRequest, res) => {
  const incoming = req.body || {};
  // Allow any authenticated user to save their preferred UI language; other settings require settings.manage
  const keys = Object.keys(incoming);
  const onlyLang = keys.length > 0 && keys.every((k) => k === 'language');
  if (!onlyLang && !req.user?.permissions.includes('settings.manage') && req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Permission denied: settings.manage' });
    return;
  }

  for (const [key, val] of Object.entries(incoming)) {
    if (key === 'store_logo' && typeof val === 'string' && val.startsWith('data:image/')) {
      const savedUrl = saveBase64Image(val, 'logo');
      setSetting('store_logo', savedUrl);
    } else if (key === 'language') {
      if (['en', 'fr', 'ar'].includes(String(val))) setSetting('language', val);
    } else {
      setSetting(key, val);
    }
  }
  logActivity(req.user, 'settings.update', 'settings', '', `Updated: ${keys.join(', ')}`);
  res.json(getAllSettings());
});

// Backups & Restore
authUsersRouter.get('/backups', requireAuth, requirePerm('backup.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM backups ORDER BY id DESC').all();
  res.json({ backups: rows, dataDir: paths.dataDir, backupsDir: paths.backupsDir });
});

authUsersRouter.post('/backups', requireAuth, requirePerm('backup.manage'), (req: AuthedRequest, res) => {
  const type = req.body?.type === 'auto' ? 'auto' : 'manual';
  const notes = String(req.body?.notes || '');
  const backup = createBackup({
    type,
    createdBy: req.user?.full_name || req.user?.username || 'Admin',
    notes,
  });
  logActivity(req.user, 'backup.create', 'backup', backup.id, backup.filename);
  res.status(201).json(backup);
});

authUsersRouter.get('/backups/:id/download', requireAuth, requirePerm('backup.manage'), (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM backups WHERE id = ?').get(Number(req.params.id)) as
    | { filename: string; file_path: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Backup not found' });
    return;
  }
  const resolved = path.resolve(row.file_path);
  const allowedBase = path.resolve(paths.backupsDir) + path.sep;
  if (!resolved.startsWith(allowedBase) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Backup file not found on disk' });
    return;
  }
  res.download(resolved, row.filename);
});

authUsersRouter.post('/backups/:id/restore', requireAuth, requirePerm('backup.manage'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  try {
    restoreFromBackup(id, req.user?.full_name || req.user?.username || 'Admin');
    logActivity(req.user, 'backup.restore', 'backup', id, 'Restored database from backup');
    res.json({ ok: true, message: 'Database restored successfully.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

// Protected Factory Reset (creates safety backup first, preserves users/settings or optionally keeps admin)
authUsersRouter.post('/system/reset', requireAuth, requirePerm('data.reset'), (req: AuthedRequest, res) => {
  const confirmText = String(req.body?.confirm || '');
  if (confirmText !== 'RESET') {
    res.status(400).json({ error: 'Confirmation text must be RESET.' });
    return;
  }

  const backup = createBackup({
    type: 'pre_reset',
    createdBy: req.user?.full_name || req.user?.username || 'Admin',
    notes: 'Automatic safety backup before shop data reset',
  });

  const db = getDb();
  const tablesToClear = [
    'return_items',
    'returns',
    'warranty_claims',
    'warranties',
    'repair_parts',
    'repairs',
    'purchase_items',
    'purchases',
    'sale_items',
    'sales',
    'payments',
    'cash_movements',
    'cash_sessions',
    'expenses',
    'inventory_movements',
    'phone_devices',
    'spare_parts',
    'products',
    'brands',
    'customers',
    'suppliers',
    'sequences',
  ];

  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const t of tablesToClear) {
      db.exec(`DELETE FROM ${t};`);
    }
    db.exec("DELETE FROM categories WHERE type IN ('product','spare_part');");
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  logActivity(req.user, 'system.reset', 'system', '', `Pre-reset backup: ${backup.filename}`);
  res.json({ ok: true, backup });
});

// Safe uploads static file serving (with path confinement)
authUsersRouter.get('/uploads/:filename', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  const resolved = path.resolve(paths.uploadsDir, filename);
  const base = path.resolve(paths.uploadsDir) + path.sep;
  if (!resolved.startsWith(base) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.sendFile(resolved);
});

// Graceful shutdown helper exposed if needed
export { closeDb };
