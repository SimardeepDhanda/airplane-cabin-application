import { applyChanges } from '../domain/changes';
import type { Result } from '../domain/result';
import type { Changes, Ctx, OpsState } from '../domain/types';
import { createSeedState, getManifest } from '../data/seed';

export const manifest = getManifest();
export const SEEDED_AT = '2026-12-01T01:30:00.000Z';

export function freshState(): OpsState {
  return createSeedState(SEEDED_AT);
}

let counter = 0;
export function ctx(minutesAfterSeed = 0): Ctx {
  return {
    now: new Date(Date.parse(SEEDED_AT) + minutesAfterSeed * 60_000).toISOString(),
    id: () => `test-${++counter}`,
  };
}

export function must(state: OpsState, result: Result<Changes>): OpsState {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error}`);
  return applyChanges(state, result.value);
}

/** An occupied seat with no preorder and no seeded order. */
export function plainSeat(state: OpsState, cabin = 'economy'): string {
  const ordered = new Set(state.orders.map((o) => o.seatId));
  const p = manifest.passengers.find(
    (x) => !x.preorderItemId && !ordered.has(x.seatId) && manifest.seatById.get(x.seatId)!.cabin === cabin,
  );
  return p!.seatId;
}

export function emptySeat(): string {
  return manifest.seats.find((s) => !manifest.passengerBySeat.has(s.id))!.id;
}

/** The seeded scenario moved to a given phase (seed starts in preflight). */
export function stateIn(phase: OpsState['flight']['phase']): OpsState {
  const s = freshState();
  return { ...s, flight: { ...s.flight, phase } };
}
