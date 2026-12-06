import { IsString, IsNotEmpty, IsNumber, IsPositive, IsIn, IsOptional, IsInt, Min, Max, MaxLength, Matches, ValidateIf, IsISO8601 } from "class-validator";
import { PROPERTY_TYPES, LISTING_TYPES, PROPERTY_STATUSES, CITY_MESSAGE, NOT_BLANK } from "./create-property.dto";
import { MOROCCAN_CITIES } from "../moroccan-cities";

const skipIfMissing = (field: string) => ValidateIf((body) => body[field] !== undefined);
export class UpdatePropertyDto
{
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    @Matches(NOT_BLANK, { message: 'title must not be only spaces' })
    @skipIfMissing('title')
    title?: string;

    @IsNumber({ maxDecimalPlaces: 2 })
    @IsPositive()
    @Max(999999999999)
    @skipIfMissing('price')
    price?: number;

    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    @Matches(NOT_BLANK, { message: 'country must not be only spaces' })
    @skipIfMissing('country')
    country?: string;

    @IsString()
    @IsIn(MOROCCAN_CITIES, { message: CITY_MESSAGE })
    @skipIfMissing('city')
    city?: string;

    @IsString()
    @IsIn(PROPERTY_TYPES)
    @skipIfMissing('property_type')
    property_type?: string;

    @IsString()
    @IsIn(LISTING_TYPES)
    @skipIfMissing('listing_type')
    listing_type?: string;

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

    @IsString()
    @IsIn(PROPERTY_STATUSES)
    @skipIfMissing('status')
    status?: string;

    @IsOptional()
    @IsISO8601()
    expected_updated_at?: string;
}
