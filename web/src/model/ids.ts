// Random ids for prompts, requests and links. `crypto.randomUUID` exists only
// in a secure context; a page on plain http on a private network
// (docs/private-network.md) builds the same version 4 UUID from
// `getRandomValues`, which every page has.

type IdCrypto = Pick<Crypto, "getRandomValues"> & { randomUUID?: () => string };

export function newId(source: IdCrypto = crypto): string {
  if (typeof source.randomUUID === "function") return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
