import express from 'express';
import cors from 'cors';
import { inventoryStore } from './store/inventoryStore.js';
import { inventoryRouter } from './routes/inventory.js';
import { adminRouter } from './routes/admin.js';
import { bookingsRouter } from './routes/bookings.js';
import { copilotRouter } from './routes/copilot.js';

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

  return app;
}
