import {evidenceLimit,outreach,visibility,visibleLinks} from '../../forms/enquiry-evidence';
import {replyHistory} from '../../forms/enquiry-history';
import {customerSignalSql} from '../../signals/test-events';
import {leadSupplySourceId} from '../../ingestion/source-authority';
import {leadSignalType} from './supply';

// As in ordinary supply, scope by the original company and intake receipt,
// never by today's selected prospect. Reject redirected keyed deliveries.
const intake = `
receipts AS (
  SELECT s.id,s.received_at,CAST(coalesce(json_extract(s.payload_json,'$.source.name'),'(unnamed)') AS TEXT) AS source,
    json_extract(s.payload_json,'$.delivery') AS original,
    max(l.record_id) FILTER (WHERE l.record_type='company') AS company_id,
    count(*) FILTER (WHERE l.record_type='contact') AS people,
    max(l.record_id) FILTER (WHERE l.record_type='contact') AS person,
    count(*) FILTER (WHERE l.record_type='opportunity') AS deals,
    max(l.record_id) FILTER (WHERE l.record_type='opportunity') AS deal
  FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.linked_at<=?6
  WHERE s.source_id=?3 AND s.type=?7 AND s.confidence='observed' AND ${customerSignalSql()}
    AND s.received_at>=?4 AND s.received_at<?5 AND s.created_at<=?6 AND ${visibleLinks('s.id')}
  GROUP BY s.id HAVING count(*) FILTER (WHERE l.record_type='company')=1
    OR (count(*) FILTER (WHERE l.record_type='company')=0 AND json_extract(s.payload_json,'$.withoutCompany')=1)
),
intake AS (
  SELECT r.*,c.id AS contact_id,
    CASE WHEN people>1 THEN 'ambiguous_contact'
      WHEN r.company_id IS NULL THEN 'missing_relationship'
      WHEN people=0 OR c.id IS NULL THEN 'missing_contact'
      WHEN c.contactability='do_not_contact' THEN 'suppressed'
      WHEN deals>1 THEN 'ambiguous_opportunity'
      WHEN deals=0 THEN 'no_opportunity'
      WHEN original IS NOT NULL AND (json_extract(original,'$.companyId') IS NOT r.company_id
        OR json_extract(original,'$.contactId') IS NOT r.person
        OR json_extract(original,'$.opportunityId') IS NOT r.deal) THEN 'changed_link'
      WHEN op.id IS NULL OR oc.contact_id IS NULL THEN 'missing_relationship'
      ELSE 'linked' END AS link
  FROM receipts r
  JOIN graph_records owner ON owner.kind=IIF(r.company_id IS NULL,'contact','company') AND owner.id=COALESCE(r.company_id,r.person)
    AND owner.tenant_id=?1 AND owner.workspace_id=?2
  LEFT JOIN graph_records person ON person.kind='contact' AND person.id=r.person
  LEFT JOIN contacts c ON c.id=person.id AND (c.company_id=r.company_id OR EXISTS (
    SELECT 1 FROM contact_company_relationships rel WHERE rel.contact_id=c.id AND rel.company_id=r.company_id))
  LEFT JOIN graph_records g ON g.kind='opportunity' AND g.id=r.deal
  LEFT JOIN opportunities op ON op.id=g.id AND op.company_id=r.company_id
  LEFT JOIN opportunity_contacts oc ON oc.opportunity_id=op.id AND oc.contact_id=c.id
  LIMIT ${evidenceLimit+1}
),
pairs AS (
  SELECT contact_id,deal,company_id,min(received_at) AS start FROM intake
  WHERE link='linked' GROUP BY contact_id,deal,company_id
)`;

const historyFilter = `AND NOT EXISTS (
  SELECT 1 FROM timeline_entry_records other WHERE other.timeline_entry_id=t.id
    AND ((other.record_type='contact' AND other.record_id<>p.contact_id)
      OR (other.record_type='opportunity' AND other.record_id<>p.deal)
      OR (other.record_type='company' AND other.record_id<>p.company_id))
)`;
const replyFilter = `${visibleLinks('s.id')} AND NOT EXISTS (
  SELECT 1 FROM signal_links other WHERE other.signal_id=s.id AND other.record_type='company'
    AND other.record_id<>p.company_id AND other.linked_at<=?6
)`;

const evidence = `WITH ${visibility},${intake},${outreach(historyFilter)},${replyHistory(evidenceLimit,replyFilter)}`;

// Classify the entire bounded evidence set, independent of detail paging.
// Counting needs no provider identifiers or correspondence in the result.
export const reachMeasureSql = `${evidence}
SELECT count(*) AS records FROM (
  SELECT 1 FROM intake UNION ALL SELECT 1 FROM mail UNION ALL SELECT 1 FROM replies LIMIT ${evidenceLimit+1}
)`;

export const reachEvidenceSql = `${evidence}
SELECT 'lead' AS kind,json_object(
  'leadId',id,'source',source,'addedAt',received_at,'companyId',company_id,'link',link,
  'contactId',CASE WHEN people=1 AND link NOT IN ('changed_link','suppressed') THEN contact_id END,
  'opportunityId',CASE WHEN link='linked' THEN deal END) AS data FROM intake
UNION ALL
SELECT 'mail',json_object('contact_id',m.contact_id,'opportunityId',m.deal,'messageId',m.id,'draftId',m.draft_id,
  'revision',m.revision,'store',m.store,'approvedAt',m.approved_at,'acceptedAt',m.accepted,
  'acceptanceEntryId',m.acceptance_entry,'acceptanceOccurredAt',t.occurred_at,
  'deliveredAt',m.delivered,'deliveryEntryId',json_extract(m.delivery,'$[1]'),
  'deliveryOccurredAt',json_extract(m.delivery,'$[2]'),'failedAt',m.failed)
FROM mail m LEFT JOIN timeline_entries t ON t.id=m.acceptance_entry
UNION ALL
SELECT 'reply',json_object('contact_id',r.contact_id,'opportunityId',r.deal,'signalId',r.id,
  'receivedAt',r.received_at,'occurredAt',r.occurred_at,'receiptRecordedAt',r.receipt_recorded_at,
  'contactLinkedAt',r.contact_linked_at,'opportunityLinkedAt',r.opportunity_linked_at,
  'testimony',r.testimony,'links',r.links,'eventId',r.event_id,'receipt',r.receipt,
  'matches',r.matches,'messageId',r.message)
FROM replies r
LIMIT ${evidenceLimit+1}`;

export function reachBindings(from:string,to:string,asOf:string) {
  return [leadSupplySourceId,from,to,asOf,leadSignalType];
}
