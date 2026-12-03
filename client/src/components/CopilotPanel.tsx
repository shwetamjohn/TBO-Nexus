import { useEffect, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import type {
  BookingRecord,
  CopilotItineraryDraft,
  CopilotMessage,
  CopilotProposalAction
} from '../../../shared/types.js';
import { api } from '../api/client.js';
import { formatInr } from '../utils/format.js';

interface CopilotPanelProps {
  initialPrompt?: string;
  onActionExecuted: (booking?: BookingRecord) => void;
}

const STARTER_PROMPTS = [
  'Plan a 3-night Dubai trip for 2 adults under ₹1,10,000 with flights and desert safari',
  'Beachfront Dubai stay with free cancellation and airport transfer',
  'Show voucher for BK-2026-7410',
  'Flight delayed for BK-2026-7410, help reschedule or rebook'
];

export function CopilotPanel({ initialPrompt, onActionExecuted }: CopilotPanelProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      text:
        'Hi Jane — I am connected to the unified TBO Nexus inventory and active bookings. Ask me to assemble a multi-supplier itinerary within a client budget, check a voucher, or handle a post-booking disruption.',
      followUpQuestions: STARTER_PROMPTS
    }
  ]);
  const [input, setInput] = useState('');
  const [activeDraft, setActiveDraft] = useState<CopilotItineraryDraft | undefined>();
  const [busy, setBusy] = useState(false);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    const userMsg: CopilotMessage = {
      id: `U-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString()
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);

    try {
      const { reply } = await api.copilotChat(trimmed, activeDraft);
      if (reply.itinerary) setActiveDraft(reply.itinerary);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ERR-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          text: err instanceof Error ? err.message : 'Unable to reach Copilot service.'
        }
      ]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      void sendMessage(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const confirmAction = async (action: CopilotProposalAction) => {
    setBusy(true);
    try {
      const res = await api.copilotConfirm(action);
      setMessages((prev) => [
        ...prev,
        {
          id: `CONF-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          text: res.message
        }
      ]);
      onActionExecuted(res.booking);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `CERR-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          text: err instanceof Error ? err.message : 'Action failed.'
        }
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page-body">
      <div className="results-toolbar">
        <div>
          <div className="results-heading">Travel Agent Copilot</div>
          <div style={{ fontSize: 13, color: '#58607e', marginTop: 2 }}>
            Build end-to-end trips from canonical inventory and execute confirmed post-booking changes.
          </div>
        </div>
      </div>

      <div className="copilot-layout">
        <div className="chat-panel">
          <div className="chat-messages">
            {messages.map((msg) => (
              <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className={`chat-bubble ${msg.role}`}>{msg.text}</div>

                {msg.pendingAction && (
                  <div
                    className="provenance-box"
                    style={{ maxWidth: '88%', background: '#faf5ff', borderColor: '#c4b5fd' }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      Confirmation Required: {msg.pendingAction.summary}
                    </div>
                    <ul style={{ margin: '4px 0 10px 18px', padding: 0 }}>
                      {msg.pendingAction.implications.map((imp) => (
                        <li key={imp}>{imp}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ fontSize: 12.5, padding: '7px 14px' }}
                      disabled={busy}
                      onClick={() => confirmAction(msg.pendingAction!)}
                    >
                      <CheckCircle2 size={14} /> Confirm &amp; Execute
                    </button>
                  </div>
                )}

                {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                  <div className="chip-row">
                    {msg.followUpQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="chip"
                        style={{ cursor: 'pointer' }}
                        onClick={() => sendMessage(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
          >
            <input
              type="text"
              placeholder="Ask Copilot to plan, refine budget, check a voucher, or handle a flight delay..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={busy || !input.trim()}>
              <Send size={14} /> Send
            </button>
          </form>
        </div>

        <aside className="hotel-card">
          <div style={{ fontWeight: 700, fontSize: 15 }}>Live Itinerary Cost Sheet</div>
          {!activeDraft ? (
            <div style={{ fontSize: 13, color: '#58607e', lineHeight: 1.5 }}>
              Start a planning request in the chat to assemble a live hotel + flight + transfer + sightseeing quote from TBO Nexus.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Destination</span>
                <strong>
                  {activeDraft.destination} ({activeDraft.nights} nights · {activeDraft.adults} pax)
                </strong>
              </div>
              <div className="record-box">
                <div style={{ fontWeight: 700 }}>{activeDraft.hotelName}</div>
                <div style={{ color: '#58607e', fontSize: 12 }}>
                  Supplier: {activeDraft.supplier} · {activeDraft.roomType}
                </div>
                <div style={{ color: '#58607e', fontSize: 12 }}>
                  {activeDraft.mealPlanLabel} · {activeDraft.cancellationLabel}
                </div>
                <div style={{ fontWeight: 700, color: '#6d28d9', marginTop: 4 }}>
                  {formatInr(activeDraft.hotelTotal)}
                </div>
              </div>

              {activeDraft.flight && (
                <div className="record-box">
                  <div style={{ fontWeight: 600 }}>Flight: {activeDraft.flight.title}</div>
                  <div style={{ fontSize: 12, color: '#58607e' }}>
                    {activeDraft.flight.timing} ·{' '}
                    {formatInr(activeDraft.flight.pricePerPerson * activeDraft.adults)}
                  </div>
                </div>
              )}

              {activeDraft.transfer && (
                <div className="record-box">
                  <div style={{ fontWeight: 600 }}>Transfer: {activeDraft.transfer.title}</div>
                  <div style={{ fontSize: 12, color: '#58607e' }}>
                    {formatInr(activeDraft.transfer.pricePerPerson * activeDraft.adults)}
                  </div>
                </div>
              )}

              {activeDraft.activities.map((act) => (
                <div key={act.id} className="record-box">
                  <div style={{ fontWeight: 600 }}>Activity: {act.title}</div>
                  <div style={{ fontSize: 12, color: '#58607e' }}>
                    {act.timing} · {formatInr(act.pricePerPerson * activeDraft.adults)}
                  </div>
                </div>
              ))}

              <div
                style={{
                  borderTop: '1px solid #e4e6f1',
                  paddingTop: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>
                    Budget cap: {formatInr(activeDraft.budgetLimit)}
                  </div>
                  <div style={{ fontSize: 19, fontWeight: 700, color: '#6d28d9' }}>
                    {formatInr(activeDraft.estimatedTotal)}
                  </div>
                </div>
                <span
                  className={`status-pill ${
                    activeDraft.withinBudget ? 'status-available' : 'status-limited'
                  }`}
                >
                  {activeDraft.withinBudget ? 'Within Budget' : 'Over Budget'}
                </span>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
