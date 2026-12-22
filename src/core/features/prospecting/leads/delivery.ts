/** Match at most two native signals before checking their targets. A missing
 * deal must never turn an ambiguous delivery into a unique one. */
export const deliverySql = `WITH scope(tenant_id,workspace_id) AS (VALUES (?,?)),
matches AS (
  SELECT s.id AS leadId,s.received_at AS receivedAt,IIF(s.type LIKE '%:interest','existing','added') AS outcome,
    json_extract(s.payload_json,'$.fit') AS fit,
    json_extract(s.payload_json,'$.source') AS source,
    json_extract(s.payload_json,'$.delivery.key') AS deliveryKey,
    json_extract(s.payload_json,'$.delivery.companyId') AS companyId,
    json_extract(s.payload_json,'$.delivery.contactId') AS contactId,
    json_extract(s.payload_json,'$.delivery.opportunityId') AS opportunityId
  FROM signals s
  WHERE s.source_id=? AND s.type IN(?,?)
    AND json_extract(s.payload_json,'$.source.name')=?
    AND json_extract(s.payload_json,'$.delivery.key')=?
    AND EXISTS (
      SELECT 1 FROM signal_links l JOIN graph_records g ON g.kind=l.record_type AND g.id=l.record_id
      JOIN scope USING(tenant_id,workspace_id)
      WHERE l.signal_id=s.id AND l.record_type IN('company','contact')
    )
  LIMIT 2
),
-- Merging can redirect links. Never substitute a survivor or today's selection.
live_links AS (
  SELECT l.signal_id,l.record_type,l.record_id FROM matches m
  JOIN signal_links l ON l.signal_id=m.leadId
  JOIN graph_records g ON g.kind=l.record_type AND g.id=l.record_id
  JOIN scope USING(tenant_id,workspace_id)
  WHERE g.retired_into_id IS NULL
)
SELECT m.*,
  (m.companyId IS NULL OR EXISTS(SELECT 1 FROM live_links WHERE signal_id=m.leadId AND record_type='company' AND record_id=m.companyId))
  AND (m.contactId IS NULL OR EXISTS(SELECT 1 FROM live_links WHERE signal_id=m.leadId AND record_type='contact' AND record_id=m.contactId))
  AND (m.opportunityId IS NULL OR EXISTS(SELECT 1 FROM live_links WHERE signal_id=m.leadId AND record_type='opportunity' AND record_id=m.opportunityId))
  AS verified FROM matches m`;

export interface DeliveryRow {
  leadId:string;
  receivedAt:string;
  outcome:'added'|'existing';
  fit:string;
  source:string;
  deliveryKey:string;
  companyId:string|null;
  contactId:string|null;
  opportunityId:string|null;
  verified:number;
}

export function deliveryResult(rows:DeliveryRow[]) {
  if (rows.length>1) return {status:'ambiguous'};
  if (!rows[0]?.verified) return {status:'unavailable'};
  const {source,outcome,fit,leadId,receivedAt,deliveryKey,companyId,contactId,opportunityId} = rows[0];
  return {status:'found',outcome,source:JSON.parse(source),fit:JSON.parse(fit),leadId,receivedAt,deliveryKey,companyId,contactId,opportunityId};
}
