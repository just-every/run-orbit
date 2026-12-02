import {readFile} from 'node:fs/promises';
import {basename, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {z} from 'zod';
import {parseCsv} from '../src/core/shared/csv';

const settingsSchema=z.object({
 sourceCurrency:z.string().regex(/^[A-Z]{3}$/).optional(),
 portalId:z.string().regex(/^\d{1,30}$/),
 files:z.record(z.string(),z.string()),
 stages:z.record(z.string(),z.object({id:z.string(),lifecycle:z.enum(['open','won','lost'])})),
 activeUsers:z.string().optional(),
 inactiveUsers:z.string().optional(),
 admitUserIds:z.array(z.string().regex(/^\d{1,40}$/)).default([]),
 ownerEmails:z.record(z.string(),z.email()).default({}),
}).strict();

type User={id:string;email:string;name:string;row:number;active:boolean};
type Operator={id:string;email:string;display_name:string;status:string;collaborator:number};
type TeamRow={sourceId:string;row:number;disposition:string;reason?:string};
const text=(value:unknown)=>String(value??'').trim();
const isFull=(person:Operator|undefined)=>person?.status==='active'&&!person.collaborator;

async function readUsers(path:string|undefined,active:boolean){
 if(!path)return [];
 const rows=parseCsv(await readFile(path,'utf8')),headers=rows.shift()?.map(header=>header.replace(/^\uFEFF/,'').trim().toLowerCase())??[];
 const columns=['user id','first name','last name','email address'].map(label=>headers.indexOf(label));
 if(columns.some(index=>index<0)||new Set(headers).size!==headers.length)
  throw new Error('The English Users & Teams export needs unique headers for User ID, First name, Last name and Email address.');
 return rows.map((row,index):User=>{
  const [id,first,last,email]=columns.map(column=>text(row[column])),name=[first,last].filter(Boolean).join(' ');
  if(row.length!==headers.length||!/^\d{1,40}$/.test(id)||!z.email().safeParse(email).success||!name||name.length>200)
   throw new Error(`User export row ${index+2} has an invalid ID, email or name. No team changes were made.`);
  return {id,email:email.toLowerCase(),name,row:index+2,active};
 });
}

export async function moveHubspot(args:string[],fetcher:typeof fetch=fetch){
 const [mode,base,sessionFile,configFile]=args;
 if(!['preview','apply'].includes(mode)||!base||!sessionFile||!configFile)
  throw new Error('Usage: pnpm exec tsx scripts/move-hubspot.mts preview|apply ORIGIN SESSION_HEADER_FILE CONFIG_JSON');
 const endpoint=new URL(base),origin=endpoint.origin;
 if(endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)))
  throw new Error('The Orbit origin must use HTTPS or local loopback HTTP for an owner session.');
 if(base!==origin)throw new Error('Pass the exact Orbit origin, without a path or trailing slash.');
 const config=settingsSchema.parse(JSON.parse(await readFile(configFile,'utf8')));
 const session=(await readFile(sessionFile,'utf8')).trim();
 async function request(path:string,body?:object,acceptConflict=false){
  const form=body instanceof FormData;
  const response=await fetcher(`${origin}/api/v1/${path}`,{
   redirect:'error',signal:AbortSignal.timeout(30_000),headers:{Cookie:session,Origin:origin,...body&&!form?{'Content-Type':'application/json'}:{}},
   ...(body?{method:'POST',body:form?body:JSON.stringify(body)}:{}),
  });
  const result=await response.json();
  if(!response.ok&&!(acceptConflict&&response.status===409))
   throw new Error(`${path} returned HTTP ${response.status}. ${result.error??'Check the saved Orbit review.'}`);
  return result;
 }
 const path=(name:string|undefined)=>name?resolve(configFile,'..',name):undefined;
 const users=[...await readUsers(path(config.activeUsers),true),...await readUsers(path(config.inactiveUsers),false)];
 if(new Set(users.map(user=>user.id)).size!==users.length||new Set(users.map(user=>user.email)).size!==users.length)
  throw new Error('The user views have duplicate User IDs or email addresses. Re-export disjoint views before admission.');
 const selected=new Set(config.admitUserIds);
 if([...selected].some(id=>!users.some(user=>user.id===id&&user.active)))
  throw new Error('Every admitted User ID must appear in the explicitly filtered active-user export.');

 const form=new FormData();
 for(const [kind,name] of Object.entries(config.files))form.append(kind,new Blob([new Uint8Array(await readFile(path(name)!))]),basename(name));
 // The owner-only file review checks both the session and all data files before any team admission.
 const preview=async()=>{
  const options={portalId:config.portalId,sourceCurrency:config.sourceCurrency,stages:config.stages,owners:await ownerMapping()};
  form.set('options',JSON.stringify(options));
  return request('imports/hubspot/files/dry-run',form);
 };
 const readTeam=async():Promise<Operator[]>=>(await request('settings')).operators;
 async function ownerMapping(){
  const team=await readTeam();
  return Object.fromEntries(Object.entries(config.ownerEmails).map(([source,address])=>{
   const target=team.find(operator=>operator.email.toLowerCase()===address.toLowerCase()&&isFull(operator));
   return [source,target?.id??null];
  }));
 }
 const started=performance.now();
 let dry=await preview();
 const previewSeconds=(performance.now()-started)/1000;
 console.error(`Saved Orbit review ${dry.id} in ${previewSeconds.toFixed(2)} seconds.`);
 const team:TeamRow[]=[];
 const teamBefore=await readTeam();
 for(const user of users){
  let person=teamBefore.find(operator=>operator.email.toLowerCase()===user.email);
  const row={sourceId:user.id,row:user.row};
  if(!user.active){team.push({...row,disposition:'reported-not-carried',reason:'In the non-active HubSpot view. No access was granted.'});continue;}
  if(!person&&!selected.has(user.id)){team.push({...row,disposition:'reported-not-carried',reason:'Full Orbit access was not selected for this HubSpot user.'});continue;}
  if(!person&&mode==='apply'){
   const result=await request('settings/operators',{email:user.email,displayName:user.name},true);
   person=(await readTeam()).find(operator=>operator.email.toLowerCase()===user.email);
   if(!isFull(person)||!result.id&&person?.display_name!==user.name)throw new Error(`User ID ${user.id} could not be admitted. Review Team before resuming.`);
   team.push({...row,disposition:result.id?'admitted':'linked'});
   continue;
  }
  if(person&&!isFull(person)){team.push({...row,disposition:'reported-not-carried',reason:'Existing Orbit access is inactive or restricted. Its permissions were kept.'});continue;}
  team.push({...row,disposition:person?'linked':'ready',...(person&&person.display_name!==user.name?{reason:'The existing Orbit display name was kept.'}:{})});
 }
 const changed=team.some(row=>row.disposition==='admitted');
 if(changed){
  dry=await preview();
  console.error(`Saved owner mappings in Orbit review ${dry.id} after admitting ${team.filter(row=>row.disposition==='admitted').length} active operators.`);
 }
 let job;
 let requests=0;
 if(mode==='apply'){
  const confirmed={confirmed:true,fingerprint:dry.fingerprint};
  for(;requests<1_000;requests++){
   ({job}=await request(`imports/${dry.id}/apply`,confirmed));
   if(job?.state==='completed')break;
   if(requests%10===0&&job)console.error(`Orbit job ${job.id} checkpoint ${job.checkpoint}/${job.total}.`);
   if(!['queued','applying'].includes(job?.state))throw new Error(`Import ${dry.id} stopped at checkpoint ${job?.checkpoint}: ${job?.error??job?.state}. Resume from the saved review in Orbit.`);
  }
  if(job?.state!=='completed')throw new Error(`Import ${dry.id} reached the request limit. Resume the saved review in Orbit.`);
 }

 const receipt=dry.fileExport;
 const byOperator=Object.fromEntries(['ready','admitted','linked','reported-not-carried'].map(state=>[state,team.filter(row=>row.disposition===state).length]));
 return {
  reviewId:dry.id,fingerprint:dry.fingerprint,jobId:job?.id,state:job?.state??'reviewable',
  counts:{...receipt.counts,users:{input:users.length,...byOperator}},
  differences:receipt.rows.filter((row:{reason?:string})=>row.reason),
  fieldOmissions:receipt.fieldOmissions,team,
  teamScope:'HubSpot roles, teams and permission sets require an explicit Orbit access decision. Only selected active users receive full native access.',
  previewSeconds,elapsedSeconds:(performance.now()-started)/1000,applyRequests:mode==='apply'?requests+1:0,
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
 await moveHubspot(process.argv.slice(2)).then(receipt=>console.log(JSON.stringify(receipt,null,2))).catch((error:unknown)=>{console.error(error instanceof Error?error.message:'HubSpot move stopped.');process.exitCode=1;});
