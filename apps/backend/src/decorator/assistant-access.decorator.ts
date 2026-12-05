import { SetMetadata } from '@nestjs/common';

export const ASSISTANT_ROLE = 'ai_assistant';
export type AssistantPurpose = 'whatsapp' | 'preview' | 'documents';

export const AssistantAccess = (...purposes: AssistantPurpose[]) =>
  SetMetadata('assistantPurposes', purposes);
