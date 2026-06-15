import { ArrowRight, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_META, ROLES } from '@/lib/constants';
import { uuid } from '@/lib/ids';
import type { AuthUser, Role } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useStore } from '@/store/useStore';
import { Badge, Button, Field, Input } from '@/components/ui';
import { ROLE_ICON } from '@/components/layout/role-icons';

interface Persona {
  sub: string;
  name: string;
  email: string;
  roles: Role[];
  blurb: string;
}

const PERSONAS: Persona[] = [
  { sub: 'seed-customer-lan', name: 'Nguyễn Thị Lan', email: 'lan@demo.vn', roles: ['customer'], blurb: 'Khách đã có sẵn đơn mẫu để theo dõi.' },
  { sub: 'seed-owner-pho', name: 'Quán Phở 1979', email: 'pho@demo.vn', roles: ['restaurant'], blurb: 'Quản lý thực đơn & xử lý đơn đến.' },
  { sub: 'seed-shipper-hung', name: 'Tài xế Hùng', email: 'hung@demo.vn', roles: ['shipper'], blurb: 'Nhận và giao các đơn đang chờ.' },
  { sub: 'demo-allroles', name: 'Tài khoản Demo', email: 'demo@demo.vn', roles: ['customer', 'restaurant', 'shipper'], blurb: 'Đủ 3 vai trò — chuyển nhanh để xem toàn luồng.' },
];

export function LoginScreen() {
  const login = useStore((s) => s.login);
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [roles, setRoles] = useState<Role[]>(['customer']);

  const enter = (user: AuthUser) => {
    login(user);
    navigate(ROLE_META[user.roles[0]].home);
  };

  const submitCustom = () => {
    const trimmed = name.trim();
    if (!trimmed || roles.length === 0) return;
    enter({ sub: uuid(), name: trimmed, email: undefined, roles });
  };

  const toggleRole = (r: Role) =>
    setRoles((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-brand-50 via-white to-sky-50 lg:flex-row">
      {/* Hero */}
      <div className="flex flex-col justify-center gap-6 px-8 py-12 lg:w-1/2 lg:px-16">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-lg">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">FoodFlow</h1>
            <p className="text-sm text-slate-500">Demo hệ thống giao đồ ăn — microservices</p>
          </div>
        </div>
        <p className="max-w-md text-slate-600">
          Trải nghiệm đầy đủ luồng <b>khách → nhà hàng → tài xế</b>, với bảng trực quan hóa
          highlight phản hồi giữa các service (gateway, restaurant, cart, order, RabbitMQ, Redis).
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge tone="violet" dot>api-gateway</Badge>
          <Badge tone="emerald" dot>restaurant-service</Badge>
          <Badge tone="brand" dot>cart-service</Badge>
          <Badge tone="amber" dot>order-service</Badge>
          <Badge tone="orange" dot>RabbitMQ</Badge>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4" />
          Mặc định chạy chế độ <b className="mx-1 text-slate-600">Demo</b> (mô phỏng) — không cần bật backend.
        </div>
      </div>

      {/* Login panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
          <h2 className="text-lg font-semibold text-slate-900">Chọn nhân vật demo</h2>
          <p className="mt-0.5 text-sm text-slate-500">Đăng nhập nhanh bằng một persona có sẵn.</p>

          <div className="mt-4 space-y-2">
            {PERSONAS.map((p) => (
              <button
                key={p.sub}
                onClick={() => enter({ sub: p.sub, name: p.name, email: p.email, roles: p.roles })}
                className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40"
              >
                <div className="flex -space-x-1.5">
                  {p.roles.map((r) => {
                    const RoleI = ROLE_ICON[r];
                    return (
                      <span
                        key={r}
                        className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-white"
                        style={{ background: roleColor(r) }}
                      >
                        <RoleI className="h-4 w-4" />
                      </span>
                    );
                  })}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-800">{p.name}</div>
                  <div className="truncate text-xs text-slate-500">{p.blurb}</div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-brand-500" />
              </button>
            ))}
          </div>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-100" />
            <span className="text-xs text-slate-400">hoặc tùy chỉnh</span>
            <div className="h-px flex-1 bg-slate-100" />
          </div>

          <div className="space-y-3">
            <Field label="Tên hiển thị" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Trần An"
                onKeyDown={(e) => e.key === 'Enter' && submitCustom()}
              />
            </Field>
            <div>
              <p className="mb-1 text-xs font-medium text-slate-600">Vai trò</p>
              <div className="flex gap-2">
                {ROLES.map((r) => {
                  const RoleI = ROLE_ICON[r];
                  const active = roles.includes(r);
                  return (
                    <button
                      key={r}
                      onClick={() => toggleRole(r)}
                      className={cn(
                        'flex flex-1 flex-col items-center gap-1 rounded-xl border-2 py-2 text-xs font-medium transition-colors',
                        active ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50',
                      )}
                    >
                      <RoleI className="h-4 w-4" />
                      {ROLE_META[r].label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Button block onClick={submitCustom} disabled={!name.trim() || roles.length === 0}>
              Vào hệ thống
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function roleColor(r: Role): string {
  switch (r) {
    case 'customer':
      return '#f97316';
    case 'restaurant':
      return '#10b981';
    case 'shipper':
      return '#0ea5e9';
  }
}
