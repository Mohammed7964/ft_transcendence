import { Injectable, NotFoundException, Res } from '@nestjs/common';
import { SignUpDto } from '../dtos/signup.dto';
import { LoginDTO } from '../dtos/login.dto';
import * as bcrypt from 'bcrypt';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { TokensService } from '../tokens/tokens.service';
import { changePasswordDto } from '../dtos/changePassword.dto';
import { nanoid } from 'nanoid';
import { EmailService } from '../email/email/email.service';
import { sendEmailDto } from '../dtos/email.dto';
import { OtpService } from '../otp/otp.service';
import { Response } from 'express';
export type User = {
  email: string;
  id: string;
  organization_id: string | null;
  first_name: string;
  last_name: string;
  password_hash: string | null;
  token_hash: string | null;
  phone: string | null;
  role: string;
  created_at: Date;
  updated_at: Date;
  reset_token: string | null;
  reset_token_expires_at: Date | null;
  otp_attempts: number;
  otp_expires_at: Date | null;
  two_fa: boolean;
  otp_hash: string | null;
  otp_last_sent_at: Date | null;
} | null;
@Injectable()
export class AuthService {
  constructor(
    private jwt: JwtService,
    private config: ConfigService,
    private userService: UsersService,
    private Token: TokensService,
    private emailService: EmailService,
    private otpService: OtpService,
  ) {}

  async signup(SignUpdata: SignUpDto) {
    const { email } = SignUpdata;
    const emailInuUse = await this.userService.findUserbyEmail(email);

    if (emailInuUse) throw new BadRequestException('Email already in use');
    const result = await this.userService.creatUserWithOrganization(SignUpdata);
    return {
      message: 'Account created successfully',
      userId: result.user.id,
      organizationId: result.organization.id,
      role: result.user.role,
    };
  }

  async start2fa(user: any) {
    await this.otpService.sendOtp(user);
    const tempToken = this.jwt.sign(
      { sub: user.id, twoFactorPending: true },
      {
        secret: this.config.getOrThrow<string>('TEMP_TOKEN_SECRET'),
        expiresIn: '10m',
      },
    );
    return { twoFactorRequired: true as const, tempToken };
  }
  async login(LogInData: LoginDTO) {
    const { email, password } = LogInData;

    const user = await this.userService.findUserbyEmail(email);
    if (!user || !user.password_hash)
      throw new UnauthorizedException('incorrect email or password ');

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch)
      throw new UnauthorizedException('incorrect email or password ');

