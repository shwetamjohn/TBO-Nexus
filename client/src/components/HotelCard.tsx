import { useState } from 'react';
import { ChevronDown, ChevronUp, Heart, Layers, MapPin, ShieldCheck } from 'lucide-react';
import type {
  CanonicalProperty,
  NormalizedSupplierRecord,
  StandardizedOffer
} from '../../../shared/types.js';
import { api } from '../api/client.js';
import { formatInr, renderStars } from '../utils/format.js';

interface HotelCardProps {
  property: CanonicalProperty;
  defaultExpanded?: boolean;
  savedOfferIds: Set<string>;
  onToggleSave: (offerId: string) => void;
  onSelectOffer: (property: CanonicalProperty, offer: StandardizedOffer) => void;
}

export function HotelCard({
  property,
  defaultExpanded = false,
  savedOfferIds,
  onToggleSave,
  onSelectOffer
}: HotelCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [showProvenance, setShowProvenance] = useState(false);
  const [sourceRecords, setSourceRecords] = useState<NormalizedSupplierRecord[] | null>(null);

  const loadProvenance = async () => {
    const next = !showProvenance;
    setShowProvenance(next);
    if (next && !sourceRecords) {
      try {
        const res = await api.getHotelDetail(property.canonicalId);
        setSourceRecords(res.sourceRecords);
      } catch {
        setSourceRecords([]);
      }
    }
  };

  return (
    <article className="hotel-card">
      <div className="hotel-card-top">
        <div className="hotel-thumb">
          <img src={property.imageUrl} alt={property.canonicalName} loading="lazy" />
          <span className="offer-count-pill">
            <Layers size={12} />
            {property.offers.length}{' '}
            {property.offers.length === 1 ? 'Supplier Offer' : 'Supplier Offers'}
          </span>
        </div>

        <div className="hotel-meta">
          <h2>
            {property.canonicalName}
            <span className="stars" aria-label={`${property.starRating} stars`}>
              {renderStars(property.starRating)}
            </span>
          </h2>

          <div className="hotel-location">
            <MapPin size={13} color="#7c3aed" />
            <span>
              {property.city}, {property.country} · {property.addressLine}
            </span>
          </div>

          <p className="hotel-desc">{property.description}</p>

          <div className="chip-row">
            {property.amenities.slice(0, 4).map((amenity) => (
              <span key={amenity} className="chip">
                {amenity}
              </span>
            ))}
            {property.amenities.length > 4 && (
              <span className="chip">+{property.amenities.length - 4} more</span>
            )}
            <button
              type="button"
              className="chip chip-verified"
              style={{ cursor: 'pointer' }}
              onClick={loadProvenance}
              title="Inspect how supplier listings were merged into this canonical property"
            >
              <ShieldCheck size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {property.canonicalId} ·{' '}
              {property.verifiedByAdmin
                ? 'Admin verified'
                : `${Math.round(property.matchConfidence * 100)}% match`}
            </button>
          </div>
        </div>

        <div className="hotel-price-summary">
          <span className="price-from-label">from</span>
          <div className="price-hero">
            {formatInr(property.lowestTotalPrice)} <span>/ stay</span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '8px 14px', fontSize: 12.5 }}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Hide Offers' : 'Compare Offers'}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {showProvenance && (
        <div className="provenance-box">
          <strong>Canonical Identity {property.canonicalId}</strong> — merged from{' '}
          {property.supplierRecordIds.length} supplier feed record(s) preserving separate
          commercial offers:
          {sourceRecords && (
            <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {sourceRecords.map((rec) => (
                <span key={rec.recordId}>
                  <strong>{rec.supplier}</strong> ({rec.supplierHotelCode}): "{rec.rawName}" ·{' '}
                  {rec.rawAddress}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {expanded && (
        <div className="offer-table-wrap">
          <table className="offer-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Room Type</th>
                <th>Meal Plan</th>
                <th>Cancellation</th>
                <th>Base Price</th>
                <th>Taxes &amp; Fees</th>
                <th>Total Price</th>
                <th>Availability</th>
                <th>Select</th>
              </tr>
            </thead>
            <tbody>
              {property.offers.map((offer) => {
                const isBestValue = offer.offerId === property.bestValueOfferId;
                const isSaved = savedOfferIds.has(offer.offerId);
                const statusClass =
                  offer.availability === 'Available'
                    ? 'status-available'
                    : offer.availability === 'Limited'
                      ? 'status-limited'
                      : 'status-soldout';

                return (
                  <tr
                    key={offer.offerId}
                    className={isBestValue ? 'offer-row-best' : undefined}
                  >
                    <td>
                      <span className="supplier-tag">
                        <span className={`supplier-dot dot-${offer.supplier}`} />
                        {offer.supplier}
                      </span>
                      {isBestValue && (
                        <div style={{ fontSize: 10.5, color: '#6d28d9', fontWeight: 600 }}>
                          Best value
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{offer.rawRoomType}</div>
                      <div style={{ fontSize: 11, color: '#7d85a3' }}>
                        Tier: {offer.roomTier}
                      </div>
                    </td>
                    <td>{offer.mealPlanLabel}</td>
                    <td>{offer.cancellationLabel}</td>
                    <td>{formatInr(offer.basePrice)}</td>
                    <td>{formatInr(offer.taxesAndFees)}</td>
                    <td style={{ fontWeight: 700, color: '#6d28d9' }}>
                      {formatInr(offer.totalPrice)}
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass}`}>
                        {offer.availability}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={offer.availability === 'Sold Out'}
                          onClick={() => onSelectOffer(property, offer)}
                        >
                          Select
                        </button>
                        <button
                          type="button"
                          aria-label="Save offer"
                          onClick={() => onToggleSave(offer.offerId)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            color: isSaved ? '#db2777' : '#94a3b8'
                          }}
                        >
                          <Heart size={15} fill={isSaved ? '#db2777' : 'none'} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
