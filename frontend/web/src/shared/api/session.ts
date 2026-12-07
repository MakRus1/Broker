import type { PermissionCode } from './generated/permissions';
export interface Session {
  actor: string;
  subject: string;
  organization_id: string;
  display_name: string;
  csrf_token: string;
  permissions: PermissionCode[];
}

/** Ответ /api/session с правами из каталога: BFF отдаёт коды строками. */
export function sessionFrom(value: Omit<Session, 'permissions'> & { permissions: string[] }) {
  return { ...value, permissions: value.permissions as PermissionCode[] } satisfies Session;
}
