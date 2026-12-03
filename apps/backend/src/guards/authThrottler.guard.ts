import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';


@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const body = req.body ?? {};
    const ip = String(req.ip);

    if (typeof body.email === 'string' && body.email.trim()) {
      return `${ip}:${body.email.trim().toLowerCase()}`;
    }

    if (typeof body.tempToken === 'string' && body.tempToken) {
      const hash = createHash('sha256')
        .update(body.tempToken)
        .digest('hex')
        .slice(0, 16);
      return `${ip}:${hash}`;
    }

    return ip;
  }
}