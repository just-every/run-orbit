import {askedToLeave} from './enquiries';
import {askedToStop} from './correspondence';
import {answerSaved} from './unsent-letters';

const recentDays=30;
const direction="json_extract(t.payload_json,'$.direction')";
const letter=(from:string,where:string)=>`SELECT t.id,l.record_id AS contact_id,t.occurred_at AS at,${direction} AS direction FROM ${from}
   WHERE t.kind='import.email' AND ${direction} IN('sent','received') AND ${where}`;

/** People whose last letter came with the history from another CRM and was theirs. Years of history hold many such
 * letters, so only the last 30 days count, or any age while the person is on an open deal. Read as a common table
 * expression that ends in `brought_waiting`; `answers` holds each person's latest answer from Orbit. */
export const broughtWaiting=(now:string)=>`brought AS MATERIALIZED (
  ${letter(`timeline_entries t JOIN timeline_entry_records l ON l.timeline_entry_id=t.id AND l.record_type='contact'`,
   `t.occurred_at>='${new Date(Date.parse(now)-recentDays*86_400_000).toISOString()}'`)}
  UNION
  ${letter(`opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id JOIN timeline_entry_records l ON l.record_type='contact' AND l.record_id=oc.contact_id JOIN timeline_entries t ON t.id=l.timeline_entry_id`,
   `o.lifecycle='open'`)}),
 brought_last AS (SELECT *,row_number() OVER(PARTITION BY contact_id ORDER BY at DESC,direction='sent' DESC,id) AS newest FROM brought),
 brought_waiting AS (SELECT b.id,min(c.id) AS contact_id,c.name,b.at FROM brought_last b JOIN contacts c ON c.id=b.contact_id AND c.contactability='contactable'
  WHERE b.newest=1 AND b.direction='received' AND COALESCE((SELECT a.at FROM answers a WHERE a.contact_id=c.id),'')<b.at
   AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals later ON later.id=l.signal_id WHERE l.record_type='contact' AND l.record_id=c.id
    AND later.type IN('email.replied','email.unsubscribed','email.bounced','meeting.booked') AND later.occurred_at>=b.at)
   AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop WHERE stop.contact_id=c.id AND stop.stopped_at>=b.at)
   AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc JOIN handoff_tasks h ON h.opportunity_id=oc.opportunity_id AND (h.status='completed' OR h.status='open' AND h.due_at>'${now}')
    JOIN json_each((SELECT json_extract(e.payload_json,'$.evidence') FROM timeline_entries e WHERE e.source='orbit-handoff' AND json_extract(e.payload_json,'$.handoffId')=h.id
     ORDER BY e.recorded_at DESC,e.id DESC LIMIT 1)) cited ON cited.value=b.id WHERE oc.contact_id=c.id)
   AND NOT (EXISTS(SELECT 1 FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=c.id AND o.closed_at>=b.at)
    AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=c.id AND o.lifecycle='open')
    AND NOT ${answerSaved('c.id','b.at')})
  GROUP BY b.id)`;

/** No agent answers these alone: Orbit holds no message of its own that the letter replies to. */
export async function broughtAnswers(db:D1Database,rows:{id:string;contact_id:string|null}[]){
 const {results}=await db.prepare(`SELECT oc.contact_id,o.id FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id
  WHERE oc.contact_id IN(SELECT value FROM json_each(?)) ORDER BY o.lifecycle='open' DESC,o.updated_at DESC,o.id`)
  .bind(JSON.stringify(rows.map(row=>row.contact_id))).all<{contact_id:string;id:string}>();
 return Promise.all(rows.map(async row=>[row.id,{opportunity_ids:results.filter(deal=>deal.contact_id===row.contact_id).map(deal=>deal.id),
  answer:{why_not:await askedToStop(db,row.contact_id!)?askedToLeave
   :'This letter came with the history from another CRM, so you cannot send the answer alone. Read it with orbit.records.history of the contact, save the answer with orbit.drafts.create, and ask a person to send it. If it was answered outside Orbit or needs no answer, cite its id in a completed handoff on the deal.'}}] as [string,{opportunity_ids:string[];answer:{why_not:string}}]));
}
