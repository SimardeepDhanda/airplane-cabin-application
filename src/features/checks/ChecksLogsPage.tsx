import { useState } from 'react';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { Badge, EmptyState, formatTime, Segmented } from '../../components/ui';
import { checkProgress, createLog, resolveLog, setCheckStatus } from '../../domain/checks';
import { isFlightClosed } from '../../domain/flight';
import type { CabinCheck, CabinLog, LogLocationKind, LogType } from '../../domain/types';

export function ChecksLogsPage() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Checks & Logs</h1>
      </div>
      <div className="split even">
        <Checklist />
        <LogBook />
      </div>
    </div>
  );
}

function Checklist() {
  const { state, run } = useOps();
  const closed = isFlightClosed(state);
  const p = checkProgress(state);
  const [issueFor, setIssueFor] = useState<CabinCheck | null>(null);
  const checks = [...state.checks].sort((a, b) => a.sort - b.sort);
  const logById = new Map(state.logs.map((l) => [l.id, l]));

  return (
    <section className="card" aria-labelledby="checks-h">
      <div className="card-head">
        <h2 id="checks-h">Preflight cabin checks</h2>
        <Badge tone="neutral">Demonstration only</Badge>
      </div>
      <div className="progress" aria-label={`${p.resolved} of ${p.total} checks resolved`}>
        <div className="progress-bar">
          <span className="pb-complete" style={{ width: `${(p.complete / p.total) * 100}%` }} />
          <span className="pb-issue" style={{ width: `${(p.issues / p.total) * 100}%` }} />
        </div>
        <span className="small">
          {p.resolved}/{p.total} resolved · {p.complete} complete · {p.issues} issue{p.issues === 1 ? '' : 's'}
        </span>
      </div>
      <ul className="checklist">
        {checks.map((c) => {
          const log = c.logId ? logById.get(c.logId) : undefined;
          return (
            <li key={c.id} className={`check check-${c.status}`} data-testid="check-row">
              <div className="check-main">
                <span className="check-icon" aria-hidden="true">
                  {c.status === 'complete' ? <Icon name="check" /> : c.status === 'issue' ? <Icon name="alert" /> : <span className="ring" />}
                </span>
                <div>
                  <div className="check-label">{c.label}</div>
                  <div className="muted small">
                    {c.status === 'pending' ? 'Pending' : `${c.status === 'complete' ? 'Complete' : 'Issue noted'} ${formatTime(c.updatedAt)}`}
                    {c.note && ` · ${c.note}`}
                    {log && ` · defect ${log.status}`}
                  </div>
                </div>
              </div>
              {!closed && (
                <div className="row-gap">
                  {c.status !== 'complete' && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => run((s, ctx) => setCheckStatus(s, c.id, 'complete', '', ctx), 'Check complete')}>
                      Complete
                    </button>
                  )}
                  {c.status !== 'issue' && (
                    <button type="button" className="btn btn-sm" onClick={() => setIssueFor(c)}>Note issue</button>
                  )}
                  {c.status !== 'pending' && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => run((s, ctx) => setCheckStatus(s, c.id, 'pending', '', ctx), 'Check reopened')}>
                      Reopen
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted small">Illustrative checklist for the demo. Not an airline procedure or departure clearance.</p>
      {issueFor && <IssueDialog check={issueFor} onClose={() => setIssueFor(null)} />}
    </section>
  );
}

function IssueDialog({ check, onClose }: { check: CabinCheck; onClose: () => void }) {
  const { run } = useOps();
  const [note, setNote] = useState('');
  const [withDefect, setWithDefect] = useState(false);
  const [location, setLocation] = useState('');
  const [kind, setKind] = useState<LogLocationKind>('seat');
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={`Issue: ${check.label}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const defect = withDefect ? { description: note, location, locationKind: kind } : undefined;
              const err = await run((s, ctx) => setCheckStatus(s, check.id, 'issue', note, ctx, defect), withDefect ? 'Issue and defect recorded' : 'Issue noted');
              setError(err);
              if (!err) onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <label className="field">
        <span>What did you find?</span>
        <input autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Short description" />
      </label>
      <label className="check-field">
        <input type="checkbox" checked={withDefect} onChange={(e) => setWithDefect(e.target.checked)} /> Also record a cabin defect
      </label>
      {withDefect && <LocationFields kind={kind} setKind={setKind} location={location} setLocation={setLocation} />}
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}

function LocationFields({
  kind, setKind, location, setLocation,
}: { kind: LogLocationKind; setKind: (k: LogLocationKind) => void; location: string; setLocation: (v: string) => void }) {
  return (
    <>
      <div className="field">
        <span>Location</span>
        <Segmented
          label="Location type"
          value={kind}
          onChange={setKind}
          options={[{ id: 'seat', label: 'Seat' }, { id: 'section', label: 'Cabin section' }, { id: 'galley', label: 'Galley' }, { id: 'other', label: 'Other' }]}
        />
      </div>
      <label className="field">
        <span>{kind === 'seat' ? 'Seat' : 'Where'}</span>
        <input
          value={location}
          maxLength={40}
          onChange={(e) => setLocation(kind === 'seat' ? e.target.value.toUpperCase() : e.target.value)}
          placeholder={kind === 'seat' ? 'e.g. 24B' : kind === 'galley' ? 'e.g. Mid galley' : kind === 'section' ? 'e.g. Economy aft' : 'e.g. Lavatory L3'}
        />
      </label>
    </>
  );
}

function LogBook() {
  const { state, run } = useOps();
  const closed = isFlightClosed(state);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [adding, setAdding] = useState(false);
  const [resolving, setResolving] = useState<CabinLog | null>(null);
  const logs = state.logs
    .filter((l) => filter === 'all' || l.status === 'open')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const openCount = state.logs.filter((l) => l.status === 'open').length;

  return (
    <section className="card" aria-labelledby="logs-h">
      <div className="card-head">
        <h2 id="logs-h">Defects & notes</h2>
        <div className="row-gap">
          <Segmented label="Filter log" value={filter} onChange={setFilter} options={[{ id: 'open', label: 'Open', count: openCount }, { id: 'all', label: 'All', count: state.logs.length }]} />
          {!closed && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
              <Icon name="plus" size={15} /> Record defect
            </button>
          )}
        </div>
      </div>
      {logs.length === 0 ? (
        <EmptyState title={filter === 'open' ? 'No open entries' : 'No entries yet'} />
      ) : (
        <ul className="logbook">
          {logs.map((l) => (
            <li key={l.id} className={`log log-${l.status}`} data-testid="log-row">
              <div className="log-main">
                <div className="queue-title">
                  {l.type === 'defect' ? <Badge tone="warn" icon="wrench">Defect</Badge> : <Badge tone="info">Note</Badge>}
                  <strong>{l.location}</strong>
                  {l.status === 'resolved' && <Badge tone="ok" icon="check">Resolved</Badge>}
                </div>
                <div>{l.description}</div>
                <div className="muted small">
                  Logged {formatTime(l.createdAt)}
                  {l.resolvedAt && ` · resolved ${formatTime(l.resolvedAt)}`}
                  {l.resolutionNote && ` · ${l.resolutionNote}`}
                </div>
              </div>
              {l.status === 'open' && !closed && (
                <button type="button" className="btn btn-sm" onClick={() => setResolving(l)}>Resolve</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && <NewLogDialog onClose={() => setAdding(false)} />}
      {resolving && (
        <ResolveLogDialog
          log={resolving}
          onClose={() => setResolving(null)}
          onSave={async (note) => {
            const err = await run((s, ctx) => resolveLog(s, resolving.id, note, ctx), 'Entry resolved');
            if (!err) setResolving(null);
          }}
        />
      )}
    </section>
  );
}

function NewLogDialog({ onClose }: { onClose: () => void }) {
  const { run } = useOps();
  const [type, setType] = useState<LogType>('defect');
  const [kind, setKind] = useState<LogLocationKind>('seat');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="New log entry"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const err = await run((s, ctx) => createLog(s, { type, locationKind: kind, location, description }, ctx), type === 'defect' ? 'Defect recorded' : 'Note recorded');
              setError(err);
              if (!err) onClose();
            }}
          >
            Save entry
          </button>
        </>
      }
    >
      <div className="field">
        <span>Type</span>
        <Segmented label="Entry type" value={type} onChange={setType} options={[{ id: 'defect', label: 'Defect' }, { id: 'note', label: 'Operational note' }]} />
      </div>
      <LocationFields kind={kind} setKind={setKind} location={location} setLocation={setLocation} />
      <label className="field">
        <span>Description</span>
        <input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Reading light faulty" />
      </label>
      <p className="muted small">Non-sensitive notes only. No medical or personal details.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}

function ResolveLogDialog({ log, onClose, onSave }: { log: CabinLog; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal
      title={`Resolve: ${log.location}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => onSave(note)}>Mark resolved</button>
        </>
      }
    >
      <p>{log.description}</p>
      <label className="field">
        <span>Resolution note (optional)</span>
        <input autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Screen reset, working" />
      </label>
    </Modal>
  );
}
