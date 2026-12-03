import { IsOptional, IsString, IsIn, IsNumber, Min, IsInt, MaxLength } from "class-validator";
import { Type } from "class-transformer";
import { PaginationDto } from "../../dtos/Pagination.dto";
import { PROPERTY_STATUSES, PROPERTY_TYPES, LISTING_TYPES } from "./create-property.dto";

export class QueryPropertyDto extends PaginationDto {
    @IsOptional()
    @IsString()
    @MaxLength(100) // same size as the column
    city?: string;

    @IsOptional()
    @IsIn(LISTING_TYPES)
    listing_type?: string;

    @IsOptional()
    @IsIn(PROPERTY_TYPES)
    property_type?: string;

    @IsOptional()
    @IsIn(PROPERTY_STATUSES)
    status?: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    minPrice?: number;

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    maxPrice?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    bedrooms?: number;

    @IsOptional()
    @IsIn(['newest', 'price_asc', 'price_desc'])
    sort?: string;
}