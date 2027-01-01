import { networkInterfaces } from 'node:os';

type Address = { address: string; internal: boolean; family: string };

/**
 * The address other people on the same network can use to reach this computer,
 * or null if it isn't on one. Home routers nearly always hand out 192.168.x.x
 * addresses, so those win over the virtual networks some software sets up.
 */
export function lanOrigin(
  port: number,
  interfaces: Record<string, Address[] | undefined> = networkInterfaces(),
): string | null {
  const addresses = Object.values(interfaces)
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
  const best = ['192.168.', '10.', ''].map((start) => addresses.find((a) => a.startsWith(start))).find(Boolean);
  return best ? `http://${best}:${port}` : null;
}
