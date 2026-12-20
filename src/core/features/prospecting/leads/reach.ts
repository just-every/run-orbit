import {conversation,outcomes,pairKey,type CohortWindow} from '../../forms/enquiry-cohort';
import {evidenceLimit} from '../../forms/enquiry-evidence';
import {payloadHash} from '../../../platform/source-security';
import {check} from '../../access/errors';

export interface ReachRow {kind:'lead'|'mail'|'reply'; data:string}
interface Lead {
  leadId:string; addedAt:string; source:string; companyId:string; contactId:string|null; opportunityId:string|null;
  link:'linked'|'missing_contact'|'ambiguous_contact'|'no_opportunity'|'ambiguous_opportunity'|'missing_relationship'|'changed_link';
}
type History = ReturnType<typeof conversation>;
type Message = History['messages'][number];
type Page = {limit:number; afterLead?:string; supplyOpportunityId?:string};

function reference(message:Message) {
  const {store,messageId,draftId,revision,acceptedAt,deliveredAt,failedAt}=message;
  const {acceptanceEntryId,deliveryEntryId,deliveryOccurredAt}=message;
  return {store,messageId,draftId,revision,acceptanceEntryId,acceptedAt,deliveryEntryId,deliveryOccurredAt,deliveredAt,failedAt};
}

// The query starts at the earliest intake for this pair. A later source
// cannot inherit an earlier message, including a later reply to that message.
async function evidenceAfter(history:History,addedAt:string) {
  const messages=history.messages.filter(m=>m.approvedAt>=addedAt)
    .map(m=>m.acceptedAt && m.acceptedAt<=addedAt ? {...m,acceptedAt:null} : m);
  const accepted=new Map(messages.filter(m=>m.acceptedAt).map(m=>[m.messageId,m]));
  const replies=history.replies.filter(r=>r.receivedAt>addedAt).map(r=>
    r.matches===1 && !accepted.has(r.messageId!) ? {...r,matches:0} : r);
  const result=await outcomes({messages,replies});
  const {firstOutreach,firstReply}=result;
  const reports=[...accepted.values()].filter(m=>m.deliveredAt && !m.failedAt)
    .sort((a,b)=>a.deliveredAt!.localeCompare(b.deliveredAt!)||a.messageId.localeCompare(b.messageId));
  const delivery={deliveryUnknown:0,deliveryFailed:0,deliveryConflicting:0};
  for (const m of accepted.values()) {
    if (m.failedAt && m.deliveredAt) delivery.deliveryConflicting++;
    else if (m.failedAt) delivery.deliveryFailed++;
    else if (!m.deliveredAt) delivery.deliveryUnknown++;
  }
  return {...result,...delivery,acceptedMessages:accepted.size,
    firstOutreach:firstOutreach && {...reference(accepted.get(firstOutreach.messageId)!),delivery:firstOutreach.delivery},
    firstDelivery:reports.length ? reference(reports[0]) : null,
    firstReply:firstReply && {...firstReply,outreach:reference(accepted.get(firstReply.messageId!)!)}};
}

type Detail = Lead & {repeatOf:string|null; evidence:Awaited<ReturnType<typeof evidenceAfter>>|null};
const keyFor = (lead:Lead) => pairKey({contact_id:lead.contactId!,opportunityId:lead.opportunityId!});

