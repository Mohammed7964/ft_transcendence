import { IsString, Matches } from 'class-validator';

export class SessionDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/)
  session: string;
}
