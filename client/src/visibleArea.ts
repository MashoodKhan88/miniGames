import { useLayoutEffect } from 'react';

type Screen = {
  innerWidth: number;
  innerHeight: number;
  visualViewport: { width: number; height: number; scale: number } | null;
};

/** How much of the page can really be seen, in pixels. */
export function visibleArea({ innerWidth, innerHeight, visualViewport: seen }: Screen): { width: number; height: number } {
  if (!seen) return { width: innerWidth, height: innerHeight };
  return {
    width: Math.min(innerWidth, seen.width * seen.scale),
    height: Math.min(innerHeight, seen.height * seen.scale),
  };
}

/** Browsers don't always say when they have finished going full screen, so look again after these */
const LOOK_AGAIN_MS = [100, 400, 1000];

/**
 * Keeps --seen-width and --seen-height up to date for the stylesheet.
 *
 * 100dvh should be the same thing, but on Android it can be out of date after
 * going full screen or turning the phone. The bottom of the game, where the
 * controls are, then ends up off the screen.
 */
export function useVisibleArea(): void {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const measure = () => {
      // The on-screen keyboard covers part of the page, but the game shouldn't shrink to fit above it
      if (document.activeElement instanceof HTMLInputElement) return;
      const { width, height } = visibleArea(window);
      style.setProperty('--seen-width', `${width}px`);
      style.setProperty('--seen-height', `${height}px`);
    };
    const changed = () => {
      timers.forEach(clearTimeout);
      measure();
      timers = LOOK_AGAIN_MS.map((ms) => setTimeout(measure, ms));
    };
    changed();
    const sources: [EventTarget | null, string][] = [
      [window, 'resize'], [window, 'orientationchange'], [window, 'focusout'],
      [document, 'fullscreenchange'], [window.visualViewport, 'resize'],
    ];
    for (const [source, event] of sources) source?.addEventListener(event, changed);
    return () => {
      timers.forEach(clearTimeout);
      for (const [source, event] of sources) source?.removeEventListener(event, changed);
      style.removeProperty('--seen-width');
      style.removeProperty('--seen-height');
    };
  }, []);
}
