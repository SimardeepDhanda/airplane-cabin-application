import { describe, expect, it } from 'vitest';
import { buildManifest, createSeedState } from '../data/seed';
import { CABIN_SECTIONS } from '../domain/layout';

describe('manifest', () => {
  const m = buildManifest();

  it('generates the seat count from the layout', () => {
    const expected = CABIN_SECTIONS.reduce(
      (sum, s) => sum + (s.lastRow - s.firstRow + 1) * s.blocks.flat().length,
      0,
    );
    expect(m.seats.length).toBe(expected);
    expect(m.seats.length).toBeGreaterThanOrEqual(250);
    expect(m.seats.length).toBeLessThanOrEqual(290);
  });

  it('has unique seat labels', () => {
    expect(new Set(m.seats.map((s) => s.id)).size).toBe(m.seats.length);
  });

  it('occupied and empty counts agree with the layout', () => {
    const occupied = m.seats.filter((s) => m.passengerBySeat.has(s.id)).length;
    const empty = m.seats.length - occupied;
    expect(occupied).toBe(m.passengers.length);
    expect(empty).toBeGreaterThan(0);
    expect(empty).toBeLessThan(m.seats.length * 0.15);
  });

  it('assigns each passenger to exactly one existing seat', () => {
    const seatIds = m.passengers.map((p) => p.seatId);
    expect(new Set(seatIds).size).toBe(seatIds.length);
    for (const id of seatIds) expect(m.seatById.has(id)).toBe(true);
    expect(new Set(m.passengers.map((p) => p.id)).size).toBe(m.passengers.length);
    expect(new Set(m.passengers.map((p) => p.name)).size).toBe(m.passengers.length);
  });

  it('stays stable across releases (stored records refer to these seats)', () => {
    expect(m.passengers).toHaveLength(260);
    expect(m.passengerBySeat.get('2A')!.name).toBe('Kofi Tanaka');
    expect(m.passengerBySeat.get('31C')!.name).toBe('Ximena Zhang');
    expect(m.passengerBySeat.get('22D')!.preorderItemId).toBe('sp-hnml');
  });

  it('is deterministic', () => {
    const again = buildManifest();
    expect(again.passengers).toEqual(m.passengers);
  });

  it('loads enough special meals for every preorder and enough main meals for everyone else', () => {
    const seed = createSeedState('2026-12-01T00:00:00.000Z');
    for (const item of seed.items.filter((i) => i.category === 'special')) {
      const preorders = m.passengers.filter((p) => p.preorderItemId === item.id).length;
      expect(preorders).toBeGreaterThan(0);
      expect(item.initialQty).toBeGreaterThanOrEqual(preorders);
    }
    const standard = m.passengers.filter((p) => !p.preorderItemId).length;
    const mains = seed.items.filter((i) => i.category === 'meal').reduce((s, i) => s + i.initialQty, 0);
    expect(mains).toBeGreaterThanOrEqual(standard);
  });
});
