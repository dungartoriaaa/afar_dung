// Starts `afar-core relay serve` on a free loopback port for
// src/conformance.test.ts, which drives it and this Worker through the same
// script. AFAR_CORE_BIN names the binary (CI builds it); without it the debug
// build at target/debug is used when there is one, else the home half is skipped.
// It also hands the script the local secret the relay wrote in its data folder,
// which a program on this computer sends to make a room.
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"

const ORIGINS = ["https://phone.example", "https://second.example"]

function binary() {
  if (process.env.AFAR_CORE_BIN) {
    const named = resolve(process.env.AFAR_CORE_BIN)
    if (!existsSync(named)) throw new Error("AFAR_CORE_BIN names a missing file: " + named)
    return named
  }
  const built = resolve(import.meta.dirname, "..", "..", "target", "debug", "afar-core" + (process.platform === "win32" ? ".exe" : ""))
  return existsSync(built) ? built : undefined
}

export default async function setup({ provide }) {
  const bin = binary()
  if (!bin) {
    provide("homeRelay", "")
    provide("homeSecret", "")
    return
  }
  const data = mkdtempSync(join(tmpdir(), "afar-home-relay-"))
  const child = spawn(bin, ["relay", "serve", "--port", "0", "--data", data, ...ORIGINS.flatMap(o => ["--allow-origin", o])],
    { stdio: ["ignore", "pipe", "inherit"] })
  const ready = await new Promise((resolveReady, reject) => {
    const lines = createInterface({ input: child.stdout })
    lines.once("line", line => resolveReady(JSON.parse(line)))
    child.once("exit", code => reject(new Error("afar-core relay exited with " + code)))
  })
  provide("homeRelay", "http://127.0.0.1:" + ready.port)
  provide("homeSecret", readFileSync(join(data, "local-secret"), "utf8").trim())
  return () => {
    child.kill()
    rmSync(data, { recursive: true, force: true })
  }
}
