import {broughtMail} from './contact-refusal';
import {approvedEnded} from '../outreach/approved-wait';

const stores=[['drafts','outbound_messages'],['record_mail_drafts','record_mail_outbound_messages']] as const;
const byHand=(deal:string)=>`EXISTS(SELECT 1 FROM timeline_entry_records l JOIN timeline_entries e ON e.id=l.timeline_entry_id
  WHERE l.record_type='opportunity' AND l.record_id=${deal} AND e.kind='draft.sent-by-hand')`;

/** An open deal its owner has not written to yet, from Orbit, by hand or from an earlier CRM. */
const unwritten=`o.lifecycle='open' AND o.owner_id=?1
  ${stores.map(([,mail])=>`AND NOT EXISTS(SELECT 1 FROM ${mail} m WHERE m.opportunity_id=o.id AND m.state<>'cancelled' AND NOT ${approvedEnded('m')})`).join(' ')}
  AND NOT ${byHand('o.id')}
  AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id
    WHERE l.record_type='opportunity' AND l.record_id=o.id AND s.type IN('email.sent','email.replied'))
  AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=o.id AND ${broughtMail('o.id','oc.contact_id')})`;
/** Requests to send one exact draft: `draft_id`, `revision` and, when a person declined, who, when and why. */
const askedDrafts=(where:string)=>`SELECT json_extract(a.saved,'$.summary.target.id') AS draft_id,CAST(substr(i.value,17) AS INTEGER) AS revision,json_extract(a.saved,'$.declined.at') AS at,
    json_extract(a.saved,'$.declined.name') AS "by",json_extract(a.saved,'$.declined.reason') AS reason
  FROM agent_door_approvals a JOIN json_each(a.saved,'$.summary.items') i ON i.value LIKE 'Draft revision: %'
  WHERE ${where} AND json_extract(a.saved,'$.tool') IN('orbit.prospects.contact','orbit.prospects.continue') AND json_extract(a.saved,'$.summary.target.id') IS NOT NULL`;
export const declinedDrafts=askedDrafts("a.state='rejected'");
/** Asked and not answered yet. One that ran out keeps its state, and one that was withdrawn does not. */
export const awaitedDrafts=(now=new Date().toISOString())=>askedDrafts(`a.state IN('pending','executing') AND json_extract(a.saved,'$.expires_at')>'${now}'`);
/** A person's No to these words for this address holds under a lasting yes to others, whichever draft holds them. Changed words are a new email. */
export const draftDeclined=async(db:D1Database,id:string,revision:number,words:string)=>Boolean(await db.prepare(`SELECT 1 FROM (${declinedDrafts}) WHERE draft_id=?1 AND revision=?2
  UNION ALL SELECT 1 FROM agent_door_approvals a JOIN json_each(a.saved,'$.summary.items') i ON i.value=?3 WHERE a.state='rejected'`).bind(id,revision,words).first());

const saved=`(${stores.map(([drafts])=>`EXISTS(SELECT 1 FROM ${drafts} d WHERE d.opportunity_id=o.id AND (d.id,d.revision) NOT IN(SELECT draft_id,revision FROM (${declinedDrafts})))`).join(' OR ')})`;

export interface RefusedDraft {draft_id:string;opportunity_id:string;title:string;subject:string|null;at:string;by:string|null;reason:string|null}
export interface FirstDrafts {
  /** Own open deals nobody has written to. */
  unwritten:number;
  /** Of those, the ones whose first email is saved and not sent. */
  saved:number;
  /** Of the others, the ones where a person discarded the last one or declined to send it, newest first. */
  refused:{total:number;drafts:RefusedDraft[]};
}

/** Where the first email of each deal stands: missing, saved, or refused by a person. */
export async function firstDrafts(db:D1Database,operatorId:string):Promise<FirstDrafts> {
  const [counts,refused]=await db.batch([
    db.prepare(`SELECT count(*) AS unwritten,COALESCE(SUM(${saved}),0) AS saved FROM opportunities o WHERE ${unwritten}`).bind(operatorId),
    db.prepare(`WITH open AS (SELECT o.id,o.title FROM opportunities o WHERE ${unwritten} AND NOT ${saved}),
      said AS (
        SELECT json_extract(t.payload_json,'$.draftId') AS draft_id,o.id AS opportunity_id,o.title,json_extract(t.payload_json,'$.subject') AS subject,
          t.occurred_at AS at,p.display_name AS "by",json_extract(t.payload_json,'$.reason') AS reason,t.id AS entry,t.actor_type AS actor
        FROM open o JOIN timeline_entry_records l ON l.record_type='opportunity' AND l.record_id=o.id
        JOIN timeline_entries t ON t.id=l.timeline_entry_id AND t.kind='draft.discarded' LEFT JOIN operators p ON p.id=t.actor_id
        ${stores.map(([drafts])=>`UNION ALL SELECT d.id,o.id,o.title,d.subject,no.at,no."by",no.reason,d.id,'operator'
        FROM open o JOIN ${drafts} d ON d.opportunity_id=o.id JOIN (${declinedDrafts}) no ON no.draft_id=d.id AND no.revision=d.revision`).join('\n        ')}),
      last AS (SELECT *,row_number() OVER(PARTITION BY opportunity_id ORDER BY at DESC,entry DESC) AS newest FROM said)
      SELECT draft_id,opportunity_id,title,subject,at,"by",reason,count(*) OVER() AS total
      FROM last WHERE newest=1 AND actor<>'agent' ORDER BY at DESC,opportunity_id LIMIT 20`).bind(operatorId),
  ]);
  const rows=refused!.results as (RefusedDraft&{total:number})[];
  return {...counts!.results[0] as {unwritten:number;saved:number},refused:{total:rows[0]?.total??0,drafts:rows.map(({total:_,...draft})=>draft)}};
}
