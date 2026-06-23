import {
  Ban,
  Bike,
  Building2,
  CheckCircle2,
  ShieldCheck,
  Store,
  UserRound,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ROLE_META, STATUS_META } from '@/lib/constants';
import type { Role } from '@/lib/types';
import { formatVnd } from '@/lib/money';
import { SEED_ORDERS, SEED_RESTAURANTS } from '@/data/seed';
import { Badge, Button, Card, CardBody, CardHeader, PageHeader, Stat } from '@/components/ui';

type EntityStatus = 'active' | 'paused';

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: EntityStatus;
  lastSeen: string;
}

interface ManagedShipper {
  id: string;
  name: string;
  phone: string;
  status: EntityStatus;
  activeOrders: number;
}

interface ManagedRestaurant {
  id: string;
  name: string;
  phone: string;
  address: string;
  status: EntityStatus;
}

const INITIAL_USERS: ManagedUser[] = [
  {
    id: 'seed-admin-system',
    name: 'Quản trị hệ thống',
    email: 'admin@demo.vn',
    role: 'admin',
    status: 'active',
    lastSeen: 'vừa xong',
  },
  {
    id: 'seed-customer-lan',
    name: 'Nguyễn Thị Lan',
    email: 'lan@demo.vn',
    role: 'customer',
    status: 'active',
    lastSeen: '4 phút trước',
  },
  {
    id: 'seed-customer-minh',
    name: 'Trần Văn Minh',
    email: 'minh@demo.vn',
    role: 'customer',
    status: 'active',
    lastSeen: '12 phút trước',
  },
  {
    id: 'seed-owner-pho',
    name: 'Quán Phở 1979',
    email: 'pho@demo.vn',
    role: 'restaurant',
    status: 'active',
    lastSeen: '8 phút trước',
  },
  {
    id: 'seed-owner-bun',
    name: 'Bún Chả Hương Liên',
    email: 'bun@demo.vn',
    role: 'restaurant',
    status: 'active',
    lastSeen: '16 phút trước',
  },
  {
    id: 'seed-shipper-hung',
    name: 'Lê Văn Hùng',
    email: 'hung@demo.vn',
    role: 'shipper',
    status: 'active',
    lastSeen: '6 phút trước',
  },
];

const INITIAL_SHIPPERS: ManagedShipper[] = [
  { id: 'seed-shipper-hung', name: 'Lê Văn Hùng', phone: '0901 222 333', status: 'active', activeOrders: 1 },
  { id: 'seed-shipper-mai', name: 'Phạm Thu Mai', phone: '0904 555 666', status: 'active', activeOrders: 0 },
  { id: 'seed-shipper-nam', name: 'Đỗ Hoài Nam', phone: '0907 888 999', status: 'paused', activeOrders: 0 },
];

function toggleStatus(status: EntityStatus): EntityStatus {
  return status === 'active' ? 'paused' : 'active';
}

function StatusPill({ status }: { status: EntityStatus }) {
  return (
    <Badge tone={status === 'active' ? 'emerald' : 'slate'} dot>
      {status === 'active' ? 'Đang hoạt động' : 'Tạm dừng'}
    </Badge>
  );
}

function RolePill({ role }: { role: Role }) {
  return <Badge tone={ROLE_META[role].tone}>{ROLE_META[role].label}</Badge>;
}

