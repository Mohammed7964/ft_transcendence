import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import { ScheduleModule } from '@nestjs/schedule';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TokensModule } from './tokens/tokens.module';
import { EmailModule } from './email/email/email.module';
import { OrganizationService } from './organization/organization.service';
import { OrganizationModule } from './organization/organization.module';
import { BookingModule } from './booking/booking.module';
import { PropertiesModule } from './properties/properties.module';
import { LeadsModule } from './leads/leads.module';
import { OtpService } from './otp/otp.service';
import { OtpModule } from './otp/otp.module';
import { WhatsappIntegrationModule } from './whatsapp-integration/whatsapp-integration.module';
import { ThrottlerModule } from "@nestjs/throttler";
@Module({
  controllers: [AppController],
  providers: [AppService, OrganizationService, OtpService],
  imports: [
    AuthModule,
    UsersModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env'
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: "default", ttl: 60_000, limit: 50 }],
      errorMessage: "Too many attempts. Please try again in a minute.",
    }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global:true,
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('ACCESS_TOKEN_SECRET')
      }),
    }),

    TokensModule,
    EmailModule,
    OrganizationModule,
    BookingModule,
    PropertiesModule,
    LeadsModule,
    OtpModule,
    WhatsappIntegrationModule,
  ],
})
export class AppModule {}
