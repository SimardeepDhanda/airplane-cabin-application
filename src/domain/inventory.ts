import { merge, put } from './changes';
import { fail, ok, type Result } from './result';
import type { Changes, Ctx, InventoryItem, Manifest, MealOrder, OpsState } from './types';

export interface StockLevel {
  item: InventoryItem;
  loaded: number;
  adjusted: number;
  /** Units consumed: meals served plus drinks/supplies issued (reversals excluded). */
  used: number;
  /** Physically remaining in the galley. */
  onHand: number;
  /** Units held by unserved orders (including special-meal preorders). */
  reserved: number;
  /** On hand and not held: what ordinary ordering or issuing can still use. */
  available: number;
  status: 'ok' | 'low' | 'out';
}

/** Derives all stock figures from records. Nothing is stored as a running counter. */
export function stockLevel(state: OpsState, itemId: string): StockLevel {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`Unknown item ${itemId}`);
  const adjusted = state.adjustments.filter((a) => a.itemId === itemId).reduce((s, a) => s + a.delta, 0);
  const used = state.usages.filter((u) => u.itemId === itemId && !u.reversedAt).reduce((s, u) => s + u.qty, 0);
  const reserved = state.orders.filter((o) => o.itemId === itemId && o.status === 'ordered').length;
  const onHand = item.initialQty + adjusted - used;
  const available = onHand - reserved;
  const status = available <= 0 ? 'out' : available <= item.lowThreshold ? 'low' : 'ok';
  return { item, loaded: item.initialQty, adjusted, used, onHand, reserved, available, status };
}

export function allStock(state: OpsState): StockLevel[] {
  return [...state.items].sort((a, b) => a.sort - b.sort).map((i) => stockLevel(state, i.id));
}

export function orderForSeat(state: OpsState, seatId: string): MealOrder | undefined {
  return state.orders.find((o) => o.seatId === seatId);
}

function requirePassenger(manifest: Manifest, seatId: string) {
  if (!manifest.seatById.has(seatId)) return fail<never>(`Seat ${seatId} does not exist.`);
  const pax = manifest.passengerBySeat.get(seatId);
  if (!pax) return fail<never>(`Seat ${seatId} is empty.`);
  return ok(pax);
}

/** Records or changes an unserved standard meal order. The order holds one available unit. */
export function placeOrder(state: OpsState, manifest: Manifest, seatId: string, itemId: string, ctx: Ctx): Result<Changes> {
  const paxResult = requirePassenger(manifest, seatId);
  if (!paxResult.ok) return paxResult;
  const pax = paxResult.value;
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return fail('Unknown meal option.');
  if (item.category !== 'meal') {
    return fail(item.category === 'special' ? 'Special meals are reserved for preorders.' : 'Only main meals can be ordered.');
  }
  if (pax.preorderItemId) return fail(`${seatId} has a preordered special meal.`);
  const existing = orderForSeat(state, seatId);
  if (existing?.status === 'served') return fail(`Meal already served to ${seatId}.`);
  if (existing?.itemId === itemId) return fail('This meal is already ordered.');
  // Releasing the previous hold (different item) does not change this item's availability.
  if (stockLevel(state, itemId).available < 1) return fail(`${item.label} is out of stock.`);
  const order: MealOrder = {
    id: existing?.id ?? `order-${seatId}`,
    seatId,
    passengerId: pax.id,
    itemId,
    preorder: false,
    status: 'ordered',
    orderedAt: ctx.now,
  };
  return ok(put('orders', order));
}

/** Cancels an unserved ordinary order, releasing its hold. Preorders cannot be cancelled here. */
export function cancelOrder(state: OpsState, seatId: string): Result<Changes> {
  const existing = orderForSeat(state, seatId);
  if (!existing) return fail('No meal order to cancel.');
  if (existing.preorder) return fail('Preordered special meals stay reserved for the passenger.');
  if (existing.status === 'served') return fail('Served meals need a correction, not a cancellation.');
  return ok({ delete: { orders: [existing.id] } });
}

