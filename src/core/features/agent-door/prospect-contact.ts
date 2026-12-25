import {prospectFollowUpOpen} from '../outreach/contact-follow-up-stop';
import {defineTool, ToolRefusal, type Runtime, type ToolContext} from '../../../base/modules/agent-door/index.ts';
import {appendEvents} from '../../../base/modules/agent-door/events.ts';
import {preparedBy} from '../../../base/modules/agent-door/people.ts';
import {policyState} from '../../../base/modules/agent-door/policy-store.ts';
import {decide} from '../../../base/modules/agent-door/policy/decide.ts';
import {installationTrust} from './installation-trust';
import {orbitPeople} from './people';
import {refused} from './answers';
import {answerScope,conversation,conversationTool} from './prospect-conversation';
import {isKnown,refuseStopped,refuseUnlinked} from './correspondence';
import {unavailable} from './conversation-history';
import {digest} from '../../../base/modules/agent-door/execution.ts';
import type {PlatformBindings} from '../../platform/assets';
import {transientSubmission, type OutboundMail} from '../../platform/outbound-mail';
import {renderDraft, requireRendered} from '../drafts/render';
import {enquiryAnswerSql, inquiryDisclosure, noMarketingSql} from '../prospecting/inquiry-authority';
import {openDraftFence} from '../obligations/repository';
import {ApprovalRepository, type OutboundMessage} from '../outreach/approval-repository';
import {approvedMessage, approvedWaits, endWait, readWait, shownState, waitStatements, type ApprovedWait, type Later} from '../outreach/approved-wait';
import {MailboxSendError} from '../outreach/mailbox/errors';
import {bindOptOut, draftOptOut} from '../outreach/opt-out';
import {draftMailDatabase, isRecordMailDatabase, recordMailDatabase, recordMailRecipientScope} from '../outreach/record-mail-storage';
import {OutreachService} from '../outreach/service';
import {currentSubmission,returnRouteStatement,type SubmissionAdmission} from '../outreach/submission';
import {deferral} from '../outreach/sending-limits';
import {needsPerson, openCompanyMail, type CompanyGate} from '../outreach/company-mail';
import {heldMessage, relayReceipt, relayStop} from '../outreach/company-mail-sends';
import {heardStop} from '../outreach/stops';
import {stopNotice} from '../outreach/stop-reason';
import {localTime, nextPermitted, permitted} from '../outreach/time';
import {privacyMatcher, suppressionContextFence, suppressionPredicate} from '../records/suppression';
import {WorkbenchError} from '../workbench/repository';
import {ProspectEvidence} from '../prospecting/evidence';
import {broughtMail,contactRefusal} from './contact-refusal';
import {mailReads} from './mail-reads';
import {mailSince} from './mail-since';
import {fullSeller} from './evidence';
import {draftDeclined} from './first-drafts';
import {draftRefusal} from './draft-refusal';
import {customerSender, senderMissing} from './mail-sender';
import {loggedContact, loggedContactFence, type LoggedContact, type LoggedReason} from '../switch-on/logged-contact';
import {readOldTool} from '../switch-on/old-tool';
import {AgentAccess, agentDatabase} from './native-access';
import {assertStanding, firstEmailStanding, standingFence} from './first-emails';
import {objectSchema, outputSchema, string} from './records';
import {z} from 'zod';

const email = z.email();

/** The shared approval page renders items as plain HTML text. Escape
 * whitespace that the browser would collapse so the person can review it. */
function exactText(label:string, text:string) {
  if (!/[\r\n\t\f]| {2}/.test(text)) return `${label}: ${text}`;
  return `${label} (JSON text): ${JSON.stringify(text).replace(/ {2,}/g, spaces=>'\\u0020'.repeat(spaces.length))}`;
}

interface Candidate {
  recipient: string;
  timezone: string;
  opportunity_id: string;
  /** Null when the letter is history on a closed deal. */
  draft_opportunity_id: string|null;
  contact_id: string;
  evidence_id: string|null;
  snapshot: string;
  thread?: string;
}

type Basis = 'inquiry'|'research';

/** Someone a person wrote to by hand on any of their deals has had their first email. */
const unwrittenByHand = `NOT EXISTS(SELECT 1 FROM opportunity_contacts mine
      JOIN timeline_entry_records link ON link.record_type='opportunity' AND link.record_id=mine.opportunity_id
      JOIN timeline_entries entry ON entry.id=link.timeline_entry_id
      WHERE mine.contact_id=c.id AND entry.kind='draft.sent-by-hand'
        AND lower(trim(json_extract(entry.payload_json,'$.recipient')))=lower(trim(c.email)))`;

const touches = ['outbound_messages','record_mail_outbound_messages']
  .map(table=>`SELECT id,draft_id,opportunity_id,state,first_attempt_at FROM ${table}`).join(' UNION ALL ');
const tried = (mail:string) => `(${mail}.state IN('queued','accepted','delivered','bounced','reconciling','delivery-unknown')
          OR ${mail}.state IN('scheduled','cancelled') AND ${mail}.first_attempt_at IS NOT NULL)`;

/** The company starts here, so any earlier email on the deal, to anybody, means this is not a first one. */
const unwrittenDeal = `NOT EXISTS(SELECT 1 FROM signal_links link JOIN signals prior ON prior.id=link.signal_id
      WHERE link.record_type='opportunity' AND link.record_id=o.id AND prior.type IN('email.sent','email.replied'))
    AND NOT EXISTS(SELECT 1 FROM timeline_entry_records link JOIN timeline_entries entry ON entry.id=link.timeline_entry_id
      WHERE link.record_type='opportunity' AND link.record_id=o.id AND entry.kind='draft.sent-by-hand')
    AND NOT EXISTS(SELECT 1 FROM (${touches}) prior WHERE prior.id IS NOT ?4 AND prior.opportunity_id=o.id AND ${tried('prior')})`;

/** A one-to-one enquiry from the person through Orbit's own form or a marked website source, or the seller's own saved
 * research: the selection names this contact and deal, and the cited
 * eligibility claim is still current. Research reaches nobody already in
 * conversation, stopped, or holding an open reserved or unsettled touch. */