export function AdminDashboardPage() {
  const [users, setUsers] = useState(INITIAL_USERS);
  const [restaurants, setRestaurants] = useState<ManagedRestaurant[]>(() =>
    SEED_RESTAURANTS.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone ?? '-',
      address: r.address ?? '-',
      status: r.isActive ? 'active' : 'paused',
    })),
  );
  const [shippers, setShippers] = useState(INITIAL_SHIPPERS);

  const summary = useMemo(() => {
    const grossMinor = SEED_ORDERS.reduce((sum, order) => sum + order.totalMinor, 0);
    const openOrders = SEED_ORDERS.filter((order) => order.status !== 'COMPLETED' && order.status !== 'CANCELLED');
    return {
      activeUsers: users.filter((u) => u.status === 'active').length,
      activeRestaurants: restaurants.filter((r) => r.status === 'active').length,
      activeShippers: shippers.filter((s) => s.status === 'active').length,
      openOrders: openOrders.length,
      grossMinor,
    };
  }, [restaurants, shippers, users]);

  return (
    <div>
      <PageHeader
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Admin Dashboard"
        subtitle="Quản lý người dùng, nhà hàng và tài xế trong hệ thống."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Người dùng active" value={summary.activeUsers} tone="violet" icon={<Users className="h-4 w-4" />} />
        <Stat label="Nhà hàng active" value={summary.activeRestaurants} tone="emerald" icon={<Store className="h-4 w-4" />} />
        <Stat label="Tài xế active" value={summary.activeShippers} tone="sky" icon={<Bike className="h-4 w-4" />} />
        <Stat label="Đơn đang mở" value={summary.openOrders} tone="amber" icon={<Building2 className="h-4 w-4" />} />
        <Stat label="GMV demo" value={formatVnd(summary.grossMinor)} tone="brand" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Người dùng" subtitle="Tài khoản admin, khách hàng, nhà hàng và tài xế" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-5 py-3">Tên</th>
                  <th className="px-5 py-3">Vai trò</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3">Lần cuối</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-800">{user.name}</div>
                      <div className="text-xs text-slate-400">{user.email}</div>
                    </td>
                    <td className="px-5 py-3"><RolePill role={user.role} /></td>
                    <td className="px-5 py-3"><StatusPill status={user.status} /></td>
                    <td className="px-5 py-3 text-slate-500">{user.lastSeen}</td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        size="sm"
                        variant={user.status === 'active' ? 'outline' : 'secondary'}
                        onClick={() =>
                          setUsers((cur) =>
                            cur.map((item) =>
                              item.id === user.id ? { ...item, status: toggleStatus(item.status) } : item,
                            ),
                          )
                        }
                      >
                        {user.status === 'active' ? <Ban className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        {user.status === 'active' ? 'Tạm khóa' : 'Mở lại'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Nhà hàng" subtitle="Theo dõi trạng thái vận hành và thông tin liên hệ" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-5 py-3">Nhà hàng</th>
                  <th className="px-5 py-3">Liên hệ</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {restaurants.map((restaurant) => (
                  <tr key={restaurant.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-800">{restaurant.name}</div>
                      <div className="max-w-xs truncate text-xs text-slate-400">{restaurant.address}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-500">{restaurant.phone}</td>
                    <td className="px-5 py-3"><StatusPill status={restaurant.status} /></td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        size="sm"
                        variant={restaurant.status === 'active' ? 'outline' : 'secondary'}
                        onClick={() =>
                          setRestaurants((cur) =>
                            cur.map((item) =>
                              item.id === restaurant.id
                                ? { ...item, status: toggleStatus(item.status) }
                                : item,
                            ),
                          )
                        }
                      >
                        {restaurant.status === 'active' ? <Ban className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        {restaurant.status === 'active' ? 'Tạm dừng' : 'Kích hoạt'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader title="Tài xế" subtitle="Quản lý trạng thái nhận đơn và tải giao hàng" />
          <CardBody className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {shippers.map((shipper) => (
              <div key={shipper.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-slate-800">
                      <UserRound className="h-4 w-4 text-sky-600" />
                      {shipper.name}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{shipper.phone}</div>
                  </div>
                  <StatusPill status={shipper.status} />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div>
                    <div className="text-xs text-slate-400">Đơn đang giao</div>
                    <div className="text-lg font-semibold text-slate-900">{shipper.activeOrders}</div>
                  </div>
                  <Button
                    size="sm"
                    variant={shipper.status === 'active' ? 'outline' : 'secondary'}
                    onClick={() =>
                      setShippers((cur) =>
                        cur.map((item) =>
                          item.id === shipper.id ? { ...item, status: toggleStatus(item.status) } : item,
                        ),
                      )
                    }
                  >
                    {shipper.status === 'active' ? <Ban className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {shipper.status === 'active' ? 'Tạm nghỉ' : 'Mở ca'}
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Đơn hàng gần đây" subtitle="Tổng hợp trạng thái đơn trong phiên demo" />
          <CardBody className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {SEED_ORDERS.map((order) => (
              <div key={order.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-800">{order.restaurantName}</div>
                    <div className="mt-1 text-xs text-slate-500">{order.customerName}</div>
                  </div>
                  <Badge tone={STATUS_META[order.status].tone}>{STATUS_META[order.status].label}</Badge>
                </div>
                <div className="mt-3 flex items-end justify-between border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-400">{order.items.length} dòng món</span>
                  <span className="font-semibold text-slate-900">{formatVnd(order.totalMinor)}</span>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
