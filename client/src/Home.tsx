import { GAME_IDS } from '../../shared/constants.ts';
import { FriendsArt, GameArt } from './GameArt.tsx';
import { GAMES } from './games.ts';
import type { NetState } from './net.ts';
import { gamePage, roomPage } from './route.ts';
import { Link, PHASES, Site } from './Site.tsx';

/** Every game, and every room you could join right now, as one wall of tiles. */
export function Home({ net }: { net: NetState }) {
  const rooms = (net.lobby ?? []).filter((r) => r.players < r.max);
  return (
    <Site net={net} title={null}>
      <main className="wall-frame">
        <h1 className="visually-hidden">Pick a game</h1>
        <div className="wall">
          {GAME_IDS.map((id) => (
            <Link key={id} to={gamePage(id)} className="tile game-tile">
              <GameArt game={id} />
              <span className="tile-name">{GAMES[id].name}</span>
            </Link>
          ))}
          <section className={rooms.length === 0 ? 'tile how how-alone' : 'tile how'}>
            <h2>Play with friends</h2>
            <ol>
              <li>Pick a game and create a room</li>
              <li>Send your friends the link</li>
              <li>Start when everyone is in</li>
            </ol>
            {rooms.length === 0 && <FriendsArt />}
          </section>
          {rooms.map((room) => (
            <Link key={room.code} to={roomPage(room.code)} className="tile room-tile">
              <GameArt game={room.game} />
              <span className="room-tile-text">
                <b>{room.host}’s room</b>
                <span>{room.players} of {room.max}, {PHASES[room.phase].toLowerCase()}</span>
              </span>
            </Link>
          ))}
        </div>
      </main>
    </Site>
  );
}
