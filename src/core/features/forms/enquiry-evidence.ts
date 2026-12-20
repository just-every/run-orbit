import {utc,visibleRecords} from '../agent-door/evidence-cutoff';
import {enquiryHistory,visibleSignal} from './enquiry-history';
import {customerSignalSql} from '../signals/test-events';

// A window is read in one fenced D1 snapshot. Never report a truncated
// denominator or infer visibility from the number of discarded records.
export const evidenceLimit = 5000;

// Exclude entire receipts before grouping, even when just one of several
// links is restricted. Otherwise a hidden link could change a visible count
// or turn an ambiguous enquiry into an apparently exact match.
export const visibility = `
restricted AS (
  SELECT kind,id FROM graph_records
  WHERE tenant_id<>?1 OR workspace_id<>?2 OR visibility<>'workspace' OR retired_into_id IS NOT NULL
),
excluded AS (
  SELECT kind,id FROM restricted
  UNION ALL SELECT 'contact',c.id FROM contacts c JOIN restricted g ON g.kind='company' AND g.id=c.company_id
  UNION ALL SELECT 'opportunity',o.id FROM opportunities o JOIN restricted g ON g.kind='company' AND g.id=o.company_id
  UNION ALL SELECT 'opportunity',oc.opportunity_id FROM opportunity_contacts oc
    JOIN restricted g ON g.kind='contact' AND g.id=oc.contact_id
)`;

export const visibleLinks = (signal:string) => `NOT EXISTS (
  SELECT 1 FROM signal_links l JOIN excluded g ON g.kind=l.record_type AND g.id=l.record_id
  WHERE l.signal_id=${signal}
)`;

// Read the exact operation and its historical form revision, including
// withdrawn pages. A returning person may have zero or many deals.
const submissions = `
receipts AS (
  SELECT m.id,m.operation_id,${utc('m.created_at')} AS created_at,m.review_required,m.contact_id,s.id AS signal_id,
    p.form_revision,p.state AS publication_state,
    CASE WHEN f.id IS NOT NULL THEN coalesce(json_extract(f.body_json,'$.form.createOpportunity'),1) END AS creates_deal,
    CASE WHEN json_extract(s.payload_json,'$.contactBasis.formRevision')=p.form_revision
      AND json_extract(s.payload_json,'$.contactBasis.artifactHash')=p.artifact_hash
      THEN json_extract(s.payload_json,'$.contactBasis.accepted')
      WHEN s.id IS NOT NULL AND EXISTS (SELECT 1 FROM consent_events e WHERE e.submission_id=m.id
        AND e.contact_id=m.contact_id AND e.form_revision=p.form_revision AND e.artifact_hash=p.artifact_hash) THEN 1
    END AS accepted_basis,
    count(*) FILTER (WHERE l.record_type='contact') AS people,
    max(l.record_id) FILTER (WHERE l.record_type='contact') AS person,
    count(*) FILTER (WHERE l.record_type='opportunity') AS deals,
    max(l.record_id) FILTER (WHERE l.record_type='opportunity') AS deal,
    max(l.linking_basis='Created from this enquiry') FILTER (WHERE l.record_type='opportunity') AS created_deal
  FROM marketing_form_submissions m
  LEFT JOIN publication_operations p ON p.id=m.operation_id AND p.form_id=m.form_id
  LEFT JOIN content_revisions f ON f.id=m.form_id AND f.revision=p.form_revision AND f.kind='form'
  LEFT JOIN signals s ON s.id=m.signal_id AND s.type='form.submitted' AND s.confidence='observed'
    AND s.source_id='form:'||m.form_id AND s.source_event_id=m.id AND s.payload_hash=m.payload_hash
    AND ${utc('s.received_at')}=${utc('m.created_at')} AND ${utc('s.created_at')}<=?6
    AND json_extract(s.payload_json,'$.operationId')=m.operation_id
    AND json_extract(s.payload_json,'$.formId')=m.form_id AND ${customerSignalSql()}
  LEFT JOIN signal_links l ON l.signal_id=s.id AND ${utc('l.linked_at')}<=?6 AND l.record_type IN ('contact','opportunity')
  WHERE m.form_id=?3 AND ${utc('m.created_at')}>=?4 AND ${utc('m.created_at')}<?5
    AND ${visibleSignal('m.signal_id')}
    AND (m.contact_id IS NULL OR EXISTS (SELECT 1 FROM visible_contacts c WHERE c.id=m.contact_id))
  GROUP BY m.id LIMIT ${evidenceLimit+1}
),
intake AS (
  SELECT r.*,c.contactability,
    CASE WHEN creates_deal IS NULL THEN 'missing_publication'
      WHEN signal_id IS NULL THEN 'missing_signal'
      WHEN EXISTS (SELECT 1 FROM signal_links uncertain WHERE uncertain.signal_id=r.signal_id
        AND uncertain.record_type IN ('contact','opportunity') AND ${utc('uncertain.linked_at')} IS NULL)
        THEN 'missing_relationship'
      WHEN people>1 THEN 'ambiguous_contact'
      WHEN people<>1 OR c.id IS NULL OR person<>r.contact_id THEN 'missing_contact'
      WHEN deals>1 THEN 'ambiguous_opportunity'
      WHEN deals=0 THEN 'no_opportunity'
      WHEN op.id IS NULL OR oc.contact_id IS NULL THEN 'missing_relationship'
      ELSE 'linked' END AS link
  FROM receipts r
  LEFT JOIN visible_contacts c ON c.id=r.contact_id
  LEFT JOIN visible op ON op.kind='opportunity' AND op.id=r.deal
  LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=op.id AND oc.contact_id=c.id AND ${utc('oc.created_at')}<=?6
),
pairs AS (
  SELECT contact_id,deal,min(created_at) AS start FROM intake WHERE link='linked' GROUP BY contact_id,deal
)`;

