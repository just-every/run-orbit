import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {credentials, loopback, privateText} from './capture-proof/input.mjs';
import {nativeId} from '../src/core/features/imports/source';
import {readHubSpotExport, type Finding, type SourceRow} from './hubspot-export';
import {byReason, inOrbit} from './hubspot-switch';
import {dealMoney, inCharge, type DealTotals} from './move-totals';
import {keyConnection} from './orbit-connection';
import {undoMove} from './pipedrive-undo';
import {changedRow, secondReport} from './second-loading';
import type {SecondLoading} from '../src/core/features/imports/loaded-before';

type Export = Awaited<ReturnType<typeof readHubSpotExport>>;
export type RequestOrbit = (path:string, method?:'GET'|'POST', body?:unknown) => Promise<Response>;
export const reviewKey = z.object({id:z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/),fingerprint:z.string().regex(/^[a-f0-9]{64}$/)});
interface Settings {
 owner:{editable:boolean}|null;
 workspace:{currency:string;timezone:string};
 operators:{id:string;email:string;display_name:string;status:string;collaborator:number}[];
 stages:{id:string;name:string;pipeline_name:string}[];
}
interface ReviewRow {
 kind:string; location:{artifact:string;row:number}; status:'ready'|'linked'|'rejected'; reason:string; recordId?:string;
}
export interface Review extends z.infer<typeof reviewKey> {
 rows:ReviewRow[];
 owners:{value:string;ownerId:string|null;ownerName:string|null;count:number}[];
 dealTotals:DealTotals;
 diagnostics:{code:string;location?:{artifact:string;row:number}}[];
}
interface Job {state:string;checkpoint:number}

async function json<T>(request:RequestOrbit, path:string, method:'GET'|'POST'='GET', body?:unknown):Promise<T>{
 const response = await request(path,method,body);
 if(!response.ok){
  const error = (await response.json().catch(()=>null)) as {error?:string;code?:string}|null;
  if(error?.code==='imports_closed')throw new Error(error.error);
  const reason = error?.error?.match(/^Import stopped: ([A-Z][A-Z_]+)$/)?.[1];
  throw new Error(`${method} /api/v1/${path} returned HTTP ${response.status}${reason?` (${reason})`:''}. Inspect Orbit’s import review or team settings.`);
 }
 return await response.json() as T;
}
function totals(rows:SourceRow[], omitted:Finding[], different:SourceRow[], carried:boolean){
 const counts:Record<string,{input:number;carried:number;reportedNotCarried:number;different?:number}> = {};
 for(const row of rows) (counts[row.kind]??={input:0,carried:0,reportedNotCarried:0}).input++;
 for(const row of omitted) counts[row.kind].reportedNotCarried++;
 for(const {kind} of different) counts[kind].different = (counts[kind].different??0)+1;
 for(const item of Object.values(counts)) item.carried = carried ? item.input - item.reportedNotCarried - (item.different??0) : 0;
 return counts;
}
const key = (row:SourceRow) => `${row.kind}/${row.file}#${row.row}`;
const reviewLocation = (row:SourceRow) => row.reviewFile ? `${row.reviewKind??row.kind}/${row.reviewFile}#${row.reviewRow}` : key(row);
const location = ({kind,file,row,id}:SourceRow) => ({kind,file,row,id});

