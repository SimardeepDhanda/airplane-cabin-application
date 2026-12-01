import { useState } from 'react';
import { Icon } from '../components/Icon';
import { ConfirmModal, Modal } from '../components/Modal';
import { checkProgress } from '../domain/checks';
import { advancePhase, nextPhase, PHASES } from '../domain/flight';
import { mealProgress } from '../domain/inventory';
import type { Phase } from '../domain/types';
import { outstandingWork } from '../domain/report';
import { useNav } from './nav';
import { useOfflineReadiness, useOnline } from './pwa';
import { useOps } from './store';

export function Header() {
  const { state, theme, setTheme, dbReady } = useOps();
  const online = useOnline();
  const readiness = useOfflineReadiness(dbReady);
  const meals = mealProgress(state);
  const checks = checkProgress(state);
  const openReq = state.requests.filter((r) => r.status !== 'resolved').length;
  const f = state.flight;

  return (
    <header className="header">
      <div className="header-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><Icon name="plane" size={20} /></span>
          <span className="wordmark">AeroCabin</span>
          <span className="demo-label" title="Fictional demo flight. Not airline software.">Demo flight</span>
        </div>
        <div className="flight-id">
          <strong>{f.number}</strong>
          <span>{f.origin.code} → {f.destination.code}</span>
          <span className="muted hide-sm">{f.aircraft}</span>
          <span className="muted hide-md">Dep {f.departureLocal} · Arr {f.arrivalLocal}</span>
        </div>
        <div className="header-tools">
          <ConnectionStatus online={online} readiness={readiness} />
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <ResetButton />
        </div>
      </div>
      <div className="header-bottom">
        <PhaseSteps />
        <div className="progress-chips" aria-label="Cabin progress">
          <span className="chip"><Icon name="star" size={15} /> Special meals {meals.specialServed}/{meals.specialTotal}</span>
          <span className="chip"><Icon name="bell" size={15} /> {openReq} open request{openReq === 1 ? '' : 's'}</span>
          <span className="chip"><Icon name="check" size={15} /> Checks {checks.resolved}/{checks.total}</span>
        </div>
      </div>
    </header>
  );
}

function ConnectionStatus({ online, readiness }: { online: boolean; readiness: ReturnType<typeof useOfflineReadiness> }) {
  const label = online ? 'Online' : 'Offline';
  const ready = readiness === 'ready';
  const title = ready
    ? 'App and flight data are stored on this device and work without a connection.'
    : readiness === 'checking'
      ? 'Preparing offline use…'
      : 'Offline use is only available in the installed production build.';
  return (
    <span className={`conn ${online ? 'conn-on' : 'conn-off'}`} title={title} data-testid="connection-status">
      <span className="dot" aria-hidden="true" />
      {label}
      <span className="sep" aria-hidden="true">·</span>
      <span data-testid="offline-ready">{ready ? 'Offline ready' : readiness === 'checking' ? 'Preparing offline…' : 'Offline not available'}</span>
    </span>
  );
}

const PHASE_MESSAGE: Record<Phase, { title: string; text: string }> = {
  preflight: {
    title: 'Preflight',
    text: 'No passengers on board yet. Finish cabin checks and confirm catering, then start boarding.',
  },
  boarding: {
    title: 'Boarding',
    text: 'Passengers are boarding. Service requests are open. Meal service starts once in flight.',
  },
  in_flight: {
    title: 'In flight',
    text: 'Meal and drink service is open.',
  },
  post_flight: {
    title: 'Flight complete',
    text: 'Records are read-only. Review and export the summary.',
  },
};

function PhaseSteps() {
  const { state } = useOps();
  const phase = state.flight.phase;
  const idx = PHASES.findIndex((x) => x.id === phase);
  return (
    <ol className="phase-steps" aria-label="Flight phase">
      {PHASES.map((p, i) => {
        const status = i < idx ? 'done' : i === idx ? 'current' : 'todo';
        return (
          <li key={p.id} className={`phase-step ${status}`} aria-current={status === 'current' ? 'step' : undefined}>
            {status === 'done' && <Icon name="check" size={13} />}
            {p.label}
          </li>
        );
      })}
    </ol>
  );
}

/** Prominent banner saying which phase the flight is in and what that allows. */
export function PhaseBanner() {
  const { state, manifest, run } = useOps();
  const { setTab } = useNav();
  const [open, setOpen] = useState(false);
  const phase = state.flight.phase;
  const next = nextPhase(phase);
  const current = PHASES.find((p) => p.id === phase)!;
  const finishing = next === 'post_flight';
  const outstanding = finishing ? outstandingWork(state, manifest) : [];
  const checks = checkProgress(state);

  return (
    <div className={`phase-banner phase-${phase}`} role="status" data-testid="phase-banner">
      <div className="phase-banner-text">
        <strong>{PHASE_MESSAGE[phase].title}</strong>
        <span>{PHASE_MESSAGE[phase].text}</span>
      </div>
      {next && (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>
          {current.advanceLabel}
        </button>
      )}
      {open && !finishing && (
        <ConfirmModal
          title={current.advanceLabel!}
          confirmLabel={`Move to ${PHASES.find((p) => p.id === next)!.label.toLowerCase()}`}
          onClose={() => setOpen(false)}
          onConfirm={async () => {
            const err = await run((s, ctx) => advancePhase(s, ctx), `Phase: ${PHASES.find((p) => p.id === next)!.label}`);
            if (!err) setOpen(false);
          }}
        >
          {phase === 'preflight' && checks.pending > 0 && (
            <p className="warn-text"><Icon name="alert" size={16} /> {checks.pending} preflight check{checks.pending === 1 ? ' is' : 's are'} still pending.</p>
          )}
          {phase === 'preflight' && <p>Passengers can board and service requests open. Meal service starts once in flight.</p>}
          {phase === 'boarding' && <p>Meal and drink service opens once in flight.</p>}
          <p className="muted small">All records are kept. Phases cannot be moved back.</p>
        </ConfirmModal>
      )}
      {open && finishing && (
        <Modal
          title="Complete flight?"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" type="button" onClick={() => setOpen(false)}>Keep working</button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={async () => {
                  const err = await run((s, ctx) => advancePhase(s, ctx), 'Flight completed');
                  if (!err) {
                    setOpen(false);
                    setTab('summary');
                  }
                }}
              >
                Complete flight
              </button>
            </>
          }
        >
          {outstanding.length ? (
            <>
              <p className="warn-text"><Icon name="alert" size={16} /> Outstanding work will be recorded as open in the summary:</p>
              <ul className="plain-list">
                {outstanding.map((o) => <li key={o.text}>{o.text}</li>)}
              </ul>
            </>
          ) : (
            <p>No outstanding work recorded.</p>
          )}
          <p className="muted small">After completion, records become read-only and the summary is final. This is a demo record, not a clearance.</p>
        </Modal>
      )}
    </div>
  );
}

function ResetButton() {
  const { resetDemo } = useOps();
  const { setTab, selectSeat } = useNav();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(true)}>
        Reset demo
      </button>
      {open && (
        <ConfirmModal
          title="Reset demo data?"
          confirmLabel="Reset demo"
          danger
          onClose={() => setOpen(false)}
          onConfirm={async () => {
            await resetDemo();
            selectSeat(null);
            setTab('cabin');
            setOpen(false);
          }}
        >
          <p>All orders, requests, checks and log entries on this device are replaced with the original demo scenario. This is for the demo only.</p>
        </ConfirmModal>
      )}
    </>
  );
}
