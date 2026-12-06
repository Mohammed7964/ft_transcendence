import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { SessionDto } from './session.dto';

export class SenderDto extends SessionDto {
  @IsString()
  @Matches(/^\d{7,20}@c\.us$/)
  chat_id: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;
}
