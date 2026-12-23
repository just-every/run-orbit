import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {parseCsv} from '../src/core/shared/csv';
import {customFieldKinds, defaultMapping, fields, type ImportFile, type ImportInput, type ImportKind} from '../src/core/features/imports/contracts';
import {applyReview, orbitConnection, type RequestOrbit} from './move-hubspot';
import {byReason} from './hubspot-switch';

/** The files a sheet and a mail folder become. Only contacts must be there. */
const names:Record<string,ImportKind> = {
 'stops.csv':'suppression','companies.csv':'company','contacts.csv':'contact','deals.csv':'deal','notes.csv':'note',
 'calls.csv':'call','meetings.csv':'meeting','emails.csv':'email','tasks.csv':'task',
};
const settings = z.object({
 /** The same name on a second run updates the first instead of adding everything twice. */
 source:z.string().trim().min(1).max(100),
 stages:z.record(z.string(),z.object({pipeline:z.string(),stage:z.string()}).strict()).default({}),
 owners:z.record(z.string(),z.email().nullable()).default({}),
}).strict();
const required:Partial<Record<ImportKind,string[]>> = {deal:['id','title','stage','status'],email:['id','occurred_at','direction'],task:['id','title','due_at']};

export async function readSheetFolder(folder:string){
 const text = await readFile(join(folder,'move.json'),'utf8').catch(()=>{throw new Error(`Write ${join(folder,'move.json')} first: the name of the old source, its stages and its owners.`);});
 const config = settings.parse(JSON.parse(text)), files:ImportFile[] = [];
 for(const [name,kind] of Object.entries(names)){
  const csv = await readFile(join(folder,name),'utf8').catch((error:NodeJS.ErrnoException)=>{if(error.code!=='ENOENT')throw error;return null;});
  if(csv===null) continue;
  const headers = parseCsv(csv.replace(/^\uFEFF/,''))[0] ?? [], mapping = defaultMapping('csv',kind,headers), mapped = new Set(Object.values(mapping));
  for(const field of required[kind]??[]) if(!mapping[field]) throw new Error(`${name} needs a column “${field}”.`);
  const rest = headers.filter(header=>header.trim()&&!mapped.has(header));
  if(rest.length && !customFieldKinds.has(kind)) throw new Error(`${name} has a column Orbit has no place for: ${rest.join(', ')}. It takes ${fields[kind].join(', ')}.`);
  files.push({kind,name,csv,mapping,separator:';',...(rest.length?{customFields:rest}:{})});
 }
 if(!files.some(file=>file.kind==='contact')) throw new Error(`Write ${join(folder,'contacts.csv')}.`);
 return {config,files};
}
type Folder = Awaited<ReturnType<typeof readSheetFolder>>;

async function json(request:RequestOrbit, path:string, method:'GET'|'POST'='GET', body?:unknown):Promise<any>{
 const response = await request(path,method,body);
 if(!response.ok) throw new Error(`${method} /api/v1/${path} returned HTTP ${response.status}: ${((await response.json().catch(()=>null)) as {error?:string}|null)?.error ?? 'no reason given'}`);
 return response.json();
}

export async function planSheet(request:RequestOrbit, {config,files}:Folder){
 const now = await json(request,'settings');
 if(!now.owner?.editable) throw new Error('Use a current Orbit installation owner session for this move.');
 const stages = Object.fromEntries(Object.entries(config.stages).map(([from,to])=>{
  const found = now.stages.filter((stage:{name:string;pipeline_name:string})=>stage.name===to.stage&&stage.pipeline_name===to.pipeline);
  if(found.length!==1) throw new Error(`Orbit has no stage “${to.stage}” in the pipeline “${to.pipeline}”. It has: ${now.stages.map((stage:{name:string;pipeline_name:string})=>`${stage.pipeline_name} / ${stage.name}`).join('; ')}.`);
  return [from,found[0].id];
 }));
 const owners = Object.fromEntries(Object.entries(config.owners).map(([from,email])=>{
  const person = email && now.operators.find((operator:{email:string;status:string;collaborator:number})=>operator.email.toLowerCase()===email.toLowerCase()&&operator.status==='active'&&!operator.collaborator);
  if(email&&!person) throw new Error(`${email} is not an active member of this Orbit team. Add them under Settings › Team, or write null to leave the work of “${from}” without an owner.`);
  return [from,person ? person.id : null];
 }));
 return json(request,'imports/dry-run','POST',{vendor:'csv',account:config.source,files,stages,owners,contactability:'mapped_permission'} satisfies ImportInput);
}

