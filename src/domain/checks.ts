import { merge, put } from './changes';
import { fail, ok, type Result } from './result';
import type { CabinLog, Changes, CheckStatus, Ctx, LogLocationKind, LogType, OpsState } from './types';

export function setCheckStatus(
  state: OpsState,
  checkId: string,
  status: CheckStatus,
  note: string,
  ctx: Ctx,
  defect?: { description: string; location: string; locationKind: LogLocationKind },
): Result<Changes> {
  const check = state.checks.find((c) => c.id === checkId);
  if (!check) return fail('Check not found.');
  const n = note.trim();
  if (n.length > 200) return fail('Keep the note under 200 characters.');
  if (status === 'issue' && !n && !defect) return fail('Describe the issue.');
  let changes: Changes = {};
  let logId = check.logId;
  if (status === 'issue' && defect) {
    const logResult = createLog(state, { type: 'defect', ...defect }, ctx);
    if (!logResult.ok) return logResult;
    changes = logResult.value;
    logId = changes.put!.logs![0].id;
  }
  return ok(
    merge(
      changes,
      put('checks', {
        ...check,
        status,
        note: n || (status === 'issue' && defect ? defect.description.trim() : ''),
        updatedAt: status === 'pending' ? undefined : ctx.now,
        logId: status === 'pending' ? undefined : logId,
      }),
    ),
  );
}

export function checkProgress(state: OpsState) {
  const complete = state.checks.filter((c) => c.status === 'complete').length;
  const issues = state.checks.filter((c) => c.status === 'issue').length;
  return { total: state.checks.length, complete, issues, resolved: complete + issues, pending: state.checks.length - complete - issues };
}

export function createLog(
  _state: OpsState,
  input: { type: LogType; locationKind: LogLocationKind; location: string; description: string },
  ctx: Ctx,
): Result<Changes> {
  const description = input.description.trim();
  const location = input.location.trim();
  if (!description) return fail('Enter a short description.');
  if (description.length > 200) return fail('Keep the description under 200 characters.');
  if (!location) return fail('Enter a location.');
  const log: CabinLog = {
    id: ctx.id(),
    type: input.type,
    locationKind: input.locationKind,
    location: input.locationKind === 'seat' ? location.toUpperCase() : location,
    description,
    status: 'open',
    createdAt: ctx.now,
  };
  return ok(put('logs', log));
}

export function resolveLog(state: OpsState, logId: string, resolutionNote: string, ctx: Ctx): Result<Changes> {
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return fail('Entry not found.');
  if (log.status === 'resolved') return fail('Entry is already resolved.');
  const n = resolutionNote.trim();
  if (n.length > 200) return fail('Keep the note under 200 characters.');
  return ok(put('logs', { ...log, status: 'resolved', resolvedAt: ctx.now, resolutionNote: n || undefined }));
}
