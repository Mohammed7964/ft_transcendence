import { applyDecorators, SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const ASSISTANT_PURPOSES_KEY = 'assistantPurposes';
export const ASSISTANT_ROLE = 'ai_assistant';
export type AssistantPurpose = 'whatsapp' | 'preview' | 'documents';

export const TEAM_ROLES = ['owner', 'moderator', 'staff'] as const;
export const ROLE_VALUES = [...TEAM_ROLES, ASSISTANT_ROLE] as const;
export type Role = (typeof ROLE_VALUES)[number];

export const ASSIGNABLE_ROLES = ['moderator', 'staff'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function ROLES(...grants: Role[] | [...Role[], AssistantPurpose[]]) {
  const roles = grants.filter((grant): grant is Role => typeof grant === 'string');
  const purposes = grants.find(Array.isArray);
  return applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    SetMetadata(ASSISTANT_PURPOSES_KEY, purposes ?? ['whatsapp']),
  );
}
