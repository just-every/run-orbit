import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {websiteEnquiryBasis} from '../ingestion/source-authority';
import {quoted} from '../../shared/quoted';
import {discardedDraft} from '../drafts/discard';
import {discardedNext,discardedWords} from './discarded-drafts';
import {byHandSince,triedSince} from './mail-since';
import {formBlocked,formFacts,inquiryDisclosure,marketingWithdrawnSql,questionOnlySql,type FormFacts} from '../prospecting/inquiry-authority';

interface State {
  revision:number;is_stale:number;stale_reason:string|null;recipient_email:string|null;recipient_contact_id:string|null;
  opportunity_id:string|null;owner_id:string|null;lifecycle:string|null;company_id:string|null;
  contact_email:string|null;contactability:string|null;on_deal:number;
  message_id:string|null;message_state:string|null;corresponded:number;by_hand:number;brought:string|null;question_only:number;marketing_withdrawn:number;import_review:number;
}
/** Research starts the conversation, so all earlier mail counts. An enquiry is answered once, so mail since it arrived does. */
const since="COALESCE((SELECT received_at FROM signals WHERE id=?3),'')",website=`EXISTS(SELECT 1 FROM signals WHERE id=?3 AND linking_basis='${websiteEnquiryBasis}')`;
const refusal=(message:string,next:string,details:object={})=>new ToolRefusal('resource_unavailable',message+' Nothing was sent.',{reason:message,next,...details});

/** Email with this person or on this deal that came with the company's history from another CRM.
 * It was sent from there, so the next one is not a first email. An enquiry the person made
 * afterwards may be answered: `since` is when it arrived. */
export const broughtMail=(deal:string,contact:string,since?:string)=>`EXISTS(SELECT 1 FROM timeline_entry_records brought
      JOIN timeline_entries mail ON mail.id=brought.timeline_entry_id AND mail.kind='import.email'
      WHERE (brought.record_type='opportunity' AND brought.record_id=${deal} OR brought.record_type='contact' AND brought.record_id=${contact})
        ${since?`AND mail.occurred_at>=${since}`:''})`;

/** The first email's candidate query already refused. Name the one fact that
 * refused it and how to review it. This decides nothing: an unexplained
 * refusal keeps the full list of conditions. */
