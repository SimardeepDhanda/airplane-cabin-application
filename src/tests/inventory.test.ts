import { describe, expect, it } from 'vitest';
import {
  adjustStock, cancelOrder, correctServed, issueStock, mealProgress, orderForSeat, placeOrder, serveMeal, stockLevel,
} from '../domain/inventory';
import { ctx, emptySeat, freshState, manifest, must, plainSeat } from './helpers';

describe('meal orders and holds', () => {
  it('an order holds one available unit without touching on-hand stock', () => {
    let s = freshState();
    const before = stockLevel(s, 'meal-chicken');
    s = must(s, placeOrder(s, manifest, plainSeat(s), 'meal-chicken', ctx()));
    const after = stockLevel(s, 'meal-chicken');
    expect(after.onHand).toBe(before.onHand);
    expect(after.reserved).toBe(before.reserved + 1);
    expect(after.available).toBe(before.available - 1);
  });

  it('changing an unserved order releases the previous hold', () => {
    let s = freshState();
    const seat = plainSeat(s);
    const chicken0 = stockLevel(s, 'meal-chicken').available;
    const pasta0 = stockLevel(s, 'meal-pasta').available;
    s = must(s, placeOrder(s, manifest, seat, 'meal-chicken', ctx()));
    s = must(s, placeOrder(s, manifest, seat, 'meal-pasta', ctx()));
    expect(stockLevel(s, 'meal-chicken').available).toBe(chicken0);
    expect(stockLevel(s, 'meal-pasta').available).toBe(pasta0 - 1);
    expect(s.orders.filter((o) => o.seatId === seat)).toHaveLength(1);
  });

  it('cancelling an order releases its hold', () => {
    let s = freshState();
    const seat = plainSeat(s);
    const a0 = stockLevel(s, 'meal-pasta').available;
    s = must(s, placeOrder(s, manifest, seat, 'meal-pasta', ctx()));
    s = must(s, cancelOrder(s, seat));
    expect(stockLevel(s, 'meal-pasta').available).toBe(a0);
    expect(orderForSeat(s, seat)).toBeUndefined();
  });

  it('serving converts the hold into one consumed unit (no double decrement)', () => {
    let s = freshState();
    const seat = plainSeat(s);
    s = must(s, placeOrder(s, manifest, seat, 'meal-chicken', ctx()));
    const held = stockLevel(s, 'meal-chicken');
    s = must(s, serveMeal(s, manifest, seat, ctx(5)));
    const served = stockLevel(s, 'meal-chicken');
    expect(served.onHand).toBe(held.onHand - 1);
    expect(served.reserved).toBe(held.reserved - 1);
    expect(served.available).toBe(held.available);
    expect(orderForSeat(s, seat)!.status).toBe('served');
  });

  it('rejects duplicate serving', () => {
    let s = freshState();
    const seat = plainSeat(s);
    s = must(s, placeOrder(s, manifest, seat, 'meal-chicken', ctx()));
    s = must(s, serveMeal(s, manifest, seat, ctx()));
    const again = serveMeal(s, manifest, seat, ctx());
    expect(again.ok).toBe(false);
    expect(placeOrder(s, manifest, seat, 'meal-pasta', ctx()).ok).toBe(false);
  });

  it('rejects serving or ordering for empty seats and seats without orders', () => {
    const s = freshState();
    const empty = emptySeat();
    expect(serveMeal(s, manifest, empty, ctx()).ok).toBe(false);
    expect(placeOrder(s, manifest, empty, 'meal-chicken', ctx()).ok).toBe(false);
    expect(serveMeal(s, manifest, plainSeat(s), ctx()).ok).toBe(false);
    expect(serveMeal(s, manifest, '99Z', ctx()).ok).toBe(false);
  });

  it('special-meal preorders are held from the start and cannot be ordered by others', () => {
    let s = freshState();
    const vgml = stockLevel(s, 'sp-vgml');
    expect(vgml.reserved).toBe(manifest.passengers.filter((p) => p.preorderItemId === 'sp-vgml').length);
    expect(vgml.available).toBe(0);
    const result = placeOrder(s, manifest, plainSeat(s), 'sp-vgml', ctx());
    expect(result.ok).toBe(false);
    // The preorder passenger cannot switch to an ordinary meal or cancel.
    expect(placeOrder(s, manifest, '2A', 'meal-chicken', ctx()).ok).toBe(false);
    expect(cancelOrder(s, '2A').ok).toBe(false);
    // Serving the preorder consumes the reserved unit.
    s = must(s, serveMeal(s, manifest, '2A', ctx()));
    const after = stockLevel(s, 'sp-vgml');
    expect(after.onHand).toBe(vgml.onHand - 1);
    expect(after.reserved).toBe(vgml.reserved - 1);
    expect(after.available).toBe(0);
  });

  it('refuses orders once a meal has no available units', () => {
    let s = freshState();
    const level = stockLevel(s, 'meal-pasta');
    s = must(s, adjustStock(s, 'meal-pasta', -level.available, 'Damaged in transit', ctx()));
    expect(stockLevel(s, 'meal-pasta').available).toBe(0);
    const r = placeOrder(s, manifest, plainSeat(s), 'meal-pasta', ctx());
    expect(r.ok).toBe(false);
  });

  it('corrections restore consistent quantities and require a reason', () => {
    let s = freshState();
    const seat = plainSeat(s);
    s = must(s, placeOrder(s, manifest, seat, 'meal-chicken', ctx()));
    const held = stockLevel(s, 'meal-chicken');
    s = must(s, serveMeal(s, manifest, seat, ctx()));
    expect(correctServed(s, seat, '  ', ctx()).ok).toBe(false);
    s = must(s, correctServed(s, seat, 'Marked by mistake', ctx()));
    expect(stockLevel(s, 'meal-chicken')).toEqual(held);
    expect(orderForSeat(s, seat)!.status).toBe('ordered');
    expect(s.usages.find((u) => u.seatId === seat)!.reversalReason).toBe('Marked by mistake');
    // Can be served again after a correction, consuming exactly one unit.
    s = must(s, serveMeal(s, manifest, seat, ctx()));
    expect(stockLevel(s, 'meal-chicken').onHand).toBe(held.onHand - 1);
  });

  it('meal progress counts served, ordered and not ordered passengers', () => {
    let s = freshState();
    const seat = plainSeat(s);
    s = must(s, placeOrder(s, manifest, seat, 'meal-chicken', ctx()));
    s = must(s, serveMeal(s, manifest, seat, ctx()));
    const p = mealProgress(s, manifest);
    expect(p.served).toBe(1);
    expect(p.served + p.ordered + p.notOrdered).toBe(manifest.passengers.length);
  });
});

