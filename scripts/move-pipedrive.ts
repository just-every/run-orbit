import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {dealValue} from '../src/core/features/imports/deal-currency';
import type {SecondLoading} from '../src/core/features/imports/loaded-before';
import {byReason} from './hubspot-switch';
import {applyReview, orbitConnection, type RequestOrbit} from './move-hubspot';
import {applyBatches, location, reviewBatches, type Batch, type Item} from './pipedrive-batches';
import {readPipedriveExport, type PipedriveExport} from './pipedrive-export';
import type {Finding} from './pipedrive-tables';
import {undoMove, type Kept} from './pipedrive-undo';
import {changedRow, secondReport} from './second-loading';

interface Settings {
 owner:{editable:boolean}|null; workspace:{timezone:string; currency:string};
 operators:{id:string; email:string; status:string; collaborator:number}[]; stages:{id:string; name:string; pipeline_name:string}[];
}
interface Review {id:string; fingerprint:string; rows:{location:{artifact:string; row:number}; status:'ready'|'linked'|'rejected'; reason:string}[]}
/** `different`: Orbit has the row from an earlier import and it says something else, in these words. */
interface Outcome {item:Item; status:Review['rows'][number]['status']; reason:string; different?:string[]}
type Second = Parameters<typeof secondReport>[0];
/** The batches already sent, so that an apply cut short goes on where it stopped. */
export interface Progress {batch:number; id:string; fingerprint:string; completed:boolean; different?:Record<string,string[]>; stopped?:string[]}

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
 if(!settings.owner?.editable) throw new Error('This migration lacks owner access. Stop and tell the owner. Never share a sign-in.');
 return settings;
};

