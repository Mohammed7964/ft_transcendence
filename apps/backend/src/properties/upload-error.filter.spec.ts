import { BadRequestException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { UploadErrorFilter } from './upload-error.filter';

// A fake "host" that gives a fake Express response, so we can read what the filter sent
function fakeHost() {
    const response = { status: jest.fn(), json: jest.fn() };
    response.status.mockReturnValue(response);
    const host = { switchToHttp: () => ({ getResponse: () => response }) };
    return { host: host as any, response };
}
const multerError = (code: string, message: string) => Object.assign(new Error(message), { name: 'MulterError', code });

describe('UploadErrorFilter', () => {
    it('wrong form field name (Multer 2 "Unexpected file field") -> 400, not 500', () => {
        const { host, response } = fakeHost();
        new UploadErrorFilter().catch(multerError('LIMIT_UNEXPECTED_FILE', 'Unexpected file field'), host);
        expect(response.status).toHaveBeenCalledWith(400);
        expect(response.json.mock.calls[0][0].message).toContain('"file"');
    });

    it('file too big -> 413', () => {
        const { host, response } = fakeHost();
        new UploadErrorFilter().catch(multerError('LIMIT_FILE_SIZE', 'File too large'), host);
        expect(response.status).toHaveBeenCalledWith(413);
    });

    it('any other error is handled by NestJS as usual', () => {
        const parent = jest.spyOn(BaseExceptionFilter.prototype, 'catch').mockImplementation(() => undefined);
        const { host, response } = fakeHost();
        const error = new BadRequestException('nope');
        new UploadErrorFilter().catch(error, host);
        expect(parent).toHaveBeenCalledWith(error, host);
        expect(response.status).not.toHaveBeenCalled();
        parent.mockRestore();
    });
});
