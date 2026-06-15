import type { ApiError, AuthUser, DataSourceMode } from '@/lib/types';
import type { ActivityInput, ServiceStatus } from './eventLog';

/**
 * Everything the data layer needs from the running app, supplied as live
 * getters + sinks so a single client instance always reads fresh store state.
 */
export interface ApiRuntime {
  getMode(): DataSourceMode;
  getGatewayUrl(): string;
  getJwtSecret(): string;
  getAuth(): AuthUser | null;
  log(input: ActivityInput): void;
  pulse(nodeId: string): void;
  setServiceStatus(id: string, status: ServiceStatus): void;
}

/** Construct a typed ApiError (thrown by both the real and mock clients). */
export function apiError(status: number, error: string, message: string): ApiError {
  return { status, error, message };
}

export function isApiError(e: unknown): e is ApiError {
  return (
    typeof e === 'object' &&
    e !== null &&
    'status' in e &&
    'message' in e &&
    typeof (e as ApiError).message === 'string'
  );
}
