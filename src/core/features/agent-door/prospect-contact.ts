import {prospectFollowUpOpen} from '../outreach/contact-follow-up-stop';
import {defineTool, ToolRefusal, type ToolContext} from '../../../base/modules/agent-door/index.ts';
import {refused,reread} from './answers';
import {digest} from '../../../base/modules/agent-door/execution.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createOutboundMail, transientSubmission, type OutboundMail} from '../../platform/outbound-mail';
import {renderDraft, requireRendered} from '../drafts/render';
import {inquiryDisclosure, prospectInquirySql} from '../prospecting/inquiry-authority';
import {openDraftFence} from '../obligations/repository';
import {ApprovalRepository} from '../outreach/approval-repository';
import {MailboxSendError} from '../outreach/mailbox/errors';
import {bindOptOut, draftOptOut} from '../outreach/opt-out';
import {draftMailDatabase, isRecordMailDatabase, recordMailDatabase, recordMailRecipientScope} from '../outreach/record-mail-storage';
import {OutreachService} from '../outreach/service';
import {currentSubmission} from '../outreach/submission';
import {deferral} from '../outreach/sending-limits';
import {nextPermitted, permitted} from '../outreach/time';
import {privacyMatcher, suppressionContextFence, suppressionPredicate} from '../records/suppression';
import {WorkbenchError} from '../workbench/repository';
import {ProspectEvidence} from '../prospecting/evidence';
import {fullSeller} from './evidence';
import {AgentAccess, agentDatabase} from './native-access';
import {objectSchema, outputSchema, string} from './records';
import {z} from 'zod';

const name = 'orbit.prospects.contact';
const scope = 'outreach:send';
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
  contact_id: string;
  evidence_id: string;
  snapshot: string;
}

type Basis = 'inquiry'|'research';

/** A published one-to-one enquiry from the person, or the seller's own saved
 * research: the selection names this contact and deal, and the cited
 * eligibility claim is still current. Research reaches nobody already in
 * conversation, stopped, or holding an open reserved or unsettled touch. */
function basisSql(basis:Basis) {
  if (basis==='inquiry') return {
    evidence:'s.id',version:'s.id,s.source_id,s.payload_hash',
    join:`JOIN signals s ON s.id=?5
    JOIN (${prospectInquirySql}) inquiry ON inquiry.id=s.id AND inquiry.contact_id=c.id
    JOIN signal_links sourced ON sourced.signal_id=s.id AND sourced.record_type='opportunity' AND sourced.record_id=o.id`,
    where:`AND ${prospectFollowUpOpen('c.id','s.received_at')}
    AND lower(trim(json_extract(inquiry.values_json,'$.email')))=lower(trim(d.recipient_email)) AND inquiry.wording=?6
    AND COALESCE(NULLIF(lower(trim(json_extract(inquiry.values_json,'$.preferred_channel'))),''),'email')='email'`,
  };
  // Both bases bind the same six values; ?6 (the enquiry wording) has no role here.
  return {
    evidence:'pe.id',version:'pe.id,pe.expires_at,pc.revision,cg.revision',
    join:`JOIN prospect_evidence_claims pe ON pe.id=?5 AND pe.contact_id=c.id
      AND pe.dimension='email_eligibility' AND pe.value='supports' AND pe.invalidation IS NULL
    JOIN prospect_candidates pc ON pc.company_id=pe.company_id AND pc.contact_id=c.id AND pc.opportunity_id=o.id
    JOIN graph_records cg ON cg.kind='contact' AND cg.id=c.id AND cg.retired_into_id IS NULL`,
    where:`AND ?6 IS NOT NULL AND o.company_id=pc.company_id AND ${prospectFollowUpOpen('c.id',"''")}
    AND NOT EXISTS(SELECT 1 FROM prospect_reserved_acts r JOIN handoff_tasks h ON h.id=r.handoff_id
      WHERE r.contact_id=c.id AND h.status='open')
    AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals prior ON prior.id=l.signal_id
      WHERE l.record_type='contact' AND l.record_id=c.id AND prior.type IN('email.sent','email.replied'))
    AND NOT EXISTS(SELECT 1 FROM (
        SELECT id,contact_id,state,first_attempt_at FROM outbound_messages
        UNION ALL
        SELECT id,contact_id,state,first_attempt_at FROM record_mail_outbound_messages
      ) touch WHERE touch.id IS NOT ?4 AND touch.contact_id=c.id AND
        (touch.state IN('scheduled','queued','accepted','delivered','reconciling','delivery-unknown')
          OR touch.state='cancelled' AND touch.first_attempt_at IS NOT NULL))`,
  };
}

