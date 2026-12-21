import {payloadHash} from '../../platform/source-security';
import {check} from '../access/errors';
import {evidenceLimit} from './enquiry-evidence';

export interface CohortWindow {from:string; to:string; asOf:string}
export interface EvidenceRow {kind:'submission'|'mail'|'reply'; data:string}
type Link = 'linked'|'missing_publication'|'missing_signal'|'missing_contact'|'ambiguous_contact'
  |'no_opportunity'|'ambiguous_opportunity'|'missing_relationship';
type Flag = 0|1|null;
interface Receipt {
  id:string; operation_id:string; created_at:string; review_required:number;
  signal_id:string|null; contact_id:string|null; opportunityId:string|null; link:Link;
  formRevision:number|null; publicationStateNow:string|null; createOpportunity:Flag; createdOpportunity:Flag;
  basisAccepted:Flag; contactabilityNow:string|null;
}
interface Pair {contact_id:string; opportunityId:string}
interface Message extends Pair {
  messageId:string; draftId:string|null; revision:number; store:'opportunity'|'record'; approvedAt:string;
  acceptedAt:string|null; deliveredAt:string|null; failedAt:string|null;
  acceptanceEntryId:string|null; deliveryEntryId:string|null; deliveryOccurredAt:string|null;
}
interface Reply extends Pair {
  signalId:string; receivedAt:string; occurredAt:string|null; testimony:number; links:number;
  eventId:string|null; receipt:string|null; matches:number; messageId:string|null;
}

const flag = (value:Flag) => value===null ? null : value===1;
export const pairKey = ({contact_id,opportunityId}:Pair) => JSON.stringify([contact_id,opportunityId]);
export function conversation() {
  return {messages:[] as Message[], replies:[] as Reply[]};
}

interface HumanReply {
  signalId:string; receivedAt:string; occurredAt:string|null; messageId:string|null;
  attribution:'matched'|'ambiguous'|'unmatched';
}

export async function outcomes({messages,replies}:ReturnType<typeof conversation>,humanReplies?:HumanReply[]) {
  const accepted = messages.filter(m=>m.acceptedAt!==null).sort((a,b)=>a.acceptedAt!.localeCompare(b.acceptedAt!));
  const ambiguousFirst = accepted.length>1 && accepted[0].acceptedAt===accepted[1].acceptedAt;
  const first = ambiguousFirst ? null : accepted[0];
  const matched = [];
  let operatorReports=0, ambiguousReplies=0, unmatchedReplies=0;
  for (const reply of replies) {
    if (reply.testimony) {operatorReports++;continue;}
    if (reply.links!==2) {ambiguousReplies++;continue;}
    const {signalId,messageId,receivedAt,occurredAt}=reply;
    const verified=reply.eventId && reply.receipt && reply.receipt==='reply:'+await payloadHash(reply.eventId);
    const attribution=reply.matches>1 ? 'ambiguous' : verified && reply.matches===1 && messageId ? 'matched' : 'unmatched';
    if (attribution==='ambiguous') ambiguousReplies++;
    else if (attribution==='unmatched') unmatchedReplies++;
    else matched.push({signalId,messageId,receivedAt,occurredAt});
    // A verified human signal is actionable evidence even if no single
    // message can be credited. Only the separate sensitive read has text.
    if (verified) humanReplies?.push({signalId,receivedAt,occurredAt,attribution,
      messageId:attribution==='matched' ? messageId : null});
  }
  matched.sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt)||a.signalId.localeCompare(b.signalId));
  return {
    firstOutreach:first ? {
      messageId:first.messageId,draftId:first.draftId,revision:first.revision,acceptedAt:first.acceptedAt,
      delivery:first.failedAt ? (first.deliveredAt?'conflicting':'failed') : first.deliveredAt?'reported':'unknown',
      deliveredAt:first.deliveredAt,failedAt:first.failedAt,
    } : null,
    ambiguousFirst, withoutAcceptance:messages.length-accepted.length,
    firstReply:matched[0]??null,matchedReplies:matched.length,operatorReports,ambiguousReplies,unmatchedReplies,
  };
}

// Only credit outreach approved since intake and accepted strictly later.
// The reference count was computed over *all* retained candidates. Never
// remove an older candidate from a multi-reference reply to make it unique.
async function sinceIntake(history:ReturnType<typeof conversation>,start:string) {
  const messages=history.messages.filter(m=>m.approvedAt>=start)
    .map(m=>m.acceptedAt && m.acceptedAt<=start ? {...m,acceptedAt:null} : m);
  const accepted=new Set(messages.filter(m=>m.acceptedAt).map(m=>m.messageId));
  const replies=history.replies.map(r=>r.matches===1 && (!r.messageId || !accepted.has(r.messageId))
    ? {...r,matches:0} : r);
  const humanReplies:HumanReply[]=[];
  const result=await outcomes({messages,replies},humanReplies);
  humanReplies.sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt)||a.signalId.localeCompare(b.signalId));
  const credited=humanReplies.filter(r=>r.attribution==='matched');
  // An ID provides deterministic display order, not evidence of which
  // reply arrived first. Each independently verified match still counts.
  const ambiguousFirstReply=credited.length>1 && credited[0].receivedAt===credited[1].receivedAt;
  return {...result,firstReply:ambiguousFirstReply ? null : result.firstReply,ambiguousFirstReply,humanReplies};
}

