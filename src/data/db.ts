import Dexie, { type EntityTable } from 'dexie';
import type {
  CabinCheck, CabinLog, Flight, InventoryItem, InventoryUsage, MealOrder, ServiceRequest, StockAdjustment,
} from '../domain/types';

export const DB_NAME = 'aerocabin';
/** Bump when the stored data shape changes; add a Dexie upgrade rather than reseeding. */
export const SCHEMA_VERSION = 2;

export interface SettingRow {
  key: string;
  value: unknown;
}

const STORES_V1 = {
  flight: 'id',
  items: 'id',
  orders: 'id, seatId, itemId',
  usages: 'id, itemId, orderId',
  adjustments: 'id, itemId',
  requests: 'id, seatId, status',
  checks: 'id',
  logs: 'id, status',
  settings: 'key',
};

export class AeroCabinDB extends Dexie {
  flight!: EntityTable<Flight, 'id'>;
  items!: EntityTable<InventoryItem, 'id'>;
  orders!: EntityTable<MealOrder, 'id'>;
  usages!: EntityTable<InventoryUsage, 'id'>;
  adjustments!: EntityTable<StockAdjustment, 'id'>;
  requests!: EntityTable<ServiceRequest, 'id'>;
  checks!: EntityTable<CabinCheck, 'id'>;
  logs!: EntityTable<CabinLog, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores(STORES_V1);
    // v2: main meals are galley counts, not per-passenger orders. Convert old main-meal orders
    // without losing stock history: served ones become galley counts, unserved holds are released.
    this.version(2)
      .stores(STORES_V1)
      .upgrade(async (tx) => {
        const orders = tx.table<MealOrder, string>('orders');
        const usages = tx.table<InventoryUsage, string>('usages');
        const mainOrders = await orders.filter((o) => !o.preorder).toArray();
        for (const o of mainOrders) {
          await usages
            .where('orderId')
            .equals(o.id)
            .modify((u) => {
              u.kind = 'issued';
              delete u.orderId;
            });
          await orders.delete(o.id);
        }
      });
  }
}
