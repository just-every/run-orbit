import {openDraftFence} from '../obligations/repository';
import {isRecordMailDatabase,recordMailRecipientScope} from '../outreach/record-mail-storage';
import {prospectInquirySql,inquiryDisclosure} from '../prospecting/inquiry-authority';
import {oneCandidate,activeSignals,claimStates} from '../prospecting/evidence/queries';
import type {ProspectEvidence} from '../prospecting/evidence';
import type {ActorContext} from '../../shared/expansion-contracts';
import {acceptedHistory,clearHistory,conversationMail,exactSignal,replyHistory,safeMessageId,unavailable,verifiedReply} from './conversation-history';
import {visibleRecords} from './evidence-cutoff';
import {objectSchema,string} from './records';

const fields = {id:string,revision:{type:'integer',minimum:1},opportunity_id:string,contact_id:string,
  message_id:string,evidence_id:string,reply_signal_id:{type:['string','null'],minLength:1,maxLength:200}};

export const conversationTool = {
  name:'orbit.prospects.continue',scope:'outreach:continue',
  title:'Answer a prospect question or send one unanswered follow-up',
  description:'Submit a fresh, exact saved draft on your open opportunity. Give the contact and opportunity, the latest accepted message_id from orbit.drafts.read and current first-contact evidence_id. Pass reply_signal_id from orbit.signals.read for a verified human question, or null for the second touch after one unanswered email. Uses the installation sender under company policy. Never retry an uncertain delivery with a new draft.',
  clauses:['OUT-001','OUT-003','OUT-004','PROSPECT-005','PROSPECT-006','PROSPECT-008'],
  // The door ignores unknown top-level fields. Explicitly reject attempted
  // destination, thread and content overrides even with an otherwise valid call.
  inputSchema:objectSchema({...fields,to:false,cc:false,bcc:false,email:false,recipient_email:false,recipientEmail:false,headers:false,
    recipient:false,subject:false,body:false,reference_ids:false},Object.keys(fields)),
};

type Research = Awaited<ReturnType<ProspectEvidence['firstTouchBasis']>>;

// Reuse native evidence freshness, including claim sources and record versions.
// A selection edit, conflict, expiry or withdrawal between reads must roll back
// either write even if the contact's permission flag did not change.
function researchGuard(db:D1Database,actor:ActorContext,research:NonNullable<Research>,now:number) {
  const claims = research.claims.map(item=>item.id).sort();
  return db.prepare(oneCandidate+activeSignals+claimStates+`
    INSERT INTO runtime_controls(name,value) SELECT 'conversation_evidence',NULL WHERE
      NOT EXISTS(SELECT 1 FROM current_records WHERE live_contact_id=? AND live_opportunity_id=?)
      OR (SELECT json_group_array(id ORDER BY id) FROM claim_states WHERE stale_reason IS NULL
        AND ((dimension='fit' AND value='fit') OR id=?))<>?
      OR EXISTS(SELECT 1 FROM claim_states WHERE stale_reason IS NULL AND
        ((dimension='fit' AND value<>'fit') OR (dimension='email_eligibility' AND value<>'supports')))`)
    .bind(actor.tenantId,actor.workspaceId,research.companyId,new Date(now).toISOString(),
      research.contactId,research.opportunityId,research.claims[0]!.id,JSON.stringify(claims));
}

function basis(research:Research) {
  if (research) return {
    join:`JOIN prospect_candidates pc ON pc.company_id=o.company_id AND pc.contact_id=c.id AND pc.opportunity_id=o.id
      JOIN prospect_evidence_claims pe ON pe.id=?5 AND pe.company_id=pc.company_id AND pe.contact_id=c.id
        AND pe.dimension='email_eligibility' AND pe.value='supports' AND pe.invalidation IS NULL`,
    version:'pc.revision,pe.id,pe.expires_at',
  };
  return {
    join:`JOIN (${prospectInquirySql}) inquiry ON inquiry.id=?5 AND inquiry.contact_id=c.id
      AND lower(trim(json_extract(inquiry.values_json,'$.email')))=lower(trim(d.recipient_email))
      AND inquiry.wording=json_extract(?6,'$.wording')
      AND coalesce(nullif(lower(trim(json_extract(inquiry.values_json,'$.preferred_channel'))),''),'email')='email'
      JOIN signals enquiry ON enquiry.id=inquiry.id AND enquiry.received_at<=m.approved_at AND ${exactSignal('enquiry.id')}`,
    version:'enquiry.id,enquiry.payload_hash,inquiry.expires_at',
  };
}