function basisSql(basis:Basis) {
  if (basis==='inquiry') return {
    evidence:'s.id',version:'s.id,s.source_id,s.payload_hash',
    join:`JOIN signals s ON s.id=?5
    JOIN (${enquiryAnswerSql}) inquiry ON inquiry.id=s.id AND inquiry.contact_id=c.id
    JOIN signal_links sourced ON sourced.signal_id=s.id AND sourced.record_type='opportunity' AND sourced.record_id=o.id`,
    where:`AND ${prospectFollowUpOpen('c.id','s.occurred_at')}
    AND lower(trim(json_extract(inquiry.values_json,'$.email')))=lower(trim(d.recipient_email)) AND (inquiry.origin='website' OR inquiry.wording=?6)
    AND NOT ${mailSince('c.id','s.received_at',"inquiry.origin='website'",'?4')} AND NOT ${broughtMail('o.id','c.id','s.occurred_at')}
    AND COALESCE(NULLIF(lower(trim(json_extract(inquiry.values_json,'$.preferred_channel'))),''),'email')='email'`,
  };
  // Both bases bind the same six values; ?6 (the enquiry wording) has no role here.
  return {
    evidence:'pe.id',version:'pe.id,pe.expires_at,pc.revision,cg.revision',
    join:`JOIN prospect_evidence_claims pe ON pe.id=?5 AND pe.contact_id=c.id
      AND pe.dimension='email_eligibility' AND pe.value='supports' AND pe.invalidation IS NULL
    JOIN prospect_candidates pc ON pc.company_id=pe.company_id AND pc.contact_id=c.id AND pc.opportunity_id=o.id
    JOIN graph_records cg ON cg.kind='contact' AND cg.id=c.id AND cg.retired_into_id IS NULL`,
    where:`AND ?6 IS NOT NULL AND NOT ${noMarketingSql('c.id')} AND ${unwrittenByHand} AND ${unwrittenDeal} AND o.company_id=pc.company_id AND ${prospectFollowUpOpen('c.id',"''")}
    AND NOT ${broughtMail('o.id','c.id')}
    AND NOT EXISTS(SELECT 1 FROM unlinked_replies u WHERE u.opportunity_id IS NULL AND lower(trim(u.sender))=lower(trim(c.email)))
    AND NOT EXISTS(SELECT 1 FROM prospect_reserved_acts r JOIN handoff_tasks h ON h.id=r.handoff_id
      WHERE r.contact_id=c.id AND h.status='open')
    AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals prior ON prior.id=l.signal_id
      WHERE l.record_type='contact' AND l.record_id=c.id AND prior.type IN('email.sent','email.replied'))
    AND NOT EXISTS(SELECT 1 FROM (
        SELECT id,contact_id,recipient_email,${shownState('outbound_messages')} AS state,first_attempt_at FROM outbound_messages
        UNION ALL
        SELECT id,contact_id,recipient_email,${shownState('record_mail_outbound_messages')} AS state,first_attempt_at FROM record_mail_outbound_messages
      ) touch WHERE touch.id IS NOT ?4 AND (touch.contact_id=c.id OR lower(trim(touch.recipient_email))=lower(trim(c.email))) AND
        (touch.state IN('scheduled','queued','accepted','delivered','reconciling','delivery-unknown')
          OR touch.state='cancelled' AND touch.first_attempt_at IS NOT NULL))`,
  };
}

/** An answer to an enquiry, or a researched first email, with native evidence and an exact saved recipient. */
function candidateSql(db:D1Database, basis:Basis) {
  const drafts = isRecordMailDatabase(db) ? 'record_mail_drafts' : 'drafts';
  const source = basisSql(basis);
  return `SELECT d.recipient_email AS recipient,COALESCE(c.timezone,w.timezone) AS timezone,
    o.id AS opportunity_id,d.opportunity_id AS draft_opportunity_id,c.id AS contact_id,${source.evidence} AS evidence_id,
    json_array(o.id,o.stage_id,d.updated_at,d.recommendation_id,c.id,c.contactability_revision,
      COALESCE(c.timezone,w.timezone),${source.version}) AS snapshot
    FROM ${drafts} d JOIN opportunities o ON o.id=d.opportunity_id
    JOIN contacts c ON c.id=d.recipient_contact_id
    JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id
    JOIN workspace_settings w ON w.id='workspace'
    ${source.join}
    WHERE d.id=?1 AND o.owner_id=?2 AND d.revision=?3 AND d.is_stale=0 AND o.lifecycle='open'
    AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(d.recipient_email))
    ${source.where}
    AND (d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations r WHERE r.id=d.recommendation_id AND r.is_current=1))
    ${recordMailRecipientScope(db)}${openDraftFence()}
    AND NOT EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1)
    AND NOT EXISTS(SELECT 1 FROM (${touches}) prior WHERE prior.id IS NOT ?4 AND prior.draft_id=d.id AND ${tried('prior')})`;
}

/** What the person who said yes reads once the email was submitted. Delivery is never known here. */
function handedOver({state,failure}:OutboundMessage, company:boolean) {
  const carrier = company ? 'the company’s mail relay' : 'the mail provider';
  if (state==='delivery-unknown') return `No clear answer from ${carrier}. The email may or may not have gone out.`;
  if (state==='queued' || state==='scheduled') return 'Not sent yet.';
  if (state==='draft' || state==='cancelled' || state==='failed') return `Not sent. ${failure ?? ''}`.trim();
  return `Handed to ${carrier}.`;
}

/** The line a person approves when their own scripts already wrote to this contact. */
const loggedLine = ({sends,last,stopped,reason}:LoggedContact) => `Already contacted outside Orbit${{first:'',answer:' since they asked',second_touch:' as well'}[reason]}: ${sends} email${sends===1 ? '' : 's'} in the loaded send log${last ? `, the last on ${last.slice(0,10)}` : ''}.${stopped ? ' The log says that this person opted out, complained or could not be reached.' : ''} Approving sends ${{first:'another first email',answer:'an answer as well',second_touch:'one more'}[reason]}.`;
/** When the second touch counts from: the email it follows. */
const firstTouchAt = (db:D1Database, message:unknown) => db.prepare(`SELECT coalesce(first_attempt_at,approved_at) AS at FROM (
  SELECT id,first_attempt_at,approved_at FROM outbound_messages UNION ALL SELECT id,first_attempt_at,approved_at FROM record_mail_outbound_messages) WHERE id=?`).bind(message).first<string>('at');

/** The shared door already decides policy. Read that execution's admission
 * against the live signed revision, Pause and revocations in the send fence. */
