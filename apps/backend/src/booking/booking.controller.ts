
import { GetAvailabilityDto } from '../dtos/availability.dto';
import { VisitDto } from '../dtos/visit.dto';
import { AuthenticationGuard } from '../guards/authentication.guard';

import { Controller, Post, Body, ParseUUIDPipe, Get, Patch, Param, UseGuards,Req } from '@nestjs/common';
import { BookingService } from './booking.service';
import { RescheduleVisitDto } from '../dtos/rescheduleVisit.dto';

@UseGuards(AuthenticationGuard)
@Controller('internal/ai')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post('availability')
  getAvailability(@Body() body: GetAvailabilityDto, @Req() req:any) {
    return this.bookingService.getAvailability(body, req.user.organizationId);
  }
  @Post('visits')
  createVisitFromAI(@Req() req:any, @Body() createVisitDto: VisitDto)
  {

    return this.bookingService.createVisitFromAI(createVisitDto, req.user.organizationId);
  }
  
  @Get('visits')
  getVisits(@Req() req:any) {
    return this.bookingService.getVisits(req.user.organizationId);
  }
  @Get('leads/:leadId/properties/:propertyId/upcoming-visits')
  upcoming(@Req() req: any, @Param('leadId', ParseUUIDPipe) leadId: string,
           @Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.bookingService.upcomingVisits(req.user.organizationId, leadId, propertyId);
  }

  @Patch('visits/:id/reschedule')
  reschedule(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: RescheduleVisitDto) {
    return this.bookingService.rescheduleVisit(id, body.starts_at, req.user.organizationId, body.duration_minutes);
  }
  @Patch('/visits/:id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req:any) {
    return this.bookingService.cancelVisit(id, req.user.organizationId);
  }
}