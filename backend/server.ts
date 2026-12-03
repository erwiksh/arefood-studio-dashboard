import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type { DashboardSnapshot } from '../frontend/src/types.ts';
import { KITCHEN_INFO, PORT, getTodayKeyWIB } from './config/constants.ts';
import { ensureTodayOperationalLog, loadDatabase, saveDatabase } from './db/jsonStore.ts';
import { MysqlStore } from './db/mysqlStore.ts';
import { registerApiRoutes } from './routes/apiRoutes.ts';
import { recalculateRoutes } from './services/routeOptimizer.ts';

export async function startServer() {
  const app = express();
  app.use(express.json());

  const mysqlStore = new MysqlStore();
  await mysqlStore.tryConnect();

  let db: DashboardSnapshot;
  if (mysqlStore.isConnected()) {
    const hasData = await mysqlStore.hasSeedData();
    if (hasData) {
      const loaded = await mysqlStore.loadSnapshot(KITCHEN_INFO, getTodayKeyWIB());
      db = loaded || loadDatabase();
      db.storage_mode = 'mysql';
      const rolledOver = ensureTodayOperationalLog(db);
      recalculateRoutes(db);
      if (rolledOver || !loaded) {
        await mysqlStore.syncSnapshot(db);
      }
      saveDatabase(db);
    } else {
      db = loadDatabase();
      db.storage_mode = 'mysql';
      await mysqlStore.syncSnapshot(db);
      saveDatabase(db);
    }
  } else {
    db = loadDatabase();
    db.storage_mode = 'json';
  }

  async function persistDatabase(snapshot: DashboardSnapshot): Promise<void> {
    snapshot.storage_mode = mysqlStore.isConnected() ? 'mysql' : 'json';
    saveDatabase(snapshot);
    if (mysqlStore.isConnected()) {
      try {
        await mysqlStore.syncSnapshot(snapshot);
      } catch (err) {
        console.error('[Persist MySQL Error]', err);
      }
    }
  }

  let lastReconnectAttempt = 0;

  registerApiRoutes(app, {
    getDb: () => db,
    setDb: (next) => {
      db = next;
    },
    persistDatabase,
    reloadFromExternalDb: async () => {
      if (!mysqlStore.isConnected()) {
        const now = Date.now();
        if (now - lastReconnectAttempt < 10_000) return null;
        lastReconnectAttempt = now;
        const ok = await mysqlStore.tryConnect();
        if (!ok) return null;
        const hasData = await mysqlStore.hasSeedData();
        if (!hasData) {
          db.storage_mode = 'mysql';
          await mysqlStore.syncSnapshot(db);
          saveDatabase(db);
          return db;
        }
      }
      try {
        const loaded = await mysqlStore.loadSnapshot(KITCHEN_INFO, getTodayKeyWIB());
        if (!loaded) return null;
        loaded.storage_mode = 'mysql';
        saveDatabase(loaded);
        return loaded;
      } catch (err) {
        console.error('[Reload MySQL Error]', err);
        return null;
      }
    },
  });

  // Global Express JSON error handler for API routes
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      console.error('[Server Error]', err);
      if (res.headersSent) {
        next(err);
        return;
      }
      if (req.path.startsWith('/api')) {
        const message =
          err instanceof Error ? err.message : 'Terjadi kesalahan internal server.';
        res.status(500).json({ error: message });
        return;
      }
      next(err);
    }
  );

  const envMode = (process.env.NODE_ENV || '').trim().toLowerCase();
  if (envMode !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Are Food Studio server listening on http://localhost:${PORT}`);
    console.log(`Atau buka di browser: http://127.0.0.1:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

startServer().catch((err) => {
  console.error('[Fatal Server Start Error]', err);
  process.exit(1);
});
