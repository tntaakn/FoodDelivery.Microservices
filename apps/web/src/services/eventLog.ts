import { nextSeq } from '@/lib/ids';
import type { DataSourceMode } from '@/lib/types';

/**
 * The activity log is the heart of the "highlight phản hồi từ hệ thống đến các
 * service" requirement: every HTTP hop and every AMQP event (real or simulated)
 * becomes an entry, rendered in the System panel timeline and used to flash the
 * relevant service node in the topology.
 */

export type ActivityKind =
  | 'http' // request/response over HTTP (web → gateway → service)
  | 'route' // gateway routing a request to a downstream service
  | 'event' // a message published to the broker
  | 'consume' // a message consumed from the broker
  | 'db' // a database read/write
  | 'cache' // a Redis read/write
  | 'system'; // informational

export interface ActivityInput {
  kind: ActivityKind;
  source: string; // ServiceNode id
  target: string; // ServiceNode id
  label: string; // short human summary
  ok: boolean;
  mode: DataSourceMode;
  detail?: string;
  method?: string;
  path?: string;
  status?: number; // HTTP status code
  durationMs?: number;
  /** Request/response/event snapshot shown in the inspector. */
  payload?: unknown;
}

export interface ActivityEntry extends ActivityInput {
  id: string;
  at: number; // epoch ms
}

export function makeEntry(input: ActivityInput): ActivityEntry {
  return { ...input, id: nextSeq('act'), at: Date.now() };
}

export type ServiceStatus = 'up' | 'down' | 'degraded' | 'busy' | 'unknown';

/** Small async sleep used to make the simulated flow feel like a real network. */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
