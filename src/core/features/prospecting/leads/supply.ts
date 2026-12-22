import {customerSignalSql} from '../../signals/test-events';
import {leadSupplySourceId} from '../../ingestion/source-authority';

/** The signal each added lead carries on the native lead-supply source. */
export const leadSignalType = `${leadSupplySourceId}:added`;
/** A later enquiry from a person or company Orbit already knew. It is never counted as another lead. */
export const interestSignalType = `${leadSupplySourceId}:interest`;

const sent = "('accepted','delivered','bounced')";
const freshClaim = (anchor:string, dimension:string, value:string) => `EXISTS(SELECT 1 FROM prospect_evidence_claims c
  WHERE c.${anchor}=l.${anchor} AND c.dimension='${dimension}' AND c.value='${value}' AND c.invalidated_at IS NULL AND c.expires_at>?)`;

// Both reads use the same intake links, receipt clock and historical stage payload.
// An ambiguous intake link cannot identify a single record.
const intakeLink = (kind:string) => `(SELECT CASE WHEN count(*)=1 THEN min(record_id) END
  FROM signal_links WHERE signal_id=s.id AND record_type='${kind}')`;

const supplyEvidence = `WITH scope(tenant_id,workspace_id,stage_id) AS (VALUES (?,?,?)),
lead_rows AS (
  SELECT s.id,COALESCE(json_extract(s.payload_json,'$.source.name'),'(unnamed)') AS source,s.received_at,
    json_extract(s.payload_json,'$.source.url') AS source_url,json_extract(s.payload_json,'$.delivery.key') AS delivery_key,
    json_extract(s.payload_json,'$.withoutCompany')=1 AS without_company,
    ${intakeLink('company')} AS company_id,${intakeLink('contact')} AS contact_id,
    ${intakeLink('opportunity')} AS opportunity_id
  FROM signals s WHERE s.source_id=? AND s.type=?
    AND (? IS NULL OR s.received_at>=?) AND (? IS NULL OR s.received_at<?)
),
evidence AS (
  SELECT l.*,op.lifecycle,r.id AS reply_id,r.received_at AS reply_at,r.occurred_at AS reply_occurred,
    t.id AS move_id,t.occurred_at AS move_at,json_extract(t.payload_json,'$.current') AS stage_id
  FROM lead_rows l
  -- A lead that never had a company belongs to the workspace through its person.
  JOIN graph_records owner ON owner.kind=IIF(l.company_id IS NULL AND l.without_company,'contact','company')
    AND owner.id=IIF(l.company_id IS NULL AND l.without_company,l.contact_id,l.company_id)
  JOIN scope USING(tenant_id,workspace_id)
  LEFT JOIN graph_records g ON g.kind='opportunity' AND g.id=l.opportunity_id
    AND g.tenant_id=scope.tenant_id AND g.workspace_id=scope.workspace_id AND g.retired_into_id IS NULL
  LEFT JOIN opportunities op ON op.id=g.id AND (op.company_id=l.company_id OR l.company_id IS NULL)
  LEFT JOIN signals r ON r.id=(
    SELECT reply.id FROM signal_links person
    JOIN signals reply ON reply.id=person.signal_id
    JOIN signal_links deal ON deal.signal_id=reply.id AND deal.record_type='opportunity' AND deal.record_id=op.id
    WHERE person.record_type='contact' AND person.record_id=l.contact_id AND reply.type='email.replied'
      AND reply.received_at>l.received_at AND ${customerSignalSql('reply')}
      AND NOT EXISTS(SELECT 1 FROM signal_links other WHERE other.signal_id=reply.id
        AND other.record_type='company' AND other.record_id<>l.company_id)
    ORDER BY reply.received_at,reply.id LIMIT 1)
  LEFT JOIN timeline_entries t ON t.id=(
    SELECT move.id FROM timeline_entry_records link JOIN timeline_entries move ON move.id=link.timeline_entry_id
    WHERE link.record_type='opportunity' AND link.record_id=op.id
      AND move.kind='stage.changed' AND move.occurred_at>r.received_at
      AND CASE WHEN scope.stage_id IS NULL THEN lower(trim(json_extract(move.payload_json,'$.currentStageName')))='qualified'
        ELSE json_extract(move.payload_json,'$.current')=scope.stage_id END
    ORDER BY move.occurred_at,move.id LIMIT 1)
)`;

export interface SuppliedLead {
  leadId:string; source:string; sourceUrl:string|null; deliveryKey:string|null; addedAt:string; companyId:string|null;
  contactId:string|null; opportunityId:string|null; lifecycle:'won'|'lost'|'open'|null;
  replySignalId:string|null; replyReceivedAt:string|null; replyOccurredAt:string|null;
  qualificationEntryId:string|null; qualifiedAt:string|null; qualifiedStageId:string|null;
}

