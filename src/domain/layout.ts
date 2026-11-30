import type { CabinClass, Seat, ZoneId } from './types';

/**
 * Illustrative Boeing 787-9 three-class layout. Not an official Boeing or airline seat plan.
 * Business 1-2-1, premium economy 2-3-2, economy 3-3-3.
 */
export interface CabinSection {
  cabin: CabinClass;
  label: string;
  firstRow: number;
  lastRow: number;
  blocks: string[][];
}

export const CABIN_SECTIONS: CabinSection[] = [
  { cabin: 'business', label: 'Business', firstRow: 1, lastRow: 8, blocks: [['A'], ['D', 'G'], ['K']] },
  { cabin: 'premium', label: 'Premium economy', firstRow: 20, lastRow: 24, blocks: [['A', 'C'], ['D', 'E', 'F'], ['H', 'K']] },
  { cabin: 'economy', label: 'Economy', firstRow: 30, lastRow: 53, blocks: [['A', 'B', 'C'], ['D', 'E', 'F'], ['G', 'H', 'K']] },
];

/** Galleys, lavatories and doors drawn across the cabin. `beforeRow` places the band above that row. */
export interface Facility {
  beforeRow: number | 'end';
  items: string[];
}

export const FACILITIES: Facility[] = [
  { beforeRow: 1, items: ['Door 1', 'Forward galley', 'Lavatory'] },
  { beforeRow: 20, items: ['Door 2', 'Galley', 'Lavatories'] },
  { beforeRow: 30, items: ['Cabin divider', 'Lavatories'] },
  { beforeRow: 42, items: ['Door 3', 'Mid galley', 'Lavatories'] },
  { beforeRow: 'end', items: ['Door 4', 'Aft galley', 'Lavatories'] },
];

export const ZONES: { id: ZoneId; label: string; firstRow: number }[] = [
  { id: 'business', label: 'Business', firstRow: 1 },
  { id: 'premium', label: 'Premium', firstRow: 20 },
  { id: 'economy_fwd', label: 'Economy fwd', firstRow: 30 },
  { id: 'economy_aft', label: 'Economy aft', firstRow: 42 },
];

export function zoneFor(cabin: CabinClass, row: number): ZoneId {
  if (cabin === 'economy') return row >= 42 ? 'economy_aft' : 'economy_fwd';
  return cabin;
}

export const CABIN_LABEL: Record<CabinClass, string> = {
  business: 'Business',
  premium: 'Premium economy',
  economy: 'Economy',
};

export const ZONE_LABEL: Record<ZoneId, string> = Object.fromEntries(ZONES.map((z) => [z.id, z.label])) as Record<ZoneId, string>;

export function buildSeats(): Seat[] {
  const seats: Seat[] = [];
  for (const section of CABIN_SECTIONS) {
    for (let row = section.firstRow; row <= section.lastRow; row++) {
      section.blocks.forEach((letters, block) => {
        for (const letter of letters) {
          seats.push({ id: `${row}${letter}`, row, letter, cabin: section.cabin, zone: zoneFor(section.cabin, row), block });
        }
      });
    }
  }
  return seats;
}

/** Sort key for seat ids such as "9A" < "10A". */
export function compareSeatIds(a: string, b: string): number {
  const ra = parseInt(a, 10);
  const rb = parseInt(b, 10);
  if (ra !== rb) return ra - rb;
  return a.localeCompare(b);
}
