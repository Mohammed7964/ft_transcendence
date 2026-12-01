import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const STATUSES = ['New', 'Contacted', 'Interested', 'Visit Scheduled', 'Closed', 'Lost'];

const WITH_DETAILS = {
  visitors: true,
} as const;

function isText(value: any) {
  return typeof value === 'string' && value.trim() !== '';
}

function checkStatus(status: any) {
  if (status !== undefined && !STATUSES.includes(status)) {
    throw new BadRequestException('Invalid lead status');
  }
}

function toNumber(value: any, field: string, wholeNumber = false) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || (wholeNumber && !Number.isInteger(n))) {
    throw new BadRequestException(`${field} must be a valid number`);
  }
  return n;
}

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

const MAX_IMPORT = 500;

function cleanText(value: any) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).trim();
}

function parsingRow(row: any) {
  if (!row || typeof row !== 'object') {
    return { error: 'Row is not valid' };
  }

  const name = cleanText(row.name);
  const phone = cleanText(row.phone);
  const email = cleanText(row.email);
  const city = cleanText(row.city);
  const status = cleanText(row.status);
  const budget = cleanText(row.budget);
  const bedrooms = cleanText(row.bedrooms);
  const notes = cleanText(row.notes);

  if (name === '') {
    return { error: 'Name is required' };
  }
  if (name.length > 255) {
    return { error: 'Name is too long (max 255)' };
  }
  if (phone === '') {
    return { error: 'Phone is required' };
  }
  if (phone.length > 13) {
    return { error: 'Phone is too long (max 13)' };
  }
  if (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: `Invalid email "${email}"` };
  }
  if (email.length > 255) {
    return { error: 'Email is too long (max 255)' };
  }
  if (city.length > 100) {
    return { error: 'City is too long (max 100)' };
  }
  if (status !== '' && !STATUSES.includes(status)) {
    return { error: `Invalid status "${status}"` };
  }
  if (budget !== '' && (isNaN(Number(budget)) || Number(budget) < 0)) {
    return { error: 'Budget must be a positive number' };
  }
  if (bedrooms !== '' && (!Number.isInteger(Number(bedrooms)) || Number(bedrooms) < 0)) {
    return { error: 'Bedrooms must be a whole number' };
  }

  return {
    lead: {
      name,
      phone,
      email: email || null,
      city: city || null,
      status: status || 'New',
      budget: budget === '' ? null : Number(budget),
      bedrooms: bedrooms === '' ? null : Number(bedrooms),
      notes: notes || null,
    },
  };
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
      include: WITH_DETAILS,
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

  async importLeads(organizationId: string, rows: any) {
    const prisma = this.prisma as any;

    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestException('No leads to import');
    }
    if (rows.length > MAX_IMPORT) {
      throw new BadRequestException(`You can import at most ${MAX_IMPORT} leads at once`);
    }

    const goodRows: any[] = [];
    const errors: { line: number; message: string }[] = [];

    rows.forEach((row: any, index: number) => {
      const result = parsingRow(row);
      if (result.error) {
        errors.push({ line: index + 2, message: result.error });
      } else {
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
              email: lead.email,
            },
          });
        }

        await tx.leads.create({
          data: {
            organization_id: organizationId,
            visitor_id: visitor.id,
            desired_city: lead.city,
            budget: lead.budget,
            bedrooms: lead.bedrooms,
            status: lead.status,
            notes: lead.notes,
          },
        });
      }
    });

    return { imported: goodRows.length, errors };
  }

  async create(organizationId: string, body: any) {
    const { name, email, phone, city, budget, bedrooms, status, notes } = body;
    const prisma = this.prisma as any;

    if (!isText(name) || !isText(phone)) {
      throw new BadRequestException('Name and phone are required');
    }
    checkStatus(status);
    const budgetValue = toNumber(budget, 'Budget');
    const bedroomsValue = toNumber(bedrooms, 'Bedrooms', true);

    const lead = await prisma.$transaction(async (tx: any) => {
      const existing = await tx.visitors.findFirst({
        where: { organization_id: organizationId, phone: phone.trim() },
      });
      const visitor = existing
        ? await tx.visitors.update({
            where: { id: existing.id },
            data: { name: name.trim(), email: email || existing.email },
          })
        : await tx.visitors.create({
            data: {
              organization_id: organizationId,
              name: name.trim(),
              phone: phone.trim(),
              email: email || null,
            },
          });

      return tx.leads.create({
        data: {
          organization_id: organizationId,
          visitor_id: visitor.id,
          desired_city: city || null,
          budget: budgetValue,
          bedrooms: bedroomsValue,
          status: status ?? 'New',
          notes: notes || null,
        },
        include: WITH_DETAILS,
      });
    });

    return { lead: this.formatLead(lead) };
  }

  async update(organizationId: string, id: string, body: any) {
    const prisma = this.prisma as any;
    const exists = await prisma.leads.findFirst({
      where: { id, organization_id: organizationId },
    });
    if (!exists) throw new NotFoundException('Lead not found');

    if (!STATUSES.includes(body.status)) {
      throw new BadRequestException('Invalid lead status');
    }

    const lead = await prisma.leads.update({
      where: { id },
      data: { status: body.status },
      include: WITH_DETAILS,
    });

    return { lead: this.formatLead(lead) };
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
