import { Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Post, Req, Res, ServiceUnavailableException, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { IsString, Matches, MaxLength, IsOptional } from 'class-validator';
import { createHash, timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import { ASSISTANT_ROLE } from '../decorator/roles.decorator';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { PrismaService } from '../prisma/prisma.service';

class SessionDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/)
  session: string;
}

class SenderDto extends SessionDto {
  @IsString()
  @Matches(/^\d{7,20}@c\.us$/)
  chat_id: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;
}

@Controller('internal/ai/whatsapp')
export class WhatsappIntegrationController {
  constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService) {}

  @Post('link')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async link(@Body() body: SessionDto, @Req() req: any) {
    if (req.user.role !== 'owner' || !req.user.organizationId) {
      throw new ForbiddenException('Only an agency owner can link WhatsApp');
    }
    const configured = this.config.get<string>('WAHA_SESSION') || 'default';
    if (body.session !== configured) throw new ForbiddenException('Session is not configured on this server');
    const existing = await this.prisma.whatsapp_sessions.findUnique({ where: { session_name: body.session } });
    if (existing && existing.organization_id !== req.user.organizationId) {
      throw new ForbiddenException('Session already belongs to another agency');
    }
    const result = await this.prisma.whatsapp_sessions.upsert({
      where: { organization_id: req.user.organizationId },
      create: { organization_id: req.user.organizationId, session_name: body.session },
      update: { session_name: body.session },
    });
    return { session: result.session_name, organization_id: result.organization_id };
  }

  private owner(req: any): string {
    if (req.user?.role !== 'owner' || !req.user.organizationId) {
      throw new ForbiddenException('Only an agency owner can manage WhatsApp');
    }
    return req.user.organizationId;
  }

  private async waha(path: string, method = 'GET', body?: object): Promise<globalThis.Response> {
    const base = this.config.get<string>('WAHA_URL') || 'http://waha:3000';
    const key = this.config.get<string>('WAHA_API_KEY');
    if (!key) throw new ServiceUnavailableException('WhatsApp is not configured');
    try {
      return await fetch(`${base.replace(/\/$/, '')}${path}`, {
        method,
        headers: {
          'X-Api-Key': key,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(path.endsWith('/auth/qr') ? { Accept: 'image/png' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new ServiceUnavailableException('WhatsApp service is unavailable');
    }
  }

  @Get('session')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async sessionStatus(@Req() req: any) {
    const organizationId = this.owner(req);
    const link = await this.prisma.whatsapp_sessions.findUnique({ where: { organization_id: organizationId } });
    if (!link) return { status: 'NOT_CONFIGURED' };
    const response = await this.waha(`/api/sessions/${encodeURIComponent(link.session_name)}`);
    if (response.status === 404) return { status: 'STOPPED' };
    if (!response.ok) throw new ServiceUnavailableException('Could not get WhatsApp status');
    const data: any = await response.json();
    return { status: data.status };
  }

  @Post('session/start')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async startSession(@Req() req: any) {
    const organizationId = this.owner(req);
    const sessionName = `agency_${organizationId.replace(/-/g, '')}`;
    const link = await this.prisma.whatsapp_sessions.upsert({
      where: { organization_id: organizationId },
      create: { organization_id: organizationId, session_name: sessionName },
      update: {},
    });
    return this.ensureSession(link.session_name, false);
  }

  @Post('session/restart')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async restartSession(@Req() req: any) {
    const organizationId = this.owner(req);
    const link = await this.prisma.whatsapp_sessions.findUnique({ where: { organization_id: organizationId } });
    if (!link) throw new NotFoundException('Start your WhatsApp session first');
    return this.ensureSession(link.session_name, true);
  }

  private async ensureSession(sessionName: string, restart: boolean) {
    const route = `/api/sessions/${encodeURIComponent(sessionName)}`;
    let response = await this.waha(route);
    if (response.status === 404) {
      response = await this.waha('/api/sessions/', 'POST', {
        name: sessionName, start: true,
        config: { noweb: { store: { enabled: true, fullSync: true } } },
      });
    } else if (response.ok) {
      const current = await response.json();
      if (current.status === 'FAILED') {
        // A failed pairing can retain revoked credentials after restart. Keep its name and configuration.
        const logout = await this.waha(`${route}/logout`, 'POST');
        if (!logout.ok) throw new ServiceUnavailableException('Could not clear the failed WhatsApp login');
        response = await this.waha(route);
        if (!response.ok) throw new ServiceUnavailableException('Could not get WhatsApp status after logout');
        const reset = await response.json();
        if (reset.status !== 'STOPPED') return { status: reset.status };
      } else if (current.status !== 'STOPPED') {
        if (!restart) return { status: current.status };
        response = await this.waha(`${route}/restart`, 'POST');
        if (!response.ok) throw new ServiceUnavailableException('Could not restart WhatsApp session');
        return { status: 'STARTING' };
      }
      response = await this.waha(`${route}/start`, 'POST');
    }
    if (!response.ok) throw new ServiceUnavailableException('Could not start WhatsApp session');
    return { status: 'STARTING' };
  }

  @Get('session/qr')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async sessionQr(@Req() req: any, @Res() res: Response) {
    const organizationId = this.owner(req);
    const link = await this.prisma.whatsapp_sessions.findUnique({ where: { organization_id: organizationId } });
    if (!link) throw new NotFoundException('Start your WhatsApp session first');
    const response = await this.waha(`/api/${encodeURIComponent(link.session_name)}/auth/qr`);
    const type = response.headers.get('content-type');
    if (!response.ok || !type?.startsWith('image/')) throw new NotFoundException('QR code is not ready');
    const image = Buffer.from(await response.arrayBuffer());
    res.set('Cache-Control', 'no-store');
    res.set('Access-Control-Expose-Headers', 'ETag');
    res.set('ETag', `"${createHash('sha256').update(image).digest('hex')}"`);
    res.type(type);
    res.send(image);
  }

  @Post('context')
  async context(@Body() body: SenderDto, @Req() req: any) {
    const expected = this.config.get<string>('AI_GATEWAY_TOKEN');
    const supplied = req.headers['x-ai-gateway-token'];
    if (!expected || typeof supplied !== 'string' ||
        Buffer.byteLength(expected) !== Buffer.byteLength(supplied) ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) {
      throw new UnauthorizedException('Invalid AI gateway credential');
    }
    const session = await this.prisma.whatsapp_sessions.findUnique({ where: { session_name: body.session } });
    if (!session) throw new NotFoundException('Link this WhatsApp session to an agency first');
    const organization = await this.prisma.organizations.findUnique({ where: { id: session.organization_id } });
    if (!organization || organization.status !== 'active') throw new ForbiddenException('Agency is not active');
    const phone = '+' + body.chat_id.split('@')[0];
    const result = await this.prisma.$transaction(async tx => {
      // A sender may generate overlapping webhook deliveries or gateway requests.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${session.organization_id + ':' + phone}))::text`;
      let contact = await tx.visitors.findFirst({ where: { organization_id: session.organization_id, phone } });
      if (!contact) contact = await tx.visitors.create({ data: {
        organization_id: session.organization_id, phone, name: body.name?.trim() || phone,
      }});
      let lead = await tx.leads.findFirst({ where: { organization_id: session.organization_id, visitor_id: contact.id }, orderBy: { created_at: 'desc' } });
      if (!lead) lead = await tx.leads.create({ data: {
        organization_id: session.organization_id, visitor_id: contact.id, status: 'New',
      }});
      return { organization_id: session.organization_id, contact_id: contact.id, lead_id: lead.id };
    });
    // Fresh short-lived access on every verified webhook; no copied customer JWTs.
    const backend_token = this.jwt.sign({
      role: ASSISTANT_ROLE, purpose: 'whatsapp', organizationId: result.organization_id,
      leadId: result.lead_id, contactId: result.contact_id,
    }, { expiresIn: '15m' });
    return { context: result, backend_token };
  }

  @Delete('link')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async unlink(@Req() req: any) {
    if (req.user.role !== 'owner' || !req.user.organizationId) throw new ForbiddenException('Only an owner can unlink WhatsApp');
    return this.prisma.whatsapp_sessions.deleteMany({ where: { organization_id: req.user.organizationId } });
  }
}
