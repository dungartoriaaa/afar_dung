// Careful mode (docs/chrome-link.md, "Careful mode"): off by default, when
// Claude decides on its own and Afar asks nothing. On, Afar asks before
// Claude uses a new site and before a risky click, and holds what the page
// sends after such a click (guard.ts). The person's "Always allow" answers
// are kept here too, in chrome.storage.local inside the profile's folder, so
// they last across sessions in this profile and nowhere else.
import type { StorageArea } from "../chrome-api";

export const CAREFUL_KEY = "careful";
export const TRUSTED_KEY = "trusted";

/** Kinds of risky click that always ask: no answer is ever remembered for them. */
export const ALWAYS_ASK_KINDS: ReadonlySet<string> = new Set(["pay", "security"]);
/** Kinds whose "Always allow" may be remembered, per host. */
export const REMEMBERED_KINDS: ReadonlySet<string> = new Set(["send", "delete", "submit", "share"]);

const SITE = /^[a-z0-9.:[\]-]{1,253}$/;
const MAX_REMEMBERED = 500;

export interface Remembered {
  sites: string[];
  /** `{kind, host}`: "Always allow sending on mail.example.com". */
  actions: { kind: string; host: string }[];
}

export class Careful {
  private on = false;
  private sites = new Set<string>();
  /** `kind host`. */
  private actions = new Set<string>();

  constructor(private readonly area: StorageArea) {}

  async load(): Promise<void> {
    const got = await this.area.get([CAREFUL_KEY, TRUSTED_KEY]);
    // Off until the person turns it on.
    this.on = got[CAREFUL_KEY] === true;
    const trusted = (got[TRUSTED_KEY] ?? {}) as { sites?: unknown; actions?: unknown };
    this.sites = new Set(Array.isArray(trusted.sites) ? trusted.sites.filter(isSite) : []);
    this.actions = new Set(Array.isArray(trusted.actions) ? trusted.actions.filter((a): a is string => typeof a === "string" && isActionKey(a)) : []);
  }

  get isOn(): boolean {
    return this.on;
  }

  async setOn(on: boolean): Promise<void> {
    this.on = on;
    await this.area.set({ [CAREFUL_KEY]: on });
  }

  remembered(): Remembered {
    return {
      sites: [...this.sites].sort(),
      actions: [...this.actions].sort().map((key) => {
        const [kind, host] = key.split(" ") as [string, string];
        return { kind, host };
      }),
    };
  }

  /** A site, or a kind of click on a host; refused for payments and account security, which always ask. */
  async remember(entry: { site?: unknown; kind?: unknown; host?: unknown }): Promise<void> {
    if (entry.site !== undefined) {
      if (!isSite(entry.site)) throw new Error("site must be a host name");
      this.sites.add(entry.site);
    } else {
      if (typeof entry.kind !== "string" || ALWAYS_ASK_KINDS.has(entry.kind)) throw new Error("payments and account security always ask");
      if (!REMEMBERED_KINDS.has(entry.kind) || !isSite(entry.host)) throw new Error("kind and host are needed");
      this.actions.add(`${entry.kind} ${entry.host}`);
    }
    if (this.sites.size + this.actions.size > MAX_REMEMBERED) throw new Error("too many remembered choices; forget some first");
    await this.save();
  }

  /** One site, one kind on a host, or everything (`all`). */
  async forget(entry: { site?: unknown; kind?: unknown; host?: unknown; all?: unknown }): Promise<void> {
    if (entry.all === true) {
      this.sites.clear();
      this.actions.clear();
    } else if (typeof entry.site === "string") {
      this.sites.delete(entry.site);
    } else if (typeof entry.kind === "string" && typeof entry.host === "string") {
      this.actions.delete(`${entry.kind} ${entry.host}`);
    } else {
      throw new Error("give site, kind and host, or all");
    }
    await this.save();
  }

  private async save(): Promise<void> {
    await this.area.set({ [TRUSTED_KEY]: { sites: [...this.sites], actions: [...this.actions] } });
  }
}

function isSite(value: unknown): value is string {
  return typeof value === "string" && SITE.test(value);
}

function isActionKey(key: string): boolean {
  const [kind, host, ...rest] = key.split(" ");
  return rest.length === 0 && REMEMBERED_KINDS.has(kind ?? "") && isSite(host);
}
