import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {dealValue} from '../src/core/features/imports/deal-currency';
import {byReason} from './hubspot-switch';
import {applyReview, orbitConnection, type RequestOrbit} from './move-hubspot';
import {applyBatches, location, reviewBatches, type Batch, type Item} from './pipedrive-batches';
import {readNewerExport, type NewerExport} from './pipedrive-newer';
import type {Finding} from './pipedrive-tables';
import {undoMove, type Kept} from './pipedrive-undo';

interface Settings {
 owner:{editable:boolean}|null; workspace:{timezone:string; currency:string};
 operators:{id:string; email:string; status:string; collaborator:number}[]; stages:{id:string; name:string; pipeline_name:string}[];
}
interface Review {id:string; fingerprint:string; rows:{location:{artifact:string; row:number}; status:'ready'|'linked'|'rejected'; reason:string}[]}
interface Outcome {item:Item; status:Review['rows'][number]['status']; reason:string}
/** The batches already sent, so that an apply cut short goes on where it stopped. */
export interface Progress {batch:number; id:string; fingerprint:string; completed:boolean}

async function json<T>(request:RequestOrbit, path:string, method:'GET'|'POST'='GET', body?:unknown):Promise<T>{
 const response = await request(path,method,body);
 if(!response.ok){
  const said = (await response.json().catch(()=>null)) as {error?:string}|null;
  throw new Error(`${method} /api/v1/${path} returned HTTP ${response.status}${said?.error ? `: ${said.error}` : ''}`);
 }
 return await response.json() as T;
}
export const workspace = async (request:RequestOrbit) => {
 const settings = await json<Settings>(request,'settings');
 if(!settings.owner?.editable) throw new Error('Use a current Orbit installation owner session for this migration.');
 return settings;
};

/** The two things the manifest names in people's words, as Orbit's own records. */
function destinations({choices}:NewerExport, settings:Settings){
 if(settings.workspace.currency!==choices.currency) throw new Error(`Orbit's workspace currency is ${settings.workspace.currency} and the manifest says ${choices.currency}. Settle that in Settings first.`);
 const stage = (from:string, to:{pipeline:string; stage:string}) => {
  const matches = settings.stages.filter(item=>item.name===to.stage && item.pipeline_name===to.pipeline);
  if(matches.length!==1) throw new Error(`Orbit has no single stage “${to.stage}” in a pipeline “${to.pipeline}” for “${from}”. Add it in Settings › Pipelines.`);
  return matches[0].id;
 };
 const owner = (name:string, address:string|null) => {
  if(address===null) return null;
  const match = settings.operators.find(item=>item.email.toLowerCase()===address.toLowerCase() && item.status==='active' && !item.collaborator);
  if(!match) throw new Error(`${name}: nobody with ${address} is an active full user of Orbit. Add them in Settings › Team, or give their work to somebody else in “owners”.`);
  return match.id;
 };
 return {stages:Object.fromEntries([...Object.entries(choices.stages).map(([from,to])=>[from,stage(from,to)]),...choices.leads ? [['leads',stage('leads',choices.leads)]] : []]),
  owners:Object.fromEntries(Object.entries(choices.owners).map(([name,address])=>[name,owner(name,address)]))};
}
async function review(request:RequestOrbit, source:NewerExport, places:ReturnType<typeof destinations>, batch:Batch){
 const saved = await json<Review>(request,'imports/dry-run','POST',{vendor:'pipedrive',account:source.choices.account,files:batch.files,contactability:'mapped_permission',rates:source.choices.rates,...places});
 const outcomes = saved.rows.flatMap(row=>{const item = batch.items.get(location(row.location.artifact,row.location.row)); return item ? [{item,status:row.status,reason:row.reason} satisfies Outcome] : [];});
 if(outcomes.length!==batch.items.size) throw new Error(`Orbit answered for ${outcomes.length} of ${batch.items.size} rows of a review. Nothing was applied.`);
 return {id:saved.id, fingerprint:saved.fingerprint, outcomes};
}

