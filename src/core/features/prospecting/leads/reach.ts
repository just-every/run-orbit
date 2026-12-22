import {pairKey,type CohortWindow} from '../../forms/enquiry-cohort';
import {evidenceLimit} from '../../forms/enquiry-evidence';
import {payloadHash} from '../../../platform/source-security';
import {check} from '../../access/errors';
import {evidenceAfter,verifyHistory,type History,type ReplyLink,type VerifiedHistory} from './reach-history';

export interface ReachRow {kind:'lead'|'mail'|'reply'; data:string}
interface Lead {
  leadId:string; addedAt:string; source:string; companyId:string|null; contactId:string|null; opportunityId:string|null;
  link:'linked'|'suppressed'|'missing_contact'|'ambiguous_contact'|'no_opportunity'|'ambiguous_opportunity'|'missing_relationship'|'changed_link';
}
type Page = {
  limit:number; afterLead?:string; supplyOpportunityId?:string;
  includeReplies?:true; afterReply?:string; evidenceVersion?:string;
};

type Detail = Lead & {repeatOf:string|null; evidence:Awaited<ReturnType<typeof evidenceAfter>>['evidence']|null};
const keyFor = (lead:Lead) => pairKey({contact_id:lead.contactId!,opportunityId:lead.opportunityId!});

function population() {
  const deals=new Set<string>(), people=new Set<string>();
  return {
    add(contactId:string,dealId:string) {people.add(contactId);deals.add(dealId);},
    get contacts() {return people.size;},
    get opportunities() {return deals.size;},
  };
}

// Compute the union independently. Neither repeated intake nor two people
// on one opportunity should multiply a deal. Signal counts have their own unit.
function summarize(rows:Detail[]) {
  const pairs=new Set<string>();
  const linked=population(), reached=population(), delivered=population(), replied=population();
  const gaps={suppressed:0,missing_contact:0,ambiguous_contact:0,no_opportunity:0,ambiguous_opportunity:0,
    missing_relationship:0,changed_link:0,pairsWithoutOutreach:0,pairsWithoutReply:0,
    withoutAcceptance:0,ambiguousFirst:0,
    deliveryUnknown:0,deliveryFailed:0,deliveryConflicting:0,operatorReports:0,ambiguousReplies:0,unmatchedReplies:0};
  let matchedReplies=0;
  for (const row of rows) {
    if (row.link!=='linked') {gaps[row.link]++;continue;}
    const {opportunityId:id,contactId,evidence}=row;
    if (!id || !contactId || !evidence || pairs.has(keyFor(row))) continue;
    pairs.add(keyFor(row));
    linked.add(contactId,id);
    if (evidence.acceptedMessages) reached.add(contactId,id);
    else gaps.pairsWithoutOutreach++;
    if (evidence.firstDelivery) delivered.add(contactId,id);
    if (evidence.firstReply) replied.add(contactId,id);
    else if (evidence.acceptedMessages) gaps.pairsWithoutReply++;
    matchedReplies+=evidence.matchedReplies;
    if (evidence.ambiguousFirst) gaps.ambiguousFirst++;
    for (const key of ['withoutAcceptance','deliveryUnknown','deliveryFailed','deliveryConflicting',
      'operatorReports','ambiguousReplies','unmatchedReplies'] as const) gaps[key]+=evidence[key];
  }
  const total={leads:rows.length,opportunities:linked.opportunities,reached:reached.opportunities,
    delivered:delivered.opportunities,replied:replied.opportunities,matchedReplies};
  const coverage={...gaps,noRecordedOutreach:total.opportunities-total.reached,noMatchedReply:total.reached-total.replied};
  const contacts={linked:linked.contacts,reached:reached.contacts,delivered:delivered.contacts,replied:replied.contacts};
  return {total,contacts,pairs:pairs.size,coverage:{complete:Object.values(coverage).every(n=>n===0),...coverage}};
}

export async function supplyReach({from,to,asOf}:CohortWindow,rows:ReachRow[],page:Page) {
  const window={from,to,end:'exclusive'}, scope={asOf,visibility:'workspace',evidenceLimit};
  if (rows.length>evidenceLimit) return {window,leads:[],nextLead:null,
    reach:{...scope,total:null,bySource:[],coverage:{complete:false,reason:'narrow_window'}}};

  const leads:Lead[]=[], histories=new Map<string,History>();
  for (const {kind,data} of rows) {
    const item=JSON.parse(data);
    if (kind==='lead') {leads.push(item);continue;}
    const key=pairKey(item), history:History=histories.get(key)??{messages:[],replies:[]};
    if (kind==='mail') history.messages.push(item);
    else history.replies.push(item);
    histories.set(key,history);
  }
  leads.sort((a,b)=>a.addedAt.localeCompare(b.addedAt)||a.leadId.localeCompare(b.leadId));
  const links:ReplyLink[]=[], verified=new Map<string,VerifiedHistory>();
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
        // The first source encountered for the pair is also its overall
        // anchor. Later sources can only lose matches, never gain them.
        const prior=verified.get(pair);
        const history=prior??await verifyHistory(histories.get(pair)??{messages:[],replies:[]});
        const {evidence,matches}=await evidenceAfter(history,lead.addedAt);
        row.evidence=evidence;
        if (!prior) {
          verified.set(pair,history);
          if (page.includeReplies) for (const match of matches) links.push({leadId:lead.leadId,...match});
        }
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
  const supply={window,reach,leads:result,nextLead:start+page.limit<filtered.length ? result.at(-1)!.leadId : null};
  if (!page.includeReplies) return supply;

  links.sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt)||a.signalId.localeCompare(b.signalId));
  const ids=new Set(filtered.map(row=>row.leadId));
  const visible=links.filter(link=>ids.has(link.leadId));
  // Hash only the authorized projection. Totals and first witnesses alone
  // cannot detect a later signal moving to a different accepted message.
  const evidenceVersion=await payloadHash(JSON.stringify([window,page.supplyOpportunityId,reach,filtered,visible]));
  check(!page.evidenceVersion || page.evidenceVersion===evidenceVersion,'Evidence changed. Restart both supply pages.');
  const offset=page.afterReply ? visible.findIndex(link=>link.signalId===page.afterReply)+1 : 0;
  check(!page.afterReply || offset>0,'Use a reply cursor from this comparison and opportunity filter.');
  const replies=visible.slice(offset,offset+page.limit);
  return {...supply,evidenceVersion,replies,nextReply:offset+page.limit<visible.length ? replies.at(-1)!.signalId : null};
}
