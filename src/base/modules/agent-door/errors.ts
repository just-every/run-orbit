export class ToolRefusal extends Error {
  code: string
  details: Record<string, unknown>
  untrusted?: boolean
  uncertain: boolean
  repeatable: boolean
  /** `message` says what happened, naming the record; `details.next` (or the code's entry in the answers table) says what the agent can do next.
   * `untrusted` says whether the message or details repeat words from outside the company; left out, the tool's own mark holds.
   * `uncertain` says that the effect may have landed all the same, as after a lost reply: the call then stays counted in the day's limits.
   * In `details` it also closes the key: the same call answers this again and does not run. As an option it says that the tool looks for
   * what the earlier run did before it does anything, so that the same call can run again to find out (`repeatable`). */
  constructor(code: string, message: string, details: Record<string, unknown> = {}, { untrusted, uncertain }: { untrusted?: boolean; uncertain?: boolean } = {}) {
    super(message); this.name = 'ToolRefusal'; this.code = code; this.details = details; this.untrusted = untrusted
    this.repeatable = uncertain === true; this.uncertain = uncertain ?? details.uncertain === true
  }
}
/** When a call the tool refused can work again: `again_from` in the refusal's details, an ISO time, or null where the tool knows only
 * that the reason ends by itself. Undefined: the refusal is final. */
export function againFrom(details?: Record<string, unknown>): string | null | undefined {
  const at = details?.again_from
  if (at !== null && typeof at !== 'string') return undefined
  const time = Date.parse(at ?? '')
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}
/** The time a refused call was for, when the tool did nothing because it had passed: `too_late_since` in the refusal's details, an ISO time. */
export function tooLateSince(details?: Record<string, unknown>): string | undefined {
  const time = typeof details?.too_late_since === 'string' ? Date.parse(details.too_late_since) : NaN
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}
export const json = (value: unknown, status = 200, headers: HeadersInit = {}) => Response.json(value, { status, headers: { 'cache-control': 'no-store', ...headers } })
export const error = (code: string, status = 400, fields: Record<string, unknown> = {}) => json({ code, ...fields }, status)
