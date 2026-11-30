import { useMemo, useState } from 'react';
import { useNav } from '../../app/nav';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { Badge, EmptyState, formatTime, Segmented } from '../../components/ui';
import { isFlightClosed } from '../../domain/flight';
import { adjustStock, allStock, issueStock, mealProgress, serveMeal, type StockLevel } from '../../domain/inventory';
import { compareSeatIds, ZONES } from '../../domain/layout';
import type { ZoneId } from '../../domain/types';

const CATEGORY_LABEL = { meal: 'Main meal', special: 'Special meal', drink: 'Drink', supply: 'Supply' } as const;

export function GalleyView() {
  const { state, manifest } = useOps();
  const stock = allStock(state);
  const progress = mealProgress(state, manifest);
  const [dialog, setDialog] = useState<{ kind: 'adjust' | 'issue'; item: StockLevel } | null>(null);
  const closed = isFlightClosed(state);
  const alerts = stock.filter((s) => s.status !== 'ok' && s.item.category !== 'special');

  return (
    <div className="split">
      <div className="grow stack">
        <WaitingList />
        <section className="card" aria-labelledby="inv-h">
          <div className="card-head">
            <h2 id="inv-h">Galley inventory</h2>
            {alerts.length > 0 && (
              <span className="warn-text small"><Icon name="alert" size={15} /> {alerts.map((a) => `${a.item.label} ${a.status === 'out' ? 'out' : 'low'}`).join(' · ')}</span>
            )}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="num">Loaded</th>
                  <th scope="col" className="num">Adj.</th>
                  <th scope="col" className="num">Used</th>
                  <th scope="col" className="num">On hand</th>
                  <th scope="col" className="num">Reserved</th>
                  <th scope="col" className="num">Available</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {stock.map((s) => (
                  <tr key={s.item.id} data-testid={`stock-${s.item.id}`}>
                    <th scope="row">
                      <div className="item-name">{s.item.label}{s.item.code && <span className="muted"> {s.item.code}</span>}</div>
                      <div className="muted small">{CATEGORY_LABEL[s.item.category]}</div>
                    </th>
                    <td className="num">{s.loaded}</td>
                    <td className="num">{s.adjusted > 0 ? `+${s.adjusted}` : s.adjusted || '–'}</td>
                    <td className="num">{s.used}</td>
                    <td className="num">{s.onHand}</td>
                    <td className="num">{s.reserved || '–'}</td>
                    <td className="num" data-testid="available">
                      <strong>{s.available}</strong>{' '}
                      {s.item.category !== 'special' && s.status === 'out' && <Badge tone="danger">Out</Badge>}
                      {s.item.category !== 'special' && s.status === 'low' && <Badge tone="warn">Low</Badge>}
                    </td>
                    <td className="actions-cell">
                      {!closed && (
                        <>
                          {(s.item.category === 'drink' || s.item.category === 'supply') && (
                            <button type="button" className="btn btn-sm" onClick={() => setDialog({ kind: 'issue', item: s })}>Issue</button>
                          )}
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDialog({ kind: 'adjust', item: s })}>Adjust</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Reserved units are held for ordered or preordered meals. Special meals can only go to their preorder passengers.</p>
        </section>
      </div>
      <aside className="side-col">
        <section className="card" aria-labelledby="meal-prog-h">
          <h2 id="meal-prog-h">Meal service</h2>
          <dl className="stats">
            <div><dt>Served</dt><dd>{progress.served}/{progress.passengers}</dd></div>
            <div><dt>Ordered, waiting</dt><dd>{progress.ordered}</dd></div>
            <div><dt>No order yet</dt><dd>{progress.notOrdered}</dd></div>
            <div><dt>Special meals served</dt><dd>{progress.specialServed}/{progress.specialTotal}</dd></div>
          </dl>
        </section>
        <StockLog />
      </aside>
      {dialog?.kind === 'adjust' && <AdjustDialog level={dialog.item} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'issue' && <IssueDialog level={dialog.item} onClose={() => setDialog(null)} />}
    </div>
  );
}

function WaitingList() {
  const { state, manifest, run } = useOps();
  const { showSeat } = useNav();
  const closed = isFlightClosed(state);
  const [zone, setZone] = useState<ZoneId | 'all'>('all');
  const [mode, setMode] = useState<'ordered' | 'none'>('ordered');
  const labels = new Map(state.items.map((i) => [i.id, i.code ?? i.label]));

  const rows = useMemo(() => {
    const orders = new Map(state.orders.map((o) => [o.seatId, o]));
    return manifest.passengers
      .filter((p) => zone === 'all' || manifest.seatById.get(p.seatId)!.zone === zone)
      .map((p) => ({ p, o: orders.get(p.seatId) }))
      .filter(({ o }) => (mode === 'ordered' ? o?.status === 'ordered' : !o))
      .sort((a, b) => compareSeatIds(a.p.seatId, b.p.seatId));
  }, [state.orders, manifest, zone, mode]);

  const [limit, setLimit] = useState(12);
  return (
    <section className="card" aria-labelledby="wait-h">
      <div className="card-head">
        <h2 id="wait-h">Waiting for service</h2>
        <Segmented label="Waiting list" value={mode} onChange={setMode} options={[{ id: 'ordered', label: 'Ordered' }, { id: 'none', label: 'No order' }]} />
      </div>
      <div className="row-gap wrap">
        <Segmented
          label="Zone"
          value={zone}
          onChange={setZone}
          options={[{ id: 'all', label: 'All zones' }, ...ZONES.map((z) => ({ id: z.id, label: z.label }))]}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState title={mode === 'ordered' ? 'No orders waiting' : 'Everyone has an order'} />
      ) : (
        <>
          <ul className="wait-list">
            {rows.slice(0, limit).map(({ p, o }) => (
              <li key={p.id}>
                <button type="button" className="seat-chip" onClick={() => showSeat(p.seatId)} aria-label={`Show seat ${p.seatId} on map`}>{p.seatId}</button>
                <span className="grow">{p.name}</span>
                {p.preorderItemId && <Badge tone="special" icon="star">{labels.get(p.preorderItemId)}</Badge>}
                {o && !o.preorder && <span className="muted">{labels.get(o.itemId)}</span>}
                {o && !closed && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => run((s, c) => serveMeal(s, manifest, p.seatId, c), `Served ${p.seatId}`)}>
                    Mark served
                  </button>
                )}
                {!o && !closed && (
                  <button type="button" className="btn btn-sm" onClick={() => showSeat(p.seatId)}>Take order</button>
                )}
              </li>
            ))}
          </ul>
          {rows.length > limit && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLimit((l) => l + 24)}>
              Show more ({rows.length - limit} remaining)
            </button>
          )}
        </>
      )}
    </section>
  );
}

