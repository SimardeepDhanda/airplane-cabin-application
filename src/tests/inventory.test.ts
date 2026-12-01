import { describe, expect, it } from 'vitest';
import {
  adjustStock, correctServed, issueStock, mealProgress, orderForSeat, serveMeal, stockLevel, undoIssue,
} from '../domain/inventory';
import { ctx, emptySeat, manifest, must, plainSeat, stateIn } from './helpers';

describe('special meals (per passenger)', () => {
  it('only preorders are tracked per seat', () => {
    const s = stateIn('preflight');
    expect(s.orders.every((o) => o.preorder)).toBe(true);
    expect(s.orders).toHaveLength(manifest.passengers.filter((p) => p.preorderItemId).length);
  });

  it('preorders are held from the start and leave nothing available to others', () => {
    const s = stateIn('preflight');
    const vgml = stockLevel(s, 'sp-vgml');
    expect(vgml.reserved).toBe(manifest.passengers.filter((p) => p.preorderItemId === 'sp-vgml').length);
    expect(vgml.available).toBe(0);
    expect(issueStock(s, 'sp-vgml', 1, ctx()).ok).toBe(false);
  });

  it('serving converts the hold into one consumed unit (no double decrement)', () => {
    let s = stateIn('in_flight');
    const before = stockLevel(s, 'sp-vgml');
    s = must(s, serveMeal(s, manifest, '2A', ctx()));
    const after = stockLevel(s, 'sp-vgml');
    expect(after.onHand).toBe(before.onHand - 1);
    expect(after.reserved).toBe(before.reserved - 1);
    expect(after.available).toBe(before.available);
    expect(orderForSeat(s, '2A')!.status).toBe('served');
  });

  it('rejects duplicate serving, empty seats and passengers without a special meal', () => {
    let s = stateIn('in_flight');
    s = must(s, serveMeal(s, manifest, '2A', ctx()));
    expect(serveMeal(s, manifest, '2A', ctx()).ok).toBe(false);
    expect(serveMeal(s, manifest, emptySeat(), ctx()).ok).toBe(false);
    expect(serveMeal(s, manifest, plainSeat(s), ctx()).ok).toBe(false);
    expect(serveMeal(s, manifest, '99Z', ctx()).ok).toBe(false);
  });

  it('cannot serve before the flight is in the air', () => {
    for (const phase of ['preflight', 'boarding'] as const) {
      const r = serveMeal(stateIn(phase), manifest, '2A', ctx());
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/in the air/);
    }
    expect(serveMeal(stateIn('post_flight'), manifest, '2A', ctx()).ok).toBe(false);
  });

  it('corrections restore consistent quantities and require a reason', () => {
    let s = stateIn('in_flight');
    const held = stockLevel(s, 'sp-hnml');
    s = must(s, serveMeal(s, manifest, '22D', ctx()));
    expect(correctServed(s, '22D', '  ', ctx()).ok).toBe(false);
    s = must(s, correctServed(s, '22D', 'Marked by mistake', ctx()));
    expect(stockLevel(s, 'sp-hnml')).toEqual(held);
    expect(orderForSeat(s, '22D')!.status).toBe('ordered');
    s = must(s, serveMeal(s, manifest, '22D', ctx()));
    expect(stockLevel(s, 'sp-hnml').onHand).toBe(held.onHand - 1);
  });
});

describe('main meals, drinks and supplies (galley counts)', () => {
  it('records main meals served as a count', () => {
    let s = stateIn('in_flight');
    const before = stockLevel(s, 'meal-chicken');
    s = must(s, issueStock(s, 'meal-chicken', 24, ctx()));
    s = must(s, issueStock(s, 'meal-pasta', 10, ctx()));
    expect(stockLevel(s, 'meal-chicken').onHand).toBe(before.onHand - 24);
    expect(mealProgress(s).mainsServed).toBe(34);
  });

  it('opens drinks and supplies at boarding and meals only in flight', () => {
    expect(issueStock(stateIn('preflight'), 'supply-blanket', 1, ctx()).ok).toBe(false);
    expect(issueStock(stateIn('boarding'), 'supply-blanket', 1, ctx()).ok).toBe(true);
    expect(issueStock(stateIn('boarding'), 'meal-chicken', 1, ctx()).ok).toBe(false);
    expect(issueStock(stateIn('in_flight'), 'meal-chicken', 1, ctx()).ok).toBe(true);
  });

  it('rejects invalid quantities and quantities above availability', () => {
    const s = stateIn('in_flight');
    expect(issueStock(s, 'supply-blanket', 0, ctx()).ok).toBe(false);
    expect(issueStock(s, 'supply-blanket', 1.5, ctx()).ok).toBe(false);
    expect(issueStock(s, 'supply-blanket', 10_000, ctx()).ok).toBe(false);
    expect(issueStock(s, 'meal-chicken', stockLevel(s, 'meal-chicken').available + 1, ctx()).ok).toBe(false);
  });

  it('a mistaken count can be undone once, with a reason', () => {
    let s = stateIn('in_flight');
    const before = stockLevel(s, 'meal-pasta');
    s = must(s, issueStock(s, 'meal-pasta', 5, ctx()));
    const id = s.usages.at(-1)!.id;
    expect(undoIssue(s, id, '', ctx()).ok).toBe(false);
    s = must(s, undoIssue(s, id, 'Recorded by mistake', ctx()));
    expect(stockLevel(s, 'meal-pasta')).toEqual(before);
    expect(mealProgress(s).mainsServed).toBe(0);
    expect(undoIssue(s, id, 'again', ctx()).ok).toBe(false);
  });
});

describe('stock adjustments', () => {
  it('records adjustments with a reason in any open phase', () => {
    let s = stateIn('preflight');
    const before = stockLevel(s, 'drink-water');
    s = must(s, adjustStock(s, 'drink-water', -6, 'Damaged pack', ctx()));
    expect(s.adjustments[0]).toMatchObject({ itemId: 'drink-water', delta: -6, reason: 'Damaged pack' });
    expect(stockLevel(s, 'drink-water').onHand).toBe(before.onHand - 6);
  });

  it('rejects invalid quantities and missing reasons', () => {
    const s = stateIn('preflight');
    expect(adjustStock(s, 'drink-water', 0, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', 1.5, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', Number.NaN, 'x', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'drink-water', 2, ' ', ctx()).ok).toBe(false);
  });

  it('cannot invalidate holds or create negative availability', () => {
    const s = stateIn('preflight');
    expect(adjustStock(s, 'sp-vgml', -1, 'Damaged', ctx()).ok).toBe(false);
    const chicken = stockLevel(s, 'meal-chicken');
    expect(adjustStock(s, 'meal-chicken', -(chicken.available + 1), 'Recount', ctx()).ok).toBe(false);
    expect(adjustStock(s, 'meal-chicken', -chicken.available, 'Recount', ctx()).ok).toBe(true);
  });
});
