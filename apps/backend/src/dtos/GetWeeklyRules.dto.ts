import { IsArray, IsIn, IsInt, IsNotEmpty, IsString, Max, Min, ValidateNested, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';

export class AvailabilityRuleItemDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @IsString()
  @IsNotEmpty()
  startTime: string;

  @IsString()
  @IsNotEmpty()
  endTime: string;
}

export class SetWeeklyAvailabilityDto {
  @IsUUID()
  @IsNotEmpty()
  userId: string;

  @IsIn([60, 90, 120], { message: 'slotDuration must be 60, 90 or 120 minutes' })
  slotDuration: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvailabilityRuleItemDto)
  rules: AvailabilityRuleItemDto[];
}