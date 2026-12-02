import {Hono} from 'hono';
import type {AuthenticatedOperator} from '../../identity';
import {RecordError} from '../../records/shared';
import {ImportRepository} from '../repository';
import {PipedriveConnection} from './connection';
import {disposition,exportId,parseExport,type Disposition,type ExportFile} from './export-file';
import {exportMetadata,prepareExportMetadata} from './export-metadata';
import {projectExport} from './export-source';

function receipt(file:ExportFile,rows:Disposition[]){
 const counts=Object.fromEntries(Object.entries(file.counts).map(([entity,input])=>[entity,{input,ready:0,carried:0,not_carried:0}]));
 for(const row of rows) counts[row.entity]![row.status]++;
 return {counts,rows};
}

export function pipedriveExportRoutes(db:D1Database) {
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>();
 app.onError((error,c)=>c.json({error:error instanceof RecordError?error.message:'Pipedrive export stopped. Check the current review or retry the inspected operation.'},error instanceof RecordError?error.status:409));
 app.post('/:action',async c=>{
  const action=c.req.param('action');
  if(!['inspect','prepare','preview'].includes(action))return c.notFound();
  const actor=c.get('operator'),connection=new PipedriveConnection(db,actor,{});
  await connection.authorized();
  const workspace=await db.prepare("SELECT currency,timezone FROM workspace_settings WHERE id='workspace'").first<{currency:string;timezone:string}>();
  if(!workspace)throw new RecordError(409,'Finish Orbit workspace setup before moving in Pipedrive records.');
  const file=parseExport(await c.req.text()),fullAccess=c.req.queries('full_access')??[];
  if(fullAccess.some(id=>exportId(id)!==id)||fullAccess.length>1000)throw new RecordError(400,'Supply valid source user IDs for full access.');
  const metadata=await exportMetadata(connection,file,fullAccess);
  const projection=projectExport(file,metadata,workspace);
  if(action==='inspect'){
   const rows=[...projection.dispositions,...projection.projected.map(({item,nativeId})=>disposition(item,'ready',undefined,nativeId))];
   return c.json({metadataFingerprint:metadata.fingerprint,receipt:receipt(file,rows),diagnostics:projection.connected.diagnostics});
  }
  if(action==='prepare'){
   const rows=await prepareExportMetadata(connection,metadata,c.req.header('If-Match')?.replace(/^"|"$/g,''));
   return c.json({rows});
  }
  if(metadata.statements.length)throw new RecordError(409,'Review and prepare the team and pipeline changes before saving the record preview.');
  for(const row of projection.dispositions.filter(item=>item.status==='not_carried')){
   projection.connected.diagnostics.push({severity:'warning',code:'HELD_RECORD',kind:row.entity,sourceId:row.sourceId,
    message:row.reason!,location:{artifact:projection.connected.artifacts[0]!.name,pointer:row.pointer}});
  }
  const repo=new ImportRepository(db,actor),review=await repo.dryRun(projection.input,[],projection.connected,connection.predicate());
  const rejected=new Map(review.diagnostics.filter(item=>item.code==='UNSUPPORTED_RECORD').map(item=>[`${item.kind}:${item.sourceId}`,item.message]));
  const reviewed=new Map(review.rows.map(item=>[`${item.kind}:${item.sourceId}`,item]));
  const rows=[...projection.dispositions,...projection.projected.map(({item,kind,nativeId})=>{
   const reason=rejected.get(`${kind}:${item.id}`),result=reviewed.get(`${kind}:${item.id}`);
   if(reason||!result)return disposition(item,'not_carried',reason??'No matching entry in the Orbit review.');
   return disposition(item,'ready',result.status==='linked'&&result.recordId?result.reason:undefined,result.recordId??nativeId);
  })];
  return c.json({id:review.id,fingerprint:review.fingerprint,receipt:receipt(file,rows),diagnostics:review.diagnostics});
 });
 return app;
}