/** Marks the seat's order served: the hold becomes one consumed unit. */
export function serveMeal(state: OpsState, manifest: Manifest, seatId: string, ctx: Ctx): Result<Changes> {
  const paxResult = requirePassenger(manifest, seatId);
  if (!paxResult.ok) return paxResult;
  const order = orderForSeat(state, seatId);
  if (!order) return fail(`No meal ordered for ${seatId}.`);
  if (order.status === 'served') return fail(`Meal already served to ${seatId}.`);
  const level = stockLevel(state, order.itemId);
  if (level.onHand < 1) return fail('No units on hand for this meal.');
  return ok(
    merge(
      put('orders', { ...order, status: 'served', servedAt: ctx.now }),
      put('usages', { id: ctx.id(), itemId: order.itemId, qty: 1, kind: 'meal_served', orderId: order.id, seatId, at: ctx.now }),
    ),
  );
}

/** Deliberate correction of a mistaken "served": the unit returns to stock and is held again for the order. */
export function correctServed(state: OpsState, seatId: string, reason: string, ctx: Ctx): Result<Changes> {
  const r = reason.trim();
  if (!r) return fail('Enter a reason for the correction.');
  const order = orderForSeat(state, seatId);
  if (!order || order.status !== 'served') return fail('There is no served meal to correct.');
  const usage = state.usages.find((u) => u.orderId === order.id && u.kind === 'meal_served' && !u.reversedAt);
  if (!usage) return fail('Serving record not found.');
  const { servedAt: _servedAt, ...rest } = order;
  return ok(
    merge(
      put('orders', { ...rest, status: 'ordered' }),
      put('usages', { ...usage, reversedAt: ctx.now, reversalReason: r }),
    ),
  );
}

/** Explicit stock correction with a reason. Cannot invalidate holds or produce negative availability. */
export function adjustStock(state: OpsState, itemId: string, delta: number, reason: string, ctx: Ctx): Result<Changes> {
  if (!Number.isInteger(delta) || delta === 0) return fail('Enter a whole, non-zero quantity.');
  if (Math.abs(delta) > 500) return fail('Quantity is too large.');
  const r = reason.trim();
  if (!r) return fail('Enter a reason for the adjustment.');
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return fail('Unknown item.');
  const level = stockLevel(state, itemId);
  if (level.available + delta < 0) {
    return fail(
      level.reserved > 0
        ? `Only ${level.available} unreserved; ${level.reserved} are held for orders.`
        : `Only ${level.available} available.`,
    );
  }
  return ok(put('adjustments', { id: ctx.id(), itemId, delta, reason: r, at: ctx.now }));
}

/** Records drinks or supplies issued from stock (no per-passenger order). */
export function issueStock(state: OpsState, itemId: string, qty: number, ctx: Ctx, seatId?: string): Result<Changes> {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return fail('Unknown item.');
  if (item.category !== 'drink' && item.category !== 'supply') return fail('Meals are recorded through meal service.');
  if (!Number.isInteger(qty) || qty < 1) return fail('Enter a whole quantity of at least 1.');
  const level = stockLevel(state, itemId);
  if (qty > level.available) return fail(`Only ${level.available} ${item.label.toLowerCase()} available.`);
  return ok(put('usages', { id: ctx.id(), itemId, qty, kind: 'issued', seatId, at: ctx.now }));
}

export interface MealProgress {
  passengers: number;
  served: number;
  ordered: number;
  notOrdered: number;
  specialTotal: number;
  specialServed: number;
}

export function mealProgress(state: OpsState, manifest: Manifest): MealProgress {
  const bySeat = new Map(state.orders.map((o) => [o.seatId, o]));
  let served = 0;
  let ordered = 0;
  let notOrdered = 0;
  for (const p of manifest.passengers) {
    const o = bySeat.get(p.seatId);
    if (!o) notOrdered++;
    else if (o.status === 'served') served++;
    else ordered++;
  }
  const specials = state.orders.filter((o) => o.preorder);
  return {
    passengers: manifest.passengers.length,
    served,
    ordered,
    notOrdered,
    specialTotal: specials.length,
    specialServed: specials.filter((o) => o.status === 'served').length,
  };
}
