// =============================================================================
// Load-test dataset generator (Phase 2).
//
// PURPOSE
// The four backing databases (restaurant_db, order_db, chat_db, user_profile_db)
// are SEPARATE and are seeded by SEPARATE per-service scripts running INSIDE each
// service container (so each uses its own generated @prisma/client and the host
// shared client is never clobbered). Those scripts can't share runtime state, so
// cross-DB consistency (the same orderId / customerId / restaurantId / menuItemId
// appearing in every DB) is achieved by making EVERY value DETERMINISTIC:
//
//   - IDs are UUIDv5 hashes of a stable name → same input, same UUID, in every
//     process. UUIDv5 is RFC-4122 valid, so the generated restaurant/menu-item
//     ids also pass cart-service's @IsUUID() when a VU adds a seeded item to cart.
//   - Every "random" choice comes from a seeded PRNG keyed by a stable string, so
//     re-running reproduces the identical dataset (idempotent re-seed).
//   - Timestamps are anchored to a FIXED epoch (no Date.now()), so re-seeding does
//     not shift the data forward in time.
//
// This module is plain CommonJS and imports only node:crypto, so it loads in every
// service container via a relative require with no dependency edge or build step.
// It is required by the per-service seed-loadtest.js scripts, NOT by service code.
//
// See PLAN.md "Phase 2" and CONTEXT.md "Observability And Load Testing".
// =============================================================================

const crypto = require('node:crypto');

// ---------------------------------------------------------------------------
// Tunable shape (locked 2026-06-26: "Proposed" + "Mirror lifecycle").
// ---------------------------------------------------------------------------
const CONFIG = {
  restaurantCount: 150, // generated restaurants (the 4 fixed demo ones are untouched)
  itemsPerRestaurantMin: 5,
  itemsPerRestaurantMax: 8, // → ~150 * 6.5 ≈ ~975 generated menu items
  customerCount: 500, // VU identities lt-cust-00001 .. lt-cust-00500
  heavyHistoryCustomers: 20, // first N customers get a big order history (pagination surface)
  heavyHistoryExtraMin: 20, // extra orders on top of their 1 base order → 21..50 total
  heavyHistoryExtraMax: 49,
  shipperPoolSize: 8, // synthetic shipper roster lt-ship-01 .. lt-ship-08
  historyWindowDays: 30, // orders are spread across the 30 days before the anchor
};

