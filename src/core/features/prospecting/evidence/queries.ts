import {customerSignalSql} from '../../signals/test-events';
import type {EvidenceAnchor, ProspectDimension, StaleReason} from './model';

export interface CandidateRow {
  company_id:string;
  contact_id:string|null;
  opportunity_id:string|null;
  revision:number;
  created_at:string;
  updated_at:string;
  company_name:string;
  company_version:string;
  company_owner_id:string|null;
  live_contact_id:string|null;
  contact_name:string|null;
  job_title:string|null;
  contact_version:string|null;
  contactability:'contactable'|'do_not_contact'|null;
  has_email:number;
  live_opportunity_id:string|null;
  opportunity_title:string|null;
  opportunity_version:string|null;
  lifecycle:'open'|'won'|'lost'|null;
  opportunity_owner_id:string|null;
}

export interface NativeSignal {
  id:string;
  type:string;
  subject:string|null;
  sourceId:string;
  sourceEventId:string;
  sourceName:string;
  occurredAt:string;
  receivedAt:string;
  confidence:'observed'|'inferred';
  link:EvidenceAnchor;
}

export interface ClaimRow {
  id:string;
  company_id:string;
  contact_id:string|null;
  opportunity_id:string|null;
  dimension:ProspectDimension;
  value:string;
  note:string|null;
  basis:'observed'|'inferred';
  signal_id:string|null;
  source_url:string|null;
  source_version:string|null;
  observed_at:string;
  expires_at:string;
  recorded_at:string;
  recorded_by:string|null;
  invalidated_at:string|null;
  stale_reason:StaleReason|null;
}

/** The original CRM tables and the active graph entry must agree before a
 * selection contributes evidence. Use the native contact-company relationships. */
export function evidenceContext(selectionSql:string) {
  return `WITH scope(tenant_id,workspace_id) AS (VALUES (?,?)),
  selected AS (${selectionSql}),
  live_graph AS (
    SELECT g.* FROM graph_records g JOIN scope USING(tenant_id,workspace_id)
    WHERE g.retired_into_id IS NULL
  ),
  current_records AS (
    SELECT p.*,co.name AS company_name,json_array(cg.revision) AS company_version,company_owner.id AS company_owner_id,
      ct.id AS live_contact_id,ct.name AS contact_name,ct.job_title,
      CASE WHEN ct.id IS NOT NULL THEN json_array(tg.revision,rel.updated_at) END AS contact_version,
      ct.contactability,COALESCE(length(trim(ct.email))>0,0) AS has_email,
      op.id AS live_opportunity_id,op.title AS opportunity_title,
      CASE WHEN op.id IS NOT NULL THEN json_array(og.revision) END AS opportunity_version,
      op.lifecycle,deal_owner.id AS opportunity_owner_id
    FROM selected p
    JOIN companies co ON co.id=p.company_id
    JOIN live_graph cg ON cg.kind='company' AND cg.id=co.id
    LEFT JOIN live_graph og ON og.kind='opportunity' AND og.id=p.opportunity_id
    LEFT JOIN opportunities op ON op.id=og.id AND op.company_id=co.id
    LEFT JOIN live_graph tg ON tg.kind='contact' AND tg.id=p.contact_id
    LEFT JOIN contact_company_relationships rel ON rel.contact_id=tg.id AND rel.company_id=co.id
    LEFT JOIN contacts ct ON ct.id=tg.id AND (ct.company_id=co.id OR rel.contact_id IS NOT NULL)
      AND (p.opportunity_id IS NULL OR EXISTS(
        SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=op.id AND oc.contact_id=ct.id
      ))
    LEFT JOIN record_ownership co_owner ON co_owner.record_type='company' AND co_owner.record_id=co.id
    LEFT JOIN operators company_owner ON company_owner.id=co_owner.owner_id AND company_owner.status='active'
    LEFT JOIN operators deal_owner ON deal_owner.id=op.owner_id AND deal_owner.status='active'
  )`;
}

export const oneCandidate = evidenceContext('SELECT * FROM prospect_candidates WHERE company_id=?');

