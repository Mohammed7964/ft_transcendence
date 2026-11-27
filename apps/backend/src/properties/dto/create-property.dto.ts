import { IsString, IsNotEmpty, IsNumber, IsPositive, IsIn, IsOptional, IsInt, Min, Max, MaxLength } from "class-validator";

// Allowed values, shared with UpdatePropertyDto so both stay in sync.
export const PROPERTY_TYPES = ['apartment', 'villa', 'house', 'riad', 'land', 'office'];
export const LISTING_TYPES = ['sale', 'rent'];
// 'hidden' = archived: not shown in the normal list, can be restored.
export const PROPERTY_STATUSES = ['available', 'reserved', 'sold', 'rented', 'hidden'];

// The Max / MaxLength limits match the column sizes in prisma/schema.prisma.
// Without them, a too-long value would pass validation and crash in Postgres (500).
export class CreatePropertyDto
{
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    title: string;

    @IsNumber()
    @IsPositive()
    @Max(999999999999) // column is Decimal(14, 2)
    price: number;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    country: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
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
    @IsNumber()
    @IsPositive()
    @Max(99999999) // column is Decimal(10, 2)
    area?: number;
}
