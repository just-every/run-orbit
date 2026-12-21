import {utc} from '../agent-door/evidence-cutoff';
import {customerSignalSql} from '../signals/test-events';

// A current restriction on any link hides the entire signal, including
// when the link was recorded after the observation cutoff.
export const visibleSignal = (signal:string) => `NOT EXISTS (
  SELECT 1 FROM signal_links l WHERE l.signal_id=${signal} AND NOT EXISTS (
    SELECT 1 FROM visible v WHERE v.kind=l.record_type AND v.id=l.record_id)
)`;

function candidates(store:'opportunity'|'record') {
  const record=store==='record';
  return `
    SELECT p.contact_id,p.deal,m.id,m.draft_id,m.revision,m.message_id,m.recipient_email,
      ${utc('m.created_at')} AS created_at,${utc('m.approved_at')} AS approved_at,
      '${store}' AS store,${record?'x.history_opportunity_id':'NULL'} AS history_deal
    FROM pairs p JOIN ${record?'record_mail_outbound_messages':'outbound_messages'} m
      ON m.opportunity_id=p.deal AND m.contact_id=p.contact_id
    ${record?'LEFT JOIN record_mail_context x ON x.draft_id=m.draft_id':''}
    WHERE ${utc('m.created_at')}<=?6 AND ${utc('m.approved_at')}<=?6
    ${record?`AND (x.origin_id IS NULL OR EXISTS (
      SELECT 1 FROM visible v WHERE v.kind=x.origin_type AND v.id=x.origin_id))
    AND (x.history_opportunity_id IS NULL OR EXISTS (
      SELECT 1 FROM visible v WHERE v.kind='opportunity' AND v.id=x.history_opportunity_id))`:''}`;
}

// Keep both stores back to the beginning of retained history. A candidate
// can rule out unique attribution even when it cannot earn outreach credit.
export const enquiryHistory = (limit:number) => `
outbound AS (
  ${candidates('opportunity')} UNION ALL ${candidates('record')} LIMIT ${limit+1}
),
history AS (
  SELECT m.id AS message,t.id AS entry_id,t.kind,${utc('t.recorded_at')} AS recorded_at,
    ${utc('t.occurred_at')} AS occurred_at
  FROM outbound m
  JOIN timeline_entry_records l ON l.record_type='opportunity' AND l.record_id=m.deal
  JOIN timeline_entries t ON t.id=l.timeline_entry_id
    AND CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.messageId') END=m.id
  JOIN timeline_entry_records person ON person.timeline_entry_id=t.id
    AND person.record_type='contact' AND person.record_id=m.contact_id
  WHERE ${utc('t.recorded_at')} BETWEEN max(m.created_at,m.approved_at) AND ?6
    AND ((t.kind='message.accepted' AND t.source IN ('workbench','outreach')) OR
      (t.kind IN ('provider.delivered','provider.bounce','provider.dropped') AND t.source='sendgrid'
        AND EXISTS (SELECT 1 FROM mail_provider_events e
          WHERE e.id=json_extract(t.payload_json,'$.providerEventId') AND ${utc('e.created_at')}<=?6)))
    AND NOT EXISTS (SELECT 1 FROM timeline_entry_records other WHERE other.timeline_entry_id=t.id AND (
      (other.record_type='contact' AND other.record_id<>m.contact_id)
      OR (other.record_type='opportunity' AND other.record_id<>m.deal AND other.record_id IS NOT m.history_deal)
      OR NOT EXISTS (SELECT 1 FROM visible v WHERE v.kind=other.record_type AND v.id=other.record_id)))
),
mail AS (
  SELECT m.*,
    CASE WHEN count(*) FILTER (WHERE h.kind='message.accepted')=1
      THEN min(h.recorded_at) FILTER (WHERE h.kind='message.accepted') END AS accepted,
    CASE WHEN count(*) FILTER (WHERE h.kind='message.accepted')=1
      THEN min(h.entry_id) FILTER (WHERE h.kind='message.accepted') END AS acceptance_entry,
    min(h.recorded_at) FILTER (WHERE h.kind='provider.delivered') AS delivered,
    min(json_array(h.recorded_at,h.entry_id,h.occurred_at)) FILTER (WHERE h.kind='provider.delivered') AS delivery,
    min(h.recorded_at) FILTER (WHERE h.kind IN ('provider.bounce','provider.dropped')) AS failed
  FROM outbound m LEFT JOIN history h ON h.message=m.id GROUP BY m.id
),
${replyHistory(limit,visibleSignal('s.id'))}`;

// Both comparisons count every retained reference for this pair and sender
// before applying the intake window to outreach. Only a sole candidate with
// acceptance recorded strictly before the reply can identify a message.
export const replyHistory = (limit:number,filter:string) => `
replies AS (
  SELECT p.contact_id,p.deal,s.id,${utc('s.received_at')} AS received_at,${utc('s.occurred_at')} AS occurred_at,
    s.source_id LIKE 'operator:%' AS testimony,
    (SELECT count(*) FROM signal_links x WHERE x.signal_id=s.id AND x.record_type IN ('contact','opportunity')
      AND (${utc('x.linked_at')} IS NULL OR ${utc('x.linked_at')}<=?6)) AS links,
    CASE WHEN length(s.source_event_id)<=998 THEN s.source_event_id END AS event_id,
    ${utc('person.linked_at')} AS contact_linked_at,${utc('deal.linked_at')} AS opportunity_linked_at,
    ${utc('e.created_at')} AS receipt_recorded_at,e.id AS receipt,count(m.id) AS matches,
    CASE WHEN count(m.id)=1 AND min(m.accepted)<${utc('s.received_at')} THEN min(m.id) END AS message
  FROM pairs p
  JOIN signal_links person ON person.record_type='contact' AND person.record_id=p.contact_id AND ${utc('person.linked_at')}<=?6
  JOIN signals s ON s.id=person.signal_id AND s.type='email.replied' AND ${customerSignalSql()}
    AND ${utc('s.received_at')}>p.start AND ${utc('s.received_at')}<=?6 AND ${utc('s.created_at')}<=?6
  JOIN signal_links deal ON deal.signal_id=s.id AND deal.record_type='opportunity'
    AND deal.record_id=p.deal AND ${utc('deal.linked_at')}<=?6
  LEFT JOIN mail_provider_events e ON s.source_id='sendgrid-replies' AND s.confidence='observed'
    AND e.payload_hash=s.payload_hash AND ${utc('e.created_at')}<=?6 AND e.id LIKE 'reply:%'
    AND json_extract(s.payload_json,'$.data.replyClassification')='human'
    AND json_extract(s.payload_json,'$.data.messageId')=s.source_event_id
  LEFT JOIN mail m ON m.contact_id=p.contact_id AND m.deal=p.deal
    AND max(m.created_at,m.approved_at)<=${utc('s.received_at')}
    AND json_type(s.payload_json,'$.data.references')='text'
    AND json_type(s.payload_json,'$.email')='text' AND trim(json_extract(s.payload_json,'$.email'))<>''
    AND lower(trim(m.recipient_email))=lower(trim(json_extract(s.payload_json,'$.email')))
    AND m.message_id LIKE '<%>' AND instr(json_extract(s.payload_json,'$.data.references'),m.message_id)>0
  WHERE ${filter}
  GROUP BY p.contact_id,p.deal,s.id,e.id LIMIT ${limit+1}
)`;
