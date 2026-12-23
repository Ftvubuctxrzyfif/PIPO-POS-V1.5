
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, createBackup, getAllSettings, getDb, paths } from './server/db.ts';
import { authUsersRouter } from './server/routes/authUsers.ts';
import { catalogRouter } from './server/routes/catalog.ts';
import { operationsRouter } from './server/routes/operations.ts';
import { financeReportsRouter } from './server/routes/financeReports.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.BIND_HOST || '0.0.0.0';

// Initialize SQLite database & run versioned migrations cleanly on boot
getDb();

// Automatic scheduled backup check (non-blocking)
function runAutoBackupIfDue(): void {
  try {
    const settings = getAllSettings();
    if (!settings.auto_backup_enabled) return;
    const intervalHours = Math.max(1, Number(settings.auto_backup_interval_hours) || 24);
    const db = getDb();
    const userCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    if (userCount === 0) return;

    const last = db
      .prepare('SELECT created_at FROM backups ORDER BY id DESC LIMIT 1')
      .get() as { created_at: string } | undefined;
    const elapsedMs = last ? Date.now() - new Date(last.created_at).getTime() : Infinity;
    if (elapsedMs >= intervalHours * 3600 * 1000) {
      createBackup({
        type: 'auto',
        createdBy: 'Auto Backup',
        notes: `Scheduled backup (${intervalHours}h interval)`,
      });
    }
  } catch (err) {
    console.error('[AR Mobile Shop] Auto backup check skipped:', err);
  }
}

runAutoBackupIfDue();
const backupTimer = setInterval(runAutoBackupIfDue, 60 * 60 * 1000);
backupTimer.unref();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Security headers for offline desktop/browser safety
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Health probe
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'AR Mobile Shop', dataDir: paths.dataDir });
});

// Mount API routers
app.use('/api', authUsersRouter);
app.use('/api', catalogRouter);
app.use('/api', operationsRouter);
app.use('/api', financeReportsRouter);

// API 404 handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

async function startServer(): Promise<void> {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Support both running `node server.ts` from the project root (./dist)
    // and running the bundled `dist-server/server.mjs` (../dist).
    const candidates = [
      path.resolve(__dirname, 'dist'),
      path.resolve(__dirname, '..', 'dist'),
    ];
    const staticRoot = candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || candidates[0];
    const indexFile = path.join(staticRoot, 'index.html');

    if (!fs.existsSync(indexFile)) {
      throw new Error(
        `[AR Mobile Shop] Frontend index.html not found in: ${candidates.join(', ')}`
      );
    }

    app.use(express.static(staticRoot));

    app.get('*', (_req, res) => {
      res.sendFile(indexFile);
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`[AR Mobile Shop] Server running at http://${HOST}:${PORT} (data: ${paths.dataDir})`);
  });

  const shutdown = () => {
    clearInterval(backupTimer);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 3000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[AR Mobile Shop] Fatal startup error:', err);
  closeDb();
  process.exit(1);
});
