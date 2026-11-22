import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StaffUserDto } from '../dtos/StaffUserDto';
import * as bcrypt from 'bcrypt';
import { AssignableRole, ROLES } from '../decorator/roles.decorator';
@Injectable()
export class OrganizationService {

    constructor(private prisma: PrismaService) { }
    async getOrganizationById(id: string) {
        return this.prisma.organizations.findFirst({
            where: {
                id
            }
        })
    }
    async deleteOrganization(id: string,userPassword: string,userId: string) {
        const User = await this.prisma.users.findUnique({
            where: {
                id: userId,
            }
        })
        if(!User)
            throw new NotFoundException("User Not Found")
        const isMatch = await bcrypt.compare(userPassword, User.password_hash);
        if (!isMatch)
            throw new ForbiddenException("Incorrect password");
        const org = await this.getOrganizationById(id)
        if (!org)
            throw new NotFoundException("Organization Not Found")
        await this.prisma.organizations.delete({
            where: {
                id
            }
        })
    }
    async getAllOrganizations() {
        return this.prisma.organizations.findMany()
    }
    async removeUserOrganization(orgId: string, id: string) {
        const user = await this.prisma.users.findFirst({
            where: {
                id,
                organization_id: orgId
            }
        })
        if (!user)
            throw new NotFoundException("User not found in your organization")
        if (user.role === 'owner') {
            throw new BadRequestException(
                'Organization owner cannot be deleted',
            );
        }
        await this.prisma.users.delete(
            {
                where: {
                    id
                }
            })
        return {
            message: "User has been Deleted"
        }
    }
    async addUserToOrganization(StaffUser: StaffUserDto, orgId: string) {

        const { firstName, lastName, email, phone, password } = StaffUser;
        const role: AssignableRole = StaffUser.role ?? 'staff';
        const useremail = await this.prisma.users.findFirst({
            where: {
                email
            }
        })
        if (useremail)
            throw new BadRequestException("email already in use");

        const hashedPassword = await bcrypt.hash(password, 10);
        const user = await this.prisma.users.create({
            data: {
                first_name: firstName,
                last_name: lastName,
                email,
                role,
                password_hash: hashedPassword,
                phone,
                organization_id: orgId,
            },
        });
        return {
            member: {
                id: user.id,
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email,
                phone: user.phone,
                role: user.role
            },
            message: "user added to Organization "
        }
    }
    
    async getOrganizationUsers(orgId: string) {
        return this.prisma.users.findMany({
            where: {
                organization_id: orgId
            },
            select: {
                id: true,
                first_name: true,
                last_name: true,
                phone: true,
                role: true,
            },

        })
    }
    async changeOrganizationName(organization_name: string, id: string) {
        const org = await this.prisma.organizations.findFirst({
            where: {
                id
            }
        })
        if (!org)
            throw new NotFoundException("Organization Not Found")
        await this.prisma.organizations.update({
            where:
            {
                id
            },
            data: {
                name: organization_name
            }
        })
        return {
            message: "Organization Name Has Been Updated"
        }
    }
    async changeUserRole(orgId: string, userId: string, role: AssignableRole) {
        const user = await this.prisma.users.findFirst({
            where: { id: userId, organization_id: orgId },
        });
        if (!user) throw new NotFoundException('User not found in your organization');
        if (user.role === 'owner')
            throw new ForbiddenException("Cannot change the owner's role");
        if (user.role === role)
            throw new BadRequestException(`User already has the role "${role}"`);

        await this.prisma.users.update({
            where: { id: userId },
            data: { role, token_hash: null },
        });
        return { message: 'User role has been updated', userId, role };
    }
}
