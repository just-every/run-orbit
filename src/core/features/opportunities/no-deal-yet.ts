import {leadSupplySourceId} from '../ingestion/source-authority';
import {leadSignalType} from '../prospecting/leads/supply';
import {customerSignalSql} from '../signals/test-events';

/** How every reader names them beside its deals. */
export const noDealYetLabel = 'People being approached, no deal yet';
/** The same in a sentence, after the number of deals. */
export const noDealYetMeaning = 'Someone the company approaches, by a letter or as a lead an agent found, has an open record without a value. It is not counted as a deal until they answer, someone gives it a value or an expected close date, moves its stage, records a proposal, a call or a meeting on it, a person edits it, or it is closed as won or lost. A deal a person entered, a form opened or an import brought always counts, with or without a value.';

const entry = (deal:string, which:string) => `EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
  WHERE r.record_type='opportunity' AND r.record_id=${deal}.id AND (${which}))`;
/** A lead an agent found. One with its own delivery key is somebody's enquiry. */
const found = `s.source_id='${leadSupplySourceId}' AND json_extract(s.payload_json,'$.delivery.key') IS NULL`;
/** What only says how the company's own mail fared. */
const ownMail = `s.type IN('email.sent','email.bounced','email.opened','email.unsubscribed','page.viewed') OR s.type LIKE '%:email.auto_replied'`;
/** Something the person did: an answer, a booking, a form, an enquiry of their own. */
const theirs = `${customerSignalSql('s')} AND NOT (${found}) AND NOT (${ownMail})`;

/** An open record an agent opened to approach somebody, and nothing has made a deal of it. Every number of deals leaves
 * these out and every list keeps them. In doubt a record is a deal. `deal` names the opportunities row. */
export const noDealYet = (deal = 'o') => `(${deal}.lifecycle='open' AND ${deal}.value_cents=0 AND ${deal}.expected_close_at IS NULL
  AND ${entry(deal,"t.kind='record.created' AND t.actor_type='agent'")}
  AND (EXISTS(SELECT 1 FROM prospect_candidates p WHERE p.opportunity_id=${deal}.id) OR ${entry(deal,"t.kind='message.accepted'")}
    OR EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE l.record_type='opportunity' AND l.record_id=${deal}.id AND s.type='${leadSignalType}'))
  AND NOT ${entry(deal,`t.kind IN('stage.changed','lifecycle.changed','manual.call','manual.meeting')
    OR t.actor_type='operator' AND (t.kind IN('record.updated','manual.note') OR t.kind LIKE 'relationship.%')`)}
  AND NOT EXISTS(SELECT 1 FROM signal_links l CROSS JOIN signals s ON s.id=l.signal_id
    WHERE l.record_type='opportunity' AND l.record_id=${deal}.id AND ${theirs})
  AND NOT EXISTS(SELECT 1 FROM opportunity_contacts x CROSS JOIN signal_links l ON l.record_type='contact' AND l.record_id=x.contact_id CROSS JOIN signals s ON s.id=l.signal_id
    WHERE x.opportunity_id=${deal}.id AND s.received_at>=${deal}.created_at AND ${theirs})
  AND NOT EXISTS(SELECT 1 FROM cost_entries c WHERE c.opportunity_id=${deal}.id)
  AND NOT EXISTS(SELECT 1 FROM forecast_revisions f WHERE f.kind='deal' AND f.subject_id=${deal}.id))`;

const all = `SELECT json_group_array(id) FROM (SELECT o.id FROM opportunities o WHERE ${noDealYet()} ORDER BY o.id)`;
/** Their ids, and the condition under which a result that left them out is still right. */
export async function withoutDealYet(db:D1Database):Promise<{ids:Set<string>;unchanged:[string,string[]]}> {
  const value = (await db.prepare(`SELECT (${all}) AS ids`).first<string>('ids'))!;
  return {ids:new Set(JSON.parse(value) as string[]),unchanged:[`(${all})=?`,[value]]};
}
