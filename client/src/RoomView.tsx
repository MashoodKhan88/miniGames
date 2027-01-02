import { useEffect, useState } from 'react';
import type { RoomState } from '../../shared/protocol.ts';
import { Arena } from './Arena.tsx';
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

function DesktopRoom({ net, room, arena, selfId, keys, secondsLeft, link }: RoomProps) {
  return (
    <main className="room">
      <header>
        <div className="room-id">
          <h1>{GAMES[room.game].name}</h1>
          <span className="room-code">{room.code}</span>
          <CopyLink link={link} />
        </div>
        <Status room={room} selfId={selfId} secondsLeft={secondsLeft} out={net.out} holder={net.holder} goals={net.goals} />
        <button className="quiet" onClick={leaveRoom}>Leave room</button>
      </header>

      <div className="stage">
        <Arena arena={arena} game={room.game} keys={keys} players={room.players} online={net.online} winners={winnersOf(room)} />
        <Overlays room={room} selfId={selfId} secondsLeft={secondsLeft} net={net} />
      </div>

      <aside>
        <Scoreboard room={room} scores={net.scores} lengths={net.lengths} selfId={selfId} out={net.out} holder={net.holder} teams={net.teams} />
        <Chat messages={net.chat} />
      </aside>

      <p className="controls">
        Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys. {GAMES[room.game].dash ?? 'Dash'} with <kbd>Space</kbd>.
        {' '}{GAMES[room.game].hint}
      </p>
    </main>
  );
}