// Run on the root D1 binding so the record-mail identifier adapter never
// rewrites the two history branches into two reads of the same store.
export async function conversation(db:D1Database,root:D1Database,args:Record<string,unknown>,actor:ActorContext,research:Research) {
  const record = isRecordMailDatabase(db), source = basis(research);
  const questions = await replyHistory(root,args), reply = questions[0];
  const input = JSON.stringify({tenant:actor.tenantId,workspace:actor.workspaceId,wording:inquiryDisclosure,
    contact:args.contact_id,deal:args.opportunity_id,message:args.message_id,questions});
  const sql = `WITH ${visibleRecords("json_extract(?6,'$.tenant')","json_extract(?6,'$.workspace')")},
    i AS (SELECT json_extract(?6,'$.contact') AS person,json_extract(?6,'$.deal') AS deal,
      json_extract(?6,'$.message') AS message,json_extract(?6,'$.questions[0].id') AS reply),
    ${conversationMail}
    SELECT d.recipient_email AS recipient,coalesce(c.timezone,w.timezone) AS timezone,
      o.id AS opportunity_id,c.id AS contact_id,?5 AS evidence_id,m.message_id AS thread,
      json_array(o.id,o.owner_id,o.stage_id,og.revision,c.id,c.contactability_revision,cg.revision,oc.created_at,
        d.updated_at,d.recommendation_id,d.recipient_email,w.name,coalesce(c.timezone,w.timezone),${source.version},
        m.id,m.store,m.draft_id,m.revision,m.message_id,m.approved_at,m.state,m.updated_at,t.id,t.recorded_at,
        ${reply?`latest.id,latest.payload_hash,latest.source_event_id,latest.received_at,stop.stopped_at,
          (SELECT json_group_array(json_extract(value,'$.hash')) FROM json_each(?6,'$.questions'))`:'NULL'}) AS snapshot
    FROM i JOIN ${record?'record_mail_drafts':'drafts'} d ON d.id=?1 AND d.revision=?3 AND d.author_id=?2
    JOIN workspace_settings w ON w.id='workspace'
    JOIN opportunities o ON o.id=d.opportunity_id AND o.id=i.deal AND o.owner_id=?2 AND o.lifecycle='open'
    JOIN contacts c ON c.id=d.recipient_contact_id AND c.id=i.person AND c.contactability='contactable'
    JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=c.id
    JOIN graph_records cg ON cg.kind='contact' AND cg.id=c.id
    JOIN graph_records og ON og.kind='opportunity' AND og.id=o.id
    JOIN visible v ON v.kind='opportunity' AND v.id=o.id
    ${acceptedHistory}
    ${source.join}
    ${reply?verifiedReply:''}
    WHERE d.is_stale=0 AND lower(trim(c.email))=lower(trim(d.recipient_email))
      AND NOT EXISTS(SELECT 1 FROM ${record?'drafts':'record_mail_drafts'} WHERE id=d.id)
      AND NOT EXISTS(SELECT 1 FROM contacts x WHERE x.id<>c.id AND lower(trim(x.email))=lower(trim(c.email)))
      AND NOT EXISTS(SELECT 1 FROM record_aliases a WHERE a.record_type='contact' AND a.identity_key=c.email_key AND a.survivor_id<>c.id)
      AND NOT EXISTS(SELECT 1 FROM record_ownership assigned WHERE assigned.record_type='contact' AND assigned.record_id=c.id
        AND assigned.owner_id IS NOT NULL AND assigned.owner_id<>?2)
      AND (d.recommendation_id IS NULL OR EXISTS(SELECT 1 FROM recommendations r WHERE r.id=d.recommendation_id AND r.is_current=1))
      AND NOT EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1)
      ${recordMailRecipientScope(db)}${openDraftFence()}
      ${record?`AND EXISTS(SELECT 1 FROM record_mail_context x WHERE x.draft_id=d.id AND x.history_opportunity_id IS NULL
        AND (x.origin_type<>'opportunity' OR x.origin_id=o.id))`:''}
      ${reply?'':'AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops WHERE contact_id=c.id)'}
      ${clearHistory}`;
  return {
    sql,input,
    guards:(write:D1Database,at:number)=>research?[researchGuard(write,actor,research,at)]:[],
    thread(reference?:string) {
      if (!reference || !safeMessageId(reference)) unavailable('The prior message has no usable thread identity.');
      return {reference:reply?.event??reference,messageId:String(args.message_id),replySignalId:reply?.id??null};
    },
  };
}
