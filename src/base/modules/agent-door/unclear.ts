import type { CallResult } from './types.ts'

/** The next step after a call whose effect may have landed. One wording for every such answer: an agent that reads it as "try again" sends,
 * pays or saves a second time. */
export const unclearNext = 'Look at the record in this app and at the service it sends or pays through. Do not repeat it, with this idempotency_key or another one. Tell the owner what you found, also where you cannot tell.'

/** The door's own codes after which it cannot say what the call did. */
const codes = ['execution_failed', 'approval_uncertain', 'call_in_progress', 'output_invalid', 'standing_approval_withdrawn']
export const marks = (code: string | undefined) => codes.includes(code ?? '')

/** Every answer that leaves the effect open carries `uncertain: true`, also one that was saved before the door said so. A tool that only
 * reads changed nothing, and `started: false` says that this call did not either. */
export function marked(result: CallResult, reads: boolean): CallResult {
  if (result.outcome !== 'refused' || !marks(result.code) || result.fields?.started === false) return result
  return { ...result, fields: { ...result.fields, ...(reads ? { read_only: true } : { uncertain: true }) } }
}
