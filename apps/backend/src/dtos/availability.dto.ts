import { IsString, IsNotEmpty, IsDateString, IsOptional, IsInt, Min, Max, IsUUID } from 'class-validator';

export class GetAvailabilityDto {
  @IsUUID()
  @IsNotEmpty()
  property_id: string;

  @IsDateString()
  preferred_date: string;

  @IsString()
  @IsNotEmpty()
  timezone: string;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(120)
  duration_minutes?: number;
}
