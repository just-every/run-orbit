import {answerFor,ToolRefusal,type AnswerEntry,type doorAnswers} from '../../../base/modules/agent-door/index.ts';

export const stopHold = 'Keep this recipient paused across channels. Preserve stops and original evidence. Leave ambiguous replies to the owner even if can_answer is true. Do not retry.';

/** Orbit's own refusal codes, added to the door's table: what happened, and what the agent can do next. */
export const orbitAnswers = {
  native_unavailable: {message:'Orbit cannot do this here yet: the connection or setting it needs is not in place. Nothing ran.',
    next:'Report this to the person you work for; a person sets it up in Orbit. Carry on with other tools.'},
  person_decides: {message:'This person is marked Do not contact, and only a person can lift that. Nothing was written.',
    next:'Preserve this stop across channels.'},
  audience_changed: {message:'Who can see this handoff changed after you read it. Nothing was written.',
    next:'Read the handoff again with orbit.handoffs.read, then resend with its current audience revision and a new idempotency_key.'},
  outside_sending_hours: f=>({message:`It is outside the recipient's sending hours, so the email was not sent.`,
    next:`Do not retry this email, even after ${f.retry_at}.`}),
  sending_limit: f=>({message:`Orbit's sending pace holds this email for now${f.reason?`: ${f.reason}`:''}. Nothing was sent.`,
    next:`Do not retry this email, even after ${f.retry_at}.`}),
  already_approved: f=>({message:`This email is approved already and has not been sent yet. It may leave automatically at ${f.leaves_at}.`,
    next:'Do not send it again and do not ask again; carry on with other work. orbit://outreach/<message_id> says when it has gone, or why it did not.'}),
  draft_declined: {message:'A person said no to this exact email. Their yes to others does not cover it, so nothing was sent.',
    next:'Respect the refusal. Leave the draft unsent and do not retry.'},
  draft_refusal_unknown: {message:'An earlier refusal is missing details. Orbit cannot tell whether this is the same email. Nothing was sent.',
    next:'Leave automatic contact paused. Ask the owner to check the original refusal and the current draft in Orbit. Only a person can approve a different, verified email. If unsure, leave it unsent. Do not retry.'},
  approval_expired: {message:'It ran out unanswered and nothing was sent.',
    next:'Leave the decision expired. Do not retry or change keys.'},
  first_emails_held: f=>({message:`${f.reason} Nothing was sent.`,
    next:`Respect the first-email hold until ${f.retry_at}. Do not retry. Check replies and follow-ups separately.`}),
  send_log_out_of_date: f=>({message:`The company's old tool still sends until ${f.sends_until}, and its sends are loaded only up to ${f.loaded_to??'no known time'}. It may have written to this person since, so nothing was sent.`,
    next:`Check coverage with orbit.switch_on.read and compare the original log. Keep affected recipients paused. Do not retry.`}),
  already_contacted: f=>({message:`Orbit did not send this ${f.reason==='answer'?'answer':f.reason==='second_touch'?'second email':'first email'}, because the company's own scripts already wrote to ${f.recipient??'this person'}${f.reason==='answer'?' since they asked':''}: ${f.sends??'one or more'} email${f.sends===1?'':'s'} in the loaded send log${typeof f.last_sent_at==='string'?`, the last on ${f.last_sent_at.slice(0,10)}`:', time unknown'}.${f.stopped?' The log flags a stop. It could reflect an opt-out, a complaint or a delivery failure. Failed delivery alone does not prove a personal refusal.':''}${f.late?' That log was loaded after you asked for approval, so the person approving had not been told.':''}`,
    next:f.late?`Leave the log in place and report the earlier contact to the owner. ${f.stopped?stopHold:'Preserve every stop and do not retry.'}`
      :`Leave the draft at ${f.draft_url} unsent and keep the log at ${f.log_url} in place. Check existing evidence with orbit.switch_on.read. ${f.stopped?stopHold:'Preserve every stop and do not retry.'}`}),
  operation_not_found: {message:'No handoff operation matches what this call named.',
    next:'Read the deal\'s handoffs with orbit.handoffs.read for current ids, then resend with one of them.'},
  unsupported_operation: {message:'Handoff writes target only opportunities/<deal id>/handoffs/<handoff id>. Nothing was written.',
    next:'Resend with a target in that form; orbit.handoffs.read lists the deal\'s handoffs.'},
  evidence_not_on_record: {message:'A cited signal is not on this deal. Nothing was written.',
    next:'Cite only signals orbit.signals.list returns for this deal, then resend with a new idempotency_key.'},
  mention_ambiguous: {message:'A mention in the text matches more than one teammate. Nothing was written.',
    next:'Name the teammate unambiguously (full name or email), then resend with a new idempotency_key.'},
  mention_without_access: {message:'A mentioned teammate cannot see this deal. Nothing was written.',
    next:'Remove that mention, or ask a person to share the deal with them first, then resend with a new idempotency_key.'},
  source_too_large: {message:'The evidence this call cites is larger than 2 MB, so it cannot be snapshotted. Nothing was written.',
    next:'Cite a smaller record or fewer items, then resend.'},
  unsupported_record_state_kind: {message:'Record state is offered only for a deal\'s handoff targets.',
    next:'Leave record state out, or name opportunities/<deal id>/handoffs/<handoff id>, then resend.'},
  unsupported_record_state_schema: {message:'Orbit does not offer the requested record state schema.',
    next:'Leave the record state schema out and resend.'},
  reserved_act_unavailable: {message:'Orbit cannot prepare this callback while agents are paused or records are being restored.',
    next:'Wait for access to resume, then check the customer request and the current handoff before trying again.'},
  unavailable: {message:'Orbit is restoring an archive, so this call did not run.',
    next:'Leave the call paused. Report the gap to the owner. Do not retry.'},
} satisfies Record<string,AnswerEntry>;

export type OrbitCode = keyof typeof orbitAnswers|keyof typeof doorAnswers;
export const isOrbitCode = (code:string):code is OrbitCode => answerFor(code,{},orbitAnswers)!==null;

/** A refusal with the table's words for the code, naming the fields it uses. */
export const refused = (code:OrbitCode,details:Record<string,unknown>={}) =>
  new ToolRefusal(code,answerFor(code,details,orbitAnswers)!.message,details);

/** What to do after a revision conflict whose current revision the refusal cannot name. */
export const reread = 'Read the record again for its current revision, then resend with that revision and a new idempotency_key.';
