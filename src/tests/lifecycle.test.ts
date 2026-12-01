import { describe, expect, it } from 'vitest';
import { checkProgress, createLog, resolveLog, setCheckStatus } from '../domain/checks';
import { advancePhase } from '../domain/flight';
import { issueStock, serveMeal } from '../domain/inventory';
import { buildReport, outstandingWork } from '../domain/report';
import { createRequest, resolveRequest } from '../domain/requests';
import { ctx, freshState, manifest, must, plainSeat, stateIn } from './helpers';

describe('checks and logs', () => {
  it('tracks check progress, distinguishing issues from completions', () => {
    let s = freshState();
    const p0 = checkProgress(s);
    expect(p0.total).toBeGreaterThanOrEqual(6);
    s = must(s, setCheckStatus(s, 'check-2', 'complete', '', ctx()));
    expect(checkProgress(s).complete).toBe(p0.complete + 1);
    expect(setCheckStatus(s, 'check-4', 'issue', '', ctx()).ok).toBe(false);
    s = must(s, setCheckStatus(s, 'check-4', 'issue', 'Two juice cartons short', ctx()));
    expect(checkProgress(s).issues).toBe(p0.issues + 1);
    expect(s.logs).toHaveLength(2); // a note-only issue does not force a defect
  });

  it('can log a linked defect when an issue is noted', () => {
    let s = freshState();
    s = must(
      s,
      setCheckStatus(s, 'check-6', 'issue', '', ctx(), { description: 'Lavatory L3 tap leaking', location: 'Mid galley', locationKind: 'galley' }),
    );
    const check = s.checks.find((c) => c.id === 'check-6')!;
    expect(check.logId).toBeDefined();
    expect(s.logs.find((l) => l.id === check.logId)).toMatchObject({ type: 'defect', status: 'open' });
  });

  it('records and resolves log entries', () => {
    let s = freshState();
    s = must(s, createLog(s, { type: 'defect', locationKind: 'seat', location: '33c', description: 'Reading light faulty' }, ctx()));
    const log = s.logs.find((l) => l.location === '33C')!;
    expect(createLog(s, { type: 'note', locationKind: 'other', location: 'x', description: ' ' }, ctx()).ok).toBe(false);
    s = must(s, resolveLog(s, log.id, 'Bulb reseated', ctx(3)));
    expect(s.logs.find((l) => l.id === log.id)).toMatchObject({ status: 'resolved', resolutionNote: 'Bulb reseated' });
    expect(resolveLog(s, log.id, '', ctx()).ok).toBe(false);
  });
});

describe('lifecycle and report', () => {
  it('advances through phases, unlocking service step by step and preserving records', () => {
    let s = freshState();
    expect(s.flight.phase).toBe('preflight');
    expect(createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx()).ok).toBe(false);
    s = must(s, advancePhase(s, ctx(1)));
    s = must(s, createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx(1)));
    expect(serveMeal(s, manifest, '2A', ctx(2)).ok).toBe(false);
    s = must(s, advancePhase(s, ctx(2)));
    s = must(s, serveMeal(s, manifest, '2A', ctx(3)));
    s = must(s, advancePhase(s, ctx(4)));
    expect(s.flight.phase).toBe('post_flight');
    expect(s.flight.phaseLog.map((p) => p.phase)).toEqual(['preflight', 'boarding', 'in_flight', 'post_flight']);
    expect(advancePhase(s, ctx()).ok).toBe(false);
    expect(s.orders.find((o) => o.seatId === '2A')!.status).toBe('served');
    expect(s.requests).toHaveLength(1);
    expect(createRequest(s, manifest, { seatId: plainSeat(s), type: 'water' }, ctx()).ok).toBe(false);
  });

  it('report reflects recorded events and lists outstanding work', () => {
    let s = stateIn('in_flight');
    const seat = plainSeat(s);
    s = must(s, serveMeal(s, manifest, '2A', ctx()));
    s = must(s, issueStock(s, 'meal-pasta', 12, ctx()));
    s = must(s, createRequest(s, manifest, { seatId: seat, type: 'water' }, ctx(0)));
    s = must(s, createRequest(s, manifest, { seatId: seat, type: 'blanket' }, ctx(0)));
    s = must(s, resolveRequest(s, s.requests.at(-1)!.id, ctx(4)));

    const r = buildReport(s, manifest);
    expect(r.flight.seats).toBe(manifest.seats.length);
    expect(r.flight.occupied).toBe(manifest.passengers.length);
    expect(r.meals.mainsServed).toBe(12);
    expect(r.meals.specialServed).toBe(1);
    expect(r.meals.specialMeals.find((m) => m.seatId === '2A')!.served).toBe(true);
    expect(r.meals.servedByItem.find((m) => m.item === 'Tomato basil pasta')!.served).toBe(12);
    expect(r.meals.servedByItem.find((m) => m.item === 'Vegan meal')!.served).toBe(1);
    expect(r.requests).toMatchObject({ total: 2, resolved: 1 });
    expect(r.requests.meanResolutionMinutes).toBeCloseTo(4);
    const pasta = r.inventory.find((i) => i.id === 'meal-pasta')!;
    expect(pasta.onHand).toBe(pasta.loaded - 12);
    expect(r.openLogs).toBe(2);
    expect(r.checks.outstanding.length).toBe(r.checks.total - r.checks.complete);

    const out = outstandingWork(s, manifest);
    expect(out.map((o) => o.area)).toEqual(expect.arrayContaining(['checks', 'meals', 'requests', 'logs']));
    expect(out.find((o) => o.area === 'meals')!.text).toBe(`${r.meals.specialTotal - 1} special meals not served`);
  });
});
