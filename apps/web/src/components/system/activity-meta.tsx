import {
  ArrowLeftRight,
  Database,
  Info,
  Inbox,
  Send,
  Share2,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Tone } from '@/lib/constants';
import type { ActivityKind } from '@/services/eventLog';

export interface KindMeta {
  icon: LucideIcon;
  tone: Tone;
  label: string;
}

export const KIND_META: Record<ActivityKind, KindMeta> = {
  http: { icon: ArrowLeftRight, tone: 'sky', label: 'HTTP' },
  route: { icon: Share2, tone: 'violet', label: 'PROXY' },
  event: { icon: Send, tone: 'orange', label: 'EVENT' },
  consume: { icon: Inbox, tone: 'amber', label: 'CONSUME' },
  db: { icon: Database, tone: 'emerald', label: 'DB' },
  cache: { icon: Zap, tone: 'rose', label: 'CACHE' },
  system: { icon: Info, tone: 'slate', label: 'SYS' },
};
