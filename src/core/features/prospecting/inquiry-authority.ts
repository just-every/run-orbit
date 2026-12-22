import {currentAuthority} from '../forms/capture-authority';
import {inquiryDisclosure} from '../forms/contact-basis';
import {websiteEnquiryBasis,websiteEnquirySource} from '../ingestion/source-authority';
import {websiteReplySql} from '../ingestion/website-consent';

/** Somebody stopped answers to what came through this page while taking it down. It holds until the same page is
 * published again, for what arrives after that. */
export const answersStoppedSql = (submission:string) => `(${submission}.operation_id IN(SELECT aggregate_id FROM domain_events
      WHERE kind='publication.withdrawn' AND json_extract(payload_ref,'$.stopAnswers')=1)
    AND EXISTS(SELECT 1 FROM domain_events stop WHERE stop.aggregate_id=${submission}.operation_id AND stop.kind='publication.withdrawn'
      AND json_extract(stop.payload_ref,'$.stopAnswers')=1
      AND NOT EXISTS(SELECT 1 FROM domain_events again WHERE again.aggregate_id=stop.aggregate_id AND again.kind='publication.published'
        AND again.occurred_at>=stop.occurred_at AND again.occurred_at<=${submission}.created_at)))`;

/** Native inquiry evidence. The form artifact recorded a request for a reply,
 * and the current Orbit submission still names the same recipient. */
const formInquirySql = (expires:string, page:string, still:string) => `SELECT s.id, m.contact_id, m.values_json, s.payload_hash, ${expires} AS expires_at,
    json_extract(s.payload_json,'$.contactBasis.wording') AS wording, f.body_json AS reviewed_form, 'form' AS origin
  FROM marketing_form_submissions m
  JOIN signals s ON s.id=m.signal_id AND s.source_event_id=m.id AND s.source_id='form:'||m.form_id
  JOIN signal_sources source ON source.id=s.source_id AND source.type='fixed_form'
  JOIN publication_operations p ON p.id=m.operation_id AND p.form_id=m.form_id
  ${page}
  JOIN content_revisions f ON f.id=p.form_id AND f.revision=p.form_revision AND f.kind='form'
  WHERE s.type='form.submitted' AND s.confidence='observed' AND s.payload_hash=m.payload_hash
    AND source.removed_at IS NULL AND ${still}
    AND json_extract(s.payload_json,'$.contactBasis.kind')='inquiry'
    AND json_extract(s.payload_json,'$.contactBasis.accepted')=1
    AND json_extract(s.payload_json,'$.contactBasis.artifactHash')=p.artifact_hash
    AND json_extract(s.payload_json,'$.contactBasis.formRevision')=p.form_revision
    AND EXISTS(SELECT 1 FROM signal_links l WHERE l.signal_id=s.id AND l.record_type='contact' AND l.record_id=m.contact_id)`;

/** The one answer follows the person: they asked under the exact words, form and page recorded with the submission. What
 * became of the page later decides who else may ask, never whether this person is answered. */
const askedInquirySql = formInquirySql('NULL','',`NOT ${answersStoppedSql('m')}`);

/** What the company starts from an old enquiry, a second touch or a callback, still needs the page as it was reviewed. */
const liveInquirySql = formInquirySql('a.expires_at',`JOIN publication_targets published ON published.operation_id=p.id
  JOIN content_entities current_form ON current_form.id=p.form_id AND current_form.revision=p.form_revision
  JOIN access_form_authorities a ON a.id=p.authority_id`,`source.enabled=1 AND p.state='published' AND ${currentAuthority}
    -- A fresh capture window cannot renew a past visitor's contact authority.
    AND json_extract(s.payload_json,'$.contactBasis.occurredAt')>=p.published_at`);

/** An enquiry from a source the owner marked as sending them. Its live source is the authority: switching it off,
 * unmarking or removing it withdraws every enquiry. The words the person agreed to stay as sent, so no phone callback
 * (which needs Orbit's reviewed form) and no unanswered second touch follow from them. */
