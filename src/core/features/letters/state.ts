import {conversationMail} from '../agent-door/conversation-history';
import {staleDraftReason} from '../outreach/stop-reason';
import type {LetterData,LetterState} from './contract';
import {expiredNext,expiredWords,originFields} from './origin';
import {mayWrite,type Hold} from './permission';

interface Row {
  id:string;source_id:string;source:string;event_id:string;subject:string;data:string;received_at:string;
  waiting:number;contact_id:string|null;opportunity_id:string|null;
  draft_id:string|null;is_stale:number|null;stale_reason:string|null;draft_updated:string|null;
  discarded_at:string|null;by_hand:string|null;approval:string|null;
  message_id:string|null;message_state:string|null;failure:string|null;message_updated:string|null;has_link:number|null;accepted_at:string|null;answered_at:string|null;
}
interface Outcome {state:LetterState;at?:string;reason?:string;next?:string}
export type LetterFilter={source:string;events:string[]}|{id:string}|{contact:string|null;before:string|null;limit:number};

function filtered(filter:LetterFilter) {
  if('events' in filter)return {where:'s.source_id=? AND s.source_event_id IN(SELECT value FROM json_each(?))',limit:50,values:[filter.source,JSON.stringify(filter.events)]};
  if('id' in filter)return {where:'s.id=?',limit:1,values:[filter.id]};
  return {limit:filter.limit,values:[...(filter.contact?[filter.contact]:[]),...(filter.before?[filter.before]:[])],
    where:['1=1',...(filter.contact?["EXISTS(SELECT 1 FROM timeline_entry_records r WHERE r.timeline_entry_id=s.id AND r.record_type='contact' AND r.record_id=?)"]:[]),
      ...(filter.before?['s.id<?']:[])].join(' AND ')};
}

/** Entries about this letter's draft, found through the contact they stand on. */
const entry=(kind:string)=>`(SELECT max(t.recorded_at) FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
  WHERE r.record_type='contact' AND r.record_id=l.contact_id AND t.kind='${kind}' AND json_extract(t.payload_json,'$.draftId')=l.id)`;

async function rows(db:D1Database,filter:LetterFilter,now:string) {
  const {where,limit,values}=filtered(filter);
  const sql=`WITH ${conversationMail},l AS (SELECT s.id,s.source_id,s.source_event_id AS event_id,s.subject,s.payload_json,s.received_at,
      (SELECT record_id FROM timeline_entry_records WHERE timeline_entry_id=s.id AND record_type='contact' LIMIT 1) AS contact_id,
      (SELECT record_id FROM timeline_entry_records WHERE timeline_entry_id=s.id AND record_type='opportunity' LIMIT 1) AS deal_id,
      (SELECT id FROM mail WHERE draft_id=s.id ORDER BY approved_at DESC,id DESC LIMIT 1) AS message
      FROM signals s WHERE s.type='client.letter' AND ${where} ORDER BY s.id DESC LIMIT ${limit})
    SELECT l.id,l.source_id,coalesce(ss.name,l.source_id) AS source,l.event_id,l.subject,json_extract(l.payload_json,'$.data') AS data,l.received_at,l.contact_id,
      EXISTS(SELECT 1 FROM unlinked_signals u WHERE u.signal_id=l.id AND u.resolved_at IS NULL) AS waiting,
      coalesce(d.opportunity_id,x.history_opportunity_id,l.deal_id) AS opportunity_id,
      d.id AS draft_id,d.is_stale,d.stale_reason,d.updated_at AS draft_updated,
      ${entry('draft.discarded')} AS discarded_at,${entry('draft.sent-by-hand')} AS by_hand,
      (SELECT id FROM agent_door_approvals a WHERE a.state='pending' AND json_extract(a.saved,'$.args.id')=l.id AND unixepoch(json_extract(a.saved,'$.expires_at'))>unixepoch(?) LIMIT 1) AS approval,
      m.id AS message_id,m.state AS message_state,coalesce(o.failure,rm.failure) AS failure,m.updated_at AS message_updated,
      instr(m.body,json_extract(l.payload_json,'$.data.link'))>0 AS has_link,
      (SELECT min(t.recorded_at) FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id AND t.kind='message.accepted'
        WHERE r.record_type='contact' AND r.record_id=m.contact_id AND json_extract(t.payload_json,'$.messageId')=m.id) AS accepted_at,
      (SELECT min(a.received_at) FROM signal_links k JOIN signals a ON a.id=k.signal_id AND a.type='email.replied' AND a.received_at>=m.approved_at
        WHERE k.record_type='contact' AND k.record_id=m.contact_id AND instr(coalesce(json_extract(a.payload_json,'$.data.references'),''),m.message_id)>0) AS answered_at
    FROM l LEFT JOIN signal_sources ss ON ss.id=l.source_id LEFT JOIN record_mail_drafts d ON d.id=l.id
    LEFT JOIN record_mail_context x ON x.draft_id=d.id LEFT JOIN mail m ON m.id=l.message
    LEFT JOIN outbound_messages o ON o.id=m.id LEFT JOIN record_mail_outbound_messages rm ON rm.id=m.id ORDER BY l.id DESC`;
  return (await db.prepare(sql).bind(...values,now).all<Row>()).results;
}

