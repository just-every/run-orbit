import {historicalCandidate,historyPage,pageSize,recordPage,type Candidate} from './candidates';
import {WorkflowError,type Definition,type Event,type Version} from './contracts';
import {planActions,type PlannedAction} from './planning';
import {matches} from './repository';

function describe(row:Candidate,plans:PlannedAction[],historical=false){
 return {
  recordId:row.id,label:row.title??row.name??row.id,
  changes:plans.flatMap(p=>p.writes.filter(w=>!historical||!w.error).map(w=>({
   recordId:w.recordId,field:w.field,before:w.before,after:w.after,needsApproval:w.needsApproval
  }))),
  effects:plans.flatMap(p=>p.effect?[p.effect.action]:[]),
  errors:plans.flatMap(p=>p.error?[p.error]:p.writes.flatMap(w=>w.error?[w.error]:[]))
 };
}
type Detail=ReturnType<typeof describe>;
export interface Scan {
 asOf:string;
 after:string|null;
 position:number;
 missingSnapshot:boolean;
 records:(Detail&{updatedAt:string})[];
 historical:(Detail&{eventId:string;occurredAt:string})[];
}

// Keep each request bounded even for a dense match set. A continuation carries
// only the opaque reference to this server-side scan, never a client cursor.
const pagesPerRequest=16;
const actionsPerRequest=16;
function checkSize(rows:Detail[]){
 if(rows.length>1000)throw new WorkflowError(400,'Narrow this workflow to preview at most 1,000 matching records and 1,000 matching historical events.');
}
export async function previewVersion(db:D1Database,v:Version,at:string,prior?:Scan){
 const d=JSON.parse(v.definition_json) as Definition;
 const scan:Scan=prior??{asOf:at,after:'',position:0,missingSnapshot:false,records:[],historical:[]};
 const {asOf,records,historical}=scan;
 const from=new Date(Date.parse(asOf)-30*86400000).toISOString();
 let budget=Math.max(1,Math.floor(actionsPerRequest/d.actions.length));
 for(let page=0;page<pagesPerRequest;page++){
  if(scan.after!==null){
   const rows=await recordPage(db,d,asOf,scan.after);
   for(const row of rows){
    if(matches(row,d,asOf)){
     if(!budget)return {scan};
     budget--;
     const event:Event={id:'preview:'+row.id,kind:d.trigger.kind,record_type:d.trigger.recordType,
      record_id:row.id,occurred_at:asOf,evidence:'Activation preview',chain_json:'[]'};
     records.push({...describe(row,await planActions(db,v,event,'preview',asOf)),updatedAt:row.updated_at});
     checkSize(records);
    }
    scan.after=row.id;
   }
   if(rows.length<pageSize)scan.after=null;
   continue;
  }
  const events=await historyPage(db,d,v.activated_by!,from,asOf,scan.position);
  for(const event of events){
   const row=historicalCandidate(event,d);
   if(row===null)scan.missingSnapshot=true;
   if(row){
    if(!budget)return {scan};
    budget--;
    const plans=await planActions(db,v,event,'historical-preview',event.occurred_at,{historical:true});
    historical.push({...describe(row,plans,true),eventId:event.id,occurredAt:event.occurred_at});
    checkSize(historical);
   }
   scan.position=event.position;
  }
  if(events.length===pageSize)continue;
  historical.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||a.eventId.localeCompare(b.eventId));
  const recordedFrom=await db.prepare('SELECT recorded_from FROM workflow_journal_metadata WHERE id=1').first<string>('recorded_from');
  const historyCoverage={from,through:asOf,recordedFrom,complete:!!recordedFrom&&recordedFrom<=from&&!scan.missingSnapshot};
  const counts={records:records.length,historical:historical.length,
   changes:records.reduce((n,r)=>n+r.changes.length,0),
   approvals:records.reduce((n,r)=>n+r.changes.filter(c=>c.needsApproval).length,0),
   effects:records.reduce((n,r)=>n+r.effects.length,0)};
  return {result:{records,historical,historyCoverage,counts,asOf}};
 }
 return {scan};
}
