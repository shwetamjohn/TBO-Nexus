import type {
  BookingRecord,
  CanonicalProperty,
  CopilotItineraryDraft,
  CopilotMessage,
  CopilotProposalAction,
  InventoryMetrics,
  MatchCandidateDecision,
  NormalizedSupplierRecord,
  OverrideRule,
  RevalidationResult,
  StandardizedOffer,
  TravelAddOn
} from '../../../shared/types.js';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  searchHotels(params: {
    city?: string;
    q?: string;
    sortBy?: string;
    minStars?: number;
    freeCancelOnly?: boolean;
    mealPlan?: string;
  }) {
    const qs = new URLSearchParams();
    if (params.city) qs.set('city', params.city);
    if (params.q) qs.set('q', params.q);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.minStars) qs.set('minStars', String(params.minStars));
    if (params.freeCancelOnly) qs.set('freeCancelOnly', 'true');
    if (params.mealPlan && params.mealPlan !== 'ALL') qs.set('mealPlan', params.mealPlan);

    return request<{
      destinations: string[];
      total: number;
      properties: CanonicalProperty[];
    }>(`/api/hotels?${qs.toString()}`);
  },

  getHotelDetail(canonicalId: string) {
    return request<{
      property: CanonicalProperty;
      sourceRecords: NormalizedSupplierRecord[];
    }>(`/api/hotels/${encodeURIComponent(canonicalId)}`);
  },

  revalidateOffer(offerId: string) {
    return request<RevalidationResult>(
      `/api/offers/${encodeURIComponent(offerId)}/revalidate`,
      { method: 'POST' }
    );
  },

  getSavedOffers() {
    return request<{
      items: Array<{ property: CanonicalProperty; offer: StandardizedOffer }>;
    }>('/api/saved');
  },

  toggleSavedOffer(offerId: string) {
    return request<{ saved: boolean; savedIds: string[] }>(
      `/api/saved/${encodeURIComponent(offerId)}/toggle`,
      { method: 'POST' }
    );
  },

  getAddOns(city?: string) {
    const qs = city && city !== 'All' ? `?city=${encodeURIComponent(city)}` : '';
    return request<{ addOns: TravelAddOn[] }>(`/api/addons${qs}`);
  },

  getBookings() {
    return request<{ bookings: BookingRecord[] }>('/api/bookings');
  },

  createBooking(payload: {
    offerId: string;
    guestName: string;
    checkIn: string;
    checkOut: string;
    rooms: number;
    adults: number;
    children?: number;
    addOnIds?: string[];
  }) {
    return request<{ booking: BookingRecord }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  modifyBooking(id: string, payload: { checkIn?: string; checkOut?: string; newOfferId?: string }) {
    return request<{ booking: BookingRecord }>(`/api/bookings/${id}/modify`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  cancelBooking(id: string, reason: string) {
    return request<{ booking: BookingRecord; refundAmount: number; penaltyAmount: number }>(
      `/api/bookings/${id}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason })
      }
    );
  },

  flagDisruption(id: string, note: string) {
    return request<{ booking: BookingRecord }>(`/api/bookings/${id}/disruption`, {
      method: 'POST',
      body: JSON.stringify({ note })
    });
  },

  getAdminMetrics() {
    return request<InventoryMetrics>('/api/admin/metrics');
  },

  getAdminReviews() {
    return request<{
      pending: MatchCandidateDecision[];
      resolved: MatchCandidateDecision[];
      blockedTraps: MatchCandidateDecision[];
      overrides: OverrideRule[];
    }>('/api/admin/reviews');
  },

  getSampleCsv() {
    return request<{ csv: string }>('/api/admin/sample-csv');
  },

  submitAdminDecision(reviewId: string, action: 'APPROVE' | 'REJECT', note?: string) {
    return request<{ decision: MatchCandidateDecision; metrics: InventoryMetrics }>(
      '/api/admin/decisions',
      {
        method: 'POST',
        body: JSON.stringify({ reviewId, action, note })
      }
    );
  },

  ingestCsv(csv: string) {
    return request<{
      accepted: number;
      rejected: Array<{ code: string; errors: string[] }>;
      newCanonicalCount: number;
      pendingReviewCount: number;
      parseErrors: string[];
    }>('/api/ingest', {
      method: 'POST',
      body: JSON.stringify({ format: 'csv', csv })
    });
  },

  copilotChat(message: string, previousDraft?: CopilotItineraryDraft) {
    return request<{ reply: CopilotMessage }>('/api/copilot/chat', {
      method: 'POST',
      body: JSON.stringify({ message, previousDraft })
    });
  },

  copilotConfirm(action: CopilotProposalAction) {
    return request<{ ok: boolean; message: string; booking?: BookingRecord }>(
      '/api/copilot/confirm',
      {
        method: 'POST',
        body: JSON.stringify({ action })
      }
    );
  }
};
