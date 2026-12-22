import {prospectFollowUpOpen} from '../outreach/contact-follow-up-stop';
import {defineTool, ToolRefusal, type ToolContext} from '../../../base/modules/agent-door/index.ts';
import {refused} from './answers';
import {answerScope,conversation,conversationTool} from './prospect-conversation';
import {isKnown,refuseStopped,refuseUnlinked} from './correspondence';
import {unavailable} from './conversation-history';
import {digest} from '../../../base/modules/agent-door/execution.ts';
import type {PlatformBindings} from '../../platform/assets';
import {transientSubmission, type OutboundMail} from '../../platform/outbound-mail';
import {renderDraft, requireRendered} from '../drafts/render';
import {inquiryDisclosure, noMarketingSql, prospectInquirySql} from '../prospecting/inquiry-authority';
import {openDraftFence} from '../obligations/repository';
import {ApprovalRepository} from '../outreach/approval-repository';
import {MailboxSendError} from '../outreach/mailbox/errors';
import {bindOptOut, draftOptOut} from '../outreach/opt-out';
import {draftMailDatabase, isRecordMailDatabase, recordMailDatabase, recordMailRecipientScope} from '../outreach/record-mail-storage';
import {OutreachService} from '../outreach/service';
import {currentSubmission,returnRouteStatement,type SubmissionAdmission} from '../outreach/submission';
import {deferral} from '../outreach/sending-limits';
import {needsPerson, openCompanyMail, type CompanyGate} from '../outreach/company-mail';
import {heldMessage, relayOptedOut, relayReceipt, relayStopStatements} from '../outreach/company-mail-sends';
import {nextPermitted, permitted} from '../outreach/time';
import {privacyMatcher, suppressionContextFence, suppressionPredicate} from '../records/suppression';
import {WorkbenchError} from '../workbench/repository';
import {ProspectEvidence} from '../prospecting/evidence';
import {broughtMail,contactRefusal} from './contact-refusal';
import {mailSince} from './mail-since';
import {fullSeller} from './evidence';
import {customerSender, senderMissing} from './mail-sender';
import {loggedContact, loggedContactFence, type LoggedContact} from '../switch-on/logged-contact';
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
    JOIN (${prospectInquirySql}) inquiry ON inquiry.id=s.id AND inquiry.contact_id=c.id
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
        SELECT id,contact_id,recipient_email,state,first_attempt_at FROM outbound_messages
        UNION ALL
        SELECT id,contact_id,recipient_email,state,first_attempt_at FROM record_mail_outbound_messages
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

/** The line a person approves when their own scripts already wrote to this contact. */
const loggedLine = ({sends,last,asked}:LoggedContact) => `Already contacted outside Orbit${asked ? ' since they asked' : ''}: ${sends} email${sends===1 ? '' : 's'} in the loaded send log${last ? `, the last on ${last.slice(0,10)}` : ''}. Approving sends ${asked ? 'an answer as well' : 'another first email'}.`;

/** The shared door already decides policy. Read that execution's admission
 * against the live signed revision, Pause and revocations in the send fence. */