export async function ownerSettings(request:RequestOrbit){
 const settings = await json<Settings>(request,'settings');
 if(!settings.owner?.editable) throw new Error('This migration lacks owner access. Stop and tell the owner. Never share a sign-in.');
 return settings;
}
export async function prepareMove(request:RequestOrbit, source:Export, admit:boolean){
 const settings = await ownerSettings(request);
 const stages = Object.fromEntries(Object.entries(source.config.stages).map(([from,to])=>{
  const matches = settings.stages.filter(stage=>stage.name===to.stage && stage.pipeline_name===to.pipeline);
  if(matches.length!==1) throw new Error(`Choose one existing Orbit pipeline and stage for HubSpot stage “${from}”.`);
  return [from,matches[0].id];
 }));
 const warnings = source.warnings.slice(), rejected = source.rejected.slice(), operatorIds = new Map<string,string>();
 const seen = new Set<string>(), emails = new Set<string>(), editor = new Map(settings.operators.map(operator=>[operator.email,operator]));
 for(const member of source.members){
  if(seen.has(member.id) || emails.has(member.email)) throw new Error('The active and inactive HubSpot exports overlap or contain duplicate users.');
  seen.add(member.id);
  emails.add(member.email);
 }
 let added = 0;
 for(const member of source.members){
  const {id,email,name,approved,active} = member;
  const existing = editor.get(email);
  const reject = (reason:string) => rejected.push({...location(member),reason});
  if(!active) {reject('Inactive or pending in HubSpot. No Orbit access was added.');continue;}
  if(!z.email().safeParse(email).success || !name || name.length>200) {reject('An active source user needs a valid mailbox and a name of at most 200 characters.');continue;}
  if(existing){
   if(existing.status!=='active' || existing.collaborator) {reject('This mailbox already has inactive or collaborator access in Orbit. Existing access was preserved.');continue;}
   operatorIds.set(id,existing.id);
   if(existing.display_name!==name) warnings.push({...location(member),reason:'Orbit kept the existing operator’s display name.'});
  } else if(!approved || !admit){
   reject(approved ? 'Awaiting the separate confirmed Orbit team admission step.' : 'No Orbit role was approved for this active HubSpot user.');
  } else {
   // This native action creates active access and sends no invitation.
   const created = await json<{id:string}>(request,'settings/operators','POST',{email,displayName:name});
   operatorIds.set(id,created.id);
   added++;
  }
  if(operatorIds.has(id)) warnings.push({...location(member),reason:'HubSpot teams, role settings, permissions and login history stay in the users export.'});
 }
 const owners = Object.fromEntries(Object.entries(source.config.members?.owners??{}).map(([from,to])=>{
  return [from,to===null ? null : operatorIds.get(to)??null];
 }));
 const {secondLoading,...review} = await json<Review & {secondLoading:SecondLoading}>(request,'imports/dry-run','POST',{...source.input, stages, owners});
 return {review, secondLoading, warnings, rejected, added, workspace:settings.workspace};
}

export async function moveReceipt(request:RequestOrbit, source:Export, prepared:Awaited<ReturnType<typeof prepareMove>>, apply=false,
 progress?:(job:Job)=>void){
 const {review, secondLoading, warnings, rejected, added} = prepared;
 const omitted = rejected.slice(), deviations = warnings.slice(), different:SourceRow[] = [];
 const changed = new Map(secondLoading.changed.map(row=>[`${row.artifact}#${row.row}`,row]));
 const alreadyRejected = new Set(omitted.map(key));
 const outcomes = new Map(review.rows.map(row=>[`${row.location.artifact}#${row.location.row}`,row]));
 const duplicates = new Set(review.diagnostics.filter(item=>item.code==='DUPLICATE_SOURCE'&&item.location)
  .map(item=>`${item.location!.artifact}#${item.location!.row}`));
 for(const row of source.rows){
  if(alreadyRejected.has(key(row))) continue;
  const outcome = outcomes.get(reviewLocation(row));
  if(changed.has(reviewLocation(row))) different.push(row);
  else if(!outcome){
   if(!duplicates.has(reviewLocation(row))) throw new Error(`Orbit did not report ${row.kind} row ${row.row} of ${row.file}. Apply stopped.`);
   omitted.push({...location(row),reason:'Duplicate source row.'});
  } else if(outcome.status==='rejected') omitted.push({...location(row),reason:outcome.reason});
  else if(outcome.reason) deviations.push({...location(row),reason:outcome.reason});
 }
 const {currency,timezone} = apply ? (await ownerSettings(request)).workspace : prepared.workspace;
 const job = apply ? await applyReview(request,review,progress) : null;
 if(apply && source.members.length){
  const {owners}=await json<{owners:{email:string}[]}>(request,'imports/owners');
  const active=new Set(owners.map(owner=>owner.email.toLowerCase()));
  for(const member of source.members){
   if(!alreadyRejected.has(key(member))&&!active.has(member.email))
    omitted.push({...location(member),reason:'This mailbox no longer has active full operator access in Orbit.'});
  }
 }
 const contactRows = new Map(source.rows.filter(row=>row.kind==='contact').map(row=>[row.id,row]));
 for(const row of source.subscriptions){
  if(alreadyRejected.has(key(row))) continue;
  const contact = contactRows.get(row.contactId), outcome = contact && outcomes.get(reviewLocation(contact));
  if(!outcome || outcome.status==='rejected' && !changed.has(reviewLocation(contact))){
   omitted.push({...location(row),reason:'The corresponding contact did not carry.'});
  } else if(apply || outcome.recordId){
   const id = outcome.recordId ?? nativeId(`orbit:hubspot:${source.input.account}`,'contact',row.contactId);
   const native = await json<{record:{email:string|null;contactability:string}}>(request,`records/contact/${id}`);
   if(native.record.email?.trim().toLowerCase()!==row.email) omitted.push({...location(row),reason:'The current primary Orbit mailbox differs from the reviewed opt-in address.'});
   else if(native.record.contactability!=='contactable') omitted.push({...location(row),reason:'An email stop or existing Orbit permission took precedence over this opt-in.'});
  }
 }
 const notCarried = new Set(omitted.map(row=>`${row.kind}:${row.id}`));
 const linked = new Map(source.rows.flatMap(row=>{const recordId=outcomes.get(reviewLocation(row))?.recordId; return recordId ? [[`${row.kind}:${row.id}`,recordId] as const] : [];}));
 const atTheSwitch = inOrbit(source.atTheSwitch,timezone,(kind,id)=>notCarried.has(`${kind}:${id}`) ? null : linked.get(`${kind}:${id}`) ?? nativeId(`orbit:hubspot:${source.input.account}`,kind,id));
 const rows = [...source.rows,...source.members,...source.subscriptions];
 return {review:reviewKey.parse(review),job,addedMembers:added,counts:totals(rows,omitted,different,apply),
  ...(apply ? {} : {eligible:totals(rows,omitted,different,true)}),
  ...secondReport({...secondLoading,changed:different.flatMap(row=>changedRow(changed.get(reviewLocation(row))!,`${row.file} row ${row.row}`))}),
  reportedNotCarried:omitted,warnings:deviations,sharedDomains:source.sharedDomains,atTheSwitch,
  deals:dealMoney({...review,currency}),inCharge:inCharge(review),
  ...(source.config.subscriptions ? {subscriptionType:source.config.subscriptions.type} : {})};
}