/** The two things the manifest names in people's words, as Orbit's own records. */
function destinations({choices}:PipedriveExport, settings:Settings){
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
/** Every row of a part with Orbit's answer, and the words for those that are different in Orbit. */
function outcomesOf(batch:Batch, rows:Review['rows'], different:Record<string,string[]>):Outcome[]{
 return rows.flatMap(row=>{const at = location(row.location.artifact,row.location.row), item = batch.items.get(at); return item ? [{item,status:row.status,reason:row.reason,...different[at] ? {different:different[at]} : {}}] : [];});
}
async function review(request:RequestOrbit, source:PipedriveExport, places:ReturnType<typeof destinations>, batch:Batch){
 const {id,fingerprint,rows,secondLoading} = await json<Review & {secondLoading:SecondLoading}>(request,'imports/dry-run','POST',{vendor:'pipedrive',account:source.choices.account,files:batch.files,contactability:'mapped_permission',rates:source.choices.rates,...places});
 const different = Object.fromEntries(secondLoading.changed.map(row=>{const at = location(row.artifact,row.row), {origin} = batch.items.get(at)!; return [at,changedRow(row,`${origin.file} row ${origin.row}`)];}));
 const outcomes = outcomesOf(batch,rows,different);
 if(outcomes.length!==batch.items.size) throw new Error(`Orbit answered for ${outcomes.length} of ${batch.items.size} rows of a review. Nothing was applied.`);
 return {id, fingerprint, outcomes, different, secondLoading};
}

/** What the reviews say together about a newer export. A review knows only its own rows, so what is gone from the export
 * is told for a kind of record when one of them held every row of it. A row that stays behind is still in the export. */
function together({items,rejected}:PipedriveExport, checked:{batch:Batch; secondLoading:SecondLoading}[]):Omit<Second,'changed'>{
 const rows = (kind:string, of:Iterable<Item>) => [...of].filter(item=>item.kind===kind).length, other = checked.find(({secondLoading})=>secondLoading.otherImport)?.secondLoading.otherImport;
 // Somebody named in two reviews is one person, and two people can have one name.
 const stopped = new Map(checked.flatMap(({secondLoading:{stopped:names,stoppedIds}})=>stoppedIds.map((id,index)=>[id,names[index]!] as const)));
 const behind = new Set(rejected.filter(row=>row.kind==='deal').map(row=>row.id));
 const really = (row:SecondLoading['gone'][number]) => {
  if(row.kind!=='deal') return [row];
  const ids = row.ids.filter(id=>!behind.has(id));
  return ids.length ? [{...row,ids,count:ids.length,names:row.names.filter((_,index)=>!behind.has(row.ids[index]!))}] : [];
 };
 return {stopped:[...stopped.values()],
  gone:[...new Set(items.map(item=>item.kind))].flatMap(kind=>checked.find(({batch})=>rows(kind,batch.items.values())===rows(kind,items))?.secondLoading.gone.filter(row=>row.kind===kind).flatMap(really) ?? []),
  ...other ? {otherImport:checked.length===1 ? other : {name:other.name}} : {}};
}

/** What the owner reads before anything changes: Orbit itself has checked every row, and nothing is stored but the answer. */
export async function planMove(request:RequestOrbit, source:PipedriveExport){
 const places = destinations(source,await workspace(request));
 const checked = await Promise.all(reviewBatches(source.items).map(async batch=>{
  const result = await review(request,source,places,batch);
  // Only the answer matters here. The apply asks again, because each part builds on the one before it.
  await json(request,`imports/${result.id}/undo`,'POST',{confirmed:true});
  return {batch,...result};
 }));
 const outcomes = new Map<Item,Outcome>();
 for(const outcome of checked.flatMap(result=>result.outcomes)) if(outcomes.get(outcome.item)?.status!=='rejected') outcomes.set(outcome.item,outcome);
 return report(source,[...outcomes.values()],together(source,checked));
}

/** Rejected rows must be the ones the owner read about. Anything new stops the move before that part is applied.
 * A row that is different in Orbit changes nothing there, so it holds nothing up and is named again. */
export async function applyMove(request:RequestOrbit, source:PipedriveExport, planned:ReadonlySet<string>, done:Progress[], save:(progress:Progress[])=>Promise<void>, tell:(words:string)=>void=()=>{}){
 const places = destinations(source,await workspace(request)), batches = applyBatches(source.items), progress = done.slice(), outcomes:Outcome[] = [];
 for(const [index,batch] of batches.entries()){
  let entry = progress.find(item=>item.batch===index);
  if(!entry){
   const checked = await review(request,source,places,batch), surprise = checked.outcomes.filter(({item,status,different})=>status==='rejected' && !different && !planned.has(id(item.origin)));
   if(surprise.length) throw new Error(`Part ${index+1} of ${batches.length} was not applied: Orbit now refuses ${surprise.length} rows the plan carried, first ${id(surprise[0].item.origin)}: ${surprise[0].reason} Plan again.`);
   entry = {batch:index, id:checked.id, fingerprint:checked.fingerprint, completed:false, different:checked.different, stopped:checked.secondLoading.stopped};
   progress.push(entry); await save(progress);
  }
  if(!entry.completed){
   await applyReview(request,{id:entry.id,fingerprint:entry.fingerprint});
   entry.completed = true; await save(progress);
  }
  outcomes.push(...outcomesOf(batch,(await json<Review>(request,`imports/${entry.id}`)).rows,entry.different??{}));
  tell(`Part ${index+1} of ${batches.length} is in Orbit.`);
 }
 return report(source,outcomes,{gone:[],stopped:progress.flatMap(entry=>entry.stopped??[])});
}

export const id = ({kind,id}:Pick<Finding,'kind'|'id'>) => `${kind} ${id}`;
/** Counts by the export's own record types, the money and the planned work, and every row that stays behind with its reason. */
function report(source:PipedriveExport, outcomes:Outcome[], second:Omit<Second,'changed'>){
 const different = outcomes.filter(outcome=>outcome.different), settled = outcomes.filter(outcome=>!outcome.different);
 const left = [...source.rejected,...settled.filter(outcome=>outcome.status==='rejected').map(({item,reason})=>({...item.origin,reason}))], came = settled.filter(outcome=>outcome.status!=='rejected');
 const counts:Record<string,{exported:number; comes:number; staysBehind:number; alreadyInOrbit?:number; differentInOrbit?:number}> = {};
 const count = (kind:string) => {const row = counts[kind] ??= {exported:0,comes:0,staysBehind:0}; row.exported++; return row;};
 for(const {item,status} of came){const row = count(item.origin.kind); if(status==='linked') row.alreadyInOrbit = (row.alreadyInOrbit??0)+1; else row.comes++;}
 for(const {item} of different){const row = count(item.origin.kind); row.differentInOrbit = (row.differentInOrbit??0)+1;}
 for(const finding of left) count(finding.kind).staysBehind++;
 const {currency,rates} = source.choices, counted = ({cells}:Item) => dealValue(Math.round(Number(cells.amount)*100),cells,currency,rates).cents;
 const sum = (items:Item[]) => ({deals:items.length,value:(items.reduce((cents,item)=>cents+counted(item),0)/100).toFixed(2)});
 // What Orbit already has is in its own totals and lists, so the money and the work are those of the new rows.
 const fresh = came.filter(outcome=>outcome.status==='ready').map(outcome=>outcome.item);
 const deals = fresh.filter(item=>item.kind==='deal' && item.origin.kind==='deal'), tasks = fresh.filter(item=>item.kind==='task');
 const perOwner = (items:Item[]) => Object.fromEntries(Object.entries(Object.groupBy(items,item=>item.cells.owner || 'nobody')).map(([name,own])=>[name,own!.length]));
 return {counts,currency,open:sum(deals.filter(item=>item.cells.status==='open')),won:sum(deals.filter(item=>item.cells.status==='won')),lost:sum(deals.filter(item=>item.cells.status==='lost')),
  openDealsOf:perOwner(deals.filter(item=>item.cells.status==='open')),plannedWork:{tasks:tasks.length,of:perOwner(tasks)},
  ...secondReport({...second,changed:different.flatMap(outcome=>outcome.different!)}),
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
  const now = Date.now(), source = await readPipedriveExport(values.manifest,{now,timezone});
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
 const source = await readPipedriveExport(values.manifest,{now:saved.readAt,timezone});
 if(saved.origin!==origin || saved.timezone!==timezone || saved.digest!==source.digest) throw new Error('The export, the manifest, the time zone or the Orbit address changed after the plan. Plan again with a new receipt file.');
 saved.undone = undefined;
 const applied = await applyMove(request,source,new Set(saved.plan.staysBehind.map(id)),saved.progress??[],async progress=>{saved.progress = progress; await writeFile(output,JSON.stringify(saved,null,2)+'\n',{mode:0o600});},words=>console.error(words));
 await writeFile(output,JSON.stringify({...saved,applied},null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify(short(applied),null,1));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
