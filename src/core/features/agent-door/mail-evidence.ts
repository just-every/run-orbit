import {mailRows} from '../workbench/opportunity-mail';
import {utc,visibleRecords} from './evidence-cutoff';

// Filter before LIMIT, and before grouping receipts. An occurrence, an
// updated message or a later duplicate must never move the observation.
export function historicalMailSql(projection:'metadata'|'message') {
  const text = projection==='metadata' ? '' : `,
    CASE WHEN c.contactability='contactable' THEN m.subject END AS subject,
    CASE WHEN c.contactability='contactable' THEN m.body END AS body`;
  return `WITH ${visibleRecords('?7','?8')},
  page AS (
    SELECT m.id,m.opportunity_id,m.contact_id,m.draft_id,m.revision,m.operator_id,m.store,
      m.origin_type,m.origin_id,m.history_opportunity_id,m.created_at,m.approved_at,
      c.contactability AS contactabilityNow${text}
    FROM (${mailRows(projection,'approval')}) m
    JOIN visible_contacts c ON c.id=m.contact_id
    WHERE (?3 IS NULL OR m.id=?3) AND m.id>?4
      AND ${utc('m.created_at')}<=?6 AND ${utc('m.approved_at')}<=?6
      AND EXISTS (SELECT 1 FROM visible v WHERE v.kind='opportunity' AND v.id=m.opportunity_id)
      AND (m.origin_id IS NULL OR EXISTS (SELECT 1 FROM visible v WHERE v.kind=m.origin_type AND v.id=m.origin_id))
      AND (m.history_opportunity_id IS NULL OR EXISTS (
        SELECT 1 FROM visible v WHERE v.kind='opportunity' AND v.id=m.history_opportunity_id))
    ORDER BY m.id LIMIT ?5
  ), receipts AS (
    SELECT p.id AS message,t.kind,count(*) AS matches,
      CASE WHEN count(*)=1 THEN t.id END AS entry_id,
      CASE WHEN count(*)=1 THEN t.source END AS source,
      CASE WHEN count(*)=1 THEN ${utc('t.occurred_at')} END AS occurred_at,
      CASE WHEN count(*)=1 THEN t.recorded_at END AS recorded_at,
      CASE WHEN count(*)=1 THEN e.created_at END AS provider_recorded_at
    FROM timeline_entry_records link JOIN timeline_entries t ON t.id=link.timeline_entry_id
    JOIN page p ON p.id=CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.messageId') END
    JOIN timeline_entry_records recipient ON recipient.timeline_entry_id=t.id
      AND recipient.record_type='contact' AND recipient.record_id=p.contact_id
    LEFT JOIN mail_provider_events e ON t.source='sendgrid'
      AND e.id=CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.providerEventId') END
    WHERE link.record_type='opportunity' AND link.record_id=?1
      AND ${utc('t.recorded_at')} BETWEEN max(${utc('p.created_at')},${utc('p.approved_at')}) AND ?6
      AND ((t.source IN ('workbench','outreach') AND t.kind IN
        ('message.accepted','message.failed','message.reconciling','message.delivery-unknown'))
        OR (t.kind IN ('provider.delivered','provider.bounce','provider.dropped') AND ${utc('e.created_at')}<=?6))
      AND NOT EXISTS (SELECT 1 FROM timeline_entry_records other WHERE other.timeline_entry_id=t.id AND (
        (other.record_type='contact' AND other.record_id<>p.contact_id)
        OR (other.record_type='opportunity' AND other.record_id<>p.opportunity_id AND other.record_id IS NOT p.history_opportunity_id)
        OR NOT EXISTS (SELECT 1 FROM visible v WHERE v.kind=other.record_type AND v.id=other.record_id)))
    GROUP BY p.id,t.kind
  )
  SELECT p.*, (SELECT json_group_array(json_object('kind',kind,'matches',matches,'entry_id',entry_id,'source',source,
      'occurred_at',occurred_at,'recorded_at',recorded_at,'provider_recorded_at',provider_recorded_at) ORDER BY kind)
    FROM receipts WHERE message=p.id) AS receipts
  FROM page p ORDER BY p.id`;
}

interface Receipt {kind:string; recorded_at:string|null}

export function mailEvidence(row:{id:string;receipts:string}) {
  const receipts:Receipt[] = JSON.parse(row.receipts);
  const recorded = (kind:string) => receipts.find(r=>r.kind===kind)?.recorded_at ?? null;
  const delivered = receipts.some(r=>r.kind==='provider.delivered');
  const failed = receipts.some(r=>r.kind==='provider.bounce' || r.kind==='provider.dropped');
  const delivery = delivered && failed ? 'conflicting' : recorded('provider.delivered') ? 'reported'
    : recorded('provider.bounce') || recorded('provider.dropped') ? 'failed' : 'unknown';
  return {...row,receipts,acceptedAt:recorded('message.accepted'),delivery};
}