export async function applyReview(request:RequestOrbit, saved:unknown, progress?:(job:Job)=>void){
 const review = reviewKey.parse(saved);
 // A review already completed is a read-only replay.
 const current = await json<{fingerprint?:string;job:Job|null}>(request,`imports/${review.id}`);
 if(current.fingerprint!==review.fingerprint) throw new Error('Orbit withdrew or changed this review. Plan again.');
 let {job} = current;
 while(job?.state!=='completed'){
  const prior = job?.checkpoint ?? -1;
  ({job} = await json<{job:Job}>(request,`imports/${review.id}/apply`,'POST',{fingerprint:review.fingerprint,confirmed:true}));
  if(!job || (job.state!=='completed' && (!['applying','queued'].includes(job.state) || job.checkpoint<=prior))){
   throw new Error(`Import review ${review.id} stopped progressing. Open the saved review before continuing.`);
  }
  progress?.(job);
 }
 return job;
}

export async function orbitConnection(origin:string, sessionFile?:string, devKeyFile?:string, keyFile?:string):Promise<RequestOrbit>{
 const url = new URL(origin);
 const {hostname,protocol} = url;
 if(url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
  !(protocol==='https:' || protocol==='http:' && loopback(hostname)) || devKeyFile && !loopback(hostname)){
  throw new Error('Use an HTTPS or loopback Orbit origin. The dev key is loopback only.');
 }
 if(keyFile){
  if(sessionFile || devKeyFile) throw new Error('Use the agent’s own key or a session, not both.');
  return keyConnection(url.origin,keyFile);
 }
 let cookie:string, devKey:string|undefined;
 if(sessionFile) ({cookie,devKey} = await credentials({sessionFile,devKeyFile}));
 else {
  if(!devKeyFile) throw new Error('Agents need their own key file. Only the owner should use their session file or the local checkout’s dev-key file.');
  const value = await privateText(devKeyFile,'Dev-key file');
  devKey = /^RER_DEV_KEY=([A-Za-z0-9_-]{43,256})$/m.exec(value)?.[1];
  if(!devKey) throw new Error('Dev-key file is malformed.');
  const login = await fetch(new URL('/auth/dev/enter?as=owner',url),{
   headers:{'x-rer-dev-key':devKey},redirect:'manual',signal:AbortSignal.timeout(15_000),
  });
  const session = login.headers.getSetCookie().find(value=>value.startsWith('__Host-orbit_session='));
  if(login.status!==303 || !session) throw new Error(`Local Orbit owner sign-in returned HTTP ${login.status} or no session.`);
  cookie = session.split(';',1)[0];
 }
 return async (path,method='GET',body) => {
  const response = await fetch(`${url.origin}/api/v1/${path}`,{
   method,headers:{Cookie:cookie,Origin:url.origin,'Content-Type':'application/json',...(devKey?{'x-rer-dev-key':devKey}:{})},
   redirect:'error',signal:AbortSignal.timeout(2*60_000),...body===undefined?{}:{body:JSON.stringify(body)},
  });
  if(sessionFile && response.status===401) throw new Error('Orbit does not accept the sign-in in the session file. The owner may have signed out, 14 days may have passed or the session may belong to another Orbit. Stop and check the receipt with the owner. Never share a sign-in or replay the move.');
  return response;
 };
}