interface ReviewRow {kind:string;sourceId:string;location:{artifact:string;row:number};status:string;reason:string}
/** What an owner can hold against the old sheet: rows for each file, deals and money for each outcome, and every row that stays behind. */
export function sheetReceipt({files}:Folder, review:{rows:ReviewRow[];owners?:{value:string;ownerName:string|null;count:number}[]}){
 const rows = files.flatMap(({kind,name,csv,mapping})=>{
  const [headers,...body] = parseCsv(csv.replace(/^\uFEFF/,''));
  return body.map((cells,index)=>{
   const cell = (field:string)=>mapping[field] ? cells[headers.indexOf(mapping[field])]?.trim() ?? '' : '';
   const outcome = review.rows.find(row=>row.location.artifact.endsWith(`${kind}/${name}`)&&row.location.row===index+2);
   return {kind,name,row:index+2,id:cell('id')||cell('email'),cell,comes:!!outcome&&outcome.status!=='rejected',reason:outcome ? outcome.reason : 'Orbit read this row as a repeat of another one.'};
  });
 });
 const counts:Record<string,{inFile:number;comes:number;staysBehind:number}> = {}, deals:Record<string,{deals:number;amount:number;withoutAmount:number}> = {};
 for(const row of rows){
  const count = counts[row.name]??={inFile:0,comes:0,staysBehind:0};
  count.inFile++; if(row.comes) count.comes++; else count.staysBehind++;
  if(row.kind!=='deal'||!row.comes) continue;
  const status = row.cell('status').toLowerCase()||'open', outcome = deals[status]??={deals:0,amount:0,withoutAmount:0}, amount = row.cell('amount');
  outcome.deals++; if(amount) outcome.amount = Math.round((outcome.amount+Number(amount))*100)/100; else outcome.withoutAmount++;
 }
 const finding = ({kind,name,row,id,reason}:typeof rows[number])=>({kind,file:name,row,id,reason});
 const inCharge = Object.fromEntries((review.owners??[]).map(({value,ownerName,count})=>[value,`${ownerName??'nobody'}, ${count} ${count===1 ? 'record' : 'records'}`]));
 return {counts,deals,inCharge,staysBehind:rows.filter(row=>!row.comes).map(finding),toKnow:rows.filter(row=>row.comes&&row.reason).map(finding)};
}

/** Takes back what this move added. What somebody changed in Orbit since stays, and is counted with its reason. */
export async function undoSheet(request:RequestOrbit, id:string){
 for(let before = '';;){
  const {job,undo} = await json(request,`imports/${id}/undo`,'POST',{confirmed:true});
  if(!job||['undone','rolled_back'].includes(job.state)){
   const tally:Record<string,number> = {};
   for(const row of undo?.dispositions??[]){const words = [row.targetKind,row.disposition,row.reason].filter(Boolean).join(': ');tally[words] = (tally[words]??0)+1;}
   return {undone:true,records:tally};
  }
  const step = `${job.checkpoint}/${undo.dispositions.length}`;
  if(step===before) throw new Error(`Undo of import ${id} stopped progressing. Open Settings › Data in Orbit.`);
  before = step;
 }
}

async function main(){
 const {values,positionals:[verb,...more]} = parseArgs({allowPositionals:true,options:{origin:{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},folder:{type:'string'},'receipt-file':{type:'string'}}});
 const {origin,folder,'receipt-file':output} = values;
 if(more.length||!['plan','apply','undo'].includes(verb)||!origin||!folder||!output) throw new Error('Usage: pnpm exec tsx scripts/move-sheet.ts plan|apply|undo --origin URL --session-file FILE|--dev-key-file FILE --folder DIR --receipt-file FILE');
 const request = await orbitConnection(origin,values['session-file'],values['dev-key-file']);
 if(verb==='plan'){
  const source = await readSheetFolder(folder), review = await planSheet(request,source), receipt = sheetReceipt(source,review);
  await writeFile(output,JSON.stringify({origin:new URL(origin).origin,review:{id:review.id,fingerprint:review.fingerprint},receipt},null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({...receipt,staysBehind:byReason(receipt.staysBehind),toKnow:byReason(receipt.toKnow)},null,1));
  console.log('Nothing is saved yet. Show the owner these numbers, then run apply.');
  return;
 }
 const saved = JSON.parse(await readFile(output,'utf8'));
 if(saved.origin!==new URL(origin).origin) throw new Error('This receipt belongs to another Orbit. Plan again.');
 if(verb==='undo'){
  console.log(JSON.stringify(await undoSheet(request,saved.review.id),null,1));
  return;
 }
 let reported = -100;
 await applyReview(request,saved.review,job=>{if(job.state==='completed'||job.checkpoint>=reported+100){reported = job.checkpoint;console.error(`Orbit checkpoint ${job.checkpoint} (${job.state})`);}});
 console.log(JSON.stringify({applied:true,counts:saved.receipt.counts,deals:saved.receipt.deals},null,1));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error((error as Error).message);process.exitCode=1;});
