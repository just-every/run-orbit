import {noDealYet} from '../opportunities/no-deal-yet';
import type {Brief} from './types';

export interface BriefDeal {
  id:string;title:string;value_cents:number|null;stage:string|null;score:number;
  queue_state:string;queue_reason:string|null;next_due_at:string|null;
  /** The brief names a promise on this deal that is past its time. */
  overdue:boolean;
  /** Somebody being approached: no number counts this record as a deal. */
  no_deal_yet?:true;
}

/** The open deals behind today's brief and every deal in NOW, in working order: NOW first in
 * its own order (OPP-006), then what is overdue, then the rest, the larger known value first. */
export async function briefDeals(db:D1Database, brief:Brief):Promise<{deals:BriefDeal[];deals_incomplete:boolean}> {
  const lines = [...brief.accounts.flatMap(account=>account.lines),...brief.held,...brief.unresolved];
  const named = [...new Set(lines.flatMap(line=>line.records).filter(ref=>ref.type==='opportunity').map(ref=>ref.id))];
  const late = new Set(lines.filter(line=>line.group==='promise').flatMap(line=>line.records).filter(ref=>ref.type==='opportunity').map(ref=>ref.id));
  const limit = 200;
  const rows = (await db.prepare(`SELECT o.id,o.title,NULLIF(o.value_cents,0) AS value_cents,s.name AS stage,o.score,o.queue_state,o.queue_reason,o.next_due_at,
      (o.id IN(SELECT value FROM json_each(?1))) AS overdue,${noDealYet()} AS no_deal_yet
    FROM opportunities o LEFT JOIN pipeline_stages s ON s.id=o.stage_id
    WHERE o.lifecycle='open' AND (o.queue_state='now' OR o.id IN(SELECT value FROM json_each(?2)))
    ORDER BY CASE WHEN o.queue_state='now' THEN 0 WHEN overdue THEN 1 ELSE 2 END,
      CASE WHEN o.queue_state='now' THEN o.score END DESC,CASE WHEN o.queue_state='now' THEN o.last_contributing_signal_at END DESC,
      CASE WHEN o.queue_state<>'now' THEN o.value_cents END DESC,o.id LIMIT ?3`).bind(JSON.stringify([...late]),JSON.stringify(named),limit+1).all<Omit<BriefDeal,'overdue'|'no_deal_yet'>&{overdue:number;no_deal_yet:number}>()).results;
  return {deals:rows.slice(0,limit).map(({no_deal_yet,...row})=>({...row,overdue:Boolean(row.overdue),...no_deal_yet?{no_deal_yet:true as const}:{}})),deals_incomplete:rows.length>limit};
}
