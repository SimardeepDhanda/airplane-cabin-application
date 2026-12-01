import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { applyChanges } from '../domain/changes';
import { adjustStock, issueStock, serveMeal, stockLevel } from '../domain/inventory';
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
    const r = adjustStock(s, 'drink-water', -4, 'Damaged pack', ctx());
    if (!r.ok) throw new Error(r.error);
    await a.commit(r.value);
    a.db.close();

    const b = new Repository(new AeroCabinDB(name));
    expect(await b.init()).toBe(false);
    const reloaded = await b.load();
    expect(reloaded.adjustments).toHaveLength(1);
    expect(reloaded.orders.length).toBe(s.orders.length);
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
    s = { ...s, flight: { ...s.flight, phase: 'in_flight' } };
    await repo.commit({ put: { flight: [s.flight] } });
    for (const step of [
      (st: typeof s) => issueStock(st, 'meal-pasta', 7, ctx()),
      (st: typeof s) => serveMeal(st, manifest, '2A', ctx()),
    ]) {
      const r = step(s);
      if (!r.ok) throw new Error(r.error);
      await repo.commit(r.value);
      s = applyChanges(s, r.value);
    }
    const reloaded = await repo.load();
    expect(stockLevel(reloaded, 'meal-pasta')).toEqual(stockLevel(s, 'meal-pasta'));
    expect(stockLevel(reloaded, 'sp-vgml')).toEqual(stockLevel(s, 'sp-vgml'));
    expect(reloaded.usages).toHaveLength(2);
    expect(reloaded.orders.find((o) => o.seatId === '2A')!.status).toBe('served');
  });

  it('commits atomically: a failing write leaves nothing behind', async () => {
    const repo = newRepo();
    await repo.init();
    const s = await repo.load();
    const r = createRequest({ ...s, flight: { ...s.flight, phase: 'boarding' } }, manifest, { seatId: plainSeat(s), type: 'water' }, ctx());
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
    const r = adjustStock(s, 'drink-water', -2, 'Damaged', ctx());
    if (!r.ok) throw new Error(r.error);
    await repo.commit(r.value);
    await repo.reset('2026-12-02T00:00:00.000Z');
    const after = await repo.load();
    const seed = createSeedState('2026-12-02T00:00:00.000Z');
    expect(after.adjustments).toHaveLength(0);
    expect(after.requests).toEqual(seed.requests);
    expect(after.orders.length).toBe(seed.orders.length);
    expect(await repo.getTheme()).toBe('dark');
  });
});

describe('schema migration', () => {
  it('v1 main-meal orders become galley counts without changing stock', async () => {
    const name = 'migrate-db';
    const v1 = new Dexie(name);
    v1.version(1).stores({
      flight: 'id', items: 'id', orders: 'id, seatId, itemId', usages: 'id, itemId, orderId',
      adjustments: 'id, itemId', requests: 'id, seatId, status', checks: 'id', logs: 'id, status', settings: 'key',
    });
    const seed = createSeedState('2026-12-01T00:00:00.000Z');
    await v1.open();
    await v1.table('flight').put(seed.flight);
    await v1.table('items').bulkPut(seed.items);
    await v1.table('orders').bulkPut([
      ...seed.orders,
      { id: 'order-3K', seatId: '3K', passengerId: 'x', itemId: 'meal-chicken', preorder: false, status: 'served', orderedAt: 't', servedAt: 't' },
      { id: 'order-7D', seatId: '7D', passengerId: 'y', itemId: 'meal-pasta', preorder: false, status: 'ordered', orderedAt: 't' },
    ]);
    await v1.table('usages').put({ id: 'u1', itemId: 'meal-chicken', qty: 1, kind: 'meal_served', orderId: 'order-3K', seatId: '3K', at: 't' });
    v1.close();

    const repo = new Repository(new AeroCabinDB(name));
    repos.push(repo);
    expect(await repo.init()).toBe(false);
    const s = await repo.load();
    expect(s.orders.every((o) => o.preorder)).toBe(true);
    expect(s.orders).toHaveLength(seed.orders.length);
    const chicken = stockLevel(s, 'meal-chicken');
    expect(chicken.used).toBe(1);
    expect(chicken.reserved).toBe(0);
    expect(stockLevel(s, 'meal-pasta').reserved).toBe(0);
    expect(s.usages[0]).toMatchObject({ id: 'u1', kind: 'issued' });
    expect(s.usages[0].orderId).toBeUndefined();
  });
});
