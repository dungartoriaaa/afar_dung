// pnpm deploy:own-relay without deploying anything: its pieces, and a dry run
// that builds and checks the upload offline. Plain Node (node --test): the
// relay's own tests run inside workerd.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { accessKey, addressIn, isName, relayToml, workerName } from "./deploy-own.mjs"

const script = fileURLToPath(new URL("./deploy-own.mjs", import.meta.url))
const relay = fileURLToPath(new URL("../", import.meta.url))
const web = fileURLToPath(new URL("../../web/", import.meta.url))

test("a relay is named afar-relay and six letters or digits, as the mod names one", () => {
  assert.equal(workerName(Buffer.from([0, 1, 25, 26, 35, 36])), "afar-relay-abz09a")
  assert.ok(isName(workerName()))
  assert.ok(!isName("afar-relay"))
})

test("an access key is 32 random bytes in base64, as openssl rand -base64 32 makes one", () => {
  assert.equal(accessKey(Buffer.alloc(32, 255)), "/".repeat(42) + "8=")
  assert.match(accessKey(), /^[A-Za-z0-9+/]{43}=$/)
  assert.notEqual(accessKey(), accessKey())
})

test("only the top-level name changes in the bundle's wrangler.toml", () => {
  const toml = relayToml('name = "afar-relay"\nmain = "worker.js"\n\n[[durable_objects.bindings]]\nname = "ROOMS"\n', "afar-relay-abc123")
  assert.equal(toml, 'name = "afar-relay-abc123"\nmain = "worker.js"\n\n[[durable_objects.bindings]]\nname = "ROOMS"\n')
})

test("the address is read from what Wrangler printed", () => {
  const output = "Uploaded afar-relay-abc123 (2.10 sec)\n  https://afar-relay-abc123.someone.workers.dev\nCurrent Version ID: 1"
  assert.equal(addressIn(output, "afar-relay-abc123"), "https://afar-relay-abc123.someone.workers.dev")
  assert.equal(addressIn("https://other.someone.workers.dev", "afar-relay-abc123"), undefined)
})

test("a dry run builds the relay with its Durable Objects and the phone app, deploys nothing and leaves nothing behind", () => {
  const before = [readdirSync(relay).sort(), readdirSync(web).sort()]
  const ran = spawnSync(process.execPath, [script, "--dry-run"], {
    cwd: relay, encoding: "utf8", timeout: 120_000, env: { ...process.env, NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" },
  })
  assert.equal(ran.status, 0, ran.stderr)
  assert.match(ran.stdout, /env\.ROOMS \(Room\)\s+Durable Object/)
  assert.match(ran.stdout, /env\.BUDGET \(Budget\)\s+Durable Object/)
  // The app goes up as static assets the Worker reads, not as modules of the Worker.
  assert.match(ran.stdout, /env\.ASSETS\s+Assets/)
  const files = Number(/Read (\d+) files from the assets directory/.exec(ran.stdout)?.[1])
  assert.ok(files > 10, ran.stdout)
  assert.doesNotMatch(ran.stdout, /Attaching additional modules/)
  assert.match(ran.stdout, /Dry run: afar-relay-[a-z0-9]{6} builds and would deploy\. Nothing was deployed\./)
  assert.deepEqual([readdirSync(relay).sort(), readdirSync(web).sort()], before)
})

test("--name takes only a name the script made", () => {
  const ran = spawnSync(process.execPath, [script, "--dry-run", "--name=my-worker"], { cwd: relay, encoding: "utf8" })
  assert.equal(ran.status, 2)
  assert.match(ran.stderr, /--name takes a name this script made before/)
})
