import type { GameTick } from '../../../shared/protocol.ts';

/**
 * Who has just gone out, given who was out before.
 *
 * Joining too late to play also counts as being out, but it isn't a death. Only
 * a death leaves a splat or a splash, so look for one in the player's colour.
 */
export function whoDied(outBefore: string[], tick: Pick<GameTick, 'out' | 'bursts' | 'players'>): string[] {
  return (tick.out ?? []).filter((id) => {
    if (outBefore.includes(id)) return false;
    const color = tick.players.find((p) => p.id === id)?.color;
    return tick.bursts?.some((burst) => !burst.hit && burst.color === color) ?? false;
  });
}
