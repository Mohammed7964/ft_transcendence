import { Module } from '@nestjs/common';
import { WhatsappIntegrationController } from './whatsapp-integration.controller';

import { KnowledgeAccessController } from './knowledge-access.controller';

@Module({ controllers: [WhatsappIntegrationController, KnowledgeAccessController] })
export class WhatsappIntegrationModule {}
