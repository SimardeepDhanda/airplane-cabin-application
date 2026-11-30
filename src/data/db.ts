import Dexie, { type EntityTable } from 'dexie';
import type {
  CabinCheck, CabinLog, Flight, InventoryItem, InventoryUsage, MealOrder, ServiceRequest, StockAdjustment,
} from '../domain/types';

export const DB_NAME = 'aerocabin';
/** Bump when the stored data shape changes; add a Dexie upgrade rather than reseeding. */
export const SCHEMA_VERSION = 1;

export interface SettingRow {
  key: string;
  value: unknown;
}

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
    this.version(SCHEMA_VERSION).stores({
      flight: 'id',
      items: 'id',
      orders: 'id, seatId, itemId',
      usages: 'id, itemId, orderId',
      adjustments: 'id, itemId',
      requests: 'id, seatId, status',
      checks: 'id',
      logs: 'id, status',
      settings: 'key',
    });
  }
}
