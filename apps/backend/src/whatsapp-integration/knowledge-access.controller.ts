import { Controller, ForbiddenException, Get, Headers, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import { AssistantAccess, ASSISTANT_ROLE } from '../decorator/assistant-access.decorator';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('internal/ai/knowledge')
@UseGuards(AuthenticationGuard)
export class KnowledgeAccessController {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  @Get('access')
  async access(@Req() req: any, @Headers('x-knowledge-purpose') purpose: string, @Res() res: Response) {
    if (purpose !== 'preview' && purpose !== 'documents') throw new ForbiddenException();
    const user = await this.prisma.users.findFirst({
      where: { id: req.user.sub, organization_id: req.user.organizationId },
      select: { role: true, organization_id: true },
    });
    if (!user?.organization_id) throw new UnauthorizedException();
    if (purpose === 'preview' && user.role !== 'owner') throw new ForbiddenException();
    const token = this.jwt.sign({ role: ASSISTANT_ROLE, purpose, organizationId: user.organization_id },
      { expiresIn: '5m' });
    res.set('X-Knowledge-Token', token).set('Cache-Control', 'no-store').status(204).end();
  }

  @Get('identity')
  @AssistantAccess('preview', 'documents')
  identity(@Req() req: any) {
    if (req.user.role !== ASSISTANT_ROLE) throw new ForbiddenException();
    return { purpose: req.user.purpose, organization_id: req.user.organizationId };
  }
}
