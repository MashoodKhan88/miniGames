/**
 * The link to send a friend. "localhost" means "this computer" on whichever
 * computer opens it, so when playing there we swap in the network address.
 */
export function shareLink(
  here: Pick<URL, 'origin' | 'hostname' | 'pathname'>,
  lanOrigin: string | null,
  code: string,
): string {
  const onlyThisComputer = here.hostname === 'localhost' || here.hostname.startsWith('127.');
  const origin = onlyThisComputer && lanOrigin ? lanOrigin : here.origin;
  return `${origin}${here.pathname}?room=${code}`;
}

/** Returns whether the text was copied. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers only offer the clipboard on https and localhost, and a friend on
    // the same wifi has neither, so fall back to the older way
    const box = document.createElement('textarea');
    box.value = text;
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.append(box);
    box.select();
    const copied = document.execCommand('copy');
    box.remove();
    return copied;
  }
}
