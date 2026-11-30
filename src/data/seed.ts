import { buildSeats, CABIN_SECTIONS } from '../domain/layout';
import type {
  CabinCheck, CabinClass, CabinLog, Flight, InventoryItem, Manifest, MealOrder, OpsState, Passenger, Seat, ServiceRequest,
} from '../domain/types';
import { FIRST_NAMES, LAST_NAMES } from './names';

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const SPECIAL_MEALS = [
  { id: 'sp-vgml', code: 'VGML', label: 'Vegan meal', count: 4 },
  { id: 'sp-hnml', code: 'HNML', label: 'Hindu meal', count: 3 },
  { id: 'sp-ksml', code: 'KSML', label: 'Kosher meal', count: 2 },
  { id: 'sp-gfml', code: 'GFML', label: 'Gluten-free meal', count: 3 },
  { id: 'sp-chml', code: 'CHML', label: 'Child meal', count: 2 },
];

/** Empty seats per cabin. Occupancy is derived from the layout, never hardcoded. */
const EMPTY_SEATS: Record<CabinClass, number> = { business: 2, premium: 3, economy: 18 };

/** Seats that must be occupied because seeded examples refer to them. */
const FORCED_OCCUPIED = ['2A', '3K', '7D', '22D', '24B', '31C', '36E', '41H', '47A'];
/** Fixed demo preorders so the walkthrough is predictable. */
const FORCED_PREORDERS: Record<string, string> = { '2A': 'sp-vgml', '22D': 'sp-hnml', '36E': 'sp-gfml' };

const ASSISTANCE_NOTES = [
  'Wheelchair to aircraft door on arrival',
  'Travelling with infant, bassinet requested',
  'Unaccompanied minor, age 11',
  'Hearing impaired, prefers written notes',
  'Visually impaired, offer cabin orientation',
  'Reduced mobility, aisle chair on arrival',
];

let cachedManifest: Manifest | null = null;

export function getManifest(): Manifest {
  if (!cachedManifest) cachedManifest = buildManifest();
  return cachedManifest;
}

export function buildManifest(): Manifest {
  const rand = rng(218);
  const seats = buildSeats();
  const empty = new Set<string>();
  for (const section of CABIN_SECTIONS) {
    const candidates = seats.filter((s) => s.cabin === section.cabin && !FORCED_OCCUPIED.includes(s.id));
    shuffle(candidates, rand).slice(0, EMPTY_SEATS[section.cabin]).forEach((s) => empty.add(s.id));
  }

  const usedNames = new Set<string>();
  const passengers: Passenger[] = [];
  let n = 1;
  for (const seat of seats) {
    if (empty.has(seat.id)) continue;
    let name = '';
    do {
      name = `${FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]}`;
    } while (usedNames.has(name));
    usedNames.add(name);
    passengers.push({ id: `pax-${String(n++).padStart(3, '0')}`, name, seatId: seat.id });
  }

  // Special meal preorders: fixed demo ones first, then deterministic random picks.
  const bySeat = new Map(passengers.map((p) => [p.seatId, p]));
  const remaining = Object.fromEntries(SPECIAL_MEALS.map((m) => [m.id, m.count])) as Record<string, number>;
  for (const [seatId, itemId] of Object.entries(FORCED_PREORDERS)) {
    bySeat.get(seatId)!.preorderItemId = itemId;
    remaining[itemId]--;
  }
  const pool = shuffle(passengers.filter((p) => !p.preorderItemId), rand);
  for (const meal of SPECIAL_MEALS) {
    for (let i = 0; i < remaining[meal.id]; i++) pool.pop()!.preorderItemId = meal.id;
  }
  // Assistance notes.
  const assistPool = shuffle(passengers, rand);
  ASSISTANCE_NOTES.forEach((note, i) => (assistPool[i].assistance = note));
  bySeat.get('47A')!.assistance ??= 'Reduced mobility, aisle chair on arrival';

  return {
    seats,
    passengers,
    seatById: new Map(seats.map((s: Seat) => [s.id, s])),
    passengerBySeat: bySeat,
  };
}

export const CREW = [
  { id: 'crew-am', name: 'A. Moreau', role: 'Purser' },
  { id: 'crew-jo', name: 'J. Okafor', role: 'Business' },
  { id: 'crew-lc', name: 'L. Chen', role: 'Premium' },
  { id: 'crew-rs', name: 'R. Silva', role: 'Economy fwd' },
  { id: 'crew-mn', name: 'M. Novak', role: 'Economy aft' },
];

export const CHECK_LABELS = [
  'Passenger manifest reviewed',
  'Special meals accounted for',
  'Galley equipment reviewed',
  'Catering quantities confirmed',
  'Cabin condition reviewed',
  'Lavatories checked',
  'Seat-back screens spot-checked',
  'Cabin equipment inspection recorded',
];

function minutesBefore(iso: string, minutes: number) {
  return new Date(new Date(iso).getTime() - minutes * 60_000).toISOString();
}

