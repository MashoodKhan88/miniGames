import { useEffect, useRef, useState } from 'react';
import { TICK_RATE } from '../../shared/constants.ts';
import { LAPS } from '../../shared/kart.ts';
import type { Item, Racer, RoomState } from '../../shared/protocol.ts';
import { TRACKS } from '../../shared/track.ts';
import type { NetState, RaceNews } from './net.ts';
import { INK, PAINTS } from './paints.ts';

// What Kart Race shows around and over the track.

export const ordinal = (n: number): string => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** Everyone in the race, people and computer drivers, first to last */
function racersOf(room: RoomState, race: RaceNews): (Racer & { person: boolean })[] {
  return race.order.flatMap((id) => {
    const person = room.players.find((p) => p.id === id);
    const racer = person ?? race.bots.find((b) => b.id === id);
    return racer ? [{ id, name: racer.name, color: racer.color, person: person !== undefined }] : [];
  });
}

/** Your place and lap, or how long the others have to finish */
export function RaceStatus({ race, selfId }: { race: RaceNews; selfId: string }) {
  const left = useCountdown(race.endsAt);
  const place = race.order.indexOf(selfId) + 1;
  const done = race.times[selfId] !== undefined;
  return (
    <div className="race-status">
      <b key={place} className="place">{ordinal(place)}</b>
      <span>
        {done ? 'Finished' : `Lap ${Math.min(LAPS, Math.max(1, race.lap))} of ${LAPS}`}
        {left !== null && <small>{done ? `Others have ${left}s` : `${left}s to finish`}</small>}
      </span>
    </div>
  );
}

function useCountdown(endsAt: number | null): number | null {
  const left = () => (endsAt === null ? null : Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    if (endsAt === null) return;
    const timer = setInterval(() => setSeconds(left()), 200);
    return () => clearInterval(timer);
  }, [endsAt]);
  return seconds;
}

/** Everyone in order, while a race is on */
export function RaceBoard({ room, race, selfId }: { room: RoomState; race: RaceNews; selfId: string }) {
  const away = new Set(room.players.filter((p) => !p.connected).map((p) => p.id));
  return (
    <ol className="scoreboard race-board" aria-label="Places">
      {racersOf(room, race).map((racer, i) => (
        <li key={racer.id} className={`${racer.id === selfId ? 'self' : ''}${away.has(racer.id) ? ' away' : ''}`}>
          <b>{i + 1}</b>
          <i className="swatch" style={{ background: PAINTS[racer.color] }} />
          <span className="who"><span className="who-name">{racer.name}</span>{racer.id === selfId && <small>you</small>}</span>
          {race.times[racer.id] !== undefined && <span className="share">{clockOf(race.times[racer.id]!)}</span>}
        </li>
      ))}
    </ol>
  );
}

const clockOf = (ticks: number): string => {
  const seconds = ticks / TICK_RATE;
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
};

