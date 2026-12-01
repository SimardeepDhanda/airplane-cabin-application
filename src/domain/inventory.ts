import { merge, put } from './changes';
import { requirePhase } from './flight';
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

/**
 * Marks a preordered special meal served: the hold becomes one consumed unit.
 * Main meals are not tracked per passenger; they are recorded as galley counts with issueStock.
 */
export function serveMeal(state: OpsState, manifest: Manifest, seatId: string, ctx: Ctx): Result<Changes> {
  const paxResult = requirePassenger(manifest, seatId);
  if (!paxResult.ok) return paxResult;
  const phaseCheck = requirePhase(state, 'meals');
  if (!phaseCheck.ok) return phaseCheck;
  const order = orderForSeat(state, seatId);
  if (!order) return fail(`${seatId} has no special meal. Main meals are counted from the galley.`);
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

/** Records main meals, drinks or supplies handed out from the galley as a count (no per-passenger record). */
export function issueStock(state: OpsState, itemId: string, qty: number, ctx: Ctx, seatId?: string): Result<Changes> {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return fail('Unknown item.');
  if (item.category === 'special') return fail('Special meals are served to their preorder passenger from the seat.');
  const phaseCheck = requirePhase(state, item.category === 'meal' ? 'meals' : 'service');
  if (!phaseCheck.ok) return phaseCheck;
  if (!Number.isInteger(qty) || qty < 1) return fail('Enter a whole quantity of at least 1.');
  const level = stockLevel(state, itemId);
  if (qty > level.available) return fail(`Only ${level.available} ${item.label.toLowerCase()} available.`);
  return ok(put('usages', { id: ctx.id(), itemId, qty, kind: 'issued', seatId, at: ctx.now }));
}

export interface MealProgress {
  /** Main meals recorded as served from the galley (count only). */
  mainsServed: number;
  specialTotal: number;
  specialServed: number;
}

export function mealProgress(state: OpsState): MealProgress {
  const mainIds = new Set(state.items.filter((i) => i.category === 'meal').map((i) => i.id));
  const mainsServed = state.usages
    .filter((u) => mainIds.has(u.itemId) && !u.reversedAt)
    .reduce((sum, u) => sum + u.qty, 0);
  const specials = state.orders.filter((o) => o.preorder);
  return {
    mainsServed,
    specialTotal: specials.length,
    specialServed: specials.filter((o) => o.status === 'served').length,
  };
}

/** Undoes a mistaken galley count (main meals, drinks or supplies). The units return to stock. */
export function undoIssue(state: OpsState, usageId: string, reason: string, ctx: Ctx): Result<Changes> {
  const usage = state.usages.find((u) => u.id === usageId);
  if (!usage || usage.kind !== 'issued') return fail('Entry not found.');
  if (usage.reversedAt) return fail('This entry was already undone.');
  const r = reason.trim();
  if (!r) return fail('Enter a reason.');
  return ok(put('usages', { ...usage, reversedAt: ctx.now, reversalReason: r }));
}
