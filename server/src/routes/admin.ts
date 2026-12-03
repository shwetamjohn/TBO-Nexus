import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectRoot } from '../paths.js';
import { inventoryStore } from '../store/inventoryStore.js';

const SAMPLE_CSV_PATH = path.join(
  resolveProjectRoot(import.meta.url),
  'data/fixtures/sample_dirty_upload.csv'
);

export const adminRouter = Router();

adminRouter.get('/metrics', (_req, res) => {
  res.json(inventoryStore.getMetrics());
});

adminRouter.get('/reviews', (_req, res) => {
  res.json(inventoryStore.getAdminReviews());
});

adminRouter.get('/sample-csv', (_req, res) => {
  const csv = fs.readFileSync(SAMPLE_CSV_PATH, 'utf-8');
  res.json({ csv });
});

adminRouter.post('/decisions', async (req, res) => {
  const { reviewId, action, reviewedBy, note } = req.body as {
    reviewId?: string;
    action?: 'APPROVE' | 'REJECT';
    reviewedBy?: string;
    note?: string;
  };

  if (!reviewId || (action !== 'APPROVE' && action !== 'REJECT')) {
    res.status(400).json({ error: 'reviewId and action (APPROVE | REJECT) are required' });
    return;
  }

  const updated = await inventoryStore.applyAdminDecision(
    reviewId,
    action,
    reviewedBy || 'Jane Doe (Admin)',
    note || ''
  );

  if (!updated) {
    res.status(404).json({ error: 'Review pair not found' });
    return;
  }

  res.json({
    decision: updated,
    metrics: inventoryStore.getMetrics()
  });
});
