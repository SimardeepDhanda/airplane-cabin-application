import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { applyChanges } from '../domain/changes';
import { placeOrder, serveMeal, stockLevel } from '../domain/inventory';
import { createRequest } from '../domain/requests';
import { AeroCabinDB } from '../data/db';
import { Repository } from '../data/repository';
import { createSeedState } from '../data/seed';
import { ctx, manifest, plainSeat } from './helpers';

let n = 0;
const repos: Repository[] = [];
function newRepo(name = `test-db-${++n}`) {
  const repo = new Repository(new AeroCabinDB(name));
  repos.push(repo);
  return repo;
}

afterEach(async () => {
  for (const r of repos.splice(0)) await r.db.delete();
});

describe('repository', () => {
  it('seeds once and does not reseed on reopen', async () => {
    const name = 'reopen-db';
    const a = newRepo(name);
    expect(await a.init('2026-12-01T00:00:00.000Z')).toBe(true);
    const s = await a.load();
    const seat = plainSeat(s);
    const r = placeOrder(s, manifest, seat, 'meal-chicken', ctx());
    if (!r.ok) throw new Error(r.error);
    await a.commit(r.value);
    a.db.close();

    const b = new Repository(new AeroCabinDB(name));
    expect(await b.init()).toBe(false);
    const reloaded = await b.load();
    expect(reloaded.orders.find((o) => o.seatId === seat)?.itemId).toBe('meal-chicken');
    expect(reloaded.flight.seededAt).toBe('2026-12-01T00:00:00.000Z');
    b.db.close();
  });

  it('round-trips the seed state', async () => {
    const repo = newRepo();
    await repo.init('2026-12-01T00:00:00.000Z');
    const loaded = await repo.load();
    const seed = createSeedState('2026-12-01T00:00:00.000Z');
    expect(loaded.flight).toEqual(seed.flight);
    expect(loaded.items.length).toBe(seed.items.length);
    expect(loaded.orders.length).toBe(seed.orders.length);
  });

  it('persists stock and order state across reload', async () => {
    const repo = newRepo();
    await repo.init();
    let s = await repo.load();
    const seat = plainSeat(s);
    for (const step of [
      (st: typeof s) => placeOrder(st, manifest, seat, 'meal-pasta', ctx()),
      (st: typeof s) => serveMeal(st, manifest, seat, ctx()),
    ]) {
      const r = step(s);
      if (!r.ok) throw new Error(r.error);
      await repo.commit(r.value);
      s = applyChanges(s, r.value);
    }
    const reloaded = await repo.load();
    expect(stockLevel(reloaded, 'meal-pasta')).toEqual(stockLevel(s, 'meal-pasta'));
    expect(reloaded.usages).toHaveLength(1);
  });

  it('commits atomically: a failing write leaves nothing behind', async () => {
    const repo = newRepo();
    await repo.init();
    const s = await repo.load();
    const r = createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx());
    if (!r.ok) throw new Error(r.error);
    const bad = { ...r.value, put: { ...r.value.put, orders: [{ nope: true } as never] } };
    await expect(repo.commit(bad)).rejects.toThrow();
    expect((await repo.load()).requests.length).toBe(s.requests.length);
  });

  it('reset restores the original scenario and keeps the theme', async () => {
    const repo = newRepo();
    await repo.init('2026-12-01T00:00:00.000Z');
    await repo.setTheme('dark');
    const s = await repo.load();
    const r = createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx());
    if (!r.ok) throw new Error(r.error);
    await repo.commit(r.value);
    await repo.reset('2026-12-02T00:00:00.000Z');
    const after = await repo.load();
    const seed = createSeedState('2026-12-02T00:00:00.000Z');
    expect(after.requests.map((x) => x.id).sort()).toEqual(seed.requests.map((x) => x.id).sort());
    expect(after.orders.length).toBe(seed.orders.length);
    expect(await repo.getTheme()).toBe('dark');
  });
});