export const supplyDetailsSql = supplyEvidence+`
SELECT id AS leadId,source,source_url AS sourceUrl,delivery_key AS deliveryKey,received_at AS addedAt,company_id AS companyId,contact_id AS contactId,
  opportunity_id AS opportunityId,lifecycle,reply_id AS replySignalId,reply_at AS replyReceivedAt,
  reply_occurred AS replyOccurredAt,move_id AS qualificationEntryId,move_at AS qualifiedAt,stage_id AS qualifiedStageId
FROM evidence WHERE id>? AND (? IS NULL OR opportunity_id=?) ORDER BY id LIMIT ?`;

export const supplySql = supplyEvidence+`,
lead_state AS (
  SELECT l.source,l.source_url,l.lifecycle,ct.id IS NOT NULL AS with_person,
    COALESCE(ct.contactability='do_not_contact',0) AS suppressed,
    (EXISTS(SELECT 1 FROM outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})
      OR EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.contact_id=l.contact_id AND m.state IN ${sent})) AS contacted,
    l.reply_id IS NOT NULL AS replied,l.move_id IS NOT NULL AS qualified,
    COALESCE(ct.contactability='contactable' AND length(trim(COALESCE(ct.email,'')))>0
      AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop WHERE stop.contact_id=l.contact_id)
      AND EXISTS(SELECT 1 FROM prospect_candidates p WHERE p.company_id=l.company_id AND p.contact_id=l.contact_id AND p.opportunity_id IS NOT NULL)
      AND ${freshClaim('contact_id','email_eligibility','supports')}
      AND NOT ${freshClaim('contact_id','email_eligibility','raises_concern')}
      AND ${freshClaim('company_id','fit','fit')}
      AND NOT ${freshClaim('company_id','fit','not_fit')},0) AS eligible
  FROM evidence l LEFT JOIN contacts ct ON ct.id=l.contact_id
)
SELECT source,source_url AS url,count(*) AS added,sum(with_person) AS withPerson,
  sum(eligible AND NOT suppressed AND NOT contacted AND NOT replied) AS eligible,
  sum(suppressed) AS suppressed,sum(contacted) AS contacted,sum(replied) AS replied,sum(qualified) AS qualified,
  count(*) FILTER (WHERE lifecycle='won') AS won,
  count(*) FILTER (WHERE lifecycle='lost') AS lost,
  count(*) FILTER (WHERE lifecycle='open') AS open
FROM lead_state GROUP BY source,source_url ORDER BY added DESC,source,source_url`;

/** Enquiries from people and companies Orbit already knew, by the source that sent them. */
export const interestSql = `WITH scope(tenant_id,workspace_id) AS (VALUES (?,?))
SELECT COALESCE(json_extract(s.payload_json,'$.source.name'),'(unnamed)') AS source,json_extract(s.payload_json,'$.source.url') AS url,count(*) AS received
FROM signals s WHERE s.source_id=? AND s.type=? AND (? IS NULL OR s.received_at>=?) AND (? IS NULL OR s.received_at<?)
  AND EXISTS(SELECT 1 FROM signal_links l JOIN graph_records g ON g.kind=l.record_type AND g.id=l.record_id JOIN scope USING(tenant_id,workspace_id) WHERE l.signal_id=s.id)
GROUP BY 1,2 ORDER BY received DESC,source,url`;

export interface SupplyRow {source:string;url:string|null;added:number;withPerson:number;eligible:number;suppressed:number;contacted:number;replied:number;qualified:number;won:number;lost:number;open:number}

export const supplyMeaning = {
  bySource:'One row for each source name and address. The same name with another address is another row.',
  newInterest:'Later enquiries from people and companies already in the CRM, by the source that sent them. They are not counted in added.',
  added:'Leads brought in from the source in the window (by when they were added).',
  withPerson:'Of those, leads with a named person.',
  eligible:'Ready for a first email now: contactable person with an address, selected with an open deal, a current fit claim and a current email-eligibility claim that supports contact, no conflicting claim, not yet contacted.',
  suppressed:'The person is now do-not-contact (stop, unsubscribe or bounce). Addresses already suppressed at intake are refused and not stored, so they appear only in the intake answer.',
  contacted:'Contact-wide, all time. Either mail store has an accepted, delivered or bounced message for this person, including before intake, on other opportunities or with no deal. This does not establish outreach on the supplied deal or delivery. For deal history use orbit.drafts.read with opportunity_id and contact_id.',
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