/** First email for the opportunity, with native evidence and an exact saved recipient.
 * A scheduled follow-up can coexist, but an attempted or in-flight first send cannot. */
function candidateSql(db:D1Database, basis:Basis) {
  const drafts = isRecordMailDatabase(db) ? 'record_mail_drafts' : 'drafts';
  const source = basisSql(basis);
  return `SELECT d.recipient_email AS recipient,COALESCE(c.timezone,w.timezone) AS timezone,
    o.id AS opportunity_id,c.id AS contact_id,${source.evidence} AS evidence_id,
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
    AND NOT EXISTS(SELECT 1 FROM signal_links link JOIN signals prior ON prior.id=link.signal_id
      WHERE link.record_type='opportunity' AND link.record_id=o.id AND prior.type IN('email.sent','email.replied'))
    AND NOT EXISTS(SELECT 1 FROM timeline_entry_records link JOIN timeline_entries entry ON entry.id=link.timeline_entry_id
      WHERE link.record_type='opportunity' AND link.record_id=o.id AND entry.kind='draft.sent-by-hand')
    AND NOT EXISTS(
      SELECT 1 FROM (
        SELECT id,draft_id,opportunity_id,state,first_attempt_at FROM outbound_messages
        UNION ALL
        SELECT id,draft_id,opportunity_id,state,first_attempt_at FROM record_mail_outbound_messages
      ) prior WHERE prior.id IS NOT ?4 AND (prior.draft_id=d.id OR prior.opportunity_id=o.id AND
        (prior.state IN('queued','accepted','delivered','bounced','reconciling','delivery-unknown')
          OR prior.state IN('scheduled','cancelled') AND prior.first_attempt_at IS NOT NULL)))`;
}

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
  const root = bindings.DB;
  async function admit(ctx:ToolContext) {
    // Orbit's local credentials carry no customer send scope. An embedded
    // invocation supplies no signed Business transport authority.
    if (ctx.door!=='mcp'||!ctx.consent||!bindings.RER_OWNER_CLAIM_ISSUER) throw new ToolRefusal('insufficient_scope','This tool runs only for an agent paired through the company\'s Business door with consent; this credential cannot use it.',{next:'Call it through the Business door (rer business call app.access with the scope the tool names), or leave this step to a person in Orbit and carry on with other work.'});
    await fullSeller(bindings,ctx);
  }

  async function prepare(args:Record<string,unknown>, ctx:ToolContext) {
    await admit(ctx);
    const id = String(args.id), revision = Number(args.revision), actor = ctx.person.id;
    const db = await draftMailDatabase(root,id);
    const research = await (await ProspectEvidence.forOutreach(bindings,ctx)).firstTouchBasis(String(args.evidence_id));
    if (research?.refusal) throw new ToolRefusal('resource_unavailable',research.refusal,{reason:research.refusal});
    const sql = candidateSql(db,research ? 'research' : 'inquiry');
    const candidate = await root.prepare(sql).bind(id,actor,revision,null,String(args.evidence_id),inquiryDisclosure).first<Candidate>();
    if (!candidate || !email.safeParse(candidate.recipient).success) {
      const reason=research
        ? 'A researched first email needs a current saved draft to the selected contact on your open selected opportunity. The person must have no stop, reply, earlier send, unsettled or scheduled email, or open reserved step.'
        : 'An eligible first email needs a current saved draft for a permitted recipient on your open opportunity with a current one-to-one inquiry from that person.';
      throw new ToolRefusal('resource_unavailable',reason,{reason});
    }
    // A check must not create a matching context during discovery or approval.
    const tokens = await (await privacyMatcher(root,[]))(candidate.recipient);
    if (await root.prepare(`SELECT 1 WHERE ${suppressionPredicate(tokens)}`).first()) {
      throw new ToolRefusal('resource_unavailable','The recipient is suppressed for email. Nothing was sent.',{reason:'The recipient is suppressed for email.',next:'Do not email this person; carry on with other prospects.'});
    }
    const mail = createOutboundMail(bindings);
    if (!mail || mail.provider==='development') {
      throw new ToolRefusal('native_unavailable','There is no authorized installation customer-mail sender. Nothing was sent.',{reason:'There is no authorized installation customer-mail sender.'});
    }
    const optOutTransport = mail.provider!=='rer'||Boolean(mail.optOutOrigin);
    const rendered = await renderDraft(db,id,actor);
    requireRendered(rendered.review);
    const optOut = await draftOptOut(db,id,optOutTransport);
    if (optOut.refusal) throw new ToolRefusal('native_unavailable',optOut.refusal,{reason:optOut.refusal});
    if (rendered.review.revision!==revision||rendered.review.recipientEmail!==candidate.recipient) throw new ToolRefusal('revision_conflict','The draft or its recipient changed after that revision. Nothing was sent.',{current_revision:rendered.review.revision,next:`Read the draft with orbit.drafts.read, then resend with revision ${rendered.review.revision} if it is still the email to send.`});
    return {id,revision,db,sql,candidate,research,tokens,mail,optOutTransport,rendered,optOut};
  }

  type Prepared = Awaited<ReturnType<typeof prepare>>;
  async function summary(prepared:Prepared) {
    const {id,revision,candidate,research,rendered:{review},mail,optOut} = prepared;
    const sender = bindings.MAIL_FROM!;
    const fingerprint = await digest({candidate,render:review.reviewHash,optOut,sender,provider:mail.provider,
      replyTo:bindings.MAIL_REPLY_TO??null,optOutOrigin:mail.optOutOrigin??null,
      unsubscribeGroup:mail.provider==='sendgrid'&&optOut.carries?bindings.SENDGRID_UNSUBSCRIBE_GROUP_ID:null,
      relay:mail.provider==='rer'?bindings.MAIL_RELAY_URL:null});
    return {
      target:{id,name:review.subject},recipients:[review.recipientEmail],
      items:[
        research ? 'First one-to-one email from saved prospect research on the cited opportunity.' : 'First one-to-one email on the cited opportunity.',
        `Draft revision: ${revision}`,
        `Opportunity: ${candidate.opportunity_id}`,
        ...(research ? research.claims.map(item=>`Evidence ${item.dimension} ${item.value}: ${
          item.source.kind==='external' ? `${item.source.url} (${item.source.version})` : `signal ${item.source.id}`
        }, observed ${item.observedAt}, ${item.basis}, expires ${item.expiresAt}`) : [`Linked enquiry: ${candidate.evidence_id}`]),
        `Installation sender: ${sender}`,
        ...(bindings.MAIL_REPLY_TO?[`Reply-to: ${bindings.MAIL_REPLY_TO}`]:[]),
        `Opt-out: ${optOut.carries?'Included':'Off under the saved one-to-one settings'}`,
        exactText('Subject',review.subject),exactText('Body',review.body),
        `Review fingerprint: ${fingerprint}`
      ]
    };
  }

  function fence(prepared:Prepared, ctx:ToolContext, messageId:string|null, now:number) {
    const {id,revision,candidate,sql,tokens} = prepared;
    const allowed = `EXISTS(SELECT 1 FROM (${sql}) current WHERE current.snapshot=?7)
      AND NOT ${suppressionPredicate(tokens)} AND ${runningPolicy}`;
    const values = [id,ctx.person.id,revision,messageId,candidate.evidence_id,inquiryDisclosure,candidate.snapshot,ctx.operationId,ctx.agent.id,ctx.consent!,now,name];
    return {allowed,values};
  }

  async function sendingWindow({db,candidate}:Prepared, actor:string, now:Date) {
    if (!permitted(now,candidate.timezone)) {
      throw refused('outside_sending_hours',{retry_at:nextPermitted(now,candidate.timezone).toISOString()});
    }
    const pace = await deferral(db,actor,now);
    if (pace) throw refused('sending_limit',{reason:pace.failure,retry_at:pace.retryAt});
  }

  return [defineTool({
    name,scope,title:'Contact a prospect using the exact saved email draft',
    description:'Submit the exact saved first email on an open opportunity you own. evidence_id is either the current one-to-one enquiry signal from that person or your recorded email_eligibility claim (value supports) on the saved prospect selection naming this contact and opportunity, with one current fit claim. Use the installation sender and company policy. Read the outreach receipt afterwards.',
    readOnly:false,classes:['external'],clauses:['OUT-001','PROSPECT-003','PROSPECT-008'],untrusted:true,
    inputSchema:objectSchema({id:string,revision:{type:'integer',minimum:1},evidence_id:string}),outputSchema,
    target:async(args,ctx)=>{
      await admit(ctx);
      const id = String(args.id), db = await draftMailDatabase(root,id);
      const contactId = await db.prepare('SELECT recipient_contact_id FROM drafts WHERE id=?').bind(id).first<string>('recipient_contact_id');
      return contactId ? {kind:'contact',id:contactId} : null;
    },
    classify:async(args,ctx,completed)=>{
      if (completed) {await admit(ctx);return [...completed];}
      await sendingWindow(await prepare(args,ctx),ctx.person.id,new Date(ctx.now()));
      return [{class:'external',facts:{measure:1,counterparty:'new'}}];
    },
    summary:async(args,ctx)=>summary(await prepare(args,ctx)),
    run:async(args,ctx)=>{
      const prepared = await prepare(args,ctx);
      const {db,id,revision,candidate,research,tokens,mail,optOutTransport,optOut,rendered:{review,guards}} = prepared;
      const {person:{id:actor}} = ctx;
      const now = new Date(ctx.now());
      await sendingWindow(prepared,actor,now);
      if (ctx.approvers.length) {
        const expected = (await summary(prepared)).items.at(-1);
        const exact = await root.prepare(`SELECT 1 FROM agent_door_approvals a,json_each(a.saved,'$.summary.items') item
          WHERE a.state='executing' AND json_extract(a.saved,'$.decision_id')=? AND item.value=?`).bind(ctx.operationId,expected).first();
        if (!exact) throw refused('approval_evidence_changed');
      }
      const access = new AgentAccess(bindings,ctx), nativeActor = await access.fullOperator();
      const write = agentDatabase(root,access,nativeActor,ctx);
      const mailWrite = isRecordMailDatabase(db) ? recordMailDatabase(write) : write;
      const claim = fence(prepared,ctx,null,ctx.now());
      const approval = new ApprovalRepository(mailWrite);
      const message = await approval.approve(id,revision,actor,{
        now,messageIdDomain:mail.messageIdDomain,optOutTransport,optOutOrigin:mail.optOutOrigin,
        immediateReview:{renderHash:review.reviewHash,optOut,guards:[
          ...suppressionContextFence(write,tokens),
          write.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'prospect_contact_claim',NULL WHERE NOT (${claim.allowed})`).bind(...claim.values)
        ]}
      });

      const outcomes = outcomeDatabase(root,ctx);
      const receiptDb = isRecordMailDatabase(db) ? recordMailDatabase(outcomes) : outcomes;
      const messageTable = isRecordMailDatabase(db) ? 'record_mail_outbound_messages' : 'outbound_messages';
      const draftTable = isRecordMailDatabase(db) ? 'record_mail_drafts' : 'drafts';
      const admitSubmission = async () => {
        const at = ctx.now();
        if (!permitted(new Date(at),candidate.timezone)) return false;
        // Cited research that expires before submission no longer supports the touch.
        if (research && new Date(at).toISOString()>=research.expiresAt) return false;
        const final = fence(prepared,ctx,message.id,at);
        const [optOutGuard] = bindOptOut(mailWrite,message.id,id,optOut);
        // This is the same provider claim used by native sends, with the
        // current inquiry, policy and saved review in its final transaction.
        const native = write.prepare(`UPDATE ${messageTable} SET mailbox_submission_claimed=1,updated_at=?13
          WHERE id=?4 AND state='queued' AND mailbox_submission_claimed=-1
          AND (${final.allowed}) AND ${currentSubmission(db,messageTable,draftTable)}`)
          .bind(...final.values,new Date(at).toISOString());
        try {
          const committed = await mailWrite.batch([
            ...guards,optOutGuard!,...suppressionContextFence(write,tokens),native
          ]);
          return Boolean(committed.at(-1)?.meta.changes);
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
          // retry. A fresh first-contact call needs live policy admission.
          if (transientSubmission(error)) throw new MailboxSendError('The provider rate-limited this submission. No message was accepted.','failed');
          throw error;
        }
      }};
      if (message.state!=='queued') throw new WorkbenchError(409,'This first email could not be claimed for immediate submission.');
      const submitted = await new OutreachService(receiptDb,transport).submit(message,admitSubmission);
      if (submitted.state==='cancelled') {
        await db.prepare(`UPDATE outbound_messages SET claimed_at=NULL,first_attempt_at=NULL,attempt_count=0
          WHERE id=? AND state='cancelled'`).bind(message.id).run();
      }
      const receipt = await new ApprovalRepository(db).message(message.id);
      const uri = `orbit://outreach/${receipt.id}`;
      ctx.emit(`message.${receipt.state}`,uri,{draftId:id,opportunityId:candidate.opportunity_id,contactId:candidate.contact_id});
      return {result:{id:receipt.id,draft_id:id,contact_id:candidate.contact_id,revision,state:receipt.state,
        provider_message_id:receipt.provider_message_id,failure:receipt.failure},
        resources:[{uri,name:'Native delivery receipt'}]};
    }
  })];
}
