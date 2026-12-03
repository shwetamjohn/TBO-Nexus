import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import type {
  BookingRecord,
  CanonicalProperty,
  RevalidationResult,
  StandardizedOffer,
  TravelAddOn
} from '../../../shared/types.js';
import { api } from '../api/client.js';
import { formatInr } from '../utils/format.js';
import type { SearchCriteria } from './HeroSearch.js';

interface RevalidateModalProps {
  property: CanonicalProperty;
  offer: StandardizedOffer;
  criteria: SearchCriteria;
  onClose: () => void;
  onBooked: (booking: BookingRecord) => void;
}

export function RevalidateModal({
  property,
  offer,
  criteria,
  onClose,
  onBooked
}: RevalidateModalProps) {
  const [activeOffer, setActiveOffer] = useState<StandardizedOffer>(offer);
  const [reval, setReval] = useState<RevalidationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [guestName, setGuestName] = useState('Jane Doe');
  const [addOns, setAddOns] = useState<TravelAddOn[]>([]);
  const [selectedAddOns, setSelectedAddOns] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  const runCheck = async (targetOfferId: string) => {
    setLoading(true);
    setError('');
    try {
      const [res, addonsRes] = await Promise.all([
        api.revalidateOffer(targetOfferId),
        api.getAddOns(property.city)
      ]);
      setReval(res);
      setAddOns(addonsRes.addOns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Revalidation failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runCheck(offer.offerId);
  }, [offer.offerId]);

  const switchToFallback = async () => {
    if (!reval?.fallbackOffer) return;
    setActiveOffer(reval.fallbackOffer);
    await runCheck(reval.fallbackOffer.offerId);
  };

  const toggleAddOn = (id: string) => {
    const next = new Set(selectedAddOns);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedAddOns(next);
  };

  const hotelTotal = (reval?.currentTotalPrice ?? activeOffer.totalPrice) * criteria.rooms;
  const addOnsTotal = addOns
    .filter((a) => selectedAddOns.has(a.id))
    .reduce((sum, a) => sum + a.pricePerPerson * criteria.adults, 0);

  const confirmBooking = async () => {
    setBookingBusy(true);
    setError('');
    try {
      const { booking } = await api.createBooking({
        offerId: activeOffer.offerId,
        guestName,
        checkIn: criteria.checkIn,
        checkOut: criteria.checkOut,
        rooms: criteria.rooms,
        adults: criteria.adults,
        children: criteria.children,
        addOnIds: Array.from(selectedAddOns)
      });
      onBooked(booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setBookingBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17 }}>{property.canonicalName}</h3>
            <div style={{ fontSize: 12.5, color: '#58607e' }}>
              {activeOffer.supplier} · {activeOffer.rawRoomType} · {activeOffer.mealPlanLabel}
            </div>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <RefreshCw size={15} /> Contacting {activeOffer.supplier} for live rate &amp; allotment check...
          </div>
        )}

        {reval && !loading && (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background:
                reval.status === 'CONFIRMED'
                  ? '#f0fdf4'
                  : reval.status === 'PRICE_CHANGED'
                    ? '#fffbeb'
                    : '#fef2f2',
              border: '1px solid #e2e8f0',
              fontSize: 13
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              {reval.status === 'CONFIRMED' ? (
                <CheckCircle2 size={16} color="#15803d" />
              ) : (
                <AlertTriangle
                  size={16}
                  color={reval.status === 'SOLD_OUT' ? '#b91c1c' : '#b45309'}
                />
              )}
              <span>
                {reval.status === 'CONFIRMED'
                  ? 'Supplier Rate Confirmed'
                  : reval.status === 'PRICE_CHANGED'
                    ? 'Live Supplier Price Adjusted'
                    : 'Allotment Sold Out'}
              </span>
            </div>
            <div style={{ marginTop: 4, color: '#334155' }}>{reval.message}</div>

            {reval.status === 'SOLD_OUT' && reval.fallbackOffer && (
              <button
                type="button"
                className="btn-primary"
                style={{ marginTop: 10, fontSize: 12.5, padding: '7px 12px' }}
                onClick={switchToFallback}
              >
                Switch to {reval.fallbackOffer.supplier} (
                {formatInr(reval.fallbackOffer.totalPrice)})
              </button>
            )}
          </div>
        )}

        {reval && reval.status !== 'SOLD_OUT' && (
          <>
            <label style={{ fontSize: 12.5 }}>
              <span style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Lead Traveler Name
              </span>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1'
                }}
              />
            </label>

            {addOns.length > 0 && (
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                  Optional Trip Packaging ({property.city})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                  {addOns.map((addon) => (
                    <label
                      key={addon.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '7px 10px',
                        border: '1px solid #e4e6f1',
                        borderRadius: 8,
                        fontSize: 12.5,
                        cursor: 'pointer'
                      }}
                    >
                      <span>
                        <input
                          type="checkbox"
                          checked={selectedAddOns.has(addon.id)}
                          onChange={() => toggleAddOn(addon.id)}
                          style={{ marginRight: 8 }}
                        />
                        <strong>[{addon.kind}]</strong> {addon.title}
                      </span>
                      <span style={{ fontWeight: 600 }}>
                        +{formatInr(addon.pricePerPerson * criteria.adults)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderTop: '1px solid #e4e6f1',
                paddingTop: 12
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  {criteria.rooms} room(s) · {criteria.adults} adult(s) · {criteria.checkIn} to{' '}
                  {criteria.checkOut}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#6d28d9' }}>
                  {formatInr(hotelTotal + addOnsTotal)}
                </div>
              </div>

              <button
                type="button"
                className="btn-primary"
                disabled={bookingBusy || loading}
                onClick={confirmBooking}
              >
                {bookingBusy ? 'Confirming...' : 'Confirm & Issue Voucher'}
              </button>
            </div>
          </>
        )}

        {error && <div style={{ color: '#b91c1c', fontSize: 12.5 }}>{error}</div>}
      </div>
    </div>
  );
}
