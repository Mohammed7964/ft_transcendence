import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../prisma/prisma.service';
import { WhatsappIntegrationService } from './whatsapp-integration.service';

describe('WhatsApp reconnection', () => {
  it.each(['startSession', 'restartSession'] as const)(
    '%s clears the failed login before pairing again',
    async (action) => {
      const prisma = {
        whatsapp_sessions: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ session_name: 'original-session' }),
          upsert: jest
            .fn()
            .mockResolvedValue({ session_name: 'original-session' }),
        },
      } as unknown as PrismaService;
      const config = {
        get: (key: string) => (key === 'WAHA_API_KEY' ? 'test-key' : undefined),
      } as ConfigService;
      const service = new WhatsappIntegrationService(
        prisma,
        {} as JwtService,
        config,
      );
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(Response.json({ status: 'FAILED' }))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(Response.json({ status: 'STOPPED' }))
        .mockResolvedValueOnce(Response.json({ status: 'STARTING' }));

      try {
        await expect(service[action]('agency')).resolves.toEqual({
          status: 'STARTING',
        });
        expect(
          fetchMock.mock.calls.map(([url, init]) => [
            new URL(String(url)).pathname,
            init?.method,
          ]),
        ).toEqual([
          ['/api/sessions/original-session', 'GET'],
          ['/api/sessions/original-session/logout', 'POST'],
          ['/api/sessions/original-session', 'GET'],
          ['/api/sessions/original-session/start', 'POST'],
        ]);
      } finally {
        fetchMock.mockRestore();
      }
    },
  );
});
