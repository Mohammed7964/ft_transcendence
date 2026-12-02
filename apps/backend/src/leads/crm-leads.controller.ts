import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { LeadsService } from './leads.service';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { ROLES } from '../decorator/roles.decorator';

@Controller('leads')
@UseGuards(AuthenticationGuard)
export class CrmLeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  findAll(@Req() req: any) {
    return this.leadsService.findAll(req.user.organizationId);
  }

  @Get('export')
  async export(@Req() req: any, @Query('format') format: string, @Res({ passthrough: true }) res: Response,){
    if (format !== 'csv' && format !== 'json') {
      throw new BadRequestException('Format must be csv or json');
    }
    const file = await this.leadsService.exportLeads(req.user.organizationId, format);
    res.setHeader('Content-Disposition', `attachment; filename="leads.${format}"`);
    return file;
  }

  @Post()
  async create(@Req() req: any, @Body() body: any) {
    const { lead } = await this.leadsService.create(req.user.organizationId, body);
    return lead;
  }

  @Post('import')
  @ROLES('owner', 'moderator')
  @UseGuards(AuthorizationGuard)
  importLeads(@Req() req: any, @Body() body: any) {
    return this.leadsService.importLeads(req.user.organizationId, body.leads);
  }

  @Patch(':id')
  async update(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: any) {
    const { lead } = await this.leadsService.update(req.user.organizationId, id, body);
    return lead;
  }

  @Delete(':id')
  @ROLES('owner', 'moderator')
  @UseGuards(AuthorizationGuard)
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.leadsService.remove(req.user.organizationId, id);
  }
}
