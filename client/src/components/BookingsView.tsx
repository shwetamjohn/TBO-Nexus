import { useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, RefreshCw, XCircle } from 'lucide-react';
import type { BookingRecord } from '../../../shared/types.js';
import { api } from '../api/client.js';
import { formatInr } from '../utils/format.js';

interface BookingsViewProps {
  bookings: BookingRecord[];
  onRefresh: () => void;
  onOpenCopilotWithPrompt: (prompt: string) => void;
}

export function BookingsView({
  bookings,
  onRefresh,
  onOpenCopilotWithPrompt
}: BookingsViewProps) {
  const [statusMessage, setStatusMessage] = useState('');
  const [busyId, setBusyId] = useState('');

  const handleDisruption = async (booking: BookingRecord) => {
    setBusyId(booking.bookingId);
    try {
      await api.flagDisruption(
        booking.bookingId,
        'Inbound flight delayed 6 hours; late check-in and transfer adjustment requested.'
      );
      setStatusMessage(
        `Disruption logged on ${booking.bookingId}. You can resolve it directly or use Agent Copilot.`
      );
      onRefresh();
    } finally {
      setBusyId('');
    }
  };

  const handleShiftDates = async (booking: BookingRecord) => {
    setBusyId(booking.bookingId);
    try {
      await api.modifyBooking(booking.bookingId, {
        checkIn: '2026-12-16',
        checkOut: '2026-12-19'
      });
      setStatusMessage(`Shifted ${booking.bookingId} dates to 2026-12-16 -> 2026-12-19.`);
      onRefresh();
    } finally {
      setBusyId('');
    }
  };

  const handleCancel = async (booking: BookingRecord) => {
    const confirmed = window.confirm(
      `Cancel ${booking.bookingId} (${booking.propertyName})?\nPolicy: ${booking.cancellationLabel}`
    );
    if (!confirmed) return;

    setBusyId(booking.bookingId);
    try {
      const res = await api.cancelBooking(booking.bookingId, 'Cancelled by travel agent');
      setStatusMessage(
        `Cancelled ${booking.bookingId}. Refund ${formatInr(res.refundAmount)}, penalty ${formatInr(res.penaltyAmount)}.`
      );
      onRefresh();
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="page-body">
      <div className="results-toolbar">
        <div className="results-heading">
          Bookings &amp; Vouchers <span>({bookings.length})</span>
        </div>
      </div>

      {statusMessage && (
        <div className="provenance-box" style={{ background: '#eef2ff', borderColor: '#818cf8' }}>
          {statusMessage}
        </div>
      )}

      {bookings.map((bk) => (
        <div key={bk.bookingId} className="hotel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 16 }}>{bk.propertyName}</span>
                <span className="chip chip-verified">
                  <FileText size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {bk.voucherCode}
                </span>
                <span
                  className={`status-pill ${
                    bk.status === 'CANCELLED'
                      ? 'status-soldout'
                      : bk.status === 'DISRUPTED'
                        ? 'status-limited'
                        : 'status-available'
                  }`}
                >
                  {bk.status}
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#58607e', marginTop: 4 }}>
                Booking {bk.bookingId} · Guest: <strong>{bk.guestName}</strong> · {bk.supplier} (
                {bk.roomType})
              </div>
              <div style={{ fontSize: 12.5, color: '#58607e', marginTop: 2 }}>
                {bk.checkIn} to {bk.checkOut} ({bk.nights} nights) · {bk.mealPlanLabel} ·{' '}
                {bk.cancellationLabel}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 12, color: '#7d85a3' }}>Grand Total</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#6d28d9' }}>
                {formatInr(bk.grandTotal)}
              </div>
            </div>
          </div>

          {bk.addOns.length > 0 && (
            <div className="chip-row">
              {bk.addOns.map((addon) => (
                <span key={addon.addOnId} className="chip">
                  {addon.kind}: {addon.title} ({formatInr(addon.price)})
                </span>
              ))}
            </div>
          )}

          {bk.disruptionNote && (
            <div
              style={{
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderRadius: 8,
                padding: '8px 12px',
                fontSize: 12.5,
                color: '#92400e',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <AlertCircle size={15} />
              <span>{bk.disruptionNote}</span>
            </div>
          )}

          <div style={{ fontSize: 12, color: '#64748b' }}>
            Latest audit: {bk.history[bk.history.length - 1]?.event}
          </div>

          {bk.status !== 'CANCELLED' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyId === bk.bookingId}
                onClick={() => handleShiftDates(bk)}
              >
                <RefreshCw size={13} /> Shift Dates (+1 day)
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyId === bk.bookingId}
                onClick={() => handleDisruption(bk)}
              >
                <AlertCircle size={13} /> Simulate Disruption
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={() =>
                  onOpenCopilotWithPrompt(
                    `Flight delayed for ${bk.bookingId}, help reschedule or rebook`
                  )
                }
              >
                <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Resolve in Agent Copilot
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ color: '#b91c1c' }}
                disabled={busyId === bk.bookingId}
                onClick={() => handleCancel(bk)}
              >
                <XCircle size={13} /> Cancel Booking
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
