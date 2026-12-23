import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {openFactCount} from '../ingestion/sales-join';
import {websiteEnquiryBasis} from '../ingestion/source-authority';
import {formBlocked,formFacts,inquiryDisclosure,type FormFacts} from '../prospecting/inquiry-authority';
import {customerSignalSql} from '../signals/test-events';
import {conversationMail} from './conversation-history';
import {broughtAnswers,broughtWaiting} from './brought-letters';
import {askedToStop} from './correspondence';
import {askedToLeave,enquirer,personBlocked,personFacts,projectEnquiries,type Deal,type PersonRow} from './enquiries';
import {fullSeller} from './evidence';
import {lastAnswers} from './mail-since';
import {answerScope,conversationTool} from './prospect-conversation';
import {items,objectSchema,resultSchema,standard,textOrNull} from './records';
import {answerSaved} from './unsent-letters';

/** The deal it came to was decided afterwards, so nobody is waiting on it, unless an answer to its writer c is saved and has not gone. */
const decided=(signal:string)=>`(NOT ${answerSaved('c.id',`${signal}.received_at`)} AND EXISTS(SELECT 1 FROM signal_links l JOIN opportunities o ON o.id=l.record_id WHERE l.signal_id=${signal}.id AND l.record_type='opportunity' AND o.closed_at>=${signal}.received_at)
   AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN opportunities o ON o.id=l.record_id WHERE l.signal_id=${signal}.id AND l.record_type='opportunity' AND o.lifecycle='open'))`;
const unanswered=(contact:string,at:string)=>`COALESCE((SELECT a.at FROM answers a WHERE a.contact_id=${contact}),'')<${at}`;
/** A handoff on its deal cites it and is done, or says when to come back to it. */
const planned=(signal:string,now:string)=>`EXISTS(SELECT 1 FROM signal_links l JOIN handoff_tasks h ON h.opportunity_id=l.record_id AND (h.status='completed' OR h.status='open' AND h.due_at>'${now}')
   JOIN json_each((SELECT json_extract(t.payload_json,'$.evidence') FROM timeline_entries t WHERE t.source='orbit-handoff' AND json_extract(t.payload_json,'$.handoffId')=h.id
    ORDER BY t.recorded_at DESC,t.id DESC LIMIT 1)) cited ON cited.value=${signal}.id
   WHERE l.signal_id=${signal}.id AND l.record_type='opportunity')`;
/** Everything people sent that nobody has answered yet. Spam never becomes a signal, so it is never here. */
const waiting=(now=new Date().toISOString())=>`WITH answers AS MATERIALIZED (${lastAnswers}),
 ${broughtWaiting(now)},
 waiting AS (
  SELECT CASE WHEN s.linking_basis='${websiteEnquiryBasis}' THEN 'enquiry' ELSE 'form' END AS kind,s.id,c.id AS contact_id,c.name,s.received_at
   FROM signals s ${enquirer}
   WHERE s.type='form.submitted' AND (s.linking_basis='${websiteEnquiryBasis}' OR substr(s.source_id,1,5)='form:') AND ${customerSignalSql()}
    AND ${unanswered('c.id','s.received_at')} AND NOT ${decided('s')} AND NOT ${planned('s',now)}
    AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop WHERE stop.contact_id=c.id AND stop.stopped_at>=s.occurred_at)
  UNION ALL
  SELECT 'reply',s.id,c.id,c.name,s.received_at
   FROM signals s JOIN signal_links person ON person.signal_id=s.id AND person.record_type='contact' JOIN contacts c ON c.id=person.record_id AND c.contactability='contactable'
   WHERE s.type='email.replied' AND ${customerSignalSql()} AND json_extract(s.payload_json,'$.data.replyClassification') IS NOT 'automatic'
    AND ${unanswered('c.id','s.received_at')} AND NOT ${decided('s')} AND NOT ${planned('s',now)}
    AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals later ON later.id=l.signal_id WHERE l.record_type='contact' AND l.record_id=c.id
     AND (later.type IN('email.unsubscribed','email.bounced','meeting.booked') AND later.received_at>=s.received_at
       AND (later.type<>'meeting.booked' OR later.occurred_at>=s.occurred_at)
      OR later.type='email.replied' AND (later.received_at,later.id)>(s.received_at,s.id)))
  UNION ALL
  SELECT 'unlinked',u.id,c.id,c.name,u.occurred_at FROM unlinked_replies u JOIN contacts c ON c.email_key=lower(trim(u.sender)) AND c.contactability='contactable' WHERE u.opportunity_id IS NULL
  UNION ALL
  SELECT 'brought',id,contact_id,name,at FROM brought_waiting)`;
