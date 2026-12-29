import { ToolRefusal } from './errors.ts'
import type { Returned } from './standing.ts'
import type { SchemaProblem } from './types.ts'
import { unclearNext } from './unclear.ts'

/** What a refused or held call tells the agent: what happened, and the call, field or time that moves it on. */
export interface DoorAnswer { message: string; next: string }
/** An answer from the refusal's own fields. `origin` is this app's origin, for links in `next`. */
export type AnswerEntry = DoorAnswer | ((fields: Record<string, unknown> & { origin?: string }) => DoorAnswer)

const list = (value: unknown) => Array.isArray(value) ? value.map(String).join(', ') : String(value ?? '')
/** Words around a field, or other words where the refusal does not carry it: a seed can refuse with a door code and fewer fields. */
const given = (value: unknown, words: (value: unknown) => string, without = '') => value === undefined || value === null || value === '' ? without : words(value)
const at = (address: unknown) => given(address, address => ` at ${address}`)
const classes = (value: unknown) => given(list(value), names => `the ${names} ${Array.isArray(value) && value.length !== 1 ? 'classes' : 'class'}`, 'this kind of action')
// `problems`, `arguments` and `more` come from arguments.ts. A seed refusing with the same code may send only its own fields.
const corrections = (value: unknown, more?: unknown) => Array.isArray(value) ? [...(value as SchemaProblem[]).map(({ field, reason, expected }) =>
  `${field || 'The arguments'} ${reason === 'missing' ? 'is missing; it ' : ''}must be ${expected}.`), ...(more ? ['There are more problems after these.'] : [])].join(' ') : ''
const undeclared = (f: Record<string, unknown>) => {
  const names = Array.isArray(f.arguments) ? f.arguments : [], more = Number(f.more ?? 0)
  return { names: `${list(names)}${more ? `${names.length ? ' and ' : ''}${more} ${names.length ? 'more' : more === 1 ? 'unlisted name' : 'unlisted names'}` : ''}`,
    takes: !Array.isArray(f.accepts) ? '' : f.accepts.length ? ` It takes ${list(f.accepts)}.` : ' It takes no arguments.' }
}
const agentsPage = (origin: unknown) => `${origin ?? ''}/agents`
/** Only the owner replaces a key they made here (`own_key`), and an authorization server or a consent knows nothing of it. */
const newKey = (origin: unknown, choice = '') => `Ask the owner of this app for a new key${choice}, which they make at ${agentsPage(origin)}/keys, and connect again with it.`
const repaired = ({ origin, own_key }: Record<string, unknown>) => own_key ? `No call here works with this key any more. ${newKey(origin)} Carry on with work in other apps meanwhile.`
  : `No call here works for this agent until a person pairs it again from ${agentsPage(origin)} (or the company's Business page) under an active person. Report this to the person you work for and carry on with work in other apps.`

const returnedYes = ({ at, message, again_from }: Returned) => `The yes given at ${at} carried nothing out: ${message.replace(/[^.!?]$/, '$&.')} The request waits for a person again${again_from ? `, and a yes can work from ${again_from}` : ''}.`

// Admission can fail before a saved outcome is returned. Do not infer or
// disclose whether a previous call exists from the current refusal.
const reconcile = 'For an unresolved earlier call, keep its key and arguments and check the effect with an authorized read or the operator. Do not repeat the action, switch keys or widen policy to get a result.'

const decided = (f: Record<string, unknown>) => given(f.decision_id, id => ` (decision ${id})`)

/** What moved while a request waited for a person, in words, where that is known. */
const since = (f: Record<string, unknown>) => Array.isArray(f.changed) ? ` Changed after this was asked: ${list(f.changed)}.` : ''
/** A request that waited for a person while what it rests on changed. It ended before anything ran, so asking again is safe. */
const lapsed = (f: Record<string, unknown>): DoorAnswer => ({
  message: `${Array.isArray(f.changed) ? since(f).trimStart()
    : `After this was asked, the revision it was checked against moved from ${f.asked_revision} to ${f.current_revision ?? 'another one'}. That can be this record or another one that shares its revision.`} Nothing ran, and this request is closed.`,
  next: `Read it again. If the work is still wanted, make the call once more as it should be now, with a new idempotency_key${f.current_revision === undefined ? '' : ' and the revision you read as expected_revision'}: a person is asked again.`,
})

