// Sites per session (architecture.md, "Safety"): each session starts with no
// sites, and the first visit to a new registrable domain asks the person once.
// No public suffix list ships with the mod, so a short list of the common
// two-part suffixes stands in; anything else counts its last two labels.

const TWO_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'com.vn', 'net.vn', 'org.vn', 'edu.vn', 'gov.vn',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.br', 'net.br', 'org.br', 'gov.br',
  'co.kr', 'or.kr', 'co.nz', 'org.nz', 'co.in', 'net.in', 'org.in', 'co.za', 'co.id', 'co.th', 'co.il',
  'com.cn', 'net.cn', 'org.cn', 'com.hk', 'com.sg', 'com.tw', 'com.my', 'com.ph',
  'com.mx', 'com.ar', 'com.tr', 'com.sa', 'com.eg', 'com.ng', 'com.pk', 'com.ua', 'com.pl',
])

/** What every loopback address counts as: one site, the person's own computer. */
export const LOCAL_SITE = 'localhost'

/** The site a page belongs to and the host it names; undefined for anything but http and https. */
export function siteOf(address: string): { host: string; site: string } | undefined {
  let parsed: URL
  try {
    parsed = new URL(address)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (!host) return undefined
  return { host, site: registrableDomain(host) }
}

/** Whether a page is on this computer at the given port, under any loopback name. */
export function isLocalPort(address: string, port: number | undefined): boolean {
  if (port === undefined || siteOf(address)?.site !== LOCAL_SITE) return false
  const parsed = new URL(address)
  return Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80)) === port
}

/** `mail.google.com` → `google.com`, `shop.example.co.uk` → `example.co.uk`; an address stays itself. */
export function registrableDomain(host: string): string {
  if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host === '::1' || /^127\.\d+\.\d+\.\d+$/.test(host)) {
    return LOCAL_SITE
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) return host
  const labels = host.split('.')
  if (labels.length <= 2) return host
  const lastTwo = labels.slice(-2).join('.')
  return labels.slice(TWO_PART_SUFFIXES.has(lastTwo) ? -3 : -2).join('.')
}
