// Where Afar takes plain http (docs/private-network.md, "The rule"): a relay or
// app address on this computer or on a private network, which a company may
// run without a domain or a certificate. Everything else is https only. The
// mod, the pairing ticket, `relay.move` and the app all ask this one rule, and
// scripts/afar-server.sh (`relay_address`) keeps the same list and spelling.
//
// Addresses are read as written, never through `URL`: a URL parser turns
// `0x0a.1`, `010.0.0.1` or `10.1` into other addresses, so only plain dotted
// decimal counts as IPv4, and IPv6 only with its first group in full.

/** Names no public DNS answers for. */
const PRIVATE_SUFFIXES = ['.local', '.lan', '.internal', '.intranet', '.corp', '.home.arpa', '.localhost'];

/** One IPv4 part: 0 to 255, no leading zero. */
const OCTET = '(?:0|[1-9][0-9]?|1[0-9]{2}|2[0-4][0-9]|25[0-5])';
const IPV4 = new RegExp(`^${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}$`);

/** 127/8, 10/8, 172.16/12, 192.168/16, 100.64/10 and 169.254/16. */
function isPrivateV4(host: string): boolean {
  if (!IPV4.test(host)) return false;
  const [a, b] = host.split('.').map(Number) as [number, number];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/** `[::1]`, and fc00::/7 and fe80::/10 with the first group written in full. */
function isPrivateV6(host: string): boolean {
  const inner = /^\[([0-9a-f:]+)\]$/.exec(host)?.[1];
  return inner !== undefined && (inner === '::1' || /^f[cd][0-9a-f]{2}:/.test(inner) || /^fe[89ab][0-9a-f]:/.test(inner));
}

function isPrivateName(host: string): boolean {
  if (!/^[a-z0-9.-]+$/.test(host) || /^[.-]|[.-]$|\.\./.test(host)) return false;
  if (host.includes('.')) return PRIVATE_SUFFIXES.some(suffix => host.endsWith(suffix));
  // One label: a browser reads one of only digits, or 0x and hex digits, as an IPv4 address.
  return !/^(?:[0-9]+|0x[0-9a-f]*)$/.test(host);
}

/**
 * Whether plain http may reach `host`, as written in the address: loopback, a
 * private IPv4 or IPv6 range, a single-label name, or a name under a suffix no
 * public DNS serves. Letters may be in either case.
 */
export function isPrivateHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower.startsWith('[')) return isPrivateV6(lower);
  if (/^[0-9.]+$/.test(lower)) return isPrivateV4(lower);
  return isPrivateName(lower);
}

/**
 * The host of an `http://` or `https://` address as written, in lowercase:
 * the authority up to the first `/`, `?` or `#`, without its `:port`. Undefined
 * when that is not a plain host and a port of digits.
 */
export function hostOf(address: string): string | undefined {
  const authority = /^https?:\/\/([^/?#]*)/i.exec(address)?.[1];
  const parts = authority === undefined ? undefined : /^(\[[^\]]*\]|[^:[\]]*)(?::([0-9]+))?$/.exec(authority);
  return parts?.[1] ? parts[1].toLowerCase() : undefined;
}

const isLoopback = (host: string) =>
  host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || (IPV4.test(host) && host.startsWith('127.'));

const plainHost = (address: string) => (address.startsWith('http://') ? hostOf(address) : undefined);

/** An app or pairing address: https anywhere, plain http (`http://` in lowercase) only to a private host. */
export function isAllowedOrigin(address: string): boolean {
  if (/^https:\/\//i.test(address)) return true;
  const host = plainHost(address);
  return host !== undefined && isPrivateHost(host);
}

/** A relay address as the mod and scripts/afar-server.sh take it: https, or plain http with no `?`, `#` or `@` to a private host. */
export function isRelayAddress(address: string): boolean {
  if (address.startsWith('https://')) return true;
  const host = plainHost(address);
  return host !== undefined && !/[?#@]/.test(address) && isPrivateHost(host);
}

/** Plain http to a private host that is not this computer: what the app and the mod say "plain http on a private network" about. */
export function isPrivateHttp(address: string): boolean {
  const host = plainHost(address);
  return host !== undefined && isPrivateHost(host) && !isLoopback(host);
}
