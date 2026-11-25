import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

@Catch()
export class GoogleAuthExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GoogleAuthExceptionFilter.name);

  constructor(private config: ConfigService) {}

  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest();
    const front = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:5173';

    if (req.query?.error === 'access_denied') {
      return res.redirect(`${front}/login?error=cancelled`);
    }

    const message = exception instanceof HttpException ? String(exception.message) : '';

    let code = 'google';
    if (/not verified/i.test(message)) code = 'unverified';

    this.logger.warn(`Google callback failed: ${exception?.message ?? exception}`);
    return res.redirect(`${front}/login?error=${code}`);
  }
}