import {audit,RecordError} from '../../records/shared';
import {canProvisionOperator} from '../../settings/repository';
import {canonicalJson,sha256} from '../../../../modules/import-kit/d1/index';
import {email,nativeId} from '../source';
import {badIdentity,disposition,exportId,sourceDeleted,stringValue,type Disposition,type ExportFile} from './export-file';
import {PipedriveConnection} from './connection';

export const exportAccount=(file:ExportFile)=>`api-export-${file.account}`;

export async function exportMetadata(connection:PipedriveConnection,file:ExportFile,fullAccess:string[]) {
 const {db,actor}=connection, namespace=`orbit:pipedrive:${exportAccount(file)}`,now=new Date().toISOString();
 const [operators,pipelines,stages]=await Promise.all([
  db.prepare(`SELECT o.id,o.email,o.display_name,o.status,EXISTS(
    SELECT 1 FROM access_memberships m WHERE m.operator_id=o.id AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator'
   ) AS full_access,EXISTS(SELECT 1 FROM access_collaborators a WHERE a.operator_id=o.id) AS collaborator FROM operators o`).all<{id:string;email:string;display_name:string;status:string;full_access:number;collaborator:number}>(),
  db.prepare('SELECT id,name FROM pipelines').all<{id:string;name:string}>(),
  db.prepare('SELECT s.id,s.name,r.pipeline_id,r.probability,r.stale_interval_days FROM pipeline_stages s JOIN pipeline_stage_rules r ON r.stage_id=s.id')
    .all<{id:string;name:string;pipeline_id:string;probability:number;stale_interval_days:number|null}>(),
 ]);
 const rows:Disposition[]=[],statements:D1PreparedStatement[]=[];
 const ownerIds:Record<string,string>={},ownerNames:Record<string,string>={},stageIds:Record<string,string>={};
 const users=file.rows.filter(item=>item.entity==='users');
 const approvals=new Set(fullAccess);
 if (fullAccess.some(id=>!users.some(item=>item.id===id))) throw new RecordError(400,'Approve full access only for user IDs in this export.');
 const mailboxes=new Map<string,number>();
 for (const {data} of users) {
  const address=email(stringValue(data.email));
  if (address) mailboxes.set(address,(mailboxes.get(address)??0)+1);
 }
 for (const item of users) {
  const {id,data}=item;
  const address=email(stringValue(data.email)), name=stringValue(data.name);
  if (name&&!badIdentity(item)) ownerNames[id]=name;
  const active=data.active_flag===true&&data.activated===true&&data.is_deleted!==true;
  const status=active?'active':'removed';
  const sales=Array.isArray(data.access)&&data.access.some(access=>access?.app==='sales');
  const existing=operators.results.find(operator=>operator.email.toLowerCase()===address);
  const importedId=nativeId(namespace,'user',id);
  const native=existing?.id??importedId;
  const reason=badIdentity(item)??(!address||!name.trim()||name.length>200?'User needs a valid email and display name.':
   (mailboxes.get(address)??0)>1?'Several source users share this email. Resolve the duplicate before granting access.':
   typeof data.active_flag!=='boolean'||typeof data.activated!=='boolean'?'The export does not establish this user’s activation status.':
   data.is_deleted===true?'Deleted user.':
   operators.results.some(operator=>operator.id===importedId&&operator.email.toLowerCase()!==address)?'An earlier import used a different address for this source user ID. Resolve it in Orbit.':
   active&&!sales?'Active user has no Pipedrive Sales access.':
   existing&&(existing.status!==status||existing.collaborator||active&&!existing.full_access)?'Destination access differs. An import cannot change existing access.':
   !existing&&active&&!approvals.has(id)?'The installation owner must explicitly approve full Orbit access for this source user ID.':
   !existing&&active&&!canProvisionOperator(actor.operatorId,address,name)?'Operator management policy refused full access.':null);
  if (reason) {rows.push(disposition(item,'not_carried',reason));continue;}
  if (active) ownerIds[id]=native;
  if (existing) {
   rows.push(disposition(item,'carried',existing.display_name!==name?'Existing Orbit display name retained.':undefined,native));
   continue;
  }
  statements.push(db.prepare('INSERT INTO operators(id,email,display_name,status,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(native,address,name,status,now,now),
   audit(db,actor.operatorId,'operator.imported','operator',native,{source:'pipedrive',sourceId:id}));
  rows.push(disposition(item,'ready',active?'Full Orbit Sales access approved. Pipedrive permission sets do not transfer.':'Source inactive or unactivated. Stored with access disabled.',native));
 }
 const pipelineIds=new Map<string,string>();
 const reservedNames=new Set(pipelines.results.map(item=>item.name.trim().toLowerCase()));
 for (const item of file.rows.filter(item=>item.entity==='pipelines').sort((a,b)=>Number(a.data.order_nr)-Number(b.data.order_nr))) {
  const name=stringValue(item.data.name),id=nativeId(namespace,'pipeline',item.id);
  const current=pipelines.results.find(pipeline=>pipeline.id===id);
  const nameKey=name.trim().toLowerCase();
  const reason=badIdentity(item)??(sourceDeleted(item.data)?'Deleted pipeline.':!name.trim()||name.length>100?'Pipeline needs a valid name.':
   !current&&reservedNames.has(nameKey)?'A different Orbit pipeline already has this name.':null);
  if (reason) {rows.push(disposition(item,'not_carried',reason));continue;}
  pipelineIds.set(item.id,id);
  reservedNames.add(nameKey);
  if (!current) statements.push(db.prepare('INSERT INTO pipelines(id,name,created_at,updated_at) VALUES(?,?,?,?)').bind(id,name,now,now),
   audit(db,actor.operatorId,'pipeline.imported','pipeline',id,{source:'pipedrive',sourceId:item.id}));
  rows.push(disposition(item,current?'carried':'ready',current&&current.name!==name?'Existing Orbit name retained.':undefined,id));
 }
 for (const item of file.rows.filter(item=>item.entity==='stages').sort((a,b)=>Number(a.data.order_nr)-Number(b.data.order_nr))) {
  const {data}=item,pipelineSource=exportId(data.pipeline_id),pipeline=pipelineIds.get(pipelineSource),name=stringValue(data.name);
  const id=nativeId(namespace,'stage',item.id),probability=data.deal_probability??0,stale=data.is_deal_rot_enabled===true?data.days_to_rotten:null;
  const current=stages.results.find(stage=>stage.id===id);
  const reason=badIdentity(item)??(sourceDeleted(data)?'Deleted stage.':!pipeline?'Stage’s source pipeline could not be carried.':
   !name.trim()||name.length>100||typeof probability!=='number'||probability<0||probability>100||
   (stale!==null&&(typeof stale!=='number'||!Number.isInteger(stale)||stale<1||stale>365))?'Stage name, probability or stale interval is unsupported.':
   current&&current.pipeline_id!==pipeline?'Existing Orbit stage is in a different pipeline.':null);
  if (reason) {rows.push(disposition(item,'not_carried',reason));continue;}
  stageIds[`${pipelineSource}:${item.id}`]=id;
  if (!current) statements.push(
   db.prepare('INSERT INTO pipeline_stages(id,name,position,created_at,updated_at) VALUES(?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM pipeline_stages),?,?)').bind(id,name,now,now),
   db.prepare('UPDATE pipeline_stage_rules SET pipeline_id=?,probability=?,stale_interval_days=? WHERE stage_id=?').bind(pipeline,probability,stale,id));
  rows.push(disposition(item,current?'carried':'ready',current&&(current.name!==name||current.probability!==probability||current.stale_interval_days!==stale)?'Existing Orbit stage settings retained.':undefined,id));
 }
 if (statements.length>900) throw new RecordError(413,'There are too many team and pipeline changes for one atomic preparation.');
 const fingerprint=sha256(canonicalJson({file:file.digest,approvals:[...approvals].sort(),rows}));
 return {rows,ownerIds,ownerNames,stageIds,fingerprint,statements};
}

export async function prepareExportMetadata(connection:PipedriveConnection, metadata:Awaited<ReturnType<typeof exportMetadata>>,fingerprint:string|undefined) {
 if (fingerprint!==metadata.fingerprint) throw new RecordError(409,'Review the current team and pipeline changes before confirming their fingerprint.');
 if (metadata.statements.length) {
  const predicate=connection.predicate();
  await connection.db.batch([
   connection.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'pipedrive_export_authority',NULL WHERE NOT (${predicate.sql})`).bind(...predicate.params),
   ...metadata.statements,
  ]);
 }
 return metadata.rows.map(item=>item.status==='ready'?{...item,status:'carried'}:item);
}
