import {
  Controller,
  Post,
  UseGuards,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Patch,
  Get,
} from '@nestjs/common';
import { Body } from '@nestjs/common';
import { SignUpDto } from '../dtos/signup.dto';
import { AuthService } from './auth.service';
import { LoginDTO } from '../dtos/login.dto';
import { refreshTokenDto } from '../dtos/refreshToken.dto';
import { changePasswordDto } from '../dtos/changePassword.dto';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { forgotPasswordDto } from '../dtos/forgotpass.dto';
import { ResetPasswdDto } from '../dtos/resetpassword.dto';
import type { Response } from 'express';
import { verifyOtpDto } from '../dtos/verifyOtp.dto';
import { resendOtpDto } from '../dtos/resendOtp.dto';
import { GoogleAuthGuard } from './guards/google-auth/google-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @Post('sign-up')
  async signUp(@Body() SignUpData: SignUpDto) {
    return this.auth.signup(SignUpData);
  }

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: false, // true in prod (https)
      sameSite: 'strict',
      path: '/auth/refresh',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
  @Post('login')
  async login(
    @Body() LogInData: LoginDTO,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(LogInData);

    if ('twoFactorRequired' in result) {
      return result; // { twoFactorRequired: true, tempToken }
    }

    this.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken };
  }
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
    this.setRefreshCookie(res, refreshToken);
    return { accessToken };
  }
  @UseGuards(AuthenticationGuard)
  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  async enableTwoFa(@Req() req: any) {
    return this.auth.enableTwoFa(req.user.sub);
  }

  @UseGuards(AuthenticationGuard)
  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  async disableTwoFa(@Req() req: any) {
    return this.auth.disableTwoFa(req.user.sub);
  }
  @Post('2fa/resend')
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Body() resendData: resendOtpDto) {
    return this.auth.resendOtp(resendData.tempToken);
  }
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshToken(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const getRefreshToken = req.cookies.refreshToken;
    const { refreshToken, accessToken } =
      await this.auth.refreshToken(getRefreshToken);
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: false, //should be true in prod (https)
      sameSite: 'strict',
      path: '/auth/refresh',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return { accessToken };
  }

  @UseGuards(AuthenticationGuard)
  @Patch('change-password')
  async changePassword(@Body() chpassdata: changePasswordDto, @Req() req: any) {
    const userid = req.user.sub;
    await this.auth.changePassword(chpassdata, userid);
    return {
      message: 'Password changed successfully',
    };
  }

  @Post('forgot-password')
  async forgotPassword(@Body() emailDto: forgotPasswordDto) {
    const { email } = emailDto;

    return this.auth.forgotPassword(email);
  }

  @Post('reset-password')
  async resetPassword(@Body() ResetPasswdDataDto: ResetPasswdDto) {
    const { NewPassword, reset_token } = ResetPasswdDataDto;

    return this.auth.resetPassword(NewPassword, reset_token);
  }

  @Post('logout')
  @UseGuards(AuthenticationGuard)
  async logout(@Req() req: any) {
    const userid = req.user.sub;
    return this.auth.logout(userid);
  }
  @UseGuards(GoogleAuthGuard)
  @Get('google/login')
  async googleLogin() {
    return { message: 'Google login endpoint' };
  }
  @Get('google/callback')
  async googleCallback(@Req() req: any) {
    const user = req.user;
  
    this.auth.validateGoogleUser(user)
  }
}