export async function contactRefusal(bindings:PlatformBindings,input:{id:string;revision:number;evidenceId:string;actor:string;recordMail:boolean;
  research:{companyId:string;contactId:string|null;opportunityId:string|null}|null}):Promise<ToolRefusal> {
  const {id,revision,evidenceId,actor,research}=input;
  const state=await bindings.DB.prepare(`SELECT d.revision,d.is_stale,d.stale_reason,d.recipient_email,d.recipient_contact_id,
      o.id AS opportunity_id,o.owner_id,o.lifecycle,o.company_id,c.email AS contact_email,c.contactability,
      EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=o.id AND oc.contact_id=c.id) AS on_deal,
      prior.id AS message_id,prior.state AS message_state,
      EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE s.type IN('email.sent','email.replied')
        AND (?2 AND l.record_type='opportunity' AND l.record_id=o.id OR l.record_type='contact' AND l.record_id=c.id AND (?2 OR s.occurred_at>=${since}))) AS corresponded,
      (NOT ?2 AND ${byHandSince('c.id',since)} OR ?2 AND EXISTS(SELECT 1 FROM timeline_entry_records l JOIN timeline_entries e ON e.id=l.timeline_entry_id
        WHERE l.record_type='opportunity' AND l.record_id=o.id AND e.kind='draft.sent-by-hand')) AS by_hand,
      ${questionOnlySql('c.id')} AS question_only,${marketingWithdrawnSql('c.id')} AS marketing_withdrawn,
      (SELECT json_object('at',e.occurred_at,'direction',json_extract(e.payload_json,'$.direction'),'subject',json_extract(e.payload_json,'$.subject'))
        FROM timeline_entry_records l JOIN timeline_entries e ON e.id=l.timeline_entry_id AND e.kind='import.email'
        WHERE (l.record_type='opportunity' AND l.record_id=o.id OR l.record_type='contact' AND l.record_id=c.id)
          AND (?2 OR e.occurred_at>=COALESCE((SELECT occurred_at FROM signals WHERE id=?3),'')) ORDER BY e.occurred_at DESC,e.id LIMIT 1) AS brought,
      EXISTS(SELECT 1 FROM crm_import_reviews WHERE safety_pending=1) AS import_review
    FROM ${input.recordMail?'record_mail_drafts':'drafts'} d
    LEFT JOIN opportunities o ON o.id=d.opportunity_id LEFT JOIN contacts c ON c.id=d.recipient_contact_id
    LEFT JOIN (SELECT id,draft_id,opportunity_id,contact_id,recipient_email,state,approved_at,first_attempt_at FROM outbound_messages
      UNION ALL SELECT id,draft_id,opportunity_id,contact_id,recipient_email,state,approved_at,first_attempt_at FROM record_mail_outbound_messages) prior
      ON NOT ?2 AND ${triedSince('prior','c.id',since,website)}
        OR (prior.draft_id=d.id OR ?2 AND prior.opportunity_id=o.id) AND (prior.state IN('queued','accepted','delivered','bounced','reconciling','delivery-unknown')
        OR prior.state IN('scheduled','cancelled') AND prior.first_attempt_at IS NOT NULL)
    WHERE d.id=?1 LIMIT 1`).bind(id,research?1:0,evidenceId).first<State>();
  const discarded=state?null:await discardedDraft(bindings.DB,id);
  if(discarded)return refusal(discardedWords(discarded),discardedNext(discarded),{field:'id'});
  if(!state)return refusal('No saved draft has this id.','Check earlier orbit.drafts.create receipts and orbit.drafts.read. Leave the gap for the owner. Do not retry.',{field:'id'});
  if(!state.opportunity_id)return refusal('This draft is not on a deal.','Leave this draft unsent. Do not replace it on another deal.',{field:'id'});
  if(state.message_id&&!research)return refusal(`This enquiry permits one answer, and an email to this person went out after it arrived (state ${state.message_state}).`,
    `Read its receipt at orbit://outreach/${state.message_id} with drafts:read. Leave replies and new enquiries unsent. Do not retry.`,{message_id:state.message_id});
  if(state.message_id)return refusal(`This deal already has an earlier email (state ${state.message_state}).`,
    `Read its receipt at orbit://outreach/${state.message_id} with drafts:read. Do not answer, follow up or retry.`,{message_id:state.message_id});
  if(state.corresponded||state.by_hand)return refusal(research?'An email with this person is already on record, so this is no longer a first email.':'There has been an email with this person since the enquiry arrived, so it no longer permits an answer.',
    'Review the conversation with orbit.signals.list and orbit.drafts.read. Leave it unsent. Do not retry.');
  if(state.brought&&state.contactability==='contactable'){
    const mail=JSON.parse(state.brought) as {at:string;direction:string;subject:string};
    return refusal(`This person already has email from the company in the history brought from its old CRM (last ${mail.direction==='received'?'received':'sent'} ${mail.at}: ${quoted(mail.subject)}), so this is not a first email.`,
      'Read orbit.records.history for the deal and the person. Keep sending off in every mailbox, even for a new enquiry.');
  }
  if(state.lifecycle!=='open')return refusal(`This deal is recorded as ${state.lifecycle}.`,'Carry on with open deals. Only a person can reopen this one.');
  if(!state.owner_id)return refusal('This deal has no owner.',`Report the missing owner. Do not assign the deal to ${actor} to retry.`);
  if(state.owner_id!==actor)return refusal('This deal belongs to another seller.','Leave the email with the deal’s owner, or ask a person to reassign the deal.');
  if(state.contactability==='do_not_contact')return refusal('This person is marked do-not-contact.','Preserve the stop across channels. Keep sending off.');
  if(!state.recipient_contact_id||!state.on_deal)return refusal('The draft’s recipient is not a contact on this deal.','Check the deal’s contacts with orbit.records.read. Do not switch recipients.');
  if(state.revision!==revision)return refusal(`The draft is at revision ${state.revision}, not ${revision}.`,
    `Check revision ${state.revision} with orbit.drafts.read. Do not retry.`,{field:'revision',current_revision:state.revision});
  if(state.is_stale)return refusal(`The draft is out of date${state.stale_reason?`: ${state.stale_reason}`:''}.`,
    'Check the deal with orbit.records.read. Keep the stale draft for review. Do not replace it with orbit.drafts.create or retry.');
  if(!state.contact_email||state.contact_email.trim().toLowerCase()!==state.recipient_email?.trim().toLowerCase())return refusal('The draft’s address is not the person’s current email address.',
    'Check the person with orbit.records.read. Do not retry at a corrected address.');
  if(state.import_review)return refusal('An import is waiting for a person’s safety review, which holds all first emails.','Leave the import review paused and sending off. Do not retry.');
  const claims=state.company_id?` at orbit://prospects/${state.company_id} (prospects:read)`:'';
  if(!research) {
    const signal=await bindings.DB.prepare(`SELECT s.linking_basis,s.type='form.submitted' AND substr(s.source_id,1,5)='form:' AS own_form,
        asked.record_id=?2 AS same_person,${formFacts('asked.record_id','?3')}
      FROM signals s LEFT JOIN signal_links asked ON asked.signal_id=s.id AND asked.record_type='contact' WHERE s.id=?1`)
      .bind(evidenceId,state.recipient_contact_id,inquiryDisclosure).first<FormFacts&{linking_basis:string|null;own_form:number;same_person:number}>();
    if(signal?.linking_basis===websiteEnquiryBasis)return refusal('This website enquiry does not permit an answer from you now.',
      'Check why_not in orbit.enquiries.read. Leave it unanswered.',{field:'evidence_id'});
    const closed=signal?.own_form&&signal.same_person?formBlocked(signal):null;
    if(closed)return refusal(closed,'Leave the form closed and sending off.',{field:'evidence_id'});
    return signal
      ? refusal('The cited signal is not a one-to-one email enquiry from this person on this deal, it was already answered, or the person has since asked for no follow-up.',`Check existing submissions in orbit.forms.submissions or earlier claims${claims}. Preserve every stop and do not retry.`,{field:'evidence_id'})
      : refusal('No enquiry or evidence claim has this evidence_id.',`Check the original firstEmailEvidenceId, claimId or submission signal_id with the owner. Do not add evidence or retry. Existing claims are${claims||' listed by orbit.prospects.list'}.`,{field:'evidence_id'});
  }
  if(research.contactId!==state.recipient_contact_id||research.opportunityId!==state.opportunity_id)return refusal('The cited evidence is for a different person or deal than this draft.',
    'Report the mismatch to the owner. Do not change the selection or retry.',{field:'evidence_id'});
  if(state.marketing_withdrawn)return refusal('This person withdrew their agreement to marketing, so research does not permit an email to them.',
    'Respect the withdrawal. Keep sending off, including replies.',{field:'evidence_id'});
  if(state.question_only)return refusal('This person asked a question and has not agreed to marketing, so research does not permit an email to them.',
    'Review existing evidence in orbit.enquiries.list or orbit.forms.submissions. Leave the question unanswered.',{field:'evidence_id'});
  return refusal('A researched first email needs a current saved draft to the selected contact on your open selected opportunity. The person must have no stop, reply, earlier send, unsettled or scheduled email, or open reserved step.',
    'Check this person’s other deals with orbit.drafts.read and orbit.signals.list. Keep sending off. Preserve every stop and do not retry.');
}
