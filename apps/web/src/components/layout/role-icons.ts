import { Bike, ChefHat, ShieldCheck, ShoppingBag, type LucideIcon } from 'lucide-react';
import type { Role } from '@/lib/types';

export const ROLE_ICON: Record<Role, LucideIcon> = {
  admin: ShieldCheck,
  customer: ShoppingBag,
  restaurant: ChefHat,
  shipper: Bike,
};

/** Derive the active role from the current pathname. */
export function roleFromPath(pathname: string): Role | null {
  if (pathname.startsWith('/admin') || pathname.startsWith('/system')) return 'admin';
  if (pathname.startsWith('/customer')) return 'customer';
  if (pathname.startsWith('/restaurant')) return 'restaurant';
  if (pathname.startsWith('/shipper')) return 'shipper';
  return null;
}
