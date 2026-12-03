import { Test, TestingModule } from '@nestjs/testing';
import { PropertiesService } from './properties.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConflictException } from '@nestjs/common';

// We never touch a real database in these tests: PrismaService is replaced
// by a small fake that keeps properties in an array.

const AGENCY_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const AGENCY_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const rows = [
    { id: 'p-a1', organization_id: AGENCY_A, title: 'A villa', city: 'Rabat', status: 'available' },
    { id: 'p-a2', organization_id: AGENCY_A, title: 'A old flat', city: 'Agadir', status: 'hidden' },
    { id: 'p-b1', organization_id: AGENCY_B, title: 'B riad', city: 'Fes', status: 'available' },
];

let nextUpdateManyCount = 1;

// Only what the service uses. findFirst / findMany filter on id, organization_id and a simple status.
function makeFakePrisma() {
    const matches = (row: any, where: any) =>
        (where.id === undefined || row.id === where.id) &&
        row.organization_id === where.organization_id && // the fake refuses to work without it
        (where.status === undefined ||
            (typeof where.status === 'string' ? row.status === where.status : row.status !== where.status.not));
    return {
        properties: {
            findFirst: jest.fn(async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null),
            findMany: jest.fn(async ({ where }: any) => rows.filter((r) => matches(r, where))),
            create: jest.fn(async ({ data }: any) => ({ id: 'new', ...data })),
            update: jest.fn(async ({ where, data }: any) => ({ ...rows.find((r) => r.id === where.id), ...data })),
            // count 0 when the row "changed since" (the test decides with nextUpdateManyCount)
            updateMany: jest.fn(async () => ({ count: nextUpdateManyCount })),
        },
    };
}

