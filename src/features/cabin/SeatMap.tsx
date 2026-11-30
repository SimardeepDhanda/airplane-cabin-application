import { memo } from 'react';
import { Icon } from '../../components/Icon';
import { CABIN_SECTIONS, FACILITIES, ZONES } from '../../domain/layout';
import type { Seat } from '../../domain/types';
import { describeSeat, matchesFilter, type SeatFilter, type SeatInfo } from './seatStatus';

interface Props {
  seats: Seat[];
  info: Map<string, SeatInfo>;
  filter: SeatFilter;
  selected: string | null;
  onSelect: (id: string) => void;
  itemLabel: (id: string) => string;
}

export const SeatMap = memo(function SeatMap({ seats, info, filter, selected, onSelect, itemLabel }: Props) {
  const rowsByCabin = CABIN_SECTIONS.map((section) => {
    const rows: { row: number; blocks: Seat[][] }[] = [];
    for (let r = section.firstRow; r <= section.lastRow; r++) {
      const rowSeats = seats.filter((s) => s.row === r);
      rows.push({ row: r, blocks: section.blocks.map((_, b) => rowSeats.filter((s) => s.block === b)) });
    }
    return { section, rows };
  });
  const zoneStart = new Map(ZONES.map((z) => [z.firstRow, z.id]));

  return (
    <div className="seatmap" role="region" aria-label="Cabin seat map">
      <div className="nose" aria-hidden="true">Forward</div>
      {rowsByCabin.map(({ section, rows }) => (
        <section key={section.cabin} className={`cabin cabin-${section.cabin}`} aria-label={section.label}>
          {rows.map(({ row, blocks }) => {
            const facility = FACILITIES.find((f) => f.beforeRow === row);
            const zone = zoneStart.get(row);
            return (
              <div key={row} id={zone ? `zone-${zone}` : undefined} className="row-wrap">
                {facility && <FacilityBand items={facility.items} />}
                {row === section.firstRow && <div className="cabin-title">{section.label}</div>}
                <div className="seat-row" role="group" aria-label={`Row ${row}`}>
                  <span className="row-num" aria-hidden="true">{row}</span>
                  {blocks.map((block, bi) => (
                    <div key={bi} className="seat-block">
                      {block.map((seat) => {
                        const si = info.get(seat.id)!;
                        return (
                          <SeatButton
                            key={seat.id}
                            seat={seat}
                            info={si}
                            dim={!matchesFilter(si, filter)}
                            selected={selected === seat.id}
                            onSelect={onSelect}
                            label={describeSeat(seat.id, si, itemLabel)}
                          />
                        );
                      })}
                    </div>
                  ))}
                  <span className="row-num" aria-hidden="true">{row}</span>
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <FacilityBand items={FACILITIES.find((f) => f.beforeRow === 'end')!.items} />
      <div className="nose tail" aria-hidden="true">Aft</div>
    </div>
  );
});

function FacilityBand({ items }: { items: string[] }) {
  return (
    <div className="facility" aria-label={items.join(', ')}>
      {items.map((i) => <span key={i}>{i}</span>)}
    </div>
  );
}

const SeatButton = memo(function SeatButton({
  seat, info, dim, selected, onSelect, label,
}: { seat: Seat; info: SeatInfo; dim: boolean; selected: boolean; onSelect: (id: string) => void; label: string }) {
  const occupied = !!info.passenger;
  const classes = ['seat', `seat-${seat.cabin}`];
  if (!occupied) classes.push('seat-empty');
  if (info.served) classes.push('seat-served');
  if (info.special) classes.push('seat-special');
  if (info.openRequests.length) classes.push('seat-request');
  if (dim) classes.push('seat-dim');
  if (selected) classes.push('seat-selected');
  return (
    <button
      type="button"
      className={classes.join(' ')}
      aria-label={label}
      aria-pressed={selected}
      data-seat={seat.id}
      onClick={() => onSelect(seat.id)}
    >
      <span className="seat-id">{seat.id}</span>
      {occupied ? (
        <span className="seat-icons" aria-hidden="true">
          {info.served ? <Icon name="check" size={13} /> : info.order ? <Icon name="meal" size={12} /> : null}
          {info.special && <Icon name="star" size={12} />}
          {info.openRequests.length > 0 && <span className="req-pip">{info.openRequests.length}</span>}
          {info.passenger?.assistance && <Icon name="person" size={12} />}
        </span>
      ) : (
        <span className="seat-icons empty-text" aria-hidden="true">–</span>
      )}
    </button>
  );
});

export function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li><span className="lg-seat" /> Occupied</li>
      <li><span className="lg-seat lg-empty" /> Empty</li>
      <li><span className="lg-seat lg-served"><Icon name="check" size={11} /></span> Meal served</li>
      <li><Icon name="meal" size={14} /> Meal ordered</li>
      <li><span className="lg-special"><Icon name="star" size={14} /></span> Special meal</li>
      <li><span className="req-pip">1</span> Open requests</li>
      <li><Icon name="person" size={14} /> Assistance</li>
    </ul>
  );
}
