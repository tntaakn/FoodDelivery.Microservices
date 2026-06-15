import { Info } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Select } from '@/components/ui';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { RestaurantListItem } from '@/lib/types';

/**
 * Loads the restaurant list and keeps `selectedRestaurantId` valid: if it is
 * null OR not in the loaded list, it defaults to the first restaurant. Shared by
 * all three restaurant-console screens. Reloads when `mode` changes.
 */
export function useRestaurants() {
  const client = useStore((s) => s.client);
  const mode = useStore((s) => s.mode);
  const toast = useStore((s) => s.toast);
  const selectedRestaurantId = useStore((s) => s.selectedRestaurantId);
  const setSelectedRestaurant = useStore((s) => s.setSelectedRestaurant);

  const [restaurants, setRestaurants] = useState<RestaurantListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRestaurants(await client.listRestaurants());
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, toast]);

  useEffect(() => {
    void load();
  }, [load, mode]);

  // Keep the selection valid against the loaded list.
  useEffect(() => {
    if (restaurants.length === 0) return;
    const valid = selectedRestaurantId != null && restaurants.some((r) => r.id === selectedRestaurantId);
    if (!valid) setSelectedRestaurant(restaurants[0].id);
  }, [restaurants, selectedRestaurantId, setSelectedRestaurant]);

  return { restaurants, loading, selectedRestaurantId, setSelectedRestaurant, reload: load };
}

/** Header dropdown to switch the active restaurant. */
export function RestaurantSelect({
  restaurants,
  value,
  onChange,
}: {
  restaurants: RestaurantListItem[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  if (restaurants.length === 0) return null;
  return (
    <Select
      aria-label="Chọn nhà hàng"
      className="min-w-48"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      {restaurants.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </Select>
  );
}

/**
 * Info note shown in Live mode: restaurant-scoped order boards have no real
 * endpoint, so they always read from the simulated ledger.
 */
export function LiveSimNote() {
  const mode = useStore((s) => s.mode);
  if (mode !== 'live') return null;
  return (
    <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        Bảng đơn theo nhà hàng là tính năng mở rộng — luôn dùng dữ liệu mô phỏng. Để xem luồng đầy đủ,
        dùng chế độ Demo.
      </span>
    </div>
  );
}
