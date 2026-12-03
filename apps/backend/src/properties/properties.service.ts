import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import { ONLY_PHOTOS } from './property-images.service';

@Injectable()
export class PropertiesService {
    constructor (private prisma: PrismaService) {}

    async findAll(organizationId: string, query: QueryPropertyDto){
        const page = Number(query.page) || 1;
        const limit = Number(query.limit) || 20;
        // ?minPrice=500&maxPrice=100 can never match anything: say it clearly (400) instead of an empty list
        if (query.minPrice !== undefined && query.maxPrice !== undefined && Number(query.minPrice) > Number(query.maxPrice))
            throw new BadRequestException('minPrice must be less than or equal to maxPrice');
        const where: any = { organization_id: organizationId};
        let orderBy: any = {created_at: 'desc'};
        // mode 'insensitive': ?city=marrakech also finds "Marrakech"
        if (query.city)
            where.city = { equals: query.city, mode: 'insensitive' };
        if (query.listing_type)
            where.listing_type = query.listing_type;
        if (query.property_type)
            where.property_type = query.property_type;
        if (query.status)
            where.status = query.status;
        else
            where.status = {not: 'hidden'};
        if (query.minPrice || query.maxPrice)
            where.price = {};
        if (query.maxPrice)
            where.price.lte = Number(query.maxPrice);
        if (query.minPrice)
            where.price.gte = Number(query.minPrice);
        if (query.bedrooms)
            where.bedrooms = { gte: Number(query.bedrooms)};
        if (query.sort === 'price_asc')
            orderBy = { price: 'asc'};
        if (query.sort === 'price_desc')
            orderBy = { price: 'desc'};
        return this.prisma.properties.findMany({
            where: where,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: orderBy,
            // only the cover (photo with display_order 0) for the cards, never a PDF
            include: { property_images: { where: ONLY_PHOTOS, orderBy: { display_order: 'asc' }, take: 1 } },
        });
    }
    // The cities used by this agency's properties (for the list filter), A -> Z, no duplicates.
    // Archived ones are included, so the filter also works on the Hidden tab.
    async findCities(organizationId: string){
        const rows = await this.prisma.properties.findMany({
            where: { organization_id: organizationId },
            distinct: ['city'],          // SQL: SELECT DISTINCT city
            select: { city: true },      // we only need this column
            orderBy: { city: 'asc' },
        });
        return rows.map((row) => row.city); // [{ city: 'Rabat' }] -> ['Rabat']
    }
    async findOne(propertyId: string, organizationId: string){
        return this.prisma.properties.findFirst({
            where: { id: propertyId, organization_id: organizationId},
            // all photos and PDFs, each in its order (cover = first photo). The frontend splits them by extension.
            include: { property_images: { orderBy: { display_order: 'asc' } } },
        });
    }
    async create(dto: CreatePropertyDto, organizationId: string){
        return this.prisma.properties.create({
            data: {...dto , organization_id: organizationId}
        });
    }
    // Returns the updated property, or null if it is not in this organization (-> 404).
    async update(dto: UpdatePropertyDto, propertyId: string, organizationId: string){
        // expected_updated_at is not a column: it is only used for the check below
        const { expected_updated_at, ...changes } = dto;
        const property = await this.findOne(propertyId, organizationId);
        if (!property)
            return null;
        const where: Prisma.propertiesWhereInput = { id: propertyId, organization_id: organizationId };
        // "Optimistic lock": the edit form sends the updated_at it was loaded with.
        // If someone else saved (or archived) the property since, updated_at changed,
        // so nothing matches and we answer 409 instead of erasing their changes.
        if (expected_updated_at) {
            const seen = new Date(expected_updated_at);
            // Postgres keeps microseconds, JavaScript only milliseconds: accept the whole millisecond
            where.updated_at = { gte: seen, lt: new Date(seen.getTime() + 1) };
        }
        // updateMany = ONE SQL "UPDATE ... WHERE ...": the check and the write can't be split
        // by another request (with two saves at the same time, only the first one matches).
        const result = await this.prisma.properties.updateMany({
            where,
            data: { ...changes, updated_at: new Date() },
        });
        if (result.count === 0)
            throw new ConflictException('Someone else changed this property while you were editing it. Reload the page to see their changes.');
        return this.prisma.properties.findFirst({ where: { id: propertyId, organization_id: organizationId } });
    }
    async archive(propertyId: string, organizationId: string){
        const property = await this.findOne(propertyId, organizationId);
        if (!property)
            return null;
        return this.prisma.properties.update({
            where: {id: propertyId},
            data: {status: 'hidden', updated_at: new Date()},
        });
    }
}