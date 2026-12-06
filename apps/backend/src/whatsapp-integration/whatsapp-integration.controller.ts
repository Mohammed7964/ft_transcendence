import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { createHash } from 'crypto';
import type { Response } from 'express';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { SenderDto } from './dto/sender.dto';
import { SessionDto } from './dto/session.dto';
import { WhatsappIntegrationService } from './whatsapp-integration.service';

interface AuthenticatedRequest {
  user: { role: string; organizationId?: string };
}

@Controller('internal/ai/whatsapp')
export class WhatsappIntegrationController {
  constructor(private readonly whatsapp: WhatsappIntegrationService) {}

  private owner(
    req: AuthenticatedRequest,
    message = 'Only an agency owner can manage WhatsApp',
  ): string {
    if (req.user?.role !== 'owner' || !req.user.organizationId) {
      throw new ForbiddenException(message);
    }
    return req.user.organizationId;
  }

  @Post('link')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async link(@Body() body: SessionDto, @Req() req: AuthenticatedRequest) {
    const organizationId = this.owner(
      req,
      'Only an agency owner can link WhatsApp',
    );
    return this.whatsapp.link(organizationId, body.session);
  }

  @Get('session')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async sessionStatus(@Req() req: AuthenticatedRequest) {
    return this.whatsapp.sessionStatus(this.owner(req));
  }

  @Post('session/start')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async startSession(@Req() req: AuthenticatedRequest) {
    return this.whatsapp.startSession(this.owner(req));
  }

  @Post('session/restart')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async restartSession(@Req() req: AuthenticatedRequest) {
    return this.whatsapp.restartSession(this.owner(req));
  }

  @Get('session/qr')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async sessionQr(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const { image, type } = await this.whatsapp.sessionQr(this.owner(req));
    res.set('Cache-Control', 'no-store');
    res.set('Access-Control-Expose-Headers', 'ETag');
    res.set('ETag', `"${createHash('sha256').update(image).digest('hex')}"`);
    res.type(type);
    res.send(image);
  }

  @Post('context')
  async context(
    @Body() body: SenderDto,
    @Headers('x-ai-gateway-token') token: string | undefined,
  ) {
    return this.whatsapp.context(body, token);
  }

  @Delete('link')
  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  async unlink(@Req() req: AuthenticatedRequest) {
    const organizationId = this.owner(req, 'Only an owner can unlink WhatsApp');
    return this.whatsapp.unlink(organizationId);
  }
}