// Fixed wall-clock anchor: "now" for the seeded data. Deterministic on purpose.
const ANCHOR_MS = Date.parse('2026-06-26T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// Identity-prefix conventions. The per-service seeders DELETE rows by these
// prefixes before re-inserting, so re-seeding is idempotent and never touches the
// committed demo data (whose ids are real UUIDs / Keycloak subs).
const CUSTOMER_PREFIX = 'lt-cust-';
const SHIPPER_PREFIX = 'lt-ship-';

// Stable UUIDv5 namespaces (themselves fixed random UUIDs). One per entity family.
const NS = {
  restaurant: 'b2d7c3a0-0000-4000-8000-000000000001',
  menu: 'b2d7c3a0-0000-4000-8000-000000000002',
  item: 'b2d7c3a0-0000-4000-8000-000000000003',
  order: 'b2d7c3a0-0000-4000-8000-000000000004',
  cart: 'b2d7c3a0-0000-4000-8000-000000000005',
  orderItem: 'b2d7c3a0-0000-4000-8000-000000000006',
  conversation: 'b2d7c3a0-0000-4000-8000-000000000007',
  message: 'b2d7c3a0-0000-4000-8000-000000000008',
};

// ---------------------------------------------------------------------------
// Deterministic primitives.
// ---------------------------------------------------------------------------

/** RFC-4122 UUIDv5 (SHA-1 of namespace bytes + name). Valid for @IsUUID(). */
function uuidv5(namespaceUuid, name) {
  const nsBytes = Buffer.from(namespaceUuid.replace(/-/g, ''), 'hex');
  const hash = crypto.createHash('sha1');
  hash.update(nsBytes);
  hash.update(Buffer.from(name, 'utf8'));
  const bytes = hash.digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
  const hex = Buffer.from(bytes).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Hash a string to a 32-bit seed (xmur3). */
function seedFrom(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/** Deterministic PRNG keyed by a stable string. Returns () => float in [0,1). */
function rngFor(key) {
  const seed = seedFrom(key)();
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const intBetween = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pad5 = (n) => String(n).padStart(5, '0');
const pad2 = (n) => String(n).padStart(2, '0');

function customerId(n) {
  return `${CUSTOMER_PREFIX}${pad5(n)}`;
}
function shipperId(n) {
  return `${SHIPPER_PREFIX}${pad2(n)}`;
}

// ---------------------------------------------------------------------------
// Word pools (Vietnamese, ASCII-safe enough for seed data).
// ---------------------------------------------------------------------------
const CUISINES = [
  'Quan Pho', 'Bun Bo', 'Com Tam', 'Banh Mi', 'Hu Tieu', 'Mi Quang', 'Bun Cha',
  'Lau Nuong', 'Hai San', 'Chay Tinh Tam', 'Pizza', 'Sushi', 'Ga Ran', 'Tra Sua',
  'Ca Phe', 'Banh Xeo', 'Nem Nuong', 'Chao Long', 'Xoi Man', 'Bo Kho',
];
const PLACES = [
  'Ha Noi', 'Sai Gon', 'Da Nang', 'Hue', 'Hoi An', 'Hai Phong', 'Can Tho',
  'Nha Trang', 'Da Lat', 'Vung Tau', 'Quy Nhon', 'Phan Thiet',
];
const STREETS = [
  'Le Loi', 'Tran Hung Dao', 'Nguyen Hue', 'Hai Ba Trung', 'Ly Thuong Kiet',
  'Pham Ngu Lao', 'Cach Mang Thang Tam', 'Vo Van Tan', 'Dien Bien Phu', 'Bach Dang',
];
const DISH_NAMES = [
  'Dac biet', 'Truyen thong', 'Thap cam', 'Bo tai', 'Bo chin', 'Ga ta', 'Suon nuong',
  'Tom rim', 'Chay nam', 'Hai san', 'Pho mai', 'Cay Han Quoc', 'Sot trung muoi',
  'Nuong mat ong', 'Chien gion', 'Kho tieu', 'Xao sa ot', 'Hap xi dau',
];
const DRINKS = ['Tra da', 'Tra quat', 'Sua dau nanh', 'Nuoc sam', 'Ca phe sua', 'Soda chanh'];
const CHAT_LINES_CUSTOMER = [
  'Ban oi minh dang doi nhe',
  'Cho minh them tuong ot voi',
  'Den chua ban oi?',
  'Cam on shipper nhieu',
  'Dia chi dung roi do ban',
];
const CHAT_LINES_SHIPPER = [
  'Minh dang tren duong toi',
  'Khoang 10 phut nua toi noi',
  'Minh da lay don tu quan',
  'Ban xuong nhan giup minh nhe',
  'Da giao xong, cam on ban',
];
const CHAT_LINES_RESTAURANT = [
  'Don dang duoc chuan bi',
  'Mon se xong trong 5 phut',
  'Da ban giao cho tai xe',
  'Cam on tai xe nhe',
];

// ---------------------------------------------------------------------------
// Catalog: 150 generated restaurants, each with one menu and 5-8 items.
// ---------------------------------------------------------------------------
function buildRestaurants() {
  const restaurants = [];
  for (let r = 1; r <= CONFIG.restaurantCount; r++) {
    const rng = rngFor(`restaurant:${r}`);
    const id = uuidv5(NS.restaurant, `restaurant:${r}`);
    const cuisine = pick(rng, CUISINES);
    const place = pick(rng, PLACES);
    const name = `[LT] ${cuisine} ${place} ${pad2(r)}`;
    const address = `${intBetween(rng, 1, 250)} ${pick(rng, STREETS)}, ${place}`;
    const phone = `09${intBetween(rng, 10000000, 99999999)}`;
    const menuId = uuidv5(NS.menu, `menu:${r}`);

    const itemCount = intBetween(rng, CONFIG.itemsPerRestaurantMin, CONFIG.itemsPerRestaurantMax);
    const items = [];
    for (let k = 1; k <= itemCount; k++) {
      const irng = rngFor(`item:${r}:${k}`);
      const isDrink = k > itemCount - 2; // last 1-2 items are drinks
      const itemName = isDrink
        ? pick(irng, DRINKS)
        : `${cuisine} ${pick(irng, DISH_NAMES)}`;
      // Price in minor units (VND), rounded to 1000.
      const priceMinor = isDrink
        ? intBetween(irng, 12, 35) * 1000
        : intBetween(irng, 35, 220) * 1000;
      items.push({
        id: uuidv5(NS.item, `item:${r}:${k}`),
        name: itemName,
        description: `${itemName} - ${name}`,
        priceMinor,
      });
    }

    restaurants.push({ id, name, address, phone, menu: { id: menuId, name: 'Thuc don' }, items });
  }
  return restaurants;
}

// ---------------------------------------------------------------------------
// Customers: 500 VU identities, each with a profile.
// ---------------------------------------------------------------------------
function buildCustomers() {
  const customers = [];
  for (let n = 1; n <= CONFIG.customerCount; n++) {
    const rng = rngFor(`customer:${n}`);
    const id = customerId(n);
    customers.push({
      userId: id,
      email: `${id}@loadtest.local`,
      displayName: `Khach hang ${pad5(n)}`,
      phone: `09${intBetween(rng, 10000000, 99999999)}`,
      defaultAddress: `${intBetween(rng, 1, 250)} ${pick(rng, STREETS)}, ${pick(rng, PLACES)}`,
      roles: ['customer'],
    });
  }
  return customers;
}

// ---------------------------------------------------------------------------
// Orders: ~1180 orders. Every customer gets >=1; the first 20 customers get a
// large history (21-50 orders) to exercise the GET /orders pagination fix.
// Status distribution drives shipper assignment, handoff timestamps,
// completed/cancelled timestamps, and which orders get chat conversations.
// ---------------------------------------------------------------------------
function customerOrderCounts() {
  // Returns an array: counts[n] = number of orders for customer n (1-based).
  const counts = new Array(CONFIG.customerCount + 1).fill(1); // base: 1 each
  for (let n = 1; n <= CONFIG.heavyHistoryCustomers; n++) {
    const rng = rngFor(`heavy:${n}`);
    counts[n] += intBetween(rng, CONFIG.heavyHistoryExtraMin, CONFIG.heavyHistoryExtraMax);
  }
  return counts;
}

function statusFor(rng) {
  const roll = rng();
  if (roll < 0.5) return 'COMPLETED';
  if (roll < 0.62) return 'DELIVERING';
  if (roll < 0.74) return 'COOKING';
  if (roll < 0.84) return 'PENDING';
  return 'CANCELLED';
}

function versionFor(status, assigned) {
  if (status === 'COMPLETED') return assigned ? 5 : 4;
  if (status === 'DELIVERING') return 3;
  if (status === 'CANCELLED') return 2;
  if (status === 'COOKING') return assigned ? 2 : 1;
  return 0; // PENDING
}

function buildOrders() {
  const restaurants = buildRestaurants();
  const counts = customerOrderCounts();
  const orders = [];
  let globalIndex = 0;

  for (let n = 1; n <= CONFIG.customerCount; n++) {
    const custId = customerId(n);
    for (let j = 0; j < counts[n]; j++) {
      const i = globalIndex++;
      const rng = rngFor(`order:${i}`);
      const orderId = uuidv5(NS.order, `order:${i}`);
      const cartId = uuidv5(NS.cart, `cart:${i}`);

      const restaurant = pick(rng, restaurants);
      const lineCount = intBetween(rng, 1, Math.min(4, restaurant.items.length));
      const items = [];
      const usedIdx = new Set();
      for (let k = 0; k < lineCount; k++) {
        let idx = intBetween(rng, 0, restaurant.items.length - 1);
        while (usedIdx.has(idx)) idx = (idx + 1) % restaurant.items.length;
        usedIdx.add(idx);
        const item = restaurant.items[idx];
        items.push({
          id: uuidv5(NS.orderItem, `order-item:${i}:${k}`),
          menuItemId: item.id,
          name: item.name,
          unitMinor: item.priceMinor,
          quantity: intBetween(rng, 1, 3),
        });
      }
      const totalMinor = items.reduce((sum, it) => sum + it.unitMinor * it.quantity, 0);

      const status = statusFor(rng);
      const paymentMethod = rng() < 0.7 ? 'COD' : 'VNPAY';
      const assigned =
        status === 'DELIVERING' || status === 'COMPLETED' || (status === 'COOKING' && rng() < 0.5);
      const shipperNum = assigned ? intBetween(rng, 1, CONFIG.shipperPoolSize) : null;

      // Timestamps anchored to a fixed epoch, spread across the history window.
      const orderedAt = new Date(ANCHOR_MS - Math.floor(rng() * CONFIG.historyWindowDays * DAY_MS));
      const orderedMs = orderedAt.getTime();

      let restaurantHandoffConfirmedAt = null;
      let shipperPickupConfirmedAt = null;
      let completedAt = null;
      let cancelledAt = null;

      if (status === 'DELIVERING' || status === 'COMPLETED') {
        restaurantHandoffConfirmedAt = new Date(orderedMs + intBetween(rng, 8, 25) * MINUTE_MS);
        shipperPickupConfirmedAt = new Date(orderedMs + intBetween(rng, 12, 30) * MINUTE_MS);
      } else if (status === 'COOKING' && assigned) {
        // Mid-handoff: one side has confirmed, not both (still COOKING).
        if (rng() < 0.5) {
          restaurantHandoffConfirmedAt = new Date(orderedMs + intBetween(rng, 8, 25) * MINUTE_MS);
        } else {
          shipperPickupConfirmedAt = new Date(orderedMs + intBetween(rng, 12, 30) * MINUTE_MS);
        }
      }
      if (status === 'COMPLETED') {
        completedAt = new Date(orderedMs + intBetween(rng, 30, 90) * MINUTE_MS);
      } else if (status === 'CANCELLED') {
        cancelledAt = new Date(orderedMs + intBetween(rng, 5, 30) * MINUTE_MS);
      }

      orders.push({
        id: orderId,
        cartId,
        customerId: custId,
        restaurantId: restaurant.id,
        deliveryAddress: `${intBetween(rng, 1, 250)} ${pick(rng, STREETS)}, ${pick(rng, PLACES)}`,
        status,
        paymentMethod,
        paymentUrl: paymentMethod === 'VNPAY' && status === 'PENDING' ? `https://sandbox.vnpayment.vn/pay?order=${orderId}` : null,
        totalMinor,
        version: versionFor(status, assigned),
        items,
        assignedShipperId: shipperNum ? shipperId(shipperNum) : null,
        assignedShipperName: shipperNum ? `Tai xe ${pad2(shipperNum)}` : null,
        restaurantHandoffConfirmedAt,
        shipperPickupConfirmedAt,
        orderedAt,
        completedAt,
        cancelledAt,
      });
    }
  }
  return orders;
}

// ---------------------------------------------------------------------------
// Chat: every order that has an assigned shipper gets the two lifecycle
// conversations (SHIPPER_CUSTOMER + SHIPPER_RESTAURANT), mirroring delivery.assigned.
// COMPLETED/CANCELLED orders → conversations CLOSED (closedAt set), like order.closed.
// ---------------------------------------------------------------------------
function buildConversations(orders) {
  const conversations = [];
  for (const order of orders) {
    if (!order.assignedShipperId) continue;
    const closed = order.status === 'COMPLETED' || order.status === 'CANCELLED';
    const closedAt = order.completedAt || order.cancelledAt || null;
    const kinds = [
      { kind: 'SHIPPER_CUSTOMER', customerId: order.customerId, restaurantId: null },
      { kind: 'SHIPPER_RESTAURANT', customerId: null, restaurantId: order.restaurantId },
    ];
    for (const k of kinds) {
      const id = uuidv5(NS.conversation, `conv:${order.id}:${k.kind}`);
      conversations.push({
        id,
        orderId: order.id,
        kind: k.kind,
        status: closed ? 'CLOSED' : 'OPEN',
        customerId: k.customerId,
        restaurantId: k.restaurantId,
        shipperId: order.assignedShipperId,
        closedAt: closed ? closedAt : null,
        createdAt: order.restaurantHandoffConfirmedAt || order.shipperPickupConfirmedAt || order.orderedAt,
        messages: buildMessages(order, k.kind, id),
      });
    }
  }
  return conversations;
}

function buildMessages(order, kind, conversationId) {
  const rng = rngFor(`messages:${order.id}:${kind}`);
  const count = intBetween(rng, 1, 4);
  const baseMs = (order.restaurantHandoffConfirmedAt || order.orderedAt).getTime();
  const endMs = (order.completedAt || order.cancelledAt || new Date(baseMs + 40 * MINUTE_MS)).getTime();
  const span = Math.max(endMs - baseMs, count * MINUTE_MS);
  const messages = [];
  for (let m = 0; m < count; m++) {
    // Alternate the two participants of this conversation kind.
    const fromShipper = m % 2 === 1;
    let senderRole;
    let senderId;
    let senderName;
    let body;
    if (fromShipper) {
      senderRole = 'SHIPPER';
      senderId = order.assignedShipperId;
      senderName = order.assignedShipperName;
      body = pick(rngFor(`msg:${conversationId}:${m}:s`), CHAT_LINES_SHIPPER);
    } else if (kind === 'SHIPPER_CUSTOMER') {
      senderRole = 'CUSTOMER';
      senderId = order.customerId;
      senderName = `Khach ${order.customerId.slice(-5)}`;
      body = pick(rngFor(`msg:${conversationId}:${m}:c`), CHAT_LINES_CUSTOMER);
    } else {
      senderRole = 'RESTAURANT';
      senderId = order.restaurantId;
      senderName = 'Nha hang';
      body = pick(rngFor(`msg:${conversationId}:${m}:r`), CHAT_LINES_RESTAURANT);
    }
    messages.push({
      id: uuidv5(NS.message, `msg:${conversationId}:${m}`),
      conversationId,
      senderId,
      senderRole,
      senderName,
      body,
      createdAt: new Date(baseMs + Math.floor((span * (m + 1)) / (count + 1))),
    });
  }
  return messages;
}

// ---------------------------------------------------------------------------
// Snapshots: one UserOrderSnapshot per order (mirrors the order row exactly),
// as user-profile-service would have built from order.created / order.status.changed.
// ---------------------------------------------------------------------------
function buildSnapshot(order) {
  const lastEventAt = order.completedAt || order.cancelledAt || order.restaurantHandoffConfirmedAt || order.orderedAt;
  return {
    orderId: order.id,
    cartId: order.cartId,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    status: order.status,
    paymentMethod: order.paymentMethod,
    totalMinor: order.totalMinor,
    itemCount: order.items.reduce((sum, it) => sum + it.quantity, 0),
    items: order.items.map((it) => ({
      menuItemId: it.menuItemId,
      name: it.name,
      unitMinor: it.unitMinor,
      quantity: it.quantity,
    })),
    deliveryAddress: order.deliveryAddress,
    orderedAt: order.orderedAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    lastEventAt,
  };
}

module.exports = {
  CONFIG,
  CUSTOMER_PREFIX,
  SHIPPER_PREFIX,
  customerId,
  buildRestaurants,
  buildCustomers,
  buildOrders,
  buildConversations,
  buildSnapshot,
};
