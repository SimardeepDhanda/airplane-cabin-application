import type { Changes, OpsState, TableName } from '../domain/types';
import { AeroCabinDB } from './db';
import { createSeedState } from './seed';

const OPS_TABLES: TableName[] = ['flight', 'items', 'orders', 'usages', 'adjustments', 'requests', 'checks', 'logs'];

export type Theme = 'light' | 'dark';

/** Local data access. All writes for one user action happen in a single IndexedDB transaction. */
export class Repository {
  readonly db: AeroCabinDB;

  constructor(db = new AeroCabinDB()) {
    this.db = db;
  }

  private tables() {
    return OPS_TABLES.map((t) => this.db.table(t));
  }

  /** Opens the database and seeds the demo flight only if no flight exists yet. Returns true if seeded. */
  async init(now = new Date().toISOString()): Promise<boolean> {
    await this.db.open();
    return this.db.transaction('rw', [...this.tables(), this.db.settings], async () => {
      const existing = await this.db.flight.count();
      if (existing > 0) return false;
      await this.writeSeed(now);
      return true;
    });
  }

  private async writeSeed(now: string) {
    const seed = createSeedState(now);
    await this.db.flight.put(seed.flight);
    await this.db.items.bulkPut(seed.items);
    await this.db.orders.bulkPut(seed.orders);
    await this.db.usages.bulkPut(seed.usages);
    await this.db.adjustments.bulkPut(seed.adjustments);
    await this.db.requests.bulkPut(seed.requests);
    await this.db.checks.bulkPut(seed.checks);
    await this.db.logs.bulkPut(seed.logs);
  }

  async load(): Promise<OpsState> {
    return this.db.transaction('r', this.tables(), async () => {
      const [flights, items, orders, usages, adjustments, requests, checks, logs] = await Promise.all([
        this.db.flight.toArray(),
        this.db.items.toArray(),
        this.db.orders.toArray(),
        this.db.usages.toArray(),
        this.db.adjustments.toArray(),
        this.db.requests.toArray(),
        this.db.checks.toArray(),
        this.db.logs.toArray(),
      ]);
      if (!flights.length) throw new Error('Demo flight not found in local storage.');
      return { flight: flights[0], items, orders, usages, adjustments, requests, checks, logs };
    });
  }

  /** Commits a change set atomically: either every write succeeds or none does. */
  async commit(changes: Changes): Promise<void> {
    await this.db.transaction('rw', this.tables(), async () => {
      for (const [table, ids] of Object.entries(changes.delete ?? {})) {
        if (ids?.length) await this.db.table(table).bulkDelete(ids);
      }
      for (const [table, rows] of Object.entries(changes.put ?? {})) {
        if (rows?.length) await this.db.table(table).bulkPut(rows as object[]);
      }
    });
  }

  /** Demo reset: clears operational records and restores the original scenario. Theme is kept. */
  async reset(now = new Date().toISOString()): Promise<void> {
    await this.db.transaction('rw', this.tables(), async () => {
      for (const t of this.tables()) await t.clear();
      await this.writeSeed(now);
    });
  }

  async getTheme(): Promise<Theme | null> {
    const row = await this.db.settings.get('theme');
    return row?.value === 'dark' || row?.value === 'light' ? row.value : null;
  }

  async setTheme(theme: Theme): Promise<void> {
    await this.db.settings.put({ key: 'theme', value: theme });
  }
}
