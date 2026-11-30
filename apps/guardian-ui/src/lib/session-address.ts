/**
 * Which server a session token may go to.
 *
 * A server session belongs to the server that issued it. Its token goes to
 * that server only: never to an address saved since that names another one.
 */

/**
 * The parts of a server address that name the server: the scheme, the host in lower case without
 * its default port, and the path without a trailing slash. An address that does not parse is
 * compared as written, trimmed and without a trailing slash.
 */
export function serverAddressKey(address: string): string {
  const trimmed = address.trim();
  try {
    const url = new URL(trimmed);
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

/** True when both addresses are set and name the same server. */
export function sameServer(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a) && Boolean(b) && serverAddressKey(a as string) === serverAddressKey(b as string);
}

/** True for a token a server issued; a browser-only or offline session's token is not one. */
export const isServerToken = (token: unknown): token is string =>
  typeof token === 'string' && token !== '' && !/^(local-|offline-)/.test(token);

/**
 * The session token to send to the server at `address`, or null. A server session's token goes only
 * to the server that issued it. A session saved before this browser kept its server goes to the
 * address saved now; set-up binds it to the server that takes its token.
 */
export function sessionTokenFor(
  state: { sessionToken: string | null; sessionServerUrl?: string | null },
  address: string | null | undefined,
): string | null {
  const token = state.sessionToken;
  if (!token) return null;
  if (isServerToken(token) && state.sessionServerUrl && !sameServer(state.sessionServerUrl, address)) return null;
  return token;
}
