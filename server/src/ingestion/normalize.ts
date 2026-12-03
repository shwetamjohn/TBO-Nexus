import type {
  AvailabilityStatus,
  CancellationType,
  MealPlanCode,
  NormalizedSupplierRecord,
  RawSupplierListing,
  RawSupplierOffer,
  RoomTier,
  StandardizedOffer
} from '../../../shared/types.js';

const NAME_ABBREVIATIONS: Record<string, string> = {
  htl: 'hotel',
  apt: 'apartments',
  apts: 'apartments',
  res: 'resort',
  ste: 'suites',
  intl: 'international',
  dxb: 'dubai',
  auh: 'abu dhabi',
  sin: 'singapore'
};

const ADDRESS_ABBREVIATIONS: Record<string, string> = {
  rd: 'road',
  st: 'street',
  ave: 'avenue',
  blvd: 'boulevard',
  szr: 'sheikh zayed road',
  dxb: 'dubai',
  uae: 'united arab emirates',
  jbr: 'jumeirah beach residence',
  po: 'post office'
};

const NAME_STOPWORDS = new Set(['the', 'and', 'at', 'by', 'of', 'in', 'a']);

const AMENITY_SYNONYMS: Record<string, string> = {
  wifi: 'Free Wi-Fi',
  'free wifi': 'Free Wi-Fi',
  'free wi-fi': 'Free Wi-Fi',
  pool: 'Pool',
  'swimming pool': 'Pool',
  'outdoor pool': 'Pool',
  'infinity pool': 'Infinity Pool',
  'rooftop pool': 'Pool',
  gym: 'Gym',
  'fitness center': 'Gym',
  '24h gym': 'Gym',
  spa: 'Spa',
  'private beach': 'Private Beach',
  beachfront: 'Private Beach',
  'beach access': 'Private Beach',
  'airport shuttle': 'Airport Shuttle',
  shuttle: 'Airport Shuttle',
  'kids club': 'Kids Club',
  waterpark: 'Waterpark',
  'aquaventure access': 'Waterpark',
  aquaventure: 'Waterpark',
  kitchenette: 'Kitchenette',
  lounge: 'Executive Lounge',
  'executive lounge': 'Executive Lounge'
};

export function normalizeHotelName(raw: string): { normalized: string; tokens: string[] } {
  const cleaned = raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const expanded = cleaned
    .split(' ')
    .filter(Boolean)
    .map((word) => NAME_ABBREVIATIONS[word] ?? word);

  const tokens = expanded.filter((word) => !NAME_STOPWORDS.has(word));
  return {
    normalized: expanded.join(' '),
    tokens: Array.from(new Set(tokens))
  };
}

export function normalizeAddress(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((word) => ADDRESS_ABBREVIATIONS[word] ?? word)
    .join(' ');
}

export function normalizePhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  // Keep last 8 digits to ignore country/trunk code formatting differences (+971 4 vs 04)
  return digits.length > 8 ? digits.slice(-8) : digits;
}

export function normalizePropertyType(
  rawType: string | undefined,
  rawName: string
): NormalizedSupplierRecord['propertyType'] {
  const combined = `${rawType ?? ''} ${rawName}`.toLowerCase();
  if (combined.includes('apartment') || combined.includes('residence')) {
    return 'Hotel Apartments';
  }
  if (combined.includes('resort')) {
    return 'Resort';
  }
  if (combined.includes('boutique')) {
    return 'Boutique';
  }
  return 'Hotel';
}

export function normalizeAmenities(rawAmenities: string[]): string[] {
  const mapped = rawAmenities
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => AMENITY_SYNONYMS[item.toLowerCase()] ?? item);
  return Array.from(new Set(mapped));
}

export function normalizeRoomTier(rawRoomType: string): RoomTier {
  const lower = rawRoomType.toLowerCase();
  if (lower.includes('villa')) return 'Villa';
  if (lower.includes('suite') || lower.includes('1br') || lower.includes('residence')) return 'Suite';
  if (lower.includes('deluxe') || lower.includes('dlx') || lower.includes('premier') || lower.includes('ocean') || lower.includes('coral') || lower.includes('pearl') || lower.includes('palm')) {
    return 'Deluxe';
  }
  if (lower.includes('superior') || lower.includes('urban')) return 'Superior';
  return 'Standard';
}

export function normalizeMealPlan(rawMeal: string): { code: MealPlanCode; label: string } {
  const upper = rawMeal.trim().toUpperCase();
  if (upper === 'RO' || upper.includes('ROOM ONLY')) {
    return { code: 'RO', label: 'Room Only' };
  }
  if (upper === 'HB' || upper.includes('HALF BOARD')) {
    return { code: 'HB', label: 'Half Board (HB)' };
  }
  if (upper === 'FB' || upper.includes('FULL BOARD')) {
    return { code: 'FB', label: 'Full Board (FB)' };
  }
  if (upper === 'AI' || upper.includes('ALL INCLUSIVE')) {
    return { code: 'AI', label: 'All Inclusive (AI)' };
  }
  return { code: 'BB', label: 'Breakfast Included' };
}

