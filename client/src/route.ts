import { useSyncExternalStore } from 'react';
import { GAME_IDS, type GameId } from '../../shared/constants.ts';

// Which page is showing lives in the address, so links, refresh and the back
// button all work:  /  is home,  ?game=potato  a game,  ?room=KTVB  a room.

const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };
addEventListener('popstate', notify);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const HOME = '';
export const gamePage = (game: GameId): string => `?game=${game}`;
export const roomPage = (code: string): string => `?room=${code}`;

/** Shows another page. With `replace`, the back button skips the one we are leaving. */
export function goTo(page: string, { replace = false } = {}): void {
  if (page === location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', page || location.pathname);
  scrollTo(0, 0);
  notify();
}

export const roomInUrl = (): string | null =>
  new URLSearchParams(location.search).get('room')?.trim().toUpperCase() || null;

export const gameInUrl = (): GameId | null => {
  const wanted = new URLSearchParams(location.search).get('game');
  return GAME_IDS.find((id) => id === wanted) ?? null;
};

/** Redraws the component whenever the page changes. */
export function usePage(): { room: string | null; game: GameId | null } {
  useSyncExternalStore(subscribe, () => location.search);
  return { room: roomInUrl(), game: gameInUrl() };
}
