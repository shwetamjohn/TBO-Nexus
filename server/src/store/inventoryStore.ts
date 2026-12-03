import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  BookingAddonItem,
  BookingRecord,
  CanonicalProperty,
  InventoryMetrics,
  MatchCandidateDecision,
  NormalizedSupplierRecord,
  OverrideRule,
  RawSupplierListing,
  RevalidationResult,
  StandardizedOffer,
  SupplierName,
  TravelAddOn
} from '../../../shared/types.js';
import {
  standardizeOffer,
  standardizeRecord,
  validateRawListing
} from '../ingestion/normalize.js';
import { makePairKey, resolveInventoryClusters } from '../matching/engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');

function readJson<T>(relativePath: string): T {
  const fullPath = path.join(ROOT_DIR, relativePath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as T;
}

function pickCanonicalName(records: NormalizedSupplierRecord[]): string {
  // Prefer Hotelbeds or full clean names without abbreviated "Htl" or all-caps
  const scored = [...records].sort((a, b) => {
    const aPenalty = /\bhtl\b/i.test(a.rawName) || a.rawName === a.rawName.toUpperCase() ? 1 : 0;
    const bPenalty = /\bhtl\b/i.test(b.rawName) || b.rawName === b.rawName.toUpperCase() ? 1 : 0;
    if (aPenalty !== bPenalty) return aPenalty - bPenalty;
    if (a.supplier === 'Hotelbeds' && b.supplier !== 'Hotelbeds') return -1;
    if (b.supplier === 'Hotelbeds' && a.supplier !== 'Hotelbeds') return 1;
    return a.rawName.length - b.rawName.length;
  });
  return scored[0].rawName;
}

function pickBestValueOffer(offers: StandardizedOffer[]): string {
  const available = offers.filter((o) => o.availability !== 'Sold Out');
  const pool = available.length > 0 ? available : offers;
  const scored = [...pool].sort((a, b) => {
    const aScore =
      a.totalPrice -
      (a.cancellationType === 'FREE_CANCELLATION' ? 1800 : 0) -
      (a.mealPlanCode !== 'RO' ? 1400 : 0);
    const bScore =
      b.totalPrice -
      (b.cancellationType === 'FREE_CANCELLATION' ? 1800 : 0) -
      (b.mealPlanCode !== 'RO' ? 1400 : 0);
    return aScore - bScore;
  });
  return scored[0]?.offerId ?? offers[0].offerId;
}

export interface SearchFilters {
  city?: string;
  query?: string;
  sortBy?: 'lowest_price' | 'best_value' | 'star_rating' | 'suppliers_count';
  minStars?: number;
  freeCancelOnly?: boolean;
  mealPlan?: string;
  maxPrice?: number;
}

export class InventoryStore {
  private rawListings: RawSupplierListing[] = [];
  private recordsById = new Map<string, NormalizedSupplierRecord>();
  private canonicalProperties: CanonicalProperty[] = [];
  private decisions: MatchCandidateDecision[] = [];
  private blockedTraps: MatchCandidateDecision[] = [];
  private overrideRules: OverrideRule[] = [];
  private offersById = new Map<string, StandardizedOffer>();
  private savedOfferIds = new Set<string>(['HB-GP-DLX', 'WB-ATP-KNG']);
  private addOns: TravelAddOn[] = [];
  private bookings: BookingRecord[] = [];
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    const hotelbeds = readJson<RawSupplierListing[]>('data/fixtures/hotelbeds.json');
    const webbeds = readJson<RawSupplierListing[]>('data/fixtures/webbeds.json');
    const didatravel = readJson<RawSupplierListing[]>('data/fixtures/didatravel.json');
    const catalog = readJson<{ addOns: TravelAddOn[]; seedBookings: BookingRecord[] }>(
      'data/travel/catalog.json'
    );

    this.rawListings = [...hotelbeds, ...webbeds, ...didatravel];
    this.addOns = catalog.addOns;
    this.bookings = catalog.seedBookings;
    await this.rebuildCatalog();
    this.initialized = true;
  }

  async rebuildCatalog(): Promise<void> {
    const normalizedRecords: NormalizedSupplierRecord[] = [];
    const rawByRecordId = new Map<string, RawSupplierListing>();

    for (const raw of this.rawListings) {
      const rec = standardizeRecord(raw);
      normalizedRecords.push(rec);
      rawByRecordId.set(rec.recordId, raw);
    }

    const { canonicalAssignments, decisions, blockedTraps } =
      await resolveInventoryClusters(normalizedRecords, this.overrideRules);

    this.recordsById.clear();
    const groups = new Map<string, NormalizedSupplierRecord[]>();

    for (const rec of normalizedRecords) {
      const canonicalId = canonicalAssignments.get(rec.recordId)!;
      rec.canonicalId = canonicalId;
      this.recordsById.set(rec.recordId, rec);
      const list = groups.get(canonicalId) ?? [];
      list.push(rec);
      groups.set(canonicalId, list);
    }

    this.offersById.clear();
    const properties: CanonicalProperty[] = [];

    for (const [canonicalId, groupRecords] of groups.entries()) {
      const offers: StandardizedOffer[] = [];
      const amenitySet = new Set<string>();
      const suppliersPresent = new Set<SupplierName>();

      for (const rec of groupRecords) {
        suppliersPresent.add(rec.supplier);
        rec.normalizedAmenities.forEach((a) => amenitySet.add(a));
        const raw = rawByRecordId.get(rec.recordId)!;
        for (const rawOffer of raw.offers) {
          const stdOffer = standardizeOffer(
            rawOffer,
            rec.recordId,
            canonicalId,
            rec.supplier
          );
          offers.push(stdOffer);
          this.offersById.set(stdOffer.offerId, stdOffer);
        }
      }

      offers.sort((a, b) => a.totalPrice - b.totalPrice);
      const lead = groupRecords[0];
      const clusterDecisions = decisions.filter(
        (d) =>
          groupRecords.some((r) => r.recordId === d.leftRecordId) &&
          groupRecords.some((r) => r.recordId === d.rightRecordId)
      );
      const minConfidence =
        clusterDecisions.length > 0
          ? Math.min(...clusterDecisions.map((d) => d.confidenceScore))
          : 1;

      properties.push({
        canonicalId,
        canonicalName: pickCanonicalName(groupRecords),
        normalizedName: lead.normalizedName,
        city: lead.city,
        country: lead.country,
        addressLine: lead.rawAddress,
        postalCode: lead.postalCode || groupRecords.find((r) => r.postalCode)?.postalCode || '',
        starRating: Math.max(...groupRecords.map((r) => r.starRating)),
        propertyType: lead.propertyType,
        latitude: Number(
          (
            groupRecords.reduce((acc, r) => acc + r.latitude, 0) /
            groupRecords.length
          ).toFixed(5)
        ),
        longitude: Number(
          (
            groupRecords.reduce((acc, r) => acc + r.longitude, 0) /
            groupRecords.length
          ).toFixed(5)
        ),
        amenities: Array.from(amenitySet),
        description:
          groupRecords.find((r) => r.supplier === 'Hotelbeds')?.description ??
          lead.description,
        imageUrl: lead.imageUrl,
        supplierRecordIds: groupRecords.map((r) => r.recordId),
        suppliersPresent: Array.from(suppliersPresent),
        offers,
        lowestTotalPrice: offers[0]?.totalPrice ?? 0,
        bestValueOfferId: pickBestValueOffer(offers),
        matchConfidence: Number(minConfidence.toFixed(2)),
        verifiedByAdmin: clusterDecisions.some((d) => d.status === 'APPROVED')
      });
    }

    properties.sort((a, b) => a.lowestTotalPrice - b.lowestTotalPrice);
    this.canonicalProperties = properties;

    this.decisions = decisions.map((d) => ({
      ...d,
      leftRecord: this.recordsById.get(d.leftRecordId),
      rightRecord: this.recordsById.get(d.rightRecordId)
    }));

    this.blockedTraps = blockedTraps.map((d) => ({
      ...d,
      leftRecord: this.recordsById.get(d.leftRecordId),
      rightRecord: this.recordsById.get(d.rightRecordId)
    }));
  }

  searchProperties(filters: SearchFilters = {}): CanonicalProperty[] {
    let results = [...this.canonicalProperties];

    if (filters.city && filters.city !== 'All') {
      const cityLower = filters.city.toLowerCase();
      results = results.filter((p) => p.city.toLowerCase() === cityLower);
    }

    if (filters.query?.trim()) {
      const q = filters.query.toLowerCase().trim();
      results = results.filter(
        (p) =>
          p.canonicalName.toLowerCase().includes(q) ||
          p.addressLine.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.amenities.some((a) => a.toLowerCase().includes(q)) ||
          p.suppliersPresent.some((s) => s.toLowerCase().includes(q))
      );
    }

    if (typeof filters.minStars === 'number' && filters.minStars > 0) {
      results = results.filter((p) => p.starRating >= filters.minStars!);
    }

    if (filters.freeCancelOnly) {
      results = results
        .map((p) => ({
          ...p,
          offers: p.offers.filter((o) => o.cancellationType === 'FREE_CANCELLATION')
        }))
        .filter((p) => p.offers.length > 0);
    }

    if (filters.mealPlan && filters.mealPlan !== 'ALL') {
      results = results
        .map((p) => ({
          ...p,
          offers: p.offers.filter((o) => o.mealPlanCode === filters.mealPlan)
        }))
        .filter((p) => p.offers.length > 0);
    }

    if (typeof filters.maxPrice === 'number' && filters.maxPrice > 0) {
      results = results.filter((p) => p.lowestTotalPrice <= filters.maxPrice!);
    }

    switch (filters.sortBy) {
      case 'star_rating':
        results.sort((a, b) => b.starRating - a.starRating || a.lowestTotalPrice - b.lowestTotalPrice);
        break;
      case 'suppliers_count':
        results.sort(
          (a, b) =>
            b.suppliersPresent.length - a.suppliersPresent.length ||
            a.lowestTotalPrice - b.lowestTotalPrice
        );
        break;
      case 'best_value':
        results.sort((a, b) => {
          const aVal = a.offers.find((o) => o.offerId === a.bestValueOfferId)?.totalPrice ?? a.lowestTotalPrice;
          const bVal = b.offers.find((o) => o.offerId === b.bestValueOfferId)?.totalPrice ?? b.lowestTotalPrice;
          return aVal - bVal;
        });
        break;
      case 'lowest_price':
      default:
        results.sort((a, b) => a.lowestTotalPrice - b.lowestTotalPrice);
        break;
    }

    return results;
  }

  getPropertyById(canonicalId: string): CanonicalProperty | undefined {
    return this.canonicalProperties.find((p) => p.canonicalId === canonicalId);
  }

  getRecordById(recordId: string): NormalizedSupplierRecord | undefined {
    return this.recordsById.get(recordId);
  }

  getOfferById(offerId: string): StandardizedOffer | undefined {
    return this.offersById.get(offerId);
  }

  getDestinations(): string[] {
    return Array.from(new Set(this.canonicalProperties.map((p) => p.city)));
  }

  async ingestListings(newListings: RawSupplierListing[]): Promise<{
    accepted: number;
    rejected: Array<{ code: string; errors: string[] }>;
    newCanonicalCount: number;
    pendingReviewCount: number;
  }> {
    const rejected: Array<{ code: string; errors: string[] }> = [];
    let accepted = 0;

    for (const listing of newListings) {
      const errs = validateRawListing(listing);
      if (errs.length > 0) {
        rejected.push({ code: listing.supplierHotelCode || listing.name, errors: errs });
        continue;
      }

      const existingIdx = this.rawListings.findIndex(
        (r) =>
          r.supplier === listing.supplier &&
          r.supplierHotelCode === listing.supplierHotelCode
      );
      if (existingIdx >= 0) {
        this.rawListings[existingIdx] = listing;
      } else {
        this.rawListings.push(listing);
      }
      accepted++;
    }

    await this.rebuildCatalog();

    return {
      accepted,
      rejected,
      newCanonicalCount: this.canonicalProperties.length,
      pendingReviewCount: this.decisions.filter((d) => d.status === 'PENDING_REVIEW').length
    };
  }

  getAdminReviews(): {
    pending: MatchCandidateDecision[];
    resolved: MatchCandidateDecision[];
    blockedTraps: MatchCandidateDecision[];
    overrides: OverrideRule[];
  } {
    return {
      pending: this.decisions.filter((d) => d.status === 'PENDING_REVIEW'),
      resolved: this.decisions.filter(
        (d) => d.status === 'AUTO_LINKED' || d.status === 'APPROVED' || d.status === 'REJECTED'
      ),
      blockedTraps: this.blockedTraps,
      overrides: this.overrideRules
    };
  }

  async applyAdminDecision(
    reviewId: string,
    action: 'APPROVE' | 'REJECT',
    reviewedBy = 'Admin Ops',
    note = ''
  ): Promise<MatchCandidateDecision | null> {
    const target = this.decisions.find((d) => d.reviewId === reviewId);
    if (!target) return null;

    const [leftKey, rightKey] = makePairKey(target.leftRecordId, target.rightRecordId);
    const ruleAction = action === 'APPROVE' ? 'FORCE_LINK' : 'FORCE_SEPARATE';
    const existingRuleIdx = this.overrideRules.findIndex(
      (r) => r.leftKey === leftKey && r.rightKey === rightKey
    );

    const rule: OverrideRule = {
      ruleId: `OVR-${Date.now()}`,
      leftKey,
      rightKey,
      action: ruleAction,
      reason:
        note.trim() ||
        (action === 'APPROVE'
          ? 'Confirmed same physical building in admin review'
          : 'Confirmed distinct property/wing in admin review'),
      createdBy: reviewedBy,
      createdAt: new Date().toISOString()
    };

    if (existingRuleIdx >= 0) {
      this.overrideRules[existingRuleIdx] = rule;
    } else {
      this.overrideRules.push(rule);
    }

    await this.rebuildCatalog();
    return this.decisions.find((d) => d.reviewId === reviewId) ?? target;
  }

  revalidateOffer(offerId: string): RevalidationResult | null {
    const offer = this.offersById.get(offerId);
    if (!offer) return null;

    const property = this.getPropertyById(offer.canonicalId);
    const previousTotalPrice = offer.totalPrice;
    const checkedAt = new Date().toISOString();

    if (offer.simulateRevalidation === 'PRICE_INCREASE') {
      const delta = 1420;
      const newBase = offer.basePrice + 1270;
      const newTax = offer.taxesAndFees + 150;
      const newTotal = newBase + newTax;
      offer.basePrice = newBase;
      offer.taxesAndFees = newTax;
      offer.totalPrice = newTotal;
      offer.revalidatedAt = checkedAt;
      offer.simulateRevalidation = 'STABLE';

      if (property) {
        property.offers.sort((a, b) => a.totalPrice - b.totalPrice);
        property.lowestTotalPrice = property.offers[0].totalPrice;
      }

      return {
        offerId,
        canonicalId: offer.canonicalId,
        supplier: offer.supplier,
        status: 'PRICE_CHANGED',
        previousTotalPrice,
        currentBasePrice: newBase,
        currentTaxesAndFees: newTax,
        currentTotalPrice: newTotal,
        priceDelta: delta,
        availability: offer.availability,
        message: `${offer.supplier} live feed updated base tariff by +₹${delta.toLocaleString('en-IN')}. Rate locked for 15 minutes.`,
        checkedAt
      };
    }

    if (offer.simulateRevalidation === 'PRICE_DROP') {
      const delta = -950;
      const newBase = Math.max(1000, offer.basePrice - 850);
      const newTax = Math.max(100, offer.taxesAndFees - 100);
      const newTotal = newBase + newTax;
      offer.basePrice = newBase;
      offer.taxesAndFees = newTax;
      offer.totalPrice = newTotal;
      offer.revalidatedAt = checkedAt;
      offer.simulateRevalidation = 'STABLE';

      if (property) {
        property.offers.sort((a, b) => a.totalPrice - b.totalPrice);
        property.lowestTotalPrice = property.offers[0].totalPrice;
      }

      return {
        offerId,
        canonicalId: offer.canonicalId,
        supplier: offer.supplier,
        status: 'PRICE_CHANGED',
        previousTotalPrice,
        currentBasePrice: newBase,
        currentTaxesAndFees: newTax,
        currentTotalPrice: newTotal,
        priceDelta: delta,
        availability: offer.availability,
        message: `${offer.supplier} refreshed promotional net rate (-₹${Math.abs(delta).toLocaleString('en-IN')} savings passed to agent).`,
        checkedAt
      };
    }

    if (offer.simulateRevalidation === 'SOLD_OUT') {
      offer.availability = 'Sold Out';
      offer.roomsLeft = 0;
      offer.revalidatedAt = checkedAt;

      const fallbackOffer = property?.offers.find(
        (o) => o.offerId !== offerId && o.availability !== 'Sold Out'
      );

      return {
        offerId,
        canonicalId: offer.canonicalId,
        supplier: offer.supplier,
        status: 'SOLD_OUT',
        previousTotalPrice,
        currentBasePrice: offer.basePrice,
        currentTaxesAndFees: offer.taxesAndFees,
        currentTotalPrice: offer.totalPrice,
        priceDelta: 0,
        availability: 'Sold Out',
        fallbackOffer,
        message: fallbackOffer
          ? `${offer.supplier} allocation just sold out. Instant fallback ready via ${fallbackOffer.supplier} (${fallbackOffer.rawRoomType}).`
          : `${offer.supplier} allocation just sold out.`,
        checkedAt
      };
    }

    offer.revalidatedAt = checkedAt;
    return {
      offerId,
      canonicalId: offer.canonicalId,
      supplier: offer.supplier,
      status: 'CONFIRMED',
      previousTotalPrice,
      currentBasePrice: offer.basePrice,
      currentTaxesAndFees: offer.taxesAndFees,
      currentTotalPrice: offer.totalPrice,
      priceDelta: 0,
      availability: offer.availability,
      message: `${offer.supplier} confirmed instant allotment (${offer.roomsLeft} rooms left at ₹${offer.totalPrice.toLocaleString('en-IN')}).`,
      checkedAt
    };
  }

  getSavedOffers(): Array<{ property: CanonicalProperty; offer: StandardizedOffer }> {
    const items: Array<{ property: CanonicalProperty; offer: StandardizedOffer }> = [];
    for (const offerId of this.savedOfferIds) {
      const offer = this.offersById.get(offerId);
      if (!offer) continue;
      const property = this.getPropertyById(offer.canonicalId);
      if (property) items.push({ property, offer });
    }
    return items;
  }

  toggleSavedOffer(offerId: string): { saved: boolean; savedIds: string[] } {
    if (this.savedOfferIds.has(offerId)) {
      this.savedOfferIds.delete(offerId);
      return { saved: false, savedIds: Array.from(this.savedOfferIds) };
    }
    this.savedOfferIds.add(offerId);
    return { saved: true, savedIds: Array.from(this.savedOfferIds) };
  }

  getAddOns(city?: string): TravelAddOn[] {
    if (!city || city === 'All') return this.addOns;
    return this.addOns.filter((a) => a.city.toLowerCase() === city.toLowerCase());
  }

  getBookings(): BookingRecord[] {
    return [...this.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getBookingById(bookingId: string): BookingRecord | undefined {
    return this.bookings.find((b) => b.bookingId === bookingId || b.voucherCode === bookingId);
  }

  createBooking(input: {
    offerId: string;
    guestName: string;
    checkIn: string;
    checkOut: string;
    rooms: number;
    adults: number;
    children?: number;
    addOnIds?: string[];
  }): BookingRecord | null {
    const offer = this.offersById.get(input.offerId);
    if (!offer || offer.availability === 'Sold Out') return null;
    const property = this.getPropertyById(offer.canonicalId);
    if (!property) return null;

    const nights = Math.max(
      1,
      Math.round(
        (new Date(input.checkOut).getTime() - new Date(input.checkIn).getTime()) /
          (1000 * 60 * 60 * 24)
      ) || 3
    );

    const addOnItems: BookingAddonItem[] = [];
    for (const id of input.addOnIds ?? []) {
      const addon = this.addOns.find((a) => a.id === id);
      if (addon) {
        addOnItems.push({
          addOnId: addon.id,
          kind: addon.kind,
          title: addon.title,
          price: addon.pricePerPerson * input.adults
        });
      }
    }

    const hotelTotal = offer.totalPrice * Math.max(1, input.rooms);
    const addOnsTotal = addOnItems.reduce((sum, item) => sum + item.price, 0);
    const now = new Date().toISOString();
    const num = Math.floor(1000 + Math.random() * 8999);
    const voucher = `TBO-VCH-${Math.floor(10000 + Math.random() * 89999)}`;

    const record: BookingRecord = {
      bookingId: `BK-2026-${num}`,
      voucherCode: voucher,
      canonicalId: property.canonicalId,
      propertyName: property.canonicalName,
      city: property.city,
      offerId: offer.offerId,
      supplier: offer.supplier,
      roomType: offer.rawRoomType,
      mealPlanLabel: offer.mealPlanLabel,
      cancellationType: offer.cancellationType,
      cancellationLabel: offer.cancellationLabel,
      guestName: input.guestName.trim() || 'Jane Doe',
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      nights,
      rooms: input.rooms,
      adults: input.adults,
      children: input.children ?? 0,
      hotelTotal,
      addOns: addOnItems,
      grandTotal: hotelTotal + addOnsTotal,
      status: 'CONFIRMED',
      history: [
        {
          timestamp: now,
          event: `Confirmed ${offer.supplier} rate (${offer.rawRoomType}) · Voucher ${voucher}`
        }
      ],
      createdAt: now
    };

    this.bookings.unshift(record);
    return record;
  }

  modifyBooking(
    bookingId: string,
    updates: { checkIn?: string; checkOut?: string; newOfferId?: string }
  ): BookingRecord | null {
    const booking = this.getBookingById(bookingId);
    if (!booking || booking.status === 'CANCELLED') return null;

    const now = new Date().toISOString();
    const events: string[] = [];

    if (updates.newOfferId && updates.newOfferId !== booking.offerId) {
      const nextOffer = this.offersById.get(updates.newOfferId);
      const nextProp = nextOffer ? this.getPropertyById(nextOffer.canonicalId) : undefined;
      if (nextOffer && nextProp && nextOffer.availability !== 'Sold Out') {
        booking.offerId = nextOffer.offerId;
        booking.canonicalId = nextProp.canonicalId;
        booking.propertyName = nextProp.canonicalName;
        booking.supplier = nextOffer.supplier;
        booking.roomType = nextOffer.rawRoomType;
        booking.mealPlanLabel = nextOffer.mealPlanLabel;
        booking.cancellationType = nextOffer.cancellationType;
        booking.cancellationLabel = nextOffer.cancellationLabel;
        booking.hotelTotal = nextOffer.totalPrice * booking.rooms;
        events.push(`Rebooked onto ${nextOffer.supplier} (${nextProp.canonicalName})`);
      }
    }

    if (updates.checkIn) booking.checkIn = updates.checkIn;
    if (updates.checkOut) booking.checkOut = updates.checkOut;
    if (updates.checkIn || updates.checkOut) {
      booking.nights = Math.max(
        1,
        Math.round(
          (new Date(booking.checkOut).getTime() - new Date(booking.checkIn).getTime()) /
            (1000 * 60 * 60 * 24)
        ) || booking.nights
      );
      events.push(`Updated stay dates to ${booking.checkIn} -> ${booking.checkOut}`);
    }

    const addOnTotal = booking.addOns.reduce((s, a) => s + a.price, 0);
    booking.grandTotal = booking.hotelTotal + addOnTotal;
    booking.status = 'MODIFIED';
    booking.disruptionNote = undefined;
    booking.history.push({
      timestamp: now,
      event: events.join(' · ') || 'Booking modified'
    });

    return booking;
  }

  cancelBooking(bookingId: string, reason = 'Requested by traveler'): {
    booking: BookingRecord;
    refundAmount: number;
    penaltyAmount: number;
  } | null {
    const booking = this.getBookingById(bookingId);
    if (!booking) return null;

    const isFree = booking.cancellationType === 'FREE_CANCELLATION';
    const penaltyAmount = isFree ? 0 : Math.round(booking.hotelTotal * 0.4);
    const refundAmount = Math.max(0, booking.grandTotal - penaltyAmount);

    booking.status = 'CANCELLED';
    booking.history.push({
      timestamp: new Date().toISOString(),
      event: `Cancelled (${reason}). Refund ₹${refundAmount.toLocaleString('en-IN')}, penalty ₹${penaltyAmount.toLocaleString('en-IN')}.`
    });

    return { booking, refundAmount, penaltyAmount };
  }

  flagDisruption(bookingId: string, note: string): BookingRecord | null {
    const booking = this.getBookingById(bookingId);
    if (!booking) return null;
    booking.status = 'DISRUPTED';
    booking.disruptionNote = note;
    booking.history.push({
      timestamp: new Date().toISOString(),
      event: `Disruption alert: ${note}`
    });
    return booking;
  }

  getMetrics(): InventoryMetrics {
    const totalRaw = this.recordsById.size;
    const canonicalCount = this.canonicalProperties.length;
    const duplicatesEliminated = Math.max(0, totalRaw - canonicalCount);
    const multiSupplierCount = this.canonicalProperties.filter(
      (p) => p.suppliersPresent.length > 1
    ).length;

    let savingsSum = 0;
    let savingsProps = 0;
    for (const prop of this.canonicalProperties) {
      if (prop.offers.length > 1) {
        const min = prop.offers[0].totalPrice;
        const max = prop.offers[prop.offers.length - 1].totalPrice;
        if (max > min) {
          savingsSum += ((max - min) / max) * 100;
          savingsProps++;
        }
      }
    }

    const suppliers: SupplierName[] = ['Hotelbeds', 'WebBeds', 'DidaTravel'];
    const supplierBreakdown = suppliers.map((supplier) => {
      const records = Array.from(this.recordsById.values()).filter(
        (r) => r.supplier === supplier
      );
      const offersCount = Array.from(this.offersById.values()).filter(
        (o) => o.supplier === supplier
      ).length;
      const linkedToMulti = records.filter((r) => {
        const prop = r.canonicalId ? this.getPropertyById(r.canonicalId) : undefined;
        return (prop?.suppliersPresent.length ?? 0) > 1;
      }).length;

      return {
        supplier,
        rawRecords: records.length,
        offersCount,
        linkedPct: records.length ? Math.round((linkedToMulti / records.length) * 100) : 0
      };
    });

    return {
      totalRawRecords: totalRaw,
      canonicalPropertiesCount: canonicalCount,
      duplicatesEliminated,
      deduplicationRatePct: totalRaw ? Math.round((duplicatesEliminated / totalRaw) * 100) : 0,
      multiSupplierCoveragePct: canonicalCount
        ? Math.round((multiSupplierCount / canonicalCount) * 100)
        : 0,
      pendingReviewsCount: this.decisions.filter((d) => d.status === 'PENDING_REVIEW').length,
      blockedContradictionsCount: this.blockedTraps.length,
      totalOffersPreserved: this.offersById.size,
      averageSavingsPct: savingsProps ? Number((savingsSum / savingsProps).toFixed(1)) : 0,
      supplierBreakdown
    };
  }
}

export const inventoryStore = new InventoryStore();
