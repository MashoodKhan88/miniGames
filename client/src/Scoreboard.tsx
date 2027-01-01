import { GRID_H, GRID_W } from '../../shared/constants.ts';
import type { PotatoState, RoomState } from '../../shared/protocol.ts';
import { PAINTS } from './paints.ts';

type Props = { room: RoomState; scores: Record<string, number>; selfId: string; potato: PotatoState | null };

/** How the round is going while one is on; otherwise who has won the most in this room. */
export function Scoreboard({ room, scores, selfId, potato }: Props) {
  const live = room.phase === 'round' || room.phase === 'results';
  const wins = new Map(room.standings.map((s) => [s.id, s.wins]));
  const order = live
    ? [...room.players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0))
    : room.standings.flatMap((s) => room.players.filter((p) => p.id === s.id));

  return (
    <ol className="scoreboard" aria-label={live ? 'Scores' : 'Room standings'}>
      {order.map((p) => {
        const won = wins.get(p.id) ?? 0;
        return (
          <li key={p.id} className={!p.connected || potato?.out.includes(p.id) ? 'away' : undefined}>
            <i className="swatch" style={{ background: PAINTS[p.color] }} />
            <span className="who">
              <span className="who-name">{p.name}</span>
              {p.id === selfId && <small>you</small>}
              {!p.connected && <small>reconnecting</small>}
            </span>
            {won > 0 && <span className="wins">{won} {won === 1 ? 'win' : 'wins'}</span>}
            {potato?.holder === p.id && <span className="tag danger">bomb</span>}
            {potato?.out.includes(p.id) && <span className="tag">out</span>}
            {live && room.game === 'paint' && <span className="share">{Math.round(((scores[p.id] ?? 0) / (GRID_W * GRID_H)) * 100)}%</span>}
          </li>
        );
      })}
    </ol>
  );
}
