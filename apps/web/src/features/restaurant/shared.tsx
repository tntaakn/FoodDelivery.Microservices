import { useCallback, useEffect, useState } from 'react';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { RestaurantListItem } from '@/lib/types';

/**
 * Resolves the SINGLE restaurant the signed-in operator owns, from the Keycloak
 * `restaurant_id` claim (`auth.restaurantId`). The restaurant console is bound to
 * this one restaurant: there is no cross-restaurant switcher, and the operator can
 * neither view nor act on another restaurant's orders or menu (the backend also
 * enforces this by resource-ownership).
 *
 * It loads the public restaurant list once, only to resolve the display name of
 * the owned restaurant. `restaurantId` is null for an account with no claim.
 */
export function useOwnRestaurant() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const restaurantId = useStore((s) => s.auth?.restaurantId ?? null);

  const [restaurant, setRestaurant] = useState<RestaurantListItem | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!restaurantId) {
      setRestaurant(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await client.listRestaurants();
      setRestaurant(list.find((r) => r.id === restaurantId) ?? null);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, restaurantId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  return { restaurantId, restaurant, loading, reload: load };
}
