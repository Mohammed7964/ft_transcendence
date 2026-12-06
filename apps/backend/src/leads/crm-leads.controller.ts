import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { LeadsService } from './leads.service';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { ROLES } from '../decorator/roles.decorator';
import { CreateLeadDto, ExportLeadsQueryDto, ImportLeadsDto, UpdateLeadStatusDto } from '../dtos/lead.dto';

@Controller('leads')
@UseGuards(AuthenticationGuard, AuthorizationGuard)
export class CrmLeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  findAll(@Req() req: any) {
    return this.leadsService.findAll(req.user.organizationId);
  }

  @Get('export')
  async export(@Req() req: any, @Query() query: ExportLeadsQueryDto, @Res({ passthrough: true }) res: Response) {
    const file = await this.leadsService.exportLeads(req.user.organizationId, query.format);
    res.setHeader('Content-Disposition', `attachment; filename="leads.${query.format}"`);
    return file;
  }

  @Post()
  create(@Req() req: any, @Body() body: CreateLeadDto) {
    return this.leadsService.create(req.user.organizationId, body);
  }

  @Post('import')
  @ROLES('owner', 'moderator')
  importLeads(@Req() req: any, @Body() body: ImportLeadsDto) {
    return this.leadsService.importLeads(req.user.organizationId, body.leads);
  }

  @Patch(':id')
  update(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateLeadStatusDto) {
    return this.leadsService.update(req.user.organizationId, id, body.status);
  }

  @Delete(':id')
  @ROLES('owner', 'moderator')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.leadsService.remove(req.user.organizationId, id);
  }
}
