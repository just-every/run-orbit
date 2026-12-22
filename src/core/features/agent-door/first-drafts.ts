import {broughtMail} from './contact-refusal';

const stores=[['drafts','outbound_messages'],['record_mail_drafts','record_mail_outbound_messages']] as const;
const byHand=(deal:string)=>`EXISTS(SELECT 1 FROM timeline_entry_records l JOIN timeline_entries e ON e.id=l.timeline_entry_id
  WHERE l.record_type='opportunity' AND l.record_id=${deal} AND e.kind='draft.sent-by-hand')`;

/** An open deal its owner has not written to yet, from Orbit, by hand or from an earlier CRM. */
const unwritten=`o.lifecycle='open' AND o.owner_id=?1
  ${stores.map(([,mail])=>`AND NOT EXISTS(SELECT 1 FROM ${mail} m WHERE m.opportunity_id=o.id AND m.state<>'cancelled')`).join(' ')}
  AND NOT ${byHand('o.id')}
  AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id
    WHERE l.record_type='opportunity' AND l.record_id=o.id AND s.type IN('email.sent','email.replied'))
  AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=o.id AND ${broughtMail('o.id','oc.contact_id')})`;
const saved=`(${stores.map(([drafts])=>`EXISTS(SELECT 1 FROM ${drafts} d WHERE d.opportunity_id=o.id)`).join(' OR ')})`;

export interface RefusedDraft {draft_id:string;opportunity_id:string;title:string;subject:string|null;at:string;by:string|null;reason:string|null}
export interface FirstDrafts {
  /** Own open deals nobody has written to. */
  unwritten:number;
  /** Of those, the ones whose first email is saved and not sent. */
  saved:number;
  /** Of those without a saved draft, the ones where a person discarded the last one, newest first. */
  refused:{total:number;drafts:RefusedDraft[]};
}

/** Where the first email of each deal stands: missing, saved, or refused by a person. */
export async function firstDrafts(db:D1Database,operatorId:string):Promise<FirstDrafts> {
  const [counts,refused]=await db.batch([
    db.prepare(`SELECT count(*) AS unwritten,COALESCE(SUM(${saved}),0) AS saved FROM opportunities o WHERE ${unwritten}`).bind(operatorId),
    db.prepare(`WITH last AS (
        SELECT o.id AS opportunity_id,o.title,t.occurred_at,t.actor_type,t.actor_id,t.payload_json,
          row_number() OVER(PARTITION BY o.id ORDER BY t.occurred_at DESC,t.id DESC) AS newest
        FROM opportunities o JOIN timeline_entry_records l ON l.record_type='opportunity' AND l.record_id=o.id
        JOIN timeline_entries t ON t.id=l.timeline_entry_id AND t.kind='draft.discarded'
        WHERE ${unwritten} AND NOT ${saved})
      SELECT json_extract(payload_json,'$.draftId') AS draft_id,opportunity_id,title,json_extract(payload_json,'$.subject') AS subject,
        occurred_at AS at,p.display_name AS "by",json_extract(payload_json,'$.reason') AS reason,count(*) OVER() AS total
      FROM last LEFT JOIN operators p ON p.id=last.actor_id
      WHERE newest=1 AND actor_type<>'agent' ORDER BY occurred_at DESC,opportunity_id LIMIT 20`).bind(operatorId),
  ]);
  const rows=refused!.results as (RefusedDraft&{total:number})[];
  return {...counts!.results[0] as {unwritten:number;saved:number},refused:{total:rows[0]?.total??0,drafts:rows.map(({total:_,...draft})=>draft)}};
}
