import { ForbiddenException } from '@nestjs/common';
import { createHash } from 'crypto';
import type { Response } from 'express';
import { WhatsappIntegrationController } from './whatsapp-integration.controller';
import type { WhatsappIntegrationService } from './whatsapp-integration.service';

describe('WhatsappIntegrationController', () => {
  const owner = { user: { role: 'owner', organizationId: 'agency' } };
  const service = {
    link: jest.fn(),
    unlink: jest.fn(),
    context: jest.fn(),
    sessionQr: jest.fn(),
  };
  const controller = new WhatsappIntegrationController(
    service as unknown as WhatsappIntegrationService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('links the requested session to the authenticated owner’s agency', async () => {
    const link = { session: 'default', organization_id: 'agency' };
    service.link.mockResolvedValue(link);
    await expect(
      controller.link({ session: 'default' }, owner),
    ).resolves.toEqual(link);
    expect(service.link).toHaveBeenCalledWith('agency', 'default');
  });

  it.each([{ role: 'staff', organizationId: 'agency' }, { role: 'owner' }])(
    'requires an agency owner before unlinking (%o)',
    async (user) => {
      await expect(controller.unlink({ user })).rejects.toThrow(
        ForbiddenException,
      );
      expect(service.unlink).not.toHaveBeenCalled();
    },
  );

  it('passes the sender and gateway credential to the service', async () => {
    const sender = { session: 'default', chat_id: '1234567@c.us' };
    await controller.context(sender, 'test-token');
    expect(service.context).toHaveBeenCalledWith(sender, 'test-token');
  });

  it('sends the QR bytes with the image type and a quoted content hash', async () => {
    const image = Buffer.from('test image');
    service.sessionQr.mockResolvedValue({ image, type: 'image/png' });
    const res = { set: jest.fn(), type: jest.fn(), send: jest.fn() };
    await controller.sessionQr(owner, res as unknown as Response);
    expect(service.sessionQr).toHaveBeenCalledWith('agency');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.set).toHaveBeenCalledWith(
      'Access-Control-Expose-Headers',
      'ETag',
    );
    expect(res.set).toHaveBeenCalledWith(
      'ETag',
      `"${createHash('sha256').update(image).digest('hex')}"`,
    );
    expect(res.type).toHaveBeenCalledWith('image/png');
    expect(res.send).toHaveBeenCalledWith(image);
  });
});
