import { IsString, IsNotEmpty, IsNumber, IsPositive, IsIn, IsOptional, IsInt, Min, Max, MaxLength, Matches } from "class-validator";
import { MOROCCAN_CITIES } from "../moroccan-cities";

// Allowed values, shared with UpdatePropertyDto so both stay in sync.
export const PROPERTY_TYPES = ['apartment', 'villa', 'house', 'riad', 'land', 'office'];
export const LISTING_TYPES = ['sale', 'rent'];
// 'hidden' = archived: not shown in the normal list, can be restored.
export const PROPERTY_STATUSES = ['available', 'reserved', 'sold', 'rented', 'hidden'];
// Short message: the default one would print all 90 cities.
// It starts with "city" so the frontend shows it under the City field.
export const CITY_MESSAGE = 'city must be a Moroccan city from the list';
// At least one character that is not a space: "   " is refused (IsNotEmpty alone accepts it).
export const NOT_BLANK = /\S/;

// The Max / MaxLength limits match the column sizes in prisma/schema.prisma.
// Without them, a too-long value would pass validation and crash in Postgres (500).
export class CreatePropertyDto
{
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    @Matches(NOT_BLANK, { message: 'title must not be only spaces' })
    title: string;

    @IsNumber({ maxDecimalPlaces: 2 }) // column has 2 decimals: 100.555 would be rounded silently
    @IsPositive()
    @Max(999999999999) // column is Decimal(14, 2)
    price: number;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    @Matches(NOT_BLANK, { message: 'country must not be only spaces' })
    country: string;

    // Only cities from the fixed list (moroccan-cities.ts): "Tanja" or "casa" -> 400.
    // The form only offers this list, but we check again here: never trust the client.
    @IsString()
    @IsIn(MOROCCAN_CITIES, { message: CITY_MESSAGE })
    city: string;

    @IsString()
    @IsIn(PROPERTY_TYPES)
    property_type: string;

    @IsString()
    @IsIn(LISTING_TYPES)
    listing_type: string;

    @IsString()
    @IsOptional()
    @MaxLength(5000)
    description?: string;

    @IsString()
    @IsOptional()
    @MaxLength(255)
    address?: string;

    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(100)
    bedrooms?: number;

    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(100)
    bathrooms?: number;

    @IsOptional()
    @IsNumber({ maxDecimalPlaces: 2 })
    @IsPositive()
    @Max(99999999) // column is Decimal(10, 2)
    area?: number;
}
