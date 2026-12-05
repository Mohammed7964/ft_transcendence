import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ASSISTANT_ROLE, type AssistantPurpose } from '../decorator/assistant-access.decorator';
import { Observable } from 'rxjs';
import { JwtService } from '@nestjs/jwt';
@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest();
    const validation = this.validateRequest(request, context);
    if(!request.user.organizationId)
      throw new ForbiddenException("Onbording")
    return validation
  }
  validateRequest(request: any, context?: ExecutionContext) {
    const authHeader = request.headers.authorization;
    if (!authHeader)
      throw new UnauthorizedException('Authorization header is required');

    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Invalid authorization header');
    }
    const token = authHeader.split(' ')[1];

    let payload;
    try {
      payload = this.jwt.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
    if (payload.role === ASSISTANT_ROLE) {
      const purposes: AssistantPurpose[] = context
        ? Reflect.getMetadata('assistantPurposes', context.getHandler()) ?? []
        : [];
      if (!purposes.includes(payload.purpose) || !payload.organizationId ||
          (payload.purpose === 'whatsapp' && (!payload.leadId || !payload.contactId))) {
        throw new ForbiddenException('Assistant access is restricted to its assigned operation');
      }
    }
    request.user = payload;
    return true;
  }
}
