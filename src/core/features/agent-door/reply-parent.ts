import {safeMessageId} from './conversation-history';
import {utc} from './evidence-cutoff';
import {settlementCopy} from './mail-evidence';

// Intake combines References and In-Reply-To. Repetition across either
// header adds no evidence. Never interpret arbitrary fragments as IDs.
export function referenceIds(event:string|null,raw:unknown) {
  if (!event || !safeMessageId(event) || typeof raw!=='string') return [];
  const ids = [...new Set(raw.trim().split(/\s+/))];
  return ids.every(safeMessageId) && !ids.includes(event) ? ids : [];
}

function matches(record:boolean) {
  return `SELECT m.id,m.contact_id,m.opportunity_id,m.draft_id,m.revision,
      ${utc('m.approved_at')} AS approved_at,${utc('m.created_at')} AS created_at,
      '${record?'record':'opportunity'}' AS store
    FROM inbound i JOIN ${record?'record_mail_outbound_messages':'outbound_messages'} m
      ON m.opportunity_id=?5 AND m.contact_id=?8 AND lower(trim(m.recipient_email))=i.sender
      AND m.message_id IN (SELECT value FROM json_each(?9))
    ${record?`JOIN record_mail_context x ON x.draft_id=m.draft_id
    WHERE EXISTS (SELECT 1 FROM visible v WHERE v.kind=x.origin_type AND v.id=x.origin_id)
      AND (x.history_opportunity_id IS NULL OR EXISTS (
        SELECT 1 FROM visible v WHERE v.kind='opportunity' AND v.id=x.history_opportunity_id))` : ''}`;
}

// Reuse the sensitive read's receipt, link, participant and current access
// checks in the same statement. Only examine approvals on that exact pair.
// Count candidates before settlement so a lost receipt cannot break a tie.
export const parentSql = `,
  inbound AS MATERIALIZED (
    SELECT lower(trim(c.email)) AS sender,${utc('s.received_at')} AS received
    FROM reviewed r JOIN signals s ON s.id=r.id JOIN contacts c ON c.id=?8
    WHERE r.provider_recorded_at IS NOT NULL AND typeof(r.body)='text' AND trim(r.body)<>''
      AND EXISTS (SELECT 1 FROM observed WHERE record_type='contact' AND record_id=?8)
      AND trim(c.email)<>'' AND CASE WHEN json_valid(s.payload_json) THEN
        json_extract(s.payload_json,'$.type')='email.replied'
        AND json_extract(s.payload_json,'$.eventId')=?7
        AND json_extract(s.payload_json,'$.data.references')=?10
        AND lower(trim(json_extract(s.payload_json,'$.email')))=lower(trim(c.email)) END
  ), candidates AS MATERIALIZED (
    ${matches(false)} UNION ALL ${matches(true)}
  ), eligible AS (
    SELECT p.* FROM candidates p JOIN inbound i
    WHERE length(p.draft_id)>0 AND typeof(p.revision)='integer' AND p.revision>0
      AND max(p.created_at,p.approved_at)<=i.received
      AND NOT EXISTS (SELECT 1 FROM outbound_messages a JOIN record_mail_outbound_messages b ON a.id=b.id
        WHERE a.id=p.id AND ${utc('a.created_at')}<=?4 AND ${utc('b.created_at')}<=?4)
  ), acceptance AS (
    SELECT t.id,${utc('t.recorded_at')} AS recorded
    FROM eligible p JOIN timeline_entries t ON t.kind='message.accepted' AND t.source IN ('workbench','outreach')
      AND CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.messageId')=p.id
        AND CASE p.store WHEN 'record' THEN ${settlementCopy('record_mail_outbound_messages')}
          ELSE ${settlementCopy('outbound_messages')} END END
    WHERE (SELECT count(*) FROM eligible)=1
      AND ${utc('t.recorded_at')} BETWEEN max(p.created_at,p.approved_at) AND ?4
      AND NOT EXISTS (SELECT 1 FROM timeline_entry_records l WHERE l.timeline_entry_id=t.id
        AND NOT EXISTS (SELECT 1 FROM visible v WHERE v.kind=l.record_type AND v.id=l.record_id))
  )
  SELECT (SELECT count(*) FROM eligible) AS matches,
    CASE WHEN (SELECT count(*) FROM eligible)=1 AND json_array_length(?9)=1
      AND (SELECT count(*) FROM acceptance)=1 AND a.recorded<i.received
      THEN json_object('store',p.store,'message_id',p.id,'draft_id',p.draft_id,'revision',p.revision,
        'approved_at',p.approved_at,'accepted_at',a.recorded,'acceptance_entry_id',a.id) END AS exact
  FROM reviewed r LEFT JOIN inbound i LEFT JOIN eligible p LEFT JOIN acceptance a LIMIT 1`;

export interface ParentRow {matches:number;exact:string|null}

export function parentEvidence(row:ParentRow) {
  if (row.matches>1) return {status:'ambiguous',matches:row.matches};
  return row.exact ? {status:'exact',...JSON.parse(row.exact)} : {status:'unknown'};
}
