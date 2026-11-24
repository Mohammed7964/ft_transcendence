import {
    IsString,
    IsPhoneNumber,
    MinLength,
    Matches,
    MaxLength,
    IsNotEmpty,
    IsOptional,
} from 'class-validator';
export class UpdateUserDto {

    @MaxLength(30)
    @IsString()
    @MinLength(2)
    @IsNotEmpty()
    @Matches(/^\S+$/, {
        message: 'First name must not contain spaces',
    })
    @IsOptional()
    firstName?: string;

    @MaxLength(30)
    @IsString()
    @MinLength(2)
    @IsNotEmpty()
    @Matches(/^\S+$/, {
        message: 'Last name must not contain spaces',
    })
    @IsOptional()
    lastName?: string;

    @Matches(/^\+?[1-9]\d{7,14}$/, {
        message: 'Phone number must contain only digits',
    })
    @IsOptional()
    @IsPhoneNumber()
    phone?: string;

}