    if (user.two_fa) {
      return this.start2fa(user);
    }
    const  accessToken  = this.Token.generateAccessToken(
      user.id,
      user.organization_id,
      user.role,
    );
    const refreshToken = this.Token.generateRefreshToken(user.id,user.organization_id);
    await this.Token.saveToken(refreshToken, user.id);
    return { accessToken, refreshToken };
  }

  async refreshToken(token: string) {
    let payload;

    try {
      payload = this.jwt.verify(token, {
        secret: this.config.getOrThrow<string>('REFRESH_TOKEN_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('invalid refresh token');
    }
    const user = await this.userService.findUserbyId(payload.sub);
    if (!user || !user.token_hash) {
      throw new UnauthorizedException('not authorized');
    }
    const isMatch: boolean = this.Token.hashToken(token) === user.token_hash;

    if (!isMatch) throw new UnauthorizedException('not authorized');

    const accessToken = this.Token.generateAccessToken(
      user.id,
      user.organization_id,
      user.role,
    );

    return { accessToken };
  }
  setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: false, // true in prod (https)
      sameSite: 'strict',
      path: 'api/auth/refresh',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
  async changePassword(chpassdata: changePasswordDto, userId: string) {
    const user = await this.userService.findUserbyId(userId);
    if (!user) throw new NotFoundException('User not found');
    if (!user.password_hash)
      throw new BadRequestException('No password set, use forgot password');
    const isMatch = await bcrypt.compare(
      chpassdata.OldPassword,
      user.password_hash,
    );
    if (!isMatch) throw new UnauthorizedException('inccorect password');
    const NewPassword_hash = await bcrypt.hash(chpassdata.NewPassword, 10);
    await this.userService.updateUserPassword(userId, NewPassword_hash);
  }
  async forgotPassword(email: string) {
    const front = this.config.get<string>('FRONTEND_URL') 
    const user = await this.userService.findUserbyEmail(email);
    if (user) {
      const expireDate = new Date();
      expireDate.setMinutes(expireDate.getMinutes() + 15);
      const restToken = nanoid(64);
      const hashedResetToken = this.Token.hashToken(restToken)
      await this.userService.addRestToken(user.id, hashedResetToken, expireDate);
      const subject = 'Reset Link';
      const link = `${front}/reset-password?token=${restToken}`;
      const html = `Hi ${user.first_name},
              We received a request to reset your password.
              <a href="${link}">Reset Password</a>
              This link will expire in 15 minutes.
              If you didn't request this, you can ignore this email.
              Thanks,<br>
              auto Estat Team`;
      const emaildata: sendEmailDto = {
        recipients: user.email,
        subject,
        html,
      };
      await this.emailService.sendEmail(emaildata);
    }

    return {
      message: 'Check your email. The reset link expires in 15 minutes.',
    };
  }

  async resetPassword(new_password: string, token: string) {
    const hashedToken = this.Token.hashToken(token)
    const user = await this.userService.findUserbyToken(hashedToken);
    if (!user) {
      throw new BadRequestException('Invalid token or expired');
    }

    const hashedPassword = await bcrypt.hash(new_password, 10);
    await this.userService.resetPasswordByToken(user.id, hashedPassword);
    return {
      message: 'Password has been reset successfully',
    };
  }
  async logout(userId: string, res: Response) {

    const user = await this.userService.findUserbyId(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    await this.userService.updateUserToken(userId, null);
    res.clearCookie('refreshToken', {
      path: 'api/auth/refresh',
    });
    return {
      message: 'Logged out successfully',
    };
  }
  async resendOtp(tempToken: string) {
    let payload;
    try {
      payload = this.jwt.verify(tempToken, {
        secret: this.config.getOrThrow<string>('TEMP_TOKEN_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Session expired, log in again');
    }
    if (!payload.twoFactorPending) throw new UnauthorizedException();
    const user = await this.userService.findUserbyId(payload.sub);
    if (!user) throw new NotFoundException('User not Found');
    await this.otpService.sendOtp(user);
    return {
      message: 'Check your email. The otp code expires in 10 minutes.',
    };
  }
  async verifyLoginOtp(tempToken: string, code: string) {
    let payload;
    try {
      payload = this.jwt.verify(tempToken, {
        secret: this.config.getOrThrow<string>('TEMP_TOKEN_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Session expired, login again');
    }
    if (!payload.twoFactorPending) throw new UnauthorizedException();

    const user = await this.otpService.verifyOtp(payload.sub, code);

    const accessToken= this.Token.generateAccessToken(
      user.id,
      user.organization_id,
      user.role,
    );
     const refreshToken= this.Token.generateRefreshToken(
      user.id,
      user.organization_id,);
    await this.Token.saveToken(refreshToken, user.id);
    return { accessToken, refreshToken };
  }
  async enableTwoFa(userId: string) {
    const user = await this.userService.findUserbyId(userId);
    if (!user) throw new NotFoundException('User not found');
    if (user.two_fa) throw new BadRequestException('2FA is already enabled');

    await this.userService.update2fa(userId, true);
    return { message: '2FA enabled successfully' };
  }

  async disableTwoFa(userId: string) {
    const user = await this.userService.findUserbyId(userId);
    if (!user) throw new NotFoundException('User not found');
    if (!user.two_fa) throw new BadRequestException('2FA is already disabled');

    await this.userService.update2fa(userId, false);
    await this.userService.clearOtp(userId);
    return { message: '2FA disabled successfully' };
  }
  async validateGoogleUser(data: any) {
    if (!data.googleId || !data.email)
      throw new UnauthorizedException('Invalid Google profile');

    const byGoogle = await this.userService.findUserbyGoogleID(data.googleId);
    if (byGoogle) {
      return byGoogle.two_fa ? this.start2fa(byGoogle) : byGoogle;
    }

    const byEmail = await this.userService.findUserbyEmail(data.email);
    if (byEmail) {
      if (!data.emailVerified)
        throw new UnauthorizedException('Google email is not verified');
      const linked = await this.userService.linkGoogle(
        byEmail.id,
        data.googleId,
      );
      return byEmail.two_fa ? this.start2fa(byEmail) : linked;
    }

    return this.userService.createGoogleUser(data);
  }
  async completeOnboarding(userId: string, orgName: string, phone?: string) {
    const user = await this.userService.findUserbyId(userId);
    if (!user) throw new NotFoundException('User not found');
    if (user.organization_id)
      throw new BadRequestException('Already onboarded');

    const updated = await this.userService.completeOnboarding(
      userId,
      orgName,
      phone,
    );

    const accessToken = this.Token.generateAccessToken(
      updated.id,
      updated.organization_id,
      updated.role,
    );
    const refreshToken = this.Token.generateRefreshToken( updated.id,updated.organization_id)
    await this.Token.saveToken(refreshToken, updated.id);
    return { accessToken, refreshToken };
  }
}
