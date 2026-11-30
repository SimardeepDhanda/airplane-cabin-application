export type CabinClass = 'business' | 'premium' | 'economy';
export type ZoneId = 'business' | 'premium' | 'economy_fwd' | 'economy_aft';
export type Phase = 'preflight' | 'boarding' | 'in_flight' | 'post_flight';

export interface Seat {
  id: string; // e.g. "31C"
  row: number;
  letter: string;
  cabin: CabinClass;
  zone: ZoneId;
  /** Column block index (0 = left of first aisle). */
  block: number;
}

export interface Passenger {
  id: string;
  name: string;
  seatId: string;
  /** Inventory item id of a preordered special meal. */
  preorderItemId?: string;
  assistance?: string;
}

export interface Manifest {
  seats: Seat[];
  passengers: Passenger[];
  seatById: Map<string, Seat>;
  passengerBySeat: Map<string, Passenger>;
}

export interface PhaseEvent {
  phase: Phase;
  at: string;
}

export interface Flight {
  id: string;
  number: string;
  origin: { code: string; name: string };
  destination: { code: string; name: string };
  aircraft: string;
  departureLocal: string;
  arrivalLocal: string;
  durationLabel: string;
  phase: Phase;
  phaseLog: PhaseEvent[];
  handoverNote: string;
  seededAt: string;
}

export type ItemCategory = 'meal' | 'special' | 'drink' | 'supply';

export interface InventoryItem {
  id: string;
  label: string;
  category: ItemCategory;
  initialQty: number;
  lowThreshold: number;
  /** IATA-style code for special meals. */
  code?: string;
  sort: number;
}

export type OrderStatus = 'ordered' | 'served';

export interface MealOrder {
  id: string;
  seatId: string;
  passengerId: string;
  itemId: string;
  preorder: boolean;
  status: OrderStatus;
  orderedAt: string;
  servedAt?: string;
}

export type UsageKind = 'meal_served' | 'issued';

export interface InventoryUsage {
  id: string;
  itemId: string;
  qty: number;
  kind: UsageKind;
  orderId?: string;
  seatId?: string;
  at: string;
  reversedAt?: string;
  reversalReason?: string;
}

export interface StockAdjustment {
  id: string;
  itemId: string;
  delta: number;
  reason: string;
  at: string;
}

export type RequestType = 'water' | 'blanket' | 'headset' | 'meal_followup' | 'assistance_followup' | 'other';
export type RequestStatus = 'open' | 'in_progress' | 'resolved';

export interface ServiceRequest {
  id: string;
  seatId: string;
  type: RequestType;
  note: string;
  status: RequestStatus;
  assignee?: string;
  flagged: boolean;
  createdAt: string;
  startedAt?: string;
  resolvedAt?: string;
}

export type CheckStatus = 'pending' | 'complete' | 'issue';

export interface CabinCheck {
  id: string;
  label: string;
  sort: number;
  status: CheckStatus;
  note: string;
  updatedAt?: string;
  logId?: string;
}

export type LogType = 'defect' | 'note';
export type LogLocationKind = 'seat' | 'section' | 'galley' | 'other';
export type LogStatus = 'open' | 'resolved';

export interface CabinLog {
  id: string;
  type: LogType;
  locationKind: LogLocationKind;
  location: string;
  description: string;
  status: LogStatus;
  createdAt: string;
  resolvedAt?: string;
  resolutionNote?: string;
}

/** All mutable operational records, as persisted in IndexedDB. */
export interface OpsState {
  flight: Flight;
  items: InventoryItem[];
  orders: MealOrder[];
  usages: InventoryUsage[];
  adjustments: StockAdjustment[];
  requests: ServiceRequest[];
  checks: CabinCheck[];
  logs: CabinLog[];
}

export interface TableRows {
  flight: Flight;
  items: InventoryItem;
  orders: MealOrder;
  usages: InventoryUsage;
  adjustments: StockAdjustment;
  requests: ServiceRequest;
  checks: CabinCheck;
  logs: CabinLog;
}
export type TableName = keyof TableRows;

/** A set of record writes that must be committed atomically. */
export interface Changes {
  put?: { [K in TableName]?: TableRows[K][] };
  delete?: { [K in TableName]?: string[] };
}

export interface Ctx {
  now: string;
  id: () => string;
}
