import {customerSignalSql} from '../../signals/test-events';
import {leadSupplySourceId} from '../../ingestion/source-authority';

/** The signal each added lead carries on the native lead-supply source. */
export const leadSignalType = `${leadSupplySourceId}:added`;

const sent = "('accepted','delivered','bounced')";
const freshClaim = (anchor:string, dimension:string, value:string) => `EXISTS(SELECT 1 FROM prospect_evidence_claims c
  WHERE c.${anchor}=l.${anchor} AND c.dimension='${dimension}' AND c.value='${value}' AND c.invalidated_at IS NULL AND c.expires_at>?)`;

/** Supply numbers per lead source, over leads added in [from, to).
 * Bindings: tenant, workspace (scope), source id, signal type, from, from, to, to, then the as-of time four times. */
export const supplySql = `WITH scope(tenant_id,workspace_id) AS (VALUES (?,?)),
lead_rows AS (
  SELECT s.id,COALESCE(json_extract(s.payload_json,'$.source.name'),'(unnamed)') AS source,s.received_at,
    (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='company') AS company_id,
    (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='contact') AS contact_id
  FROM signals s WHERE s.source_id=? AND s.type=?
    AND (? IS NULL OR s.received_at>=?) AND (? IS NULL OR s.received_at<?)
),
lead_state AS (
  SELECT l.source,ct.id IS NOT NULL AS with_person,
    COALESCE(ct.contactability='do_not_contact',0) AS suppressed,
    (EXISTS(SELECT 1 FROM outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})
      OR EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})) AS contacted,
    EXISTS(SELECT 1 FROM signal_links rl JOIN signals r ON r.id=rl.signal_id
      WHERE rl.record_type='contact' AND rl.record_id=l.contact_id AND r.type='email.replied'
        AND r.received_at>=l.received_at AND ${customerSignalSql('r')}) AS replied,
    COALESCE(ct.contactability='contactable' AND length(trim(COALESCE(ct.email,'')))>0
      AND EXISTS(SELECT 1 FROM prospect_candidates p WHERE p.company_id=l.company_id AND p.contact_id=l.contact_id AND p.opportunity_id IS NOT NULL)
      AND ${freshClaim('contact_id','email_eligibility','supports')}
      AND NOT ${freshClaim('contact_id','email_eligibility','raises_concern')}
      AND ${freshClaim('company_id','fit','fit')}
      AND NOT ${freshClaim('company_id','fit','not_fit')},0) AS eligible
  FROM lead_rows l LEFT JOIN contacts ct ON ct.id=l.contact_id
)
SELECT source,count(*) AS added,sum(with_person) AS withPerson,
  sum(eligible AND NOT suppressed AND NOT contacted AND NOT replied) AS eligible,
  sum(suppressed) AS suppressed,sum(contacted) AS contacted,sum(replied) AS replied
FROM lead_state GROUP BY source ORDER BY added DESC,source`;

export interface SupplyRow {source:string;added:number;withPerson:number;eligible:number;suppressed:number;contacted:number;replied:number}

export const supplyMeaning = {
  added:'Leads brought in from the source in the window (by when they were added).',
  withPerson:'Of those, leads with a named person.',
  eligible:'Ready for a first email now: contactable person with an address, selected with an open deal, a current fit claim and a current email-eligibility claim that supports contact, no conflicting claim, not yet contacted.',
  suppressed:'The person is now do-not-contact (stop, unsubscribe or bounce). Addresses already suppressed at intake are refused and not stored, so they appear only in the intake answer.',
  contacted:'The mail provider accepted at least one email to the person.',
  replied:'The person replied after the lead was added.',
};

export function supplyTotals(rows:SupplyRow[]) {
  const keys = ['added','withPerson','eligible','suppressed','contacted','replied'] as const;
  return Object.fromEntries(keys.map(key=>[key,rows.reduce((sum,row)=>sum+Number(row[key]??0),0)])) as Record<typeof keys[number],number>;
}
