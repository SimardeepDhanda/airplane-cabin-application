import { describe, expect, it } from 'vitest';
import {
  assignRequest, createRequest, openRequestsBySeat, requestMetrics, resolveRequest, startRequest, toggleFlag,
} from '../domain/requests';
import { ctx, emptySeat, manifest, must, plainSeat, stateIn } from './helpers';

describe('service requests', () => {
  it('creates, assigns, starts and resolves a request with timestamps', () => {
    let s = stateIn('boarding');
    const seat = plainSeat(s);
    s = must(s, createRequest(s, manifest, { seatId: seat.toLowerCase(), type: 'water', note: ' Still ' }, ctx(0)));
    const req = s.requests.find((r) => r.seatId === seat)!;
    expect(req).toMatchObject({ status: 'open', note: 'Still', flagged: false });
    expect(openRequestsBySeat(s).get(seat)).toHaveLength(1);

    s = must(s, assignRequest(s, req.id, 'R. Silva'));
    s = must(s, startRequest(s, req.id, ctx(2)));
    expect(s.requests.find((r) => r.id === req.id)).toMatchObject({ status: 'in_progress', assignee: 'R. Silva' });
    s = must(s, resolveRequest(s, req.id, ctx(10)));
    const done = s.requests.find((r) => r.id === req.id)!;
    expect(done.status).toBe('resolved');
    expect(done.createdAt).toBe(ctx(0).now);
    expect(done.startedAt).toBe(ctx(2).now);
    expect(done.resolvedAt).toBe(ctx(10).now);
    expect(openRequestsBySeat(s).has(seat)).toBe(false);
  });

  it('cannot create requests before boarding', () => {
    const s = stateIn('preflight');
    expect(s.requests).toHaveLength(0);
    const r = createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx());
    expect(r.ok).toBe(false);
  });

  it('rejects invalid transitions', () => {
    let s = stateIn('boarding');
    s = must(s, createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx()));
    const id = s.requests[0].id;
    s = must(s, resolveRequest(s, id, ctx()));
    expect(resolveRequest(s, id, ctx()).ok).toBe(false);
    expect(startRequest(s, id, ctx()).ok).toBe(false);
    expect(assignRequest(s, id, 'A. Moreau').ok).toBe(false);
    expect(toggleFlag(s, id).ok).toBe(false);
    expect(startRequest(s, 'missing', ctx()).ok).toBe(false);
  });

  it('rejects requests for empty or unknown seats', () => {
    const s = stateIn('boarding');
    expect(createRequest(s, manifest, { seatId: emptySeat(), type: 'water' }, ctx()).ok).toBe(false);
    expect(createRequest(s, manifest, { seatId: '99Z', type: 'water' }, ctx()).ok).toBe(false);
  });

  it('computes metrics only from recorded events', () => {
    let s = stateIn('boarding');
    expect(requestMetrics(s).meanResolutionMinutes).toBeNull();
    const seat = plainSeat(s);
    s = must(s, createRequest(s, manifest, { seatId: seat, type: 'blanket' }, ctx(0)));
    const id = s.requests.find((r) => r.seatId === seat)!.id;
    s = must(s, resolveRequest(s, id, ctx(6)));
    s = must(s, createRequest(s, manifest, { seatId: seat, type: 'water' }, ctx(10)));
    s = must(s, resolveRequest(s, s.requests.at(-1)!.id, ctx(12)));
    const m = requestMetrics(s);
    expect(m.meanResolutionMinutes).toBeCloseTo(4);
    expect(m.resolved).toBe(2);
    expect(m.open + m.inProgress + m.resolved).toBe(m.total);
  });
});