const runningPolicy = `EXISTS(
  SELECT 1 FROM agent_door_state state
  JOIN agent_door_audit admission ON admission.agent=?9
  JOIN agent_door_usage usage ON usage.decision_id=admission.id
  JOIN agent_door_agents agent ON agent.id=admission.agent AND agent.sponsor=?2 AND agent.revoked=0
  WHERE state.id=1 AND state.local_paused=0 AND json_extract(state.envelope,'$.paused')=0
    AND json_extract(state.envelope,'$.exp')*1000>?11
    AND json_extract(state.envelope,'$.revision')=json_extract(admission.row,'$.revision')
    AND json_extract(admission.row,'$.operation_id')=?8 AND json_extract(admission.row,'$.tool')=?12
    AND json_extract(admission.row,'$.consent')=?10
    AND EXISTS(SELECT 1 FROM operators sponsor WHERE sponsor.id=?2 AND (sponsor.setup_owner=1
      OR EXISTS(SELECT 1 FROM bs_team member WHERE member.operator_id=sponsor.id AND member.state='active' AND member.business_id IS NOT NULL)))
    AND json_extract(admission.row,'$.outcome')='running' AND json_extract(admission.row,'$.tombstone') IS NULL
    AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.agents') WHERE value=?9)
    AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.consents') WHERE value=?10)
    AND EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=0 AND length(owner_id)>0)
)`;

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
  return [prospectMailTool(bindings,false),prospectMailTool(bindings,true)];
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
      await root.batch(await relayStopStatements(root,candidate.contact_id,candidate.recipient));
      throw new ToolRefusal('resource_unavailable',relayOptedOut,{reason:relayOptedOut,next:'Do not email this person again; carry on with other prospects.'});
    }
    if (gate?.hold) {
      const {failure,retryAt} = gate.hold;
      if (retryAt) throw refused('sending_limit',{reason:failure,retry_at:retryAt});
      throw new ToolRefusal('native_unavailable',`${failure} Nothing was sent.`,{reason:failure,next:'The saved draft is kept. Ask the owner once, carry on with other work, and send the same draft revision when this has changed. orbit://outreach/company-mail says how it stands.'});
    }
    return gate;
  }

  async function prepare(args:Record<string,unknown>, ctx:ToolContext) {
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
    const recipient = await db.prepare(`SELECT c.id FROM drafts d JOIN contacts c ON c.id=d.recipient_contact_id
      WHERE d.id=? AND c.contactability='contactable'`).bind(id).first<string>('id');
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
    const heldId = await heldMessage(db,id,revision);
    const candidate = await root.prepare(sql).bind(id,actor,revision,heldId,evidence,input).first<Candidate>();
    if (!candidate || !email.safeParse(candidate.recipient).success) {
      if (continuing) unavailable(known
        ? 'This needs a draft written after the latest letter, on a deal you own that is open or won (a lost deal can only be answered), to the person’s current address, with every earlier email sent by you and none bounced, unsubscribed or reported. Check for a stop, a booked callback or another seller’s mail.'
        : 'This needs a fresh draft on your open deal, an exact permitted recipient, current evidence and an unambiguous accepted message. A person who has never written back gets one second touch, and none once other mail with them is on record, here or in the history from another CRM.');
      throw await contactRefusal(bindings,{id,revision,evidenceId:String(evidence),actor,recordMail:isRecordMailDatabase(db),research});
    }
    // A check must not create a matching context during discovery or approval.
    const tokens = await (await privacyMatcher(root,[]))(candidate.recipient);
    if (await root.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens)}`).first()) {
      throw new ToolRefusal('resource_unavailable','The recipient is suppressed for email. Nothing was sent.',{reason:'The recipient is suppressed for email.',next:'Do not email this person; carry on with other prospects.'});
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
    // An email the agent starts repeats any logged send. An answer repeats one only if it went after the person asked.
    const asked = research || continuing ? null : await root.prepare('SELECT occurred_at FROM signals WHERE id=?').bind(candidate.evidence_id).first<string>('occurred_at');
    const logged = continuing ? null : await loggedContact(root,candidate.contact_id,asked);
    return {logged,asked,id,revision,db,sql,input,known,history,thread,candidate,research,tokens,mail,optOutTransport,rendered,optOut,company,heldId};
  }

  type Prepared = Awaited<ReturnType<typeof prepare>>;
  function alreadyContacted({logged,id,candidate}:Prepared, late = false) {
    return refused('already_contacted',{recipient:candidate.recipient,sends:logged!.sends,last_sent_at:logged!.last,asked:Boolean(logged!.asked),late,
      draft_url:new URL(`/app/drafts/${id}`,bindings.AUTH_ORIGIN).href,log_url:new URL('/app/settings/mail/switch-on',bindings.AUTH_ORIGIN).href});
  }
  /** What a person approved must have told them about the earlier contact. A log loaded after they were asked did not. */
  async function approvedKnowing(prepared:Prepared, ctx:ToolContext) {
    if (!prepared.logged || !ctx.approvers.length) return;
    const shown = await root.prepare(`SELECT 1 FROM agent_door_approvals a,json_each(a.saved,'$.summary.items') item
      WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=? AND item.value=?`).bind(ctx.operationId,loggedLine(prepared.logged)).first();
    if (!shown) throw alreadyContacted(prepared,true);
  }
  async function summary(prepared:Prepared) {
    const {logged,id,revision,candidate,research,known,rendered:{review},mail,optOut,thread,company} = prepared;
    const sender = bindings.MAIL_FROM!;
    const fingerprint = await digest({candidate,...(thread?{thread}:{}),render:review.reviewHash,optOut,sender,provider:mail.provider,
      replyTo:bindings.MAIL_REPLY_TO??null,optOutOrigin:mail.optOutOrigin??null,
      unsubscribeGroup:mail.provider==='sendgrid'&&optOut.carries?bindings.SENDGRID_UNSUBSCRIBE_GROUP_ID:null,
      relay:mail.provider==='rer'?bindings.MAIL_RELAY_URL:null,...(company?{company:true}:{})});
    return {
      target:{id,name:review.subject},recipients:[review.recipientEmail],
      items:[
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
        exactText('Subject',review.subject),exactText('Body',review.body),
        `Review fingerprint: ${fingerprint}`
      ]
    };
  }

  function fence(write:D1Database, prepared:Prepared, ctx:ToolContext, messageId:string|null, now:number) {
    const {id,revision,candidate,sql,tokens} = prepared;
    const allowed = `EXISTS(SELECT 1 FROM (${sql}) current WHERE current.snapshot=?7)
      AND NOT ${suppressionPredicate(tokens)} AND ${runningPolicy}`;
    const values = [id,ctx.person.id,revision,messageId,candidate.evidence_id,prepared.input,candidate.snapshot,ctx.operationId,ctx.agent.id,ctx.consent!,now,name];
    return write.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'prospect_contact_claim',NULL WHERE NOT (${allowed})`).bind(...values);
  }

  /** An answer to the person's own enquiry or latest letter goes at any time. What the company starts keeps to the
   * hours. The verified evidence decides, never what the call or the text says. */
  const answers = ({research,thread}:Prepared) => continuing ? Boolean(thread?.replySignalId) : !research;
  async function sendingWindow(prepared:Prepared, actor:string, now:Date) {
    const {db,candidate} = prepared;
    if (!answers(prepared) && !permitted(now,candidate.timezone)) {
      throw refused('outside_sending_hours',{retry_at:nextPermitted(now,candidate.timezone).toISOString()});
    }
    const pace = await deferral(db,actor,now);
    if (pace) throw refused('sending_limit',{reason:pace.failure,retry_at:pace.retryAt});
  }

  // The shared door rechecks the display summary on approval. Keep the same
  // exact review through run() for immediate and review dispositions too.
  const reviews = new WeakMap<Record<string,unknown>,string>();
  return defineTool({
    ...(continuing ? conversationTool : {
      name,scope:'outreach:send',title:'Answer an enquiry or send a first email from the exact saved draft',
      description:'Submit the exact saved email on an open opportunity you own. evidence_id is either the current one-to-one enquiry signal from that person, or your recorded email_eligibility claim (value supports) on the saved prospect selection naming this contact and opportunity, with one current fit claim, for a first email. Each enquiry permits one answer, also when earlier mail exists; any mail with the person since it arrived closes it. An answer to an enquiry goes at any time. The first email the company starts waits for the owner’s yes even where company policy lets everything run; that yes covers later ones until the owner takes it back. first_email in orbit.start.read says whether a yes is needed now. A first email the company starts goes Monday to Friday, 08:00 to 18:00 the recipient’s time. Someone who asked a question and has not agreed to marketing gets only the answer. Someone with email brought from the old CRM gets no first email. already_contacted means a loaded send log shows an earlier email. Use the installation sender and company policy. Read the outreach receipt afterwards.',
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
    classify:async(args,ctx,completed)=>{
      if (completed) {
        await admit(ctx);
        if (continuing && !await root.prepare(`SELECT 1 FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id
          WHERE o.id=? AND o.owner_id=? AND oc.contact_id=?`).bind(args.opportunity_id,ctx.person.id,args.contact_id).first())
          throw refused('resource_unavailable');
        return [...completed];
      }
      await sendingWindow(await prepare(args,ctx),ctx.person.id,new Date(ctx.now()));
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
      const {db,id,revision,candidate,research,tokens,mail,optOutTransport,optOut,rendered:{review,guards}} = prepared;
      const {person:{id:actor}} = ctx;
      const now = new Date(ctx.now());
      if (prepared.logged && !ctx.approvers.length) throw alreadyContacted(prepared);
      await approvedKnowing(prepared,ctx);
      // A log loaded from here on was shown to nobody, whether or not a person approved.
      const unlogged = !continuing && !prepared.logged;
      await sendingWindow(prepared,actor,now);
      if (continuing && reviews.get(args)!==(await summary(prepared)).items.at(-1)) throw refused('approval_evidence_changed');
      if (ctx.approvers.length) {
        const expected = (await summary(prepared)).items.at(-1);
        const exact = await root.prepare(`SELECT 1 FROM agent_door_approvals a,json_each(a.saved,'$.summary.items') item
          WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=? AND item.value=?`).bind(ctx.operationId,expected).first();
        if (!exact) throw refused('approval_evidence_changed');
      }
      const access = new AgentAccess(bindings,ctx), nativeActor = await access.fullOperator();
      const write = agentDatabase(root,access,nativeActor,ctx);
      const mailWrite = isRecordMailDatabase(db) ? recordMailDatabase(write) : write;
      const approval = new ApprovalRepository(mailWrite);
      const immediateReview = {answers:answers(prepared),renderHash:review.reviewHash,optOut,thread:prepared.thread,guards:[
          ...(prepared.history?.guards(write,ctx.now())??[]),
          ...suppressionContextFence(write,tokens),
          ...(unlogged ? [loggedContactFence(write,candidate.contact_id,prepared.asked)] : []),
          fence(write,prepared,ctx,prepared.heldId,ctx.now()),...standingFence(write,ctx),
          ...(prepared.history?.record(write,actor)??[])
        ]};
      const message = await (prepared.heldId ? approval.resumeHeld(prepared.heldId,actor,immediateReview,now) : approval.approve(id,revision,actor,{
        now,messageIdDomain:mail.messageIdDomain,optOutTransport,optOutOrigin:mail.optOutOrigin,immediateReview
      })).catch(async error=>{await assertStanding(root,ctx);throw error;});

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
            ...(prepared.history?.guards(write,at)??[]),...(unlogged ? [loggedContactFence(write,candidate.contact_id,prepared.asked)] : []),
            fence(write,prepared,ctx,message.id,at),...standingFence(write,ctx),native,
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
        const logged = unlogged ? await loggedContact(root,candidate.contact_id,prepared.asked) : null;
        if (logged) throw alreadyContacted({...prepared,logged},ctx.approvers.length>0);
        await assertStanding(root,ctx);
      }
      const receipt = await new ApprovalRepository(db).message(message.id);
      const uri = `orbit://outreach/${receipt.id}`, relay = prepared.company && await relayReceipt(db,message.id);
      ctx.emit(`message.${receipt.state}`,uri,{draftId:id,opportunityId:candidate.opportunity_id,contactId:candidate.contact_id});
      return {result:{id:receipt.id,draft_id:id,contact_id:candidate.contact_id,revision,state:receipt.state,
        ...(prepared.thread?{opportunity_id:candidate.opportunity_id,prior_message_id:prepared.thread.messageId,
          reply_signal_id:prepared.thread.replySignalId}:{}),
        provider_message_id:receipt.provider_message_id,failure:receipt.failure,
        ...(relay?{mail_relay:relay,retry_at:receipt.state==='draft'&&!needsPerson(relay.reason)?receipt.next_attempt_at:null}:{})},
        resources:[{uri,name:'Native delivery receipt'}]};
    }
  });
}
