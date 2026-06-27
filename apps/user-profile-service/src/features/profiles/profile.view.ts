import type { LineItem, OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import { OrderStatus as SharedOrderStatus, PaymentMethod as SharedPaymentMethod } from '@food-delivery/shared-types';
import type { Prisma, UserOrderSnapshot, UserProfile } from '@prisma/client';
import { OrderStatus as PrismaOrderStatus } from '@prisma/client';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';

export interface UserOrderSnapshotView {
  orderId: string;
  cartId: string;
  customerId: string;
  restaurantId: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  totalMinor: number;
  itemCount: number;
  items: LineItem[];
  deliveryAddress: string;
  orderedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  lastEventAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserOrderStatsView {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalSpentMinor: number;
  averageCompletedOrderMinor: number;
  lastOrderAt: string | null;
  lastCompletedAt: string | null;
  favoriteRestaurantId: string | null;
  favoriteRestaurantOrderCount: number;
}

export interface UserProfileView {
  userId: string;
  email: string | null;
  displayName: string | null;
  phone: string | null;
  defaultAddress: string | null;
  roles: string[];
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: UserOrderStatsView;
}

export function toProfileView(
  profile: UserProfile,
  stats: UserOrderStatsView,
): UserProfileView {
  return {
    userId: profile.userId,
    email: profile.email,
    displayName: profile.displayName,
    phone: profile.phone,
    defaultAddress: profile.defaultAddress,
    roles: profile.roles,
    lastSeenAt: toIsoOrNull(profile.lastSeenAt),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
    stats,
  };
}

export function toOrderSnapshotView(row: UserOrderSnapshot): UserOrderSnapshotView {
  return {
    orderId: row.orderId,
    cartId: row.cartId,
    customerId: row.customerId,
    restaurantId: row.restaurantId,
    status: SharedOrderStatus[row.status],
    paymentMethod: SharedPaymentMethod[row.paymentMethod],
    totalMinor: row.totalMinor,
    itemCount: row.itemCount,
    items: toLineItems(row.items),
    deliveryAddress: row.deliveryAddress,
    orderedAt: row.orderedAt.toISOString(),
    completedAt: toIsoOrNull(row.completedAt),
    cancelledAt: toIsoOrNull(row.cancelledAt),
    lastEventAt: row.lastEventAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function buildUserOrderStats(
  prisma: PrismaService,
  customerId: string,
): Promise<UserOrderStatsView> {
  const [statusCounts, completedMoney, lastOrder, lastCompleted, restaurants] =
    await Promise.all([
      prisma.userOrderSnapshot.groupBy({
        by: ['status'],
        where: { customerId },
        _count: { _all: true },
      }),
      prisma.userOrderSnapshot.aggregate({
        where: { customerId, status: PrismaOrderStatus.COMPLETED },
        _count: { _all: true },
        _sum: { totalMinor: true },
        _avg: { totalMinor: true },
      }),
      prisma.userOrderSnapshot.findFirst({
        where: { customerId },
        orderBy: { orderedAt: 'desc' },
        select: { orderedAt: true },
      }),
      prisma.userOrderSnapshot.findFirst({
        where: { customerId, status: PrismaOrderStatus.COMPLETED },
        orderBy: { completedAt: 'desc' },
        select: { completedAt: true },
      }),
      prisma.userOrderSnapshot.groupBy({
        by: ['restaurantId'],
        where: { customerId, status: PrismaOrderStatus.COMPLETED },
        _count: { restaurantId: true },
      }),
    ]);

  const counts = new Map(
    statusCounts.map((row) => [row.status, row._count._all] as const),
  );
  const favorite = [...restaurants].sort(
    (a, b) => b._count.restaurantId - a._count.restaurantId,
  )[0];

  return {
    totalOrders: statusCounts.reduce((sum, row) => sum + row._count._all, 0),
    activeOrders:
      (counts.get(PrismaOrderStatus.PENDING) ?? 0) +
      (counts.get(PrismaOrderStatus.CONFIRMING) ?? 0) +
      (counts.get(PrismaOrderStatus.COOKING) ?? 0) +
      (counts.get(PrismaOrderStatus.DELIVERING) ?? 0),
    completedOrders: completedMoney._count._all,
    cancelledOrders: counts.get(PrismaOrderStatus.CANCELLED) ?? 0,
    totalSpentMinor: completedMoney._sum.totalMinor ?? 0,
    averageCompletedOrderMinor: Math.round(completedMoney._avg.totalMinor ?? 0),
    lastOrderAt: toIsoOrNull(lastOrder?.orderedAt ?? null),
    lastCompletedAt: toIsoOrNull(lastCompleted?.completedAt ?? null),
    favoriteRestaurantId: favorite?.restaurantId ?? null,
    favoriteRestaurantOrderCount: favorite?._count.restaurantId ?? 0,
  };
}

export function toPrismaJsonItems(items: LineItem[]): Prisma.InputJsonValue {
  return items.map((item) => ({
    menuItemId: item.menuItemId,
    name: item.name,
    unitMinor: item.unitMinor,
    quantity: item.quantity,
  }));
}

function toLineItems(value: Prisma.JsonValue): LineItem[] {
  if (!Array.isArray(value)) return [];
  const items: LineItem[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    if (
      typeof item.menuItemId !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.unitMinor !== 'number' ||
      !Number.isInteger(item.unitMinor) ||
      typeof item.quantity !== 'number' ||
      !Number.isInteger(item.quantity)
    ) {
      continue;
    }
    items.push({
      menuItemId: item.menuItemId,
      name: item.name,
      unitMinor: item.unitMinor,
      quantity: item.quantity,
    });
  }
  return items;
}

function toIsoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}
