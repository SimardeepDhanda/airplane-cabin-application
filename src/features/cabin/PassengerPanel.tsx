import { useState } from 'react';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { Badge, EmptyState, formatTime } from '../../components/ui';
import { isFlightClosed } from '../../domain/flight';
import { cancelOrder, correctServed, placeOrder, serveMeal, stockLevel } from '../../domain/inventory';
import { CABIN_LABEL } from '../../domain/layout';
import { createRequest, REQUEST_LABEL, REQUEST_TYPES, resolveRequest, startRequest } from '../../domain/requests';
import type { RequestType } from '../../domain/types';
import type { SeatInfo } from './seatStatus';

interface Props {
  seatId: string | null;
  info?: SeatInfo;
  onClose: () => void;
  itemLabel: (id: string) => string;
}

export function PassengerPanel({ seatId, info, onClose, itemLabel }: Props) {
  const { manifest } = useOps();
  if (!seatId || !info) {
    return (
      <aside className="panel panel-idle" aria-label="Passenger details">
        <EmptyState title="Select a seat">Tap a seat to see the passenger, meal and requests.</EmptyState>
      </aside>
    );
  }
  const seat = manifest.seatById.get(seatId)!;
  return (
    <aside className="panel" aria-label={`Seat ${seatId} details`}>
      <div className="panel-head">
        <div>
          <div className="panel-seat">{seatId}</div>
          <div className="muted small">{CABIN_LABEL[seat.cabin]}{seat.zone === 'economy_fwd' ? ' · forward section' : seat.zone === 'economy_aft' ? ' · aft section' : ''}</div>
        </div>
        <button type="button" className="icon-btn" aria-label="Close passenger details" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {info.passenger ? (
        <PassengerDetails seatId={seatId} info={info} itemLabel={itemLabel} />
      ) : (
        <EmptyState title="Empty seat">No passenger is assigned to {seatId}.</EmptyState>
      )}
    </aside>
  );
}

function PassengerDetails({ seatId, info, itemLabel }: { seatId: string; info: SeatInfo; itemLabel: (id: string) => string }) {
  const { state, manifest, run } = useOps();
  const closed = isFlightClosed(state);
  const pax = info.passenger!;
  const order = info.order;
  const [correcting, setCorrecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reqType, setReqType] = useState<RequestType | null>(null);
  const [reqNote, setReqNote] = useState('');
  const mains = state.items.filter((i) => i.category === 'meal').sort((a, b) => a.sort - b.sort);

  return (
    <div className="panel-body">
      <h2 className="pax-name">{pax.name}</h2>
      <div className="badges">
        {info.special && <Badge tone="special" icon="star">Special meal · {itemLabel(pax.preorderItemId!)}</Badge>}
        {pax.assistance && <Badge tone="info" icon="person">{pax.assistance}</Badge>}
      </div>

      <section className="panel-section" aria-labelledby="meal-h">
        <h3 id="meal-h">Meal</h3>
        {!order && <p className="muted">No order yet.</p>}
        {order && order.status === 'ordered' && (
          <p>
            <Badge tone="warn" icon="meal">Ordered</Badge> {itemLabel(order.itemId)}
            {order.preorder && <span className="muted small"> · preordered</span>}
          </p>
        )}
        {order && order.status === 'served' && (
          <p>
            <Badge tone="ok" icon="check">Served {formatTime(order.servedAt)}</Badge> {itemLabel(order.itemId)}
          </p>
        )}
        {!closed && (
          <div className="action-row">
            {order?.status === 'ordered' && (
              <button type="button" className="btn btn-primary" onClick={() => run((s, c) => serveMeal(s, manifest, seatId, c), `Served ${seatId}`)}>
                <Icon name="check" /> Mark served
              </button>
            )}
            {!info.special && order?.status !== 'served' &&
              mains.map((m) => {
                const avail = stockLevel(state, m.id).available;
                const current = order?.itemId === m.id;
                if (current) return null;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="btn btn-order"
                    disabled={avail < 1}
                    onClick={() => run((s, c) => placeOrder(s, manifest, seatId, m.id, c), `${seatId}: ${m.label}`)}
                  >
                    {order ? 'Change to' : 'Order'} {m.label}
                    <span className="muted small">{avail < 1 ? 'Out' : `${avail} left`}</span>
                  </button>
                );
              })}
            {order?.status === 'ordered' && !order.preorder && (
              <button type="button" className="btn btn-ghost" onClick={() => run((s) => cancelOrder(s, seatId), 'Order cancelled')}>
                Cancel order
              </button>
            )}
            {order?.status === 'served' && (
              <button type="button" className="btn btn-ghost" onClick={() => setCorrecting(true)}>
                <Icon name="undo" /> Correct
              </button>
            )}
          </div>
        )}
      </section>

      <section className="panel-section" aria-labelledby="req-h">
        <h3 id="req-h">Open requests</h3>
        {info.openRequests.length === 0 && <p className="muted">None.</p>}
        <ul className="req-list">
          {info.openRequests.map((r) => (
            <li key={r.id} className="req-item">
              <div>
                <strong>{REQUEST_LABEL[r.type]}</strong>
                {r.flagged && <Badge tone="danger" icon="flag">Attention</Badge>}
                <div className="muted small">
                  {r.status === 'in_progress' ? 'In progress' : 'Open'} · {formatTime(r.createdAt)}
                  {r.assignee && ` · ${r.assignee}`}
                  {r.note && ` · ${r.note}`}
                </div>
              </div>
              {!closed && (
                <div className="row-gap">
                  {r.status === 'open' && (
                    <button type="button" className="btn btn-sm" onClick={() => run((s, c) => startRequest(s, r.id, c), 'Request started')}>
                      Start
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => run((s, c) => resolveRequest(s, r.id, c), 'Request resolved')}>
                    Resolve
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!closed && (
          <>
            <div className="chip-picker" role="group" aria-label="New request type">
              {REQUEST_TYPES.map((t) => (
                <button key={t.id} type="button" className="btn btn-sm" aria-pressed={reqType === t.id} onClick={() => setReqType(reqType === t.id ? null : t.id)}>
                  <Icon name="plus" size={14} /> {t.label}
                </button>
              ))}
            </div>
            {reqType && (
              <form
                className="inline-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const err = await run((s, c) => createRequest(s, manifest, { seatId, type: reqType, note: reqNote }, c), `${REQUEST_LABEL[reqType]} request added`);
                  if (!err) {
                    setReqType(null);
                    setReqNote('');
                  }
                }}
              >
                <input aria-label="Request note (optional)" placeholder="Note (optional)" maxLength={140} value={reqNote} onChange={(e) => setReqNote(e.target.value)} />
                <button type="submit" className="btn btn-primary">Create request</button>
              </form>
            )}
          </>
        )}
      </section>

      {correcting && order && (
        <Modal
          title={`Correct served meal · ${seatId}`}
          onClose={() => setCorrecting(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setCorrecting(false)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const err = await run((s, c) => correctServed(s, seatId, reason, c), 'Correction recorded');
                  if (!err) {
                    setCorrecting(false);
                    setReason('');
                  }
                }}
              >
                Record correction
              </button>
            </>
          }
        >
          <p>The meal returns to stock and stays ordered for {seatId}.</p>
          <label className="field">
            <span>Reason</span>
            <input autoFocus value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Marked served by mistake" />
          </label>
        </Modal>
      )}
    </div>
  );
}
