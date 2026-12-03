import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  ShieldAlert,
  Upload,
  X
} from 'lucide-react';
import type {
  InventoryMetrics,
  MatchCandidateDecision,
  OverrideRule
} from '../../../shared/types.js';
import { api } from '../api/client.js';

interface AdminPortalProps {
  onInventoryUpdated: () => void;
}

type AdminSubTab = 'queue' | 'traps' | 'ingest' | 'resolved';

export function AdminPortal({ onInventoryUpdated }: AdminPortalProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('queue');
  const [metrics, setMetrics] = useState<InventoryMetrics | null>(null);
  const [pending, setPending] = useState<MatchCandidateDecision[]>([]);
  const [resolved, setResolved] = useState<MatchCandidateDecision[]>([]);
  const [blockedTraps, setBlockedTraps] = useState<MatchCandidateDecision[]>([]);
  const [overrides, setOverrides] = useState<OverrideRule[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyReview, setBusyReview] = useState('');

  const [csvText, setCsvText] = useState('');
  const [ingestFeedback, setIngestFeedback] = useState('');
  const [ingestBusy, setIngestBusy] = useState(false);

  const loadData = useCallback(async () => {
    const [m, r] = await Promise.all([api.getAdminMetrics(), api.getAdminReviews()]);
    setMetrics(m);
    setPending(r.pending);
    setResolved(r.resolved);
    setBlockedTraps(r.blockedTraps);
    setOverrides(r.overrides);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const decide = async (reviewId: string, action: 'APPROVE' | 'REJECT') => {
    setBusyReview(reviewId);
    try {
      await api.submitAdminDecision(reviewId, action, notes[reviewId]);
      await loadData();
      onInventoryUpdated();
    } finally {
      setBusyReview('');
    }
  };

  const loadSampleCsv = async () => {
    const res = await api.getSampleCsv();
    setCsvText(res.csv);
  };

  const runIngestion = async () => {
    if (!csvText.trim()) return;
    setIngestBusy(true);
    setIngestFeedback('');
    try {
      const res = await api.ingestCsv(csvText);
      setIngestFeedback(
        `Ingested ${res.accepted} supplier record(s). Catalog now holds ${res.newCanonicalCount} canonical properties (${res.pendingReviewCount} awaiting review).`
      );
      await loadData();
      onInventoryUpdated();
    } catch (err) {
      setIngestFeedback(err instanceof Error ? err.message : 'Ingestion failed');
    } finally {
      setIngestBusy(false);
    }
  };

  return (
    <section className="page-body">
      <div className="results-toolbar">
        <div>
          <div className="results-heading">Admin Inventory &amp; Match Review Portal</div>
          <div style={{ fontSize: 13, color: '#58607e', marginTop: 2 }}>
            Audit medium-confidence matches, inspect geo-blocked traps, and ingest new supplier feeds.
          </div>
        </div>
      </div>

      {metrics && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Raw Supplier Records</div>
            <div className="kpi-value">{metrics.totalRawRecords}</div>
            <div className="kpi-sub">Unified into {metrics.canonicalPropertiesCount} canonical hotels</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Duplicates Consolidated</div>
            <div className="kpi-value">{metrics.duplicatesEliminated}</div>
            <div className="kpi-sub">{metrics.deduplicationRatePct}% catalog dedup rate</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Preserved Supplier Offers</div>
            <div className="kpi-value">{metrics.totalOffersPreserved}</div>
            <div className="kpi-sub">Avg {metrics.averageSavingsPct}% cross-supplier spread</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Review &amp; Safety Gates</div>
            <div className="kpi-value">
              {metrics.pendingReviewsCount} / {metrics.blockedContradictionsCount}
            </div>
            <div className="kpi-sub">Pending reviews / false traps blocked</div>
          </div>
        </div>
      )}

      {metrics && (
        <div className="offer-table-wrap" style={{ background: '#fff' }}>
          <table className="offer-table">
            <thead>
              <tr>
                <th>Supplier Feed</th>
                <th>Raw Property Records</th>
                <th>Preserved Offers</th>
                <th>Multi-Supplier Overlap</th>
              </tr>
            </thead>
            <tbody>
              {metrics.supplierBreakdown.map((s) => (
                <tr key={s.supplier}>
                  <td>
                    <span className="supplier-tag">
                      <span className={`supplier-dot dot-${s.supplier}`} />
                      {s.supplier}
                    </span>
                  </td>
                  <td>{s.rawRecords}</td>
                  <td>{s.offersCount}</td>
                  <td>{s.linkedPct}% linked to shared canonical properties</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          className={subTab === 'queue' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('queue')}
        >
          <AlertTriangle size={14} /> Review Queue ({pending.length})
        </button>
        <button
          type="button"
          className={subTab === 'traps' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('traps')}
        >
          <ShieldAlert size={14} /> Blocked False Positives ({blockedTraps.length})
        </button>
        <button
          type="button"
          className={subTab === 'ingest' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('ingest')}
        >
          <Upload size={14} /> Ingest CSV Feed
        </button>
        <button
          type="button"
          className={subTab === 'resolved' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('resolved')}
        >
          <Database size={14} /> Auto-Linked &amp; Overrides ({resolved.length})
        </button>
      </div>

      {subTab === 'queue' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {pending.length === 0 ? (
            <div className="hotel-card">
              All borderline pairs have been reviewed. Any new uncertain pairs from ingested feeds will appear here.
            </div>
          ) : (
            pending.map((item) => (
              <div key={item.reviewId} className="review-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    Uncertain Pair · {(item.confidenceScore * 100).toFixed(0)}% Confidence ·{' '}
                    {item.breakdown.distanceMeters}m apart
                  </div>
                  <span className="status-pill status-limited">MEDIUM CONFIDENCE — REVIEW</span>
                </div>

                <div className="compare-pair-grid">
                  {[item.leftRecord, item.rightRecord].map(
                    (rec, i) =>
                      rec && (
                        <div key={rec.recordId} className="record-box">
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                            <span className="supplier-tag">
                              <span className={`supplier-dot dot-${rec.supplier}`} />
                              {rec.supplier}
                            </span>
                            <span style={{ fontSize: 11.5, color: '#64748b' }}>
                              {rec.supplierHotelCode}
                            </span>
                          </div>
                          <div style={{ fontWeight: 700, marginBottom: 4 }}>{rec.rawName}</div>
                          <div>Address: {rec.rawAddress}</div>
                          <div>
                            Type: {rec.propertyType} · {rec.starRating}★ · Postal:{' '}
                            {rec.postalCode || 'missing'}
                          </div>
                          <div>
                            Phone: {rec.phoneNormalized || 'n/a'} · Coords: {rec.latitude},{' '}
                            {rec.longitude}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                            Record {i === 0 ? 'A' : 'B'} normalized: "{rec.normalizedName}"
                          </div>
                        </div>
                      )
                  )}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 10,
                    fontSize: 12
                  }}
                >
                  {[
                    ['Name Token-Set', item.breakdown.nameTokenSet],
                    ['Jaro-Winkler', item.breakdown.nameJaroWinkler],
                    ['Address Match', item.breakdown.addressSimilarity],
                    ['Geo Proximity', item.breakdown.geoScore],
                    ['Attributes', item.breakdown.attributeScore]
                  ].map(([label, val]) => (
                    <div key={String(label)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{label}</span>
                        <strong>{Math.round(Number(val) * 100)}%</strong>
                      </div>
                      <div className="score-bar-track">
                        <div
                          className="score-bar-fill"
                          style={{ width: `${Math.round(Number(val) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {item.contradictions.length > 0 && (
                  <div style={{ fontSize: 12.5, color: '#b45309' }}>
                    <strong>Guardrail flags:</strong> {item.contradictions.join(' · ')}
                  </div>
                )}

                {item.llmVerdict && (
                  <div className="provenance-box">
                    <strong>Tie-breaker ({item.llmVerdict.mode}):</strong>{' '}
                    {item.llmVerdict.verdict} — {item.llmVerdict.reasoning}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Optional audit note (saved as override rule)..."
                    value={notes[item.reviewId] ?? ''}
                    onChange={(e) =>
                      setNotes({ ...notes, [item.reviewId]: e.target.value })
                    }
                    style={{
                      flex: 1,
                      minWidth: 220,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: 12.5
                    }}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busyReview === item.reviewId}
                    onClick={() => decide(item.reviewId, 'APPROVE')}
                  >
                    <Check size={14} /> Approve &amp; Merge
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ color: '#b91c1c' }}
                    disabled={busyReview === item.reviewId}
                    onClick={() => decide(item.reviewId, 'REJECT')}
                  >
                    <X size={14} /> Keep Separate
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'traps' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {blockedTraps.map((trap) => (
            <div key={trap.reviewId} className="review-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong>
                  {trap.leftRecord?.rawName} ({trap.leftRecord?.supplier}) vs{' '}
                  {trap.rightRecord?.rawName} ({trap.rightRecord?.supplier})
                </strong>
                <span className="status-pill status-soldout">KEPT SEPARATE</span>
              </div>
              <div style={{ fontSize: 12.5, color: '#b91c1c' }}>
                {trap.contradictions.join(' · ')}
              </div>
              <div style={{ fontSize: 12, color: '#58607e' }}>
                Name token overlap was {Math.round(trap.breakdown.nameTokenSet * 100)}%, yet
                overall confidence dropped to {Math.round(trap.confidenceScore * 100)}% at{' '}
                {trap.breakdown.distanceMeters}m distance.
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'ingest' && (
        <div className="review-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Upload or Paste Supplier CSV Feed</div>
              <div style={{ fontSize: 12.5, color: '#58607e' }}>
                New rows pass through validation, standardization, Haversine blocking, and hybrid entity resolution.
              </div>
            </div>
            <button type="button" className="btn-outline" onClick={loadSampleCsv}>
              Load Sample Supplier CSV
            </button>
          </div>

          <textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="supplier,supplierHotelCode,name,address,city,country,postalCode,phone,starRating,propertyType,latitude,longitude,amenities,offerCode,roomType,mealPlan,cancellation,basePrice,taxesAndFees,availability"
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontFamily: 'monospace',
              fontSize: 12
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="btn-primary"
              disabled={ingestBusy || !csvText.trim()}
              onClick={runIngestion}
            >
              <Upload size={14} /> {ingestBusy ? 'Running Pipeline...' : 'Run Ingestion & Matching Pipeline'}
            </button>
            {ingestFeedback && (
              <span style={{ fontSize: 12.5, color: '#15803d', fontWeight: 600 }}>
                {ingestFeedback}
              </span>
            )}
          </div>
        </div>
      )}

      {subTab === 'resolved' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {overrides.length > 0 && (
            <div className="provenance-box">
              <strong>Active Admin Override Rules ({overrides.length}):</strong>{' '}
              {overrides.map((o) => `${o.leftKey} ↔ ${o.rightKey} [${o.action}]`).join(' · ')}
            </div>
          )}
          {resolved.map((item) => (
            <div key={item.reviewId} className="review-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong>
                  {item.leftRecord?.rawName} ({item.leftRecord?.supplier}) ↔{' '}
                  {item.rightRecord?.rawName} ({item.rightRecord?.supplier})
                </strong>
                <span
                  className={`status-pill ${
                    item.status === 'REJECTED' ? 'status-soldout' : 'status-available'
                  }`}
                >
                  {item.status} ({Math.round(item.confidenceScore * 100)}%)
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#58607e' }}>
                Distance: {item.breakdown.distanceMeters}m · Name Token-Set:{' '}
                {Math.round(item.breakdown.nameTokenSet * 100)}% · Address:{' '}
                {Math.round(item.breakdown.addressSimilarity * 100)}%
                {item.reviewNote ? ` · Note: ${item.reviewNote}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
