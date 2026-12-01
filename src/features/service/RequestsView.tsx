import { useMemo, useState } from 'react';
import { useNav } from '../../app/nav';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Badge, EmptyState, formatTime, minutesAgo, Segmented } from '../../components/ui';
import { CREW } from '../../data/seed';
import { isFlightClosed, PHASE_RULES, phaseAllows } from '../../domain/flight';
import { compareSeatIds } from '../../domain/layout';
import {
  assignRequest, createRequest, REQUEST_LABEL, REQUEST_TYPES, requestMetrics, resolveRequest, startRequest, toggleFlag,
} from '../../domain/requests';
import type { RequestStatus, RequestType } from '../../domain/types';

type Filter = RequestStatus | 'all';

export function RequestsView() {
  const { state, manifest, run } = useOps();
  const { showSeat } = useNav();
  const closed = isFlightClosed(state);
  const [filter, setFilter] = useState<Filter>('open');
  const metrics = requestMetrics(state);

  const list = useMemo(() => {
    const rows = state.requests.filter((r) => filter === 'all' || r.status === filter);
    return rows.sort((a, b) => {
      if (a.status !== 'resolved' && b.status !== 'resolved' && a.flagged !== b.flagged) return a.flagged ? -1 : 1;
      if (filter === 'resolved') return (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? '');
      return a.createdAt.localeCompare(b.createdAt) || compareSeatIds(a.seatId, b.seatId);
    });
  }, [state.requests, filter]);

  return (
    <div className="split">
      <section className="card grow" aria-labelledby="queue-h">
        <div className="card-head">
          <h2 id="queue-h">Request queue</h2>
          <Segmented
            label="Filter requests"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'open', label: 'Open', count: metrics.open },
              { id: 'in_progress', label: 'In progress', count: metrics.inProgress },
              { id: 'resolved', label: 'Resolved', count: metrics.resolved },
              { id: 'all', label: 'All', count: metrics.total },
            ]}
          />
        </div>
        {list.length === 0 ? (
          <EmptyState title={filter === 'resolved' ? 'Nothing resolved yet' : 'No requests here'}>
            {state.requests.length === 0 && !phaseAllows(state.flight.phase, 'service') ? 'Requests start once passengers board.' : undefined}
          </EmptyState>
        ) : (
          <ul className="queue">
            {list.map((r) => {
              const pax = manifest.passengerBySeat.get(r.seatId);
              return (
                <li key={r.id} className={`queue-item status-${r.status}${r.flagged ? ' flagged' : ''}`} data-testid="request-row">
                  <button type="button" className="seat-chip" onClick={() => showSeat(r.seatId)} aria-label={`Show seat ${r.seatId} on map`}>
                    {r.seatId}
                  </button>
                  <div className="queue-main">
                    <div className="queue-title">
                      <strong>{REQUEST_LABEL[r.type]}</strong>
                      {r.flagged && r.status !== 'resolved' && <Badge tone="danger" icon="flag">Attention</Badge>}
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="muted small">
                      {pax?.name ?? 'Empty seat'} · created {formatTime(r.createdAt)}
                      {r.status !== 'resolved' && ` (${minutesAgo(r.createdAt)})`}
                      {r.resolvedAt && ` · resolved ${formatTime(r.resolvedAt)}`}
                    </div>
                    {r.note && <div className="queue-note">{r.note}</div>}
                  </div>
                  <div className="queue-actions">
                    {r.status !== 'resolved' && !closed ? (
                      <>
                        <select
                          aria-label={`Assign request at ${r.seatId}`}
                          value={r.assignee ?? ''}
                          onChange={(e) => run((s) => assignRequest(s, r.id, e.target.value), e.target.value ? `Assigned to ${e.target.value}` : 'Unassigned')}
                        >
                          <option value="">Unassigned</option>
                          {CREW.map((c) => <option key={c.id} value={c.name}>{c.name} · {c.role}</option>)}
                        </select>
                        <button type="button" className="icon-btn" aria-pressed={r.flagged} aria-label={r.flagged ? 'Remove attention flag' : 'Flag for attention'} onClick={() => run((s) => toggleFlag(s, r.id))}>
                          <Icon name="flag" />
                        </button>
                        {r.status === 'open' && (
                          <button type="button" className="btn btn-sm" onClick={() => run((s, c) => startRequest(s, r.id, c), 'Request started')}>Start</button>
                        )}
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => run((s, c) => resolveRequest(s, r.id, c), 'Request resolved')}>Resolve</button>
                      </>
                    ) : (
                      r.assignee && <span className="muted small">{r.assignee}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <aside className="side-col">
        {!closed && (phaseAllows(state.flight.phase, 'service') ? <NewRequestForm /> : (
          <section className="card"><h2>New request</h2><p className="phase-note"><Icon name="alert" size={15} /> {PHASE_RULES.service.blocked}</p></section>
        ))}
        <section className="card" aria-labelledby="metrics-h">
          <h2 id="metrics-h">Response</h2>
          <dl className="stats">
            <div><dt>Created</dt><dd>{metrics.total}</dd></div>
            <div><dt>Resolved</dt><dd>{metrics.resolved}</dd></div>
            <div><dt>Outstanding</dt><dd>{metrics.open + metrics.inProgress}</dd></div>
            <div><dt>Mean time to resolve</dt><dd>{metrics.meanResolutionMinutes === null ? '–' : `${metrics.meanResolutionMinutes.toFixed(1)} min`}</dd></div>
          </dl>
        </section>
      </aside>
    </div>
  );
}

function StatusBadge({ status }: { status: RequestStatus }) {
  if (status === 'resolved') return <Badge tone="ok" icon="check">Resolved</Badge>;
  if (status === 'in_progress') return <Badge tone="info">In progress</Badge>;
  return <Badge>Open</Badge>;
}

function NewRequestForm() {
  const { manifest, run } = useOps();
  const [seat, setSeat] = useState('');
  const [type, setType] = useState<RequestType>('water');
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="card" aria-labelledby="new-req-h">
      <h2 id="new-req-h">New request</h2>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const err = await run((s, c) => createRequest(s, manifest, { seatId: seat, type, note, assignee, flagged }, c), 'Request added');
          setError(err);
          if (!err) {
            setSeat('');
            setNote('');
            setFlagged(false);
          }
        }}
      >
        <label className="field">
          <span>Seat</span>
          <input value={seat} onChange={(e) => setSeat(e.target.value.toUpperCase())} placeholder="e.g. 31C" required maxLength={4} autoCapitalize="characters" />
        </label>
        <label className="field">
          <span>Type</span>
          <select value={type} onChange={(e) => setType(e.target.value as RequestType)}>
            {REQUEST_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} />
        </label>
        <label className="field">
          <span>Assign to (optional)</span>
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Unassigned</option>
            {CREW.map((c) => <option key={c.id} value={c.name}>{c.name} · {c.role}</option>)}
          </select>
        </label>
        <label className="check-field">
          <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Flag for attention
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary">Add request</button>
      </form>
    </section>
  );
}