function StockLog() {
  const { state } = useOps();
  const labels = new Map(state.items.map((i) => [i.id, i.label]));
  const entries = [
    ...state.adjustments.map((a) => ({ id: a.id, at: a.at, text: `${a.delta > 0 ? '+' : ''}${a.delta} ${labels.get(a.itemId)}`, detail: a.reason, kind: 'Adjustment' })),
    ...state.usages.filter((u) => u.kind === 'issued').map((u) => ({ id: u.id, at: u.at, text: `${u.qty} ${labels.get(u.itemId)}`, detail: u.seatId ? `Seat ${u.seatId}` : '', kind: 'Issued' })),
    ...state.usages.filter((u) => u.reversedAt).map((u) => ({ id: `${u.id}-rev`, at: u.reversedAt!, text: `${labels.get(u.itemId)} returned (${u.seatId})`, detail: u.reversalReason ?? '', kind: 'Correction' })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="card" aria-labelledby="stocklog-h">
      <h2 id="stocklog-h">Stock record</h2>
      {entries.length === 0 ? (
        <p className="muted">No adjustments or issues yet.</p>
      ) : (
        <ul className="log-mini">
          {entries.slice(0, 30).map((e) => (
            <li key={e.id}>
              <span className="muted small">{formatTime(e.at)} · {e.kind}</span>
              <span>{e.text}</span>
              {e.detail && <span className="muted small">{e.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const ADJUST_REASONS = ['Damaged item', 'Corrected catering count', 'Additional loading', 'Expired item'];

function AdjustDialog({ level, onClose }: { level: StockLevel; onClose: () => void }) {
  const { run } = useOps();
  const [direction, setDirection] = useState<'remove' | 'add'>('remove');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState(ADJUST_REASONS[0]);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={`Adjust ${level.item.label}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const n = Number(qty);
              const delta = direction === 'remove' ? -n : n;
              const err = await run((s, c) => adjustStock(s, level.item.id, delta, reason, c), 'Adjustment recorded');
              setError(err);
              if (!err) onClose();
            }}
          >
            Record adjustment
          </button>
        </>
      }
    >
      <p className="muted">On hand {level.onHand} · reserved {level.reserved} · available {level.available}</p>
      <Segmented label="Direction" value={direction} onChange={setDirection} options={[{ id: 'remove', label: 'Remove' }, { id: 'add', label: 'Add' }]} />
      <label className="field">
        <span>Quantity</span>
        <input type="number" inputMode="numeric" min={1} step={1} value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <label className="field">
        <span>Reason</span>
        <input list="adjust-reasons" value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} />
        <datalist id="adjust-reasons">{ADJUST_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}

function IssueDialog({ level, onClose }: { level: StockLevel; onClose: () => void }) {
  const { run, manifest } = useOps();
  const [qty, setQty] = useState('1');
  const [seat, setSeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={`Issue ${level.item.label}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const s = seat.trim().toUpperCase();
              if (s && !manifest.seatById.has(s)) {
                setError(`Seat ${s} does not exist.`);
                return;
              }
              const err = await run((st, c) => issueStock(st, level.item.id, Number(qty), c, s || undefined), 'Issue recorded');
              setError(err);
              if (!err) onClose();
            }}
          >
            Record issue
          </button>
        </>
      }
    >
      <p className="muted">Available {level.available}</p>
      <label className="field">
        <span>Quantity</span>
        <input type="number" inputMode="numeric" min={1} step={1} value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <label className="field">
        <span>Seat (optional)</span>
        <input value={seat} maxLength={4} onChange={(e) => setSeat(e.target.value.toUpperCase())} placeholder="e.g. 31C" />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}
