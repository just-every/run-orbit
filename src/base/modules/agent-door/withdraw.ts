import { approvalView, type ApprovalRecord, type SavedApproval } from './approvals.ts'
import { refused } from './answers.ts'
import { settled } from './interrupted.ts'
import { closeWaiting } from './lapsed-requests.ts'
import type { Runtime, ToolDefinition } from './types.ts'
import { withdrawName as named } from './conformance/tool-name.mjs'

/** The door offers this in every app, beside the tools of the app that write. */
export const withdrawName = (rt: Runtime) => named(rt.options.seed)
export const TAKEN_BACK = 'taken_back'

const read = (rt: Runtime, id: string) => rt.options.db.prepare('SELECT * FROM agent_door_approvals WHERE id=?').bind(id).first<ApprovalRecord>()

/** An agent takes back a request that it made itself and that still waits. It does nothing for anybody outside and only ends the agent's
 * own question, so no rule of the policy is asked, and pipeline.ts runs it without a decision. A yes given at the same moment wins. */
export function withdrawTool(rt: Runtime): ToolDefinition {
  return {
    name: withdrawName(rt), title: 'Take back a request', scope: '', readOnly: false, classes: [], clauses: ['BASE-AGENT-008'],
    description: 'Take back a request of your own that still waits for a person\'s yes, such as one that is wrong or no longer wanted. It closes, and nothing of it runs. A request that a person has already answered stays as it is. Nobody has to approve this.',
    inputSchema: { type: 'object', properties: { request: { type: 'string', minLength: 1, maxLength: 500, description: 'The approval id from the answer that said the request waits, or its link.' } }, required: ['request'], additionalProperties: false },
    outputSchema: { type: 'object', properties: { request: { type: 'string' }, state: { const: 'taken_back' } }, required: ['request', 'state'], additionalProperties: false },
    classify: () => [],
    async run({ request }, { agent, person }) {
      const id = String(request).split(/[?#]/)[0]!.split('/').pop()!, done = { result: { request: id, state: TAKEN_BACK } }
      for (;;) {
        const found = await read(rt, id), row = found && await settled(rt, found), saved: SavedApproval | null = row && JSON.parse(row.saved)
        // Another's request, one that was erased and one that never was read the same.
        if (saved?.principal?.agent.id !== agent.id || saved.principal.person.id !== person.id) throw refused('request_unknown')
        const { state, code } = approvalView(rt, row!)
        if (code === TAKEN_BACK) return done
        if (state !== 'pending') throw refused('request_not_waiting', { state })
        // One of two people can say yes in between: the request then still waits, in a later version.
        if (await closeWaiting(rt, row!, saved, { code: TAKEN_BACK, fields: {} })) return done
      }
    },
  }
}
