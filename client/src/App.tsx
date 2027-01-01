import { Lobby } from './Lobby.tsx';
import { useNet } from './net.ts';
import { RoomView } from './RoomView.tsx';

export function App() {
  const net = useNet();
  if (net.room && net.arena && net.playerId) {
    return <RoomView net={net} room={net.room} arena={net.arena} selfId={net.playerId} />;
  }
  if (net.resuming) return <p className="resuming" role="status">Getting your place back…</p>;
  return <Lobby net={net} />;
}
