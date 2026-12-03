import { describe, expect, it } from 'vitest';
import {
  normalizeAddress,
  normalizeHotelName,
  normalizeMealPlan,
  normalizePhone,
  normalizeRoomTier,
  standardizeRecord
} from '../src/ingestion/normalize.js';
import { haversineMeters } from '../src/matching/geo.js';
import { resolveInventoryClusters, scoreRecordPair } from '../src/matching/engine.js';
import type { RawSupplierListing } from '../../shared/types.js';

function makeRaw(overrides: Partial<RawSupplierListing>): RawSupplierListing {
  return {
    supplier: 'Hotelbeds',
    supplierHotelCode: 'TEST-1',
    name: 'Sample Hotel Dubai',
    address: 'Al Rigga Road, Deira, Dubai',
    city: 'Dubai',
    country: 'UAE',
    postalCode: '18422',
    phone: '+971 4 295 8000',
    starRating: 4,
    propertyType: 'Hotel',
    latitude: 25.2642,
    longitude: 55.3231,
    amenities: ['Free Wi-Fi', 'Pool'],
    offers: [
      {
        offerCode: 'O-1',
        roomType: 'Standard Room',
        mealPlan: 'RO',
        cancellation: 'Free cancellation',
        basePrice: 10000,
        taxesAndFees: 1200,
        availability: 'Available'
      }
    ],
    ...overrides
  };
}

describe('Normalization & Geo-Blocking', () => {
  it('expands common hospitality abbreviations and cleans phones', () => {
    const name = normalizeHotelName('The Grand Plaza Htl');
    expect(name.normalized).toBe('the grand plaza hotel');
    expect(name.tokens).toEqual(['grand', 'plaza', 'hotel']);

    expect(normalizeAddress('SZR, Business Bay, DXB')).toBe(
      'sheikh zayed road business bay dubai'
    );
    expect(normalizePhone('+971-4-295-8000')).toBe('42958000');
    expect(normalizePhone('042958000')).toBe('42958000');
    expect(normalizeRoomTier('DBL.DX - Deluxe Room')).toBe('Deluxe');
    expect(normalizeMealPlan('Breakfast Included').code).toBe('BB');
  });

  it('computes accurate Haversine distances', () => {
    const deiraToMediaCity = haversineMeters(25.2642, 55.3231, 25.0981, 55.1583);
    expect(deiraToMediaCity).toBeGreaterThan(20_000);

    const minorGpsJitter = haversineMeters(25.2642, 55.3231, 25.2645, 55.3234);
    expect(minorGpsJitter).toBeLessThan(60);
  });
});

describe('Hybrid Property Matching Engine', () => {
  it('auto-links duplicate listings across suppliers while keeping distant lookalikes separate', async () => {
    const hb = standardizeRecord(
      makeRaw({
        supplier: 'Hotelbeds',
        supplierHotelCode: 'HB-1',
        name: 'Grand Plaza Hotel - Dubai'
      })
    );
    const wb = standardizeRecord(
      makeRaw({
        supplier: 'WebBeds',
        supplierHotelCode: 'WB-1',
        name: 'The Grand Plaza Htl',
        address: 'Al Rigga Rd, Deira, Dubai, UAE',
        phone: '97142958000',
        latitude: 25.2645,
        longitude: 55.3234
      })
    );
    const decoy = standardizeRecord(
      makeRaw({
        supplier: 'DidaTravel',
        supplierHotelCode: 'DD-TRAP',
        name: 'Grand Plaza Movenpick Media City',
        address: 'Al Falak Street, Dubai Media City',
        postalCode: '502233',
        phone: '+971 4 525 7777',
        latitude: 25.0981,
        longitude: 55.1583
      })
    );

    const { canonicalAssignments, blockedTraps } = await resolveInventoryClusters([
      hb,
      wb,
      decoy
    ]);

    expect(canonicalAssignments.get(hb.recordId)).toBe(
      canonicalAssignments.get(wb.recordId)
    );
    expect(canonicalAssignments.get(decoy.recordId)).not.toBe(
      canonicalAssignments.get(hb.recordId)
    );
    expect(blockedTraps.length).toBeGreaterThan(0);
  });

  it('routes nearby hotel vs serviced-residence pairs to Admin Review instead of auto-linking', async () => {
    const hotel = standardizeRecord(
      makeRaw({
        supplier: 'Hotelbeds',
        supplierHotelCode: 'HB-ADD',
        name: 'Address Downtown Hotel',
        address: 'Mohammed Bin Rashid Boulevard, Downtown Dubai',
        propertyType: 'Hotel',
        phone: '+971 4 436 8888',
        latitude: 25.1957,
        longitude: 55.2768
      })
    );
    const residences = standardizeRecord(
      makeRaw({
        supplier: 'WebBeds',
        supplierHotelCode: 'WB-ADD',
        name: 'Address Residences Downtown',
        address: 'Boulevard Plaza Tower Area, Downtown Dubai',
        postalCode: '',
        propertyType: 'Hotel Apartments',
        phone: '+971 4 436 8900',
        latitude: 25.1966,
        longitude: 55.2759
      })
    );

    const decision = await scoreRecordPair(hotel, residences);
    expect(decision.status).toBe('PENDING_REVIEW');
    expect(decision.tier).toBe('MEDIUM');
    expect(decision.contradictions.length).toBeGreaterThan(0);
  });
});