const policyHolds = (now:string) => `EXISTS(
  SELECT 1 FROM agent_door_state state
  JOIN agent_door_audit admission ON admission.agent=?9
  JOIN agent_door_agents agent ON agent.id=admission.agent AND agent.sponsor=?2 AND agent.revoked=0
  WHERE state.id=1 AND state.local_paused=0 AND json_extract(state.envelope,'$.paused')=0 ${now}
    AND json_extract(admission.row,'$.operation_id')=?8 AND json_extract(admission.row,'$.tool')=?12
    AND json_extract(admission.row,'$.consent')=?10
    AND EXISTS(SELECT 1 FROM operators sponsor WHERE sponsor.id=?2 AND (sponsor.setup_owner=1
      OR EXISTS(SELECT 1 FROM bs_team member WHERE member.operator_id=sponsor.id AND member.state='active' AND member.business_id IS NOT NULL)))
    AND json_extract(admission.row,'$.tombstone') IS NULL
    AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.agents') WHERE value=?9)
    AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.consents') WHERE value=?10)
    AND EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=0 AND length(owner_id)>0)
)`;
const signedNow = "AND json_extract(state.envelope,'$.exp')*1000>?11";
/** While the call runs. */
const runningPolicy = policyHolds(`${signedNow} AND json_extract(state.envelope,'$.revision')=json_extract(admission.row,'$.revision')
    AND json_extract(admission.row,'$.outcome')='running' AND EXISTS(SELECT 1 FROM agent_door_usage usage WHERE usage.decision_id=admission.id)`);
/** When an approved email leaves later: the policy revision decided on just before (?13). */
const releasePolicy = policyHolds(`${signedNow} AND json_extract(state.envelope,'$.revision')=?13`);
/** While it waits. A signed policy that has run out for a while ends nothing. */
const waitingPolicy = policyHolds('');

// Settlement records an outcome of an already attempted submission. It must
// still be attributed if the sponsoring operator loses authority in flight.
function outcomeDatabase(db:D1Database, ctx:ToolContext):D1Database {
  const actor = JSON.stringify({preparedBy:ctx.actor,approvers:ctx.approvers});
  return new Proxy(db,{get(target,key) {
    if (key==='batch') return async (statements:D1PreparedStatement[]) => (await db.batch([
      db.prepare('INSERT INTO orbit_agent_write_context(singleton,actor_json) VALUES(1,?)').bind(actor),
      ...statements,
      db.prepare('DELETE FROM orbit_agent_write_context WHERE singleton=1')
    ])).slice(1,-1);
    const value = Reflect.get(target,key);
    return typeof value==='function' ? value.bind(target) : value;
  }});
}

/** PROSPECT-003 and PROSPECT-008 use the published OUT-001 send boundary. */
export function prospectContactTools(bindings:PlatformBindings) {
  return [prospectMailTool(bindings,false).tool,prospectMailTool(bindings,true).tool];
}

/** Emails a person said yes to while the recipient's sending hours or a sending limit held them. Each minute, and as soon
 * as a person stops, pauses or takes back a yes, those that no longer stand are ended. With `send`, those that are due leave. */
export async function approvedEmails(bindings:PlatformBindings, send:boolean) {
  const root = bindings.DB, failures:unknown[] = [];
  const held = async (db:D1Database) => (await db.prepare(`SELECT * FROM outbound_messages WHERE ${approvedWaits('outbound_messages')} ORDER BY next_attempt_at LIMIT 200`).all<OutboundMessage>()).results;
  const stores = await Promise.all([root,recordMailDatabase(root)].map(async db=>({db,rows:await held(db)})));
  if (!stores.some(({rows})=>rows.length)) return;
  // A restore or an import that still checks for stops holds all mail. Nothing ends meanwhile.
  if (await root.prepare(`SELECT 1 WHERE EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1)
    OR EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))`).first()) return;
  const tools = new Map([false,true].map(continuing=>[continuing ? conversationTool.name : 'orbit.prospects.contact',prospectMailTool(bindings,continuing)]));
  for (const {db,rows} of stores) for (const message of rows) {
    const wait = readWait(message)!;
    try {
      const {release} = tools.get(wait.tool)!;
      await release(db,message,wait,send);
    } catch (error) {
      if (error instanceof ToolRefusal || error instanceof WorkbenchError) await endWait(db,message.id,error.message);
      else failures.push(error);
    }
  }
  if (failures.length) throw failures[0];
}