const websiteInquirySql = `SELECT s.id, person.record_id AS contact_id, json_object('email',json_extract(s.payload_json,'$.email')) AS values_json,
    s.payload_hash, NULL AS expires_at, json_extract(s.payload_json,'$.data.consent.text') AS wording, NULL AS reviewed_form, 'website' AS origin
  FROM signals s
  JOIN signal_sources source ON source.id=s.source_id AND source.type='${websiteEnquirySource}'
  JOIN signal_links person ON person.signal_id=s.id AND person.record_type='contact'
  WHERE s.type='form.submitted' AND s.confidence='observed' AND s.linking_basis='${websiteEnquiryBasis}'
    AND source.enabled=1 AND source.removed_at IS NULL AND source.secret_ciphertext IS NOT NULL
    AND ${websiteReplySql}`;

/** The contact's newest marketing entry: 1 agreed, 0 withdrawn, null when nobody recorded one. */
const marketingAgreed = (contact:string) => `(SELECT ledger.action='marketing.consent-recorded' FROM audit_entries ledger WHERE ledger.entity_type='contact' AND ledger.entity_id=${contact}
      AND ledger.action IN('marketing.consent-recorded','marketing.consent-withdrawn') ORDER BY ledger.occurred_at DESC,ledger.rowid DESC LIMIT 1)`;

export const marketingWithdrawnSql = (contact:string) => `COALESCE(${marketingAgreed(contact)}=0,0)`;

/** This contact asked through a form and has no current agreement to marketing. The question permits its own answer
 * and nothing an agent starts, whichever deal or research it cites. */
export const questionOnlySql = (contact:string) => `(EXISTS(SELECT 1 FROM signal_links asking JOIN signals asked ON asked.id=asking.signal_id
    WHERE asking.record_type='contact' AND asking.record_id=${contact} AND asked.type='form.submitted'
      AND (asked.linking_basis='${websiteEnquiryBasis}' OR substr(asked.source_id,1,5)='form:'))
  AND COALESCE(${marketingAgreed(contact)},EXISTS(SELECT 1 FROM consent_events ticked WHERE ticked.contact_id=${contact}))=0)`;

/** Nothing an agent starts may reach this contact. */
export const noMarketingSql = (contact:string) => `(${marketingWithdrawnSql(contact)} OR ${questionOnlySql(contact)})`;

/** Permits the one direct answer. */
export const enquiryAnswerSql = `${askedInquirySql} UNION ALL ${websiteInquirySql}`;
export const prospectInquirySql =`${liveInquirySql} UNION ALL ${websiteInquirySql}`;

const byEmail = (values:string) => `COALESCE(NULLIF(lower(trim(json_extract(${values},'$.preferred_channel'))),''),'email')='email'`;
/** Whether what signal s says permits an answer by email to contact c, and the facts that explain a no. */
export const formFacts = (contact:string,wording:string) => `EXISTS(SELECT 1 FROM (${enquiryAnswerSql}) inquiry
    WHERE inquiry.id=s.id AND inquiry.contact_id=${contact} AND inquiry.wording=${wording} AND ${byEmail('inquiry.values_json')}) AS permits,
  EXISTS(SELECT 1 FROM marketing_form_submissions m WHERE m.signal_id=s.id AND ${answersStoppedSql('m')}) AS answers_stopped,
  COALESCE(json_extract(s.payload_json,'$.contactBasis.kind')='inquiry' AND json_extract(s.payload_json,'$.contactBasis.accepted')=1,0) AS asked_for_reply,
  ${byEmail("json_extract(s.payload_json,'$.values')")} AS by_email`;
export interface FormFacts {permits:number;answers_stopped:number;asked_for_reply:number;by_email:number}

/** Why an enquiry through Orbit's own form permits no email answer, or null. A page that changed or went is no reason. */
export function formBlocked(row:FormFacts){
 if(row.permits)return null;
 if(row.answers_stopped)return 'Answers to this page were stopped when it was taken down. A person reads the enquiry and decides how to respond.';
 if(!row.asked_for_reply)return 'Orbit has no record that the words this person saw on the form asked for a reply, so they permit no answer from you. A person decides how to respond.';
 if(!row.by_email)return 'This person asked to be reached another way than by email. A person decides how to respond.';
 return 'What Orbit kept of this enquiry does not match the person or the page it came through. A person checks it and decides how to respond.';
}
export {inquiryDisclosure};
