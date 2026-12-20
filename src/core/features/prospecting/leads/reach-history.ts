import {outcomes, type conversation} from '../../forms/enquiry-cohort';

type Conversation = ReturnType<typeof conversation>;
type Message = Conversation['messages'][number] & {acceptanceOccurredAt:string|null};
type Reply = Conversation['replies'][number] & {
  receiptRecordedAt:string|null; contactLinkedAt:string; opportunityLinkedAt:string;
};
type Gap = 'operatorReports'|'ambiguousReplies'|'unmatchedReplies';
export interface History {messages:Message[]; replies:Reply[]}

// Use the same testimony, exact link, human receipt and thread checks as
// enquiries. Resolve once per signal, before applying *any* intake boundary.
export async function verifyHistory({messages,replies}:History) {
  const signals=new Map<string,{reply:Reply; gap:Gap|null}>();
  for (const reply of replies) {
    const result=await outcomes({messages:[],replies:[reply]});
    const gap=signals.has(reply.signalId) ? 'ambiguousReplies'
      : result.operatorReports ? 'operatorReports' : result.ambiguousReplies ? 'ambiguousReplies'
      : result.unmatchedReplies ? 'unmatchedReplies' : null;
    signals.set(reply.signalId,{reply,gap});
  }
  const ordered=Array.from(signals.values()).sort(({reply:a},{reply:b})=>
    a.receivedAt.localeCompare(b.receivedAt)||a.signalId.localeCompare(b.signalId));
  return {messages,ordered};
}

function reference(message:Message) {
  const {store,messageId,draftId,revision,approvedAt,acceptedAt,deliveredAt,failedAt}=message;
  const {acceptanceEntryId,acceptanceOccurredAt,deliveryEntryId,deliveryOccurredAt}=message;
  return {store,messageId,draftId,revision,approvedAt,acceptanceEntryId,acceptanceOccurredAt,acceptedAt,
    deliveryEntryId,deliveryOccurredAt,deliveredAt,failedAt};
}

export type VerifiedHistory = Awaited<ReturnType<typeof verifyHistory>>;

// Only the already unique match can qualify. Never try to find a different
// match after dropping earlier approvals or receipts for a later intake.
export async function evidenceAfter({messages,ordered}:VerifiedHistory,addedAt:string) {
  const eligible=messages.filter(m=>m.approvedAt>=addedAt)
    .map(m=>m.acceptedAt && m.acceptedAt<=addedAt ? {...m,acceptedAt:null} : m);
  const accepted=new Map(eligible.filter(m=>m.acceptedAt).map(m=>[m.messageId,m]));
  const {firstOutreach,ambiguousFirst,withoutAcceptance}=await outcomes({messages:eligible,replies:[]});
  const reports=[...accepted.values()].filter(m=>m.deliveredAt && !m.failedAt)
    .sort((a,b)=>a.deliveredAt!.localeCompare(b.deliveredAt!)||a.messageId.localeCompare(b.messageId));
  const gaps={deliveryUnknown:0,deliveryFailed:0,deliveryConflicting:0,operatorReports:0,ambiguousReplies:0,unmatchedReplies:0};
  for (const m of accepted.values()) {
    if (m.failedAt && m.deliveredAt) gaps.deliveryConflicting++;
    else if (m.failedAt) gaps.deliveryFailed++;
    else if (!m.deliveredAt) gaps.deliveryUnknown++;
  }
  const matches=[];
  for (const {reply,gap} of ordered) {
    if (reply.receivedAt<=addedAt) continue;
    if (gap) {gaps[gap]++;continue;}
    const message=accepted.get(reply.messageId!);
    if (!message) {gaps.unmatchedReplies++;continue;}
    const {signalId,receivedAt,occurredAt,receiptRecordedAt,contactLinkedAt,opportunityLinkedAt}=reply;
    matches.push({signalId,receivedAt,occurredAt,receiptRecordedAt,contactLinkedAt,opportunityLinkedAt,
      messageId:message.messageId,outreach:reference(message)});
  }
  return {matches,evidence:{...gaps,ambiguousFirst,withoutAcceptance,acceptedMessages:accepted.size,
    firstOutreach:firstOutreach && {...reference(accepted.get(firstOutreach.messageId)!),delivery:firstOutreach.delivery},
    firstDelivery:reports.length ? reference(reports[0]) : null,
    firstReply:matches[0]??null,matchedReplies:matches.length}};
}
export type ReplyLink = Awaited<ReturnType<typeof evidenceAfter>>['matches'][number] & {leadId:string};
