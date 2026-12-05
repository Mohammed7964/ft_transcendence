import { Controller, Get, UseGuards, Req, NotFoundException, Body, Post, Delete, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { OrganizationService } from './organization.service';
import { StaffUserDto } from '../dtos/StaffUserDto';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { ROLES } from '../decorator/roles.decorator';
import { orgNameDto } from '../dtos/orgName.dto';
import { RoleDto } from '../dtos/role.dto';
import { UsersService } from '../users/users.service';
import { UpdateUserDto } from '../dtos/updateUser.dto';
import { DeleteOrgDTO } from '../dtos/deleteOrg.dto';

@Controller('organization')
export class OrganizationController {
    constructor(private orgService: OrganizationService, private userService: UsersService) { }

    @ROLES("owner")
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Delete()
    async deleteOrganization(@Req() req: any, @Body() deleteOrgData: DeleteOrgDTO) {

        await this.orgService.deleteOrganization(req.user.organizationId,deleteOrgData.password,req.user.sub)
        return { message: 'Your Organization has been deleted' }
    }
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Get('us')
    async getOrganization(@Req() req: any) {
        const orgId = req.user.organizationId
        const org = await this.orgService.getOrganizationById(orgId);
        if (!org)
            throw new NotFoundException("Organization Not found");
        return {
            organization_name: org.name
        }
    }
    @ROLES('owner')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Patch('/us')
    async changeOrganizationName(@Body() orgName: orgNameDto, @Req() request: any) {
        const orgID = request.user.organizationId
        return this.orgService.changeOrganizationName(orgName.organizationName, orgID)
    }
    @ROLES('owner', 'moderator')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Post('/users')
    async addUserToOrganization(@Body() StaffUser: StaffUserDto, @Req() req: any) {
        const orgId = req.user.organizationId
        return this.orgService.addUserToOrganization(StaffUser, orgId,req.user.sub);
    }
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Get("/users")
    async getOrganizationUsers(@Req() req: any) {
        const orgId = req.user.organizationId
        return this.orgService.getOrganizationUsers(orgId)
    }
    @ROLES('owner')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Delete('users/:id')
    removeUser(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.orgService.removeUserOrganization(req.user.organizationId, id)
    }
    @ROLES("owner")
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Patch('users/:id')
    async editUser(@Param('id', ParseUUIDPipe) userid: string, @Body() editUserdata: UpdateUserDto,@Req() req:any) {

        return this.userService.updateUser(editUserdata, userid,req.user.organizationId)
    }
    
    @ROLES('owner')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @Patch('users/:id/role')
    changeUserRole(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Body() roleData: RoleDto) {
        return this.orgService.changeUserRole(req.user.organizationId, id, roleData.role)
    }

}
