import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectRoot } from './paths.js';
import { inventoryStore } from './store/inventoryStore.js';
import { inventoryRouter } from './routes/inventory.js';
import { adminRouter } from './routes/admin.js';
import { bookingsRouter } from './routes/bookings.js';
import { copilotRouter } from './routes/copilot.js';

const CLIENT_DIST_DIR = path.join(
  resolveProjectRoot(import.meta.url),
  'dist/client'
);

export async function createApp() {
  await inventoryStore.init();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'tbo-nexus-api' });
  });

  app.use('/api', inventoryRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', bookingsRouter);
  app.use('/api', copilotRouter);

  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });
  }

  return app;
}
