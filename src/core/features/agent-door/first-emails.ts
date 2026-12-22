import type {Runtime, ToolContext, ToolDefinition} from '../../../base/modules/agent-door/index.ts';
import {decide} from '../../../base/modules/agent-door/policy/decide.ts';
import {policyState, setupUrl} from '../../../base/modules/agent-door/policy-store.ts';
import {activeStanding, standingApplies, stillStanding} from '../../../base/modules/agent-door/standing.ts';
import type {PlatformBindings} from '../../platform/assets';
import {draftMailDatabase} from '../outreach/record-mail-storage';
import {loggedContact} from '../switch-on/logged-contact';
import {refused} from './answers';
import {isKnown} from './correspondence';
import {orbitPeople} from './people';
import {installationTrust} from './trust';

/** Emails the company starts to somebody who has not written to it. The owner says yes to the first one, and that yes
 * stands for the later ones until he takes it back. */
export const FIRST_EMAILS = 'orbit.prospects.first-emails';
const words = {[FIRST_EMAILS]:'Your yes sends this email and lets the company’s agents send later first emails to people who have not written to you, and one follow-up to each, without asking you, until you take it back on the Agents page under Standing approvals.'};

const researched = (db:D1Database, evidence:unknown) => db.prepare('SELECT 1 FROM prospect_evidence_claims WHERE id=?').bind(evidence).first();
/** A person sent the first email themselves, or approved that very one. */
const startedByAPerson = (db:D1Database, opportunity:unknown, message:unknown) => db.prepare(`SELECT 1 FROM timeline_entry_records link
  JOIN timeline_entries t ON t.id=link.timeline_entry_id AND t.kind='message.accepted' AND json_extract(t.payload_json,'$.messageId')=?2
  WHERE link.record_type='opportunity' AND link.record_id=?1
    AND (t.actor_type<>'agent' OR json_array_length(t.payload_json,'$.approvers')>0)`).bind(opportunity,message).first();

/** An answer to somebody's enquiry or letter, a letter to somebody who has written back or is a client, the second touch
 * after an enquiry's answer, and the second touch a person's own yes began are no approach to a stranger. */
export const firstEmailStanding = (db:D1Database, continuing:boolean):NonNullable<ToolDefinition['standing']> => ({
  words,
  async kind(args,ctx) {
    if (!await researched(db,args.evidence_id)) return null;
    // Somebody the company's own scripts wrote to is refused as already_contacted, not put to the owner.
    if (!continuing && !ctx.approvers.length) {
      const id = String(args.id), contact = await (await draftMailDatabase(db,id)).prepare('SELECT recipient_contact_id FROM drafts WHERE id=?').bind(id).first<string>('recipient_contact_id');
      if (contact && await loggedContact(db,contact,null)) return null;
    }
    if (continuing && (await isKnown(db,String(args.contact_id)) || await startedByAPerson(db,args.opportunity_id,args.message_id))) return null;
    return FIRST_EMAILS;
  },
});

/** The owner can take the yes back at any moment. Each native write asserts that it still stands. */
export const standingFence = (write:D1Database, {standing}:ToolContext) => standing ? [write.prepare(
  `INSERT INTO runtime_controls(name,value) SELECT 'standing_approval',NULL WHERE NOT (${standing.sql})`).bind(...standing.bindings)] : [];
export async function assertStanding(db:D1Database, {standing}:ToolContext) {
  if (standing && !await stillStanding(db,standing)) throw refused('standing_approval_withdrawn');
}

/** Whether a first email needs a yes now, decided by the same policy code the call itself meets. */
export async function firstEmailPermission(bindings:PlatformBindings, ctx:ToolContext) {
  const trust = installationTrust(bindings);
  if (!trust) return null;
  const rt = {options:{seed:ctx.seed,db:bindings.DB,origin:ctx.origin,trust,people:orbitPeople(bindings)},tools:[],now:ctx.now} as unknown as Runtime;
  const state = await policyState(rt), call = {seed:ctx.seed,specialist:ctx.agent.specialist??null,agent:ctx.agent.id};
  const decision = decide({document:state.document,revision:state.revision,usageToday:()=>0,
    call:{...call,classes:[{class:'external',facts:{measure:1,counterparty:'new'}}]}});
  if (state.business && standingApplies({standing:firstEmailStanding(bindings.DB,false)},FIRST_EMAILS,state.document,decision,call))
    return await activeStanding(rt,FIRST_EMAILS,state.business,trust.installationId)
      ? {state:'allowed',explanation:'The owner has said yes to first emails. orbit.prospects.contact sends without asking until the owner takes that back.'}
      : {state:'first_asks',explanation:'The next first email to somebody who has not written to the company waits for the owner’s yes, and that email is sent when they say it. The same yes covers later first emails and one follow-up to each. Answers to an enquiry do not wait. Ask with one email, then carry on with other work until it is answered.'};
  switch (decision.result) {
    case 'autonomous': return {state:'allowed',explanation:'Company policy lets first emails go without asking, within any limit it sets. Past a limit its next rule decides.'};
    case 'review': return {state:'allowed_with_review',explanation:'First emails go at once and a person looks at them afterwards.'};
    case 'approval': return {state:'each_asks',explanation:'Company policy asks for a yes on every first email. One yes covers one email.'};
    case 'blocked': return {state:'blocked',explanation:`Company policy does not let you send first emails. A person can change that at ${setupUrl(rt,state)}.`};
    default: return {state:'not_set',explanation:`Company policy has no answer for first emails yet. A person sets it at ${setupUrl(rt,state)}.`};
  }
}