// Compute the union independently. Neither repeated intake nor two people
// on one opportunity should multiply a deal. Signal counts have their own unit.
function summarize(rows:Detail[]) {
  const pairs=new Set<string>(), deals=new Set<string>(), reached=new Set<string>();
  const delivered=new Set<string>(), replied=new Set<string>();
  const gaps={missing_contact:0,ambiguous_contact:0,no_opportunity:0,ambiguous_opportunity:0,
    missing_relationship:0,changed_link:0,withoutAcceptance:0,ambiguousFirst:0,
    deliveryUnknown:0,deliveryFailed:0,deliveryConflicting:0,operatorReports:0,ambiguousReplies:0,unmatchedReplies:0};
  let matchedReplies=0;
  for (const row of rows) {
    if (row.link!=='linked') {gaps[row.link]++;continue;}
    const {opportunityId:id,evidence}=row;
    if (!id || !evidence || pairs.has(keyFor(row))) continue;
    pairs.add(keyFor(row));
    deals.add(id);
    if (evidence.acceptedMessages) reached.add(id);
    if (evidence.firstDelivery) delivered.add(id);
    if (evidence.firstReply) replied.add(id);
    matchedReplies+=evidence.matchedReplies;
    if (evidence.ambiguousFirst) gaps.ambiguousFirst++;
    for (const key of ['withoutAcceptance','deliveryUnknown','deliveryFailed','deliveryConflicting',
      'operatorReports','ambiguousReplies','unmatchedReplies'] as const) gaps[key]+=evidence[key];
  }
  const total={leads:rows.length,opportunities:deals.size,reached:reached.size,delivered:delivered.size,
    replied:replied.size,matchedReplies};
  const coverage={...gaps,noRecordedOutreach:deals.size-reached.size,noMatchedReply:reached.size-replied.size};
  return {total,coverage:{complete:Object.values(coverage).every(n=>n===0),...coverage}};
}

export async function supplyReach({from,to,asOf}:CohortWindow,rows:ReachRow[],page:Page) {
  const window={from,to,end:'exclusive'}, scope={asOf,visibility:'workspace',evidenceLimit};
  if (rows.length>evidenceLimit) return {window,leads:[],nextLead:null,
    reach:{...scope,total:null,bySource:[],coverage:{complete:false,reason:'narrow_window'}}};

  const leads:Lead[]=[], histories=new Map<string,History>();
  for (const {kind,data} of rows) {
    const item=JSON.parse(data);
    if (kind==='lead') {leads.push(item);continue;}
    const key=pairKey(item), history=histories.get(key)??conversation();
    if (kind==='mail') history.messages.push(item);
    else history.replies.push(item);
    histories.set(key,history);
  }
  leads.sort((a,b)=>a.addedAt.localeCompare(b.addedAt)||a.leadId.localeCompare(b.leadId));
  const anchors=new Map<string,string>(), sources=new Map<string,Detail[]>(), details:Detail[]=[];
  for (const lead of leads) {
    // Source labels are untrusted. Keep a stable group without echoing a mailbox.
    if (lead.source.includes('@')) lead.source='Redacted source '+await payloadHash(lead.source);
    const row:Detail={...lead,repeatOf:null,evidence:null};
    if (lead.link==='linked') {
      const pair=keyFor(lead), anchor=JSON.stringify([lead.source,pair]);
      row.repeatOf=anchors.get(anchor)??null;
      if (!row.repeatOf) {
        anchors.set(anchor,lead.leadId);
        row.evidence=await evidenceAfter(histories.get(pair)??conversation(),lead.addedAt);
      }
    }
    const group=sources.get(lead.source)??[];
    group.push(row);
    sources.set(lead.source,group);
    details.push(row);
  }

  const bySource=Array.from(sources,([source,group])=>({source,...summarize(group)}));
  const reach={...scope,...summarize(details),bySource};
  const filtered=details.filter(row=>!page.supplyOpportunityId || row.opportunityId===page.supplyOpportunityId)
    .sort((a,b)=>a.leadId.localeCompare(b.leadId));
  const start=page.afterLead ? filtered.findIndex(row=>row.leadId===page.afterLead)+1 : 0;
  check(!page.afterLead || start>0,'Use a lead cursor from this comparison and opportunity filter.');
  const result=filtered.slice(start,start+page.limit);
  return {window,reach,leads:result,nextLead:start+page.limit<filtered.length ? result.at(-1)!.leadId : null};
}