interface Waiting {kind:'enquiry'|'form'|'reply'|'unlinked'|'brought';id:string;contact_id:string|null;name:string|null;received_at:string}

const hours=(since:string)=>Math.max(0,Math.round((Date.now()-Date.parse(since))/360_000)/10);

/** How many people wait, and for how long the first of them has. */
export async function waitingNow(db:D1Database){
 const row=await db.prepare(`${waiting()} SELECT count(*) AS total,min(received_at) AS oldest FROM waiting`).first<{total:number;oldest:string|null}>();
 return {total:row!.total,longest_wait_hours:row!.oldest?hours(row!.oldest):null};
}

type Answer={why_not:string}|{answer_with:Record<string,string|null>};
interface Detail {opportunity_ids:string[];answer:Answer}

/** For submissions of Orbit's own forms by signal id: the call that answers each, or why this person's agent cannot. */
export async function formAnswers(db:D1Database,ids:string[],person:string){
 const {results}=await db.prepare(`SELECT s.id,${personFacts('0')},
   lower(trim(c.email))=lower(trim(json_extract(s.payload_json,'$.values.email'))) AS same_address,
   ${formFacts('c.id','?2')}
  FROM signals s ${enquirer} WHERE s.id IN(SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids),inquiryDisclosure).all<PersonRow&FormFacts&{id:string}>();
 return Promise.all(results.map(async row=>{
  const deals=JSON.parse(row.deals) as Deal[],deal=deals.find(deal=>deal.lifecycle==='open'&&deal.owner_id===person);
  const why_not=formBlocked(row)??personBlocked(row,deals,person)??(await askedToStop(db,row.contact_id!)?askedToLeave:null);
  return [row.id,{opportunity_ids:deals.map(deal=>deal.id),answer:why_not?{why_not}:{answer_with:{tool:'orbit.prospects.contact',evidence_id:row.id,opportunity_id:deal!.id,contact_id:row.contact_id}}}] as [string,Detail];
 }));
}

async function replies(db:D1Database,ids:string[],person:string,scopes:readonly string[]){
 const missing=[conversationTool.scope,answerScope].find(scope=>!scopes.includes(scope));
 const {results}=await db.prepare(`WITH ${conversationMail} SELECT s.id,c.id AS contact_id,
   (SELECT json_group_array(json_object('id',o.id,'lifecycle',o.lifecycle,'owner_id',o.owner_id) ORDER BY o.lifecycle='open' DESC,o.lifecycle='won' DESC,o.updated_at DESC)
    FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=c.id) AS deals,
   (SELECT json_object('id',m.id,'by',m.operator_id) FROM mail m WHERE m.contact_id=c.id AND m.state IN('accepted','delivered') ORDER BY m.approved_at DESC,m.id LIMIT 1) AS last,
   EXISTS(SELECT 1 FROM unlinked_replies u WHERE u.opportunity_id IS NULL AND lower(trim(u.sender))=c.email_key) AS unread
  FROM signals s JOIN signal_links person ON person.signal_id=s.id AND person.record_type='contact' JOIN contacts c ON c.id=person.record_id
  WHERE s.id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<{id:string;contact_id:string;deals:string;last:string|null;unread:number}>();
 return Promise.all(results.map(async row=>{
  const deals=JSON.parse(row.deals) as Deal[],deal=deals.find(deal=>deal.owner_id===person),last=row.last?JSON.parse(row.last) as {id:string;by:string}:null;
  const why_not=await askedToStop(db,row.contact_id)?askedToLeave
   :row.unread?'Another letter from this person is not linked to them yet. A person links it under Review, Unlinked replies.'
   :!last?'Orbit holds no email to this person that this answers. A person writes this one.'
   :last.by!==person?'Another seller wrote the last email to this person, so that seller answers.'
   :!deal?'None of this person’s deals is yours. Its owner answers, or a person assigns the deal to you.'
   :missing?`Your access does not include ${missing}, which an answer needs. Ask the person who connected you to grant it.`:null;
  return [row.id,{opportunity_ids:deals.map(deal=>deal.id),answer:why_not?{why_not}:{answer_with:{tool:'orbit.prospects.continue',reply_signal_id:row.id,message_id:last!.id,opportunity_id:deal!.id,contact_id:row.contact_id}}}] as [string,Detail];
 }));
}

async function details(db:D1Database,rows:Waiting[],ctx:ToolContext){
 const ids=(kind:Waiting['kind'])=>rows.filter(row=>row.kind===kind).map(row=>row.id),person=ctx.person.id;
 const [brought,website,own,letters]=await Promise.all([broughtAnswers(db,rows.filter(row=>row.kind==='brought')),
  ids('enquiry').length?projectEnquiries(db,ids('enquiry'),ctx):[],ids('form').length?formAnswers(db,ids('form'),person):[],ids('reply').length?replies(db,ids('reply'),person,ctx.scopes):[]]);
 return new Map<string,Detail>([...brought,...own,...letters,...website.map(item=>
  [item.id,{opportunity_ids:item.opportunity_ids,answer:'why_not' in item?{why_not:item.why_not!}:{answer_with:item.answer_with}}] as [string,Detail])]);
}

/** SIGNAL-009, PROSPECT-003: one cheap read of who is waiting for the company. */
export function waitingTools(bindings:PlatformBindings){
 const db=bindings.DB;
 return [defineTool({
  name:'orbit.waiting.list',title:'See who is waiting for an answer',
  description:'Call this at the start of every turn. Lists enquiries (website tools and Orbit’s own forms) and replies that nobody has answered yet, oldest first, with how long each has waited, whether you can answer it now, and with what call or why not. A form that has since changed or been taken down does not close what people asked through it. An answer goes at any time, also at the weekend. '
   +'Pass the last as_of as since for only what arrived after it; total still counts everything waiting. Read the words first: orbit.enquiries.read for kind enquiry, orbit.forms.submissions for form, orbit.signals.read for reply. kind unlinked is a letter a person has to link first. kind brought is a person’s last letter in the history from another CRM with no email to them after it, listed when it is at most 30 days old or they are on an open deal: read it with orbit.records.history of the contact. '
   +'One email answers everything the person sent before it, so cover all their items in it. An item leaves the list when it is answered, the person books, stops or is refused, or its deal closes after it came and no answer is saved. A saved answer keeps it here until it is sent or discarded. When it needs no email, or not yet, cite its id in a handoff on its open deal (orbit.handoffs.upsert): completed when it is dealt with, open with a future dueAt when you will come back to it. '
   +'An offer sent from another tool does not take an item off, since the person may have asked for more than the offer covers: compare the two. '
   +'open_facts counts calls, offers and payments from other tools that nobody could place on a deal yet. Settle those first in orbit.sales.list: somebody here may already have booked from another address.',
  scope:'signals:read',readOnly:true,classes:['standard'],clauses:['SIGNAL-009','PROSPECT-003'],untrusted:true,
  inputSchema:objectSchema({since:{type:'string',minLength:20,maxLength:35,format:'date-time'},limit:{type:'integer',minimum:1,maximum:50}},[]),
  outputSchema:resultSchema({waiting:items,open_facts:{type:'integer'},total:{type:'integer'},longest_wait_hours:{type:['number','null']},more:{type:'boolean'},as_of:textOrNull}),
  classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
  run:async(args,ctx)=>{
   await fullSeller(bindings,ctx);
   const as_of=new Date(ctx.now()).toISOString(),limit=Number(args.limit??20),since=args.since?new Date(String(args.since)).toISOString():'';
   const [all,open_facts,{results}]=await Promise.all([waitingNow(db),openFactCount(db),
    db.prepare(`${waiting()} SELECT * FROM waiting WHERE received_at>? ORDER BY received_at,id LIMIT ?`).bind(since,limit+1).all<Waiting>()]);
   const rows=results.slice(0,limit),found=await details(db,rows,ctx);
   return {result:{waiting:rows.map(row=>{
    const {opportunity_ids,answer}=found.get(row.id)??{opportunity_ids:[],answer:{why_not:'Nobody has linked this letter to the person yet, so nobody has read it here. A person links it under Review, Unlinked replies.'}};
    return {...row,opportunity_ids,waited_hours:hours(row.received_at),can_answer:'answer_with' in answer,...answer};
   }),open_facts,...all,more:results.length>limit,as_of}};
  },
 })];
}
