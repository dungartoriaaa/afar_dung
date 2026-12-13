// The extension's own check on a file Claude asks to attach to a page's file
// field (files.attach): the mod asked the person first, naming the file, but
// the host and mod are not trusted for this. The same list is in the mod
// (plugin/src/browser/upload.ts); keep the two alike.

/** Folders whose files are keys, sign-ins or a browser's own data. */
const SECRET_FOLDERS = new Set([".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".password-store", "user data"]);
/** File names that hold secrets wherever they are. */
const SECRET_NAMES =
  /^(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc|gpg)|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|\.npmrc|\.pypirc|\.netrc|_netrc|\.pgpass|\.git-credentials|credentials(?:\.json)?|known_hosts|authorized_keys)$/i;

/** Why a path may not be attached, or null. Read as Windows opens it, since the host may be there. */
export function secretPathRefusal(path: string): string | null {
  const isAbsolute = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("/");
  if (!isAbsolute) return "the file path must be absolute";
  // C:\proj\.env::$DATA opens .env: a colon after the drive names a data stream.
  if (path.includes(":", 2)) return "the file path may not hold a colon after the drive";
  const raw = path.split(/[\\/]+/).filter(Boolean);
  // Only dots and spaces: "..", and ".. " or "..." that Windows may read as it.
  if (raw.some((part) => part !== "." && /^[. ]+$/.test(part))) return "the file path may not contain ..";
  // Windows drops trailing dots and spaces from each name: "id_rsa." opens id_rsa.
  const parts = raw.map((part) => part.replace(/[. ]+$/, ""));
  // KUBE~1 may be the short name of .kube; only the long name can be checked.
  if (parts.some((part) => /~\d/.test(part))) return "the file path must use full names, not short 8.3 names";
  const name = parts.at(-1) ?? "";
  if (SECRET_NAMES.test(name)) return "that file holds keys or secrets";
  if (parts.some((part) => SECRET_FOLDERS.has(part.toLowerCase()))) return "that folder holds keys, sign-ins or browser data";
  const lower = parts.map((part) => part.toLowerCase());
  const afar = lower.indexOf("afar");
  if (afar >= 0 && lower[afar + 1] === "chrome") return "Afar's own connection files are never uploaded";
  return null;
}