/** What the owner reads before anything changes: Orbit itself has checked every row, and nothing is stored but the answer. */
export async function planMove(request:RequestOrbit, source:NewerExport){
 const places = destinations(source,await workspace(request));
 const checked = await Promise.all(reviewBatches(source.items).map(async batch=>{
  const result = await review(request,source,places,batch);
  // Only the answer matters here. The apply asks again, because each part builds on the one before it.
  await json(request,`imports/${result.id}/undo`,'POST',{confirmed:true});
  return result.outcomes;
 }));
 const outcomes = new Map<Item,Outcome>();
 for(const outcome of checked.flat()) if(outcomes.get(outcome.item)?.status!=='rejected') outcomes.set(outcome.item,outcome);
 const {account,after} = source.choices, {imports} = await json<{imports:{namespace:string; state:string|null}[]}>(request,'imports');
 const again = !after && imports.some(({namespace,state})=>namespace===`orbit:pipedrive:${account}` && state==='completed');
 return report(again ? {...source,warnings:[{kind:'account',file:'',row:0,id:account,reason:`Orbit already holds a move of this account. ${earlierMove}`},...source.warnings]} : source,[...outcomes.values()]);
}
const earlierMove = 'If this is a newer export of it, name the earlier manifest and receipt in “after”: a row Orbit has cannot come a second time once it changed.';

/** Rejected rows must be the ones the owner read about. Anything new stops the move before that part is applied. */
export async function applyMove(request:RequestOrbit, source:NewerExport, planned:ReadonlySet<string>, done:Progress[], save:(progress:Progress[])=>Promise<void>, tell:(words:string)=>void=()=>{}){
 const places = destinations(source,await workspace(request)), batches = applyBatches(source.items), progress = done.slice(), outcomes:Outcome[] = [];
 for(const [index,batch] of batches.entries()){
  let entry = progress.find(item=>item.batch===index);
  if(!entry){
   const checked = await review(request,source,places,batch), surprise = checked.outcomes.filter(({item,status})=>status==='rejected' && !planned.has(id(item.origin)));
   if(surprise.length) throw new Error(`Part ${index+1} of ${batches.length} was not applied: Orbit now refuses ${surprise.length} rows the plan carried, first ${id(surprise[0].item.origin)}: ${surprise[0].reason} Plan again.`);
   entry = {batch:index, id:checked.id, fingerprint:checked.fingerprint, completed:false};
   progress.push(entry); await save(progress);
  }
  if(!entry.completed){
   await applyReview(request,{id:entry.id,fingerprint:entry.fingerprint}).catch((error:Error)=>{
    throw /SOURCE_ID_CONTENT_CONFLICT|NATIVE_EDIT_CONFLICT/.test(error.message) ? new Error(`Part ${index+1} of ${batches.length} stopped: Orbit already has a row of it that changed since. ${earlierMove}`,{cause:error}) : error;
   });
   entry.completed = true; await save(progress);
  }
  const saved = await json<Review>(request,`imports/${entry.id}`);
  outcomes.push(...saved.rows.flatMap(row=>{const item = batch.items.get(location(row.location.artifact,row.location.row)); return item ? [{item,status:row.status,reason:row.reason}] : [];}));
  tell(`Part ${index+1} of ${batches.length} is in Orbit.`);
 }
 return report(source,outcomes);
}

