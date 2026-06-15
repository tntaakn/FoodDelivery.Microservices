import { BookOpen, Check, Pencil, Plus, UtensilsCrossed, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
} from '@/components/ui';
import { formatVnd } from '@/lib/money';
import type { MenuView } from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { RestaurantSelect, useRestaurants } from './shared';

/** Parse a VND string into a non-negative integer, or null if invalid. */
function parsePrice(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function MenuManagerPage() {
  const client = useStore((s) => s.client);
  const mode = useStore((s) => s.mode);
  const toast = useStore((s) => s.toast);

  const { restaurants, loading: loadingList, selectedRestaurantId, setSelectedRestaurant } =
    useRestaurants();

  const [menus, setMenus] = useState<MenuView[]>([]);
  const [loadingMenus, setLoadingMenus] = useState(false);

  // Add-menu modal.
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuName, setMenuName] = useState('');
  const [savingMenu, setSavingMenu] = useState(false);

  // Add-item modal (scoped to a menu).
  const [itemMenuId, setItemMenuId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemAvailable, setItemAvailable] = useState(true);
  const [savingItem, setSavingItem] = useState(false);

  // Inline price editing.
  const [editing, setEditing] = useState<{ menuId: string; itemId: string } | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Per-item busy flag for the availability toggle.
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadMenus = useCallback(async () => {
    if (!selectedRestaurantId) {
      setMenus([]);
      return;
    }
    setLoadingMenus(true);
    try {
      setMenus(await client.getMenus(selectedRestaurantId));
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoadingMenus(false);
    }
  }, [client, selectedRestaurantId, toast]);

  useEffect(() => {
    void loadMenus();
  }, [loadMenus, mode]);

  const closeMenuModal = () => {
    setMenuOpen(false);
    setMenuName('');
  };

  const submitMenu = async () => {
    if (!selectedRestaurantId) return;
    const trimmed = menuName.trim();
    if (!trimmed) {
      toast('error', 'Vui lòng nhập tên thực đơn.');
      return;
    }
    setSavingMenu(true);
    try {
      await client.createMenu(selectedRestaurantId, { name: trimmed });
      await loadMenus();
      toast('success', 'Đã thêm thực đơn.');
      closeMenuModal();
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setSavingMenu(false);
    }
  };

  const openItemModal = (menuId: string) => {
    setItemMenuId(menuId);
    setItemName('');
    setItemDesc('');
    setItemPrice('');
    setItemAvailable(true);
  };

  const submitItem = async () => {
    if (!selectedRestaurantId || !itemMenuId) return;
    const trimmed = itemName.trim();
    if (!trimmed) {
      toast('error', 'Vui lòng nhập tên món.');
      return;
    }
    const price = parsePrice(itemPrice);
    if (price === null) {
      toast('error', 'Giá phải là số nguyên không âm.');
      return;
    }
    setSavingItem(true);
    try {
      await client.createMenuItem(selectedRestaurantId, itemMenuId, {
        name: trimmed,
        description: itemDesc.trim() || undefined,
        priceMinor: price,
        isAvailable: itemAvailable,
      });
      await loadMenus();
      toast('success', 'Đã thêm món.');
      setItemMenuId(null);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setSavingItem(false);
    }
  };

  const startEditPrice = (menuId: string, itemId: string, current: number) => {
    setEditing({ menuId, itemId });
    setEditPrice(String(current));
  };

  const submitPrice = async () => {
    if (!selectedRestaurantId || !editing) return;
    const price = parsePrice(editPrice);
    if (price === null) {
      toast('error', 'Giá phải là số nguyên không âm.');
      return;
    }
    setSavingPrice(true);
    try {
      await client.updateMenuItemPrice(selectedRestaurantId, editing.menuId, editing.itemId, price);
      await loadMenus();
      toast('success', 'Đã cập nhật giá.');
      setEditing(null);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setSavingPrice(false);
    }
  };

  const toggle = async (menuId: string, itemId: string, next: boolean) => {
    if (!selectedRestaurantId) return;
    setTogglingId(itemId);
    try {
      await client.toggleAvailability(selectedRestaurantId, menuId, itemId, next);
      await loadMenus();
      toast('success', next ? 'Đã bật bán món.' : 'Đã tạm ẩn món.');
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        icon={<BookOpen className="h-5 w-5" />}
        title="Quản lý thực đơn"
        subtitle="Tạo thực đơn, thêm món, đổi giá và bật/tắt bán món."
        actions={
          <>
            <RestaurantSelect
              restaurants={restaurants}
              value={selectedRestaurantId}
              onChange={setSelectedRestaurant}
            />
            <Button
              variant="outline"
              disabled={!selectedRestaurantId}
              onClick={() => setMenuOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Thêm thực đơn
            </Button>
          </>
        }
      />

      {loadingList || loadingMenus ? (
        <LoadingBlock label="Đang tải thực đơn…" />
      ) : restaurants.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="h-10 w-10" />}
          title="Chưa có nhà hàng nào"
          description="Tạo nhà hàng ở trang Tổng quan trước khi quản lý thực đơn."
        />
      ) : menus.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-10 w-10" />}
          title="Chưa có thực đơn nào"
          description="Thêm thực đơn đầu tiên để bắt đầu thêm món."
          action={
            <Button onClick={() => setMenuOpen(true)}>
              <Plus className="h-4 w-4" />
              Thêm thực đơn
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {menus.map((menu) => (
            <Card key={menu.id}>
              <CardHeader
                title={menu.name}
                subtitle={`${menu.items.length} món`}
                action={
                  <Button variant="ghost" size="sm" onClick={() => openItemModal(menu.id)}>
                    <Plus className="h-4 w-4" />
                    Thêm món
                  </Button>
                }
              />
              <CardBody className="p-0">
                {menu.items.length === 0 ? (
                  <p className="px-5 py-6 text-center text-sm text-slate-400">
                    Chưa có món nào trong thực đơn này.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {menu.items.map((item) => {
                      const isEditing =
                        editing?.menuId === menu.id && editing?.itemId === item.id;
                      return (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-medium text-slate-800">
                                {item.name}
                              </p>
                              {item.isAvailable ? (
                                <Badge tone="emerald" dot>
                                  Đang bán
                                </Badge>
                              ) : (
                                <Badge tone="slate" dot>
                                  Tạm ẩn
                                </Badge>
                              )}
                            </div>
                            {item.description && (
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {item.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {isEditing ? (
                              <>
                                <Input
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                  inputMode="numeric"
                                  aria-label="Giá mới (VND)"
                                  className="h-8 w-28 py-1"
                                  autoFocus
                                />
                                <Button
                                  size="sm"
                                  onClick={submitPrice}
                                  loading={savingPrice}
                                  aria-label="Lưu giá"
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditing(null)}
                                  aria-label="Hủy"
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <span className="w-24 text-right text-sm font-semibold text-slate-900">
                                  {formatVnd(item.priceMinor)}
                                </span>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    startEditPrice(menu.id, item.id, item.priceMinor)
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Sửa giá
                                </Button>
                                <Button
                                  size="sm"
                                  variant={item.isAvailable ? 'ghost' : 'secondary'}
                                  loading={togglingId === item.id}
                                  onClick={() => toggle(menu.id, item.id, !item.isAvailable)}
                                >
                                  {item.isAvailable ? 'Tạm ẩn' : 'Bật bán'}
                                </Button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* Add-menu modal */}
      <Modal
        open={menuOpen}
        onClose={closeMenuModal}
        title="Thêm thực đơn"
        footer={
          <>
            <Button variant="ghost" onClick={closeMenuModal}>
              Hủy
            </Button>
            <Button onClick={submitMenu} loading={savingMenu}>
              Thêm thực đơn
            </Button>
          </>
        }
      >
        <Field label="Tên thực đơn" required>
          <Input
            value={menuName}
            onChange={(e) => setMenuName(e.target.value)}
            placeholder="VD: Món chính"
            autoFocus
          />
        </Field>
      </Modal>

      {/* Add-item modal */}
      <Modal
        open={itemMenuId !== null}
        onClose={() => setItemMenuId(null)}
        title="Thêm món"
        footer={
          <>
            <Button variant="ghost" onClick={() => setItemMenuId(null)}>
              Hủy
            </Button>
            <Button onClick={submitItem} loading={savingItem}>
              Thêm món
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Tên món" required>
            <Input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="VD: Phở bò tái"
              autoFocus
            />
          </Field>
          <Field label="Mô tả">
            <Input
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Mô tả ngắn (không bắt buộc)"
            />
          </Field>
          <Field label="Giá (VND)" required hint="Số nguyên không âm, đơn vị đồng.">
            <Input
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              inputMode="numeric"
              placeholder="VD: 45000"
            />
          </Field>
          <label className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={itemAvailable}
              onChange={(e) => setItemAvailable(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-500 focus:ring-brand-400"
            />
            Bán món ngay
          </label>
        </div>
      </Modal>
    </div>
  );
}
