import {canonicalJson,sha256,type D1Database,type SourceBundle} from '../../../modules/import-kit/d1/index';
import {textMailboxes,type intakePrivacy} from '../records/intake-privacy';
import {RecordError} from '../records/shared';
import {parseCsv} from '../../shared/csv';
import type {ImportInput} from './contracts';
import {pointedRecords} from './loaded-before';
import {email,ids,nativeId,readImport,type ConnectedSource,type Row} from './source';

const history=new Set(['note','call','meeting','email','task']),within='IN(SELECT value FROM json_each(?))';
const erasedSource=(namespace:string,kind:string,id:string)=>sha256(canonicalJson(['workspace',namespace,kind,id]));

export async function markedSources(db:D1Database,namespace:string,wanted:{kind:string;id:string}[]){
 const sources=({kind,id}:{kind:string;id:string})=>[kind,`${kind}-reference`].map(name=>erasedSource(namespace,name,id)),all=[...new Set(wanted.flatMap(sources))],marked=new Set<string>();
 // One value sent to D1 has at most 2 MB.
 for(let at=0;at<all.length;at+=5000)for(const row of (await db.prepare(`SELECT identity FROM ik_d1_erased_sources WHERE destination='workspace' AND identity ${within}`).bind(JSON.stringify(all.slice(at,at+5000))).all<{identity:string}>()).results)marked.add(row.identity);
 return wanted.filter(source=>sources(source).some(identity=>marked.has(identity)));
}

/** Which of these source IDs an erasure marked, and the record that is in Orbit all the same: a deal, company or contact is also marked
 * when its row only named the erased person. */
export async function erasedSources(db:D1Database,namespace:string,wanted:{kind:string;id:string}[]){
 const erased=await markedSources(db,namespace,wanted),held=new Map<string,string>();
 for(const [row,record] of await pointedRecords(db,namespace,erased as Row[]))held.set(`${row.kind}:${row.id}`,record.id);
 // A new file may add an erased buyer to a deal whose earlier row was safe.
 const deals=new Map(wanted.filter(source=>source.kind==='deal').map(source=>[nativeId(namespace,'deal',source.id),source.id]));
 for(const row of (await db.prepare(`SELECT id FROM opportunities WHERE id ${within}`).bind(JSON.stringify([...deals.keys()])).all<{id:string}>()).results)held.set(`deal:${deals.get(row.id)}`,row.id);
 return {marked:new Set(erased.map(source=>`${source.kind}:${source.id}`)),held};
}

type Screen=Awaited<ReturnType<typeof intakePrivacy>>;
const contains=(cell:string,blocked:ReadonlySet<string>)=>blocked.size>0&&cell.includes('@')&&
 (blocked.has(cell.trim().toLowerCase())||textMailboxes(cell).some(address=>blocked.has(address)));

/** The incoming file is evidence, never proof that an erased address is live.
 * Match before planning, even on malformed, unmapped and alternate columns.
 * Keep new source IDs only in memory to find dependent rows in this load. */
async function erasedRows(db:D1Database,namespace:string,rows:Row[],input:ImportInput,screen:Screen){
 const {marked,held}=await erasedSources(db,namespace,rows.flatMap(row=>[
  {kind:row.kind,id:row.id},...ids(row.data.contact_ids,row.separator).map(id=>({kind:'contact',id}))
 ]));
 const found=new Set<Row>(),cells=new Set<string>();
 if(screen.marked){
  const metadata=[input.account,...Object.keys(input.owners??{})];
  const candidates=new Set<string>(),additional=new Map<string,string[]>();
  for(const file of input.files){
   const [headers,...lines]=parseCsv(file.csv.replace(/^\uFEFF/,''));
   metadata.push(file.name,...headers);
   for(const [index,line] of lines.entries()){
    for(const cell of line)if(cell.includes('@')){
     const address=email(cell.trim());if(address)candidates.add(address);
     for(const value of textMailboxes(cell))candidates.add(value);
    }
    if(file.kind==='contact')additional.set(`${file.kind}/${file.name}#${index+2}`,
     line.filter((_,column)=>headers[column]!==file.mapping.owner));
   }
  }
  for(const value of metadata.flatMap(textMailboxes))candidates.add(value);
  for(const address of await screen.matches(candidates))cells.add(address);
  if(metadata.some(cell=>contains(cell,cells)))throw new RecordError(409,'Remove erased addresses from file names, headers and import settings before review.');
  for(const row of rows){
   const alternate=additional.get(`${row.source.location.artifact}#${row.source.location.row}`);
   if(contains(row.id,cells)||contains(row.data.email??'',cells)||alternate?.some(cell=>contains(cell,cells))
     ||history.has(row.kind)&&[...Object.values(row.data),...Object.values(row.custom)].some(cell=>contains(cell,cells))){
    found.add(row);
    if(row.kind==='contact')marked.add('contact:'+row.id);
   }
  }
 }
 for(const row of rows)if(marked.has(`${row.kind}:${row.id}`))found.add(row);
 // The contact's scoped source receipt is enough, even without a People
 // file or a previous deal. Blank the row before making the kept original.
 // A surviving deal is still a destination for independent notes.
 const refused=new Map<Row,string>();
 for(const row of rows)if(row.kind==='deal'){
  const person=ids(row.data.contact_ids,row.separator).find(id=>marked.has(`contact:${id}`)&&!held.has(`contact:${id}`));
  if(!person)continue;
  // Keep the earlier complete withdrawal for a private row already held.
  if(found.has(row)&&held.has(`deal:${row.id}`)&&[...Object.values(row.data),...Object.values(row.custom)].some(value=>cells.has(value.trim().toLowerCase())))continue;
  found.add(row);
  refused.set(row,person);
 }
 // History on an existing deal can still be independent. Never save
 // a new task, note or other original with a refused buyer or missing deal.
 const deals=new Set([...found].filter(row=>row.kind==='deal'&&!held.has('deal:'+row.id)).map(row=>row.id));
 for(const row of rows)if(history.has(row.kind)&&(
  ids(row.data.contact_ids,row.separator).some(id=>marked.has('contact:'+id)&&!held.has('contact:'+id))||
  ids(row.data.deal_ids,row.separator).some(id=>deals.has(id))))found.add(row);
 return {found:[...found],held,cells,refused};
}

