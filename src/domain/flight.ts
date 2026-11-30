import { put } from './changes';
import { fail, ok, type Result } from './result';
import type { Changes, Ctx, OpsState, Phase } from './types';

export const PHASES: { id: Phase; label: string; advanceLabel?: string }[] = [
  { id: 'preflight', label: 'Preflight', advanceLabel: 'Start boarding' },
  { id: 'boarding', label: 'Boarding', advanceLabel: 'Doors closed' },
  { id: 'in_flight', label: 'In flight', advanceLabel: 'Complete flight' },
  { id: 'post_flight', label: 'Post-flight' },
];

export const PHASE_LABEL = Object.fromEntries(PHASES.map((p) => [p.id, p.label])) as Record<Phase, string>;

export function nextPhase(phase: Phase): Phase | null {
  const i = PHASES.findIndex((p) => p.id === phase);
  return i >= 0 && i < PHASES.length - 1 ? PHASES[i + 1].id : null;
}

export function isFlightClosed(state: OpsState): boolean {
  return state.flight.phase === 'post_flight';
}

/** Advances the simulated phase. All records are preserved. */
export function advancePhase(state: OpsState, ctx: Ctx): Result<Changes> {
  const next = nextPhase(state.flight.phase);
  if (!next) return fail('The flight is already complete.');
  return ok(put('flight', { ...state.flight, phase: next, phaseLog: [...state.flight.phaseLog, { phase: next, at: ctx.now }] }));
}

export function setHandoverNote(state: OpsState, note: string): Result<Changes> {
  if (note.length > 1000) return fail('Keep the handover note under 1000 characters.');
  return ok(put('flight', { ...state.flight, handoverNote: note }));
}
