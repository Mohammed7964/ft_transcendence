import {
    IsString,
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


    @IsString()
    @IsNotEmpty()
    @Matches(/^(?:0|\+212)[5-7]\d{8}$/, {
        message: 'Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212',
    })
    phone?: string;

}