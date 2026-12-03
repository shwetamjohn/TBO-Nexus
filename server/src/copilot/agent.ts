import type {
  BookingRecord,
  CanonicalProperty,
  CopilotItineraryDraft,
  CopilotMessage,
  CopilotProposalAction,
  StandardizedOffer
} from '../../../shared/types.js';
import { inventoryStore } from '../store/inventoryStore.js';

interface ParsedIntent {
  destination?: string;
  budget?: number;
  adults?: number;
  nights?: number;
  freeCancelOnly: boolean;
  beachfront: boolean;
  includeFlights: boolean;
  includeTransfer: boolean;
  interests: string[];
  bookingRef?: string;
  wantsVoucher: boolean;
  wantsCancel: boolean;
  wantsModifyOrRebook: boolean;
  wantsDisruptionHelp: boolean;
  wantsLowerCost: boolean;
}

function parseDestination(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('abu dhabi')) return 'Abu Dhabi';
  if (lower.includes('singapore')) return 'Singapore';
  if (lower.includes('dubai')) return 'Dubai';
  return undefined;
}

function parseBudget(text: string): number | undefined {
  const cleaned = text.replace(/,/g, '');
  const lakhMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|l)\b/i);
  if (lakhMatch) return Math.round(Number(lakhMatch[1]) * 100_000);

  const kMatch = cleaned.match(/(?:₹|rs\.?|inr|under|budget|max)?\s*(\d{2,3})\s*k\b/i);
  if (kMatch) return Number(kMatch[1]) * 1000;

  const numMatch = cleaned.match(/(?:₹|rs\.?|inr|under|budget|within)\s*(\d{4,6})/i);
  if (numMatch) return Number(numMatch[1]);

  return undefined;
}

function parseIntent(message: string, previousDraft?: CopilotItineraryDraft): ParsedIntent {
  const lower = message.toLowerCase();
  const bookingMatch = message.match(/\b(BK-2026-\d{4}|TBO-VCH-\d{5})\b/i);
  const adultsMatch = lower.match(/(\d+)\s*(?:adult|guest|people|pax|traveller|traveler)/);
  const nightsMatch = lower.match(/(\d+)\s*night/);

  const interests: string[] = [];
  if (lower.includes('desert') || lower.includes('safari')) interests.push('desert');
  if (lower.includes('burj') || lower.includes('city') || lower.includes('sightseeing'))
    interests.push('sightseeing');
  if (lower.includes('cruise') || lower.includes('dinner') || lower.includes('marina'))
    interests.push('waterfront');
  if (lower.includes('culture') || lower.includes('museum') || lower.includes('louvre'))
    interests.push('culture');

  return {
    destination: parseDestination(message) ?? previousDraft?.destination,
    budget: parseBudget(message) ?? previousDraft?.budgetLimit,
    adults: adultsMatch ? Math.max(1, Number(adultsMatch[1])) : previousDraft?.adults,
    nights: nightsMatch ? Math.max(1, Number(nightsMatch[1])) : previousDraft?.nights,
    freeCancelOnly:
      lower.includes('free cancel') ||
      lower.includes('refundable') ||
      lower.includes('flexible'),
    beachfront:
      lower.includes('beach') || lower.includes('resort') || lower.includes('palm'),
    includeFlights:
      lower.includes('flight') || lower.includes('fly') || lower.includes('package') || lower.includes('plan'),
    includeTransfer:
      lower.includes('transfer') || lower.includes('pickup') || lower.includes('airport') || lower.includes('plan'),
    interests,
    bookingRef: bookingMatch ? bookingMatch[1].toUpperCase() : undefined,
    wantsVoucher:
      lower.includes('voucher') ||
      lower.includes('confirmation') ||
      lower.includes('reservation') ||
      lower.includes('my booking'),
    wantsCancel: lower.includes('cancel'),
    wantsModifyOrRebook:
      lower.includes('modify') ||
      lower.includes('change date') ||
      lower.includes('rebook') ||
      lower.includes('switch hotel') ||
      lower.includes('upgrade'),
    wantsDisruptionHelp:
      lower.includes('delay') ||
      lower.includes('disrupt') ||
      lower.includes('missed') ||
      lower.includes('reschedule'),
    wantsLowerCost:
      lower.includes('cheaper') ||
      lower.includes('lower') ||
      lower.includes('reduce') ||
      lower.includes('save')
  };
}