export function normalizeCancellation(rawCancellation: string): {
  type: CancellationType;
  label: string;
} {
  const lower = rawCancellation.toLowerCase();
  if (lower.includes('non-refundable') || lower.includes('non refundable')) {
    return { type: 'NON_REFUNDABLE', label: 'Non-refundable' };
  }
  if (lower.includes('partial')) {
    return { type: 'PARTIAL', label: rawCancellation };
  }
  return { type: 'FREE_CANCELLATION', label: rawCancellation };
}

export function validateRawListing(raw: RawSupplierListing): string[] {
  const errors: string[] = [];
  if (!raw.supplier) errors.push('Missing supplier');
  if (!raw.supplierHotelCode) errors.push('Missing supplierHotelCode');
  if (!raw.name?.trim()) errors.push('Missing property name');
  if (!raw.city?.trim()) errors.push('Missing city');
  if (typeof raw.latitude !== 'number' || Number.isNaN(raw.latitude) || Math.abs(raw.latitude) > 90) {
    errors.push('Invalid latitude');
  }
  if (typeof raw.longitude !== 'number' || Number.isNaN(raw.longitude) || Math.abs(raw.longitude) > 180) {
    errors.push('Invalid longitude');
  }
  if (!Array.isArray(raw.offers) || raw.offers.length === 0) {
    errors.push('At least one supplier offer is required');
  }
  return errors;
}

export function standardizeRecord(
  raw: RawSupplierListing,
  ingestedAt = new Date().toISOString()
): NormalizedSupplierRecord {
  const { normalized, tokens } = normalizeHotelName(raw.name);
  const starParsed = Number(raw.starRating);
  const starRating = Number.isFinite(starParsed) ? Math.min(5, Math.max(1, starParsed)) : 3;

  return {
    recordId: `${raw.supplier.toUpperCase()}:${raw.supplierHotelCode}`,
    supplier: raw.supplier,
    supplierHotelCode: raw.supplierHotelCode,
    canonicalId: null,
    rawName: raw.name.trim(),
    normalizedName: normalized,
    nameTokens: tokens,
    rawAddress: raw.address.trim(),
    normalizedAddress: normalizeAddress(raw.address),
    city: raw.city.trim(),
    country: raw.country.trim(),
    postalCode: (raw.postalCode ?? '').trim(),
    phoneNormalized: normalizePhone(raw.phone),
    starRating,
    propertyType: normalizePropertyType(raw.propertyType, raw.name),
    latitude: raw.latitude,
    longitude: raw.longitude,
    rawAmenities: raw.amenities ?? [],
    normalizedAmenities: normalizeAmenities(raw.amenities ?? []),
    description:
      raw.description?.trim() ||
      `Verified ${starRating}-star ${raw.propertyType ?? 'property'} located in ${raw.city}.`,
    imageUrl: raw.imageUrl?.trim() || '/hotels/grand-plaza.svg',
    ingestedAt
  };
}

export function standardizeOffer(
  rawOffer: RawSupplierOffer,
  recordId: string,
  canonicalId: string,
  supplier: RawSupplierListing['supplier']
): StandardizedOffer {
  const meal = normalizeMealPlan(rawOffer.mealPlan);
  const cancellation = normalizeCancellation(rawOffer.cancellation);
  const basePrice = Math.max(0, Math.round(rawOffer.basePrice));
  const taxesAndFees = Math.max(0, Math.round(rawOffer.taxesAndFees));
  const availability: AvailabilityStatus = rawOffer.availability ?? 'Available';

  return {
    offerId: rawOffer.offerCode,
    recordId,
    canonicalId,
    supplier,
    offerCode: rawOffer.offerCode,
    rawRoomType: rawOffer.roomType,
    roomTier: normalizeRoomTier(rawOffer.roomType),
    rawMealPlan: rawOffer.mealPlan,
    mealPlanCode: meal.code,
    mealPlanLabel: meal.label,
    cancellationType: cancellation.type,
    cancellationLabel: cancellation.label,
    freeCancelUntil: rawOffer.freeCancelUntil,
    currency: 'INR',
    basePrice,
    taxesAndFees,
    totalPrice: basePrice + taxesAndFees,
    availability,
    roomsLeft: rawOffer.roomsLeft ?? (availability === 'Limited' ? 2 : 5),
    simulateRevalidation: rawOffer.simulateRevalidation ?? 'STABLE'
  };
}
