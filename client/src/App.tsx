import { useEffect } from 'react';
import { GamePage } from './GamePage.tsx';
import { leaveFullScreen } from './fullScreen.ts';
import { Home } from './Home.tsx';
import { JoinPage } from './JoinPage.tsx';
import { useNet } from './net.ts';
import { RoomView } from './RoomView.tsx';
import { usePage } from './route.ts';

export function App() {
  const net = useNet();
  const page = usePage();
  const inRoom = net.room !== null;
  useEffect(() => { if (!inRoom) leaveFullScreen(); }, [inRoom]);

  if (net.room && net.arena && net.playerId) {
    return <RoomView net={net} room={net.room} arena={net.arena} selfId={net.playerId} />;
  }
  if (net.resuming) return <p className="resuming" role="status">Getting your place back…</p>;
  if (page.room) return <JoinPage key={page.room} net={net} code={page.room} />;
  if (page.game) return <GamePage net={net} game={page.game} />;
  return <Home net={net} />;
}
