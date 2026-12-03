
import { GetAvailabilityDto } from '../dtos/availability.dto';
import { VisitDto } from '../dtos/visit.dto';
import { AuthenticationGuard } from '../guards/authentication.guard';

import { Controller, Post, Body, Headers, BadRequestException, Get, Patch, Param, UseGuards,Req, ParseUUIDPipe } from '@nestjs/common';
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
  @Patch('visits/:id/reschedule')
  reschedule( @Param('id') id: string, @Body() body: RescheduleVisitDto, @Req() req:any) {
    return this.bookingService.rescheduleVisit(id, body.starts_at, req.user.organizationId);
  }
  @Patch('/visits/:id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req:any) {
    return this.bookingService.cancelVisit(id, req.user.organizationId);
  }
}