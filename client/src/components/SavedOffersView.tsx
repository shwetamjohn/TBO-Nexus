import type { CanonicalProperty, StandardizedOffer } from '../../../shared/types.js';
import { formatInr } from '../utils/format.js';

interface SavedOffersViewProps {
  items: Array<{ property: CanonicalProperty; offer: StandardizedOffer }>;
  onSelectOffer: (property: CanonicalProperty, offer: StandardizedOffer) => void;
  onRemoveSaved: (offerId: string) => void;
}

export function SavedOffersView({
  items,
  onSelectOffer,
  onRemoveSaved
}: SavedOffersViewProps) {
  return (
    <section className="page-body">
      <div className="results-heading">
        Saved Supplier Offers <span>({items.length})</span>
      </div>

      {items.length === 0 ? (
        <div className="hotel-card">
          No saved offers yet. Click the heart icon on any supplier row in Hotels &amp; Search to bookmark rates for a client quote.
        </div>
      ) : (
        items.map(({ property, offer }) => (
          <div key={offer.offerId} className="hotel-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{property.canonicalName}</div>
                <div style={{ fontSize: 13, color: '#58607e', marginTop: 2 }}>
                  {offer.supplier} · {offer.rawRoomType} · {offer.mealPlanLabel} ·{' '}
                  {offer.cancellationLabel}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 18, fontWeight: 700, color: '#6d28d9' }}>
                  {formatInr(offer.totalPrice)}
                </span>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => onSelectOffer(property, offer)}
                >
                  Revalidate &amp; Book
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onRemoveSaved(offer.offerId)}
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </section>
  );
}
