import { BookingService } from './booking.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('reschedule visit', () => {
  const start = new Date('2099-01-10T09:00:00Z');
  const next = new Date('2099-01-11T10:00:00Z');

  it.each([undefined, 150])('moves the existing visit with duration override %s', async (duration) => {
    const visit = {
      id: 'visit',
      userId: 'agent',
      property_id: 'property',
      status: 'confirmed',
      startAt: start,
      endAt: new Date('2099-01-10T11:00:00Z'),
    };
    const findFirst = jest.fn().mockResolvedValueOnce(visit).mockResolvedValueOnce(null);
    const update = jest.fn();
    const tx = {
      visit: { findFirst, update },
      calendarException: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) } as unknown as PrismaService;
    const end = new Date(next.getTime() + (duration ?? 120) * 60_000);

    await new BookingService(prisma).rescheduleVisit(visit.id, next.toISOString(), 'agency', duration);

    expect(findFirst.mock.calls[1][0].where).toMatchObject({
      id: { not: visit.id },
      AND: [{ startAt: { lt: end } }, { endAt: { gt: next } }],
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: visit.id },
      data: { startAt: next, endAt: end, date_of_visit: next, status: 'confirmed' },
    });
  });
});
