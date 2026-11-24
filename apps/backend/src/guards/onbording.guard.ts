import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { JwtService } from '@nestjs/jwt';
import { AuthenticationGuard } from './authentication.guard';
@Injectable()
export class OnboardingGuard extends AuthenticationGuard  implements CanActivate {
  constructor(private jwtservice:JwtService) {
    super(jwtservice)
  }
  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
      const request = context.switchToHttp().getRequest();
      return this.validateRequest(request)
  }
}
