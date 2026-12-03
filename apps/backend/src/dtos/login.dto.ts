import { IsEmail, IsString, MaxLength,IsNotEmpty } from "class-validator";
import { Transform } from "class-transformer";
export class LoginDTO
{
    @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
    @IsString()
    @IsNotEmpty()
    @IsEmail()
    @MaxLength(255)
    email:string;

    @IsNotEmpty()
    @IsString()
    @MaxLength(255)
    password:string;
}