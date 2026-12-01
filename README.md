# AeroCabin

An offline-first cabin crew workspace for an iPad. Cabin crew can review passengers on a seat map, run meal service against galley stock, work a queue of service requests, record cabin checks and defects, and produce a post-flight summary. Everything keeps working with no connection.

> **Demo only.** AB218 is a fictional flight with synthetic passengers. AeroCabin is an independent portfolio prototype. It is not affiliated with any airline and is not approved for real flight operations. Please don't enter real passenger or confidential information.

![Cabin map in flight with passenger panel](docs/screenshots/cabin-light.png)

![Preflight banner: no passengers on board yet](docs/screenshots/preflight.png)

## The problem

Cabin crew still juggle paper manifests, galley sheets and verbal handovers. Several airlines have moved this work onto tablets (Emirates One Device, Etihad SkyPad, Air India CE Plus and Lufthansa's digital preflight checks are public examples). A tool like this has to keep working at 38,000 ft, where connectivity is unreliable or absent. AeroCabin explores that problem at portfolio scale: one flight, one device, no backend.

## Features

- **Cabin map.** Illustrative Boeing 787-9 layout: business 1-2-1, premium economy 2-3-2 and economy 3-3-3, 283 seats and 260 passengers. Galleys, lavatories and doors are marked. Tap a seat to see the passenger, their meal and open requests. Search by seat or name, filter to outstanding meals, special meals or open requests, and jump between sections. Status is shown with icons and labels as well as colour.
- **Meal service and galley.** Only special-meal preorders are tracked per passenger. Each one is reserved for its passenger, marked served from the seat, and can be corrected with a reason. Main meals, drinks and supplies are recorded as galley counts ("Record served: 30 chicken"), so crew don't log every tray. A mistaken count can be undone. Galley stock shows loaded, adjusted, used, on hand, reserved and available. Stock can be adjusted with a reason, and low or out-of-stock items are flagged.
- **Service requests.** Create requests from the map or the queue. Assign them to crew, flag them for attention, start them and resolve them. Open counts appear on each seat. Mean time to resolution is calculated from recorded timestamps.
- **Checks and logs.** An eight-item illustrative preflight checklist. Each item can be complete or have an issue noted, optionally with a linked defect. There is also a defect and operational-note log with resolution notes.
- **Flight lifecycle.** Preflight, Boarding, In flight and Post-flight, shown in a coloured banner under the tabs that says what the phase allows and has the button for the next step. The phase controls what crew can do. In preflight nobody is on board, so only checks, logs and stock corrections are possible. Boarding opens service requests and drink/supply issues. Meal service opens in flight. The app warns about pending checks before boarding and lists outstanding work before the flight is completed. Records are kept at every phase and become read-only once the flight is complete.
- **Summary.** A live preview, then a final post-flight report built entirely from local records. It includes a crew handover note, a print-friendly layout, and JSON and CSV export.
- **Light and dark themes**, saved on the device. Touch targets are at least 44 px, and keyboard focus is clearly visible.
- **Demo reset.** It asks for confirmation, then restores the original scenario.

| Requests | Meals & galley |
| --- | --- |
| ![Request queue](docs/screenshots/requests.png) | ![Galley inventory](docs/screenshots/galley.png) |
| **Checks & logs** | **Dark mode** |
| ![Checks and logs](docs/screenshots/checks-logs.png) | ![Dark mode](docs/screenshots/cabin-dark.png) |

## Offline architecture

```
React UI  ──►  domain/ (pure rules, return change sets)  ──►  data/repository (Dexie, one IndexedDB transaction per action)
   ▲                                                                       │
   └──────────────── reload state from IndexedDB after each commit ◄───────┘
Service worker (Workbox) precaches the app shell, icons and the bundled demo data.
```

- **Persistence.** All operational records live in IndexedDB through Dexie. This covers the flight phase, special-meal orders, inventory usage, adjustments, requests, checks, logs, the handover note and the theme. React holds view state only.
- **Atomic writes.** Each action, such as marking a special meal served (order plus usage record), is one IndexedDB transaction. The UI updates only after the commit succeeds. Failures show an error and leave the form input in place.
- **Derived numbers.** No counters are stored. On hand is loaded plus adjustments minus consumption. Available is on hand minus holds from unserved special-meal preorders. A preorder holds a unit, and serving turns that hold into one consumed unit, so nothing is counted twice. All business rules live in `src/domain/` and are unit tested.
- **Seeding.** The demo flight is generated deterministically from the layout. It is written once, only when no database exists, so an ordinary reload never resets data. Schema changes use Dexie upgrades that keep existing records (v2 converted old per-seat main-meal orders into galley counts). Seeded timestamps are fixed offsets from the moment of seeding, so response times stay realistic.
- **Offline readiness.** The header shows the browser's connection state. It says **Offline ready** only after three things are verified: a service worker controls the page, the app shell is in the cache, and local data has loaded.
- **No external requests.** System fonts, inline SVG icons and bundled data mean the app needs no network after install. The offline browser test checks this.

```
src/
  app/          shell, header, navigation, store, PWA status
  domain/       types and business rules (inventory, requests, checks, lifecycle, report)
  data/         Dexie schema, repository, deterministic seed
  features/     cabin map, service, checks & logs, summary
  components/   shared UI primitives
  tests/        Vitest unit and IndexedDB tests
e2e/            Playwright browser tests against the production build
```

## Run it

Requires Node 20.19 or later.

```bash
npm install
npm run dev          # development server (service worker disabled)
npm run build        # type-check and production build to dist/
npm run preview      # serve the production build on http://localhost:4173
npm test             # unit and IndexedDB tests (Vitest + fake-indexeddb)
npm run test:e2e     # browser tests (Playwright, builds and previews automatically)
```

Before the first browser test run, install a browser with `npx playwright install chromium`. To use an existing Chromium instead, set `PW_CHROMIUM_PATH=/path/to/chrome`.

### Tests

- **Unit (36 tests).** Manifest integrity and stability (unique seats, counts from the layout, no duplicate passengers). Special-meal holds, serving once, duplicate and empty-seat rejection, corrections. Galley counts and undo. Adjustments that cannot go negative or break holds. Phase rules: no requests before boarding, no meals before the flight is in the air, nothing after completion. Request transitions and metrics. Checks, logs, lifecycle and report values. IndexedDB seeding once, reload persistence, atomic commits, reset, and the v1 to v2 schema migration.
- **Browser (10 tests, iPad landscape 1180×820 and portrait 820×1180).** Preflight banner and blocked service. A full preflight-to-boarding-to-in-flight-to-summary workflow including completing the flight. Search and filters. Correction and stock adjustment. Persistence, theme and reset. Offline reload after the first online visit, offline edits surviving reload and reopen, and no external requests. Touch-target size and keyboard selection.

## Deploy (Vercel)

The repo includes `vercel.json`. To deploy, import the GitHub repo at [vercel.com/new](https://vercel.com/new) and keep the default settings. Vercel detects Vite, runs `npm run build` and serves `dist/` over HTTPS, which service workers require. Every push to `main` redeploys.

## Install on iPad

1. Open the site in Safari while online.
2. Tap **Share > Add to Home Screen**.
3. Open AeroCabin from the Home Screen once while online, and wait for **Offline ready** in the header.
4. From then on it works in airplane mode, and changes persist when the app is closed and reopened.

## Limitations

- Data lives only in this browser on this device. It is not backed up or shared, and two browsers do not see each other's data. Clearing website data, or the OS evicting storage, removes it.
- The app can't be opened offline for the very first time. One online visit is needed.
- Automated tests run in Chromium. The installed Home Screen app on a real iPad (Safari/WebKit, airplane mode) still needs a manual check.
- The seat layout, catering quantities and checklist are illustrative. They are not an airline configuration or procedure. Special meals are labels only, with no allergy or dietary guarantees.
- The demo covers one flight, one pooled galley and one main meal service.
- Deviation from the original brief: main meals are not tracked per passenger (crew found per-tray logging impractical); only special meals are. The demo also starts with no service requests because nobody has boarded in preflight.

## Future synchronization (design only, not implemented)

In production, each crew device would keep its local store and sync with an onboard server over cabin Wi-Fi, which would forward updates to ground systems when connected. That design needs authenticated devices; versioned operations with unique IDs; a retry queue with idempotent server processing; conflict detection, especially for shared galley inventory, where two devices could serve the last unit; and proper access control and data protection for passenger information. None of this is in the current build.