/** The Business that admitted the agent has this tool. This app cannot see whether the agent is connected to that Business too. */
const toldByBusiness = (tool: unknown, request = 'this request') => `If you are connected to the company's Business and it lists ${tool}, put ${request} on the owner's Today once: pass that tool the arguments of business_request in this answer, unchanged, then pass the need it returns to session.report there. It is a tool of the Business, not of this app.`

const parts = 'Send a file in parts that fit, each as its own call with its own idempotency_key. Split a table by rows and repeat its heading line in every part.'

/**
 * The door's code -> {message, next} table. Seeds add their own codes through
 * `createAgentDoor({ answers })`; a seed entry with the same code replaces this one.
 * A `ToolRefusal` message replaces the table's message; `fields.next` replaces its next.
 */
export const doorAnswers = {
  // Approval and review
  approval_required: f => f.url ? {
    message: `${f.approvers} must approve ${f.action} at ${f.url} before ${f.expires_at}. This request is pending.${f.returned ? ` ${returnedYes(f.returned as Returned)}` : ''}${f.first ? ' The door asks because the owner has not given a lasting yes to this way of writing to customers. Their answer covers either this one only, or this one and later ones of its kind; the receipt says which.' : ''}`,
    next: `${f.business_tool ? `${toldByBusiness(f.business_tool)} Without that tool, give the owner the link in this answer. ` : 'Give them the link. '}${f.returned ? 'Tell the person you work for why, and when a yes can work. ' : ''}Wait for the decision. Approval can start the action immediately. To check this request afterward, keep the same arguments. Use the original idempotency_key for a change${f.requestState ? `, or requestState "${f.requestState}" for a read` : ''}. Current policy still applies.${f.withdraw ? ` If this request is wrong or no longer wanted, take it back with ${f.withdraw}.` : ''} Do not start another action.`,
  } : f.method ? {
    message: `Company policy asks a person to approve everyday work, and ${f.method} cannot open an approval request.`,
    next: 'Use a tool call for this work instead: a tool call opens an approval request and answers with its link.',
  } : {
    message: 'Current approval rules prevent this call from returning the earlier outcome. The earlier action may have taken effect.',
    next: reconcile,
  },
  held_call_too_large: f => ({ message: `A person must approve this call, and it has more arguments than a waiting call can carry${given(f.max_bytes, max => `: at most ${max} bytes`)}.${given(f.sent_bytes, sent => ` These are ${sent} bytes.`)} Nothing ran and nobody was asked.`,
    next: `${parts} Each part asks for its own approval.` }),
  answer_too_large: f => ({ message: `A person approved this read, and its answer is too large to keep${given(f.max_bytes, max => `: at most ${max} bytes`)}.${given(f.sent_bytes, sent => ` It has ${sent} bytes.`)} The request is closed and nothing changed.`,
    next: 'Ask for less in one call: fewer records, a shorter period or one page. Each read asks for its own approval.' }),
  too_many_waiting: f => ({ message: `A person must approve this call, and ${f.waiting ?? 'too many'} calls from this agent already wait for one${given(f.waiting_bytes, bytes => `, with ${bytes} bytes of arguments`)}.${given(f.max_waiting, calls => ` At most ${calls} calls${given(f.max_bytes, max => ` and ${max} bytes`)} can wait.`)}${given(f.sent_bytes, sent => ` This call has ${sent} bytes.`)} It did not run and nobody was asked. Every request that waits still waits.`,
    next: `Send no more calls that need approval until some of these are answered or end. Ask the person you work for to answer them, and to decline those that are no longer needed, at ${agentsPage(f.origin)}. ${f.business_request ? `${toldByBusiness((f.business_request as { tool: string }).tool, 'the request that ends first')} Without that tool, the page above shows it. ` : ''}Then make this call again with the same arguments and idempotency_key. A call that already waits is still found by its own idempotency_key, or its requestState for a read.` }),
  // Nobody had answered it, so asking again repeats nothing.
  approval_unbound: { message: 'An update of this app closed this older request: it lacks the original Business authorization. Nothing ran.',
    next: 'Leave this request closed. If the work is still wanted, make the same call again with a new idempotency_key, or without requestState for a read: a person is asked again.' },
  approval_authority_lost: f => ({ message: `The original Business authorization for this approval is no longer valid.${f.started === false ? ' Nothing ran.' : ''}`,
    next: `This approval cannot be renewed. ${f.started === false ? 'If the work is still wanted, ask for it as new work.' : reconcile}` }),
  approval_executing: { message: 'The decision is in and the action is running.',
    next: 'Wait for the decision record to update. Do not start another action.' },
  approval_uncertain: f => ({ message: `${f.saved ? 'This app saved the approved change once, but lost the rest of its answer.'
    : `The app cannot confirm the outcome of this approved action${given(f.since, since => `: a person said yes at ${since} and nothing has been reported since`)}. ${f.read_only ? 'It only reads, so nothing was sent or changed.' : 'It may have been sent or saved.'}`}`,
    next: f.read_only ? 'If it is still wanted, ask for it again with the same arguments and without requestState: a person is asked again.'
      : `${unclearNext} ${f.checks ? 'This app looks in its own record each time this request is checked. To check it later, send the same arguments with the original idempotency_key: that only looks, and runs nothing.' : 'This request cannot find out by itself.'}` }),
  approval_interrupted: f => ({ message: `A person said yes, and the app was interrupted${f.started === false ? ' before the action started' : ''}. Nothing was done, and this request is closed.`,
    next: 'If the work is still wanted, make the same call again with a new idempotency_key: a person is asked again.' }),
  approval_rejected: f => f.reason ? { message: `A person declined this approval request. Their reason: ${f.reason}`,
    next: 'Respect the decision. Leave this request closed. Let the reason guide later work, and do not ask for the same thing in other words.' }
    : { message: 'A person declined this approval request.',
      next: 'Respect the decision. Leave this request closed and carry on with other work.' },
  taken_back: { message: 'You took this request back while it was waiting. Nothing ran.',
    next: 'Leave this request closed. Check the current instructions before starting any new work.' },
  request_unknown: { message: 'No request of yours has that id.',
    next: 'Pass the approval id, or the link, from the answer that said the request waits. Only the agent that asked, for the same person, can take a request back.' },
  request_not_waiting: f => ({ message: `${({ executing: 'A person said yes, and the action is running', executed: 'A person said yes, and the app carried it out', uncertain: 'A person said yes, and the app cannot say what came of it',
    rejected: 'A person declined this request', expired: 'The time to answer this request is over' } as Record<string, string>)[String(f.state)] ?? 'This request is closed'}. There is nothing left to take back.`,
    next: 'Read the original request in the app to check the outcome. Do not repeat the action.' }),
  approval_effect_changed: { message: 'A yes to this request no longer does what its page said. Nothing ran and the request still waits.',
    next: 'Wait for the owner to read the request again. Do not start another action.' },
  // Only the door's own check, before the tool starts, knows that nothing was sent. After that the tool may have refused a send, or lost
  // the record of one that left.
  standing_approval_withdrawn: f => f.started === false ? { message: 'The owner took back the lasting yes this call ran on, or agents were stopped, before the tool started. This call sent nothing.',
    next: 'If it is still wanted, make the same call again with the same key. Company policy or a newer lasting yes can decide it. Otherwise it waits for the owner. If an earlier call with this key left its result unclear, do first what that answer says.' }
    : { message: 'The owner took back the lasting yes this call ran on, or agents were stopped, while the call was under way. The tool confirmed no result, so something may have been sent.',
      next: unclearNext },
  no_approver: { message: 'Only an editor could answer this request, and nobody here is one. It is closed and nothing ran.',
    next: 'If it is still wanted, tell the person you work for that the owner has to add an editor or change who approves this. After that, make the same call again with a new idempotency_key, or without requestState for a read.' },
  too_late_to_ask: f => ({ message: `A person must approve this call, and the time it was for has passed${given(f.ended_at, ended => `: ${ended}`)}. Nothing ran and nobody was asked.`,
    next: 'If it is still wanted, make the call again for a later time with a new idempotency_key.' }),
  approval_expired: { message: 'This approval request is no longer available for a decision.',
    next: `Leave this request closed. ${reconcile}` },
  approval_evidence_changed: f => Array.isArray(f.changed) ? lapsed(f) : { message: 'The record, policy or approvers changed. This approval no longer applies.',
    next: `Read the current record and check the terms before proposing new work. ${reconcile}` },
  review_required: { message: 'Current review rules prevent this call from returning the earlier outcome. The earlier action may have taken effect.',
    next: reconcile },

  // Company policy
  agents_paused: f => ({
    message: f.paused_by === 'business' ? 'The Business has paused every agent at this company; no tool here runs while the pause holds.'
      : 'A person paused agents on this app\'s Agents page; no tool here runs while the pause holds.',
    next: `Lifting the pause is a person's step${at(f.resume_url)}. Stop calling tools here, tell the person you work for that agents are paused here, and carry on with work in other apps.`,
  }),
  policy_unavailable: f => ({
    message: `This app's copy of the Business policy expired${f.expired_at ? ` at ${f.expired_at}` : ''}, so every call here is refused until the Business sends a fresh one.`,
    next: 'Stop calling tools here; resending does not help until a new signed policy arrives from the Business. Tell the person you work for that this app\'s policy expired, and carry on with work in other apps.',
  }),
  policy_unset: f => ({
    message: `Company policy has no answer yet for ${classes(f.unanswered)}, so calls in ${Array.isArray(f.unanswered) && f.unanswered.length > 1 ? 'them' : 'it'} are refused.`,
    next: `For new work, a person can set policy${at(f.setup_url)}. ${reconcile}`,
  }),
  policy_blocked: f => f.again_from ? {
    message: `The limit company policy sets${f.rule ? ` before rule ${f.rule}` : ''} is used up for today. Nothing ran.`,
    next: `The limit starts again at ${f.again_from}. Do not split the work or switch keys to get around it.`,
  } : ({
    message: `Company policy${f.rule ? ` rule ${f.rule}` : ''} blocks ${classes(f.class)}${f.revision === null || f.revision === undefined ? '' : ` (policy revision ${f.revision})`}. This attempt was refused before execution.${since(f)} Earlier calls may have taken effect.`,
    next: `Report the block and continue with permitted work. ${reconcile}`,
  }),
  company_policy_denied: f => ({
    message: `${given(f.rule, rule => `This app's company rule ${rule}`, 'A company rule of this app')}${given(f.revision, revision => ` (revision ${revision})`)} denies this call.${since(f)} Earlier calls may have taken effect.`,
    next: `Report the block and continue with permitted work. ${reconcile}`,
  }),
  company_policy_unavailable: { message: 'The app could not check company policy for this call.',
    next: `Report company_policy_unavailable with the tool name. ${reconcile}` },
  company_policy_invalid: { message: 'The app returned an invalid company policy decision for this call.',
    next: `Report company_policy_invalid with the tool name. ${reconcile}` },

  // Who the agent acts for
  unauthenticated: f => f.own_key ? { message: 'This key does not work: it was stopped, it ended, or it is not a key of this app.',
    next: `${newKey(f.origin)} No sign-in or authorization server gives you one. Carry on with work in other apps meanwhile.` } : ({ message: 'This agent\'s credential is missing, expired or revoked.',
    next: `Get a fresh access token from the authorization server named at ${f.origin ?? ''}/.well-known/oauth-protected-resource/mcp for authorized work. If a fresh token is refused too, the agent was revoked: ${repaired(f)}` }),
  token_in_query: { message: 'Access tokens in the URL are refused.',
    next: 'Send the token in the Authorization header as "Bearer <token>" and remove access_token from the URL.' },
  consent_revoked: f => ({ message: 'The consent that let this agent act here was withdrawn.', next: repaired(f) }),
  agent_revoked: f => ({ message: 'The owner of this app stopped this agent. A request that was waiting for a person is closed, and nothing ran.', next: repaired(f) }),
  sponsor_unavailable: f => ({ message: 'The person this agent acts for is no longer active in this app, so the agent cannot act for them.', next: repaired(f) }),
  insufficient_scope: f => ({ message: `This call needs the ${f.scope ?? 'tool\'s'} scope, which this agent does not have.`,
    next: f.own_key ? `${f.wider ? `${newKey(f.origin, ` with "${f.wider}"`)} No sign-in or authorization server adds to a key.` : 'No key of this app opens this. Ask the person you work for to do it in the app.'} What this key opens keeps working.` : `For new work, request a token that includes scope ${f.scope ?? 'named in the WWW-Authenticate header'}; a person grants it when they approve that request. Tools within your current scopes keep working.` }),
  self_escalation: { message: 'This call would widen the access of the person this agent acts for (or the agent itself), which an agent cannot do for its own sponsor.',
    next: 'Leave your own sponsor out of the access change; the same call for another person is allowed. A person makes their own access change in the app.' },
  narrowing_contract_violation: { message: 'This tool refused these arguments because they would widen access.',
    next: 'Pass arguments that remove or keep access.' },
  native_proof_required: f => ({ message: `This call requires confirmation by a person with a recent sign-in${given(f.kind, kind => ` (${kind})`)}.`,
    next: `For new work, ${given(f.handoff, address => `send the person to ${address} to confirm`, 'ask the person to confirm in this app')}. Include their proof reference in params._meta["com.runeditrun/native-proof"] with the same arguments and idempotency_key. ${reconcile}` }),
  operation_mismatch: { message: 'This call names an operation the door did not admit, has not finished, or that belongs to another agent, tool or person.',
    next: 'Run each item inside the operation the door returned for your own finished call, with that operation\'s id.' },

  // The call itself
  tool_not_found: f => f.address !== undefined ? { message: `No record address here has the form of ${f.address || 'an empty one'}.${given(list(f.addresses), forms => ` The addresses this agent can read: ${forms}.`)}`,
    next: list(f.addresses) ? 'Take the uri from a list tool or a finished call\'s links, or fill in one of those forms, then read that.' : 'This connection has no address to read. Work through tools/list and the tools it returns.' } : ({ message: `No tool${f.name ? ` named ${f.name}` : ''} is offered to this agent here.`, next: 'Call tools/list for the tools this door offers now, then call one of those.' }),
  capability_not_declared: f => ({ message: `This app does not offer ${f.capability ?? 'this'} through its agent door.`, next: `Work through tools/list and the tools it returns; ${f.capability ?? 'this'} is not available here.` }),
  resource_unavailable: { message: 'That resource does not exist here or this agent cannot see it.', next: 'Call resources/templates/list for readable resources, or a list tool for a current URI, then read that.' },
  invalid_arguments: f => ({
    message: corrections(f.problems, f.more_problems) || (f.field ? `Argument ${f.field} is ${f.reason ?? 'invalid'}.`
      : f.arguments ? `This tool takes only its declared arguments, not ${undeclared(f).names}.${undeclared(f).takes}` : 'The arguments do not match this tool\'s input schema.'),
    next: f.field === 'requestState' ? 'Pass the requestState from this same call\'s own approval_required answer, with the same arguments, or omit it for a new read.'
      : f.arguments ? `Remove ${undeclared(f).names} for a new call.` : f.problems ? 'Correct this and call again. This attempt changed nothing. Keep the original arguments when checking an earlier request.'
      : `Check ${f.field ?? 'the arguments'} against the inputSchema in tools/list. Keep the original arguments when checking an earlier request.`,
  }),
  undeclared_arguments: f => ({ message: `This tool does not take ${undeclared(f).names}, so the call did not run.${undeclared(f).takes}`,
    next: `Send what you meant under a name the tool takes, or remove ${undeclared(f).names}, then call again. The same idempotency_key still works.` }),
  idempotency_key_required: f => ({ message: ['This tool changes data and needs an idempotency_key.',
    corrections(Array.isArray(f.problems) ? f.problems.filter((problem: SchemaProblem) => problem.field !== 'idempotency_key') : undefined, f.more_problems)].filter(Boolean).join(' '),
    next: `For a new action, choose a unique key of up to 200 characters. ${reconcile}` }),
  idempotency_conflict: { message: 'This idempotency_key already identifies a different request.',
    next: `Use a unique key only for a separate, authorized action. ${reconcile}` },
  call_in_progress: { message: 'An earlier call with this idempotency_key has not said how it ended. It may still be running, and it may have been sent or saved. This call did not run.',
    next: unclearNext },
  revision_conflict: f => Array.isArray(f.changed) || f.asked_revision !== undefined ? lapsed(f) : ({ message: `This call failed its revision check.${given(f.current_revision, revision => ` The current revision is ${revision}.`)}`,
    next: `Read the record again. For a new change, set expected_revision to the revision you checked. ${reconcile}` }),
  decision_busy: { message: 'The app was busy with another policy decision and did not admit this call.',
    next: `Allow the other decision to finish. ${reconcile}` },
  target_invalid: { message: 'The app returned an invalid target for this call.',
    next: 'Report target_invalid with the tool name to the person you work for and carry on with other tools.' },
  summary_invalid: { message: 'The app could not describe this action for a person to read, so the call did not run. Nothing was changed.',
    next: 'Report summary_invalid with the tool name to the person you work for and carry on with other tools.' },
  output_invalid: f => ({ message: `The tool ran but its result failed validation${decided(f)}. ${f.read_only ? 'It only reads, so nothing was sent or changed.' : 'It may have been sent or saved.'}`,
    next: f.read_only ? 'Report output_invalid with the tool name to the person you work for, and carry on with other tools.' : unclearNext }),
  execution_failed: f => f.started !== false && !f.read_only ? { message: `The tool stopped after it started${decided(f)}. It may have been sent or saved.`, next: unclearNext }
    : f.approved ? { message: `The app failed before this approved action started${decided(f)}. Nothing ran, and the request is closed.`,
      next: 'Report execution_failed with the tool name. If the work is still wanted, call again with a new idempotency_key: a person is asked again.' }
    : f.read_only ? { message: `The app failed while it read this${decided(f)}. Nothing was sent or changed.`,
      next: 'Make the same call again later. If it fails again, report execution_failed with the tool name to the person you work for.' }
    : { message: 'The app failed before this call started. Nothing ran: this attempt sent and saved nothing.',
      next: 'Make the same call again later, with the same arguments and idempotency_key. If an earlier attempt with this key left its result unclear, do first what that answer says. If it fails again, report execution_failed with the tool name to the person you work for.' },
  subject_erasure_in_progress: { message: 'A person this call concerns has been erased from this app, or their erasure is still running, so the call did not run.',
    next: 'Leave that person\'s records alone and carry on with other work.' },
  subject_erased: { message: 'The person this call concerns was erased from this app; only a tombstone of the call remains.',
    next: 'Do not resend or recreate their data. If the call was also about other people, send it without this person as new work.' },

  // Generic codes a seed can refuse with; the seed's ToolRefusal message names the record.
  not_found: { message: 'No record matches what this call named.', next: 'Find the current id with this app\'s list or search tools, and verify it before any new work.' },
  forbidden: { message: 'The person this agent acts for lacks the access this needs here.', next: 'Carry on with other work; a person with that access does this step in the app.' },
  conflict: { message: 'The current record prevents this change.', next: `Read the current record. ${reconcile}` },
  'invalid_*': f => ({ message: `The ${String(f.code).slice(8).replace(/_/g, ' ')} given is invalid.`,
    next: 'Correct it to match the tool\'s inputSchema (tools/list shows it) for a new call.' }),

  // The wire
  rate_limited: f => ({ message: `This agent passed the door's limit of ${given(f.limit, limit => `${limit} `)}requests per minute.`, next: `Wait ${given(f.retry_after, seconds => `${seconds} seconds (Retry-After)`, 'a minute')} before further calls. ${reconcile}` }),
  origin_refused: f => ({ message: `Requests from ${given(f.from, from => `origin ${from}`, 'this origin')} are refused here.`, next: `Send the request without an Origin header, or from ${f.origin ?? 'this app\'s own origin'}.` }),
  body_too_large: f => ({ message: `This request is ${f.sent_bytes === undefined ? 'larger' : `${f.sent_bytes} bytes, more`} than ${given(f.max_bytes, max => `the ${max} bytes `)}this app takes in one request. Nothing ran.`,
    next: `${parts} A file sent as base64 grows by a third${given(f.max_bytes, max => `, so at most about ${Math.floor(Number(max) * 0.74)} bytes of file fit in one request`)}.` }),
  invalid_request: { message: 'The body is not a JSON-RPC 2.0 request.',
    next: 'Send one JSON object with jsonrpc "2.0", a string method, optional object params and an optional string or number id.' },
  unsupported_protocol_version: f => ({ message: `${given(f.requested, version => `MCP protocol version ${version}`, 'This MCP protocol version')} is not supported here.${given(list(f.supported), versions => ` Supported versions: ${versions}.`)}`,
    next: `Send MCP-Protocol-Version as one of ${given(list(f.supported), String, 'the versions server/discover names')}.` }),
  header_mismatch: { message: 'A transport header disagrees with the request body.',
    next: 'Set Mcp-Method to the body\'s method, Mcp-Name to its tool name or resource URI, and the same protocol version in MCP-Protocol-Version and params._meta.' },
  method_not_found: f => ({ message: `This door has no ${given(f.method, method => `method ${method}`, 'such method')}.`, next: given(list(f.supported), methods => `Use one of ${methods}.`, 'Call server/discover for what this door offers.') }),
  method_not_allowed: f => ({ message: 'This MCP door takes POST only.', next: `Send JSON-RPC as a POST to ${f.origin ?? ''}/mcp.` }),
  prompt_unavailable: f => ({ message: `No ${given(f.name, name => `prompt named ${name}`, 'such prompt')} is offered here.`, next: 'Call prompts/list for the prompts offered here.' }),
  invalid_prompt_arguments: { message: 'Prompt arguments must be an object of string values.', next: 'Resend with every argument value as a string.' },
} satisfies Record<string, AnswerEntry>

export type DoorCode = keyof typeof doorAnswers

/** The answer for a code: a seed entry first, then the door's, then the `invalid_*` family. A seed's own `execution_failed` tells of a change
 * that may have landed, so it is not used where nothing ran or the tool only reads. */
export function answerFor(code: string, fields: Record<string, unknown> = {}, seed: Record<string, AnswerEntry> = {}): DoorAnswer | null {
  const harmless = code === 'execution_failed' && (fields.started === false || fields.read_only === true)
  const entry: AnswerEntry | undefined = Object.hasOwn(seed, code) && !harmless ? seed[code] : Object.hasOwn(doorAnswers, code) ? doorAnswers[code as DoorCode]
    : code.startsWith('invalid_') ? doorAnswers['invalid_*'] : undefined
  if (!entry) return null
  return typeof entry === 'function' ? entry({ ...fields, code }) : entry
}

/** A refusal Base raises from inside a tool run: the table's message, with the fields it names. */
export const refused = (code: DoorCode, details: Record<string, unknown> = {}) => new ToolRefusal(code, answerFor(code, details)!.message, details, { untrusted: false })