const outbound = (table:'outbound_messages'|'record_mail_outbound_messages') => `
  SELECT p.contact_id,p.deal,m.id,m.draft_id,m.revision,m.message_id,m.recipient_email,m.approved_at,
    '${table==='outbound_messages'?'opportunity':'record'}' AS store
  FROM pairs p JOIN ${table} m ON m.opportunity_id=p.deal AND m.contact_id=p.contact_id
  WHERE m.approved_at>=p.start AND m.approved_at<=?6`;

// updated_at and state can include later delivery changes. Use the recorded
// acceptance and provider events for this exact message, on the same deal.
// Both cohorts provide pairs(contact_id, deal, start) and bind the cutoff at ?6.
export const outreach = (historyFilter='') => `
outbound AS (${outbound('outbound_messages')} UNION ALL ${outbound('record_mail_outbound_messages')}),
history AS (
  SELECT p.deal,p.contact_id,json_extract(t.payload_json,'$.messageId') AS message,
    t.kind,t.recorded_at,t.occurred_at,t.id AS entry_id
  FROM pairs p
  JOIN timeline_entry_records l ON l.record_type='opportunity' AND l.record_id=p.deal
  JOIN timeline_entry_records recipient ON recipient.timeline_entry_id=l.timeline_entry_id
    AND recipient.record_type='contact' AND recipient.record_id=p.contact_id
  JOIN timeline_entries t ON t.id=l.timeline_entry_id
  WHERE t.recorded_at<=?6 ${historyFilter} AND (
    (t.kind='message.accepted' AND t.source IN ('workbench','outreach')) OR
    (t.kind IN ('provider.delivered','provider.bounce','provider.dropped') AND t.source='sendgrid'
      AND EXISTS (SELECT 1 FROM mail_provider_events e
        WHERE e.id=json_extract(t.payload_json,'$.providerEventId') AND e.created_at<=?6))
  )
),
mail AS (
  SELECT m.*,CASE WHEN count(*) FILTER (WHERE h.kind='message.accepted')=1
      THEN min(h.recorded_at) FILTER (WHERE h.kind='message.accepted') END AS accepted,
    CASE WHEN count(*) FILTER (WHERE h.kind='message.accepted')=1
      THEN min(h.entry_id) FILTER (WHERE h.kind='message.accepted') END AS acceptance_entry,
    min(h.recorded_at) FILTER (WHERE h.kind='provider.delivered') AS delivered,
    /* Canonical UTC timestamps sort first, then the stable entry ID breaks
       a tie. Keep the provider clock with the exact first recorded report. */
    min(json_array(h.recorded_at,h.entry_id,h.occurred_at)) FILTER (WHERE h.kind='provider.delivered') AS delivery,
    min(h.recorded_at) FILTER (WHERE h.kind IN ('provider.bounce','provider.dropped')) AS failed
  FROM outbound m LEFT JOIN history h ON h.deal=m.deal AND h.contact_id=m.contact_id
    AND h.message=m.id AND h.recorded_at>=m.approved_at
  GROUP BY m.id LIMIT ${evidenceLimit+1}
)`;