export const activeSignals = `, native_signals AS (
  SELECT s.id,s.type,s.subject,s.source_id AS sourceId,s.source_event_id AS sourceEventId,
    src.name AS sourceName,s.occurred_at AS occurredAt,s.received_at AS receivedAt,s.confidence,
    l.record_type AS link,
    json_array(s.source_id,s.type,s.confidence,s.payload_hash,s.occurred_at,s.received_at,src.updated_at,l.linked_at,l.linking_basis) AS version
  FROM current_records r
  JOIN signal_links l ON
    (l.record_type='company' AND l.record_id=r.company_id)
    OR (l.record_type='contact' AND l.record_id=r.live_contact_id)
    OR (l.record_type='opportunity' AND l.record_id=r.live_opportunity_id)
  JOIN signals s ON s.id=l.signal_id
  JOIN signal_sources src ON src.id=s.source_id
  WHERE src.enabled=1 AND src.removed_at IS NULL AND ${customerSignalSql()}
)`;

export function targetQuery(anchor:EvidenceAnchor) {
  const nativeVersion = {
    company:'r.company_version',contact:'r.contact_version',opportunity:'r.opportunity_version'
  }[anchor];
  return `SELECT r.revision,${nativeVersion} AS record_version,r.live_contact_id,r.live_opportunity_id,
    ns.version AS signal_version,ns.occurredAt,ns.confidence
  FROM current_records r
  LEFT JOIN native_signals ns ON ns.id=? AND ns.link=?`;
}

export const claimStates = `, claim_states AS (
  SELECT c.*,CASE
    WHEN c.invalidation IS NOT NULL THEN c.invalidation
    WHEN c.expires_at<=? THEN 'expired'
    WHEN (c.contact_id IS NOT NULL AND c.contact_id IS NOT r.live_contact_id)
      OR (c.opportunity_id IS NOT NULL AND c.opportunity_id IS NOT r.live_opportunity_id)
      THEN 'selection_changed'
    WHEN c.record_version IS NOT CASE
      WHEN c.contact_id IS NOT NULL THEN r.contact_version
      WHEN c.opportunity_id IS NOT NULL THEN r.opportunity_version
      ELSE r.company_version END THEN 'record_changed'
    WHEN c.signal_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM native_signals ns WHERE ns.id=c.signal_id AND ns.version=c.signal_version
      AND ns.link=CASE WHEN c.contact_id IS NOT NULL THEN 'contact'
        WHEN c.opportunity_id IS NOT NULL THEN 'opportunity' ELSE 'company' END
    ) THEN 'source_changed'
  END AS stale_reason
  FROM current_records r JOIN prospect_evidence_claims c ON c.company_id=r.company_id
)`;

export const draftReferences = `SELECT pending.id,revision,isStale,store FROM (
    SELECT d.id,d.revision,d.is_stale AS isStale,'opportunity' AS store,d.updated_at
    FROM current_records r JOIN drafts d ON d.opportunity_id=r.live_opportunity_id
      AND d.recipient_contact_id=r.live_contact_id
    WHERE r.lifecycle='open' AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.draft_id=d.id AND m.revision=d.revision)
    UNION ALL
    SELECT d.id,d.revision,d.is_stale AS isStale,'record' AS store,d.updated_at
    FROM current_records r JOIN record_mail_drafts d ON d.recipient_contact_id=r.live_contact_id
    JOIN record_mail_context x ON x.draft_id=d.id AND x.history_opportunity_id IS NULL
    WHERE NOT EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.draft_id=d.id AND m.revision=d.revision)
      AND ((r.lifecycle='open' AND d.opportunity_id=r.live_opportunity_id) OR (
        d.opportunity_id IS NULL AND r.opportunity_id IS NULL
        AND ((x.origin_type='company' AND x.origin_id=r.company_id)
          OR (x.origin_type='contact' AND x.origin_id=r.live_contact_id))
      ))
  ) pending
  WHERE NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand'
    AND json_extract(h.payload_json,'$.draftId')=pending.id)
  ORDER BY updated_at DESC,pending.id DESC LIMIT 20`;
