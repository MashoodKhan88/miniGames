import type { GameId } from '../../shared/constants.ts';
import { GameArt } from './GameArt.tsx';
import { GAMES } from './games.ts';
import { createRoom, type NetState } from './net.ts';
import { roomPage } from './route.ts';
import { Link, NameForm, PHASES, Site } from './Site.tsx';
import { TitleFloor } from './TitleFloor.tsx';

/** One game: what it is, how to start a room, and the rooms already open. */
export function GamePage({ net, game }: { net: NetState; game: GameId }) {
  const { name, pitch, rules } = GAMES[game];
  const rooms = (net.lobby ?? []).filter((r) => r.game === game);
  return (
    <Site net={net} title={name}>
      <main className="page">
        <TitleFloor key={game} text={name} />
        <div className="about">
          <div className="tile"><GameArt game={game} /></div>
          <div>
            <p className="pitch">{pitch}</p>
            <ul className="rules">{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            <NameForm button="Create a room" action={(who) => createRoom(who, game)} />
          </div>
        </div>

        <section className="rooms" aria-labelledby="rooms-heading">
          <h2 id="rooms-heading">Open rooms</h2>
          {rooms.length === 0 ? (
            <p className="empty">Nobody is playing {name} right now. Create a room and send a friend the link.</p>
          ) : (
            <ul>
              {rooms.map((room) => (
                <li key={room.code}>
                  <span className="room-code">{room.code}</span>
                  <span className="room-host">{room.host}’s room</span>
                  <span className="room-count">{room.players} of {room.max}</span>
                  <span className="room-phase">{PHASES[room.phase]}</span>
                  {room.players < room.max
                    ? <Link to={roomPage(room.code)} className="button">Join</Link>
                    : <span className="room-full">Full</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </Site>
  );
}