describe('stock adjustments and issuing', () => {
  it('records adjustments with a reason', () => {
    let s = freshState();
    const before = stockLevel(s, 'drink-water');
    s = must(s, adjustStock(s, 'drink-water', -6, 'Damaged pack', ctx()));
    expect(s.adjustments).toHaveLength(1);
    expect(s.adjustments[0]).toMatchObject({ itemId: 'drink-water', delta: -6, reason: 'Damaged pack' });
    expect(stockLevel(s, 'drink-water').onHand).toBe(before.onHand - 6);
  });

  it('rejects invalid quantities and missing reasons', () => {
    const s = freshState();
    expect(adjustStock(s, 'drink-water', 0, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', 1.5, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', Number.NaN, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', 2, ' ', ctx()).ok).toBe(false);
  });

  it('cannot invalidate holds or create negative availability', () => {
    const s = freshState();
    // All VGML units are held by preorders, so none can be written off.
    expect(adjustStock(s, 'sp-vgml', -1, 'Damaged', ctx()).ok).toBe(false);
    const chicken = stockLevel(s, 'meal-chicken');
    expect(adjustStock(s, 'meal-chicken', -(chicken.available + 1), 'Recount', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'meal-chicken', -chicken.available, 'Recount', ctx()).ok).toBe(true);
  });

  it('issues drinks and supplies against available stock only', () => {
    let s = freshState();
    s = must(s, issueStock(s, 'supply-blanket', 3, ctx()));
    expect(stockLevel(s, 'supply-blanket').used).toBe(3);
    expect(issueStock(s, 'supply-blanket', 0, ctx()).ok).toBe(false);
    expect(issueStock(s, 'supply-blanket', 10_000, ctx()).ok).toBe(false);
    expect(issueStock(s, 'meal-chicken', 1, ctx()).ok).toBe(false);
  });
});
