import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatMessage } from '../../shared/protocol.ts';
import { Arena } from './Arena.tsx';
import { Chat } from './Chat.tsx';
import { GAMES } from './games.ts';
import { canFullScreen, goFullScreen } from './fullScreen.ts';
import { leaveRoom } from './net.ts';
import { PAINTS } from './paints.ts';
import { CopyLink, Overlays, Status, winnersOf } from './RoomParts.tsx';
import type { RoomProps } from './RoomView.tsx';
import { Scoreboard } from './Scoreboard.tsx';
import { TouchControls } from './TouchControls.tsx';
import { useVisibleArea } from './visibleArea.ts';

const MESSAGE_SHOWN_MS = 6000;

/**
 * The room on a phone: the arena fills the screen and everything else floats on
 * top. It is always sideways. If the phone is upright, perhaps because its
 * rotation is locked, the stylesheet turns the whole thing a quarter.
 */
export function TouchRoom({ net, room, arena, selfId, keys, secondsLeft, link }: RoomProps) {
  const [open, setOpen] = useState<'chat' | 'menu' | null>(null);
  const warmup = room.phase === 'warmup';
  useVisibleArea();

  return (
    <main className="touch-room">
      <Arena arena={arena} game={room.game} keys={keys} players={room.players} online={net.online} winners={winnersOf(room)} follow />
      <TouchControls keys={keys} dash={GAMES[room.game].dash ?? 'Dash'} />

      <Scoreboard room={room} scores={net.scores} lengths={net.lengths} selfId={selfId} out={net.out} holder={net.holder} teams={net.teams} />
      <div className="top">
        <Status room={room} selfId={selfId} secondsLeft={secondsLeft} out={net.out} holder={net.holder} goals={net.goals} />
        {warmup && <div className="invite"><span className="room-code">{room.code}</span><CopyLink link={link} /></div>}
      </div>
      <div className="corner">
        <button onClick={() => setOpen('chat')}>Chat</button>
        <button onClick={() => setOpen(open === 'menu' ? null : 'menu')} aria-expanded={open === 'menu'}>Menu</button>
      </div>
      {open === 'menu' && (
        <div className="menu">
          <p>{GAMES[room.game].name}</p>
          <CopyLink link={link} />
          {canFullScreen() && <button onClick={() => { void goFullScreen(); setOpen(null); }}>Full screen</button>}
          <button onClick={leaveRoom}>Leave room</button>
        </div>
      )}

      <div className="feed">
        <RecentMessages messages={net.chat} />
        {warmup && <p className="hint">{GAMES[room.game].hint}</p>}
      </div>
      <Overlays room={room} selfId={selfId} secondsLeft={secondsLeft} net={net} />

      {/* Outside the turned part, so it is the same way up as the phone's keyboard */}
      {open === 'chat' && createPortal(
        <div className="chat-sheet">
          <button className="quiet" onClick={() => setOpen(null)}>Close chat</button>
          <Chat messages={net.chat} onSent={() => setOpen(null)} autoFocus />
        </div>,
        document.body,
      )}
    </main>
  );
}

/** New messages, for a few seconds each, so chat can be followed while playing. */
function RecentMessages({ messages }: { messages: ChatMessage[] }) {
  const [seen, setSeen] = useState(() => messages.at(-1)?.id ?? 0);
  const newest = messages.at(-1)?.id ?? 0;
  useEffect(() => {
    if (newest <= seen) return;
    const timer = setTimeout(() => setSeen(newest), MESSAGE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [newest, seen]);

  return (
    <ol aria-live="polite">
      {messages.filter((m) => m.id > seen).slice(-3).map((m) => (
        <li key={m.id}>
          {m.from && <><i className="swatch" style={{ background: PAINTS[m.from.color] }} /><b>{m.from.name}</b> </>}
          {m.text}
        </li>
      ))}
    </ol>
  );
}
