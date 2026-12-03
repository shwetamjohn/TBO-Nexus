import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { InventoryStore, inventoryStore } from '../src/store/inventoryStore.js';
import { parseSupplierCsv } from '../src/ingestion/csvParser.js';
import { executeCopilotAction, handleCopilotTurn } from '../src/copilot/agent.js';

describe('Unified Inventory Store, Revalidation & Copilot', () => {
  it('consolidates multi-supplier fixtures and preserves individual offers', async () => {
    const store = new InventoryStore();
    await store.init();

    const dubaiHotels = store.searchProperties({ city: 'Dubai' });
    const grandPlaza = dubaiHotels.find((p) =>
      p.canonicalName.includes('Grand Plaza Hotel')
    );

    expect(grandPlaza).toBeDefined();
    expect(grandPlaza!.suppliersPresent).toHaveLength(3);
    expect(grandPlaza!.offers).toHaveLength(3);
    expect(grandPlaza!.lowestTotalPrice).toBe(30690);
    expect(grandPlaza!.bestValueOfferId).toBe('HB-GP-DLX');

    const metrics = store.getMetrics();
    expect(metrics.duplicatesEliminated).toBeGreaterThan(5);
    expect(metrics.pendingReviewsCount).toBeGreaterThan(0);
  });

  it('handles pre-booking price drift and sold-out fallback cleanly', async () => {
    const store = new InventoryStore();
    await store.init();

    const priceDrift = store.revalidateOffer('WB-GP-STD');
    expect(priceDrift?.status).toBe('PRICE_CHANGED');
    expect(priceDrift?.priceDelta).toBe(1420);
    expect(priceDrift?.currentTotalPrice).toBe(32110);

    const soldOut = store.revalidateOffer('WB-RD-BB');
    expect(soldOut?.status).toBe('SOLD_OUT');
    expect(soldOut?.fallbackOffer).toBeDefined();
    expect(soldOut?.fallbackOffer?.supplier).not.toBe('WebBeds');
  });

  it('applies admin review decisions back into canonical clustering and ingests CSV feeds', async () => {
    const store = new InventoryStore();
    await store.init();

    const reviewsBefore = store.getAdminReviews();
    const targetReview = reviewsBefore.pending[0];
    expect(targetReview).toBeDefined();

    const countBefore = store.getMetrics().canonicalPropertiesCount;
    await store.applyAdminDecision(
      targetReview.reviewId,
      'APPROVE',
      'Test Admin',
      'Same complex verified'
    );
    const countAfterApprove = store.getMetrics().canonicalPropertiesCount;
    expect(countAfterApprove).toBe(countBefore - 1);

    const sampleCsv = fs.readFileSync(
      path.resolve(process.cwd(), 'data/fixtures/sample_dirty_upload.csv'),
      'utf-8'
    );
    const parsed = parseSupplierCsv(sampleCsv);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.listings).toHaveLength(3);

    const ingestResult = await store.ingestListings(parsed.listings);
    expect(ingestResult.accepted).toBe(3);
  });

  it('builds budget-aware itineraries and requires confirmation for post-booking disruptions', async () => {
    await inventoryStore.init();
    const planReply = handleCopilotTurn(
      'Plan a 3-night Dubai trip for 2 adults under ₹1,10,000 with flights and desert safari'
    );
    expect(planReply.itinerary).toBeDefined();
    expect(planReply.pendingAction?.type).toBe('BOOK_ITINERARY');

    const disruptionReply = handleCopilotTurn(
      'Flight delayed for BK-2026-7410, help reschedule'
    );
    expect(disruptionReply.pendingAction?.type).toBe('RESOLVE_DISRUPTION');

    const result = executeCopilotAction(disruptionReply.pendingAction!);
    expect(result.ok).toBe(true);
    expect(result.booking?.status).toBe('MODIFIED');
  });
});
