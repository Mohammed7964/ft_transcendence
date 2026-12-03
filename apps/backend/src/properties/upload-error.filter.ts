import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';

// Multer (the library behind FileInterceptor) throws a "MulterError" when the
// multipart form is wrong, e.g. the file is sent under the field "photo" instead of "file".
// NestJS turns most of them into a 400, but with Multer 2 the message
// "Unexpected file field" is not recognised, so the user got a 500.
// This filter answers 400 (or 413 for a too big file) for every MulterError,
// and lets NestJS handle all the other errors as usual (super.catch).
// Used only on the upload route: @UseFilters(UploadErrorFilter).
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
