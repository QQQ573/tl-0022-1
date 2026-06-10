type Booking = {
  id: string;
  slotId: string;
  memberId: string;
  status: 'confirmed' | 'waitlist' | 'cancelled';
  waitlistPosition?: number;
  bookedAt: string;
};

type Slot = {
  id: string;
  maxParticipants: number;
  [key: string]: unknown;
};

type Db = {
  get: (collection: string) => {
    value: () => Booking[] | Slot[];
    push: (item: Booking) => { write: () => void };
  };
};

export function handleCreateBooking(
  db: Db,
  body: { slotId: string; memberId: string }
): { status: number; body: { success: boolean; data?: Booking; message?: string } } {
  const { slotId, memberId } = body;

  const slots = db.get('slots').value() as Slot[];
  const bookings = db.get('bookings').value() as Booking[];
  const slot = slots.find(s => s.id === slotId);

  if (!slot) {
    return { status: 404, body: { success: false, message: '时段不存在' } };
  }

  const confirmedBookings = bookings.filter(
    b => b.slotId === slotId && b.status === 'confirmed'
  );

  const existingBooking = bookings.find(
    b => b.slotId === slotId && b.memberId === memberId && b.status !== 'cancelled'
  );

  if (existingBooking) {
    return { status: 400, body: { success: false, message: '已预约该时段' } };
  }

  const isFull = confirmedBookings.length >= slot.maxParticipants;
  const waitlistBookings = bookings.filter(
    b => b.slotId === slotId && b.status === 'waitlist'
  );

  const newBooking: Booking = {
    id: 'b' + Date.now(),
    slotId,
    memberId,
    status: isFull ? 'waitlist' : 'confirmed',
    waitlistPosition: isFull ? (waitlistBookings.length + 1) : undefined,
    bookedAt: new Date().toISOString(),
  };

  db.get('bookings').push(newBooking).write();

  return { status: 200, body: { success: true, data: newBooking } };
}
