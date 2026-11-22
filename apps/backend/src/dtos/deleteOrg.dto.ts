import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
export class DeleteOrgDTO {
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    password: string;
}