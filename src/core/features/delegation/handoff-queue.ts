import {attention,newFromTool} from '../ingestion/sales-facts';
import {currentBookingChangeSql} from '../meetings/queue';
import {OpportunitiesRepository,queueSignalType} from '../opportunities/repository';
import {customerSignalSql} from '../signals/test-events';
import {weights} from '../workbench/policies';

/** Queue reasons that rest on something the customer did, so a planned next step can answer them. */
const customerReasons = ['Customer reply','Email replied','Form submitted','Meeting booked','Meeting rescheduled','Meeting completed','Meeting no-show','Priority band rose',...Object.values(attention),newFromTool];
const customerTypes = [...Object.entries(weights).filter(([,weight])=>weight>0).map(([type])=>type),'meeting.no_show','meeting.rescheduled',...Object.keys(attention)];
const waiting = (title:string) => `Waiting for: ${title.slice(0,160)}`;

export interface HandoffQueue {
  state:string;reason:string|null;next_due_at:string|null;
  /** What still keeps the deal in NOW, and the change that would move it. */
  next?:string;
}
interface Handoff {title:string;dueAt:string|null;status:string}

/** A deal leaves NOW while its next step has a date and rests on the newest thing the customer did.
 * Newer customer evidence, the date itself, or closing the handoff brings it back (OPP-007). */
export async function handoffQueue(db:D1Database, deal:Record<string,unknown>, handoff:Handoff, evidence:string[], before:Record<string,unknown>|null, now:string) {
  const state = String(deal.queue_state), reason = deal.queue_reason as string|null;
  const held = before && state==='next' && reason===waiting(String(before.title));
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
  // Use the evidence on the action card. For example, a later calendar
  // cancellation cannot answer a customer reply that is still in NOW.
  const type=queueSignalType(reason);
  const newest = type ? (await new OpportunitiesRepository(db).findQueueSignal(String(deal.id),type))?.signal_id : await db.prepare(`SELECT s.id FROM signals s JOIN signal_links l ON l.signal_id=s.id WHERE l.record_type='opportunity' AND l.record_id=?1
    AND s.type IN(SELECT value FROM json_each(?2)) AND ${customerSignalSql()} AND ${currentBookingChangeSql} ORDER BY s.received_at DESC,s.id DESC LIMIT 1`)
    .bind(deal.id,JSON.stringify(customerTypes)).first<string>('id');
  if (type && !newest) return keep('The signal behind this action is unavailable. Check Activity with the owner.');
  if (newest && !evidence.includes(newest)) return keep(`The deal stays in NOW because this handoff does not cite the customer signal behind this action, ${newest}. Read it, then save the handoff with that id in evidence, and the deal waits until dueAt.`);
  return change('next',waiting(handoff.title),dated);
}
