import { OrderStatus, PaymentMethod, type Review } from '@/lib/types';
import type { MockMenu, MockOrder, MockRestaurant, MockState } from '@/services/mockTypes';

/**
 * Seed data for frontend-only extended flows. Stable ids so cross-references (orders →
 * restaurants, reviews → restaurants) line up. All prices are integer VND.
 */

// Stable restaurant ids.
const R_PHO = '11111111-1111-4111-8111-111111111111';
const R_BUN = '22222222-2222-4222-8222-222222222222';
const R_PIZZA = '33333333-3333-4333-8333-333333333333';
const R_TRA = '44444444-4444-4444-8444-444444444444';

// Stable demo customer ids (orders pre-populated for the restaurant/shipper boards).
const C_LAN = 'seed-customer-lan';
const C_MINH = 'seed-customer-minh';

export const SEED_RESTAURANTS: MockRestaurant[] = [
  {
    id: R_PHO,
    name: 'Phở Hà Nội 1979',
    address: '12 Lý Quốc Sư, Hoàn Kiếm, Hà Nội',
    phone: '024 3825 1979',
    isActive: true,
    ownerId: 'seed-owner-pho',
  },
  {
    id: R_BUN,
    name: 'Bún Chả Hương Liên',
    address: '24 Lê Văn Hưu, Hai Bà Trưng, Hà Nội',
    phone: '024 3943 4106',
    isActive: true,
    ownerId: 'seed-owner-bun',
  },
  {
    id: R_PIZZA,
    name: "Pizza 4P's",
    address: '8 Thái Văn Lung, Quận 1, TP.HCM',
    phone: '028 3622 0500',
    isActive: true,
    ownerId: 'seed-owner-pizza',
  },
  {
    id: R_TRA,
    name: 'Trà Sữa Nhà Làm',
    address: '156 Cầu Giấy, Hà Nội',
    phone: '0987 654 321',
    isActive: false,
    ownerId: 'seed-owner-tra',
  },
];

export const SEED_MENUS: MockMenu[] = [
  {
    id: 'm-pho-main',
    restaurantId: R_PHO,
    name: 'Thực đơn chính',
    items: [
      { id: 'i-pho-bo-tai', name: 'Phở bò tái', description: 'Bánh phở, bò tái, nước dùng hầm xương 12 tiếng', priceMinor: 55000, isAvailable: true },
      { id: 'i-pho-bo-chin', name: 'Phở bò chín', description: 'Thịt bò chín mềm', priceMinor: 55000, isAvailable: true },
      { id: 'i-pho-ga', name: 'Phở gà', description: 'Gà ta xé, hành mùi', priceMinor: 50000, isAvailable: true },
      { id: 'i-pho-dac-biet', name: 'Phở đặc biệt', description: 'Tái, nạm, gầu, gân', priceMinor: 75000, isAvailable: true },
      { id: 'i-quay', name: 'Quẩy', description: 'Một phần 4 cái', priceMinor: 10000, isAvailable: true },
    ],
  },
  {
    id: 'm-pho-drink',
    restaurantId: R_PHO,
    name: 'Đồ uống',
    items: [
      { id: 'i-tra-da', name: 'Trà đá', description: null, priceMinor: 5000, isAvailable: true },
      { id: 'i-nhan-tran', name: 'Nhân trần', description: null, priceMinor: 12000, isAvailable: true },
    ],
  },
  {
    id: 'm-bun-main',
    restaurantId: R_BUN,
    name: 'Bún chả & nem',
    items: [
      { id: 'i-bun-cha', name: 'Bún chả', description: 'Chả viên + chả miếng, nước chấm chua ngọt', priceMinor: 45000, isAvailable: true },
      { id: 'i-nem-cua', name: 'Nem cua bể', description: 'Một phần 2 chiếc', priceMinor: 30000, isAvailable: true },
      { id: 'i-bun-combo', name: 'Combo Obama', description: 'Bún chả + nem cua bể + bia Hà Nội', priceMinor: 85000, isAvailable: true },
      { id: 'i-bia', name: 'Bia Hà Nội', description: null, priceMinor: 20000, isAvailable: false },
    ],
  },
  {
    id: 'm-pizza-main',
    restaurantId: R_PIZZA,
    name: 'Pizza',
    items: [
      { id: 'i-pizza-margherita', name: 'Pizza Margherita', description: 'Phô mai burrata nhà làm', priceMinor: 220000, isAvailable: true },
      { id: 'i-pizza-pepperoni', name: 'Pizza Pepperoni', description: 'Xúc xích cay', priceMinor: 250000, isAvailable: true },
      { id: 'i-pizza-half', name: 'Pizza nửa & nửa', description: 'Chọn 2 vị', priceMinor: 280000, isAvailable: true },
      { id: 'i-salad', name: 'Salad cá hồi', description: null, priceMinor: 160000, isAvailable: true },
    ],
  },
  {
    id: 'm-tra-main',
    restaurantId: R_TRA,
    name: 'Trà sữa',
    items: [
      { id: 'i-tra-sua-tct', name: 'Trà sữa trân châu', description: 'Trân châu đường đen', priceMinor: 35000, isAvailable: true },
      { id: 'i-tra-dao', name: 'Trà đào cam sả', description: null, priceMinor: 38000, isAvailable: true },
    ],
  },
];

