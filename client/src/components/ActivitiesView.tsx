import type { TravelAddOn } from '../../../shared/types.js';
import { formatInr } from '../utils/format.js';

interface ActivitiesViewProps {
  addOns: TravelAddOn[];
  onAskCopilot: (prompt: string) => void;
}

export function ActivitiesView({ addOns, onAskCopilot }: ActivitiesViewProps) {
  return (
    <section className="page-body">
      <div className="results-toolbar">
        <div className="results-heading">
          Flights, Transfers &amp; Sightseeing <span>({addOns.length} items)</span>
        </div>
      </div>

      <div className="kpi-grid">
        {addOns.map((item) => (
          <div key={item.id} className="kpi-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="chip chip-verified">{item.kind}</span>
              <span style={{ fontSize: 12, color: '#58607e' }}>{item.city}</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>{item.title}</div>
            <div style={{ fontSize: 12, color: '#58607e' }}>
              {item.provider} · {item.timing}
            </div>
            <div className="chip-row">
              {item.tags.map((t) => (
                <span key={t} className="chip">
                  {t}
                </span>
              ))}
            </div>
            <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
              <span style={{ fontWeight: 700, color: '#6d28d9' }}>
                {formatInr(item.pricePerPerson)}{' '}
                <span style={{ fontWeight: 400, fontSize: 11, color: '#64748b' }}>/ pax</span>
              </span>
              <button
                type="button"
                className="btn-outline"
                onClick={() =>
                  onAskCopilot(
                    `Plan a 3-night ${item.city} trip for 2 adults including ${item.title}`
                  )
                }
              >
                Package in Copilot
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
