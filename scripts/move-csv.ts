import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {applyReview, orbitConnection, ownerSettings, reviewKey, type RequestOrbit, type Review} from './move-hubspot';
import {byReason} from './hubspot-switch';
import {readCsvExport} from './csv-manifest';

type Export = Awaited<ReturnType<typeof readCsvExport>>;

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
 return body as Review;
}

/** Every row of the export is either carried or listed with its reason. */
export function csvReport({files,copies}:Export, review:Review){
 const counts:Record<string,{input:number;carried:number;notCarried:number}> = {};
 const count = (kind:string) => counts[kind]??={input:0,carried:0,notCarried:0};
 const notCarried:{kind:string;id:string;reason:string}[] = [...copies], notes:typeof notCarried = [];
 for(const {kind} of copies){count(kind).input++; count(kind).notCarried++;}
 const outcomes = new Map(review.rows.map(row=>[`${row.location.artifact}#${row.location.row}`,row]));
 for(const file of files) for(const [index,place] of file.rows.entries()){
  const outcome = outcomes.get(`${file.kind}/${file.name}#${index+2}`), id = `${place.file} row ${place.row}`;
  count(file.kind).input++;
  if(!outcome || outcome.status==='rejected'){
   count(file.kind).notCarried++;
   notCarried.push({kind:file.kind,id,reason:outcome?.reason ?? 'Duplicate source row.'});
  } else {
   count(file.kind).carried++;
   if(outcome.reason) notes.push({kind:file.kind,id,reason:outcome.reason});
  }
 }
 return {counts,notCarried,notes,unassignedOwners:(review.owners??[]).filter(owner=>!owner.ownerId).map(({value,count})=>({owner:value,records:count}))};
}
type Report = ReturnType<typeof csvReport>;
const short = (report:Report) => ({...report,notCarried:byReason(report.notCarried),notes:byReason(report.notes)});

async function main(){
 const {values,positionals:[action,...rest]} = parseArgs({allowPositionals:true,options:{
  origin:{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},manifest:{type:'string'},'receipt-file':{type:'string'},
 }});
 const {origin,manifest,'receipt-file':output} = values;
 if(rest.length || !['plan','apply'].includes(action) || !origin || !manifest || !output){
  throw new Error('Usage: pnpm exec tsx scripts/move-csv.ts plan|apply --origin URL --session-file FILE|--dev-key-file FILE --manifest FILE --receipt-file FILE');
 }
 const source = await readCsvExport(manifest), request = await orbitConnection(origin,values['session-file'],values['dev-key-file']);
 const home = new URL(origin).origin;
 if(action==='plan'){
  const review = await planCsvMove(request,source), report = csvReport(source,review);
  await writeFile(output,JSON.stringify({origin:home,digest:source.digest,review:reviewKey.parse({id:review.id,fingerprint:review.fingerprint}),report},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({review:review.id,planned:short(report)},null,1));
  return;
 }
 const saved = JSON.parse(await readFile(output,'utf8'));
 if(saved.origin!==home) throw new Error('This receipt belongs to another Orbit.');
 if(saved.digest!==source.digest) throw new Error('The manifest or a file changed after the plan. Plan again with a new receipt path.');
 await ownerSettings(request);
 const job = await applyReview(request,saved.review);
 await writeFile(output,JSON.stringify({...saved,applied:job},null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify({review:saved.review.id,job,applied:short(saved.report)},null,1));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
}
