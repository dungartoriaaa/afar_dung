import type { EngineInterface } from 'claude-code'

/**
 * The oldest Claude Code Afar runs on: the first build whose mod API has every
 * event Afar hooks (`session.append` came in 2.1.285 to 2.1.287). What later
 * builds added is used where present and replaced where not (compat/features.ts).
 */
export const MIN_ENGINE = '2.1.287'

function parts(version: string): number[] {
  return (version.match(/^(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number)
}

export function isAtLeast(version: string, minimum: string): boolean {
  const have = parts(version)
  const need = parts(minimum)
  if (have.length !== 3) return false
  for (let i = 0; i < 3; i++) {
    if (have[i]! !== need[i]!) return have[i]! > need[i]!
  }
  return true
}

/** True when this engine can run Afar; an engine too old to answer counts as too old. */
export async function engineIsSupported($: EngineInterface): Promise<boolean> {
  try {
    const { version } = await $.session.version()
    return isAtLeast(version, MIN_ENGINE)
  } catch {
    return false
  }
}
