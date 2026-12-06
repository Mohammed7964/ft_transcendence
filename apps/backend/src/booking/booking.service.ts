import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GetAvailabilityDto } from '../dtos/availability.dto';
import { VisitDto } from '../dtos/visit.dto';
import { Temporal } from '@js-temporal/polyfill';
import { dayBounds, localTime } from './booking-time';

const BOOKING_TIME_ZONE = 'Africa/Casablanca';

function isWithinWeeklyAvailability(
  startsAt: Date,
  endsAt: Date,
  rules: { startTime: string; endTime: string }[],
): boolean {
  const localStart = Temporal.Instant
    .from(startsAt.toISOString())
    .toZonedDateTimeISO(BOOKING_TIME_ZONE);

  const localEnd = Temporal.Instant
    .from(endsAt.toISOString())
    .toZonedDateTimeISO(BOOKING_TIME_ZONE);

  if (
    Temporal.PlainDate.compare(
      localStart.toPlainDate(),
      localEnd.toPlainDate(),
    ) !== 0
  ) {
    return false;
  }

  const startMinutes = localStart.hour * 60 + localStart.minute;
  const endMinutes = localEnd.hour * 60 + localEnd.minute;

  return rules.some((rule) => {
    const [startHour, startMinute] = rule.startTime.split(':').map(Number);
    const [endHour, endMinute] = rule.endTime.split(':').map(Number);

    const ruleStart = startHour * 60 + startMinute;
    const ruleEnd = endHour * 60 + endMinute;

    return startMinutes >= ruleStart && endMinutes <= ruleEnd;
  });
}

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) { }

  private async serializableTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const maxAttempts = 3;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        const serializationFailure = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
        if (!serializationFailure)
          throw error;
        if (attempt >= maxAttempts) {
          throw new ConflictException({
            error: 'SLOT_UNAVAILABLE',
            message: 'This time slot is no longer available.',
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.random() * 30));
      }
    }
  }

  async getAvailability(data: GetAvailabilityDto, organizationId: string, assistant = false, userid?: string) {
    const property = await this.prisma.properties.findFirst({
      where: {
        id: data.property_id,
        organization_id: organizationId,
        ...(assistant && { status: 'available' }),
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found');
    }
    let agent = null;
    if (userid) {
      agent = await this.prisma.users.findFirst({
        where: {
          organization_id: organizationId,
          id: userid,
        },
      });

    }
    else {
      agent = await this.prisma.users.findFirst({
        where: {
          organization_id: organizationId,
          role: 'owner',
        },
      });

    }
    if (!agent) {
      throw new NotFoundException('Agent not found for property');
    }

    const zone = BOOKING_TIME_ZONE;
    const bounds = dayBounds(data.preferred_date, zone);

    const plainDate = Temporal.PlainDate.from(data.preferred_date);
    const dayOfWeek = plainDate.dayOfWeek % 7;
    const today = Temporal.Now.plainDateISO(zone);
    if (Temporal.PlainDate.compare(plainDate, today) < 0) {
      throw new BadRequestException('Cannot query availability for a past date');
    }
    const rules = await this.prisma.weeklyAvailability.findMany({
      where: {
        userId: agent.id,
        dayOfWeek: dayOfWeek,
      },
    });

    if (!rules || rules.length === 0) {
      throw new NotFoundException('No availability found for the agent on the specified date');
    }

    const exceptionSlots = await this.prisma.calendarException.findMany({
      where: {
        userId: agent.id,
        startTime: { lt: bounds.end },
        endTime: { gt: bounds.start },
      },
    });

    const isvisit = await this.prisma.visit.findMany({
      where: {
        userId: agent.id,
        startAt: { lt: bounds.end },
        endAt: { gt: bounds.start },
        status: { notIn: ['CANCELLED', 'cancelled'] },
      },
    });

    const availableSlots: {
      starts_at: string;
      ends_at: string;
      agent_id: string;
      agent_name: string;
    }[] = [];

    const nowZone = Temporal.Now.zonedDateTimeISO(zone);
    const nowMs = nowZone.epochMilliseconds;

    for (const rule of rules) {
      const slotDuration = data.duration_minutes || rule.slotDuration || 30;
      const ruleStart = localTime(data.preferred_date, rule.startTime, zone);
      const ruleEnd = localTime(data.preferred_date, rule.endTime, zone);

      let currentStart = new Date(ruleStart.getTime());

      while (currentStart.getTime() + slotDuration * 60 * 1000 <= ruleEnd.getTime()) {
        const currentEnd = new Date(currentStart.getTime() + slotDuration * 60 * 1000);

        if (currentStart.getTime() < nowMs) {
          currentStart = currentEnd;
          continue;
        }

        const hasException = exceptionSlots.some(
          (exc) => currentStart < exc.endTime && currentEnd > exc.startTime,
        );

        const hasVisit = isvisit.some(
          (vis) => currentStart < vis.endAt && currentEnd > vis.startAt,
        );

        if (!hasException && !hasVisit) {
          availableSlots.push({
            starts_at: currentStart.toISOString(),
            ends_at: currentEnd.toISOString(),
            agent_id: agent.id,
            agent_name: `${agent.first_name || ''} ${agent.last_name || ''}`.trim(),
          });
        }

        currentStart = currentEnd;
      }
    }

    return {
      property_id: data.property_id,
      date: data.preferred_date,
      slots: availableSlots,
    };
  }

  async createVisitFromAI(dto: VisitDto, organizationId: string, assistant = false) {
    const check_organization = await this.prisma.properties.findFirst({
      where: {
        id: dto.property_id,
        organization_id: organizationId,
        ...(assistant && { status: 'available' }),
      },
    });
    if (!check_organization) {
      throw new NotFoundException('Organization not found for the given property and agent');
    }
    const check_agent = await this.prisma.users.findFirst({
      where: {
        id: dto.agent_id,
        organization_id: organizationId,
        ...(assistant && { role: 'owner' }),
      },
    });
    if (!check_agent) {
      throw new NotFoundException('Agent not found for the given agent ID and organization');
    }
    const check_lead_id = await this.prisma.leads.findFirst({
      where: {
        id: dto.lead_id,
        organization_id: organizationId,
        ...(assistant && { visitor_id: dto.contact_id }),
      },
    });
    if (!check_lead_id) {
      throw new NotFoundException('Lead not found for the given lead ID and organization');
    }

    const startsAt = new Date(dto.starts_at);
    if (isNaN(startsAt.getTime()) || startsAt <= new Date()) {
      throw new BadRequestException(
        'Cannot create a visit in the past.'
      );
    }
    const duration = dto.duration_minutes || 30;
    const endsAt = new Date(startsAt.getTime() + duration * 60 * 1000);

    const localStart = Temporal.Instant
      .from(startsAt.toISOString())
      .toZonedDateTimeISO(BOOKING_TIME_ZONE);

    const dayOfWeek = localStart.dayOfWeek % 7;

    return await this.serializableTransaction(async (tx) => {
      const weeklyRules = await tx.weeklyAvailability.findMany({
        where: {
          userId: dto.agent_id,
          dayOfWeek: dayOfWeek,
        },
      });

      if (!weeklyRules || weeklyRules.length === 0) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time slot is no longer available.',
        });
      }
      if (!isWithinWeeklyAvailability(startsAt, endsAt, weeklyRules)) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time is outside the agent availability.',
        });
      }
      const check_exception = await tx.calendarException.findFirst({
        where: {
          userId: dto.agent_id,
          startTime: { lt: endsAt },
          endTime: { gt: startsAt },
        },
      });

      if (check_exception) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time slot is no longer available.',
        });
      }

      const existingVisit = await tx.visit.findFirst({
        where: {
          OR: [{ property_id: dto.property_id }, { userId: dto.agent_id }],
          startAt: { lt: endsAt },
          endAt: { gt: startsAt },
          status: { notIn: ['CANCELLED', 'cancelled'] },
        },
      });

      if (existingVisit) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time slot is no longer available.',
        });
      }
      const createdVisit = await tx.visit.create({
        data: {
          leadId: dto.lead_id,
          property_id: dto.property_id,
          userId: dto.agent_id,
          date_of_visit: startsAt,
          startAt: startsAt,
          endAt: endsAt,
          status: 'confirmed',
        },
      });

      await tx.visitStatusHistory.create({
        data: {
          visitId: createdVisit.id,
          status: 'confirmed',
        },
      });
      await tx.leads.updateMany({
        where: {
          id: dto.lead_id,
          status: {
            in: ['New', 'Contacted', 'Interested'],
          },
        },
        data: {
          status: 'Visit Scheduled',
          updated_at: new Date(),
        },
      });
      return {
        visit_id: createdVisit.id,
        status: createdVisit.status,
        property_id: createdVisit.property_id,
        agent: {
          id: check_agent.id,
          name: `${check_agent.first_name} ${check_agent.last_name}`,
        },
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
      };
    });
  }



  async getVisits(organizationId: string) {
    if (!organizationId) throw new NotFoundException('Organization not found');
    return this.prisma.visit.findMany({
      where: { properties: { organization_id: organizationId } },
      include: {
        leads: { include: { visitors: true } },
        properties: true,
        // Never return the user's password or tokens.
        users: { select: { id: true, first_name: true, last_name: true } },
      },
    });
  }

  async upcomingVisits(organizationId: string, leadId: string, propertyId: string) {
    if (!organizationId) throw new NotFoundException('Organization not found');
    return this.prisma.visit.findMany({
      where: {
        leadId, property_id: propertyId, properties: { organization_id: organizationId },
        startAt: { gt: new Date() }, status: { equals: 'confirmed', mode: 'insensitive' },
      },
      select: { id: true, startAt: true, userId: true },
      orderBy: { startAt: 'asc' },
    });
  }


  async rescheduleVisit(
    id: string,
    startsAt: string,
    organizationId: string,
    durationMinutes?: number,
    customerLeadId?: string,
  ) {
    if (!organizationId) {
      throw new NotFoundException('Organization not found');
    }

    if (
      durationMinutes !== undefined &&
      (!Number.isInteger(durationMinutes) ||
        durationMinutes < 60 ||
        durationMinutes > 120)
    ) {
      throw new BadRequestException(
        'Duration must be between 60 and 120 minutes.',
      );
    }

    return this.serializableTransaction(async (tx) => {
      const visit = await tx.visit.findFirst({
        where: {
          id,
          ...(customerLeadId && { leadId: customerLeadId, startAt: { gt: new Date() } }),
          properties: {
            organization_id: organizationId,
            ...(customerLeadId && { status: 'available' }),
          },
        },
      });

      if (!visit) {
        throw new NotFoundException('Visit not found');
      }

      if (visit.status.toLowerCase() === 'cancelled') {
        throw new ConflictException('Visit has been cancelled');
      }
      if (visit.status.toLowerCase() === 'closed') throw new ConflictException('Visit is closed');

      let startDate: Date;

      try {
        if (/(Z|[+-]\d{2}:\d{2})$/i.test(startsAt)) {
          startDate = new Date(startsAt);
        } else {
          const localDateTime =
            Temporal.PlainDateTime.from(startsAt);

          startDate = new Date(
            localDateTime
              .toZonedDateTime(BOOKING_TIME_ZONE)
              .epochMilliseconds,
          );
        }
      } catch {
        throw new BadRequestException(
          'Invalid start date or time',
        );
      }

      if (
        isNaN(startDate.getTime()) ||
        startDate <= new Date()
      ) {
        throw new BadRequestException(
          'Cannot reschedule a visit to a past date or time.',
        );
      }

      const oldDuration =
        (visit.endAt.getTime() - visit.startAt.getTime()) /
        60000;

      const duration = durationMinutes ?? oldDuration;

      const endDate = new Date(
        startDate.getTime() + duration * 60 * 1000,
      );

      const localStart = Temporal.Instant
        .from(startDate.toISOString())
        .toZonedDateTimeISO(BOOKING_TIME_ZONE);

      const dayOfWeek = localStart.dayOfWeek % 7;

      const weeklyRules = await tx.weeklyAvailability.findMany({
        where: {
          userId: visit.userId,
          dayOfWeek,
        },
      });

      if (
        !isWithinWeeklyAvailability(
          startDate,
          endDate,
          weeklyRules,
        )
      ) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time is outside the agent availability.',
        });
      }

      const exception = await tx.calendarException.findFirst({
        where: {
          userId: visit.userId,
          startTime: { lt: endDate },
          endTime: { gt: startDate },
        },
      });

      if (exception) {
        throw new ConflictException(
          'This time slot is unavailable due to an exception.',
        );
      }

      const existingConflict = await tx.visit.findFirst({
        where: {
          id: { not: id },
          status: { notIn: ['CANCELLED', 'cancelled'] },
          OR: [
            { userId: visit.userId },
            { property_id: visit.property_id },
          ],
          AND: [
            { startAt: { lt: endDate } },
            { endAt: { gt: startDate } },
          ],
        },
      });

      if (existingConflict) {
        throw new ConflictException({
          error: 'SLOT_UNAVAILABLE',
          message: 'This time slot is no longer available.',
        });
      }

      return tx.visit.update({
        where: { id },
        data: {
          startAt: startDate,
          endAt: endDate,
          date_of_visit: startDate,
          status: 'confirmed',
        },
      });
    });
  }


  async cancelVisit(id: string, organizationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const visit = await tx.visit.findFirst({
        where: {
          id,
          properties: {
            organization_id: organizationId,
          },
        },
      });

      if (!visit) {
        throw new NotFoundException('Visit not found');
      }
      if (
        visit.status === 'cancelled' ||
        visit.status === 'CANCELLED'
      ) {
        throw new BadRequestException('Visit is already cancelled');
      }
      if (visit.status.toLowerCase() === 'closed') throw new BadRequestException('Cannot cancel a closed visit');

      const cancelledVisit = await tx.visit.update({
        where: { id },
        data: {
          status: 'cancelled',
        },
      });

      const stillActive = await tx.visit.count({
        where: {
          leadId: visit.leadId,
          status: {
            notIn: ['cancelled', 'CANCELLED'],
          },
        },
      });

      if (stillActive === 0) {
        await tx.leads.updateMany({
          where: {
            id: visit.leadId,
            status: 'Visit Scheduled',
          },
          data: {
            status: 'Interested',
            updated_at: new Date(),
          },
        });
      }

      return cancelledVisit;
    });
  }
}