// A receipt alone also exists for unlinked mail. Require the observed human
// signal, its exact two links, sender, thread and original provider hash.
// Keep the inbound event ID internal for checking the hashed receipt ID.
export const replies = (replyFilter='') => `
replies AS (
  SELECT p.contact_id,p.deal,s.id,s.received_at,s.occurred_at,
    s.source_id LIKE 'operator:%' AS testimony,
    (SELECT count(*) FROM signal_links x WHERE x.signal_id=s.id
      AND x.record_type IN ('contact','opportunity') AND x.linked_at<=?6) AS links,
    CASE WHEN length(s.source_event_id)<=998 THEN s.source_event_id END AS event_id,
    e.id AS receipt,count(m.id) AS matches,min(m.id) AS message
  FROM pairs p
  JOIN signal_links person ON person.record_type='contact' AND person.record_id=p.contact_id AND person.linked_at<=?6
  JOIN signals s ON s.id=person.signal_id AND s.type='email.replied' AND ${customerSignalSql()}
    AND s.received_at>p.start AND s.received_at<=?6
  JOIN signal_links deal ON deal.signal_id=s.id AND deal.record_type='opportunity'
    AND deal.record_id=p.deal AND deal.linked_at<=?6
  LEFT JOIN mail_provider_events e ON s.source_id='sendgrid-replies' AND s.confidence='observed'
    AND e.payload_hash=s.payload_hash AND e.created_at<=?6 AND e.id LIKE 'reply:%'
    AND json_extract(s.payload_json,'$.data.replyClassification')='human'
    AND json_extract(s.payload_json,'$.data.messageId')=s.source_event_id
  LEFT JOIN mail m ON m.contact_id=p.contact_id AND m.deal=p.deal AND m.accepted<s.received_at
    AND lower(trim(m.recipient_email))=lower(trim(json_extract(s.payload_json,'$.email')))
    AND m.message_id LIKE '<%>' AND instr(json_extract(s.payload_json,'$.data.references'),m.message_id)>0
  WHERE ${visibleLinks('s.id')} ${replyFilter}
  GROUP BY p.contact_id,p.deal,s.id,e.id LIMIT ${evidenceLimit+1}
)`;

export const conversationRows = `UNION ALL
SELECT 'mail',json_object('contact_id',contact_id,'opportunityId',deal,'messageId',id,'draftId',draft_id,
  'revision',revision,'store',store,'approvedAt',approved_at,'acceptedAt',accepted,'acceptanceEntryId',acceptance_entry,
  'deliveredAt',delivered,'deliveryEntryId',json_extract(delivery,'$[1]'),
  'deliveryOccurredAt',json_extract(delivery,'$[2]'),'failedAt',failed) FROM mail
UNION ALL
SELECT 'reply',json_object('contact_id',contact_id,'opportunityId',deal,'signalId',id,'receivedAt',received_at,
  'occurredAt',occurred_at,'testimony',testimony,'links',links,'eventId',event_id,'receipt',receipt,
  'matches',matches,'messageId',message) FROM replies
LIMIT ${evidenceLimit+1}`;

export const enquiryEvidenceSql = `WITH ${visibleRecords('?1','?2')},${submissions},${enquiryHistory(evidenceLimit)}
SELECT 'submission' AS kind,json_object(
  'id',id,'operation_id',operation_id,'created_at',created_at,'review_required',review_required,
  'signal_id',signal_id,'contact_id',contact_id,'link',link,'opportunityId',CASE WHEN link='linked' THEN deal END,
  'formRevision',form_revision,'publicationStateNow',publication_state,'createOpportunity',creates_deal,
  'createdOpportunity',CASE WHEN link='linked' THEN created_deal END,
  'basisAccepted',accepted_basis,'contactabilityNow',contactability) AS data FROM intake
${conversationRows}`;
