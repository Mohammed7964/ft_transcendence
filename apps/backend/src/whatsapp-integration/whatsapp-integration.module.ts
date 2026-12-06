import { Module } from '@nestjs/common';
import { KnowledgeAccessController } from './knowledge-access.controller';
import { WhatsappIntegrationController } from './whatsapp-integration.controller';
import { WhatsappIntegrationService } from './whatsapp-integration.service';

@Module({
  controllers: [WhatsappIntegrationController, KnowledgeAccessController],
  providers: [WhatsappIntegrationService],
})
export class WhatsappIntegrationModule {}
