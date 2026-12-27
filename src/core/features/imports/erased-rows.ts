import {canonicalJson,sha256,type D1Database,type SourceBundle} from '../../../modules/import-kit/d1/index';
import {contactEmailKey} from '../records/identity';
import {erasedMailboxAction,privacyMatcher} from '../records/suppression';
import {parseCsv} from '../../shared/csv';
import type {ImportInput} from './contracts';
import {pointedRecords} from './loaded-before';
import {importOwners} from './owners';
import {email,ids,nativeId,readImport,type ConnectedSource,type Row} from './source';

const history=new Set(['note','call','meeting','email','task']),within='IN(SELECT value FROM json_each(?))';
const erasedSource=(namespace:string,kind:string,id:string)=>sha256(canonicalJson(['workspace',namespace,kind,id]));

/** Which of these source IDs an erasure marked, and the record that is in Orbit all the same: a deal, company or contact is also marked
 * when its row only named the erased person. */
export async function erasedSources(db:D1Database,namespace:string,wanted:{kind:string;id:string}[]){
 const sources=({kind,id}:{kind:string;id:string})=>[kind,`${kind}-reference`].map(name=>erasedSource(namespace,name,id)),all=[...new Set(wanted.flatMap(sources))],marked=new Set<string>();
 // One value sent to D1 has at most 2 MB.
 for(let at=0;at<all.length;at+=5000)for(const row of (await db.prepare(`SELECT identity FROM ik_d1_erased_sources WHERE destination='workspace' AND identity ${within}`).bind(JSON.stringify(all.slice(at,at+5000))).all<{identity:string}>()).results)marked.add(row.identity);
 const erased=wanted.filter(source=>sources(source).some(identity=>marked.has(identity))),held=new Map<string,string>();
 for(const [row,record] of await pointedRecords(db,namespace,erased as Row[]))held.set(`${row.kind}:${row.id}`,record.id);
 // A new file may add an erased buyer to a deal whose earlier row was safe.
 const deals=new Map(wanted.filter(source=>source.kind==='deal').map(source=>[nativeId(namespace,'deal',source.id),source.id]));
 for(const row of (await db.prepare(`SELECT id FROM opportunities WHERE id ${within}`).bind(JSON.stringify([...deals.keys()])).all<{id:string}>()).results)held.set(`deal:${deals.get(row.id)}`,row.id);
 return {marked:new Set(erased.map(source=>`${source.kind}:${source.id}`)),held};
}

/** Rows whose record was erased in Orbit, stops for an erased person, and history about nobody but erased people. `cells` are the erased
 * addresses that other rows still name. */
async function erasedRows(db:D1Database,namespace:string,rows:Row[],input:ImportInput){
 const people=(row:Row)=>history.has(row.kind)&&!row.data.company_ids&&!row.data.deal_ids?ids(row.data.contact_ids,row.separator):[];
 const {marked,held}=await erasedSources(db,namespace,rows.flatMap(row=>{
  const named=row.kind==='deal'?ids(row.data.contact_ids,row.separator):people(row);
  return [{kind:row.kind,id:row.id},...named.map(id=>({kind:'contact',id}))];
 }));
 const found=new Set(rows.filter(row=>{const named=people(row);return marked.has(`${row.kind}:${row.id}`)||!!named.length&&named.every(id=>marked.has(`contact:${id}`)&&!held.has(`contact:${id}`));}));
 const mailboxes=new Set((await db.prepare('SELECT DISTINCT entity_id FROM audit_entries WHERE action=?').bind(erasedMailboxAction).all()).results.map(row=>row.entity_id)),cells=new Set<string>();
 if(mailboxes.size){
  const match=await privacyMatcher(db as any);
  for(const file of input.files)for(const text of parseCsv(file.csv.replace(/^\uFEFF/,'')).slice(1).flat())if(text.includes('@')){const address=email(text.trim());if(address)cells.add(address);}
  for(const address of cells)if(!(await match(address)).some(token=>mailboxes.has(token)))cells.delete(address);
 }
 const stops=rows.filter(row=>row.kind==='suppression'),addresses=[...cells,...stops.filter(row=>found.has(row)).flatMap(row=>email(row.data.email??'')??[])],keys=JSON.stringify(addresses.map(contactEmailKey));
 // Somebody in Orbit, or a person this file brings, has the address now: what the file says of it is about them. A seller's address is no erased person's.
 const live=new Set((await db.prepare(`SELECT email_key AS key FROM contacts WHERE email_key ${within} UNION SELECT identity_key AS key FROM record_aliases WHERE record_type='contact' AND identity_key ${within}`).bind(keys,keys).all()).results.map(row=>row.key));
 // An address that is not valid is nobody's: the plan lists its row.
 for(const row of rows){const address=row.kind==='contact'&&!found.has(row)&&email(row.data.email??'');if(address)live.add(contactEmailKey(address));}
 if(cells.size)for(const address of [...(await importOwners(db)).map(owner=>owner.email),...Object.entries(input.owners??{}).flatMap(([name,id])=>id?[name]:[])])cells.delete(address.trim().toLowerCase());
 for(const address of cells)if(live.has(contactEmailKey(address)))cells.delete(address);
 for(const row of stops){const address=email(row.data.email??'');if(address&&live.has(contactEmailKey(address)))found.delete(row);else if(address&&cells.has(address))found.add(row);}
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
 return {found:[...found],held,cells,refused};
}

/** The same file with these rows, and every cell that is one of these addresses, empty. Everything else keeps its bytes and its place. */
function blankRows(csv:string,blank:ReadonlySet<number>,cells:ReadonlySet<string>){
 const empty=','.repeat(parseCsv(csv.replace(/^\uFEFF/,''))[0].length-1);
 const kept=(cell:string)=>cells.size&&cell.includes('@')&&cells.has((parseCsv(cell)[0]?.[0]??'').trim().toLowerCase())?'':cell;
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
export async function readWithoutErased(db:D1Database,input:ImportInput,originals:SourceBundle['artifacts'],connected?:ConnectedSource){
 const read=readImport(input,connected),{found,held,cells,refused}=await erasedRows(db,read.namespace,read.rows,input),erased=new Map<Row,{said:Row;record?:string;refusedContact?:string}>();
 if(!found.length&&!cells.size){read.source.artifacts.push(...originals);return {...read,erased};}
 const place=(row:Row)=>`${row.source.location.artifact}#${row.source.location.row}`,before=new Map(found.map(row=>[place(row),row]));
 const named=new Set(found.map(row=>`${row.kind}:${row.id}`)),digest=(artifact:SourceBundle['artifacts'][number])=>({...artifact,original:{status:'unavailable',reason:'not-supplied'} as const});
 const next=readImport({...input,files:input.files.map(file=>({...file,csv:blankRows(file.csv,new Set(found.filter(row=>row.source.location.artifact===`${file.kind}/${file.name}`).map(row=>row.source.location.row!)),cells)}))},
  connected&&{...connected,artifacts:connected.artifacts.map(digest),diagnostics:connected.diagnostics.filter(({kind,sourceId})=>!named.has(`${kind}:${sourceId}`))});
 next.source.artifacts.push(...originals.map(digest));
 for(const row of next.rows){const said=before.get(place(row));if(said){row.id=row.source.sourceId=`erased:${place(row)}`;row.error=undefined;erased.set(row,{said,refusedContact:refused.get(said),record:held.get(`${said.kind}:${said.id}`)});}}
 return {...next,erased};
}
