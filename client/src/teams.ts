import type { RoomState } from '../../shared/protocol.ts';
import type { NetState } from './net.ts';

/**
 * In a game with teams, everyone wears their team's colour instead of their
 * own. Changing it here, in what we know of the room, covers every screen.
 */
export function inTeamColors({ net, room }: { net: NetState; room: RoomState }): { net: NetState; room: RoomState } {
  const { teams } = net;
  if (!teams) return { net, room };
  const teamOf = new Map(room.players.map((p) => [p.name, teams[p.id]]));
  return {
    room: {
      ...room,
      players: room.players.map((p) => ({ ...p, color: teams[p.id] ?? p.color })),
      results: room.results && room.results.map((r) => ({ ...r, color: teams[r.id] ?? r.color })),
    },
    net: {
      ...net,
      chat: net.chat.map((m) => (m.from ? { ...m, from: { ...m.from, color: teamOf.get(m.from.name) ?? m.from.color } } : m)),
    },
  };
}
