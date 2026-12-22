import {websiteEnquiryBasis} from './source-authority';

const messages=['outbound_messages','record_mail_outbound_messages'].map(table=>
 `SELECT id,contact_id,opportunity_id,state,approved_at,updated_at FROM ${table}`).join(' UNION ALL ');
/** Rows since the enquiry arrived. A deal that closed before it is history, not its outcome. */
const facts=`SELECT e.id,e.source_event_id,e.received_at,
  (SELECT reason FROM unlinked_signals WHERE signal_id=e.id AND resolved_at IS NULL) AS held,
  (SELECT json_group_array(json_object('id',o.id,'lifecycle',o.lifecycle,'closedAt',o.closed_at)) FROM signal_links l JOIN opportunities o ON o.id=l.record_id
   WHERE l.signal_id=e.id AND l.record_type='opportunity' AND (o.lifecycle='open' OR o.closed_at>=e.received_at)) AS deals,
  (SELECT json_group_array(json_object('state',m.state,'updatedAt',m.updated_at,
     'acceptedAt',(SELECT min(t.recorded_at) FROM timeline_entries t WHERE t.kind='message.accepted' AND json_extract(t.payload_json,'$.messageId')=m.id))
     ORDER BY m.approved_at) FROM (${messages}) m
   WHERE m.approved_at>=e.received_at AND m.state NOT IN('draft','cancelled')
    AND m.contact_id IN(SELECT record_id FROM signal_links WHERE signal_id=e.id AND record_type='contact')
    AND (m.opportunity_id IS NULL OR m.opportunity_id IN(SELECT record_id FROM signal_links WHERE signal_id=e.id AND record_type='opportunity'))) AS mail,
  (SELECT min(s.occurred_at) FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact'
   WHERE s.type='email.sent' AND s.occurred_at>=e.received_at
    AND l.record_id IN(SELECT record_id FROM signal_links WHERE signal_id=e.id AND record_type='contact')) AS mailbox,
  (SELECT min(t.recorded_at) FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id
   WHERE t.kind='draft.sent-by-hand' AND t.recorded_at>=e.received_at AND r.record_type='opportunity'
    AND lower(json_extract(t.payload_json,'$.recipient'))=lower(json_extract(e.payload_json,'$.email'))
    AND r.record_id IN(SELECT record_id FROM signal_links WHERE signal_id=e.id AND record_type='opportunity')) AS by_hand,
  (SELECT json_object('type',s.type,'at',s.occurred_at) FROM signals s
   WHERE s.type IN('meeting.booked','meeting.completed','meeting.cancelled') AND s.received_at>=e.received_at
    AND EXISTS(SELECT 1 FROM signal_links l JOIN signal_links mine ON mine.signal_id=e.id AND mine.record_type=l.record_type AND mine.record_id=l.record_id
     WHERE l.signal_id=s.id AND l.record_type IN('contact','opportunity'))
   ORDER BY s.occurred_at DESC,s.received_at DESC,s.id DESC LIMIT 1) AS meeting
 FROM signals e`;
interface Facts {id:string;source_event_id:string;received_at:string;held:string|null;deals:string;mail:string;mailbox:string|null;by_hand:string|null;meeting:string|null}
type Answer={status:'none'|'sending'|'unconfirmed'|'failed'|'bounced'|'accepted'|'delivered'|'recorded';by?:'orbit'|'mailbox'|'person';at?:string};
export interface EnquiryOutcome {
 enquiryId:string;state:'received'|'held'|'answered'|'booked'|'won'|'lost';receivedAt:string;
 answer:Answer;booked:{at:string}|null;closed:{result:'won'|'lost';at:string|null}|null;
}

/** Each fact keeps its own evidence: provider acceptance is not delivery, and a person's word is marked as theirs. */
function outcome(row:Facts):EnquiryOutcome{
 const deals=JSON.parse(row.deals) as {id:string;lifecycle:string;closedAt:string|null}[],mail=JSON.parse(row.mail) as {state:string;updatedAt:string;acceptedAt:string|null}[];
 const meeting=row.meeting?JSON.parse(row.meeting) as {type:string;at:string}:null;
 const sent=mail.find(m=>m.state==='delivered'&&m.acceptedAt)??mail.find(m=>m.state==='accepted'&&m.acceptedAt),last=mail.at(-1);
 const answer:Answer=sent?{status:sent.state as 'accepted'|'delivered',by:'orbit',at:sent.acceptedAt!}
  :row.mailbox?{status:'recorded',by:'mailbox',at:row.mailbox}:row.by_hand?{status:'recorded',by:'person',at:row.by_hand}
  :last?{status:last.state==='bounced'||last.state==='failed'?last.state:last.state==='queued'||last.state==='scheduled'?'sending':'unconfirmed',by:'orbit',at:last.updatedAt}:{status:'none'};
 // Several deals agree on a result or have none: Orbit does not choose one for the sender.
 const results=new Set(deals.map(deal=>deal.lifecycle)),result=results.size===1?deals[0]!.lifecycle:null;
 const closed=result==='won'||result==='lost'?{result,at:deals.map(deal=>deal.closedAt).sort().at(-1)??null} as const:null;
 const booked=meeting&&meeting.type!=='meeting.cancelled'?{at:meeting.at}:null;
 const answered=['accepted','delivered','recorded'].includes(answer.status);
 return {enquiryId:row.source_event_id,state:closed?.result??(booked?'booked':answered?'answered':row.held?'held':'received'),receivedAt:row.received_at,answer,booked,closed};
}

export async function enquiryOutcomes(db:D1Database,signalIds:string[]):Promise<Map<string,EnquiryOutcome>>{
 const rows=(await db.prepare(`${facts} WHERE e.id IN(SELECT value FROM json_each(?)) AND e.linking_basis='${websiteEnquiryBasis}'`).bind(JSON.stringify(signalIds)).all<Facts>()).results;
 return new Map(rows.map(row=>[row.id,outcome(row)]));
}

/** For the sending tool: its own enquiries by its own ids, with no personal data and no Orbit record ids.
 * An id this source never sent is unknown, whether or not another source sent it. */
export async function sourceOutcomes(db:D1Database,source:string,eventIds:string[]){
 const rows=(await db.prepare(`${facts} WHERE e.source_id=? AND e.source_event_id IN(SELECT value FROM json_each(?)) AND e.linking_basis='${websiteEnquiryBasis}'`).bind(source,JSON.stringify(eventIds)).all<Facts>()).results;
 const found=new Map(rows.map(row=>[row.source_event_id,outcome(row)]));
 return eventIds.map(eventId=>{
  const known=found.get(eventId);if(!known)return {eventId,state:'unknown' as const,at:null};
  const {state,receivedAt,answer,booked,closed}=known;
  return {eventId,state,at:closed?closed.at:state==='booked'?booked!.at:state==='answered'?answer.at!:receivedAt};
 });
}
