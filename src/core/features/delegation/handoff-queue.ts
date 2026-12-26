import {attention,newFromTool} from '../ingestion/sales-facts';
import {customerSignalSql} from '../signals/test-events';
import {weights} from '../workbench/policies';

/** Queue reasons that rest on something the customer did, so a planned next step can answer them. */
const customerReasons = ['Customer reply','Email replied','Form submitted','Meeting booked','Meeting completed','Meeting no-show','Priority band rose',...Object.values(attention),newFromTool];
const customerTypes = [...Object.entries(weights).filter(([,weight])=>weight>0).map(([type])=>type),'meeting.no_show',...Object.keys(attention)];
const waiting = (title:string) => `Waiting for: ${title.slice(0,160)}`;

export interface HandoffQueue {
  state:string;reason:string|null;next_due_at:string|null;
  /** What still keeps the deal in NOW, and the change that would move it. */
  next?:string;
}
interface Handoff {title:string;dueAt:string|null;status:string}

// Only a handoff that actually changed the queue records a queue snapshot. Read
// the last transition for the deal, including releases, before checking its id.
async function holdsWait(db:D1Database, deal:Record<string,unknown>, taskId:unknown) {
  const history = `FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
    WHERE r.record_type='opportunity' AND r.record_id=? AND t.source='orbit-handoff'`;
  const last = await db.prepare(`SELECT json_extract(t.payload_json,'$.handoffId') AS id,
    json_extract(t.payload_json,'$.queue') AS queue ${history}
    AND json_type(t.payload_json,'$.queue')='object' ORDER BY t.recorded_at DESC,t.rowid DESC LIMIT 1`)
    .bind(deal.id).first<{id:string;queue:string}>();
  if (last) {
    const queue:HandoffQueue = JSON.parse(last.queue);
    return last.id===taskId && queue.state==='next' && queue.reason===deal.queue_reason && queue.next_due_at===deal.next_due_at;
  }

  // Older writes stamped the deal and the linked entry with the same instant.
  // Without one unambiguous write, leave the existing wait to its timer.
  const {results} = await db.prepare(`SELECT json_extract(t.payload_json,'$.handoffId') AS id,
    json_extract(t.payload_json,'$.title') AS title ${history}
    AND t.recorded_at=? AND json_extract(t.payload_json,'$.status')='open'
    AND json_extract(t.payload_json,'$.dueAt')=? LIMIT 2`)
    .bind(deal.id,deal.updated_at,deal.next_due_at).all<{id:string;title:string}>();
  return results.length===1 && results[0].id===taskId && waiting(results[0].title)===deal.queue_reason;
}

/** A deal leaves NOW while its next step has a date and rests on the newest thing the customer did.
 * Newer customer evidence, the date itself, or closing the handoff brings it back (OPP-007). */
export async function handoffQueue(db:D1Database, deal:Record<string,unknown>, handoff:Handoff, evidence:string[], before:Record<string,unknown>|null, now:string) {
  const state = String(deal.queue_state), reason = deal.queue_reason as string|null;
  const held = before && state==='next' && deal.next_due_at && await holdsWait(db,deal,before.id);
  const change = (state:string, reason:string, due:string|null) => ({
    queue:{state,reason,next_due_at:due} as HandoffQueue,
    fields:{queue_state:state,queue_reason:reason,next_due_at:due,updated_at:now} as Record<string,unknown>,
  });
  const keep = (next?:string) => ({queue:{state,reason,next_due_at:deal.next_due_at as string|null,...(next?{next}:{})} as HandoffQueue,fields:null});
  if (held && handoff.status!=='open') return change('now',`${handoff.status==='completed'?'Done':'Dropped'}: ${handoff.title.slice(0,160)}`,null);
  if (handoff.status!=='open') return keep();
  const dated = handoff.dueAt && handoff.dueAt>now ? handoff.dueAt : null;
  if (held) return dated ? change('next',waiting(handoff.title),dated) : change('now',handoff.title.slice(0,160),null);
  if (state!=='now') return keep();
  if (!customerReasons.includes(reason??'')) return keep('This handoff does not answer why the deal is in NOW.');
  if (!dated) return keep('The deal stays in NOW because this handoff has no future dueAt. Save it with the date you will come back to the deal, and the deal waits until then.');
  const newest = await db.prepare(`SELECT s.id FROM signals s JOIN signal_links l ON l.signal_id=s.id WHERE l.record_type='opportunity' AND l.record_id=?
    AND s.type IN(SELECT value FROM json_each(?)) AND ${customerSignalSql()} ORDER BY s.received_at DESC,s.id DESC LIMIT 1`)
    .bind(deal.id,JSON.stringify(customerTypes)).first<string>('id');
  if (newest && !evidence.includes(newest)) return keep(`The deal stays in NOW because this handoff does not cite the customer’s newest signal, ${newest}. Read it, then save the handoff with that id in evidence, and the deal waits until dueAt.`);
  return change('next',waiting(handoff.title),dated);
}
