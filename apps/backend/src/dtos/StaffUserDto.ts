import {
  IsString,
  IsEmail,
  MinLength,
  Matches,
  MaxLength,
  IsNotEmpty,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ASSIGNABLE_ROLES } from '../decorator/roles.decorator';
import type { AssignableRole } from '../decorator/roles.decorator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class StaffUserDto {
  @Transform(trim)
  @MaxLength(100)
  @IsString()
  @MinLength(2)
  @IsNotEmpty()
  firstName: string;

  @Transform(trim)
  @MaxLength(100)
  @IsString()
  @MinLength(2)
  @IsNotEmpty()
  lastName: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @Transform(trim)
  @MaxLength(255)
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain at least one uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain at least one lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain at least one number' })
  password: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @Matches(/^(?:0|\+212)[5-7]\d{8}$/, {
    message:
      'Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212',
  })
  phone: string;

  @IsNotEmpty()
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole;
}