export type SupplierName = 'Hotelbeds' | 'WebBeds' | 'DidaTravel';

export type MealPlanCode = 'RO' | 'BB' | 'HB' | 'FB' | 'AI';

export type RoomTier = 'Standard' | 'Superior' | 'Deluxe' | 'Suite' | 'Villa';

export type CancellationType = 'FREE_CANCELLATION' | 'NON_REFUNDABLE' | 'PARTIAL';

export type AvailabilityStatus = 'Available' | 'Limited' | 'Sold Out';

export type ConfidenceTier = 'HIGH' | 'MEDIUM' | 'LOW';

export type MatchStatus =
  | 'AUTO_LINKED'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SEPARATE';

export interface RawSupplierListing {
  supplier: SupplierName;
  supplierHotelCode: string;
  name: string;
  address: string;
  city: string;
  country: string;
  postalCode?: string;
  phone?: string;
  starRating: number | string;
  propertyType?: string;
  latitude: number;
  longitude: number;
  amenities: string[];
  description?: string;
  imageUrl?: string;
  offers: RawSupplierOffer[];
}

export interface RawSupplierOffer {
  offerCode: string;
  roomType: string;
  mealPlan: string;
  cancellation: string;
  freeCancelUntil?: string;
  basePrice: number;
  taxesAndFees: number;
  availability: AvailabilityStatus;
  roomsLeft?: number;
  /** Optional simulation flag to test pre-booking price drift or sold-out fallback */
  simulateRevalidation?: 'STABLE' | 'PRICE_INCREASE' | 'PRICE_DROP' | 'SOLD_OUT';
}

export interface NormalizedSupplierRecord {
  recordId: string;
  supplier: SupplierName;
  supplierHotelCode: string;
  canonicalId: string | null;
  rawName: string;
  normalizedName: string;
  nameTokens: string[];
  rawAddress: string;
  normalizedAddress: string;
  city: string;
  country: string;
  postalCode: string;
  phoneNormalized: string;
  starRating: number;
  propertyType: 'Hotel' | 'Resort' | 'Hotel Apartments' | 'Boutique';
  latitude: number;
  longitude: number;
  rawAmenities: string[];
  normalizedAmenities: string[];
  description: string;
  imageUrl: string;
  ingestedAt: string;
}

export interface StandardizedOffer {
  offerId: string;
  recordId: string;
  canonicalId: string;
  supplier: SupplierName;
  offerCode: string;
  rawRoomType: string;
  roomTier: RoomTier;
  rawMealPlan: string;
  mealPlanCode: MealPlanCode;
  mealPlanLabel: string;
  cancellationType: CancellationType;
  cancellationLabel: string;
  freeCancelUntil?: string;
  currency: 'INR';
  basePrice: number;
  taxesAndFees: number;
  totalPrice: number;
  availability: AvailabilityStatus;
  roomsLeft: number;
  simulateRevalidation?: 'STABLE' | 'PRICE_INCREASE' | 'PRICE_DROP' | 'SOLD_OUT';
  revalidatedAt?: string;
}

export interface CanonicalProperty {
  canonicalId: string;
  canonicalName: string;
  normalizedName: string;
  city: string;
  country: string;
  addressLine: string;
  postalCode: string;
  starRating: number;
  propertyType: 'Hotel' | 'Resort' | 'Hotel Apartments' | 'Boutique';
  latitude: number;
  longitude: number;
  amenities: string[];
  description: string;
  imageUrl: string;
  supplierRecordIds: string[];
  suppliersPresent: SupplierName[];
  offers: StandardizedOffer[];
  lowestTotalPrice: number;
  bestValueOfferId: string;
  matchConfidence: number;
  verifiedByAdmin: boolean;
}

export interface ScoreBreakdown {
  nameTokenSet: number;
  nameJaroWinkler: number;
  addressSimilarity: number;
  geoScore: number;
  distanceMeters: number;
  attributeScore: number;
  llmAdjustment: number;
  finalScore: number;
}

