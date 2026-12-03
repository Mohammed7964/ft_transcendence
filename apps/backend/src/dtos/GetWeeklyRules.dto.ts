import { IsArray, IsInt, IsNotEmpty, IsString, Max, Min, ValidateNested } from 'class-validator';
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
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsInt()
  @Min(15)
  @Max(1440)
  slotDuration: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvailabilityRuleItemDto)
  rules: AvailabilityRuleItemDto[];
}