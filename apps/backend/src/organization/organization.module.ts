import { Module } from '@nestjs/common';
import { OrganizationController } from './organization.controller';
import { OrganizationService } from './organization.service';
import { UsersService } from '../users/users.service';

@Module({
  controllers: [OrganizationController],
  providers:[OrganizationService,UsersService]
})
export class OrganizationModule {}
