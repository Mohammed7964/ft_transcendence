import { IsDateString, IsNotEmpty, IsInt, IsOptional, Min, Max } from 'class-validator';

export class RescheduleVisitDto {
  @IsDateString()
  @IsNotEmpty()
  starts_at: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1440)
  duration_minutes?: number;
}
