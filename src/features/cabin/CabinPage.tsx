import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNav } from '../../app/nav';
import { useOps } from '../../app/store';
import { Icon } from '../../components/Icon';
import { Segmented } from '../../components/ui';
import { ZONES } from '../../domain/layout';
import { PassengerPanel } from './PassengerPanel';
import { Legend, SeatMap } from './SeatMap';
import { matchesFilter, seatInfoMap, type SeatFilter } from './seatStatus';

export function CabinPage() {
  const { state, manifest } = useOps();
  const { selectedSeat, selectSeat } = useNav();
  const [filter, setFilter] = useState<SeatFilter>('all');
  const [query, setQuery] = useState('');
  const mapRef = useRef<HTMLDivElement>(null);

  const info = useMemo(() => seatInfoMap(state, manifest), [state, manifest]);
  const labels = useMemo(() => new Map(state.items.map((i) => [i.id, i.code ? `${i.label} (${i.code})` : i.label])), [state.items]);
  const itemLabel = useCallback((id: string) => labels.get(id) ?? id, [labels]);

  const counts = useMemo(() => {
    const c = { outstanding: 0, special: 0, requests: 0 };
    for (const si of info.values()) {
      if (matchesFilter(si, 'outstanding')) c.outstanding++;
      if (matchesFilter(si, 'special')) c.special++;
      if (matchesFilter(si, 'requests')) c.requests++;
    }
    return c;
  }, [info]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return manifest.seats
      .filter((s) => s.id.toLowerCase() === q || s.id.toLowerCase().startsWith(q) || info.get(s.id)?.passenger?.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, manifest.seats, info]);

  // Scroll only the map container so the page, toolbar and panel stay where they are.
  const scrollMapTo = useCallback((el: HTMLElement | null | undefined, align: 'center' | 'start') => {
    const box = mapRef.current;
    if (!box || !el) return;
    const offset = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const top = align === 'center' ? offset - box.clientHeight / 2 + el.offsetHeight / 2 : offset - 8;
    box.scrollTo({ top: Math.max(0, top) });
  }, []);

  const scrollToSeat = useCallback(
    (id: string) => scrollMapTo(mapRef.current?.querySelector<HTMLElement>(`[data-seat="${id}"]`), 'center'),
    [scrollMapTo],
  );

  // When arriving from another screen with a seat selected, bring it into view.
  useEffect(() => {
    if (selectedSeat) scrollToSeat(selectedSeat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (id: string) => {
    selectSeat(id);
    setQuery('');
    scrollToSeat(id);
  };

  return (
    <div className={`cabin-page${selectedSeat ? ' has-selection' : ''}`}>
      <div className="map-column">
        <div className="map-toolbar">
          <div className="search">
            <Icon name="search" />
            <input
              type="search"
              placeholder="Seat or passenger name"
              aria-label="Search seat or passenger"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && results[0]) pick(results[0].id);
                if (e.key === 'Escape') setQuery('');
              }}
            />
            {query.trim() && (
              <ul className="search-results" role="listbox" aria-label="Search results">
                {results.length ? (
                  results.map((s) => (
                    <li key={s.id}>
                      <button type="button" role="option" aria-selected={false} onClick={() => pick(s.id)}>
                        <strong>{s.id}</strong>
                        <span>{info.get(s.id)?.passenger?.name ?? 'Empty seat'}</span>
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="no-results">No seat or passenger matches “{query.trim()}”.</li>
                )}
              </ul>
            )}
          </div>
          <Segmented
            label="Filter seats"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'All' },
              { id: 'special', label: 'Special meals', count: counts.special },
              { id: 'outstanding', label: 'Special not served', count: counts.outstanding },
              { id: 'requests', label: 'Open requests', count: counts.requests },
            ]}
          />
        </div>
        <div className="zone-nav" role="group" aria-label="Jump to section">
          {ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              className="btn btn-sm"
              onClick={() => scrollMapTo(document.getElementById(`zone-${z.id}`), 'start')}
            >
              {z.label}
            </button>
          ))}
        </div>
        <div className="map-scroll" ref={mapRef}>
          <SeatMap seats={manifest.seats} info={info} filter={filter} selected={selectedSeat} onSelect={selectSeat} itemLabel={itemLabel} />
        </div>
        <Legend />
      </div>
      <PassengerPanel seatId={selectedSeat} info={selectedSeat ? info.get(selectedSeat) : undefined} onClose={() => selectSeat(null)} itemLabel={itemLabel} />
    </div>
  );
}
