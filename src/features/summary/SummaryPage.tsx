import { useEffect, useMemo, useState } from 'react';
import { useNav } from '../../app/nav';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Badge, formatDateTime, formatTime } from '../../components/ui';
import { PHASE_LABEL, setHandoverNote } from '../../domain/flight';
import { buildReport } from '../../domain/report';
import { REQUEST_LABEL } from '../../domain/requests';

export function SummaryPage() {
  const { state, manifest } = useOps();
  const report = useMemo(() => buildReport(state, manifest), [state, manifest]);
  const final = state.flight.phase === 'post_flight';
  const generatedAt = new Date().toISOString();

  return (
    <div className="page report">
      <div className="page-head">
        <div>
          <h1>{final ? 'Post-flight summary' : 'Summary preview'}</h1>
          <p className="muted small">
            {final ? 'Final' : 'Live preview'} · generated {formatDateTime(generatedAt)} from records on this device. Not sent to any airline.
          </p>
        </div>
        <div className="row-gap no-print">
          <button type="button" className="btn" onClick={() => window.print()}><Icon name="print" /> Print</button>
          <button type="button" className="btn" onClick={() => exportJson(state, report, generatedAt)}><Icon name="download" /> Export JSON</button>
          <button type="button" className="btn" onClick={() => exportCsv(report)}><Icon name="download" /> Export CSV</button>
        </div>
      </div>

      {report.outstanding.length > 0 && (
        <section className="card callout" aria-labelledby="out-h">
          <h2 id="out-h"><Icon name="alert" size={18} /> Outstanding</h2>
          <ul className="plain-list">{report.outstanding.map((o) => <li key={o.text}>{o.text}</li>)}</ul>
        </section>
      )}

      <div className="report-grid">
        <section className="card" aria-labelledby="flt-h">
          <h2 id="flt-h">Flight</h2>
          <dl className="kv">
            <div><dt>Flight</dt><dd>{report.flight.number} (demo)</dd></div>
            <div><dt>Route</dt><dd>{state.flight.origin.name} ({state.flight.origin.code}) to {state.flight.destination.name} ({state.flight.destination.code})</dd></div>
            <div><dt>Aircraft</dt><dd>{report.flight.aircraft}</dd></div>
            <div><dt>Phase</dt><dd>{PHASE_LABEL[report.flight.phase]}</dd></div>
            <div><dt>Passengers</dt><dd data-testid="report-occupied">{report.flight.occupied} of {report.flight.seats} seats</dd></div>
            {Object.values(report.flight.capacityByCabin).map((c) => (
              <div key={c.label}><dt>{c.label}</dt><dd>{c.occupied}/{c.seats}</dd></div>
            ))}
          </dl>
          <p className="muted small">
            {report.flight.phaseLog.map((p) => `${PHASE_LABEL[p.phase]} ${formatTime(p.at)}`).join(' → ')}
          </p>
        </section>

        <section className="card" aria-labelledby="rchk-h">
          <h2 id="rchk-h">Preflight checks</h2>
          <p>{report.checks.complete} complete · {report.checks.issues} with issues · {report.checks.pending} pending (of {report.checks.total})</p>
          {report.checks.outstanding.length > 0 && (
            <ul className="plain-list">
              {report.checks.outstanding.map((c) => (
                <li key={c.id}>{c.status === 'issue' ? <Badge tone="warn">Issue</Badge> : <Badge>Pending</Badge>} {c.label}{c.note && ` · ${c.note}`}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="rmeal-h">
          <h2 id="rmeal-h">Meal service</h2>
          <dl className="stats">
            <div><dt>Served</dt><dd data-testid="report-served">{report.meals.served}/{report.meals.passengers}</dd></div>
            <div><dt>Not served</dt><dd>{report.meals.passengers - report.meals.served}</dd></div>
            <div><dt>Special meals served</dt><dd>{report.meals.specialServed}/{report.meals.specialTotal}</dd></div>
          </dl>
          <ul className="plain-list small">
            {report.meals.servedByItem.filter((m) => m.served).map((m) => <li key={m.item}>{m.item}: {m.served} served</li>)}
          </ul>
          <h3>Special meals</h3>
          <ul className="tag-list">
            {report.meals.specialMeals.map((m) => (
              <li key={m.seatId} className={m.served ? 'tag-ok' : ''}>
                {m.seatId} {m.item} {m.served ? '✓ served' : '· not served'}
              </li>
            ))}
          </ul>
          {report.meals.unservedSeats.length > 0 && report.meals.unservedSeats.length <= 40 && (
            <p className="small">Not served: {report.meals.unservedSeats.join(', ')}</p>
          )}
        </section>

        <section className="card" aria-labelledby="rinv-h">
          <h2 id="rinv-h">Remaining inventory</h2>
          <table className="table compact">
            <thead>
              <tr><th scope="col">Item</th><th scope="col" className="num">Loaded</th><th scope="col" className="num">Used</th><th scope="col" className="num">Adj.</th><th scope="col" className="num">Remaining</th></tr>
            </thead>
            <tbody>
              {report.inventory.map((i) => (
                <tr key={i.id}>
                  <th scope="row">{i.label}</th>
                  <td className="num">{i.loaded}</td>
                  <td className="num">{i.used}</td>
                  <td className="num">{i.adjusted || '–'}</td>
                  <td className="num">{i.onHand}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Remaining meals are unused inventory, not waste, unless adjusted as such. {report.adjustments} stock adjustment{report.adjustments === 1 ? '' : 's'} recorded.</p>
        </section>

        <section className="card" aria-labelledby="rreq-h">
          <h2 id="rreq-h">Service requests</h2>
          <dl className="stats">
            <div><dt>Created</dt><dd data-testid="report-req-created">{report.requests.total}</dd></div>
            <div><dt>Resolved</dt><dd data-testid="report-req-resolved">{report.requests.resolved}</dd></div>
            <div><dt>Outstanding</dt><dd>{report.requests.open + report.requests.inProgress}</dd></div>
            <div><dt>Mean time to resolve</dt><dd>{report.requests.meanResolutionMinutes === null ? 'No data' : `${report.requests.meanResolutionMinutes.toFixed(1)} min`}</dd></div>
          </dl>
          <OpenRequestList />
        </section>

        <section className="card" aria-labelledby="rlog-h">
          <h2 id="rlog-h">Defects & notes</h2>
          {report.logs.length === 0 ? (
            <p className="muted">No entries.</p>
          ) : (
            <ul className="plain-list">
              {report.logs.map((l) => (
                <li key={l.id}>
                  {l.status === 'open' ? <Badge tone="warn">Open</Badge> : <Badge tone="ok">Resolved</Badge>} {l.type === 'defect' ? 'Defect' : 'Note'} · {l.location}: {l.description}
                  {l.resolutionNote && <span className="muted"> ({l.resolutionNote})</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <HandoverNote />
      <p className="muted small print-only">AeroCabin demo report. Fictional flight and synthetic data. Stored locally; not transmitted.</p>
    </div>
  );
}

function OpenRequestList() {
  const { state } = useOps();
  const { showSeat } = useNav();
  const open = state.requests.filter((r) => r.status !== 'resolved');
  if (!open.length) return null;
  return (
    <ul className="plain-list small">
      {open.map((r) => (
        <li key={r.id}>
          <button type="button" className="link-btn" onClick={() => showSeat(r.seatId)}>{r.seatId}</button> {REQUEST_LABEL[r.type]} · {r.status === 'in_progress' ? 'in progress' : 'open'}
        </li>
      ))}
    </ul>
  );
}

function HandoverNote() {
  const { state, run } = useOps();
  const [note, setNote] = useState(state.flight.handoverNote);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setNote(state.flight.handoverNote);
    setSaved(true);
  }, [state.flight.handoverNote]);
  return (
    <section className="card" aria-labelledby="hand-h">
      <h2 id="hand-h">Crew handover note</h2>
      <textarea
        className="no-print"
        aria-labelledby="hand-h"
        rows={3}
        maxLength={1000}
        value={note}
        placeholder="Optional note for the next crew or ground team"
        onChange={(e) => {
          setNote(e.target.value);
          setSaved(false);
        }}
      />
      <div className="row-gap no-print">
        <button type="button" className="btn btn-sm" disabled={saved} onClick={async () => {
          const err = await run((s) => setHandoverNote(s, note), 'Handover note saved', { allowClosed: true });
          if (!err) setSaved(true);
        }}>
          Save note
        </button>
        {!saved && <span className="muted small">Unsaved changes</span>}
      </div>
      <p className="print-only">{state.flight.handoverNote || 'No handover note.'}</p>
    </section>
  );
}

function download(name: string, type: string, content: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportJson(state: unknown, report: ReturnType<typeof buildReport>, generatedAt: string) {
  const body = {
    app: 'AeroCabin (demo)',
    notice: 'Fictional flight and synthetic data. Generated locally; not transmitted to any airline.',
    generatedAt,
    report,
    records: state,
  };
  download(`aerocabin-AB218-${generatedAt.slice(0, 10)}.json`, 'application/json', JSON.stringify(body, null, 2));
}

function exportCsv(report: ReturnType<typeof buildReport>) {
  const rows: (string | number)[][] = [['section', 'item', 'value']];
  rows.push(['flight', 'occupied', report.flight.occupied], ['flight', 'seats', report.flight.seats], ['flight', 'phase', report.flight.phase]);
  rows.push(['checks', 'complete', report.checks.complete], ['checks', 'issues', report.checks.issues], ['checks', 'pending', report.checks.pending]);
  rows.push(['meals', 'served', report.meals.served], ['meals', 'not served', report.meals.passengers - report.meals.served]);
  rows.push(['meals', 'special served', report.meals.specialServed], ['meals', 'special total', report.meals.specialTotal]);
  for (const i of report.inventory) rows.push(['inventory remaining', i.label, i.onHand]);
  rows.push(['requests', 'created', report.requests.total], ['requests', 'resolved', report.requests.resolved]);
  rows.push(['requests', 'outstanding', report.requests.open + report.requests.inProgress]);
  rows.push(['requests', 'mean minutes to resolve', report.requests.meanResolutionMinutes?.toFixed(1) ?? '']);
  for (const l of report.logs) rows.push([`log ${l.type} ${l.status}`, l.location, l.description]);
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  download(`aerocabin-AB218-summary.csv`, 'text/csv', csv);
}
