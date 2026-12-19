import { createApi } from '../../../../shared/api/createApi';
import { request } from './http';
import type { Session } from './session';
import type { ApiPath, Operations } from './generated/bff';

// Типы схем и ручек BFF генерируются из services/web_bff/docs/api (pnpm gen).
export type * from './generated/bff';
export type ApiRequest<P extends ApiPath> = Operations[P]['request'];
export type ApiResponse<P extends ApiPath> = Operations[P]['response'];

export const api = createApi<Operations, Session | undefined>(request);
