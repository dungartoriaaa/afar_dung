// `pnpm deploy:own-relay`: deploys a relay of your own to the Cloudflare
// account Wrangler is signed in to, under a name of its own
// (afar-relay-xxxxxx), and prints its address. For a person or an agent
// working from a clone without Afar's mod (docs/deploy.md, "Set up with an AI
// agent"); the mod does the same itself (plugin/src/own-relay/cloudflare.ts).
//
// It deploys the same bundle the mod does (plugin/relay-bundle, built from
// relay/src by plugin/scripts/build.mjs) with the phone app built from web/
// beside it, which the relay serves on its own address, from a temporary
// folder it removes afterwards, so it writes nothing of its own. Wrangler
// keeps its sign-in. --dry-run builds and checks the upload, app included, and
// deploys nothing; --name updates a relay deployed before; --access-key makes a
// key, sets it as the relay's RELAY_ACCESS_KEY secret so only computers given it
// create rooms there (a team's relay), and prints it once.
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const BUNDLE = fileURLToPath(new URL("../../plugin/relay-bundle/", import.meta.url))
const WEB = fileURLToPath(new URL("../../web/", import.meta.url))

/** `afar-relay-` and six letters or digits, as the mod names one. */
export function workerName(bytes = randomBytes(6)) {
  const letters = "abcdefghijklmnopqrstuvwxyz0123456789"
  return "afar-relay-" + Array.from(bytes, n => letters[n % letters.length]).join("")
}

export const isName = name => /^afar-relay-[a-z0-9]{6}$/.test(name)

/** A strong access key, as `openssl rand -base64 32` makes one. */
export function accessKey(bytes = randomBytes(32)) {
  return Buffer.from(bytes).toString("base64")
}

/** The bundle's wrangler.toml with this relay's name; only the top-level name changes. */
export function relayToml(template, name) {
  return template.replace(/^name = .*$/m, `name = "${name}"`)
}

/** The relay's workers.dev address in what Wrangler printed, if any. */
export function addressIn(output, name) {
  return new RegExp(`https://${name}\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.workers\\.dev`).exec(output)?.[0]
}

/** Wrangler from relay/'s own dependencies, else the pinned major through npx. */
function wrangler() {
  try {
    const require = createRequire(new URL("../package.json", import.meta.url))
    const manifest = require.resolve("wrangler/package.json")
    return { command: process.execPath, prefix: [path.resolve(path.dirname(manifest), require(manifest).bin.wrangler)] }
  } catch {
    return { command: "npx", prefix: ["--yes", "wrangler@4"], shell: process.platform === "win32" }
  }
}

/**
 * Runs Wrangler in `cwd`, echoing what it prints; captured, its output is read
 * too (and Wrangler sees no terminal). `input` goes to its stdin, never its arguments.
 */
function run(args, cwd, isCaptured = false, input = undefined) {
  const tool = wrangler()
  return new Promise((resolve, reject) => {
    const child = spawn(tool.command, [...tool.prefix, ...args], {
      cwd, shell: tool.shell ?? false, stdio: isCaptured ? [input === undefined ? "inherit" : "pipe", "pipe", "pipe"] : "inherit",
    })
    if (input !== undefined) child.stdin.end(input)
    let output = ""
    child.stdout?.on("data", chunk => { output += chunk; process.stdout.write(chunk) })
    child.stderr?.on("data", chunk => { output += chunk; process.stderr.write(chunk) })
    child.on("error", reject)
    child.on("close", code => resolve({ code: code ?? 1, output }))
  })
}

/** Builds the phone app into `outDir` with web/'s own Vite; its exit code. */
async function buildApp(outDir) {
  const require = createRequire(path.join(WEB, "package.json"))
  const manifest = require.resolve("vite/package.json")
  const vite = path.resolve(path.dirname(manifest), require(manifest).bin.vite)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [vite, "build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "warn"],
      { cwd: WEB, stdio: "inherit" })
    child.on("error", reject)
    child.on("close", code => resolve(code ?? 1))
  })
}

/** The bundle in a folder named after the relay, inside a temporary folder of its own. */
function stage(name) {
  const parent = mkdtempSync(path.join(tmpdir(), "afar-own-relay-"))
  const folder = path.join(parent, name)
  mkdirSync(folder)
  writeFileSync(path.join(folder, "worker.js"), readFileSync(path.join(BUNDLE, "worker.js")))
  writeFileSync(path.join(folder, "wrangler.toml"), relayToml(readFileSync(path.join(BUNDLE, "wrangler.toml"), "utf8"), name))
  return { parent, folder }
}

async function main(argv) {
  const isDry = argv.includes("--dry-run")
  const isKeyed = argv.includes("--access-key")
  const named = argv.find(arg => arg.startsWith("--name="))?.slice("--name=".length)
  if (named !== undefined && !isName(named)) {
    console.error("--name takes a name this script made before, such as afar-relay-abc123.")
    return 2
  }
  const name = named ?? workerName()
  const { parent, folder } = stage(name)
  try {
    console.log("Building the phone app your relay serves...")
    if (await buildApp(path.join(folder, "app")).catch(() => 1) !== 0) {
      console.error("The phone app (web/) did not build, so nothing was deployed. Run pnpm install at the repository root first.")
      return 1
    }
    if (isDry) {
      const { code } = await run(["deploy", "--dry-run", "--outdir", path.join(parent, "out")], folder, true)
      if (code === 0) console.log(`\nDry run: ${name} builds and would deploy${isKeyed ? " with an access key" : ""}. Nothing was deployed.`)
      return code
    }
    let result = await run(["deploy"], folder, true)
    if (result.code !== 0 && /Not logged in|You are not authenticated/i.test(result.output)) {
      console.log("\nSign in to Cloudflare in the browser window that opens.")
      if ((await run(["login"], folder)).code !== 0) return 1
      result = await run(["deploy"], folder, true)
    }
    if (result.code !== 0) return result.code
    const address = addressIn(result.output, name)
    if (!address) {
      console.error(`\n${name} is deployed, but Wrangler printed no workers.dev address for it.`)
      return 1
    }
    const key = isKeyed ? accessKey() : undefined
    if (key && (await run(["secret", "put", "RELAY_ACCESS_KEY"], folder, true, key)).code !== 0) {
      console.error(`\n${name} is deployed at ${address}, but its access key could not be set. Run this again with --name=${name} --access-key.`)
      return 1
    }
    console.log(`\nYour relay: ${address}`)
    if (key) {
      console.log(`Its access key (shown once; keep it like a password): ${key}`)
      console.log(`Give both to each computer once: set AFAR_RELAY_URL=${address} and AFAR_RELAY_KEY=<the key> in the "env" ` +
        "block of ~/.claude/settings.json and restart Claude Code, or type /afar relay, choose Other, paste the address, then the key.")
    } else {
      console.log(`Give it to Afar once: set AFAR_RELAY_URL=${address} in the "env" block of ~/.claude/settings.json and restart ` +
        "Claude Code (the paired phones move by themselves), or type /afar relay and paste it.")
      console.log(`A relay for a team? pnpm deploy:own-relay --name=${name} --access-key lets only computers given its key create rooms there.`)
    }
    console.log(`To update this relay later: pnpm deploy:own-relay --name=${name}`)
    return 0
  } finally {
    rmSync(parent, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = await main(process.argv.slice(2))
}
