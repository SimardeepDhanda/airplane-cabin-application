import { openRequestsBySeat } from '../../domain/requests';
import type { Manifest, MealOrder, OpsState, Passenger, ServiceRequest } from '../../domain/types';

export interface SeatInfo {
  passenger?: Passenger;
  order?: MealOrder;
  special: boolean;
  served: boolean;
  openRequests: ServiceRequest[];
}

export function seatInfoMap(state: OpsState, manifest: Manifest): Map<string, SeatInfo> {
  const orders = new Map(state.orders.map((o) => [o.seatId, o]));
  const reqs = openRequestsBySeat(state);
  const map = new Map<string, SeatInfo>();
  for (const seat of manifest.seats) {
    const passenger = manifest.passengerBySeat.get(seat.id);
    const order = orders.get(seat.id);
    map.set(seat.id, {
      passenger,
      order,
      special: !!passenger?.preorderItemId,
      served: order?.status === 'served',
      openRequests: reqs.get(seat.id) ?? [],
    });
  }
  return map;
}

export type SeatFilter = 'all' | 'outstanding' | 'special' | 'requests';

export function matchesFilter(info: SeatInfo, filter: SeatFilter): boolean {
  if (filter === 'all') return true;
  if (!info.passenger) return false;
  if (filter === 'outstanding') return !info.served;
  if (filter === 'special') return info.special;
  return info.openRequests.length > 0;
}

export function describeSeat(seatId: string, info: SeatInfo, itemLabel: (id: string) => string): string {
  if (!info.passenger) return `Seat ${seatId}, empty`;
  const parts = [`Seat ${seatId}`, info.passenger.name];
  if (info.special) parts.push(`special meal ${itemLabel(info.passenger.preorderItemId!)}`);
  if (info.served) parts.push('meal served');
  else if (info.order) parts.push(`ordered ${itemLabel(info.order.itemId)}`);
  else parts.push('no meal order');
  if (info.openRequests.length) parts.push(`${info.openRequests.length} open request${info.openRequests.length > 1 ? 's' : ''}`);
  if (info.passenger.assistance) parts.push('assistance note');
  return parts.join(', ');
}
