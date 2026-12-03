import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';
import { SignUpDto } from '../dtos/signup.dto';
import { UpdateUserDto } from '../dtos/updateUser.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}
  //otp
  async saveOtp(userId: string, otpData: any) {
    await this.prisma.users.update({
      where: {
        id: userId,
      },
      data: otpData,
    });
  }
  async incrementOtpAttempts(userId: string) {
    const user = await this.prisma.users.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not Found');
    const U_otp_attempts = user.otp_attempts;
    await this.prisma.users.update({
      where: {
        id: userId,
      },
      data: {
        otp_attempts: U_otp_attempts + 1,
      },
    });
  }
  async clearOtp(userId: string) {
    await this.prisma.users.update({
      where: {
        id: userId,
      },
      data: {
        otp_hash: null,
      },
    });
  }
  async update2fa(userId: string, towfa: boolean) {
    await this.prisma.users.update({
      where: {
        id: userId,
      },
      data: {
        two_fa: towfa,
      },
    });
  }

  async findUserbyEmail(email: string) {
    const lowercaseEmail = email.trim().toLowerCase()
    const user = await this.prisma.users.findUnique({
      where: { email:lowercaseEmail },
    });
    return user;
  }

  async findUserbyId(id: string) {
    const user = await this.prisma.users.findUnique({
      where: { id },
    });
    return user;
  }
  async updateUserToken(userId: string, refreshTokenHased: string | null) {
    await this.prisma.users.update({
      where: {
        id: userId,
      },
      data: {
        token_hash: refreshTokenHased,
      },
    });
  }
  async creatUserWithOrganization(SignUpdata: SignUpDto) {
    const { organizationName, firstName, lastName, email, phone, password } =
      SignUpdata;
    const result = this.prisma.$transaction(async (tx) => {
      const organization = await tx.organizations.create({
        data: {
          name: organizationName,
        },
      });

      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await tx.users.create({
        data: {
          first_name: firstName,
          last_name: lastName,
          email,
          password_hash: hashedPassword,
          phone,
          organization_id: organization.id,
        },
      });
      return { organization, user };
    });
    return result;
  }
  async resetPasswordByToken(Id: string, NewPassword_hash: string)
  {
     await this.prisma.users.update({
      where: {
        id: Id,
      },
      data: {
        reset_token:null,
        token_hash:null,
        password_hash: NewPassword_hash,
      },
    });
  }
  async updateUserPassword(Id: string, NewPassword_hash: string) {
    await this.prisma.users.update({
      where: {
        id: Id,
      },
      data: {
        token_hash:null,
        password_hash: NewPassword_hash,
      },
    });
  }
  async addRestToken(
    id: string,
    restToken: string | null,
    expireDate: Date | null,
  ) {
    await this.prisma.users.update({
      where: {
        id,
      },
      data: {
        reset_token: restToken,
        reset_token_expires_at: expireDate,
      },
    });
  }
  async findUserbyToken(reset_token: string) {
    const user = await this.prisma.users.findFirst({
      where: {
        reset_token,
      },
    });
    let expireDate = null;
    if (user) expireDate = user.reset_token_expires_at;
    if (!expireDate || expireDate < new Date()) return null;
    return user;
  }

  async updateUser(newUserdata: UpdateUserDto, userId: string, orgId?: string) {
    const updatedData = {
      ...(newUserdata.firstName !== undefined && {
        first_name: newUserdata.firstName,
      }),
      ...(newUserdata.lastName !== undefined && {
        last_name: newUserdata.lastName,
      }),
      ...(newUserdata.phone !== undefined && {
        phone: newUserdata.phone,
      }),
    };
    if (orgId) {
      const userorg = await this.prisma.users.findFirst({
        where: {
          id: userId,
          organization_id: orgId,
        },
      });
      if (!userorg) throw new NotFoundException('User Not found');
      await this.prisma.users.update({
        where: { id: userId },
        data: updatedData,
      });
      return {
        message: 'your member updated successfully',
        success: true,
      };
    }
    const user = await this.prisma.users.findFirst({
      where: { id: userId },
    });

    if (!user) throw new NotFoundException('User Not found');

    await this.prisma.users.update({
      where: { id: userId },
      data: updatedData,
    });

    return {
      message: 'updated successfully',
      success: true,
    };
  }
  async findUserbyGoogleID(googleId: string) {
    const user = await this.prisma.users.findUnique({
      where: {
        google_id: googleId,
      },
    });
    return user;
  }
 
  async linkGoogle(userId: string, googleId: string) {
    return this.prisma.users.update({
      where: { id: userId },
      data: {
        google_id: googleId,
        token_hash: null,
      },
    });
  }

  createGoogleUser(d: {
    email: string;
    firstName: string;
    lastName: string;
    googleId: string;
  }) {
    const lowercaseEmail = d.email.trim().toLowerCase()
    return this.prisma.users.create({
      data: {
        email: lowercaseEmail,
        first_name: d.firstName,
        last_name: d.lastName,
        google_id: d.googleId,
        password_hash: null,
        role: 'owner',
        organization_id: null,
        onboarding_completed: false,
      },
    });
  }
  async completeOnboarding(userId: string, orgName: string, phone?: string) {
    return await this.prisma.$transaction(async (tx) => {
      const org = await tx.organizations.create({ data: { name: orgName } }); // adjust fields
      return tx.users.update({
        where: { id: userId },
        data: { organization_id: org.id, phone, onboarding_completed: true },
      });
    });
  }
}