type Receipt = Awaited<ReturnType<typeof moveReceipt>>;
/** What the command prints: each reason once. The receipt file has every row. */
const shortReceipt = (receipt:Receipt) => ({...receipt,reportedNotCarried:byReason(receipt.reportedNotCarried),warnings:byReason(receipt.warnings)});

async function main(){
 const {values,positionals:args} = parseArgs({
  allowPositionals:true,options:{origin:{type:'string'},'key-file':{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},manifest:{type:'string'},
   'receipt-file':{type:'string'},'confirm-team':{type:'boolean'}},
 });
 if(args.length!==1 || !['plan','apply','undo'].includes(args[0]) || !values.origin || !values.manifest || !values['receipt-file']){
  throw new Error('Usage: pnpm exec tsx scripts/move-hubspot.ts plan|apply|undo --origin URL --key-file FILE|--session-file FILE|--dev-key-file FILE --manifest FILE --receipt-file FILE [--confirm-team for plan]');
 }
 const output = values['receipt-file'];
 const previousText = await readFile(output,'utf8').catch((error:NodeJS.ErrnoException)=>{
  if(error.code!=='ENOENT') throw error;
  return null;
 });
 const previous = previousText===null ? null : JSON.parse(previousText);
 if(args[0]==='undo'){
  if(!previous || previous.origin!==new URL(values.origin).origin) throw new Error('Undo needs the receipt of a plan on this Orbit.');
  const request = await orbitConnection(values.origin,values['session-file'],values['dev-key-file'],values['key-file']);
  const stays = await undoMove(request,[{batch:0,...reviewKey.parse(previous.review),completed:true}]);
  await writeFile(output,JSON.stringify({...previous,applied:undefined,undone:{stays}},null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({stays:stays.length,records:stays},null,1));
  return;
 }
 // A visit booked for tomorrow is work today and history next week. Read the export as it was planned.
 const readAt:number = previous?.readAt ?? Date.now();
 console.error('Reading HubSpot export files');
 const source = await readHubSpotExport(values.manifest,readAt);
 const origin=new URL(values.origin).origin;
 if(previous && previous.origin!==origin) throw new Error('This receipt belongs to another origin or predates destination binding. Plan again with a new receipt path.');
 if(previous && previous.digest!==source.digest) throw new Error('The manifest or selected export changed after review. Choose a new receipt path to plan again.');
 const request = await orbitConnection(values.origin,values['session-file'],values['dev-key-file'],values['key-file']);
 if(args[0]==='plan'){
  if(previous){
   if(previous.confirmedTeam!==!!values['confirm-team']) throw new Error('Choose a new receipt path when confirming team access.');
   await ownerSettings(request);
   const saved = reviewKey.parse(previous.review);
   const current = await json<Review>(request,`imports/${saved.id}`);
   if(current.fingerprint!==saved.fingerprint) throw new Error('Orbit withdrew or changed this review. Plan again with a new receipt path.');
   console.log(JSON.stringify(shortReceipt(previous.receipt)));
   return;
  }
  console.error('Preparing the Orbit review');
  const prepared = await prepareMove(request,source,!!values['confirm-team']);
  const receipt = await moveReceipt(request,source,prepared);
  const {review,...team} = prepared;
  await writeFile(output,JSON.stringify({origin,review:reviewKey.parse(review),team,receipt,digest:source.digest,readAt,confirmedTeam:!!values['confirm-team']},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify(shortReceipt(receipt)));
 } else {
  if(values['confirm-team']) throw new Error('Use --confirm-team only with plan.');
  if(!previous) throw new Error('Plan and review the import before applying it.');
  // A plan saved by an earlier version says nothing of a newer export.
  const {review:saved,team:{secondLoading={changed:[],gone:[],stopped:[]},...team}} = previous;
  const {id,fingerprint} = reviewKey.parse(saved);
  const review = await json<Review>(request,`imports/${id}`);
  if(review.fingerprint!==fingerprint) throw new Error('Orbit withdrew or changed this review. Plan again.');
  console.error('Applying the saved Orbit review');
  let reportedCheckpoint = 0;
  const receipt = await moveReceipt(request,source,{...team,secondLoading,review},true,(job)=>{
   if(job.state==='completed' || job.checkpoint>=reportedCheckpoint+100){
    console.error(`Orbit checkpoint ${job.checkpoint} (${job.state})`);
    reportedCheckpoint = job.checkpoint;
   }
  });
  await writeFile(output,JSON.stringify({...previous,applied:receipt},null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify(shortReceipt(receipt)));
 }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
}
