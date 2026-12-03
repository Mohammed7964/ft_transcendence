import { BadRequestException, ConflictException, Injectable, NotFoundException ,ForbiddenException} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GetAvailabilityDto } from '../dtos/availability.dto';
import { VisitDto } from '../dtos/visit.dto';
import { RescheduleVisitDto } from '../dtos/rescheduleVisit.dto';
import { Temporal } from '@js-temporal/polyfill';
import { dayBounds, localTime } from './booking-time';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async getAvailability(data: GetAvailabilityDto, organizationId: string) {
    const property = await this.prisma.properties.findUnique({
      where: {
        id: data.property_id,
      },
    });

    if (!property) {
      throw new NotFoundException(`Property with ID ${data.property_id} not found`);
    }
    const organization = await this.prisma.organizations.findUnique({
      where: {
        id: organizationId
      }
    })
    if (!organization)
      throw new NotFoundException('Organization not found');
    const agent = await this.prisma.users.findFirst({
      where: {
        organization_id: property.organization_id,
        role: 'owner',
      },
    });

    if (!agent) {
      throw new NotFoundException('Agent not found for property');
    }

    const zone = data.timezone || 'Africa/Casablanca';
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

  while (currentStart.getTime() + slotDuration * 60 * 1000 <= ruleEnd.getTime())
  {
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

  async createVisitFromAI(dto: VisitDto, organizationId: string) {
    const check_organization = await this.prisma.properties.findFirst({
      where: {
        id: dto.property_id,
        organization_id: organizationId,
      },
    });
    if (!check_organization) {
      throw new NotFoundException('Organization not found for the given property and agent');
    }
    const check_agent = await this.prisma.users.findFirst({
      where: {
        id: dto.agent_id,
        organization_id: organizationId,
      },
    });
    if (!check_agent) {
      throw new NotFoundException('Agent not found for the given agent ID and organization');
    }
    const check_lead_id = await this.prisma.leads.findFirst({
      where: {
        id: dto.lead_id,
        organization_id: organizationId,
      },
    });
    if (!check_lead_id) {
      throw new NotFoundException('Lead not found for the given lead ID and organization');
    }
    // const check_is_booked = await this.prisma.VisitStatusHistory.findFirst(
    //   {
    //     where: {
    //       id: dto.lead_id,
    //       organizationId: organizationId,
    //     },
    //   });
    //   if (check_is_booked)
    //       throw new NotFoundException('You already booking');

    const startsAt = new Date(dto.starts_at);
    if (isNaN(startsAt.getTime()) || startsAt <= new Date()) {
      throw new BadRequestException(
        'Cannot create a visit in the past.'
      );
    }
    const duration = dto.duration_minutes || 30;
    const endsAt = new Date(startsAt.getTime() + duration * 60 * 1000);

    const dateStr = dto.starts_at.split('T')[0];
    const plainDate = Temporal.PlainDate.from(dateStr);
    const dayOfWeek = plainDate.dayOfWeek % 7;
    
    return await this.prisma.$transaction(async (tx) => {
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
          property_id: dto.property_id,
          userId: dto.agent_id,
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
      const is_already_booked = await tx.visitStatusHistory.findFirst({
        where : {
          visitId: dto.agent_id,
          status: 'confirmed',
        }
      });
      if (is_already_booked)
      {
        throw new ConflictException({
      error: 'SLOT_UNAVAILABLE',
      message: 'max 1 slote',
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

  
async rescheduleVisit(id: string, startsAt: string, organizationId: string) {
  const check_id = await this.prisma.visit.findUnique({
    where: { id },
  });
  if (!check_id) {
    throw new NotFoundException('Visit not found for the given ID');
  }
  const organization = await this.prisma.organizations.findUnique({
    where: {
      id : organizationId
    }
  })
  if (!organization)
    throw new NotFoundException('Organization not found');
  const startDate = new Date(startsAt);

  if (isNaN(startDate.getTime()) || startDate <= new Date()) {
    throw new BadRequestException(
      'Cannot reschedule a visit to a past date or time.',
    );
  }

  // Keep the original visit duration
  const duration = check_id.endAt.getTime() - check_id.startAt.getTime();

  const endDate = new Date(startDate.getTime() + duration);

  const zone = 'Africa/Casablanca';

  const dateStr = Temporal.Instant
    .from(startDate.toISOString())
    .toZonedDateTimeISO(zone)
    .toPlainDate()
    .toString();

  const plainDate = Temporal.PlainDate.from(dateStr);
  const dayOfWeek = plainDate.dayOfWeek % 7;

  // Check agent weekly availability
  const weeklyRules = await this.prisma.weeklyAvailability.findMany({
    where: {
      userId: check_id.userId,
      dayOfWeek,
    },
  });

  const isWithinAvailability = weeklyRules.some((rule) => {
    const ruleStart = localTime(dateStr, rule.startTime, zone);
    const ruleEnd = localTime(dateStr, rule.endTime, zone);

    return startDate >= ruleStart && endDate <= ruleEnd;
  });

  if (!isWithinAvailability) {
    throw new ConflictException({
      error: 'SLOT_UNAVAILABLE',
      message: 'This time slot is outside the agent availability.',
    });
  }

  // Check calendar exceptions
  const exception = await this.prisma.calendarException.findFirst({
    where: {
      userId: check_id.userId,
      startTime: { lt: endDate },
      endTime: { gt: startDate },
    },
  });

  if (exception) {
    throw new ConflictException({
      error: 'SLOT_UNAVAILABLE',
      message: 'This time slot is not available.',
    });
  }

  // Check conflicts with other visits
  const existingConflict = await this.prisma.visit.findFirst({
    where: {
      id: { not: id },
      status: { notIn: ['CANCELLED', 'cancelled'] },
      OR: [
        { userId: check_id.userId },
        { property_id: check_id.property_id },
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

  return this.prisma.visit.update({
    where: { id },
    data: {
      startAt: startDate,
      endAt: endDate,
      date_of_visit: startDate,
      status: 'confirmed',
    },
  });
}

  async cancelVisit(id: string, organizationId: string) {
  return this.prisma.$transaction(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id },
    });
    
    if (!visit) {
      throw new NotFoundException('Visit not found for the given ID');
    }
    const organization = await tx.organizations.findUnique({
      where: {
        id: organizationId
      }
    })
      if (!organization)
        throw new NotFoundException('Organization not found');

    if (
      visit.status === 'cancelled' ||
      visit.status === 'CANCELLED'
    ) {
      throw new BadRequestException('Visit is already cancelled');
    }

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