import {leadSupplySourceId} from '../ingestion/source-authority';
import {leadSignalType} from '../prospecting/leads/supply';
import {customerSignalSql} from '../signals/test-events';

/** How every reader names them beside its deals. */
export const noDealYetLabel = 'People being approached, no deal yet';
/** The same in a sentence, after the number of deals. */
export const noDealYetMeaning = 'Someone the company approaches, by a letter or as a lead an agent found, has an open record without a value. It is not counted as a deal until they answer, someone gives it a value or an expected close date, moves its stage, records a proposal, a call or a meeting on it, a person edits it, or it is closed as won or lost. A deal a person entered, a form opened or an import brought always counts, with or without a value.';

/** Rows that say something about a deal. `where` ties them to the row that `deal` names. */
interface Evidence {from:string;where:(deal:string)=>string}
const entry = (which:string):Evidence => ({
  from:'timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id',
  where:deal => `r.record_type='opportunity' AND r.record_id=${deal}.id AND (${which})`,
});

/** A lead an agent found. One with its own delivery key is somebody's enquiry. */
const found = `s.source_id='${leadSupplySourceId}' AND json_extract(s.payload_json,'$.delivery.key') IS NULL`;
/** What only says how the company's own mail fared. */
const ownMail = `s.type IN('email.sent','email.bounced','email.opened','email.unsubscribed','page.viewed') OR s.type LIKE '%:email.auto_replied'`;
/** Something the person did: an answer, a booking, a form, an enquiry of their own. */
const theirs = `${customerSignalSql('s')} AND NOT (${found}) AND NOT (${ownMail})`;

const untouched = (deal:string) => `${deal}.lifecycle='open' AND ${deal}.value_cents=0 AND ${deal}.expected_close_at IS NULL`;
const openedByAgent = entry("t.kind='record.created' AND t.actor_type='agent'");
const written = entry("t.kind='message.accepted'");
const lead:Evidence = {from:'signal_links l JOIN signals s ON s.id=l.signal_id',
  where:deal => `l.record_type='opportunity' AND l.record_id=${deal}.id AND s.type='${leadSignalType}'`};
const worked = entry(`t.kind IN('stage.changed','lifecycle.changed','manual.call','manual.meeting')
    OR t.actor_type='operator' AND (t.kind IN('record.updated','manual.note') OR t.kind LIKE 'relationship.%')`);
const answered:Evidence = {from:'signal_links l CROSS JOIN signals s ON s.id=l.signal_id',
  where:deal => `l.record_type='opportunity' AND l.record_id=${deal}.id AND ${theirs}`};
const contactAnswered:Evidence = {from:"opportunity_contacts x CROSS JOIN signal_links l ON l.record_type='contact' AND l.record_id=x.contact_id CROSS JOIN signals s ON s.id=l.signal_id",
  where:deal => `x.opportunity_id=${deal}.id AND s.received_at>=${deal}.created_at AND ${theirs}`};

const has = (evidence:Evidence,deal:string) => `EXISTS(SELECT 1 FROM ${evidence.from}
    WHERE ${evidence.where(deal)})`;

/** An open record an agent opened to approach somebody, and nothing has made a deal of it. Every number of deals leaves
 * these out and every list keeps them. In doubt a record is a deal. `deal` names the opportunities row. */
export const noDealYet = (deal = 'o') => `(${untouched(deal)}
  AND ${has(openedByAgent,deal)}
  AND (EXISTS(SELECT 1 FROM prospect_candidates p WHERE p.opportunity_id=${deal}.id) OR ${has(written,deal)} OR ${has(lead,deal)})
  AND NOT ${has(worked,deal)}
  AND NOT ${has(answered,deal)}
  AND NOT ${has(contactAnswered,deal)}
  AND NOT EXISTS(SELECT 1 FROM cost_entries c WHERE c.opportunity_id=${deal}.id)
  AND NOT EXISTS(SELECT 1 FROM forecast_revisions f WHERE f.kind='deal' AND f.subject_id=${deal}.id))`;

/** The ids of all of them, as one JSON value in a fixed order. */
export const allWithoutDealYet = `SELECT json_group_array(id) FROM (SELECT o.id FROM opportunities o WHERE ${noDealYet()} ORDER BY o.id)`;

const dealsWith = (evidence:Evidence) => `SELECT o.id FROM opportunities o JOIN ${evidence.from} WHERE ${evidence.where('o')}`;
/** The same question for a reader who sees only part of the workspace, asked once for all their deals. The tables named
 * here are the reader's own projections. Only full operators read costs, forecasts and prospect evidence, so the answer
 * does not rest on them. Each step is a relation of its own: inside a condition on every row, SQLite counts the depth of
 * the projections on top of the condition's, and D1 allows 100. */
const readerRelations = [
  `_legacy_approached AS MATERIALIZED(SELECT o.id FROM opportunities o WHERE ${untouched('o')}
    INTERSECT ${dealsWith(openedByAgent)}
    INTERSECT SELECT id FROM (${dealsWith(written)} UNION ALL ${dealsWith(lead)}))`,
  `_legacy_no_deal_yet AS MATERIALIZED(SELECT id FROM _legacy_approached
    EXCEPT ${dealsWith(worked)}
    EXCEPT ${dealsWith(answered)}
    EXCEPT ${dealsWith(contactAnswered)})`,
];

const anyDeal = '__deal__';
const condition = new RegExp(noDealYet(anyDeal).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(anyDeal,'(\\w+)').replaceAll(anyDeal,'\\1'),'g');
/** `sql` with each noDealYet() in it asked of the reader's own relations, and the relations it then needs. */
export function readerNoDealYet(sql:string):{sql:string;relations:string[]} {
  const asked = sql.replace(condition,(_,deal:string) => `(${deal}.id IN(SELECT id FROM _legacy_no_deal_yet))`);
  return {sql:asked,relations:asked===sql?[]:readerRelations};
}
