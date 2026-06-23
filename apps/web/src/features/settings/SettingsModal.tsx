import { Server, ShieldCheck } from 'lucide-react';
import { DEFAULT_GATEWAY_URL } from '@/lib/constants';
import { useStore } from '@/store/useStore';
import { Badge, Button, Field, Input, Modal } from '@/components/ui';

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const gatewayUrl = useStore((s) => s.gatewayUrl);
  const setGatewayUrl = useStore((s) => s.setGatewayUrl);
  const jwtSecret = useStore((s) => s.jwtSecret);
  const setJwtSecret = useStore((s) => s.setJwtSecret);

  return (
    <Modal open={open} onClose={onClose} title="Cài đặt" size="md" footer={<Button onClick={onClose}>Xong</Button>}>
      <div className="space-y-5">
        <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-violet-700" />
              <p className="text-sm font-semibold text-slate-800">API local bắt buộc</p>
            </div>
            <Badge tone="violet" dot>Gateway thật</Badge>
          </div>
          <div className="space-y-3">
            <Field label="API Gateway URL" hint="Mặc định dùng gateway Docker local.">
              <Input value={gatewayUrl} onChange={(e) => setGatewayUrl(e.target.value)} placeholder={DEFAULT_GATEWAY_URL} />
            </Field>
            <Field
              label="JWT secret (HS256)"
              hint="Phải trùng với JWT_SECRET của api-gateway để token được chấp nhận."
            >
              <Input type="password" value={jwtSecret} onChange={(e) => setJwtSecret(e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <span>
            Khi chạy local, hãy bật backend bằng <code>docker compose up -d --build</code>.
            Các frontend luôn gọi API qua gateway, không còn chế độ dữ liệu thay thế toàn app.
          </span>
        </div>
      </div>
    </Modal>
  );
}
