import { describe, it, expect } from 'vitest';
import { handleCreateBooking } from '../src/services/bookingHandler';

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

function createMockDb(slots: Slot[], bookings: Booking[]) {
  let storedBookings = [...bookings];

  return {
    get(collection: string) {
      if (collection === 'slots') {
        return {
          value: () => slots,
          push: () => { throw new Error('not implemented for slots'); },
        };
      }
      if (collection === 'bookings') {
        return {
          value: () => storedBookings,
          push: (item: Booking) => ({
            write: () => { storedBookings.push(item); },
          }),
        };
      }
      return {
        value: () => [],
        push: () => ({ write: () => {} }),
      };
    },
  };
}

const TEST_SLOT: Slot = { id: 's1', title: '初一拜年', maxParticipants: 2 };
const FULL_SLOT: Slot = { id: 's-full', title: '满员测试', maxParticipants: 1 };

describe('handleCreateBooking - POST /bookings 三条路径', () => {
  it('路径1：空位确认 - 应返回 status=confirmed，无 waitlistPosition', () => {
    const db = createMockDb([TEST_SLOT], []);
    const result = handleCreateBooking(db as any, { slotId: 's1', memberId: 'm1' });

    expect(result.status).toBe(200);
    expect(result.body.success).toBe(true);
    expect(result.body.data!.status).toBe('confirmed');
    expect(result.body.data!.waitlistPosition).toBeUndefined();
    expect(result.body.data!.slotId).toBe('s1');
    expect(result.body.data!.memberId).toBe('m1');
  });

  it('路径2：满员入候补排位递增 - 应返回 status=waitlist，waitlistPosition 递增', () => {
    const existingBookings: Booking[] = [
      { id: 'b1', slotId: 's-full', memberId: 'm1', status: 'confirmed', bookedAt: '2026-01-01T00:00:00Z' },
    ];
    const db = createMockDb([FULL_SLOT], existingBookings);

    const firstWaitlist = handleCreateBooking(db as any, { slotId: 's-full', memberId: 'm2' });
    expect(firstWaitlist.status).toBe(200);
    expect(firstWaitlist.body.success).toBe(true);
    expect(firstWaitlist.body.data!.status).toBe('waitlist');
    expect(firstWaitlist.body.data!.waitlistPosition).toBe(1);

    const secondWaitlist = handleCreateBooking(db as any, { slotId: 's-full', memberId: 'm3' });
    expect(secondWaitlist.status).toBe(200);
    expect(secondWaitlist.body.data!.status).toBe('waitlist');
    expect(secondWaitlist.body.data!.waitlistPosition).toBe(2);
  });

  it('路径3：重复预约 400 - 同一成员对同一时段已存在未取消预约', () => {
    const existingBookings: Booking[] = [
      { id: 'b1', slotId: 's1', memberId: 'm1', status: 'confirmed', bookedAt: '2026-01-01T00:00:00Z' },
    ];
    const db = createMockDb([TEST_SLOT], existingBookings);

    const result = handleCreateBooking(db as any, { slotId: 's1', memberId: 'm1' });

    expect(result.status).toBe(400);
    expect(result.body.success).toBe(false);
    expect(result.body.message).toBe('已预约该时段');
  });

  it('已取消的预约不算重复，应允许重新预约', () => {
    const existingBookings: Booking[] = [
      { id: 'b1', slotId: 's1', memberId: 'm1', status: 'cancelled', bookedAt: '2026-01-01T00:00:00Z' },
    ];
    const db = createMockDb([TEST_SLOT], existingBookings);

    const result = handleCreateBooking(db as any, { slotId: 's1', memberId: 'm1' });

    expect(result.status).toBe(200);
    expect(result.body.data!.status).toBe('confirmed');
  });

  it('时段不存在应返回 404', () => {
    const db = createMockDb([], []);
    const result = handleCreateBooking(db as any, { slotId: 'nonexistent', memberId: 'm1' });

    expect(result.status).toBe(404);
    expect(result.body.success).toBe(false);
    expect(result.body.message).toBe('时段不存在');
  });

  it('候补排位应只统计同一 slotId 的 waitlist 记录数', () => {
    const otherSlotBooking: Booking = {
      id: 'b0', slotId: 's-other', memberId: 'm0', status: 'waitlist', waitlistPosition: 1, bookedAt: '2026-01-01T00:00:00Z',
    };
    const existingConfirmed: Booking[] = [
      { id: 'b1', slotId: 's-full', memberId: 'm1', status: 'confirmed', bookedAt: '2026-01-01T00:00:00Z' },
    ];
    const db = createMockDb([FULL_SLOT], [otherSlotBooking, ...existingConfirmed]);

    const result = handleCreateBooking(db as any, { slotId: 's-full', memberId: 'm2' });

    expect(result.status).toBe(200);
    expect(result.body.data!.status).toBe('waitlist');
    expect(result.body.data!.waitlistPosition).toBe(1);
  });
});