export interface LlmMatchVerdict {
  mode: 'LLM' | 'HEURISTIC_FALLBACK';
  verdict: 'SAME_PROPERTY' | 'DIFFERENT_PROPERTY' | 'UNCERTAIN';
  confidenceDelta: number;
  reasoning: string;
}

export interface MatchCandidateDecision {
  reviewId: string;
  leftRecordId: string;
  rightRecordId: string;
  leftRecord?: NormalizedSupplierRecord;
  rightRecord?: NormalizedSupplierRecord;
  proposedCanonicalId: string | null;
  confidenceScore: number;
  tier: ConfidenceTier;
  status: MatchStatus;
  breakdown: ScoreBreakdown;
  contradictions: string[];
  llmVerdict?: LlmMatchVerdict;
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface OverrideRule {
  ruleId: string;
  leftKey: string;
  rightKey: string;
  action: 'FORCE_LINK' | 'FORCE_SEPARATE';
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface RevalidationResult {
  offerId: string;
  canonicalId: string;
  supplier: SupplierName;
  status: 'CONFIRMED' | 'PRICE_CHANGED' | 'SOLD_OUT';
  previousTotalPrice: number;
  currentBasePrice: number;
  currentTaxesAndFees: number;
  currentTotalPrice: number;
  priceDelta: number;
  availability: AvailabilityStatus;
  fallbackOffer?: StandardizedOffer;
  message: string;
  checkedAt: string;
}

export interface TravelAddOn {
  id: string;
  kind: 'FLIGHT' | 'TRANSFER' | 'ACTIVITY';
  city: string;
  title: string;
  provider: string;
  timing: string;
  pricePerPerson: number;
  refundable: boolean;
  tags: string[];
}

export interface BookingAddonItem {
  addOnId: string;
  kind: 'FLIGHT' | 'TRANSFER' | 'ACTIVITY';
  title: string;
  price: number;
}

export interface BookingRecord {
  bookingId: string;
  voucherCode: string;
  canonicalId: string;
  propertyName: string;
  city: string;
  offerId: string;
  supplier: SupplierName;
  roomType: string;
  mealPlanLabel: string;
  cancellationType: CancellationType;
  cancellationLabel: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  children: number;
  hotelTotal: number;
  addOns: BookingAddonItem[];
  grandTotal: number;
  status: 'CONFIRMED' | 'MODIFIED' | 'CANCELLED' | 'DISRUPTED';
  disruptionNote?: string;
  history: { timestamp: string; event: string }[];
  createdAt: string;
}

export interface InventoryMetrics {
  totalRawRecords: number;
  canonicalPropertiesCount: number;
  duplicatesEliminated: number;
  deduplicationRatePct: number;
  multiSupplierCoveragePct: number;
  pendingReviewsCount: number;
  blockedContradictionsCount: number;
  totalOffersPreserved: number;
  averageSavingsPct: number;
  supplierBreakdown: {
    supplier: SupplierName;
    rawRecords: number;
    offersCount: number;
    linkedPct: number;
  }[];
}

export interface CopilotProposalAction {
  actionId: string;
  type:
    | 'BOOK_ITINERARY'
    | 'REBOOK_HOTEL'
    | 'MODIFY_DATES'
    | 'CANCEL_BOOKING'
    | 'RESOLVE_DISRUPTION';
  summary: string;
  implications: string[];
  estimatedCostDelta: number;
  payload: Record<string, unknown>;
}

export interface CopilotItineraryDraft {
  destination: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  budgetLimit: number;
  canonicalId: string;
  hotelName: string;
  supplier: SupplierName;
  offerId: string;
  roomType: string;
  mealPlanLabel: string;
  cancellationLabel: string;
  hotelTotal: number;
  flight?: TravelAddOn;
  transfer?: TravelAddOn;
  activities: TravelAddOn[];
  estimatedTotal: number;
  withinBudget: boolean;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  followUpQuestions?: string[];
  itinerary?: CopilotItineraryDraft;
  pendingAction?: CopilotProposalAction;
}
