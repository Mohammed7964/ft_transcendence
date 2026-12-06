import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

// Marks confirmed visits as closed once their end time has passed.
@Injectable()
export class VisitCloserService implements OnApplicationBootstrap {
  private readonly logger = new Logger(VisitCloserService.name);
  constructor(private readonly prisma: PrismaService) {}

  // Catch up on visits that ended while the server was down.
  async onApplicationBootstrap() {
    await this.closePastVisits();
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async closePastVisits() {
    try {
      await this.prisma.$transaction(async (tx) => {
        const past = await tx.visit.findMany({
          where: { status: { equals: 'confirmed', mode: 'insensitive' }, endAt: { lte: new Date() } },
          select: { id: true },
        });
        if (past.length === 0) return;
        const ids = past.map((visit) => visit.id);
        await tx.visit.updateMany({ where: { id: { in: ids } }, data: { status: 'closed' } });
        await tx.visitStatusHistory.createMany({ data: ids.map((visitId) => ({ visitId, status: 'closed' })) });
      });
    } catch (error) {
      this.logger.error('Could not close past visits', error as Error);
    }
  }
}
