import type { EngineInterface } from 'claude-code'
import { versionedStore } from '../compat/store'

/** How full a plan window is when a phone hears about it, once each until the window resets. */
const LEVELS = [100, 80]
const KEY = 'push.usage.'
export const LABELS: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'Weekly limit', spend_limit: 'Spend limit' }

type Told = { resetsAt: string; level: number }
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The newest plan reading any terminal took, for whichever one answers a phone. */
const LATEST = 'plan.latest'
export type PlanLimit = { kind: string; percentUsed: number; resetsAt?: number }
type Reading = { at: number; limits: PlanLimit[] }

/**
 * Keeps a terminal's plan reading when it is the newest. `$.session.usage()`
 * holds what this process's last API reply said, so the terminal that answers
 * a ping may hold an old one; a turn that just ended holds a fresh one.
 */
export async function rememberPlan($: EngineInterface, limits: PlanLimit[], at = Date.now()): Promise<void> {
  for (;;) {
    const held = await versionedStore($).get(LATEST, { isVersioned: true })
    const prior = held.value as Reading | undefined
    if (prior && prior.at >= at) return
    if ((await versionedStore($).set(LATEST, { at, limits } satisfies Reading, { ifVersion: held.version })).isSet) return
  }
}

/** The newest reading kept, if any terminal kept one. */
export async function latestPlan($: EngineInterface): Promise<PlanLimit[] | undefined> {
  return ((await versionedStore($).get(LATEST)) as Reading | undefined)?.limits
}

/** "16:00" by this computer's clock, which is the person's own. */
export function clock(iso: string | number): string | undefined {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return undefined
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

/** When a window resets: its clock time today, else with the weekday in front ("Wed 12:00"), as a weekly window resets days away. */
function resetWhen(iso: string, now: number): string | undefined {
  const time = clock(iso)
  if (!time || new Date(iso).toDateString() === new Date(now).toDateString()) return time
  return `${WEEKDAYS[new Date(iso).getDay()]} ${time}`
}

function line(kind: string, percent: number, level: number, resetsAt: string | undefined, now: number): string {
  const label = LABELS[kind] ?? kind
  const time = resetsAt ? resetWhen(resetsAt, now) : undefined
  const head = level >= 100 ? `${label} reached.` : `${label} at ${Math.round(percent)}%.`
  return time ? `${head} Resets ${time}.` : head
}

/**
 * The plan windows that passed 80% or reached 100% since a phone was last
 * told, as the lines a usage push says. Each level is told once per window
 * (until its reset time changes), and only by the terminal that claims it.
 */
export async function usageAlerts($: EngineInterface, now = Date.now()): Promise<string[]> {
  let limits: { kind: string; percentUsed: number; resetsAt?: string }[]
  try { limits = (await $.session.usage()).rateLimits } catch { return [] }
  const lines: string[] = []
  for (const limit of limits) {
    const level = LEVELS.find(l => limit.percentUsed >= l)
    if (level === undefined) continue
    const resetsAt = limit.resetsAt ?? ''
    for (;;) {
      const held = await versionedStore($).get(KEY + limit.kind, { isVersioned: true })
      const told = held.value as Told | undefined
      if (told && told.resetsAt === resetsAt && told.level >= level) break
      const next: Told = { resetsAt, level }
      if ((await versionedStore($).set(KEY + limit.kind, next, { ifVersion: held.version })).isSet) {
        lines.push(line(limit.kind, limit.percentUsed, level, limit.resetsAt, now))
        break
      }
    }
  }
  return lines
}
