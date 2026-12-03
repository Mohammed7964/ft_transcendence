import {
  IsString,
  IsEmail,
  MinLength,
  Matches,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class SignUpDto {
 @Transform(({ value }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
)
  @MinLength(2)
  @MaxLength(150)
  @IsString()
  @IsNotEmpty()
  organizationName: string;

  @MaxLength(100)
  @IsString()
  @MinLength(2)
  @IsNotEmpty()
  firstName: string;

  @MaxLength(100)
  @IsString()
  @MinLength(2)
  @IsNotEmpty()
  lastName: string;


 
  @MaxLength(255)
  @IsEmail()
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/[A-Z]/, {
    message: 'Password must contain at least one uppercase letter',
  })
  @Matches(/[a-z]/, {
    message: 'Password must contain at least one lowercase letter',
  })
  @Matches(/[0-9]/, {
    message: 'Password must contain at least one number',
  })
  password: string;


  
  @IsString()
  @IsNotEmpty()
  @Matches(/^(?:0|\+212)[5-7]\d{8}$/, {
    message: 'Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212',
  })
  phone: string;
}
