import 'reflect-metadata'; // normally loaded by Nest; needed here because we use class-validator alone
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { MOROCCAN_CITIES } from '../moroccan-cities';
import { CreatePropertyDto } from './create-property.dto';
import { UpdatePropertyDto } from './update-property.dto';
import { QueryPropertyDto } from './query-property.dto';

// Same steps as the global ValidationPipe in main.ts:
// 1) plainToInstance turns the JSON into a DTO object, 2) validate() runs the decorators.
// whitelist + forbidNonWhitelisted = unknown fields are an error (like in main.ts).
async function errorsFor(dtoClass: any, body: object) {
    const dto: object = plainToInstance(dtoClass, body as Record<string, unknown>);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    return errors.map((e) => e.property); // names of the invalid fields
}

const validProperty = {
    title: 'Villa with pool',
    price: 1500000,
    country: 'Morocco',
    city: 'Marrakech',
    property_type: 'villa',
    listing_type: 'sale',
};

describe('CreatePropertyDto', () => {
    it('accepts a valid property', async () => {
        expect(await errorsFor(CreatePropertyDto, validProperty)).toEqual([]);
    });

    it('accepts optional fields and null for them', async () => {
        const body = { ...validProperty, bedrooms: 3, bathrooms: 0, area: 250.5, description: null, address: 'Route de Fes' };
        expect(await errorsFor(CreatePropertyDto, body)).toEqual([]);
    });

    it('rejects missing required fields', async () => {
        const errors = await errorsFor(CreatePropertyDto, {});
        expect(errors).toEqual(expect.arrayContaining(['title', 'price', 'country', 'city', 'property_type', 'listing_type']));
    });

    it('rejects a price of 0 or less, and a price sent as text', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, price: 0 })).toEqual(['price']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, price: -5 })).toEqual(['price']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, price: '100' })).toEqual(['price']);
    });

    it('rejects negative or decimal bedrooms', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, bedrooms: -1 })).toEqual(['bedrooms']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, bedrooms: 2.5 })).toEqual(['bedrooms']);
    });

    it('rejects values that are not in the allowed lists', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, property_type: 'castle' })).toEqual(['property_type']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, listing_type: 'swap' })).toEqual(['listing_type']);
    });

    it('rejects a title longer than the database column (255)', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, title: 'x'.repeat(256) })).toEqual(['title']);
    });

    it('rejects a title or country made only of spaces', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, title: '   ' })).toEqual(['title']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, country: ' ' })).toEqual(['country']);
        expect(await errorsFor(UpdatePropertyDto, { title: '  ' })).toEqual(['title']);
    });

    it('rejects a price or area with more than 2 decimals (the columns keep 2)', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, price: 100.555 })).toEqual(['price']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, area: 80.123 })).toEqual(['area']);
        expect(await errorsFor(UpdatePropertyDto, { price: 100.5 })).toEqual([]);
        expect(await errorsFor(UpdatePropertyDto, { price: 100.555 })).toEqual(['price']);
    });

    it('rejects organization_id: the client can never choose the agency', async () => {
        const body = { ...validProperty, organization_id: '11111111-1111-1111-1111-111111111111' };
        expect(await errorsFor(CreatePropertyDto, body)).toEqual(['organization_id']);
    });

    it('accepts every city of the fixed list', async () => {
        for (const city of MOROCCAN_CITIES)
            expect(await errorsFor(CreatePropertyDto, { ...validProperty, city })).toEqual([]);
    });

    it('rejects a city that is not in the list (other spelling, wrong case, empty)', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, city: 'Tanja' })).toEqual(['city']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, city: 'marrakech' })).toEqual(['city']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, city: 'Paris' })).toEqual(['city']);
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, city: '' })).toEqual(['city']);
    });

    it('POST with city "Tanja" is a 400 with a short message about the city', async () => {
        // The same pipe as main.ts: it throws BadRequestException, which Nest sends as HTTP 400
        const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
        const error = await pipe
            .transform({ ...validProperty, city: 'Tanja' }, { type: 'body', metatype: CreatePropertyDto })
            .catch((e) => e); // keep the thrown error to look at it
        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getStatus()).toBe(400);
        expect(error.getResponse().message).toEqual(['city must be a Moroccan city from the list']);
    });

    it('rejects status on create (new properties are always "available")', async () => {
        expect(await errorsFor(CreatePropertyDto, { ...validProperty, status: 'sold' })).toEqual(['status']);
    });
});

describe('UpdatePropertyDto', () => {
    it('accepts an empty body and a partial body', async () => {
        expect(await errorsFor(UpdatePropertyDto, {})).toEqual([]);
        expect(await errorsFor(UpdatePropertyDto, { price: 900000 })).toEqual([]);
    });

    it('accepts null for nullable columns (clears the value)', async () => {
        expect(await errorsFor(UpdatePropertyDto, { bedrooms: null, area: null, description: null })).toEqual([]);
    });

    it('rejects null for NOT NULL columns', async () => {
        expect(await errorsFor(UpdatePropertyDto, { title: null })).toEqual(['title']);
        expect(await errorsFor(UpdatePropertyDto, { price: null })).toEqual(['price']);
    });

    it('accepts status "available" (restore) and rejects unknown statuses', async () => {
        expect(await errorsFor(UpdatePropertyDto, { status: 'available' })).toEqual([]);
        expect(await errorsFor(UpdatePropertyDto, { status: 'deleted' })).toEqual(['status']);
    });

    it('rejects organization_id', async () => {
        expect(await errorsFor(UpdatePropertyDto, { organization_id: 'x' })).toEqual(['organization_id']);
    });

    it('checks the city only when it is sent', async () => {
        expect(await errorsFor(UpdatePropertyDto, { city: 'Tangier' })).toEqual([]);
        expect(await errorsFor(UpdatePropertyDto, { city: 'Tanja' })).toEqual(['city']);
        expect(await errorsFor(UpdatePropertyDto, { city: null })).toEqual(['city']); // NOT NULL column
    });
});

describe('QueryPropertyDto', () => {
    it('turns query strings into numbers (?minPrice=100 arrives as text)', async () => {
        const dto = plainToInstance(QueryPropertyDto, { minPrice: '100', bedrooms: '2', page: '3' });
        expect(dto.minPrice).toBe(100);
        expect(dto.bedrooms).toBe(2);
        expect(dto.page).toBe(3);
        expect(await validate(dto)).toEqual([]);
    });

    it('rejects a city filter longer than the column (100)', async () => {
        expect(await errorsFor(QueryPropertyDto, { city: 'x'.repeat(101) })).toEqual(['city']);
    });

    it('rejects bad filters', async () => {
        expect(await errorsFor(QueryPropertyDto, { sort: 'random' })).toEqual(['sort']);
        expect(await errorsFor(QueryPropertyDto, { minPrice: '-1' })).toEqual(['minPrice']);
        expect(await errorsFor(QueryPropertyDto, { limit: '1000' })).toEqual(['limit']);
        expect(await errorsFor(QueryPropertyDto, { status: 'deleted' })).toEqual(['status']);
    });
});
