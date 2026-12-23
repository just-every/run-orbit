import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {applyReview, orbitConnection, ownerSettings, reviewKey, type RequestOrbit, type Review} from './move-hubspot';
import {dealMoney, inCharge} from './move-totals';
import {byReason} from './hubspot-switch';
import {readCsvExport} from './csv-manifest';
import type {SecondLoading} from '../src/core/features/imports/loaded-before';

type Export = Awaited<ReturnType<typeof readCsvExport>>;
type CsvReview = Review & {heldPeople:number;ratesUsed:{rate:string;deals:number}[];currency:string;secondLoading:SecondLoading};
const names = (values:string[], count=values.length) => `${values.map(value=>`“${value}”`).join(', ')}${count>values.length?` and ${count-values.length} more`:''}`;

/** What a newer export of the same old CRM meets in Orbit. Each part is there only when there is something to say. */
function secondReport({changed,gone,otherImport,stopped}:SecondLoading, place:(artifact:string,row:number)=>string){
 return {
  ...otherImport ? {otherImport:`${otherImport.rows} of these rows have the record IDs of rows already imported as “${otherImport.name}”. Under another name Orbit brings them a second time, and every total counts them twice. Unless this is another old CRM, write "account": "${otherImport.name}" and plan again.`} : {},
  ...changed.length ? {differentInOrbit:{
   meaning:'These rows came in with an earlier import, and the file or the record in Orbit has changed since. Orbit keeps what it holds and brings the other rows. If the file is right, a person or the agent must change it in Orbit.',
   rows:changed.flatMap(({kind,artifact,row,name,differences})=>differences.map(({field,orbit,file})=>`${nouns[kind]} “${name}” (${place(artifact,row)}). ${field}: Orbit holds ${orbit}, the file says ${file}.`)),
  }} : {},
  ...stopped.length ? {stoppedInOrbit:`${stopped.length===1?'1 person':`${stopped.length} people`} in Orbit will be marked Do not contact: ${names(stopped)}.`} : {},
  ...gone.length ? {goneFromTheFiles:gone.map(({kind,count,names:some})=>`${count} ${count===1?`${kind==='contact'?'person':kind} from an earlier import is`:`${{company:'companies',contact:'people'}[kind]??`${kind}s`} from an earlier import are`} no longer in these files. Orbit keeps ${count===1?'it':'them'}${some.length?`: ${names(some,count)}`:''}.`)} : {},
 };
}
const nouns:Record<string,string> = {company:'Company',contact:'Person',deal:'Deal',note:'Note',call:'Call',meeting:'Meeting',email:'Email',task:'Task'};

/** Send the files to Orbit's own import review. Nothing is written to the customer records here. */
export async function planCsvMove(request:RequestOrbit, {manifest,files}:Export){
 const settings = await ownerSettings(request);
 const stages = Object.fromEntries(Object.entries(manifest.stages).map(([from,to])=>{
  const matches = settings.stages.filter(stage=>stage.name===to.stage && stage.pipeline_name===to.pipeline);
  if(matches.length!==1) throw new Error(`Stage “${from}”: Orbit has ${matches.length} stages “${to.stage}” in “${to.pipeline}”. It has: ${settings.stages.map(stage=>`${stage.pipeline_name} / ${stage.name}`).join(', ')}.`);
  return [from,matches[0].id];
 }));
 const owners = Object.fromEntries(Object.entries(manifest.owners).map(([from,email])=>{
  if(email===null) return [from,null];
  const seller = settings.operators.find(operator=>operator.email.toLowerCase()===email.toLowerCase() && operator.status==='active' && !operator.collaborator);
  if(!seller) throw new Error(`Owner “${from}”: ${email} is not an active seller in Orbit. The installation owner adds people in Settings › Team; use null to leave the records unassigned.`);
  return [from,seller.id];
 }));
 const outcomes = Object.fromEntries(Object.entries(manifest.stages).flatMap(([from,{outcome}])=>outcome ? [[from,outcome]] : []));
 const response = await request('imports/dry-run','POST',{
  vendor:'csv',account:manifest.account,files:files.map(({rows:_rows,...file})=>file),stages,owners,outcomes,
  ...manifest.rates ? {rates:manifest.rates} : {},contactability:manifest.contactability,
 });
 const body = await response.json();
 if(!response.ok) throw new Error(`Orbit could not plan this import: ${(body as {error?:string}).error ?? `HTTP ${response.status}`}`);
 return {...body as CsvReview,currency:settings.workspace.currency};
}

