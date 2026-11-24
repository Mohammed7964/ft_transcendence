import {
  IsString,
  MinLength,
  Matches,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

import { Transform } from 'class-transformer';
export class OnboardingDto {
  @Transform(({ value }) => value.trim().replace(/\s+/g, ' '))
  @MinLength(2)
  @MaxLength(150)
  @IsString()
  @IsNotEmpty()
  organizationName: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^(?:0|\+212)[5-7]\d{8}$/, {
    message:
      'Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212',
  })
  phone: string;
}