const now = Date.now();
const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();

export const SEED_ORDERS: MockOrder[] = [
  {
    id: 'o-seed-1',
    cartId: 'cart-seed-1',
    restaurantId: R_PHO,
    restaurantName: 'Phở Hà Nội 1979',
    customerId: C_LAN,
    customerName: 'Nguyễn Thị Lan',
    status: OrderStatus.PENDING,
    paymentMethod: PaymentMethod.COD,
    paymentUrl: null,
    deliveryAddress: '88 Hàng Bông, Hoàn Kiếm, Hà Nội',
    items: [
      { menuItemId: 'i-pho-dac-biet', name: 'Phở đặc biệt', unitMinor: 75000, quantity: 2 },
      { menuItemId: 'i-quay', name: 'Quẩy', unitMinor: 10000, quantity: 1 },
    ],
    totalMinor: 160000,
    assignedShipperId: null,
    assignedShipperName: null,
    restaurantHandoffConfirmedAt: null,
    shipperPickupConfirmedAt: null,
    createdAt: minsAgo(4),
    updatedAt: minsAgo(4),
  },
  {
    id: 'o-seed-2',
    cartId: 'cart-seed-2',
    restaurantId: R_BUN,
    restaurantName: 'Bún Chả Hương Liên',
    customerId: C_MINH,
    customerName: 'Trần Văn Minh',
    status: OrderStatus.COOKING,
    paymentMethod: PaymentMethod.COD,
    paymentUrl: null,
    deliveryAddress: '5 Tràng Tiền, Hoàn Kiếm, Hà Nội',
    items: [{ menuItemId: 'i-bun-combo', name: 'Combo Obama', unitMinor: 85000, quantity: 1 }],
    totalMinor: 85000,
    assignedShipperId: null,
    assignedShipperName: null,
    restaurantHandoffConfirmedAt: null,
    shipperPickupConfirmedAt: null,
    createdAt: minsAgo(12),
    updatedAt: minsAgo(8),
  },
  {
    id: 'o-seed-3',
    cartId: 'cart-seed-3',
    restaurantId: R_PIZZA,
    restaurantName: "Pizza 4P's",
    customerId: C_LAN,
    customerName: 'Nguyễn Thị Lan',
    status: OrderStatus.DELIVERING,
    paymentMethod: PaymentMethod.COD,
    paymentUrl: null,
    deliveryAddress: '27 Nguyễn Huệ, Quận 1, TP.HCM',
    items: [
      { menuItemId: 'i-pizza-pepperoni', name: 'Pizza Pepperoni', unitMinor: 250000, quantity: 1 },
      { menuItemId: 'i-salad', name: 'Salad cá hồi', unitMinor: 160000, quantity: 1 },
    ],
    totalMinor: 410000,
    assignedShipperId: 'seed-shipper-hung',
    assignedShipperName: 'Lê Văn Hùng',
    restaurantHandoffConfirmedAt: minsAgo(7),
    shipperPickupConfirmedAt: minsAgo(7),
    createdAt: minsAgo(35),
    updatedAt: minsAgo(6),
  },
];

export const SEED_REVIEWS: Review[] = [
  { id: 'rv-1', restaurantId: R_PHO, customerId: C_LAN, customerName: 'Nguyễn Thị Lan', rating: 5, comment: 'Nước dùng đậm đà, bò mềm. Sẽ đặt lại!', createdAt: minsAgo(2880) },
  { id: 'rv-2', restaurantId: R_PHO, customerId: C_MINH, customerName: 'Trần Văn Minh', rating: 4, comment: 'Ngon nhưng giao hơi lâu.', createdAt: minsAgo(1440) },
  { id: 'rv-3', restaurantId: R_BUN, customerId: C_LAN, customerName: 'Nguyễn Thị Lan', rating: 5, comment: 'Combo Obama đáng tiền.', createdAt: minsAgo(720) },
  { id: 'rv-4', restaurantId: R_PIZZA, customerId: C_MINH, customerName: 'Trần Văn Minh', rating: 5, comment: 'Phô mai burrata tuyệt vời.', createdAt: minsAgo(300) },
];

/** Build a fresh, isolated copy of the seed state (so resets are clean). */
export function buildSeedState(): MockState {
  return {
    restaurants: structuredClone(SEED_RESTAURANTS),
    menus: structuredClone(SEED_MENUS),
    carts: {},
    orders: structuredClone(SEED_ORDERS),
    reviews: structuredClone(SEED_REVIEWS),
    processedEventIds: new Set<string>(),
  };
}
