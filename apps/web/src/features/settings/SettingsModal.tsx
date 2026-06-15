import { Database, RefreshCw, Server } from 'lucide-react';
import { DEFAULT_GATEWAY_URL } from '@/lib/constants';
import type { DataSourceMode } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useStore } from '@/store/useStore';
import { Button, Field, Input, Modal } from '@/components/ui';

function ModeCard({
  active,
  onClick,
  icon,
  title,
  desc,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-1 flex-col gap-1 rounded-xl border-2 p-3 text-left transition-colors',
        active ? 'border-brand-400 bg-brand-50' : 'border-slate-200 hover:bg-slate-50',
      )}
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        {icon}
        {title}
      </span>
      <span className="text-xs text-slate-500">{desc}</span>
    </button>
  );
}

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const gatewayUrl = useStore((s) => s.gatewayUrl);
  const setGatewayUrl = useStore((s) => s.setGatewayUrl);
  const jwtSecret = useStore((s) => s.jwtSecret);
  const setJwtSecret = useStore((s) => s.setJwtSecret);
  const resetDemo = useStore((s) => s.resetDemo);
  const toast = useStore((s) => s.toast);

  const switchMode = (m: DataSourceMode) => {
    setMode(m);
    toast('info', m === 'live' ? 'Đã chuyển sang Live — cần api-gateway đang chạy.' : 'Đã chuyển sang Demo (mô phỏng).');
  };

  return (
    <Modal open={open} onClose={onClose} title="Cài đặt" size="md" footer={<Button onClick={onClose}>Xong</Button>}>
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Nguồn dữ liệu</p>
          <div className="flex gap-3">
            <ModeCard
              active={mode === 'mock'}
              onClick={() => switchMode('mock')}
              icon={<Database className="h-4 w-4 text-slate-600" />}
              title="Demo (mô phỏng)"
              desc="Mock + event bus trong trình duyệt. Không cần backend. Đủ cả shipper, realtime."
            />
            <ModeCard
              active={mode === 'live'}
              onClick={() => switchMode('live')}
              icon={<Server className="h-4 w-4 text-slate-600" />}
              title="Live (gateway thật)"
              desc="Gọi api-gateway :5000 cho tính năng đã build. Phần mở rộng vẫn mô phỏng."
            />
          </div>
        </div>

        {mode === 'live' && (
          <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3">
            <Field label="API Gateway URL" hint="Mặc định khớp CORS của gateway.">
              <Input value={gatewayUrl} onChange={(e) => setGatewayUrl(e.target.value)} placeholder={DEFAULT_GATEWAY_URL} />
            </Field>
            <Field
              label="JWT secret (HS256)"
              hint="Phải TRÙNG với JWT_SECRET trong .env của gateway để token được chấp nhận."
            >
              <Input type="password" value={jwtSecret} onChange={(e) => setJwtSecret(e.target.value)} />
            </Field>
            <p className="text-[11px] leading-relaxed text-violet-700">
              Cần: <code>docker compose up</code> + 4 service chạy + chạy web ở cổng <b>3000</b> (để khớp{' '}
              <code>CORS_ORIGINS</code>). Đơn của nhà hàng/shipper là tính năng mở rộng nên luôn mô phỏng.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
          <div>
            <p className="text-sm font-medium text-slate-800">Dữ liệu demo</p>
            <p className="text-xs text-slate-500">Nạp lại nhà hàng/menu/đơn mẫu (chỉ ảnh hưởng chế độ Demo).</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              resetDemo();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Nạp lại
          </Button>
        </div>
      </div>
    </Modal>
  );
}
