import { GAME_IDS, MAX_PLAYERS, MIN_PLAYERS, SOLO_GAMES } from '../../shared/constants.ts';
import { Friends, Squiggle } from './Buddy.tsx';
import { GameArt } from './GameArt.tsx';
import { GAMES } from './games.ts';
import { Chain, Gamepad, People, Play } from './icons.tsx';
import type { NetState } from './net.ts';
import { PAINTS } from './paints.ts';
import { gamePage, roomPage } from './route.ts';
import { Link, PHASES, Site } from './Site.tsx';

/** Every game, and every room you could join right now. */
export function Home({ net }: { net: NetState }) {
  const rooms = (net.lobby ?? []).filter((r) => r.players < r.max);
  return (
    <Site net={net} title={null}>
      <main>
        <h1 className="visually-hidden">Pick a game</h1>
        <div className="cards">
          {GAME_IDS.map((id) => (
            <Link key={id} to={gamePage(id)} className="card game-card" label={GAMES[id].name}>
              <GameArt game={id} />
              <span className="chip"><People />{SOLO_GAMES.includes(id) ? 1 : MIN_PLAYERS}-{MAX_PLAYERS} players</span>
              <span className="card-foot">
                <span className="card-name">{GAMES[id].name}</span>
                <span className="gold">Play</span>
              </span>
            </Link>
          ))}
          <section className="card how">
            <Confetti />
            <h2>Play with friends</h2>
            <ol>
              <li><Gamepad />1. Pick a game &amp; create a room</li>
              <li><Chain />2. Send your friends the link</li>
              <li><Play />3. Start when everyone is in</li>
            </ol>
            <Friends />
          </section>
        </div>

        {rooms.length > 0 && (
          <section className="open-rooms" aria-labelledby="open-rooms">
            <h2 id="open-rooms">Join a room</h2>
            <div>
              {rooms.map((room) => (
                <Link key={room.code} to={roomPage(room.code)} className="card room-card">
                  <GameArt game={room.game} />
                  <span>
                    <b>{room.host}’s room</b>
                    <span>{GAMES[room.game].name}</span>
                    <span>{room.players} of {room.max}, {PHASES[room.phase].toLowerCase()}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </Site>
  );
}

function Confetti() {
  const bits: [number, number, number, string][] = [
    [26, 78, 30, PAINTS[6]], [50, 40, -15, PAINTS[1]], [90, 18, 45, PAINTS[3]], [420, 14, 45, PAINTS[3]], [560, 74, 20, PAINTS[6]], [470, 34, -20, PAINTS[1]],
  ];
  return (
    <svg className="confetti" viewBox="0 0 600 130" aria-hidden="true">
      {bits.map(([x, y, turn, color]) => <rect key={x} x={x} y={y} width="13" height="9" fill={color} transform={`rotate(${turn} ${x} ${y})`} />)}
      <Squiggle x={36} y={30} turn={60} color={PAINTS[1]} />
      <Squiggle x={34} y={112} turn={-35} color={PAINTS[2]} />
      <Squiggle x={500} y={34} turn={-60} color={PAINTS[6]} />
      <Squiggle x={540} y={46} turn={-30} color={PAINTS[5]} />
      <Squiggle x={546} y={100} turn={40} color={PAINTS[4]} />
    </svg>
  );
}
