import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TokensModule } from '../tokens/tokens.module';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email/email.module';
import { EmailService } from '../email/email/email.service';
import { OtpService } from '../otp/otp.service';
import { PassportModule } from '@nestjs/passport';
import { GoogleStrategy } from './utils/GoogleStrategy';
import { ConfigService } from '@nestjs/config';

@Module({
  imports:[
    TokensModule,
    UsersModule,
    EmailModule,
    PassportModule,
  ],
  controllers: [AuthController],
  providers: [AuthService,EmailService,OtpService,GoogleStrategy,ConfigService]
})
export class AuthModule {}
