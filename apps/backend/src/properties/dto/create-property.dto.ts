import { IsString, IsNotEmpty, IsNumber, IsPositive, IsIn, IsOptional, IsInt, Min, Max, MaxLength, Matches } from "class-validator";
import { MOROCCAN_CITIES } from "../moroccan-cities";

export const PROPERTY_TYPES = ['apartment', 'villa', 'house', 'riad', 'land', 'office'];
export const LISTING_TYPES = ['sale', 'rent'];
export const PROPERTY_STATUSES = ['available', 'reserved', 'sold', 'rented', 'hidden'];
export const CITY_MESSAGE = 'city must be a Moroccan city from the list';
export const NOT_BLANK = /\S/;

export class CreatePropertyDto
{
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    @Matches(NOT_BLANK, { message: 'title must not be only spaces' })
    title: string;

    @IsNumber({ maxDecimalPlaces: 2 })
    @IsPositive()
    @Max(999999999999)
    price: number;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    @Matches(NOT_BLANK, { message: 'country must not be only spaces' })
    country: string;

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
    @Max(99999999)
    area?: number;
}
