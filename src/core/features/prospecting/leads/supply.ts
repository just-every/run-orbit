import {customerSignalSql} from '../../signals/test-events';
import {leadSupplySourceId} from '../../ingestion/source-authority';

/** The signal each added lead carries on the native lead-supply source. */
export const leadSignalType = `${leadSupplySourceId}:added`;

const sent = "('accepted','delivered','bounced')";
const freshClaim = (anchor:string, dimension:string, value:string) => `EXISTS(SELECT 1 FROM prospect_evidence_claims c
  WHERE c.${anchor}=l.${anchor} AND c.dimension='${dimension}' AND c.value='${value}' AND c.invalidated_at IS NULL AND c.expires_at>?)`;

/** Supply numbers per lead source, over leads added in [from, to).
 * Bindings: tenant, workspace, optional qualification stage, source id, signal type, from, from, to, to, then the as-of time four times. */
export const supplySql = `WITH scope(tenant_id,workspace_id,stage_id) AS (VALUES (?,?,?)),
lead_rows AS (
  SELECT s.id,COALESCE(json_extract(s.payload_json,'$.source.name'),'(unnamed)') AS source,s.received_at,
    (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='company') AS company_id,
    (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='contact') AS contact_id,
    (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='opportunity') AS opportunity_id
  FROM signals s WHERE s.source_id=? AND s.type=?
    AND (? IS NULL OR s.received_at>=?) AND (? IS NULL OR s.received_at<?)
),
-- The original links survive a changed shortlist. Multiple replies and stage
-- movements must still leave exactly one row per intake signal.
conversations AS (
  SELECT l.*,
    (SELECT min(r.received_at) FROM signal_links person
      JOIN signals r ON r.id=person.signal_id
      JOIN signal_links deal ON deal.signal_id=r.id AND deal.record_type='opportunity' AND deal.record_id=l.opportunity_id
      WHERE person.record_type='contact' AND person.record_id=l.contact_id AND r.type='email.replied'
        AND r.received_at>=l.received_at AND ${customerSignalSql('r')}) AS first_reply
  FROM lead_rows l
  JOIN graph_records company ON company.kind='company' AND company.id=l.company_id
  JOIN scope USING(tenant_id,workspace_id)
),
lead_state AS (
  SELECT l.source,op.lifecycle,ct.id IS NOT NULL AS with_person,
    COALESCE(ct.contactability='do_not_contact',0) AS suppressed,
    (EXISTS(SELECT 1 FROM outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})
      OR EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})) AS contacted,
    l.first_reply IS NOT NULL AS replied,
    EXISTS(SELECT 1 FROM timeline_entry_records link JOIN timeline_entries t ON t.id=link.timeline_entry_id
      WHERE link.record_type='opportunity' AND link.record_id=l.opportunity_id
        AND t.kind='stage.changed' AND t.occurred_at>=l.first_reply
        AND CASE WHEN scope.stage_id IS NULL THEN lower(trim(json_extract(t.payload_json,'$.currentStageName')))='qualified'
          ELSE json_extract(t.payload_json,'$.current')=scope.stage_id END) AS qualified,
    COALESCE(ct.contactability='contactable' AND length(trim(COALESCE(ct.email,'')))>0
      AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop WHERE stop.contact_id=l.contact_id)
      AND EXISTS(SELECT 1 FROM prospect_candidates p WHERE p.company_id=l.company_id AND p.contact_id=l.contact_id AND p.opportunity_id IS NOT NULL)
      AND ${freshClaim('contact_id','email_eligibility','supports')}
      AND NOT ${freshClaim('contact_id','email_eligibility','raises_concern')}
      AND ${freshClaim('company_id','fit','fit')}
      AND NOT ${freshClaim('company_id','fit','not_fit')},0) AS eligible
  FROM conversations l CROSS JOIN scope LEFT JOIN contacts ct ON ct.id=l.contact_id
  -- Keep leads without a live supplied deal in the intake counts only.
  LEFT JOIN graph_records g ON g.kind='opportunity' AND g.id=l.opportunity_id
    AND g.tenant_id=scope.tenant_id AND g.workspace_id=scope.workspace_id AND g.retired_into_id IS NULL
  LEFT JOIN opportunities op ON op.id=g.id
)
SELECT source,count(*) AS added,sum(with_person) AS withPerson,
  sum(eligible AND NOT suppressed AND NOT contacted AND NOT replied) AS eligible,
  sum(suppressed) AS suppressed,sum(contacted) AS contacted,sum(replied) AS replied,sum(qualified) AS qualified,
  count(*) FILTER (WHERE lifecycle='won') AS won,
  count(*) FILTER (WHERE lifecycle='lost') AS lost,
  count(*) FILTER (WHERE lifecycle='open') AS open
FROM lead_state GROUP BY source ORDER BY added DESC,source`;

export interface SupplyRow {source:string;added:number;withPerson:number;eligible:number;suppressed:number;contacted:number;replied:number;qualified:number;won:number;lost:number;open:number}

export const supplyMeaning = {
  added:'Leads brought in from the source in the window (by when they were added).',
  withPerson:'Of those, leads with a named person.',
  eligible:'Ready for a first email now: contactable person with an address, selected with an open deal, a current fit claim and a current email-eligibility claim that supports contact, no conflicting claim, not yet contacted.',
  suppressed:'The person is now do-not-contact (stop, unsubscribe or bounce). Addresses already suppressed at intake are refused and not stored, so they appear only in the intake answer.',
  contacted:'The mail provider accepted at least one email to the person.',
  replied:'A customer reply arrived for this person on the supplied deal after intake. Each lead counts once.',
  won:'Leads whose supplied opportunity is currently won. A win does not establish payment or revenue.',
  lost:'Leads whose supplied opportunity is currently lost.',
  open:'Leads whose supplied opportunity is currently open, including reopened deals.',
  qualified:'A replied lead whose deal then entered Qualified, or the stage selected by qualifiedStageId. Later moves do not remove or repeat the outcome.',
};

export function supplyTotals(rows:SupplyRow[]) {
  const keys = ['added','withPerson','eligible','suppressed','contacted','replied','qualified','won','lost','open'] as const;
  return Object.fromEntries(keys.map(key=>[key,rows.reduce((sum,row)=>sum+Number(row[key]??0),0)])) as Record<typeof keys[number],number>;
}
