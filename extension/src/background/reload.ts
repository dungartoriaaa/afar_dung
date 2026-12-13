// Brings the extension Chrome runs up to the build Afar's helper carries. The
// helper writes its build to the folder Chrome loaded, but Chrome keeps
// running the old one until the extension reloads. It reloads once per build
// id, remembered in storage.local, so a folder the helper does not write (a
// developer's own) never makes it reload over and over.
//
// A reload detaches every tab, and Chrome then lets every held request go
// unasked. So none happens while Careful mode holds a request or a window
// after Claude's step is open: the answer is `{reloading: false}` and the mod
// asks again at the next session's start.
import { BUILD_ID, isBuildId } from "../build-id";
import type { ChromeApi } from "../chrome-api";
import type { FetchGuard } from "./guard";
import { CallError, type Params } from "./methods";

/** Long enough for the answer to `extension.reload` to leave before the worker goes. */
export const RELOAD_DELAY_MS = 200;
const RELOADED_FOR = "reloadedFor";

export class Reloader {
  private scheduled = false;

  constructor(
    private readonly chrome: ChromeApi,
    private readonly guard: Pick<FetchGuard, "isBusy">,
    private readonly own = BUILD_ID,
  ) {}

  /** Reloads unless `buildId` is this build, it reloaded for that build before, or requests are held. True when a reload is on its way. */
  async request(buildId: string): Promise<boolean> {
    if (this.guard.isBusy()) return false;
    if (this.scheduled) return true;
    if (buildId === this.own) return false;
    const previous = (await this.chrome.storage.local.get(RELOADED_FOR))[RELOADED_FOR];
    if (this.scheduled) return true;
    if (previous === buildId) return false;
    this.scheduled = true;
    try {
      await this.chrome.storage.local.set({ [RELOADED_FOR]: buildId });
    } catch (error) {
      // Without the mark a reload could repeat, so none happens.
      this.scheduled = false;
      throw error;
    }
    setTimeout(() => this.reloadUnlessBusy(previous), RELOAD_DELAY_MS);
    return true;
  }

  /** `extension.reload` `{buildId}`: answers `{reloading}`, then reloads when it said so. */
  readonly method = async (params: Params): Promise<{ reloading: boolean }> => {
    if (!isBuildId(params.buildId)) throw new CallError("bad-request", "buildId must be 3 to 64 characters from 0-9 and a-z");
    return { reloading: await this.request(params.buildId) };
  };

  /**
   * Checked again in the same task as the reload: a step may have begun since
   * the answer. Called off, the mark goes back to what it was, so the next
   * request for this build still reloads.
   */
  private reloadUnlessBusy(previous: unknown): void {
    if (!this.guard.isBusy()) return this.chrome.runtime.reload();
    this.scheduled = false;
    const { local } = this.chrome.storage;
    void (previous === undefined ? local.remove(RELOADED_FOR) : local.set({ [RELOADED_FOR]: previous })).catch(() => undefined);
  }
}
