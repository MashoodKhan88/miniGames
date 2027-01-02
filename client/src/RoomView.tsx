import { useEffect, useState } from 'react';
import type { RoomState } from '../../shared/protocol.ts';
import { Arena } from './Arena.tsx';
import { ItemSlot, RaceBoard } from './RaceParts.tsx';
import { RaceTrack } from './RaceTrack.tsx';
import { Chat } from './Chat.tsx';
import type { ArenaState } from './game/arenaState.ts';
import { GAMES } from './games.ts';
import { KeyState } from './game/input.ts';
import { leaveRoom, type NetState } from './net.ts';
import { inTeamColors } from './teams.ts';
import { CopyLink, Overlays, Status, useSecondsLeft, winnersOf } from './RoomParts.tsx';
import { Scoreboard } from './Scoreboard.tsx';
import { shareLink } from './share.ts';
import { TouchRoom } from './TouchRoom.tsx';
import { useTouch } from './useTouch.ts';

export type RoomProps = {
  net: NetState; room: RoomState; arena: ArenaState; selfId: string;
  keys: KeyState; secondsLeft: number; link: string;
};

export function RoomView(props: Omit<RoomProps, 'keys' | 'secondsLeft' | 'link'>) {
  const secondsLeft = useSecondsLeft(props.net.phaseEndsAt);
  const [keys] = useState(() => new KeyState());
  const Room = useTouch() ? TouchRoom : DesktopRoom;

  // On a phone you may have scrolled down the page to get here
  // (In braces because newer browsers return a promise here, which React would
  // mistake for a clean-up function)
  useEffect(() => { scrollTo(0, 0); }, []);

  const link = shareLink(location, props.net.lanOrigin, props.room.code);
  return <Room {...props} {...inTeamColors(props)} keys={keys} secondsLeft={secondsLeft} link={link} />;
}

/** Whatever the game is played on. `follow` is for small screens. */
export function GameView({ net, room, arena, keys, follow = false }: RoomProps & { follow?: boolean }) {
  const { world, race, online } = net;
  if (room.game !== 'kart') {
    return <Arena arena={arena} game={room.game} keys={keys} players={room.players} online={online} winners={winnersOf(room)} follow={follow} />;
  }
  const winners = room.phase === 'results' && race ? race.order.slice(0, 1) : [];
  return world && <RaceTrack world={world} keys={keys} players={room.players} online={online} phase={room.phase} winners={winners} />;
}

/** Whether a race is on, or has just ended */
export const racing = ({ phase }: RoomState): boolean => phase === 'round' || phase === 'results';

function DesktopRoom(props: RoomProps) {
  const { net, room, selfId, secondsLeft, link } = props;
  return (
    <main className={`room game-${room.game}`}>
      <header>
        <div className="room-id">
          <h1>{GAMES[room.game].name}</h1>
          <span className="room-code">{room.code}</span>
          <CopyLink link={link} />
        </div>
        <Status room={room} selfId={selfId} secondsLeft={secondsLeft} out={net.out} holder={net.holder} goals={net.goals} race={net.race} />
        <button className="quiet" onClick={leaveRoom}>Leave room</button>
      </header>

      <div className="stage">
        <GameView {...props} />
        {net.race && room.phase !== 'results' && <ItemSlot item={net.race.item} />}
        <Overlays room={room} selfId={selfId} secondsLeft={secondsLeft} net={net} />
      </div>

      <aside>
        {net.race && racing(room) ? <RaceBoard room={room} race={net.race} selfId={selfId} />
          : <Scoreboard room={room} scores={net.scores} lengths={net.lengths} selfId={selfId} out={net.out} holder={net.holder} teams={net.teams} />}
        <Chat messages={net.chat} />
      </aside>

      <p className="controls">
        {GAMES[room.game].keyboard ?? <>Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys. {GAMES[room.game].dash ?? 'Dash'} with <kbd>Space</kbd>.</>}
        {' '}{GAMES[room.game].hint}
      </p>
    </main>
  );
}
