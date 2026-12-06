
import { GetAvailabilityDto } from '../dtos/availability.dto';
import { VisitDto } from '../dtos/visit.dto';
import { ASSISTANT_ROLE, ROLES, TEAM_ROLES } from '../decorator/roles.decorator';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';

import { Controller, ForbiddenException, Post, Body, ParseUUIDPipe, Get, Patch, Param, UseGuards,Req } from '@nestjs/common';
import { BookingService } from './booking.service';
import { RescheduleVisitDto } from '../dtos/rescheduleVisit.dto';

@UseGuards(AuthenticationGuard, AuthorizationGuard)
@Controller('internal/ai')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post('availability')
  @ROLES(...TEAM_ROLES, ASSISTANT_ROLE, ['whatsapp', 'preview'])
  getAvailability(@Body() body: GetAvailabilityDto, @Req() req:any) {
    if (req.user.sub)
      return this.bookingService.getAvailability(body, req.user.organizationId, req.user.role === ASSISTANT_ROLE, req.user.sub);
    else
      return this.bookingService.getAvailability(body, req.user.organizationId, req.user.role === ASSISTANT_ROLE);
  }
  @Post('visits')
  @ROLES(...TEAM_ROLES, ASSISTANT_ROLE)
  createVisitFromAI(@Req() req:any, @Body() createVisitDto: VisitDto)
  {

    const assistant = req.user.role === ASSISTANT_ROLE;
    if (assistant && (createVisitDto.lead_id !== req.user.leadId || createVisitDto.contact_id !== req.user.contactId))
      throw new ForbiddenException('A booking must belong to the current customer');
    return this.bookingService.createVisitFromAI(createVisitDto, req.user.organizationId, assistant);
  }
  
  @Get('visits')
  getVisits(@Req() req:any) {
    return this.bookingService.getVisits(req.user.organizationId);
  }
  @Get('leads/:leadId/properties/:propertyId/upcoming-visits')
  @ROLES(...TEAM_ROLES, ASSISTANT_ROLE)
  upcoming(@Req() req: any, @Param('leadId', ParseUUIDPipe) leadId: string,
           @Param('propertyId', ParseUUIDPipe) propertyId: string) {
    if (req.user.role === ASSISTANT_ROLE && leadId !== req.user.leadId)
      throw new ForbiddenException('Only the current customer’s visits are available');
    return this.bookingService.upcomingVisits(req.user.organizationId, leadId, propertyId);
  }

  @Patch('visits/:id/reschedule')
  @ROLES(...TEAM_ROLES, ASSISTANT_ROLE)
  reschedule(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: RescheduleVisitDto) {
    return this.bookingService.rescheduleVisit(id, body.starts_at, req.user.organizationId, body.duration_minutes,
      req.user.role === ASSISTANT_ROLE ? req.user.leadId : undefined);
  }
  @Patch('/visits/:id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req:any) {
    return this.bookingService.cancelVisit(id, req.user.organizationId);
  }
}