function pickOfferForProperty(
  prop: CanonicalProperty,
  freeCancelOnly: boolean
): StandardizedOffer | undefined {
  const available = prop.offers.filter((o) => o.availability !== 'Sold Out');
  const pool = freeCancelOnly
    ? available.filter((o) => o.cancellationType === 'FREE_CANCELLATION')
    : available;
  if (pool.length === 0) return available[0];
  return (
    pool.find((o) => o.offerId === prop.bestValueOfferId) ??
    pool[0]
  );
}

function buildItinerary(intent: ParsedIntent): {
  draft: CopilotItineraryDraft;
  alternativesCount: number;
} | null {
  const destination = intent.destination ?? 'Dubai';
  const adults = intent.adults ?? 2;
  const nights = intent.nights ?? 3;
  const budgetLimit = intent.budget ?? (intent.wantsLowerCost ? 85000 : 120000);

  let candidates = inventoryStore.searchProperties({
    city: destination,
    freeCancelOnly: intent.freeCancelOnly,
    sortBy: intent.wantsLowerCost ? 'lowest_price' : 'best_value'
  });

  if (intent.beachfront) {
    const beachMatches = candidates.filter(
      (p) =>
        p.propertyType === 'Resort' ||
        p.amenities.some((a) => a.toLowerCase().includes('beach'))
    );
    if (beachMatches.length > 0) candidates = beachMatches;
  }

  if (candidates.length === 0) return null;

  const cityAddOns = inventoryStore.getAddOns(destination);
  const flights = cityAddOns
    .filter((a) => a.kind === 'FLIGHT')
    .sort((a, b) => a.pricePerPerson - b.pricePerPerson);
  const transfer = cityAddOns.find((a) => a.kind === 'TRANSFER');
  const activitiesPool = cityAddOns.filter((a) => a.kind === 'ACTIVITY');

  // Choose hotel + add-on combination that best fits the requested budget
  let chosenProp = candidates[0];
  let chosenOffer = pickOfferForProperty(chosenProp, intent.freeCancelOnly);

  const selectedFlight = intent.includeFlights
    ? intent.wantsLowerCost
      ? flights[0]
      : flights[flights.length - 1] ?? flights[0]
    : undefined;
  const selectedTransfer = intent.includeTransfer ? transfer : undefined;

  let chosenActivities = activitiesPool.filter((act) =>
    intent.interests.some((tag) =>
      act.tags.some((t) => t.toLowerCase().includes(tag)) ||
      act.title.toLowerCase().includes(tag)
    )
  );
  if (chosenActivities.length === 0 && activitiesPool.length > 0) {
    chosenActivities = [activitiesPool[0]];
  }
  if (intent.wantsLowerCost && chosenActivities.length > 1) {
    chosenActivities = chosenActivities.slice(0, 1);
  }

  const fixedAddOnCost =
    ((selectedFlight?.pricePerPerson ?? 0) +
      (selectedTransfer?.pricePerPerson ?? 0) +
      chosenActivities.reduce((s, a) => s + a.pricePerPerson, 0)) *
    adults;

  for (const prop of candidates) {
    const offer = pickOfferForProperty(prop, intent.freeCancelOnly);
    if (!offer) continue;
    if (offer.totalPrice + fixedAddOnCost <= budgetLimit) {
      chosenProp = prop;
      chosenOffer = offer;
      break;
    }
  }

  if (!chosenOffer) return null;

  const estimatedTotal = chosenOffer.totalPrice + fixedAddOnCost;
  return {
    alternativesCount: candidates.length,
    draft: {
      destination,
      checkIn: '2026-12-15',
      checkOut: `2026-12-${15 + nights}`,
      nights,
      adults,
      budgetLimit,
      canonicalId: chosenProp.canonicalId,
      hotelName: chosenProp.canonicalName,
      supplier: chosenOffer.supplier,
      offerId: chosenOffer.offerId,
      roomType: chosenOffer.rawRoomType,
      mealPlanLabel: chosenOffer.mealPlanLabel,
      cancellationLabel: chosenOffer.cancellationLabel,
      hotelTotal: chosenOffer.totalPrice,
      flight: selectedFlight,
      transfer: selectedTransfer,
      activities: chosenActivities,
      estimatedTotal,
      withinBudget: estimatedTotal <= budgetLimit
    }
  };
}

