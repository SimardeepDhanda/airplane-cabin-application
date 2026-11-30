import type { Changes, OpsState, TableName, TableRows } from './types';

const LIST_TABLES = ['items', 'orders', 'usages', 'adjustments', 'requests', 'checks', 'logs'] as const;

/** Applies a change set to an in-memory state (used by tests and for chaining domain operations). */
export function applyChanges(state: OpsState, changes: Changes): OpsState {
  const next: OpsState = { ...state };
  const flightPut = changes.put?.flight;
  if (flightPut && flightPut.length) next.flight = flightPut[flightPut.length - 1];
  for (const table of LIST_TABLES) {
    const puts = (changes.put?.[table] ?? []) as { id: string }[];
    const dels = changes.delete?.[table] ?? [];
    if (!puts.length && !dels.length) continue;
    const map = new Map((state[table] as { id: string }[]).map((r) => [r.id, r]));
    for (const id of dels) map.delete(id);
    for (const row of puts) map.set(row.id, row);
    (next as unknown as Record<string, unknown>)[table] = [...map.values()];
  }
  return next;
}

export function put<K extends TableName>(table: K, ...rows: TableRows[K][]): Changes {
  return { put: { [table]: rows } as Changes['put'] };
}

export function merge(...sets: Changes[]): Changes {
  const out: Changes = { put: {}, delete: {} };
  for (const s of sets) {
    for (const [k, rows] of Object.entries(s.put ?? {})) {
      const key = k as TableName;
      (out.put as Record<string, unknown[]>)[key] = [...((out.put as Record<string, unknown[]>)[key] ?? []), ...(rows as unknown[])];
    }
    for (const [k, ids] of Object.entries(s.delete ?? {})) {
      const key = k as TableName;
      (out.delete as Record<string, string[]>)[key] = [...((out.delete as Record<string, string[]>)[key] ?? []), ...(ids as string[])];
    }
  }
  return out;
}