export const id = ({kind,id}:Pick<Finding,'kind'|'id'>) => `${kind} ${id}`;
/** Counts by the export's own record types, the money and the planned work, and every row that stays behind with its reason. */
function report(source:NewerExport, outcomes:Outcome[]){
 const left = [...source.rejected,...outcomes.filter(outcome=>outcome.status==='rejected').map(({item,reason})=>({...item.origin,reason}))], came = outcomes.filter(outcome=>outcome.status!=='rejected').map(outcome=>outcome.item);
 const counts:Record<string,{exported:number; comes:number; staysBehind:number}> = {};
 const count = (kind:string) => counts[kind] ??= {exported:0,comes:0,staysBehind:0};
 for(const item of came){count(item.origin.kind).exported++; count(item.origin.kind).comes++;}
 for(const finding of left){count(finding.kind).exported++; count(finding.kind).staysBehind++;}
 const {currency,rates} = source.choices, counted = ({cells}:Item) => dealValue(Math.round(Number(cells.amount)*100),cells,currency,rates).cents;
 const sum = (items:Item[]) => ({deals:items.length,value:(items.reduce((cents,item)=>cents+counted(item),0)/100).toFixed(2)});
 const deals = came.filter(item=>item.kind==='deal' && item.origin.kind==='deal'), tasks = came.filter(item=>item.kind==='task');
 const perOwner = (items:Item[]) => Object.fromEntries(Object.entries(Object.groupBy(items,item=>item.cells.owner || 'nobody')).map(([name,own])=>[name,own!.length]));
 return {counts,currency,open:sum(deals.filter(item=>item.cells.status==='open')),won:sum(deals.filter(item=>item.cells.status==='won')),lost:sum(deals.filter(item=>item.cells.status==='lost')),
  openDealsOf:perOwner(deals.filter(item=>item.cells.status==='open')),plannedWork:{tasks:tasks.length,of:perOwner(tasks)},
  ...source.choices.after ? {alreadyInOrbit:Object.fromEntries(Object.entries(Object.groupBy(source.before.values(),item=>item.origin.kind)).map(([kind,own])=>[kind,own!.length])),changedSince:source.changed} : {},
  staysBehind:left,warnings:source.warnings,sharedWebsites:source.sharedWebsites,sharedAddresses:source.sharedAddresses};
}

async function main(){
 const {values,positionals:args} = parseArgs({allowPositionals:true,options:{origin:{type:'string'},'key-file':{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},manifest:{type:'string'},'receipt-file':{type:'string'}}});
 if(args.length!==1 || !['plan','apply','undo'].includes(args[0]) || !values.origin || !values.manifest || !values['receipt-file'])
  throw new Error('Usage: pnpm exec tsx scripts/move-pipedrive.ts plan|apply|undo --origin URL --key-file FILE|--session-file FILE|--dev-key-file FILE --manifest FILE --receipt-file FILE');
 const output = values['receipt-file'], origin = new URL(values.origin).origin, request = await orbitConnection(values.origin,values['session-file'],values['dev-key-file'],values['key-file']);
 const {timezone} = (await workspace(request)).workspace;
 const short = (receipt:ReturnType<typeof report>) => ({...receipt,staysBehind:byReason(receipt.staysBehind),warnings:byReason(receipt.warnings)});
 if(args[0]==='plan'){
  const now = Date.now(), source = await readNewerExport(values.manifest,{now,timezone});
  const plan = await planMove(request,source);
  await writeFile(output,JSON.stringify({origin,timezone,readAt:now,digest:source.digest,plan},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify(short(plan),null,1));
  return;
 }
 const saved = JSON.parse(await readFile(output,'utf8')) as {origin:string; timezone:string; readAt:number; digest:string; plan:ReturnType<typeof report>; progress?:Progress[]; undone?:{stays:Kept[]}};
 if(args[0]==='undo'){
  if(saved.origin!==origin) throw new Error(`This receipt is of the move to ${saved.origin}.`);
  const keep = (progress:Progress[]|undefined,stays:Kept[]) => writeFile(output,JSON.stringify({...saved,progress,applied:undefined,undone:{stays}},null,2)+'\n',{mode:0o600});
  const undone = await undoMove(request,saved.progress??[],words=>console.error(words),keep,saved.undone?.stays);
  await keep(undefined,undone);
  console.log(JSON.stringify({stays:undone.length,records:undone},null,1));
  return;
 }
 // A visit booked for tomorrow is work today and history next week. Read the export as it was planned.
 const source = await readNewerExport(values.manifest,{now:saved.readAt,timezone});
 if(saved.origin!==origin || saved.timezone!==timezone || saved.digest!==source.digest) throw new Error('The export, the manifest, the time zone or the Orbit address changed after the plan. Plan again with a new receipt file.');
 saved.undone = undefined;
 const applied = await applyMove(request,source,new Set(saved.plan.staysBehind.map(id)),saved.progress??[],async progress=>{saved.progress = progress; await writeFile(output,JSON.stringify(saved,null,2)+'\n',{mode:0o600});},words=>console.error(words));
 await writeFile(output,JSON.stringify({...saved,applied},null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify(short(applied),null,1));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
