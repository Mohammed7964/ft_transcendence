import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ASSISTANT_PURPOSES_KEY, ASSISTANT_ROLE, AssistantPurpose, ROLES_KEY, Role, TEAM_ROLES,
} from '../decorator/roles.decorator';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets) ?? TEAM_ROLES;
    const { user } = context.switchToHttp().getRequest();
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission');
    }
    if (user.role === ASSISTANT_ROLE) {
      const purposes = this.reflector.getAllAndOverride<AssistantPurpose[]>(ASSISTANT_PURPOSES_KEY, targets);
      if (!purposes?.includes(user.purpose) ||
          (user.purpose === 'whatsapp' && (!user.leadId || !user.contactId))) {
        throw new ForbiddenException('Assistant token does not cover this operation');
      }
    }
    return true;
  }
}
