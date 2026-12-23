import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {orbitConnection, type RequestOrbit} from './move-hubspot';

type Row = Record<string,any>;
type Table = {name:string;columns:string[];rows:Row[]};

async function json(request:RequestOrbit, path:string):Promise<any>{
 const response = await request(path);
 if(!response.ok) throw new Error(`GET /api/v1/${path} returned HTTP ${response.status}.`);
 return response.json();
}
/** Words a customer wrote must stay words when a spreadsheet opens the file. A phone number keeps its plus. */
const cell = (value:unknown)=>{
 const text = value===null||value===undefined ? '' : String(value), safe = /^[=+@\-\t\r]/.test(text)&&!/^[+-]?[\d ().-]+$/.test(text) ? `'${text}` : text;
 return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"','""')}"` : safe;
};
export const csvText = ({columns,rows}:Table)=>'\uFEFF'+[columns,...rows.map(row=>columns.map(column=>row[column]))].map(cells=>cells.map(cell).join(',')).join('\r\n')+'\r\n';

const own = (row:Row)=>Object.fromEntries(Object.entries(JSON.parse(row.custom_fields_json||'{}')).filter(([name])=>name!=='import_source')) as Row;
/** The fixed columns first, then every custom field any row has, under its own name. */
function table(name:string, columns:string[], rows:{fixed:Row;custom?:Row}[]):Table{
 const taken = new Set(columns), names = new Map<string,string>();
 for(const field of rows.flatMap(row=>Object.keys(row.custom??{}))) if(!names.has(field)) names.set(field,taken.has(field) ? `${field} (custom field)` : field);
 return {name,columns:[...columns,...names.values()],rows:rows.map(({fixed,custom})=>({...Object.fromEntries(Object.entries(custom??{}).map(([field,value])=>[names.get(field)!,value])),...fixed}))};
}

/** Reads one Orbit as its owner and changes nothing. What the files leave out is counted by name. */
export async function takeOut(request:RequestOrbit){
 const settings = await json(request,'settings');
 if(!settings.owner?.editable) throw new Error('Use a current Orbit installation owner session.');
 const zone = settings.workspace.timezone, list = async(kind:string,column:string):Promise<Row[]>=>(await json(request,`records/${kind}?sort_column=${column}`)).records;
 const day = (value:string|null)=>value ? new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(value)) : '';
 const [companies,contacts,deals] = await Promise.all([list('company','name'),list('contact','name'),list('opportunity','title')]);

 // Notes and letters sit on the records they belong to; the same entry on three records is one row.
 const entries = new Map<string,{entry:Row;contact:Set<string>;company:Set<string>;opportunity:Set<string>}>(), people = new Map<string,Row[]>();
 const records = [...companies.map(row=>['company',row.id]),...contacts.map(row=>['contact',row.id]),...deals.map(row=>['opportunity',row.id])] as ['company'|'contact'|'opportunity',string][];
 const read = async()=>{for(let next = records.shift();next;next = records.shift()){
  const [kind,id] = next, detail = await json(request,`records/${kind}/${id}`);
  if(kind==='opportunity') people.set(id,detail.contacts);
  for(const entry of detail.timeline){
   const known = entries.get(entry.id)??{entry,contact:new Set(),company:new Set(),opportunity:new Set()};
   known[kind].add(id);entries.set(entry.id,known);
  }
 }};
 await Promise.all([read(),read(),read(),read()]);

 const leftOut:Record<string,number> = {}, letters:Row[] = [], notes:Row[] = [], calls:Row[] = [], meetings:Row[] = [];
 for(const {entry,contact,company,opportunity} of [...entries.values()].sort((a,b)=>a.entry.occurred_at<b.entry.occurred_at?-1:1)){
  const said = JSON.parse(entry.payload_json||'{}'), kind = entry.kind as string, signal = entry.signal_type as string|null;
  const row:Row = {id:entry.id,title:said.subject,text:said.text??said.body,occurred_at:entry.occurred_at,duration:said.durationMinutes,contact_ids:[...contact].join(';'),company_ids:[...company].join(';'),deal_ids:[...opportunity].join(';')};
  if(kind==='import.email') letters.push({...row,direction:said.direction});
  else if(kind==='message.accepted') letters.push({...row,direction:'sent'});
  else if(kind==='signal.recorded'&&signal==='email.replied'&&said.body) letters.push({...row,direction:'received'});
  else if(/^(import|manual)\.call$/.test(kind)) calls.push(row);
  else if(/^(import|manual)\.meeting$/.test(kind)) meetings.push(row);
  else if(/^(import|manual)\.note$/.test(kind)) notes.push(row);
  else if(kind==='signal.recorded'&&said.text) notes.push({...row,text:`${said.subject ? `${said.subject}: ` : ''}${said.text}`});
  else{const name = signal??kind;leftOut[name] = (leftOut[name]??0)+1;}
 }
 const tasks:Row[] = [];
 for(let offset = 0,more = true;more;offset += 100){const page = await json(request,`tasks?view=all&owner=all&offset=${offset}`);tasks.push(...page.tasks);more = page.more;}
 const kept = tasks.filter(task=>task.status!=='cancelled');
 if(kept.length<tasks.length) leftOut['cancelled task'] = tasks.length-kept.length;

 const stop = (row:Row)=>row.contactability==='do_not_contact', associated = ['contact_ids','company_ids','deal_ids'], company = new Map(companies.map(row=>[row.id,row.name]));
 const status = (row:Row)=>row.lifecycle as 'open'|'won'|'lost';
 const files = [
  table('companies.csv',['id','name','domain','owner'],companies.map(row=>({fixed:{id:row.id,name:row.name,domain:row.primary_domain,owner:row.ownership?.ownerName},custom:own(row)}))),
  table('contacts.csv',['id','name','email','phone','job_title','company','company_ids','owner','permission','dnc'],contacts.map(row=>({fixed:{id:row.id,name:row.name,email:row.email,phone:row.phone,job_title:row.job_title,
   company:company.get(row.company_id),company_ids:row.company_id,owner:row.ownership?.ownerName,permission:stop(row) ? '' : 'subscribed',dnc:stop(row) ? 'yes' : ''},custom:own(row)}))),
  table('deals.csv',['id','title','company','person','stage','status','amount','close_date','created','owner','reason','company_ids','contact_ids'],deals.map(row=>({fixed:{id:row.id,title:row.title,company:company.get(row.company_id),
   person:people.get(row.id)!.map(person=>person.name??person.email??person.phone).join('; '),stage:row.stage_name,status:status(row),
   // Orbit stores an unknown value as 0. The file leaves it empty.
   amount:row.value_cents ? (row.value_cents/100).toFixed(2) : '',close_date:day(status(row)==='open' ? row.expected_close_at : row.closed_at),created:day(row.created_at),owner:row.owner_name,reason:row.close_reason,
   company_ids:row.company_id,contact_ids:people.get(row.id)!.map(person=>person.id).join(';')},custom:own(row)}))),
  table('emails.csv',['id','occurred_at','direction','title','text',...associated],letters.map(fixed=>({fixed}))),
  table('notes.csv',['id','occurred_at','text',...associated],notes.map(fixed=>({fixed}))),
  table('calls.csv',['id','occurred_at','duration','text',...associated],calls.map(fixed=>({fixed}))),
  table('meetings.csv',['id','occurred_at','duration','text',...associated],meetings.map(fixed=>({fixed}))),
  table('tasks.csv',['id','title','text','due_at','status','priority','task_type','owner',...associated],kept.map(task=>({fixed:{id:task.id,title:task.title,text:task.notes,due_at:task.dueAt,status:task.status.toUpperCase(),priority:task.priority.toUpperCase(),
   task_type:task.type.toUpperCase(),owner:task.ownerName,contact_ids:task.recordType==='contact' ? task.recordId : '',company_ids:task.recordType==='company' ? task.recordId : '',deal_ids:task.recordType==='opportunity' ? task.recordId : ''}}))),
  table('stops.csv',['email'],contacts.filter(row=>stop(row)&&row.email).map(row=>({fixed:{email:row.email}}))),
 ].filter(({name,rows})=>rows.length||name==='contacts.csv');
 const outcomes:Record<string,{deals:number;amount:number;withoutAmount:number}> = {};
 for(const row of deals){const outcome = outcomes[status(row)]??={deals:0,amount:0,withoutAmount:0};outcome.deals++;outcome.amount = Math.round(outcome.amount*100+row.value_cents)/100;if(!row.value_cents) outcome.withoutAmount++;}
 const names = new Set([...companies,...contacts].map(row=>row.ownership?.ownerName).concat(deals.map(row=>row.owner_name),kept.map(task=>task.ownerName)).filter(Boolean));
 // With this file the same folder can be read again by tools/sheet-move.md.
 const move = {source:settings.workspace.name,stages:Object.fromEntries(settings.stages.filter((stage:Row)=>deals.some(row=>row.stage_id===stage.id)).map((stage:Row)=>[stage.name,{pipeline:stage.pipeline_name,stage:stage.name}])),
  owners:Object.fromEntries([...names].map(name=>[name,settings.operators.find((person:Row)=>person.display_name===name&&person.status==='active'&&!person.collaborator)?.email??null]))};
 const counts = {files:Object.fromEntries(files.map(({name,rows})=>[name,rows.length])),deals:outcomes,currency:settings.workspace.currency,
  letters:{sent:letters.filter(row=>row.direction==='sent').length,received:letters.filter(row=>row.direction==='received').length},
  notToBeWrittenTo:{people:contacts.filter(stop).length,withoutEmail:contacts.filter(row=>stop(row)&&!row.email).length},notInTheFiles:leftOut};
 return {files,move,counts};
}

async function main(){
 const {values,positionals} = parseArgs({allowPositionals:true,options:{origin:{type:'string'},'session-file':{type:'string'},'dev-key-file':{type:'string'},folder:{type:'string'}}});
 if(positionals.length||!values.origin||!values.folder) throw new Error('Usage: pnpm exec tsx scripts/take-out.ts --origin URL --session-file FILE|--dev-key-file FILE --folder NEW_DIR');
 const {files,move,counts} = await takeOut(await orbitConnection(values.origin,values['session-file'],values['dev-key-file']));
 // A new folder each time: files of two days must never mix.
 await mkdir(values.folder,{mode:0o700}).catch((error:NodeJS.ErrnoException)=>{throw error.code==='EEXIST' ? new Error(`${values.folder} is there already. Name a new folder.`) : error;});
 for(const file of files) await writeFile(join(values.folder,file.name),csvText(file),{mode:0o600});
 await writeFile(join(values.folder,'move.json'),JSON.stringify(move,null,1)+'\n',{mode:0o600});
 await writeFile(join(values.folder,'counts.json'),JSON.stringify(counts,null,1)+'\n',{mode:0o600});
 console.log(JSON.stringify(counts,null,1));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error((error as Error).message);process.exitCode=1;});