// Bind every page to the same authorized set. Only the bounded, visible
// projections participate. No prior roster is stored or accepted as input.
export async function cohortSnapshot(formId:string,window:CohortWindow,rows:EvidenceRow[]) {
  if (rows.length>evidenceLimit) return null;
  const ids=rows.filter(r=>r.kind==='submission').map(r=>JSON.parse(r.data).id as string).sort();
  const roster=await payloadHash(JSON.stringify([formId,window.from,window.to,window.asOf,ids]));
  const facts=rows.map(r=>r.kind+':'+r.data).sort();
  return {roster,evidence:await payloadHash(JSON.stringify([roster,facts]))};
}

// The earliest receipt on each exact person/deal pair anchors its history.
// Aggregate deals independently: a deal can have more than one enquirer.
export async function enquiryCohort(formId:string,window:CohortWindow,rows:EvidenceRow[],
  snapshot:Awaited<ReturnType<typeof cohortSnapshot>>,limit:number,before?:string) {
  const scope={formId,...window,visibility:'workspace',evidenceLimit,snapshot};
  if (!snapshot) return {submissions:[],nextBefore:null,
    cohort:{...scope,totals:null,coverage:{complete:false,visibleComplete:false,reason:'narrow_window'}}};

  const receipts:Receipt[]=[], conversations=new Map<string,ReturnType<typeof conversation>>();
  for (const {kind,data} of rows) {
    const item=JSON.parse(data);
    if (kind==='submission') {receipts.push(item);continue;}
    const key=pairKey(item), history=conversations.get(key)??conversation();
    if (kind==='mail') history.messages.push(item);
    else history.replies.push(item);
    conversations.set(key,history);
  }
  receipts.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));

  const anchors=new Map<string,string>(), deals=new Set<string>(), created=new Set<string>();
  const reached=new Set<string>(), replied=new Set<string>();
  const gaps={
    missing_publication:0,missing_signal:0,missing_contact:0,ambiguous_contact:0,
    no_opportunity:0,ambiguous_opportunity:0,missing_relationship:0,
    basisNotAccepted:0,basisUnknown:0,doNotContactNow:0,
    withoutAcceptance:0,ambiguousFirst:0,ambiguousFirstReply:0,deliveryUnknown:0,deliveryFailed:0,
    operatorReports:0,ambiguousReplies:0,unmatchedReplies:0,
  };
  let matchedReplies=0, delivered=0, answeredPairs=0;
  const details=[];
  for (const row of receipts) {
    if (row.basisAccepted===0) gaps.basisNotAccepted++;
    if (row.basisAccepted===null) gaps.basisUnknown++;
    if (row.contactabilityNow==='do_not_contact') gaps.doNotContactNow++;
    const {opportunityId,contact_id}=row;
    let repeatOf=null, evidence=null;
    if (row.link!=='linked') gaps[row.link]++;
    else if (opportunityId && contact_id) {
      deals.add(opportunityId);
      if (row.createdOpportunity) created.add(opportunityId);
      const key=pairKey({opportunityId,contact_id});
      repeatOf=anchors.get(key)??null;
      if (!repeatOf) {
        anchors.set(key,row.id);
        evidence=await sinceIntake(conversations.get(key)??conversation(),row.created_at);
        if (evidence.firstOutreach || evidence.ambiguousFirst) reached.add(opportunityId);
        if (evidence.ambiguousFirst) gaps.ambiguousFirst++;
        if (evidence.ambiguousFirstReply) gaps.ambiguousFirstReply++;
        const delivery=evidence.firstOutreach?.delivery;
        if (delivery==='reported') delivered++;
        if (delivery==='unknown' || delivery==='conflicting') gaps.deliveryUnknown++;
        if (delivery==='failed') gaps.deliveryFailed++;
        if (evidence.matchedReplies) {replied.add(opportunityId);answeredPairs++;}
        matchedReplies+=evidence.matchedReplies;
        for (const metric of ['withoutAcceptance','operatorReports','ambiguousReplies','unmatchedReplies'] as const)
          gaps[metric]+=evidence[metric];
      }
    }
    details.push({...row,createOpportunity:flag(row.createOpportunity),createdOpportunity:flag(row.createdOpportunity),
      basisAccepted:flag(row.basisAccepted),repeatOf,evidence});
  }

  details.reverse();
  const offset=before ? details.findIndex(row=>row.id===before)+1 : 0;
  check(!before || offset>0,'Use a receipt cursor from this form and window.');
  const submissions=details.slice(offset,offset+limit);
  const totals={
    enquiries:receipts.length, opportunities:deals.size, createdOpportunities:created.size,
    firstOutreach:reached.size, repliedOpportunities:replied.size, matchedReplies,
    pairs:anchors.size,firstOutreachDeliveredPairs:delivered,
  };
  const coverage={...gaps,noRecordedOutreach:deals.size-reached.size,noMatchedReply:reached.size-replied.size};
  const visibleComplete=anchors.size>0 && answeredPairs===anchors.size && delivered===anchors.size
    && Object.values(coverage).every(n=>n===0);
  return {submissions,nextBefore:offset+limit<details.length?submissions.at(-1)!.id:null,
    cohort:{...scope,totals,coverage:{complete:false,reason:'retained_records_only',visibleComplete,...coverage}}};
}