function prospectMailTool(bindings:PlatformBindings,continuing:boolean) {
  const name = continuing ? conversationTool.name : 'orbit.prospects.contact';
  const root = bindings.DB;
  async function admit(ctx:ToolContext) {
    // Orbit's local credentials carry no customer send scope. An embedded
    // invocation supplies no signed Business transport authority.
    if (ctx.door!=='mcp'||!ctx.consent||!bindings.RER_OWNER_CLAIM_ISSUER) throw new ToolRefusal('insufficient_scope','This tool runs only for an agent paired through the company\'s Business door with consent; this credential cannot use it.',{next:'Call it through the Business door (rer business call app.access with the scope the tool names), or leave this step to a person in Orbit and carry on with other work.'});
    await fullSeller(bindings,ctx);
  }

  // The door prepares one call several times. Read the company's relay once for it, and before anything is created.
  const gates = new WeakMap<Record<string,unknown>,{at:number;gate:CompanyGate|null}>();
  async function companyGate(args:Record<string,unknown>, mail:OutboundMail, candidate:Candidate) {
    if (!mail.company) return null;
    let read = gates.get(args);
    if (!read || Date.now()-read.at>20_000) {
      read = {at:Date.now(),gate:await openCompanyMail(root,mail.company,[candidate.recipient])};
      gates.set(args,read);
    }
    const {gate} = read;
    if (gate?.optedOut.size) {
      const {statements,words} = await relayStop(root,candidate.contact_id,candidate.recipient,[...gate.optedOut.values()][0]!);
      if (statements.length) await root.batch(statements);
      throw new ToolRefusal('resource_unavailable',words,{reason:words,next:'Do not email this person again; carry on with other prospects.'});
    }
    // A hold that ends by itself only moves when the email leaves.
    if (gate?.hold && !gate.hold.retryAt) {
      const {failure} = gate.hold;
      throw new ToolRefusal('native_unavailable',`${failure} Nothing was sent.`,{reason:failure,next:'The saved draft is kept. Ask the owner once, carry on with other work, and send the same draft revision when this has changed. orbit://outreach/company-mail says how it stands.'});
    }
    return gate;
  }

  /** `leaving` is the approved message that is being sent now. */
  async function prepare(args:Record<string,unknown>, ctx:ToolContext, leaving?:string) {
    await admit(ctx);
    const known = continuing && await isKnown(root,String(args.contact_id));
    // Writing to someone in conversation needs the consent to read and answer them.
    const requireAnswering = () => {
      for (const scope of [answerScope,'signals:read','drafts:read'])
        if (!ctx.scopes.includes(scope)) throw refused('insufficient_scope',{scope});
    };
    if (continuing && args.reply_signal_id!==null) {
      if (!args.clear_request_sha256) unavailable('Review the full thread and exact answer before submitting a clear_request_sha256.');
      requireAnswering();
    }
    const id = String(args.id), revision = Number(args.revision), actor = ctx.person.id;
    const db = await draftMailDatabase(root,id), evidence = args.evidence_id===null ? null : String(args.evidence_id);
    const person = await db.prepare(`SELECT c.id,c.email,c.contactability FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id
      WHERE d.id=?`).bind(id).first<{id:string;email:string|null;contactability:string}>();
    const recipient = person?.contactability==='contactable' ? person.id : null;
    // A stop comes before everything else that could refuse this: none of it can be put right for them.
    const stop = person && !recipient && person.email ? await heardStop(root,person.email) : null;
    if (stop) throw new ToolRefusal('resource_unavailable',stopNotice(stop),{reason:stopNotice(stop),next:'Do not email this person; carry on with other prospects.'});
    if (recipient) await refuseStopped(root,recipient);
    const research = evidence===null ? null : await (await ProspectEvidence.forOutreach(bindings,ctx)).firstTouchBasis(evidence);
    if (research?.refusal) throw new ToolRefusal('resource_unavailable',research.refusal,{reason:research.refusal,
      next:`${known ? 'This person has written back or is a client, so evidence_id may be null. Otherwise read' : 'Read'} the person's claims at orbit://prospects/${research.companyId} (prospects:read). Record what is missing or out of date with orbit.prospects.record_claim, then resend with the current email_eligibility claim's id and a new idempotency_key.`});
    // Nobody has read what an unlinked letter says. Only an enquiry's own answer goes out beside one.
    const writingTo = continuing ? String(args.contact_id) : research && recipient;
    if (writingTo) await refuseUnlinked(root,writingTo);
    const history = continuing
      ? await conversation(db,root,args,await new AgentAccess(bindings,ctx).fullOperator(),research,known,ctx.now()) : null;
    if (known) requireAnswering();
    const sql = history?.sql ?? candidateSql(db,research ? 'research' : 'inquiry');
    const input = history?.input ?? inquiryDisclosure;
    // An email the company's relay held back goes again as the same message, so it does not stand in its own way.
    const before = await approvedMessage(db,id,revision);
    if (before?.waits && before.id!==leaving) throw refused('already_approved',{leaves_at:before.next_attempt_at,message_id:before.id});
    const heldId = before?.id ?? await heldMessage(db,id,revision);
    const candidate = await root.prepare(sql).bind(id,actor,revision,heldId,evidence,input).first<Candidate>();
    if (!candidate || !email.safeParse(candidate.recipient).success) {
      const draftFault = history && await draftRefusal(root,args,actor,history.since);
      if (draftFault) throw draftFault;
      if (continuing) unavailable(known
        ? 'This needs a draft written after the latest letter, on a deal you own that is open or won (a lost deal can only be answered), to the person’s current address, with every earlier email sent by you and none bounced, unsubscribed or reported. Check for a stop, a booked callback or another seller’s mail.'
        : 'This needs a fresh draft on your open deal, an exact permitted recipient, current evidence and an unambiguous accepted message. A person who has never written back gets one second touch, and none once other mail with them is on record, here or in the history from another CRM.');
      throw await contactRefusal(bindings,{id,revision,evidenceId:String(evidence),actor,recordMail:isRecordMailDatabase(db),research});
    }
    // A check must not create a matching context during discovery or approval.
    const tokens = await (await privacyMatcher(root,[]))(candidate.recipient);
    if (await root.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens)}`).first()) {
      const stop = await heardStop(root,candidate.recipient);
      throw new ToolRefusal('resource_unavailable',`The recipient is suppressed for email. ${stop ? stopNotice(stop) : 'Nothing was sent.'}`,{reason:'The recipient is suppressed for email.',next:'Do not email this person; carry on with other prospects.'});
    }
    const mail = customerSender(bindings);
    if (!mail) throw senderMissing(bindings);
    const company = await companyGate(args,mail,candidate);
    const optOutTransport = mail.provider!=='rer'||Boolean(mail.optOutOrigin);
    const rendered = await renderDraft(db,id,actor);
    requireRendered(rendered.review);
    const optOut = await draftOptOut(db,id,optOutTransport);
    if (optOut.refusal) throw new ToolRefusal('native_unavailable',optOut.refusal,{reason:optOut.refusal});
    if (rendered.review.revision!==revision||rendered.review.recipientEmail!==candidate.recipient) throw new ToolRefusal('revision_conflict','The draft or its recipient changed after that revision. Nothing was sent.',{current_revision:rendered.review.revision,next:`Read the draft with orbit.drafts.read, then resend with revision ${rendered.review.revision} if it is still the email to send.`});
    const thread = await history?.thread(candidate.thread,rendered.review);
    // An email the agent starts repeats any logged send. An answer repeats one only if it went after the person asked,
    // and a second touch only if it went after the first. Someone in conversation is written to about what they wrote.
    const log:{reason:LoggedReason;since:string|null}|null = known ? null
      : continuing ? {reason:'second_touch',since:await firstTouchAt(root,args.message_id)}
      : research ? {reason:'first',since:null}
      : {reason:'answer',since:await root.prepare('SELECT occurred_at FROM signals WHERE id=?').bind(candidate.evidence_id).first<string>('occurred_at')};
    const logged = log && await loggedContact(root,candidate.contact_id,log.since,log.reason);
    return {logged,log,id,revision,db,sql,input,known,history,thread,candidate,research,tokens,mail,optOutTransport,rendered,optOut,company,heldId};
  }

  type Prepared = Awaited<ReturnType<typeof prepare>>;
  function alreadyContacted({logged,id,candidate}:Prepared, late = false) {
    return refused('already_contacted',{recipient:candidate.recipient,sends:logged!.sends,last_sent_at:logged!.last,reason:logged!.reason,stopped:logged!.stopped,late,
      draft_url:new URL(`/app/drafts/${id}`,bindings.AUTH_ORIGIN).href,log_url:new URL('/app/settings/mail/switch-on',bindings.AUTH_ORIGIN).href});
  }
  /** What a person approved must have told them about the earlier contact. A log loaded after they were asked did not. */
  async function approvedKnowing(prepared:Prepared, ctx:ToolContext) {
    if (!prepared.logged || !ctx.approvers.length) return;
    const shown = await root.prepare(`SELECT 1 FROM agent_door_approvals a,json_each(a.saved,'$.summary.items') item
      WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=? AND item.value=?`).bind(ctx.operationId,loggedLine(prepared.logged)).first();
    if (!shown) throw alreadyContacted(prepared,true);
  }
  /** What leaves and by which route. */
  const outgoing = ({rendered:{review},mail,optOut,thread,company}:Prepared) => ({...(thread?{thread}:{}),render:review.reviewHash,optOut,sender:bindings.MAIL_FROM!,provider:mail.provider,
    replyTo:bindings.MAIL_REPLY_TO??null,optOutOrigin:mail.optOutOrigin??null,
    unsubscribeGroup:mail.provider==='sendgrid'&&optOut.carries?bindings.SENDGRID_UNSUBSCRIBE_GROUP_ID:null,
    relay:mail.provider==='rer'?bindings.MAIL_RELAY_URL:null,...(company?{company:true}:{})});
  /** The same email to the same person for the same reason. Unlike the review fingerprint, it leaves out record
   * timestamps, which move while an approved email waits. */
  const exact = async (prepared:Prepared) => digest({recipient:prepared.candidate.recipient,evidence:prepared.candidate.evidence_id,
    subject:prepared.rendered.review.subject,body:prepared.rendered.review.body,...outgoing(prepared)});
  /** A request keeps no words of the email. This mark says later whether a person was asked about the same ones for the same address. */
  const wordsLine = async ({rendered:{review}}:Prepared) => 'Words: '+await digest([review.recipientEmail,review.subject,review.body].map(text=>text.replace(/\s+/g,' ').trim().toLowerCase()));
  async function summary(prepared:Prepared) {
    const {logged,id,revision,candidate,research,known,rendered:{review},optOut,thread,company} = prepared;
    const sender = bindings.MAIL_FROM!, held = continuing || answers(prepared) ? null : (await readOldTool(root,new Date()))?.firstEmailsHeld;
    const fingerprint = await digest({candidate,...outgoing(prepared)});
    return {
      text:review.body,target:{id,name:review.subject},recipients:[review.recipientEmail],
      items:[
        answers(prepared) ? 'When it goes: at once, or as soon as a sending limit allows.'
          : held ? `When it goes: not yet. ${held}`
          : `When it goes: at once from Monday to Friday, 08:00 to 18:00 the recipient’s time (${candidate.timezone}). Outside those hours, when they next open.`,
        ...(thread?.replySignalId ? ['The agent answers after reviewing the full thread and exact answer.',
          'Request review SHA-256: '+thread.clearRequestSha256] : []),
        // A person decides here with the agent's reading of a possible refusal in view.
        ...(thread?.reading ? [exactText('A letter could be a refusal. The agent reads it as',thread.reading.text),
          `Letters read: ${thread.reading.signalIds.join(', ')}`] : []),
        ...(thread ? [
          thread.replySignalId ? `Answer inbound question: ${thread.replySignalId}`
            : known ? 'New letter to someone who has written back or is a client.' : 'Second touch after one unanswered email.',
          `Prior accepted message: ${thread.messageId}`,`Contact: ${candidate.contact_id}`,
          thread.reference ? `Thread reference: ${thread.reference}` : 'Starts a new thread.',
        ] : [research ? 'First one-to-one email from saved prospect research on the cited opportunity.' : 'The one direct answer to the cited enquiry.']),
        ...(logged ? [loggedLine(logged)] : []),
        `Draft revision: ${revision}`,
        `Opportunity: ${candidate.opportunity_id}`,
        ...(research ? research.claims.map(item=>`Evidence ${item.dimension} ${item.value}: ${
          item.source.kind==='external' ? `${item.source.url} (${item.source.version})` : `signal ${item.source.id}`
        }, observed ${item.observedAt}, ${item.basis}, expires ${item.expiresAt}`)
          : [candidate.evidence_id===null ? 'Basis: their own letters or their won deal' : `Linked enquiry: ${candidate.evidence_id}`]),
        company ? 'Sender: the company’s name at its own domain' : `Installation sender: ${sender}`,
        ...(bindings.MAIL_REPLY_TO?[`Reply-to: ${bindings.MAIL_REPLY_TO}`]:company?['Reply-to: the company’s support email or its owner. Orbit does not see replies.']:[]),
        company ? 'Opt-out: the mail relay adds the company’s footer and a one-click unsubscribe link' : `Opt-out: ${optOut.carries?'Included':'Off under the saved one-to-one settings'}`,
        await wordsLine(prepared),`Review fingerprint: ${fingerprint}`
      ]
    };
  }

  function fence(write:D1Database, prepared:Prepared, ctx:ToolContext, messageId:string|null, now:number, policy?:string|number) {
    const {id,revision,candidate,sql,tokens} = prepared;
    const allowed = `EXISTS(SELECT 1 FROM (${sql}) current WHERE current.snapshot=?7)
      AND NOT ${suppressionPredicate(tokens)} AND ${policy===undefined ? runningPolicy : releasePolicy}`;
    const values = [id,ctx.person.id,revision,messageId,candidate.evidence_id,prepared.input,candidate.snapshot,ctx.operationId,ctx.agent.id,ctx.consent!,now,name,...(policy===undefined ? [] : [policy])];
    return write.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'prospect_contact_claim',NULL WHERE NOT (${allowed})`).bind(...values);
  }

  /** An answer to the person's own enquiry or latest letter goes at any time. What the company starts keeps to the
   * hours. The verified evidence decides, never what the call or the text says. */
  const answers = ({research,thread}:Prepared) => continuing ? Boolean(thread?.replySignalId) : !research;
  /** What holds this email now, and when it may leave: the owner's choice to wait for the old tool's last day, an old tool
   * whose latest sends are not loaded, the recipient's hours, the company's mail relay or a sending limit. None of them keeps an agent from asking or a person from saying yes. */
  async function sendingWindow(prepared:Prepared, actor:string, now:Date):Promise<Later&{code:'first_emails_held'|'send_log_out_of_date'|'outside_sending_hours'|'sending_limit';reason?:string;details?:Record<string,unknown>}|null> {
    const {db,candidate,company} = prepared, keepsHours = !answers(prepared), closed = keepsHours && !permitted(now,candidate.timezone);
    const tool = keepsHours ? await readOldTool(root,now) : null;
    if (tool?.firstEmailsHeld && !continuing) {
      const retryAt = nextPermitted(new Date(tool.stoppedFrom),candidate.timezone).toISOString();
      return {code:'first_emails_held',retryAt,failure:`Approved. ${tool.firstEmailsHeld}`,details:{reason:tool.firstEmailsHeld,retry_at:retryAt,sends_until:tool.sendsUntil}};
    }
    // Whether the old tool wrote to this person yesterday is unknown until its sends are loaded. Orbit looks again within the hour.
    if (tool?.outOfDate) return {code:'send_log_out_of_date',retryAt:nextPermitted(new Date(now.getTime()+3_600_000),candidate.timezone).toISOString(),
      failure:`Approved. It waits until the old tool’s sends up to ${tool.neededTo} are loaded, because that tool still sends until ${tool.sendsUntil}.`,
      details:{sends_until:tool.sendsUntil,loaded_to:tool.loadedTo,needed_to:tool.neededTo}};
    const holds = [company?.hold,await deferral(db,actor,now)].flatMap(hold=>hold?.retryAt ? [{failure:hold.failure.replace(' Review and retry after the displayed time.',''),retryAt:hold.retryAt}] : []);
    if (!closed && !holds.length) return null;
    const free = new Date(Math.max(now.getTime(),...holds.map(hold=>Date.parse(hold.retryAt))));
    const retryAt = (keepsHours ? nextPermitted(free,candidate.timezone) : free).toISOString(), reason = holds.map(hold=>hold.failure).join(' ')||undefined;
    return {retryAt,reason,code:closed ? 'outside_sending_hours' : 'sending_limit',
      failure:`Approved. It waits for ${closed ? 'the recipient’s sending hours' : 'a sending limit'}.${reason ? ` ${reason}` : ''}`};
  }

  /** Keep the exact email under the yes a person gave, or send it. `kept` is that yes when the email leaves later. */
  async function deliver(prepared:Prepared, args:Record<string,unknown>, ctx:ToolContext, later:Later|null, kept?:{wait:ApprovedWait;policy:string|number}) {
    const {db,id,revision,candidate,research,tokens,mail,optOutTransport,optOut,rendered:{review,guards}} = prepared, actor = ctx.person.id, now = new Date(ctx.now());
    // A log loaded from here on was shown to nobody, whether or not a person approved.
    const unlogged = prepared.logged ? null : prepared.log;
    const access = new AgentAccess(bindings,ctx), nativeActor = await access.fullOperator();
    const write = agentDatabase(root,access,nativeActor,ctx);
    const mailWrite = isRecordMailDatabase(db) ? recordMailDatabase(write) : write;
    const approval = new ApprovalRepository(mailWrite);
    const immediateReview = {answers:answers(prepared),renderHash:review.reviewHash,optOut,thread:prepared.thread,guards:[
        ...(prepared.history?.guards(write,ctx.now())??[]),
        ...suppressionContextFence(write,tokens),
        ...(unlogged ? [loggedContactFence(write,candidate.contact_id,unlogged.since)] : []),
        fence(write,prepared,ctx,prepared.heldId,ctx.now(),kept?.policy),...standingFence(write,ctx),
        ...(prepared.history?.record(write,actor)??[])
      ]};
    /** A person's yes counts for this email until it may leave. */
    const yes = async ():Promise<ApprovedWait> => kept?.wait ?? {tool:name,args,exact:await exact(prepared),logged:prepared.logged ? loggedLine(prepared.logged) : null,
      at:now.toISOString(),operation:ctx.operationId,approvers:ctx.approvers.map(person=>person.id),
      standing:await root.prepare(`SELECT s.id FROM agent_door_approvals a JOIN agent_door_standing_approvals s ON s.granted_by_approval=a.id AND s.revoked_at IS NULL
        WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=?`).bind(ctx.operationId).first<string>('id'),
      person:actor,agent:{id:ctx.agent.id,name:ctx.agent.name,specialist:ctx.agent.specialist??null},consent:ctx.consent!,scopes:[...ctx.scopes],client:ctx.clientId??null};
    const receiptOf = async (message:string) => {
      const receipt = await new ApprovalRepository(db).message(message), uri = `orbit://outreach/${receipt.id}`, relay = prepared.company && await relayReceipt(db,message);
      const waits = receipt.state==='draft' && readWait(receipt)!==null, state = waits ? 'scheduled' : receipt.state;
      const leaves = waits ? `${localTime(new Date(receipt.next_attempt_at!),candidate.timezone).label} (${candidate.timezone})` : '';
      ctx.emit(`message.${state}`,uri,{draftId:id,opportunityId:candidate.opportunity_id,contactId:candidate.contact_id});
      return {receipt,output:{result:{id:receipt.id,draft_id:id,contact_id:candidate.contact_id,revision,state,
        ...(waits?{leaves_at:receipt.next_attempt_at,note:`Approved, and not sent when this answer was given. Orbit sends it once at leaves_at, or later while what failure names still holds it. Do not send it again and do not ask again while it waits. A repeat of this call returns this same answer, also after the email has gone: orbit://outreach/${receipt.id} says where it stands now. If that says it was stopped, for instance by a pause, it will not leave: ask again with a new idempotency_key.`}:{}),
        ...(prepared.thread?{opportunity_id:candidate.opportunity_id,prior_message_id:prepared.thread.messageId,
          reply_signal_id:prepared.thread.replySignalId}:{}),
        provider_message_id:receipt.provider_message_id,failure:receipt.failure,
        ...(relay&&!waits?{mail_relay:relay,retry_at:receipt.state==='draft'&&!needsPerson(relay.reason)?receipt.next_attempt_at:null}:{})},
        did:waits ? `Waits to go out on ${leaves}.` : handedOver(receipt,Boolean(prepared.company)),
        // The person's own page of the request links to the email that waits.
        resources:[{uri,name:'Native delivery receipt'},...(waits?[{uri:new URL(`/app/drafts/${id}`,bindings.AUTH_ORIGIN).href,name:'The email that waits'}]:[])]}};
    };
    const checked = <T>(work:Promise<T>) => work.catch(async error=>{await assertStanding(root,ctx);throw error;});
    const approval_ = {now,messageIdDomain:mail.messageIdDomain,optOutTransport,optOutOrigin:mail.optOutOrigin};
    if (later) {
      const waiting = {...immediateReview,wait:{later,approved:await yes()}};
      const message = await checked(prepared.heldId ? approval.waitHeld(prepared.heldId,waiting) : approval.approve(id,revision,actor,{...approval_,immediateReview:waiting}));
      return receiptOf(message.id);
    }
    const message = await checked(prepared.heldId ? approval.resumeHeld(prepared.heldId,actor,immediateReview,now) : approval.approve(id,revision,actor,{...approval_,immediateReview}));

    const outcomes = outcomeDatabase(root,ctx);
    const receiptDb = isRecordMailDatabase(db) ? recordMailDatabase(outcomes) : outcomes;
    const messageTable = isRecordMailDatabase(db) ? 'record_mail_outbound_messages' : 'outbound_messages';
    const draftTable = isRecordMailDatabase(db) ? 'record_mail_drafts' : 'drafts';
    const admitSubmission: SubmissionAdmission = async (_db, _id, _lease, route) => {
      const at = ctx.now();
      if (!answers(prepared) && !permitted(new Date(at),candidate.timezone)) return false;
      // Cited research that expires before submission no longer supports the touch.
      if (research && new Date(at).toISOString()>=research.expiresAt) return false;
      if (prepared.thread && (message.reference_ids!==prepared.thread.reference || message.subject!==review.subject
        || message.body!==review.body || message.opportunity_id!==candidate.draft_opportunity_id || message.operator_id!==actor)) return false;
      const [optOutGuard] = bindOptOut(mailWrite,message.id,id,optOut);
      // Keep the history assertion and provider claim in one D1 batch.
      // Separate statements keep the combined record-mail and conversation
      // predicates within D1's expression-depth limit.
      const native = write.prepare(`UPDATE ${messageTable} SET mailbox_submission_claimed=1,updated_at=?
        WHERE id=? AND state='queued' AND mailbox_submission_claimed=-1
        AND ${currentSubmission(db,messageTable,draftTable)}
        ${prepared.thread?`AND draft_id=? AND operator_id=? AND revision=? AND opportunity_id IS ? AND contact_id=?
          AND recipient_email=? AND subject=? AND body=? AND reference_ids=?`:''}`)
        .bind(new Date(at).toISOString(),message.id,...(prepared.thread?[id,actor,revision,candidate.draft_opportunity_id,
          candidate.contact_id,review.recipientEmail,review.subject,review.body,prepared.thread.reference]:[]));
      try {
        const committed = await mailWrite.batch([
          ...guards,optOutGuard!,...suppressionContextFence(write,tokens),
          ...(prepared.history?.guards(write,at)??[]),...(unlogged ? [loggedContactFence(write,candidate.contact_id,unlogged.since)] : []),
          fence(write,prepared,ctx,message.id,at,kept?.policy),...standingFence(write,ctx),native,
          ...(route?[returnRouteStatement(mailWrite,message.id,route,new Date(at).toISOString())]:[])
        ]);
        return Boolean(committed.at(route?-2:-1)?.meta.changes);
      } catch (error) {
        if (/runtime_controls.value|access_write_guards/.test(String(error))) return false;
        throw error;
      }
    };
    const transport:OutboundMail = {...mail,async send(input) {
      try {
        return await mail.send(input);
      } catch (error) {
        // A known rate-limit refusal cannot become an unattended scheduled
        // retry. A fresh outreach call needs live policy admission.
        if (transientSubmission(error)) throw new MailboxSendError('The provider rate-limited this submission. No message was accepted.','failed');
        throw error;
      }
    }};
    if (message.state!=='queued') throw new WorkbenchError(409,'This email could not be claimed for immediate submission.');
    const submitted = await new OutreachService(receiptDb,transport).submit(message,admitSubmission,{gate:prepared.company,attended:true});
    if (submitted.state==='cancelled') {
      await db.prepare(`UPDATE outbound_messages SET claimed_at=NULL,first_attempt_at=NULL,attempt_count=0
        WHERE id=? AND state='cancelled'`).bind(message.id).run();
      const logged = unlogged && await loggedContact(root,candidate.contact_id,unlogged.since,unlogged.reason);
      if (logged) throw alreadyContacted({...prepared,logged},ctx.approvers.length>0);
      await assertStanding(root,ctx);
    }
    // The company's mail relay turned it back for a while. A person has said yes to it, so it waits for that too.
    if (submitted.state==='draft' && ctx.approvers.length) {
      const {next_attempt_at,failure} = await new ApprovalRepository(db).message(message.id), relay = await relayReceipt(db,message.id);
      if (relay && next_attempt_at && !needsPerson(relay.reason)) {
        const free = new Date(next_attempt_at), retryAt = (answers(prepared) ? free : nextPermitted(free,candidate.timezone)).toISOString();
        await db.batch(waitStatements(db,message.id,{retryAt,failure:`Approved. It waits for the company’s mail relay. ${failure??''}`.trim()},await yes()));
      }
    }
    return receiptOf(message.id);
  }

  /** One approved email that waits: end it when the yes no longer stands, send it when it is due. A refusal ends it. */
  async function release(db:D1Database, message:OutboundMessage, wait:ApprovedWait, send:boolean) {
    const people = orbitPeople(bindings), trust = installationTrust(bindings), rt = {options:{seed:'orbit',db:root,origin:bindings.AUTH_ORIGIN!,trust,people},tools:[],now:Date.now} as unknown as Runtime;
    const person = await people.person(wait.person), state = await policyState(rt);
    const withdrawn = 'The company stopped or paused agents, or took back this agent’s access, before it could leave.';
    const holds = person && state.business && await root.prepare(`SELECT ${waitingPolicy} AS holds`)
      .bind(null,wait.person,null,null,null,null,null,wait.operation,wait.agent.id,wait.consent,null,name).first<number>('holds');
    if (!holds) return endWait(db,message.id,withdrawn);
    if (wait.standing && !await root.prepare('SELECT 1 FROM agent_door_standing_approvals WHERE id=? AND revoked_at IS NULL').bind(wait.standing).first())
      return endWait(db,message.id,'The owner took back their yes before it could leave.');
    const {result} = decide({document:state.document,revision:state.revision,usageToday:()=>0,call:{seed:'orbit',specialist:wait.agent.specialist??null,agent:wait.agent.id,
      classes:[{class:'external',facts:{measure:1,counterparty:continuing?'known':'new'}}]}});
    if (!['approval','autonomous','review'].includes(result)) return endWait(db,message.id,'Company policy no longer lets agents send email to customers.');
    if (!await db.prepare(`SELECT 1 FROM outbound_messages WHERE id=? AND ${currentSubmission(db,'outbound_messages')}`).bind(message.id).first())
      return endWait(db,message.id,'The draft, the deal or the permission to email this person changed before it could leave.');
    const now = Date.now(), due = Date.parse(message.next_attempt_at!);
    // The Business signs its policy again within minutes; until then nothing leaves and nothing ends.
    if (!send || due>now || state.expires!==null && state.expires<=now) {
      if (send && now-due>86_400_000) await endWait(db,message.id,'It could not leave within a day of its time.');
      return;
    }
    const approvers = (await root.prepare('SELECT id,display_name AS name FROM operators WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify(wait.approvers)).all<{id:string;name:string}>()).results;
    const events:{type:string;uri:string;data?:Record<string,unknown>}[] = [], agent = {id:wait.agent.id,name:wait.agent.name,...(wait.agent.specialist?{specialist:wait.agent.specialist}:{})}, actor = preparedBy({person:person!,agent});
    const ctx:ToolContext = {db:root,person:person!,agent,consent:wait.consent,scopes:wait.scopes,...(wait.client?{clientId:wait.client}:{}),operationId:wait.operation,idempotencyKey:null,
      actor,seed:'orbit',origin:bindings.AUTH_ORIGIN!,door:'mcp',approvers,
      ...(wait.standing?{standing:{sql:'EXISTS(SELECT 1 FROM agent_door_standing_approvals WHERE id=? AND revoked_at IS NULL)',values:[wait.standing],standing:wait.standing}}:{}),
      now:Date.now,emit:(type,uri,data)=>{events.push({type,uri,...(data?{data}:{})});}};
    const prepared = await prepare(wait.args,ctx,message.id);
    if ((prepared.logged ? loggedLine(prepared.logged) : null)!==wait.logged) throw alreadyContacted(prepared,true);
    if (await exact(prepared)!==wait.exact) return endWait(db,message.id,'The email or how it is sent changed after the yes.');
    const again = async () => {
      const later = await sendingWindow(prepared,wait.person,new Date());
      if (later) await db.batch(waitStatements(db,message.id,later,wait));
      return Boolean(later);
    };
    if (await again()) return;
    try {
      const {receipt} = await deliver(prepared,wait.args,ctx,null,{wait,policy:state.revision!});
      if (receipt.state==='cancelled' || receipt.state==='draft' && !readWait(receipt)) await endWait(db,message.id,receipt.failure??'It is no longer permitted.');
    } catch (error) {
      // Another email took the last place under the limit in the same moment.
      if (!(error instanceof WorkbenchError && await again())) throw error;
    }
    await appendEvents(rt,events.map(event=>({...event,actor:{kind:'agent' as const,...actor}})));
  }

  // The shared door rechecks the display summary on approval. Keep the same
  // exact review through run() for immediate and review dispositions too.
  const reviews = new WeakMap<Record<string,unknown>,string>();
  return {tool:defineTool({
    ...(continuing ? conversationTool : {
      name,scope:'outreach:send',title:'Send a first email, or answer an enquiry',
      description:'Submit the exact saved email on an open opportunity you own. evidence_id is either the current one-to-one enquiry signal from that person, or your recorded email_eligibility claim (value supports) on the saved prospect selection naming this contact and opportunity, with one current fit claim, for a first email. Each enquiry permits one answer, also when earlier mail exists or its form has since changed or been taken down; any mail with the person since it arrived closes it. An answer to an enquiry goes at any time and waits for no first yes. The first email the company starts waits for the owner’s yes, as first_email in orbit.start.read says before you call. A first email the company starts goes Monday to Friday, 08:00 to 18:00 the recipient’s time. You can ask for a yes at any hour: state scheduled means the email is approved and leaves once by itself at leaves_at. Someone who asked a question and has not agreed to marketing gets only the answer. Someone with email brought from the old CRM gets no first email. already_contacted means a loaded send log shows an earlier email. first_emails_held means the owner lets no first email go until the old tool has stopped. Use the installation sender and company policy. Read the outreach receipt afterwards.',
      clauses:['OUT-001','PROSPECT-003','PROSPECT-008'],
      inputSchema:objectSchema({id:string,revision:{type:'integer',minimum:1},evidence_id:string}),
    }),
    readOnly:false,classes:['external'],untrusted:true,outputSchema,standing:firstEmailStanding(root,continuing),
    target:async(args,ctx)=>{
      await admit(ctx);
      const id = String(args.id), db = await draftMailDatabase(root,id);
      const contactId = await db.prepare('SELECT recipient_contact_id FROM drafts WHERE id=?').bind(id).first<string>('recipient_contact_id');
      return contactId ? {kind:'contact',id:contactId} : null;
    },
    reads:async(args,ctx)=>{
      await admit(ctx);
      return mailReads(root,args);
    },
    classify:async(args,ctx,completed)=>{
      if (completed) {
        await admit(ctx);
        if (continuing && !await root.prepare(`SELECT 1 FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id
          WHERE o.id=? AND o.owner_id=? AND oc.contact_id=?`).bind(args.opportunity_id,ctx.person.id,args.contact_id).first())
          throw refused('resource_unavailable');
        return [...completed];
      }
      await prepare(args,ctx);
      return [{class:'external',facts:{measure:1,counterparty:continuing?'known':'new'}}];
    },
    summary:async(args,ctx)=>{
      const prepared = await prepare(args,ctx);
      await approvedKnowing(prepared,ctx);
      const display = await summary(prepared);
      if (continuing) reviews.set(args,display.items.at(-1)!);
      return display;
    },
    run:async(args,ctx)=>{
      const prepared = await prepare(args,ctx);
      if (prepared.logged && !ctx.approvers.length) throw alreadyContacted(prepared);
      if (!ctx.approvers.length && await draftDeclined(root,prepared.id,prepared.revision,await wordsLine(prepared))) throw refused('draft_declined');
      await approvedKnowing(prepared,ctx);
      const later = await sendingWindow(prepared,ctx.person.id,new Date(ctx.now()));
      // Nobody said yes to this one, so nothing is kept. The agent sends it when the time comes.
      if (later && !ctx.approvers.length) throw refused(later.code,later.details ?? {reason:later.reason,retry_at:later.retryAt});
      if (continuing && reviews.get(args)!==(await summary(prepared)).items.at(-1)) throw refused('approval_evidence_changed');
      if (ctx.approvers.length) {
        const expected = (await summary(prepared)).items.at(-1);
        const exact = await root.prepare(`SELECT 1 FROM agent_door_approvals a,json_each(a.saved,'$.summary.items') item
          WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=? AND item.value=?`).bind(ctx.operationId,expected).first();
        if (!exact) throw refused('approval_evidence_changed');
      }
      return (await deliver(prepared,args,ctx,later)).output;
    }
  }),release};
}