/** Every row of the export is carried, listed with its reason, or listed with what is different in Orbit. */
export function csvReport({manifest,files,copies}:Export, review:CsvReview){
 const counts:Record<string,{input:number;carried:number;notCarried:number;different?:number}> = {};
 const different = new Set(review.secondLoading.changed.filter(({kind,artifact})=>artifact.startsWith(`${kind}/`)).map(({artifact,row})=>`${artifact}#${row}`));
 const place = (artifact:string, row:number) => {const at = files.find(file=>`${file.kind}/${file.name}`===artifact)?.rows[row-2]; return at ? `${at.file} row ${at.row}` : `${artifact} row ${row}`;};
 const count = (kind:string) => counts[kind]??={input:0,carried:0,notCarried:0};
 const notCarried:{kind:string;id:string;reason:string}[] = [...copies], notes:typeof notCarried = [];
 for(const {kind} of copies){count(kind).input++; count(kind).notCarried++;}
 // A company that only a person's row names is read from that row, so it stands beside the rows and not in their place.
 const own = Map.groupBy(review.rows,row=>row.location.artifact.startsWith(`${row.kind}/`));
 const outcomes = new Map(own.get(true)?.map(row=>[`${row.location.artifact}#${row.location.row}`,row]));
 for(const file of files) for(const [index,place] of file.rows.entries()){
  const outcome = outcomes.get(`${file.kind}/${file.name}#${index+2}`), id = `${place.file} row ${place.row}`;
  count(file.kind).input++;
  if(different.has(`${file.kind}/${file.name}#${index+2}`)) count(file.kind).different = (count(file.kind).different??0)+1;
  else if(!outcome || outcome.status==='rejected'){
   count(file.kind).notCarried++;
   notCarried.push({kind:file.kind,id,reason:outcome?.reason ?? 'Duplicate source row.'});
  } else {
   count(file.kind).carried++;
   if(outcome.reason) notes.push({kind:file.kind,id,reason:outcome.reason});
  }
 }
 return {counts,...secondReport(review.secondLoading,place),companiesNamedOnlyByPeople:own.get(false)?.filter(row=>row.status==='ready').length??0,
  email:{permission:manifest.contactability,heldAsDoNotContact:review.heldPeople},deals:dealMoney(review),rates:review.ratesUsed,inCharge:inCharge(review),notCarried,notes};
}

interface Undone {job:{state:string}|null; undo?:{dispositions:{targetKind:string;targetId:string;disposition:string;reason:string}[]}}
/** Take the import back. Orbit keeps what somebody changed since and what hangs on it, and this names each of those. */
export async function undoCsvMove(request:RequestOrbit, saved:unknown){
 const {id} = reviewKey.parse(saved);
 for(let seen=-1;;){
  const response = await request(`imports/${id}/undo`,'POST',{confirmed:true}), body = await response.json() as Undone & {error?:string};
  if(!response.ok) throw new Error(`Orbit could not undo this import: ${body.error ?? `HTTP ${response.status}`}`);
  const dispositions = body.undo?.dispositions??[];
  if(!body.job || ['undone','rolled_back'].includes(body.job.state)){
   const kept = dispositions.filter(item=>item.disposition==='retained').map(({targetKind,targetId,reason})=>({kind:targetKind,id:targetId,reason}));
   return {state:body.job?.state??'never applied',takenBack:dispositions.length-kept.length,kept};
  }
  if(dispositions.length<=seen) throw new Error(`The undo stopped at “${body.job.state}”. Open the import in Settings › Data.`);
  seen = dispositions.length;
 }
}
type Report = ReturnType<typeof csvReport>;
const short = (report:Report) => ({...report,notCarried:byReason(report.notCarried),notes:byReason(report.notes)});

async function main(){
 const {values,positionals:[action,...rest]} = parseArgs({allowPositionals:true,options:{
  origin:{type:'string'},'key-file':{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},manifest:{type:'string'},'receipt-file':{type:'string'},
 }});
 const {origin,manifest,'receipt-file':output} = values;
 if(rest.length || !['plan','apply','undo'].includes(action) || !origin || !output || !manifest && action!=='undo'){
  throw new Error('Usage: pnpm exec tsx scripts/move-csv.ts plan|apply|undo --origin URL --key-file FILE|--session-file FILE|--dev-key-file FILE --receipt-file FILE, and --manifest FILE for plan and apply');
 }
 const request = await orbitConnection(origin,values['session-file'],values['dev-key-file'],values['key-file']), home = new URL(origin).origin;
 const receipt = async() => {
  const saved = JSON.parse(await readFile(output,'utf8'));
  if(saved.origin!==home) throw new Error('This receipt belongs to another Orbit.');
  return saved;
 };
 if(action==='undo'){
  // The files may be gone by now: the receipt alone says which import it was.
  const saved = await receipt(), undone = await undoCsvMove(request,saved.review);
  await writeFile(output,JSON.stringify({...saved,undone},null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({review:saved.review.id,undone},null,1));
  return;
 }
 const source = await readCsvExport(manifest!);
 if(action==='plan'){
  const review = await planCsvMove(request,source), report = csvReport(source,review);
  await writeFile(output,JSON.stringify({origin:home,digest:source.digest,review:reviewKey.parse({id:review.id,fingerprint:review.fingerprint}),report},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({review:review.id,planned:short(report)},null,1));
  return;
 }
 const saved = await receipt();
 if(saved.digest!==source.digest) throw new Error('The manifest or a file changed after the plan. Plan again with a new receipt path.');
 await ownerSettings(request);
 const job = await applyReview(request,saved.review);
 await writeFile(output,JSON.stringify({...saved,applied:job},null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify({review:saved.review.id,job,applied:short(saved.report)},null,1));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
}