/** The same file with these rows, and every cell that is one of these addresses, empty. Everything else keeps its bytes and its place. */
function blankRows(csv:string,blank:ReadonlySet<number>,cells:ReadonlySet<string>){
 const empty=','.repeat(parseCsv(csv.replace(/^\uFEFF/,''))[0].length-1);
 const kept=(cell:string)=>cell.includes('@')&&contains(parseCsv(cell)[0]?.[0]??'',cells)?'':cell;
 let text='',line='',start=0,row=1,quoted=false,end='\n';
 for(let at=0;at<=csv.length;at++){
  const char=csv[at];
  if(char==='"')quoted=!quoted;
  if(at<csv.length&&(quoted||char!==','&&char!=='\n'&&char!=='\r'))continue;
  const cell=csv.slice(start,at);line+=row===1?cell:kept(cell);start=at+1;
  if(char===','){line+=char;continue;}
  text+=blank.has(row)?empty:line;
  // The last row needs a line break of its own once it is empty.
  if(at===csv.length){if(blank.has(row)||cell&&!line)text+=end;break;}
  line='';
  end=char==='\r'&&csv[at+1]==='\n'?'\r\n':char;
  text+=end;at+=end.length-1;start=at+1;row++;
 }
 return text;
}

/** Read the files without what they say about anybody erased in Orbit, so that no plan, stop or kept original has it again.
 * `erased` are the emptied rows with what they said, which stays in memory, and the record that is in Orbit all the same.
 * `originals` and `connected` are what a connected account answered. That has no rows to empty, so Orbit then keeps only its name and digest. */
export async function readWithoutErased(db:D1Database,input:ImportInput,originals:SourceBundle['artifacts'],screen:Screen,connected?:ConnectedSource){
 const read=readImport(input,connected),{found,held,cells,refused}=await erasedRows(db,read.namespace,read.rows,input,screen),erased=new Map<Row,{said:Row;record?:string;refusedContact?:string}>();
 if(!found.length&&!cells.size){read.source.artifacts.push(...originals);return {...read,erased,removedCells:false};}
 const place=(row:Row)=>`${row.source.location.artifact}#${row.source.location.row}`,before=new Map(found.map(row=>[place(row),row]));
 const named=new Set(found.map(row=>`${row.kind}:${row.id}`)),digest=(artifact:SourceBundle['artifacts'][number])=>({...artifact,original:{status:'unavailable',reason:'not-supplied'} as const});
 const next=readImport({...input,files:input.files.map(file=>({...file,csv:blankRows(file.csv,new Set(found.filter(row=>row.source.location.artifact===`${file.kind}/${file.name}`).map(row=>row.source.location.row!)),cells)}))},
  connected&&{...connected,artifacts:connected.artifacts.map(digest),diagnostics:connected.diagnostics.filter(({kind,sourceId})=>!named.has(`${kind}:${sourceId}`))});
 next.source.artifacts.push(...originals.map(digest));
 for(const row of next.rows){const said=before.get(place(row));if(said){row.id=row.source.sourceId=`erased:${place(row)}`;row.error=undefined;erased.set(row,{said,refusedContact:refused.get(said),record:held.get(`${said.kind}:${said.id}`)});}}
 return {...next,erased,removedCells:cells.size>0};
}