function resolveTargetBooking(bookingRef?: string): BookingRecord | undefined {
  if (bookingRef) {
    return inventoryStore.getBookingById(bookingRef);
  }
  return inventoryStore.getBookings()[0];
}

export function handleCopilotTurn(
  message: string,
  previousDraft?: CopilotItineraryDraft
): CopilotMessage {
  const intent = parseIntent(message, previousDraft);
  const now = new Date().toISOString();
  const id = `MSG-${Date.now()}`;

  // 1. Post-booking workflows: disruption, cancellation, modification, or voucher lookup
  if (
    intent.wantsDisruptionHelp ||
    intent.wantsCancel ||
    intent.wantsModifyOrRebook ||
    (intent.wantsVoucher && !parseDestination(message))
  ) {
    const booking = resolveTargetBooking(intent.bookingRef);
    if (!booking) {
      return {
        id,
        role: 'assistant',
        timestamp: now,
        text: 'I could not locate an active booking on file. Share a booking ID (like BK-2026-7410) or ask me to build a new trip itinerary.',
        followUpQuestions: ['Plan a 3-night Dubai trip under ₹1,00,000']
      };
    }

    if (intent.wantsCancel) {
      const isFree = booking.cancellationType === 'FREE_CANCELLATION';
      const penalty = isFree ? 0 : Math.round(booking.hotelTotal * 0.4);
      const refund = Math.max(0, booking.grandTotal - penalty);

      const action: CopilotProposalAction = {
        actionId: `ACT-${Date.now()}`,
        type: 'CANCEL_BOOKING',
        summary: `Cancel booking ${booking.bookingId} (${booking.propertyName})`,
        implications: [
          `Policy on file: ${booking.cancellationLabel}`,
          isFree
            ? `Full refund of ₹${refund.toLocaleString('en-IN')} with ₹0 supplier penalty.`
            : `Non-refundable tariff incurs ₹${penalty.toLocaleString('en-IN')} fee; ₹${refund.toLocaleString('en-IN')} refunded.`
        ],
        estimatedCostDelta: -refund,
        payload: {
          bookingId: booking.bookingId,
          reason: 'Agent-confirmed cancellation via Copilot'
        }
      };

      return {
        id,
        role: 'assistant',
        timestamp: now,
        text: `Before I cancel ${booking.bookingId} (${booking.propertyName}, ${booking.supplier}), please review the policy impact below and confirm:`,
        pendingAction: action
      };
    }

    if (intent.wantsDisruptionHelp || intent.wantsModifyOrRebook) {
      const sameCityProps = inventoryStore.searchProperties({
        city: booking.city,
        freeCancelOnly: true
      });
      const alternateProp =
        sameCityProps.find((p) => p.canonicalId !== booking.canonicalId) ??
        sameCityProps[0];
      const alternateOffer = alternateProp
        ? pickOfferForProperty(alternateProp, true)
        : undefined;

      if (!alternateProp || !alternateOffer) {
        return {
          id,
          role: 'assistant',
          timestamp: now,
          text: `I checked ${booking.bookingId} (${booking.propertyName}), and no alternate free-cancellation supplier rooms are open in ${booking.city} right now.`
        };
      }

      const delta = alternateOffer.totalPrice * booking.rooms - booking.hotelTotal;
      const action: CopilotProposalAction = {
        actionId: `ACT-${Date.now()}`,
        type: intent.wantsDisruptionHelp ? 'RESOLVE_DISRUPTION' : 'REBOOK_HOTEL',
        summary: `Rebook ${booking.bookingId} to ${alternateProp.canonicalName} via ${alternateOffer.supplier}`,
        implications: [
          `Current booking (${booking.supplier}) policy: ${booking.cancellationLabel}`,
          `New room: ${alternateOffer.rawRoomType} (${alternateOffer.mealPlanLabel})`,
          delta <= 0
            ? `Saves ₹${Math.abs(delta).toLocaleString('en-IN')} compared to current hotel tariff.`
            : `Price difference: +₹${delta.toLocaleString('en-IN')} total.`
        ],
        estimatedCostDelta: delta,
        payload: {
          bookingId: booking.bookingId,
          newOfferId: alternateOffer.offerId,
          checkIn: intent.wantsDisruptionHelp ? '2026-12-16' : booking.checkIn,
          checkOut: intent.wantsDisruptionHelp ? '2026-12-19' : booking.checkOut
        }
      };

      return {
        id,
        role: 'assistant',
        timestamp: now,
        text: intent.wantsDisruptionHelp
          ? `I pulled ${booking.bookingId} (${booking.propertyName}). Since the current rate has ${booking.cancellationLabel.toLowerCase()}, I can shift check-in by 1 day and move the client to ${alternateProp.canonicalName} (${alternateOffer.supplier}) without losing confirmed allotment. Confirm to execute:`
          : `I found a flexible rebooking option for ${booking.bookingId} at ${alternateProp.canonicalName} via ${alternateOffer.supplier}. Please confirm if you want me to update the reservation:`,
        pendingAction: action
      };
    }

    return {
      id,
      role: 'assistant',
      timestamp: now,
      text: [
        `Voucher ${booking.voucherCode} (${booking.bookingId}) — Status: ${booking.status}`,
        `Property: ${booking.propertyName} (${booking.city}) via ${booking.supplier}`,
        `Stay: ${booking.checkIn} to ${booking.checkOut} (${booking.nights} nights, ${booking.adults} adults)`,
        `Room & Terms: ${booking.roomType} · ${booking.mealPlanLabel} · ${booking.cancellationLabel}`,
        `Total Paid: ₹${booking.grandTotal.toLocaleString('en-IN')}`
      ].join('\n'),
      followUpQuestions: [
        `Rebook ${booking.bookingId} to another flexible hotel`,
        `Flight delayed for ${booking.bookingId}, help reschedule`,
        `Cancel ${booking.bookingId}`
      ]
    };
  }

  // 2. Planning / Itinerary discovery flow
  const hasExplicitPlanningCue =
    Boolean(parseDestination(message)) ||
    Boolean(previousDraft) ||
    Boolean(intent.budget) ||
    intent.beachfront ||
    intent.includeFlights;

  if (!hasExplicitPlanningCue) {
    return {
      id,
      role: 'assistant',
      timestamp: now,
      text: 'Tell me the destination, rough dates, traveler count, and budget—or paste a booking ID like BK-2026-7410 to retrieve vouchers or handle a disruption.',
      followUpQuestions: [
        'Plan a 3-night Dubai trip for 2 adults under ₹1,10,000 with desert safari',
        'Beachfront Dubai stay with free cancellation and flights',
        'Show voucher for BK-2026-7410'
      ]
    };
  }

  const built = buildItinerary(intent);
  if (!built) {
    return {
      id,
      role: 'assistant',
      timestamp: now,
      text: 'No unified properties matched those exact constraints. Try relaxing the free-cancellation filter or increasing the budget.',
      followUpQuestions: ['Show all Dubai options without cancellation filter']
    };
  }

  const { draft, alternativesCount } = built;
  const revalidation = inventoryStore.revalidateOffer(draft.offerId);
  if (revalidation && revalidation.status === 'PRICE_CHANGED') {
    draft.hotelTotal = revalidation.currentTotalPrice;
    draft.estimatedTotal =
      draft.hotelTotal +
      ((draft.flight?.pricePerPerson ?? 0) +
        (draft.transfer?.pricePerPerson ?? 0) +
        draft.activities.reduce((s, a) => s + a.pricePerPerson, 0)) *
        draft.adults;
    draft.withinBudget = draft.estimatedTotal <= draft.budgetLimit;
  }

  const addOnIds: string[] = [
    ...(draft.flight ? [draft.flight.id] : []),
    ...(draft.transfer ? [draft.transfer.id] : []),
    ...draft.activities.map((a) => a.id)
  ];

  const action: CopilotProposalAction = {
    actionId: `ACT-${Date.now()}`,
    type: 'BOOK_ITINERARY',
    summary: `Book ${draft.hotelName} (${draft.supplier}) + ${addOnIds.length} trip add-ons`,
    implications: [
      `Validated live ${draft.supplier} rate: ₹${draft.hotelTotal.toLocaleString('en-IN')} (${draft.cancellationLabel})`,
      `Estimated grand total for ${draft.adults} adults: ₹${draft.estimatedTotal.toLocaleString('en-IN')}`,
      draft.withinBudget
        ? `Within your ₹${draft.budgetLimit.toLocaleString('en-IN')} target budget.`
        : `Exceeds target budget by ₹${(draft.estimatedTotal - draft.budgetLimit).toLocaleString('en-IN')}.`
    ],
    estimatedCostDelta: draft.estimatedTotal,
    payload: {
      offerId: draft.offerId,
      guestName: 'Jane Doe',
      checkIn: draft.checkIn,
      checkOut: draft.checkOut,
      rooms: 1,
      adults: draft.adults,
      children: 0,
      addOnIds
    }
  };

  const budgetNote = draft.withinBudget
    ? `Fits under ₹${draft.budgetLimit.toLocaleString('en-IN')}`
    : `₹${(draft.estimatedTotal - draft.budgetLimit).toLocaleString('en-IN')} over target—say "make it cheaper" to trim`;

  return {
    id,
    role: 'assistant',
    timestamp: now,
    text: `I compared ${alternativesCount} unified properties in ${draft.destination} and selected ${draft.hotelName} via ${draft.supplier} (${draft.mealPlanLabel}, ${draft.cancellationLabel}). ${budgetNote}.`,
    itinerary: draft,
    pendingAction: action,
    followUpQuestions: [
      'Make it cheaper with free cancellation',
      'Switch to a beachfront resort',
      'Try Abu Dhabi instead'
    ]
  };
}

