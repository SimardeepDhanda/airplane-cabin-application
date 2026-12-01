import { put } from './changes';
import { requirePhase } from './flight';
import { fail, ok, type Result } from './result';
import type { Changes, Ctx, Manifest, OpsState, RequestType, ServiceRequest } from './types';

export const REQUEST_TYPES: { id: RequestType; label: string }[] = [
  { id: 'water', label: 'Water' },
  { id: 'blanket', label: 'Blanket' },
  { id: 'headset', label: 'Headset' },
  { id: 'meal_followup', label: 'Meal follow-up' },
  { id: 'assistance_followup', label: 'Assistance follow-up' },
  { id: 'other', label: 'Other' },
];

export const REQUEST_LABEL = Object.fromEntries(REQUEST_TYPES.map((t) => [t.id, t.label])) as Record<RequestType, string>;

export function createRequest(
  state: OpsState,
  manifest: Manifest,
  input: { seatId: string; type: RequestType; note?: string; assignee?: string; flagged?: boolean },
  ctx: Ctx,
): Result<Changes> {
  const phaseCheck = requirePhase(state, 'service');
  if (!phaseCheck.ok) return phaseCheck;
  const seatId = input.seatId.trim().toUpperCase();
  if (!manifest.seatById.has(seatId)) return fail(`Seat ${seatId || '?'} does not exist.`);
  if (!manifest.passengerBySeat.has(seatId)) return fail(`Seat ${seatId} is empty.`);
  if (!REQUEST_LABEL[input.type]) return fail('Choose a request type.');
  const note = (input.note ?? '').trim();
  if (note.length > 140) return fail('Keep the note under 140 characters.');
  const req: ServiceRequest = {
    id: ctx.id(),
    seatId,
    type: input.type,
    note,
    status: 'open',
    assignee: input.assignee || undefined,
    flagged: !!input.flagged,
    createdAt: ctx.now,
  };
  return ok(put('requests', req));
}

function find(state: OpsState, id: string) {
  return state.requests.find((r) => r.id === id);
}

export function assignRequest(state: OpsState, id: string, assignee: string | undefined): Result<Changes> {
  const req = find(state, id);
  if (!req) return fail('Request not found.');
  if (req.status === 'resolved') return fail('Resolved requests cannot be reassigned.');
  return ok(put('requests', { ...req, assignee: assignee || undefined }));
}

export function startRequest(state: OpsState, id: string, ctx: Ctx, assignee?: string): Result<Changes> {
  const req = find(state, id);
  if (!req) return fail('Request not found.');
  if (req.status !== 'open') return fail(req.status === 'resolved' ? 'Request is already resolved.' : 'Request is already in progress.');
  return ok(put('requests', { ...req, status: 'in_progress', startedAt: ctx.now, assignee: assignee || req.assignee }));
}

export function resolveRequest(state: OpsState, id: string, ctx: Ctx): Result<Changes> {
  const req = find(state, id);
  if (!req) return fail('Request not found.');
  if (req.status === 'resolved') return fail('Request is already resolved.');
  return ok(put('requests', { ...req, status: 'resolved', resolvedAt: ctx.now }));
}

export function toggleFlag(state: OpsState, id: string): Result<Changes> {
  const req = find(state, id);
  if (!req) return fail('Request not found.');
  if (req.status === 'resolved') return fail('Resolved requests cannot be flagged.');
  return ok(put('requests', { ...req, flagged: !req.flagged }));
}

export function openRequestsBySeat(state: OpsState): Map<string, ServiceRequest[]> {
  const map = new Map<string, ServiceRequest[]>();
  for (const r of state.requests) {
    if (r.status === 'resolved') continue;
    const list = map.get(r.seatId) ?? [];
    list.push(r);
    map.set(r.seatId, list);
  }
  return map;
}

export interface RequestMetrics {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  /** Mean minutes from creation to resolution, or null when nothing has been resolved. */
  meanResolutionMinutes: number | null;
}

export function requestMetrics(state: OpsState): RequestMetrics {
  const resolved = state.requests.filter((r) => r.status === 'resolved' && r.resolvedAt);
  const durations = resolved.map((r) => (Date.parse(r.resolvedAt!) - Date.parse(r.createdAt)) / 60_000).filter((d) => d >= 0);
  return {
    total: state.requests.length,
    open: state.requests.filter((r) => r.status === 'open').length,
    inProgress: state.requests.filter((r) => r.status === 'in_progress').length,
    resolved: resolved.length,
    meanResolutionMinutes: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
  };
}
