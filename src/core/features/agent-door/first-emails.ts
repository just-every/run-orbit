import type {Principal, Runtime, StandingKinds, ToolContext} from '../../../base/modules/agent-door/index.ts';
import {decide} from '../../../base/modules/agent-door/policy/decide.ts';
import {policyState, setupUrl} from '../../../base/modules/agent-door/policy-store.ts';
import {standingNotice} from '../../../base/modules/agent-door/standing.ts';
import type {PlatformBindings} from '../../platform/assets';
import {draftMailDatabase} from '../outreach/record-mail-storage';
import {loggedContact} from '../switch-on/logged-contact';
import {readOldTool} from '../switch-on/old-tool';
import {refused} from './answers';
import {isKnown} from './correspondence';
import {installationTrust} from './installation-trust';
import {orbitPeople} from './people';

/** Emails the company starts to somebody who has not written to it. The owner says yes to the first one. A lasting yes
 * covers the later ones until they take it back. */
export const FIRST_EMAILS = 'orbit.prospects.first-emails';
const words = {[FIRST_EMAILS]:'First emails to people who have not written to your company, and one follow-up to each. They go out Monday to Friday, 08:00 to 18:00 the recipient’s time.'};

const researched = (db:D1Database, evidence:unknown) => db.prepare('SELECT 1 FROM prospect_evidence_claims WHERE id=?').bind(evidence).first();
/** A person sent the first email themselves, or approved that very one. */
const startedByAPerson = (db:D1Database, opportunity:unknown, message:unknown) => db.prepare(`SELECT 1 FROM timeline_entry_records link
  JOIN timeline_entries t ON t.id=link.timeline_entry_id AND t.kind='message.accepted' AND json_extract(t.payload_json,'$.messageId')=?2
  WHERE link.record_type='opportunity' AND link.record_id=?1
    AND (t.actor_type<>'agent' OR json_array_length(t.payload_json,'$.approvers')>0)`).bind(opportunity,message).first();

/** An answer to somebody's enquiry or letter, a letter to somebody who has written back or is a client, the second touch
 * after an enquiry's answer, and the second touch a person's own yes began are no approach to a stranger. */
export const firstEmailStanding = (db:D1Database, continuing:boolean):StandingKinds => ({
  words,
  async kind(args,ctx) {
    if (!await researched(db,args.evidence_id)) return null;
    // Somebody the company's own scripts wrote to is refused as already_contacted, not put to the owner. While an old tool's
    // latest sends are missing nobody knows, so that is refused as send_log_out_of_date and the agent loads them first.
    // While the owner holds every first email for that tool's last day, asking them for one is refused as first_emails_held.
    if (!continuing && !ctx.approvers.length) {
      const tool = await readOldTool(db,new Date(ctx.now()));
      if (tool?.outOfDate || tool?.firstEmailsHeld) return null;
      const id = String(args.id), contact = await (await draftMailDatabase(db,id)).prepare('SELECT recipient_contact_id FROM drafts WHERE id=?').bind(id).first<string>('recipient_contact_id');
      if (contact && await loggedContact(db,contact,null)) return null;
    }
    if (continuing && (await isKnown(db,String(args.contact_id)) || await startedByAPerson(db,args.opportunity_id,args.message_id))) return null;
    return FIRST_EMAILS;
  },
});

/** The owner can take the yes back at any moment. Each native write asserts that it still stands. */
export const standingFence = (write:D1Database, {standing}:Pick<ToolContext,'standing'>) => standing ? [write.prepare(
  `INSERT INTO runtime_controls(name,value) SELECT 'standing_approval',NULL WHERE NOT (${standing.sql})`).bind(...standing.values)] : [];
export async function assertStanding(db:D1Database, {standing}:Pick<ToolContext,'standing'>) {
  if (standing && !await db.prepare(`SELECT 1 WHERE ${standing.sql}`).bind(...standing.values).first()) throw refused('standing_approval_withdrawn');
}

/** Whether a first email needs a yes now. It is the door's own answer, the one tools/list gives, in words for the start page. */
export async function firstEmailPermission(bindings:PlatformBindings, {agent,person}:Pick<Principal,'agent'|'person'>) {
  const rt = {options:{seed:'orbit',db:bindings.DB,origin:bindings.AUTH_ORIGIN!,trust:installationTrust(bindings),people:orbitPeople(bindings)},tools:[],now:Date.now} as unknown as Runtime;
  const state = await policyState(rt);
  const tool = {name:'orbit.prospects.contact',classes:['external'],standing:firstEmailStanding(bindings.DB,false)} as unknown as Runtime['tools'][number];
  const {kinds:[kind]} = await standingNotice(rt,state,tool,{agent,person} as Principal);
  const {result} = decide({document:state.document,revision:state.revision,usageToday:()=>0,
    call:{seed:'orbit',specialist:agent.specialist??null,agent:agent.id,classes:[{class:'external',facts:{measure:1,counterparty:'new'}}]}});
  switch (result) {
    case 'approval': return {state:'each_asks',explanation:'Company policy asks for a yes on every first email. One yes covers one email.'};
    case 'blocked': return {state:'blocked',explanation:`Company policy does not let you send first emails. A person can send the saved draft from its page, or change the policy at ${setupUrl(rt,state)}.`};
    case 'autonomous': case 'review': break;
    default: return {state:'not_set',explanation:`Company policy has no answer for first emails yet. A person sets it at ${setupUrl(rt,state)}.`};
  }
  if (kind!.yes==='needed') return {state:'first_asks',explanation:'The next first email to somebody who has not written to the company waits for the owner’s yes. They can say yes to that email only, or to first emails from now on, one follow-up to each included. Answers to an enquiry do not wait. Ask with one email, then carry on with other work until it is answered.'};
  if (result==='review') return {state:'allowed_with_review',explanation:'First emails go without asking and a person looks at them afterwards.'};
  return {state:'allowed',explanation:kind!.yes==='standing'
    ? 'The owner has said yes to first emails. orbit.prospects.contact sends without asking until they take that back.'
    : 'Company policy names emails to customers and lets them go, so first emails need no yes. Any limit it sets still applies, and past it the next rule decides.'};
}
