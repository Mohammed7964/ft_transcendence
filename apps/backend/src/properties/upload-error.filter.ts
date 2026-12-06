import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';

@Catch()
export class UploadErrorFilter extends BaseExceptionFilter {
    catch(error: any, host: ArgumentsHost) {
        if (error?.name !== 'MulterError')
            return super.catch(error, host);
        const tooBig = error.code === 'LIMIT_FILE_SIZE';
        const statusCode = tooBig ? 413 : 400;
        const message = error.code === 'LIMIT_UNEXPECTED_FILE'
            ? 'Send exactly one file, in the form field "file"'
            : error.message;
        const response = host.switchToHttp().getResponse<Response>();
        response.status(statusCode).json({ statusCode, message, error: tooBig ? 'Payload Too Large' : 'Bad Request' });
    }
}
