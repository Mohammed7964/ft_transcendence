import {
  Controller,
  Post,
  UseGuards,
  UseFilters,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Patch,
  Get,
} from '@nestjs/common';
import { Body, UnauthorizedException } from '@nestjs/common';
import { SignUpDto } from '../dtos/signup.dto';
import { AuthService } from './auth.service';
import { LoginDTO } from '../dtos/login.dto';
import { changePasswordDto } from '../dtos/changePassword.dto';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { forgotPasswordDto } from '../dtos/forgotpass.dto';
import { ResetPasswdDto } from '../dtos/resetpassword.dto';
import type { Response } from 'express';
import { verifyOtpDto } from '../dtos/verifyOtp.dto';
import { resendOtpDto } from '../dtos/resendOtp.dto';
import { GoogleAuthGuard } from './guards/google-auth/google-auth.guard';
import { OnboardingGuard } from '../guards/onbording.guard';
import { OnboardingDto } from '../dtos/Onboarding.dto';
import { TokensService } from '../tokens/tokens.service';
import { ConfigService } from '@nestjs/config';
import { GoogleAuthExceptionFilter } from '../auth/filters/google-auth.filter';
import { AuthThrottlerGuard } from '../guards/authThrottler.guard';
import { Throttle } from '@nestjs/throttler';

// 5 attempts per 60 seconds
const AUTH_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private token: TokensService,
    private config: ConfigService,
  ) {}

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('sign-up')
  async signUp(@Body() SignUpData: SignUpDto) {
    return this.auth.signup(SignUpData);
  }

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('login')
  async login(
    @Body() LogInData: LoginDTO,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(LogInData);

    if ('twoFactorRequired' in result) {
      return result; // { twoFactorRequired: true, tempToken }
    }

    this.auth.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken };
  }

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('2fa/verify')
  @HttpCode(HttpStatus.OK)
  async verify2fa(
    @Body() dto: verifyOtpDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken } = await this.auth.verifyLoginOtp(
      dto.tempToken,
      dto.code,
    );
    this.auth.setRefreshCookie(res, refreshToken);
    return { accessToken };
  }

  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  async enableTwoFa(@Req() req: any) {
    return this.auth.enableTwoFa(req.user.sub);
  }

  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  async disableTwoFa(@Req() req: any) {
    return this.auth.disableTwoFa(req.user.sub);
  }

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('2fa/resend')
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Body() resendData: resendOtpDto) {
    return this.auth.resendOtp(resendData.tempToken);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshToken(@Req() req: any) {
    const getRefreshToken = req.cookies?.refreshToken;
    if (!getRefreshToken) throw new UnauthorizedException('No refresh token');
    const accessToken = await this.auth.refreshToken(getRefreshToken);
    return accessToken;
  }

  @UseGuards(AuthenticationGuard, AuthorizationGuard)
  @Patch('change-password')
  async changePassword(@Body() chpassdata: changePasswordDto, @Req() req: any) {
    const userid = req.user.sub;
    await this.auth.changePassword(chpassdata, userid);
    return {
      message: 'Password changed successfully',
    };
  }

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('forgot-password')
  async forgotPassword(@Body() emailDto: forgotPasswordDto) {
    const { email } = emailDto;

    return this.auth.forgotPassword(email);
  }

  @UseGuards(AuthThrottlerGuard)
  @Throttle(AUTH_LIMIT)
  @Post('reset-password')
  async resetPassword(@Body() ResetPasswdDataDto: ResetPasswdDto) {
    const { NewPassword, reset_token } = ResetPasswdDataDto;

    return this.auth.resetPassword(NewPassword, reset_token);
  }

  @Post('logout')
  @UseGuards(OnboardingGuard, AuthorizationGuard)
  async logout(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    const userid = req.user.sub;
    return this.auth.logout(userid, res);
  }

  @UseGuards(GoogleAuthGuard)
  @Get('google/login')
  async googleLogin() {
    return { message: 'Google login endpoint' };
  }

  @UseGuards(GoogleAuthGuard)
  @UseFilters(GoogleAuthExceptionFilter)
  @Get('google/callback')
  async googleCallback(@Req() req: any, @Res() res: Response) {
    const front =
      this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:5173';
    try {
      const user = await this.auth.validateGoogleUser(req.user);
      if ('twoFactorRequired' in user) {
        return res.redirect(`${front}/two-factor#tempToken=${user.tempToken}`);
      }
      const refreshToken = this.token.generateRefreshToken(
        user.id,
        user.organization_id,
      );
      await this.token.saveToken(refreshToken, user.id);
      this.auth.setRefreshCookie(res, refreshToken);
      return res.redirect(
        `${front}${user.organization_id ? '/dashboard' : '/onboarding'}`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Google authentication failed';
      return res.redirect(
        `${front}/login?error=${encodeURIComponent(message)}`,
      );
    }
  }

  @UseGuards(OnboardingGuard, AuthorizationGuard)
  @Post('onboarding')
  @HttpCode(HttpStatus.OK)
  async onboarding(
    @Req() req: any,
    @Body() dto: OnboardingDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { refreshToken, accessToken } = await this.auth.completeOnboarding(
      req.user.sub,
      dto.organizationName,
      dto.phone,
    );
    this.auth.setRefreshCookie(res, refreshToken);
    return { accessToken };
  }
}