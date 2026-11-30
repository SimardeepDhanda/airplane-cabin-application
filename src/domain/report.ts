import { checkProgress } from './checks';
import { allStock, mealProgress } from './inventory';
import { CABIN_SECTIONS, compareSeatIds } from './layout';
import { requestMetrics } from './requests';
import type { CabinClass, Manifest, OpsState } from './types';

export interface OutstandingItem {
  area: 'checks' | 'meals' | 'requests' | 'logs';
  text: string;
}

/** Work that is still open. Used to warn before completing the flight; it is not a clearance decision. */
export function outstandingWork(state: OpsState, manifest: Manifest): OutstandingItem[] {
  const out: OutstandingItem[] = [];
  const checks = checkProgress(state);
  if (checks.pending) out.push({ area: 'checks', text: `${checks.pending} preflight check${checks.pending === 1 ? '' : 's'} pending` });
  if (checks.issues) out.push({ area: 'checks', text: `${checks.issues} check${checks.issues === 1 ? '' : 's'} with issues noted` });
  const meals = mealProgress(state, manifest);
  const unserved = meals.passengers - meals.served;
  if (unserved) out.push({ area: 'meals', text: `${unserved} passenger${unserved === 1 ? '' : 's'} without a served meal` });
  const req = requestMetrics(state);
  const openReq = req.open + req.inProgress;
  if (openReq) out.push({ area: 'requests', text: `${openReq} service request${openReq === 1 ? '' : 's'} not resolved` });
  const openLogs = state.logs.filter((l) => l.status === 'open').length;
  if (openLogs) out.push({ area: 'logs', text: `${openLogs} defect/note entr${openLogs === 1 ? 'y' : 'ies'} open` });
  return out;
}

export function buildReport(state: OpsState, manifest: Manifest) {
  const capacityByCabin = Object.fromEntries(
    CABIN_SECTIONS.map((s) => {
      const seats = manifest.seats.filter((x) => x.cabin === s.cabin);
      const occupied = seats.filter((x) => manifest.passengerBySeat.has(x.id)).length;
      return [s.cabin, { label: s.label, seats: seats.length, occupied }];
    }),
  ) as Record<CabinClass, { label: string; seats: number; occupied: number }>;

  const servedSeats = new Set(state.orders.filter((o) => o.status === 'served').map((o) => o.seatId));
  const unservedSeats = manifest.passengers.map((p) => p.seatId).filter((s) => !servedSeats.has(s)).sort(compareSeatIds);
  const itemLabel = new Map(state.items.map((i) => [i.id, i.label]));

  const specialMeals = state.orders
    .filter((o) => o.preorder)
    .sort((a, b) => compareSeatIds(a.seatId, b.seatId))
    .map((o) => ({ seatId: o.seatId, item: itemLabel.get(o.itemId) ?? o.itemId, served: o.status === 'served' }));

  const servedByItem = allStock(state)
    .filter((s) => s.item.category === 'meal' || s.item.category === 'special')
    .map((s) => ({ item: s.item.label, served: state.orders.filter((o) => o.itemId === s.item.id && o.status === 'served').length }));

  return {
    flight: {
      number: state.flight.number,
      route: `${state.flight.origin.code} to ${state.flight.destination.code}`,
      aircraft: state.flight.aircraft,
      phase: state.flight.phase,
      phaseLog: state.flight.phaseLog,
      seats: manifest.seats.length,
      occupied: manifest.passengers.length,
      capacityByCabin,
    },
    checks: {
      ...checkProgress(state),
      outstanding: state.checks.filter((c) => c.status !== 'complete').sort((a, b) => a.sort - b.sort),
    },
    meals: {
      ...mealProgress(state, manifest),
      servedByItem,
      unservedSeats,
      specialMeals,
    },
    inventory: allStock(state).map((s) => ({
      id: s.item.id,
      label: s.item.label,
      category: s.item.category,
      loaded: s.loaded,
      adjusted: s.adjusted,
      used: s.used,
      onHand: s.onHand,
      reserved: s.reserved,
      available: s.available,
    })),
    adjustments: state.adjustments.length,
    requests: requestMetrics(state),
    logs: [...state.logs].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    openLogs: state.logs.filter((l) => l.status === 'open').length,
    handoverNote: state.flight.handoverNote,
    outstanding: outstandingWork(state, manifest),
  };
}

export type Report = ReturnType<typeof buildReport>;
