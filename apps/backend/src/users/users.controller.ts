import { Body, Controller, DefaultValuePipe, Delete, Get, Param, ParseIntPipe, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { UsersService } from './users.service';
import { NotFoundException } from '@nestjs/common';
import { UpdateUserDto } from '../dtos/updateUser.dto';
import { ROLES } from '../decorator/roles.decorator';
import { OnboardingGuard } from '../guards/onbording.guard';



@Controller('users')
export class UsersController {
    constructor(private userService: UsersService) { }
    @UseGuards(OnboardingGuard, AuthorizationGuard)
    @Get("me")
    async getProfile(@Req()req:any) {
        const userId = req.user.sub
        const user = await this.userService.findUserbyId(userId);

        if (!user) {
            throw new NotFoundException("User not found");
        }
        return {
            id: user.id,
            email: user.email,
            first_name: user.first_name,
            last_name: user.last_name,
            phone: user.phone,
            role: user.role,
            organization_id: user.organization_id,
            two_fa:user.two_fa,
            onboarding_completed:user.onboarding_completed
        };
    }
     @UseGuards(AuthenticationGuard, AuthorizationGuard)
     @Patch('me')
     async updateProfile(@Body() newProfileData:UpdateUserDto,@Req() req:any)
     {
        return this.userService.updateUser(newProfileData,req.user.sub)
     }
    


}
