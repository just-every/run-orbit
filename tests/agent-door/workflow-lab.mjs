import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';

export async function workflowLab(existingWorker){
 const worker=existingWorker??await formsWorker();
 const base='/api/workflows',contacts='/api/v1/records/contact';
 async function native(path,body,method){
  const response=await worker.native(path,body,method);
  assert.ok(response.ok,path+' HTTP '+response.status);
  return response.json();
 }
 const scopes={drafts:'workflows:preview records:read',preview:'workflows:preview records:read',recheck:'workflows:preview records:read',activate:'workflows:activate records:read records:write',pause:'workflows:pause'};
 const keyed=args=>({...args,idempotency_key:crypto.randomUUID()});
 const call=(verb,args,scope=scopes[verb],claims)=>worker.call('orbit.workflows.'+verb,args,scope,undefined,claims);
 async function done(verb,args){
  const response=await call(verb,args);
  assert.ok(response.data,verb+' HTTP '+response.status+' '+response.code);
  return response.data;
 }
 const processRuns=()=>native(base+'/process',{});
 const history=id=>native(base+'/records/contact/'+id+'/history').then(result=>result.history);
 const read=id=>native(contacts+'/'+id).then(result=>result.record);
 const runs=id=>native(base).then(result=>result.runs.filter(r=>r.workflowId===id));
 const active=async id=>(await call('list',{},'workflows:read')).data.workflows.find(row=>row.id===id);
 const timezone={kind:'set',field:'timezone',value:'UTC'};
 const rule=(label,extras={})=>({trigger:{kind:'schedule',recordType:'contact',staleDays:0},
  conditions:[{field:'job_title',operator:'equals',value:label}],actions:[timezone],writeLimitPerHour:1,...extras});
 async function draft(label,extras={}){
  const definition=rule(label,extras),name='Lab '+label;
  const {workflow}=await native(base,{name,definition});
  const result=await call('save_draft',keyed({id:workflow.id,source_version:1,name,definition}),'workflows:write');
  assert.equal(result.data?.workflow.version,2,result.code);
  return {id:workflow.id,version:2};
 }
 async function finish(target,page){
  page??=await done('preview',keyed(target));
  for(let i=0;page.continuation;i++){
   assert.ok(i<6);
   assert.equal(page.complete,false);
   assert.equal(page.previewId,undefined);
   page=await done('preview',keyed({...target,continuation:page.continuation}));
  }
  assert.equal(page.complete,true);
  assert.ok(page.previewId);
  assert.equal(page.version,target.version);
  return page;
 }
 const activate=(target,page)=>keyed({...target,preview_id:page.previewId});
 const pause=(target,receipt)=>keyed({...target,activation_id:receipt.activation_id});
 const contact=label=>native(contacts,{name:'Synthetic '+label,job_title:label,timezone:'Europe/Paris'});
 return {worker,base,contacts,native,call,scopes,keyed,done,processRuns,history,read,runs,active,timezone,rule,draft,finish,activate,pause,contact};
}
