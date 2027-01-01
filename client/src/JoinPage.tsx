import { GameArt } from './GameArt.tsx';
import { GAMES } from './games.ts';
import { joinRoom, type NetState } from './net.ts';
import { gamePage, HOME } from './route.ts';
import { Link, NameForm, Site } from './Site.tsx';

/** Where an invitation link leads: which game, whose room, and your name. */
export function JoinPage({ net, code }: { net: NetState; code: string }) {
  const room = net.lobby?.find((r) => r.code === code);
  const full = room && room.players >= room.max;

  return (
    <Site net={net} title={room ? GAMES[room.game].name : 'Join a room'}>
      <main className="page join">
        {room && !full ? (
          <div className="about">
            <div className="tile"><GameArt game={room.game} /></div>
            <div>
              <h1>{GAMES[room.game].name}</h1>
              <p className="pitch">{GAMES[room.game].pitch}</p>
              <p>{room.host}’s room, {room.players} of {room.max} players</p>
              <NameForm button={`Join room ${code}`} action={(who) => joinRoom(code, who)} />
            </div>
          </div>
        ) : net.lobby === null ? (
          <p>Looking for room {code}…</p>
        ) : (
          <>
            <h1>{full ? `Room ${code} is full` : `There is no room ${code}`}</h1>
            <p>{full ? 'You can join when someone leaves, or start a room of your own.' : 'It may have closed, or the code may be mistyped.'}</p>
            <p><Link to={room ? gamePage(room.game) : HOME} className="button primary">{room ? `Go to ${GAMES[room.game].name}` : 'See all games'}</Link></p>
          </>
        )}
      </main>
    </Site>
  );
}
