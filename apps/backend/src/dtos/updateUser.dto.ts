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
    @IsOptional()
    firstName?: string;

    @MaxLength(30)
    @IsString()
    @MinLength(2)
    @IsNotEmpty()
    @IsOptional()
    lastName?: string;


    @IsString()
    @IsNotEmpty()
    @IsOptional() 
    @Matches(/^(?:0|\+212)[5-7]\d{8}$/, {
        message: 'Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212',
    })
    phone?: string;

}