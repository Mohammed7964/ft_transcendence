import { Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLeadDto } from '../dtos/lead.dto';

const EXPORT_COLUMNS = ['name', 'phone', 'email', 'status', 'budget', 'city', 'bedrooms', 'notes'];

function csvCell(value: any) {
  if (value === null || value === undefined) {
    return '';
  }
  const text = String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function parsingRow(row: any) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    return { error: 'Row is not valid' };
  }

  const lead = plainToInstance(CreateLeadDto, row);
  const errors = validateSync(lead, { whitelist: true });

  if (errors.length > 0) {
    const messages = Object.values(errors[0].constraints || {});
    return { error: messages[0] || 'Invalid ' + errors[0].property };
  }
  return { lead };
}

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  private formatLead(lead: any) {
    const visitor = lead.visitors;
    return {
      id: lead.id,
      name: visitor.name ?? '',
      email: visitor.email ?? '',
      phone: visitor.phone ?? '',
      city: lead.desired_city ?? '',
      budget: lead.budget?.toString() ?? '',
      bedrooms: lead.bedrooms ?? '',
      status: lead.status,
      notes: lead.notes ?? '',
      created_at: lead.created_at,
    };
  }

  async findAll(organizationId: string) {
    const prisma = this.prisma as any;
    const leads = await prisma.leads.findMany({
      where: { organization_id: organizationId },
      include: { visitors: true },
      orderBy: { created_at: 'desc' },
    });
    return leads.map((lead: any) => this.formatLead(lead));
  }

  async exportLeads(organizationId: string, format: string) {
    const leads = await this.findAll(organizationId);

    if (format === 'json') {
      return JSON.stringify(leads, null, 2);
    }
    const header = EXPORT_COLUMNS.join(',');
    const rows = leads.map((lead: any) => {
      const cells = EXPORT_COLUMNS.map((column) => csvCell(lead[column]));
      return cells.join(',');
    });
    return [header, ...rows].join('\n');
  }

  async importLeads(organizationId: string, rows: any[]) {
    const prisma = this.prisma as any;
    const goodRows: CreateLeadDto[] = [];
    const errors: { line: number; message: string }[] = [];

    rows.forEach((row: any, index: number) => {
      const result = parsingRow(row);
      if (result.error) {
        errors.push({ line: index + 2, message: result.error });
      } else if (result.lead) {
        goodRows.push(result.lead);
      }
    });

    await prisma.$transaction(async (tx: any) => {
      for (const lead of goodRows) {
        let visitor = await tx.visitors.findFirst({
          where: { organization_id: organizationId, phone: lead.phone },
        });
        if (!visitor) {
          visitor = await tx.visitors.create({
            data: {
              organization_id: organizationId,
              name: lead.name,
              phone: lead.phone,
              email: lead.email ?? null,
            },
          });
        }

        await tx.leads.create({
          data: {
            organization_id: organizationId,
            visitor_id: visitor.id,
            desired_city: lead.city ?? null,
            budget: lead.budget ?? null,
            bedrooms: lead.bedrooms ?? null,
            status: lead.status ?? 'New',
            notes: lead.notes ?? null,
          },
        });
      }
    });

    return { imported: goodRows.length, errors };
  }

  async create(organizationId: string, body: CreateLeadDto) {
    const prisma = this.prisma as any;

    const lead = await prisma.$transaction(async (tx: any) => {
      let visitor = await tx.visitors.findFirst({
        where: { organization_id: organizationId, phone: body.phone },
      });
      if (visitor) {
        visitor = await tx.visitors.update({
          where: { id: visitor.id },
          data: { name: body.name, email: body.email ?? visitor.email },
        });
      } else {
        visitor = await tx.visitors.create({
          data: {
            organization_id: organizationId,
            name: body.name,
            phone: body.phone,
            email: body.email ?? null,
          },
        });
      }

      return tx.leads.create({
        data: {
          organization_id: organizationId,
          visitor_id: visitor.id,
          desired_city: body.city ?? null,
          budget: body.budget ?? null,
          bedrooms: body.bedrooms ?? null,
          status: body.status ?? 'New',
          notes: body.notes ?? null,
        },
        include: { visitors: true },
      });
    });

    return this.formatLead(lead);
  }

  async update(organizationId: string, id: string, status: string) {
    const prisma = this.prisma as any;
    const exists = await prisma.leads.findFirst({
      where: { id, organization_id: organizationId },
    });
    if (!exists) throw new NotFoundException('Lead not found');

    const lead = await prisma.leads.update({
      where: { id },
      data: { status },
      include: { visitors: true },
    });

    return this.formatLead(lead);
  }

  async remove(organizationId: string, id: string) {
    const prisma = this.prisma as any;
    const exists = await prisma.leads.findFirst({
      where: { id, organization_id: organizationId },
    });
    if (!exists) throw new NotFoundException('Lead not found');

    await prisma.leads.delete({ where: { id } });
    return { deleted: true };
  }
}
