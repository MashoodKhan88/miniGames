/** iPhones only allow this for videos, so there it is missing */
export const canFullScreen = (): boolean => 'requestFullscreen' in document.documentElement;

/** Fills the screen and turns it sideways where the phone allows. Only works in response to a tap. */
export async function goFullScreen(): Promise<void> {
  if (!canFullScreen()) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // Not allowed here. The game still fills the page, and turns itself sideways.
  }
}

export function leaveFullScreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}
