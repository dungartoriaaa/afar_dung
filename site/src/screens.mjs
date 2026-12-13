// Where the app's screens come from. Installing the plugin downloads the public
// repository's main branch, so there the screens sit on its `media` branch and
// a build fetches them once into site/.screens.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BRANCH = "media";
const FOLDER = "site/screens";

/** Downloads only the screens' folder of the media branch. */
export function fetchScreens(repo, target) {
  const clone = mkdtempSync(join(tmpdir(), "afar-screens-"));
  const git = (...args) => execFileSync("git", args, { stdio: ["ignore", "ignore", "inherit"] });
  try {
    git("clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--branch", BRANCH, repo, clone);
    git("-C", clone, "sparse-checkout", "set", FOLDER);
    git("-C", clone, "checkout", "--quiet", BRANCH);
    cpSync(join(clone, FOLDER), target, { recursive: true });
  } finally {
    rmSync(clone, { recursive: true, force: true });
  }
}

/** The folder with the screens: the repository's own, or the fetched copy. */
export function screensFolder(site, repo) {
  const own = join(site, "media/screens");
  if (existsSync(own)) return own;
  const fetched = join(site, ".screens");
  if (!existsSync(fetched)) fetchScreens(`${repo}.git`, fetched);
  return fetched;
}
