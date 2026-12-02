import {disposition,type Disposition,type ExportFile,type Entity} from './export-file';
import type {projectExport} from './export-source';
import type {summary} from '../repository';

export function receipt(file:ExportFile,rows:Disposition[]){
 const counts=Object.fromEntries(Object.entries(file.counts).map(([entity,input])=>[entity,{input,ready:0,carried:0,not_carried:0}]));
 for(const row of rows) counts[row.entity]![row.status]++;
 return {counts,rows};
}

export type ExportReceipt=ReturnType<typeof receipt>;

export function previewReceipt(file:ExportFile,projection:ReturnType<typeof projectExport>,review:ReturnType<typeof summary>){
  const rejected=new Map(review.diagnostics.filter(item=>item.code==='UNSUPPORTED_RECORD').map(item=>[`${item.kind}:${item.sourceId}`,item.message]));
  const reviewed=new Map(review.rows.map(item=>[`${item.kind}:${item.sourceId}`,item]));
  const rows=[...projection.dispositions,...projection.projected.map(({item,kind,nativeId})=>{
   const reason=rejected.get(`${kind}:${item.id}`),result=reviewed.get(`${kind}:${item.id}`);
   if(reason||!result)return disposition(item,'not_carried',reason??'No matching entry in the Orbit review.');
   return disposition(item,'ready',result.status==='linked'&&result.recordId?result.reason:undefined,result.recordId??nativeId);
  })];
 return receipt(file,rows);
}

// Read back only IDs named by this owner's saved review, in the installation's own D1.
const tables:Partial<Record<Entity,string>>={users:'operators',pipelines:'pipelines',stages:'pipeline_stages',
 organizations:'companies',persons:'contacts',deals:'opportunities',activities:'sales_tasks',notes:'timeline_entries'};

export async function reconcileReceipt(db:D1Database,saved:ExportReceipt){
 const rows=saved.rows.map(row=>({...row}));
 const counts=Object.fromEntries(Object.entries(saved.counts).map(([entity,{input}])=>[entity,{input,ready:0,carried:0,not_carried:0}]));
 for(const [entity,table] of Object.entries(tables)){
  const approved=rows.filter(row=>row.entity===entity&&row.status!=='not_carried');
  if(!approved.length)continue;
  const ids=JSON.stringify(approved.map(row=>row.recordId));
  const found=await db.prepare(`SELECT id FROM ${table} WHERE id IN(SELECT value FROM json_each(?))`).bind(ids).all<{id:string}>();
  const present=new Set(found.results.map(row=>row.id));
  for(const row of approved){
   if(row.recordId&&present.has(row.recordId))row.status='carried';
   else {row.status='not_carried';row.reason='The reviewed native record is no longer present in Orbit.';}
  }
 }
 for(const row of rows)counts[row.entity]![row.status]++;
 return {counts,rows};
}