/**
 * Creates the deterministic demo scenario. Content is fixed; seeded timestamps are fixed offsets
 * from the moment of seeding so response metrics stay meaningful.
 */
export function createSeedState(seededAt: string): OpsState {
  const manifest = getManifest();
  const standardPax = manifest.passengers.filter((p) => !p.preorderItemId).length;

  const flight: Flight = {
    id: 'AB218',
    number: 'AB218',
    origin: { code: 'YYZ', name: 'Toronto Pearson' },
    destination: { code: 'LHR', name: 'London Heathrow' },
    aircraft: 'Boeing 787-9',
    departureLocal: '21:45 EST',
    arrivalLocal: '09:40 GMT',
    durationLabel: '6h 55m',
    phase: 'preflight',
    phaseLog: [{ phase: 'preflight', at: minutesBefore(seededAt, 45) }],
    handoverNote: '',
    seededAt,
  };

  const items: InventoryItem[] = [
    { id: 'meal-chicken', label: 'Chicken with rice', category: 'meal', initialQty: Math.ceil(standardPax * 0.55), lowThreshold: 12, sort: 1 },
    { id: 'meal-pasta', label: 'Tomato basil pasta', category: 'meal', initialQty: Math.ceil(standardPax * 0.48), lowThreshold: 12, sort: 2 },
    ...SPECIAL_MEALS.map((m, i) => ({
      id: m.id, label: m.label, code: m.code, category: 'special' as const, initialQty: m.count, lowThreshold: 0, sort: 10 + i,
    })),
    { id: 'drink-water', label: 'Water bottle 500 ml', category: 'drink', initialQty: 300, lowThreshold: 40, sort: 20 },
    { id: 'drink-juice', label: 'Orange juice', category: 'drink', initialQty: 80, lowThreshold: 15, sort: 21 },
    { id: 'drink-coffee', label: 'Coffee', category: 'drink', initialQty: 150, lowThreshold: 20, sort: 22 },
    { id: 'supply-blanket', label: 'Blanket', category: 'supply', initialQty: 230, lowThreshold: 20, sort: 30 },
    { id: 'supply-headset', label: 'Headset', category: 'supply', initialQty: 220, lowThreshold: 20, sort: 31 },
    { id: 'supply-amenity', label: 'Amenity kit', category: 'supply', initialQty: 70, lowThreshold: 8, sort: 32 },
  ];

  const orders: MealOrder[] = manifest.passengers
    .filter((p) => p.preorderItemId)
    .map((p) => ({
      id: `order-${p.seatId}`, seatId: p.seatId, passengerId: p.id, itemId: p.preorderItemId!, preorder: true,
      status: 'ordered' as const, orderedAt: minutesBefore(seededAt, 45),
    }));
  // A few business-class meal choices already taken during preflight.
  const businessChoices: [string, string][] = [['3K', 'meal-chicken'], ['7D', 'meal-pasta']];
  for (const [seatId, itemId] of businessChoices) {
    const p = manifest.passengerBySeat.get(seatId)!;
    if (p.preorderItemId) continue;
    orders.push({ id: `order-${seatId}`, seatId, passengerId: p.id, itemId, preorder: false, status: 'ordered', orderedAt: minutesBefore(seededAt, 20) });
  }

  const requests: ServiceRequest[] = [
    { id: 'req-seed-1', seatId: '31C', type: 'blanket', note: '', status: 'open', flagged: false, createdAt: minutesBefore(seededAt, 6) },
    { id: 'req-seed-2', seatId: '22D', type: 'water', note: 'Two bottles', status: 'in_progress', assignee: 'L. Chen', flagged: false, createdAt: minutesBefore(seededAt, 9), startedAt: minutesBefore(seededAt, 4) },
    { id: 'req-seed-3', seatId: '41H', type: 'headset', note: 'Left earpiece not working', status: 'open', flagged: true, createdAt: minutesBefore(seededAt, 3) },
  ];

  const logs: CabinLog[] = [
    { id: 'log-seed-1', type: 'defect', locationKind: 'seat', location: '24B', description: 'Seat-back screen unresponsive', status: 'open', createdAt: minutesBefore(seededAt, 15) },
    { id: 'log-seed-2', type: 'note', locationKind: 'galley', location: 'Mid galley', description: 'Ice drawer short by one bag; catering informed', status: 'open', createdAt: minutesBefore(seededAt, 25) },
  ];

  const checks: CabinCheck[] = CHECK_LABELS.map((label, i) => ({ id: `check-${i + 1}`, label, sort: i, status: 'pending', note: '' }));
  checks[0] = { ...checks[0], status: 'complete', updatedAt: minutesBefore(seededAt, 30) };
  checks[2] = { ...checks[2], status: 'complete', updatedAt: minutesBefore(seededAt, 28) };
  checks[6] = { ...checks[6], status: 'issue', note: '24B screen unresponsive', updatedAt: minutesBefore(seededAt, 15), logId: 'log-seed-1' };

  return { flight, items, orders, usages: [], adjustments: [], requests, checks, logs };
}
