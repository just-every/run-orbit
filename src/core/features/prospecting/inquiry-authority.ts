import {currentAuthority} from '../forms/capture-authority';
import {inquiryDisclosure} from '../forms/contact-basis';
import {websiteEnquiryBasis,websiteEnquirySource} from '../ingestion/source-authority';

/** Native inquiry evidence. The form artifact recorded a request for a reply,
 * and the current Orbit submission still names the same recipient. */
const formInquirySql = `SELECT s.id, m.contact_id, m.values_json, s.payload_hash, a.expires_at,
    json_extract(s.payload_json,'$.contactBasis.wording') AS wording, f.body_json AS reviewed_form, 'form' AS origin
  FROM marketing_form_submissions m
  JOIN signals s ON s.id=m.signal_id AND s.source_event_id=m.id AND s.source_id='form:'||m.form_id
  JOIN signal_sources source ON source.id=s.source_id AND source.type='fixed_form'
  JOIN publication_operations p ON p.id=m.operation_id AND p.form_id=m.form_id
  JOIN publication_targets published ON published.operation_id=p.id
  JOIN content_entities current_form ON current_form.id=p.form_id AND current_form.revision=p.form_revision
  JOIN access_form_authorities a ON a.id=p.authority_id
  JOIN content_revisions f ON f.id=p.form_id AND f.revision=p.form_revision AND f.kind='form'
  WHERE s.type='form.submitted' AND s.confidence='observed' AND s.payload_hash=m.payload_hash
    AND source.enabled=1 AND source.removed_at IS NULL AND p.state='published' AND ${currentAuthority}
    -- A fresh capture window cannot renew a past visitor's contact authority.
    AND json_extract(s.payload_json,'$.contactBasis.occurredAt')>=p.published_at
    AND json_extract(s.payload_json,'$.contactBasis.kind')='inquiry'
    AND json_extract(s.payload_json,'$.contactBasis.accepted')=1
    AND json_extract(s.payload_json,'$.contactBasis.artifactHash')=p.artifact_hash
    AND json_extract(s.payload_json,'$.contactBasis.formRevision')=p.form_revision
    AND EXISTS(SELECT 1 FROM signal_links l WHERE l.signal_id=s.id AND l.record_type='contact' AND l.record_id=m.contact_id)`;

/** An enquiry from a source the owner marked as sending them. Its live source is the authority: switching it off,
 * unmarking or removing it withdraws every enquiry. The person's accepted words stay as sent, so no phone callback
 * (which needs Orbit's reviewed form) and no unanswered second touch follow from them. */
const websiteInquirySql = `SELECT s.id, person.record_id AS contact_id, json_object('email',json_extract(s.payload_json,'$.email')) AS values_json,
    s.payload_hash, NULL AS expires_at, json_extract(s.payload_json,'$.data.agreed.wording') AS wording, NULL AS reviewed_form, 'website' AS origin
  FROM signals s
  JOIN signal_sources source ON source.id=s.source_id AND source.type='${websiteEnquirySource}'
  JOIN signal_links person ON person.signal_id=s.id AND person.record_type='contact'
  WHERE s.type='form.submitted' AND s.confidence='observed' AND s.linking_basis='${websiteEnquiryBasis}'
    AND source.enabled=1 AND source.removed_at IS NULL AND source.secret_ciphertext IS NOT NULL
    AND json_extract(s.payload_json,'$.data.agreed.accepted')=1`;

export const prospectInquirySql = `${formInquirySql} UNION ALL ${websiteInquirySql}`;
export {inquiryDisclosure};
