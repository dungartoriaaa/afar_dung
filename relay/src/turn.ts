import type { Env } from "./env"
import { HttpError, json, requireValue } from "./http"

const analyticsUrl = "https://api.cloudflare.com/client/v4/graphql"
const usageQuery = `query TurnUsage($account: string!, $first: Date!, $today: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $first, date_leq: $today }) {
        sum { egressBytes }
      }
    }
  }
}`

async function post<T>(url: string, token: string, data: unknown): Promise<T> {
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "error",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(data)
    })
    if (response.ok) return await response.json<T>()
  } catch { /* Provider details and credentials stay out of errors. */ }
  throw new HttpError(502, "turn-provider-error")
}

export async function monthEgress(env: Env, time: number) {
  requireValue(env.TURN_ACCOUNT_ID && env.TURN_ANALYTICS_API_TOKEN, 503, "turn-unavailable")
  const today = new Date(time).toISOString().slice(0, 10)
  type Group = { sum: { egressBytes: number } }
  const result = await post<{
    errors?: unknown[]
    data?: { viewer: { accounts: { callsTurnUsageAdaptiveGroups: Group[] }[] } }
  }>(analyticsUrl, env.TURN_ANALYTICS_API_TOKEN, {
    query: usageQuery,
    variables: { account: env.TURN_ACCOUNT_ID, first: today.slice(0, 8) + "01", today }
  })
  const accounts = result?.data?.viewer?.accounts
  const groups = accounts?.[0]?.callsTurnUsageAdaptiveGroups
  requireValue(!result?.errors?.length && accounts?.length === 1 && Array.isArray(groups) && groups.length <= 1,
    502, "turn-provider-error")
  const bytes = groups.length ? groups[0]?.sum?.egressBytes : 0
  requireValue(Number.isSafeInteger(bytes) && bytes >= 0, 502, "turn-provider-error")
  return bytes
}

type IceServer = { urls: string[]; username?: string; credential?: string }

export async function turnCredentials(env: Env) {
  requireValue(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN, 503, "turn-unavailable")
  const url = "https://rtc.live.cloudflare.com/v1/turn/keys/" + encodeURIComponent(env.TURN_KEY_ID)
  const { iceServers } = await post<{ iceServers: IceServer[] }>(
    url + "/credentials/generate-ice-servers", env.TURN_KEY_API_TOKEN, { ttl: 3600 })
  requireValue(Array.isArray(iceServers) && iceServers.some(server => server?.username && server.credential &&
    Array.isArray(server.urls) && server.urls.some(url => /^turns?:/.test(url))), 502, "turn-provider-error")
  return json({ iceServers })
}