export function RaceResults({ room, race, selfId }: { room: RoomState; race: RaceNews; selfId: string }) {
  const racers = racersOf(room, race);
  return (
    <section className="results race-results" aria-live="polite">
      <h2>{racers[0]?.id === selfId ? 'You win!' : `${racers[0]?.name} wins`}</h2>
      <ol>
        {racers.map((racer, i) => (
          <li key={racer.id} className={racer.id === selfId ? 'self' : undefined}>
            <b>{ordinal(i + 1)}</b>
            <i className="swatch" style={{ background: PAINTS[racer.color] }} />
            <span className="who-name">{racer.name}</span>
            <span className="share">{race.times[racer.id] === undefined ? 'still out' : clockOf(race.times[racer.id]!)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Big words over the track: the name of it, the last lap, the finish, and a warning if you turn round */
export function RaceCalls({ room, net, selfId }: { room: RoomState; net: NetState; selfId: string }) {
  const race = net.race!;
  const finished = race.times[selfId] !== undefined;
  const last = useMoment(room.phase === 'round' && !finished && race.lap === LAPS, 1900);
  const home = useMoment(room.phase === 'round' && finished, 2600);
  const place = race.order.indexOf(selfId) + 1;
  return (
    <>
      {room.phase === 'countdown' && <p className="track-name">{TRACKS[race.track]!.name}</p>}
      {last && <div className="goal call"><strong>Last lap!</strong></div>}
      {home && <div className="goal call" role="alert"><strong>{ordinal(place)}!</strong><p>{place === 1 ? 'You won the race' : 'You finished'}</p></div>}
      {race.wrongWay && !finished && <div className="wrong-way" role="alert">Wrong way! Turn round</div>}
    </>
  );
}

/** True for a while from when something becomes true */
function useMoment(now: boolean, ms: number): boolean {
  const [showing, setShowing] = useState(false);
  const before = useRef(now);
  useEffect(() => {
    const begins = now && !before.current;
    before.current = now;
    setShowing(begins);
    if (!begins) return;
    navigator.vibrate?.(80);
    const timer = setTimeout(() => setShowing(false), ms);
    return () => clearTimeout(timer);
  }, [now, ms]);
  return showing;
}

const ITEM_NAMES: Record<Item, string> = { turbo: 'Turbo', banana: 'Banana', rocket: 'Rocket', shield: 'Shield' };

/** On a computer: what you are holding, and the key that uses it */
export function ItemSlot({ item }: { item: Item | null }) {
  return (
    <div className={item ? 'item-slot full' : 'item-slot'} aria-live="polite">
      {item ? <><ItemIcon key={item} item={item} /><span>{ITEM_NAMES[item]} <kbd>Space</kbd></span></> : <span>Drive through a box</span>}
    </div>
  );
}

/** On a phone: the same, as the face of the button */
export const ItemButton = ({ item }: { item: Item | null }) =>
  item ? <><ItemIcon key={item} item={item} /><span>{ITEM_NAMES[item]}</span></> : <span className="none">No item</span>;

export function ItemIcon({ item }: { item: Item }) {
  const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <svg className="item-icon" viewBox="0 0 100 100" aria-hidden="true">
      {item === 'turbo' && (
        <>
          <path d="M34 62 Q8 60 6 88 Q30 92 38 70 Z" fill="#ff7a1a" {...line} />
          <path d="M28 66 Q16 68 16 80 Q28 80 33 71 Z" fill="#ffe27a" />
          <path d="M30 62 L58 14 L54 42 L84 38 L44 88 L52 58 Z" fill="#ffd21f" {...line} />
        </>
      )}
      {item === 'banana' && (
        <>
          <path d="M20 22 Q24 74 84 74 Q92 76 88 84 Q40 104 16 58 Q8 40 12 22 Z" fill="#ffd92e" {...line} />
          <path d="M24 42 Q36 78 78 80" fill="none" stroke="#e0a800" strokeWidth="5" strokeLinecap="round" />
          <path d="M10 22 L12 10 L21 10 L22 24 Z" fill="#8a5a1e" {...line} />
        </>
      )}
      {item === 'rocket' && (
        <g transform="rotate(45 50 50)">
          <path d="M40 84 Q50 108 60 84 Z" fill="#ffb60a" {...line} />
          <path d="M34 62 L20 84 L36 80 Z M66 62 L80 84 L64 80 Z" fill="#2f55f2" {...line} />
          <path d="M50 2 Q72 22 66 82 H34 Q28 22 50 2 Z" fill="#f0402f" {...line} />
          <path d="M50 2 Q62 12 65 28 H35 Q38 12 50 2 Z" fill="#fff" {...line} />
          <circle cx="50" cy="47" r="9" fill="#bfe9fa" {...line} />
        </g>
      )}
      {item === 'shield' && (
        <>
          <path d="M50 8 L86 20 V48 Q84 78 50 94 Q16 78 14 48 V20 Z" fill="#45c8ff" {...line} />
          <path d="M50 20 L74 28 V48 Q72 68 50 80 Z" fill="#b8efff" />
        </>
      )}
    </svg>
  );
}
