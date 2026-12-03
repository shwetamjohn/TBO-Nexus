import { Router } from 'express';
import { inventoryStore } from '../store/inventoryStore.js';

export const bookingsRouter = Router();

bookingsRouter.get('/bookings', (_req, res) => {
  res.json({ bookings: inventoryStore.getBookings() });
});

bookingsRouter.get('/bookings/:id', (req, res) => {
  const booking = inventoryStore.getBookingById(req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }
  res.json({ booking });
});

bookingsRouter.post('/bookings', (req, res) => {
  const { offerId, guestName, checkIn, checkOut, rooms, adults, children, addOnIds } =
    req.body as {
      offerId?: string;
      guestName?: string;
      checkIn?: string;
      checkOut?: string;
      rooms?: number;
      adults?: number;
      children?: number;
      addOnIds?: string[];
    };

  if (!offerId || !checkIn || !checkOut) {
    res.status(400).json({ error: 'offerId, checkIn, and checkOut are required' });
    return;
  }

  const booking = inventoryStore.createBooking({
    offerId,
    guestName: guestName || 'Jane Doe',
    checkIn,
    checkOut,
    rooms: Number(rooms || 1),
    adults: Number(adults || 2),
    children: Number(children || 0),
    addOnIds
  });

  if (!booking) {
    res.status(409).json({ error: 'Offer unavailable or sold out; revalidate before booking.' });
    return;
  }

  res.status(201).json({ booking });
});

bookingsRouter.post('/bookings/:id/modify', (req, res) => {
  const { checkIn, checkOut, newOfferId } = req.body as {
    checkIn?: string;
    checkOut?: string;
    newOfferId?: string;
  };
  const updated = inventoryStore.modifyBooking(req.params.id, {
    checkIn,
    checkOut,
    newOfferId
  });
  if (!updated) {
    res.status(404).json({ error: 'Booking not found or already cancelled' });
    return;
  }
  res.json({ booking: updated });
});

bookingsRouter.post('/bookings/:id/cancel', (req, res) => {
  const reason = (req.body as { reason?: string })?.reason;
  const result = inventoryStore.cancelBooking(req.params.id, reason);
  if (!result) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }
  res.json(result);
});

bookingsRouter.post('/bookings/:id/disruption', (req, res) => {
  const note =
    (req.body as { note?: string })?.note ||
    'Inbound flight delayed by 6 hours; late check-in and transfer reschedule required.';
  const updated = inventoryStore.flagDisruption(req.params.id, note);
  if (!updated) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }
  res.json({ booking: updated });
});