describe('PropertiesService', () => {
    let service: PropertiesService;
    let prisma: ReturnType<typeof makeFakePrisma>;

    beforeEach(async () => {
        nextUpdateManyCount = 1;
        prisma = makeFakePrisma();
        const module: TestingModule = await Test.createTestingModule({
            providers: [PropertiesService, { provide: PrismaService, useValue: prisma }],
        }).compile();
        service = module.get<PropertiesService>(PropertiesService);
    });

    // What findAll() asked Prisma for (the arguments of the last findMany call)
    const lastFindManyArgs = () => prisma.properties.findMany.mock.calls.at(-1)![0];

    describe('filters (findAll)', () => {
        it('always filters by organization and hides archived properties by default', async () => {
            await service.findAll(AGENCY_A, {} as any);
            expect(lastFindManyArgs().where).toEqual({ organization_id: AGENCY_A, status: { not: 'hidden' } });
        });

        it('minPrice bigger than maxPrice -> 400 (equal is fine)', async () => {
            await expect(service.findAll(AGENCY_A, { minPrice: '500', maxPrice: '100' } as any)).rejects.toThrow('minPrice');
            await expect(service.findAll(AGENCY_A, { minPrice: '100', maxPrice: '100' } as any)).resolves.toBeDefined();
        });

        it('status=hidden shows only archived properties (Hidden tab)', async () => {
            await service.findAll(AGENCY_A, { status: 'hidden' } as any);
            expect(lastFindManyArgs().where.status).toBe('hidden');
        });

        it('adds city, types, price range and bedrooms filters', async () => {
            await service.findAll(AGENCY_A, {
                city: 'Rabat', listing_type: 'rent', property_type: 'apartment',
                minPrice: 1000, maxPrice: 5000, bedrooms: 2,
            } as any);
            expect(lastFindManyArgs().where).toMatchObject({
                organization_id: AGENCY_A,
                city: { equals: 'Rabat', mode: 'insensitive' }, // "rabat" also matches
                listing_type: 'rent',
                property_type: 'apartment',
                price: { gte: 1000, lte: 5000 },
                bedrooms: { gte: 2 },
            });
        });

        it('sorts by price and paginates with skip/take', async () => {
            await service.findAll(AGENCY_A, { sort: 'price_asc', page: 3, limit: 10 } as any);
            const args = lastFindManyArgs();
            expect(args.orderBy).toEqual({ price: 'asc' });
            expect(args.skip).toBe(20); // (page 3 - 1) * 10
            expect(args.take).toBe(10);
        });

        it('newest first when no sort is given', async () => {
            await service.findAll(AGENCY_A, {} as any);
            expect(lastFindManyArgs().orderBy).toEqual({ created_at: 'desc' });
        });
    });

    describe('cities (findCities)', () => {
        it('asks for the distinct cities of the agency only, sorted A -> Z', async () => {
            await service.findCities(AGENCY_A);
            expect(lastFindManyArgs()).toEqual({
                where: { organization_id: AGENCY_A }, // archived included: the Hidden tab needs them too
                distinct: ['city'],
                select: { city: true },
                orderBy: { city: 'asc' },
            });
        });

        it('returns plain strings and never the cities of another agency', async () => {
            const cities = await service.findCities(AGENCY_A);
            expect(cities).toEqual(expect.arrayContaining(['Rabat', 'Agadir']));
            expect(cities).not.toContain('Fes'); // agency B
        });
    });

    describe('organization scoping', () => {
        it('a list only contains the properties of the user agency', async () => {
            const listA = await service.findAll(AGENCY_A, {} as any);
            const listB = await service.findAll(AGENCY_B, {} as any);
            expect(listA.map((p: any) => p.id)).toEqual(['p-a1']);
            expect(listB.map((p: any) => p.id)).toEqual(['p-b1']);
        });

        it('findOne returns null for a property of another agency', async () => {
            expect(await service.findOne('p-b1', AGENCY_A)).toBeNull();
            expect(await service.findOne('p-a1', AGENCY_A)).not.toBeNull();
        });

        it('create uses the organization from the token, not from the body', async () => {
            const body = { title: 'x', organization_id: AGENCY_B } as any; // even if something slipped through
            await service.create(body, AGENCY_A);
            expect(prisma.properties.create.mock.calls[0][0].data.organization_id).toBe(AGENCY_A);
        });

        it('update of another agency property returns null and changes nothing', async () => {
            expect(await service.update({ title: 'hacked' }, 'p-b1', AGENCY_A)).toBeNull();
            expect(prisma.properties.update).not.toHaveBeenCalled();
            expect(prisma.properties.updateMany).not.toHaveBeenCalled();
        });

        it('archive of another agency property returns null and changes nothing', async () => {
            expect(await service.archive('p-b1', AGENCY_A)).toBeNull();
            expect(prisma.properties.update).not.toHaveBeenCalled();
        });

        it('archive of own property sets status hidden (nothing is deleted)', async () => {
            const archived = await service.archive('p-a1', AGENCY_A);
            expect(archived?.status).toBe('hidden');
        });
    });

    describe('two users editing at the same time (update)', () => {
        const lastUpdateManyArgs = () => (prisma.properties.updateMany.mock.calls.at(-1) as any)[0];

        it('the write is ONE updateMany filtered by id AND organization', async () => {
            await service.update({ title: 'New' }, 'p-a1', AGENCY_A);
            expect(lastUpdateManyArgs().where).toEqual({ id: 'p-a1', organization_id: AGENCY_A });
            expect(lastUpdateManyArgs().data.title).toBe('New');
        });

        it('with expected_updated_at: only matches the version the form was loaded with', async () => {
            await service.update({ title: 'New', expected_updated_at: '2026-01-01T10:00:00.123Z' }, 'p-a1', AGENCY_A);
            const { where, data } = lastUpdateManyArgs();
            expect(where.updated_at.gte.toISOString()).toBe('2026-01-01T10:00:00.123Z');
            expect(where.updated_at.lt.toISOString()).toBe('2026-01-01T10:00:00.124Z');
            expect(data.expected_updated_at).toBeUndefined(); // never sent to Prisma as a column
        });

        it('property changed since the form was loaded -> 409 Conflict', async () => {
            nextUpdateManyCount = 0;
            await expect(service.update({ title: 'Old form', expected_updated_at: '2026-01-01T10:00:00.000Z' }, 'p-a1', AGENCY_A))
                .rejects.toThrow(ConflictException);
        });
    });
});
