import { ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const send = (status: number, message: string) =>
      res.status(status).json({ statusCode: status, message });

    switch (error.code) {
      case 'P2003': {
        const field = String(error.meta?.field_name ?? '');
        if (/organization_id|userId|user_id/.test(field)) {
          return send(HttpStatus.UNAUTHORIZED, 'Your session is no longer valid');
        }
        return send(HttpStatus.BAD_REQUEST, 'Referenced record does not exist');
      }
      case 'P2025':
        return send(HttpStatus.NOT_FOUND, 'Record not found');
      case 'P2023':
        return send(HttpStatus.BAD_REQUEST, 'Invalid id');
      case 'P2034':
        return send(HttpStatus.CONFLICT, 'Please try again');
      default:
        return super.catch(error, host); 
    }
  }

}