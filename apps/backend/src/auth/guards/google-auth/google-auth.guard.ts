import {
  ExecutionContext,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard, AuthModuleOptions } from '@nestjs/passport';
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';

const STATE_COOKIE = 'g_oauth_state';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(@Optional() options?: AuthModuleOptions) {
    super(options);
  }

 
  getAuthenticateOptions(context: ExecutionContext) {
    const res = context.switchToHttp().getResponse<Response>();
    const state = randomBytes(32).toString('hex');

    res.cookie(STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax', 
      secure: true,
      maxAge: 10 * 60 * 1000, 
    });

    return { state };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();

    if (req.path.endsWith('/google/callback')) {
      const res = context.switchToHttp().getResponse<Response>();
      const expected = req.cookies?.[STATE_COOKIE];
      const received = typeof req.query.state === 'string' ? req.query.state : undefined;

      res.clearCookie(STATE_COOKIE);

      if (!expected || !received || expected !== received) {
        throw new UnauthorizedException('Invalid OAuth state');
      }
    }

    return (await super.canActivate(context)) as boolean;
  }
}
