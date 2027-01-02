import { GRID_H, GRID_W } from '../../shared/constants.ts';
import type { RoomState, Team } from '../../shared/protocol.ts';
import { GAMES } from './games.ts';
import { PAINTS } from './paints.ts';

type Props = { room: RoomState; scores: Record<string, number>; lengths: Record<string, number>; selfId: string; out: string[]; holder: string | null; teams: Record<string, Team> | null };

/** How the round is going while one is on; otherwise who has won the most in this room. */
export function Scoreboard({ room, scores, lengths, selfId, out, holder, teams }: Props) {
  const live = room.phase === 'round' || room.phase === 'results';
  const wins = new Map(room.standings.map((s) => [s.id, s.wins]));
  const order = live
    ? [...room.players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0))
    : room.standings.flatMap((s) => room.players.filter((p) => p.id === s.id));
  if (teams) order.sort((a, b) => (teams[a.id] ?? 0) - (teams[b.id] ?? 0));

  return (
    <ol className="scoreboard" aria-label={live ? 'Scores' : 'Room standings'}>
      {order.map((p) => {
        const won = wins.get(p.id) ?? 0;
        return (
          <li key={p.id} className={!p.connected || out.includes(p.id) ? 'away' : undefined}>
            <i className="swatch" style={{ background: PAINTS[p.color] }} />
            <span className="who">
              <span className="who-name">{p.name}</span>
              {p.id === selfId && <small>you</small>}
              {!p.connected && <small>reconnecting</small>}
            </span>
            {won > 0 && <span className="wins">{won} {won === 1 ? 'win' : 'wins'}</span>}
            {holder === p.id && <span className="tag danger">bomb</span>}
            {out.includes(p.id) && <span className="tag">out</span>}
            {live && lengths[p.id] !== undefined && <span className="share">{Math.round(lengths[p.id]!)} <small>long</small></span>}
            {live && teams && (scores[p.id] ?? 0) > 0 && <span className="share">{scores[p.id]} <small>{scores[p.id] === 1 ? 'goal' : 'goals'}</small></span>}
            {live && !teams && !GAMES[room.game].knockout && <span className="share">{Math.round(((scores[p.id] ?? 0) / (GRID_W * GRID_H)) * 100)}%</span>}
          </li>
        );
      })}
    </ol>
  );
}