const writeAgain='Write it again with orbit.drafts.create and this letter_id, keeping the link, or let a person review the draft in Orbit.';
const submit='Read the draft with orbit.drafts.read, then submit it with orbit.prospects.continue (or orbit.prospects.contact for a first email). Company policy decides whether a person approves it.';

/** A message that left Orbit, or may have. Only the sender's own acceptance makes a letter sent. */
function submitted(row:Row):Outcome|null {
  switch(row.message_state) {
    case 'accepted':case 'delivered':
      if(!row.accepted_at)return {state:'unknown',reason:'The message has no acceptance evidence.'};
      if(!row.has_link)return {state:'unknown',reason:'An email was sent from this draft, but without the letter’s link.'};
      if(row.answered_at)return {state:'answered',at:row.answered_at};
      return {state:'sent',at:row.accepted_at};
    case 'bounced':return {state:'refused',at:row.message_updated!,reason:'The address refused the letter.',next:'Leave the address to a person.'};
    case 'queued':case 'reconciling':case 'delivery-unknown':
      return {state:'unknown',reason:'The letter was handed to the mail provider and no answer is recorded yet.',next:'Read it again later. Do not send it a second time.'};
    default:return null;
  }
}

function outcome(row:Row,hold:Hold|null,halted:string|null,now:string):Outcome {
  const data=JSON.parse(row.data) as LetterData,message=submitted(row);
  if(row.waiting)return {state:'held',at:row.received_at,reason:'No single contact in Orbit has this email address, so nobody was drafted a letter.',
    next:'A person says who it is for in Orbit: Review, Events without a record.'};
  if(message)return message;
  if(row.by_hand)return {state:'unknown',reason:'A person says they sent it from their own mailbox. Orbit has no evidence of its own.'};
  if(hold?.state==='refused')return {state:'refused',reason:hold.reason,next:'Leave them alone. Only a person can lift a stop, in Orbit.'};
  if(data.expiresAt&&Date.parse(data.expiresAt)<=Date.parse(now))
    return {state:'held',at:new Date(data.expiresAt).toISOString(),reason:expiredWords({source:row.source,expires_at:data.expiresAt}),next:expiredNext};
  if(row.message_state==='scheduled')return {state:'held',at:row.message_updated!,reason:'A person scheduled it for later.'};
  if(row.message_state==='draft'||row.message_state==='failed')return {state:'held',at:row.message_updated!,
    reason:`Sending stopped: ${row.failure??'the provider did not accept it'}`,next:'A person can review and retry it in Orbit.'};
  if(!row.draft_id)return {state:'held',...(row.discarded_at?{at:row.discarded_at}:{}),reason:row.discarded_at?'Its draft was discarded.':'It has no draft yet.',
    next:'If it should still go out, save it with orbit.drafts.create and this letter_id.'};
  // One stored reason covers a reply, a booked meeting and a stop. A stop was already answered above.
  if(row.is_stale)return {state:'held',at:row.draft_updated!,next:writeAgain,reason:`Its draft is out of date: ${row.stale_reason==='Customer stop event'
    ?'the customer has written or booked a meeting since':staleDraftReason(row.stale_reason)??'the customer context changed'}.`};
  if(hold)return {state:'held',reason:hold.reason,next:'Settle that first. The draft is kept.'};
  if(halted)return {state:'held',reason:halted,next:'A person lifts it. The draft is kept.'};
  if(row.approval)return {state:'held',reason:'It waits for a person’s approval.',next:'A person decides it in Orbit, Agents, Approvals.'};
  // Sending limits and hours are checked when it is submitted; the draft itself waits for nobody.
  return {state:'received',at:row.received_at,next:submit};
}

/** Letters with what is known of each now. Nothing here is stored, so nothing here can go stale. */
export async function readLetters(db:D1Database,filter:LetterFilter) {
  const now=new Date().toISOString(),found=await rows(db,filter,now);
  if(!found.length)return [];
  const switches=await db.prepare(`SELECT EXISTS(SELECT 1 FROM bs_settings WHERE stopped<>0) AS stopped,
    EXISTS(SELECT 1 FROM agent_door_state WHERE local_paused<>0 OR json_extract(envelope,'$.paused')<>0) AS paused`).first<{stopped:number;paused:number}>();
  const halted=switches?.stopped?'The company has stopped its agents’ work.':switches?.paused?'Agents are paused.':null;
  const people=[...new Set(found.filter(row=>!submitted(row)).flatMap(row=>row.contact_id??[]))];
  const holds=new Map(await Promise.all(people.map(async id=>[id,await mayWrite(db,id)] as const)));
  return found.map(row=>({
    id:row.id,source_id:row.source_id,source:row.source,event_id:row.event_id,received_at:row.received_at,subject:row.subject,
    ...originFields(JSON.parse(row.data) as LetterData),
    contact_id:row.contact_id,opportunity_id:row.opportunity_id,draft_id:row.draft_id,
    ...(row.message_id?{message_id:row.message_id}:{}),
    ...outcome(row,(row.contact_id&&holds.get(row.contact_id))||null,halted,now),
  }));
}
export type Letter=Awaited<ReturnType<typeof readLetters>>[number];
