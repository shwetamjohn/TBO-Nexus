import { Router } from 'express';
import type { RawSupplierListing } from '../../../shared/types.js';
import { parseSupplierCsv } from '../ingestion/csvParser.js';
import { inventoryStore } from '../store/inventoryStore.js';

export const inventoryRouter = Router();

inventoryRouter.get('/hotels', (req, res) => {
  const { city, q, sortBy, minStars, freeCancelOnly, mealPlan, maxPrice } = req.query;

  const properties = inventoryStore.searchProperties({
    city: typeof city === 'string' ? city : undefined,
    query: typeof q === 'string' ? q : undefined,
    sortBy:
      typeof sortBy === 'string'
        ? (sortBy as 'lowest_price' | 'best_value' | 'star_rating' | 'suppliers_count')
        : undefined,
    minStars: typeof minStars === 'string' && minStars ? Number(minStars) : undefined,
    freeCancelOnly: freeCancelOnly === 'true',
    mealPlan: typeof mealPlan === 'string' ? mealPlan : undefined,
    maxPrice: typeof maxPrice === 'string' && maxPrice ? Number(maxPrice) : undefined
  });

  res.json({
    destinations: inventoryStore.getDestinations(),
    total: properties.length,
    properties
  });
});

inventoryRouter.get('/hotels/:canonicalId', (req, res) => {
  const property = inventoryStore.getPropertyById(req.params.canonicalId);
  if (!property) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }
  const sourceRecords = property.supplierRecordIds
    .map((id) => inventoryStore.getRecordById(id))
    .filter(Boolean);

  res.json({ property, sourceRecords });
});

inventoryRouter.post('/offers/:offerId/revalidate', (req, res) => {
  const result = inventoryStore.revalidateOffer(req.params.offerId);
  if (!result) {
    res.status(404).json({ error: 'Offer not found' });
    return;
  }
  res.json(result);
});

inventoryRouter.get('/saved', (_req, res) => {
  res.json({ items: inventoryStore.getSavedOffers() });
});

inventoryRouter.post('/saved/:offerId/toggle', (req, res) => {
  const offer = inventoryStore.getOfferById(req.params.offerId);
  if (!offer) {
    res.status(404).json({ error: 'Offer not found' });
    return;
  }
  res.json(inventoryStore.toggleSavedOffer(req.params.offerId));
});

inventoryRouter.get('/addons', (req, res) => {
  const city = typeof req.query.city === 'string' ? req.query.city : undefined;
  res.json({ addOns: inventoryStore.getAddOns(city) });
});

inventoryRouter.post('/ingest', async (req, res) => {
  const { format, csv, listings } = req.body as {
    format?: 'csv' | 'json';
    csv?: string;
    listings?: RawSupplierListing[];
  };

  if (format === 'csv' || typeof csv === 'string') {
    const parsed = parseSupplierCsv(csv ?? '');
    if (parsed.listings.length === 0) {
      res.status(400).json({ error: 'No valid rows in CSV', details: parsed.errors });
      return;
    }
    const summary = await inventoryStore.ingestListings(parsed.listings);
    res.json({ ...summary, parseErrors: parsed.errors });
    return;
  }

  if (Array.isArray(listings) && listings.length > 0) {
    const summary = await inventoryStore.ingestListings(listings);
    res.json({ ...summary, parseErrors: [] });
    return;
  }

  res.status(400).json({ error: 'Provide either csv text or a listings array' });
});
