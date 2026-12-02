import type {ImportPlan, PlanEntry, SourceLocation} from '../../../../modules/import-kit/types';

type Disposition='ready'|'linked'|'reported-not-carried';
interface ReceiptRow {
 kind:string;
 sourceId?:string;
 location?:SourceLocation;
 disposition:Disposition;
 reason?:string;
 recordId?:string;
 recordKind?:string;
}
const locationKey=(location?:SourceLocation)=>JSON.stringify([location?.artifact,location?.row,location?.pointer]);
const recordKinds=new Set(['company','contact','deal','note','suppression']);

interface PreviewRow {kind:string;location:SourceLocation;status:'rejected'|'ready'|'linked';reason:string;recordId?:string}

export function hubspotFileReceipt(plan:ImportPlan,rows:{entry:PlanEntry;row:PreviewRow}[]){
 if(!plan.diagnostics.some(item=>item.code==='HUBSPOT_FILE_EXPORT'))return;
 const receipts:ReceiptRow[]=[];
 const linkedPermissions=new Set(plan.diagnostics.filter(item=>item.code==='HUBSPOT_LINKED_PERMISSION').map(item=>item.sourceId));
 const contacts=new Map<string,{row:ReceiptRow;permission?:string}>();
 const sourceIds=new Map(plan.diagnostics.filter(item=>item.code==='HUBSPOT_SOURCE_ROW').map(item=>[locationKey(item.location),item.sourceId]));
 for(const {entry,row} of rows){
  if(!recordKinds.has(row.kind))continue;
  const target=entry.effects[0],value=target?.value as {row?:{record_id?:string;contactability?:string}}|undefined;
  const receipt:ReceiptRow={
   kind:row.kind,sourceId:sourceIds.get(locationKey(row.location)),location:row.location,
   disposition:row.status==='rejected'?'reported-not-carried':row.status,reason:row.reason||undefined,
   recordId:row.recordId??(row.status!=='rejected'&&row.kind!=='suppression'?target?.targetId:undefined),
   recordKind:row.kind==='deal'?'opportunity':row.kind,
  };
  receipts.push(receipt);
  if(receipt.kind==='contact'&&receipt.sourceId)contacts.set(receipt.sourceId,{row:receipt,permission:value?.row?.contactability});
 }
 for(const item of plan.diagnostics){
  if(item.code==='HUBSPOT_NOT_CARRIED'){
   receipts.push({kind:item.kind!,sourceId:item.sourceId,location:item.location,disposition:'reported-not-carried',reason:item.message});
  }
  if(item.code==='HUBSPOT_SUBSCRIBER_MATCH'){
   const contact=contacts.get(item.sourceId!);
   const disposition=contact?.permission==='contactable'?'ready':contact?.row.disposition==='linked'&&linkedPermissions.has(item.sourceId)?'linked':'reported-not-carried';
   const reason=disposition!=='reported-not-carried'?undefined:contact?.row.disposition==='linked'?'Existing Orbit contact keeps its saved permission. No new permission was applied.':contact?.row.disposition==='reported-not-carried'?'The source contact was rejected. See the contact row for its reason.':'An explicit stop or suppression takes precedence over source subscription.';
   receipts.push({kind:'confirmedSubscriber',sourceId:item.sourceId,location:item.location,disposition,reason,recordId:contact?.row.recordId,recordKind:'contact'});
  }
 }
 const counts:Record<string,{input:number;ready:number;linked:number;reportedNotCarried:number}>={};
 for(const row of receipts){
  const count=counts[row.kind]??={input:0,ready:0,linked:0,reportedNotCarried:0};
  count.input++;
  count[row.disposition==='reported-not-carried'?'reportedNotCarried':row.disposition]++;
 }
 return {counts,rows:receipts,fieldOmissions:plan.diagnostics.filter(item=>item.code==='HUBSPOT_FIELD_NOT_CARRIED'),scope:plan.diagnostics.find(item=>item.code==='HUBSPOT_FILE_EXPORT')!.message};
}