export function executeCopilotAction(action: CopilotProposalAction): {
  ok: boolean;
  message: string;
  booking?: BookingRecord;
} {
  if (action.type === 'BOOK_ITINERARY') {
    const p = action.payload as {
      offerId: string;
      guestName: string;
      checkIn: string;
      checkOut: string;
      rooms: number;
      adults: number;
      children: number;
      addOnIds: string[];
    };
    const booking = inventoryStore.createBooking(p);
    if (!booking) {
      return {
        ok: false,
        message: 'Supplier rate could not be confirmed (sold out or unavailable).'
      };
    }
    return {
      ok: true,
      message: `Booked! Voucher ${booking.voucherCode} issued for ${booking.propertyName} via ${booking.supplier}.`,
      booking
    };
  }

  if (action.type === 'CANCEL_BOOKING') {
    const p = action.payload as { bookingId: string; reason?: string };
    const result = inventoryStore.cancelBooking(p.bookingId, p.reason);
    if (!result) return { ok: false, message: 'Booking not found.' };
    return {
      ok: true,
      message: `Cancelled ${result.booking.bookingId}. Refund ₹${result.refundAmount.toLocaleString('en-IN')} processed (fee ₹${result.penaltyAmount.toLocaleString('en-IN')}).`,
      booking: result.booking
    };
  }

  if (action.type === 'REBOOK_HOTEL' || action.type === 'RESOLVE_DISRUPTION' || action.type === 'MODIFY_DATES') {
    const p = action.payload as {
      bookingId: string;
      newOfferId?: string;
      checkIn?: string;
      checkOut?: string;
    };
    const updated = inventoryStore.modifyBooking(p.bookingId, {
      newOfferId: p.newOfferId,
      checkIn: p.checkIn,
      checkOut: p.checkOut
    });
    if (!updated) return { ok: false, message: 'Could not modify booking.' };
    return {
      ok: true,
      message: `Updated ${updated.bookingId} -> ${updated.propertyName} (${updated.supplier}, ${updated.checkIn} to ${updated.checkOut}).`,
      booking: updated
    };
  }

  return { ok: false, message: 'Unsupported action type.' };
}
