import {
  BadRequestException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { AuthGuard, AuthModuleOptions } from '@nestjs/passport';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(@Optional() options?: AuthModuleOptions) {
    super(options);
  }

  handleRequest(err: any, user: any, info: any) {
    if (err || !user) {
      throw new BadRequestException('Google authentication failed');
    }
    return user;
  }
}