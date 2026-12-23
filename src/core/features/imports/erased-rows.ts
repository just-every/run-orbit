import {canonicalJson,sha256,type D1Database} from '../../../modules/import-kit/d1/index';
import {contactEmailKey} from '../records/identity';
import {erasedMailboxAction,privacyMatcher} from '../records/suppression';
import {parseCsv} from '../../shared/csv';
import type {ImportInput} from './contracts';
import {email,ids,readImport,type Row} from './source';

const history=new Set(['note','call','meeting','email','task']);
const erasedSource=(namespace:string,kind:string,id:string)=>sha256(canonicalJson(['workspace',namespace,kind,id]));

/** Rows whose record was erased in Orbit, stops for an erased person, and history about nobody but erased people. */
async function erasedRows(db:D1Database,namespace:string,rows:Row[]){
 const sources=(kind:string,id:string)=>[kind,`${kind}-reference`].map(name=>erasedSource(namespace,name,id));
 const people=(row:Row)=>history.has(row.kind)&&!row.data.company_ids&&!row.data.deal_ids?ids(row.data.contact_ids,row.separator):[];
 const wanted=[...new Set(rows.flatMap(row=>[...sources(row.kind,row.id),...people(row).flatMap(id=>sources('contact',id))]))];
 const erased=new Set((await db.prepare("SELECT identity FROM ik_d1_erased_sources WHERE destination='workspace' AND identity IN(SELECT value FROM json_each(?))").bind(JSON.stringify(wanted)).all()).results.map(row=>row.identity));
 const mailboxes=new Set((await db.prepare('SELECT DISTINCT entity_id FROM audit_entries WHERE action=?').bind(erasedMailboxAction).all()).results.map(row=>row.entity_id));
 const gone=(kind:string,id:string)=>sources(kind,id).some(source=>erased.has(source)),match=mailboxes.size?await privacyMatcher(db as any):null,found:Row[]=[];
 for(const row of rows){
  const named=people(row),address=match&&row.kind==='suppression'?email(row.data.email??''):undefined;
  if(gone(row.kind,row.id)||named.length&&named.every(id=>gone('contact',id))||address&&(await match!(address)).some(token=>mailboxes.has(token)))found.push(row);
 }
 // Somebody in Orbit has a listed address now: that stop is about them.
 const keys=JSON.stringify(found.filter(row=>row.kind==='suppression').map(row=>contactEmailKey(row.data.email)).filter(Boolean));
 const live=new Set((await db.prepare("SELECT email_key AS key FROM contacts WHERE email_key IN(SELECT value FROM json_each(?)) UNION SELECT identity_key AS key FROM record_aliases WHERE record_type='contact' AND identity_key IN(SELECT value FROM json_each(?))").bind(keys,keys).all()).results.map(row=>row.key));
 return found.filter(row=>row.kind!=='suppression'||!live.has(contactEmailKey(row.data.email)));
}

/** The same file with these rows empty. Every other row keeps its bytes and its place. */
function blankRows(csv:string,blank:ReadonlySet<number>){
 const empty=','.repeat(parseCsv(csv.replace(/^\uFEFF/,''))[0].length-1);
 let text='',start=0,row=1,quoted=false;
 for(let at=0;at<=csv.length;at++){
  const char=csv[at];
  if(char==='"')quoted=!quoted;
  if(at<csv.length&&(quoted||char!=='\n'&&char!=='\r'))continue;
  text+=blank.has(row)?empty:csv.slice(start,at);
  if(at===csv.length){if(blank.has(row))text+='\n';break;}
  const end=char==='\r'&&csv[at+1]==='\n'?at+1:at;
  text+=csv.slice(at,end+1);start=end+1;at=end;row++;
 }
 return text;
}

/** Read the files without what they say about anybody erased in Orbit, so that no plan, stop or kept original has it again.
 * `erased` are the emptied rows with what they said, which stays in memory. */
export async function readWithoutErased(db:D1Database,input:ImportInput){
 const read=readImport(input),said=await erasedRows(db,read.namespace,read.rows),erased=new Map<Row,Row>();
 if(!said.length)return {...read,erased};
 const place=(row:Row)=>`${row.source.location.artifact}#${row.source.location.row}`,before=new Map(said.map(row=>[place(row),row]));
 const next=readImport({...input,files:input.files.map(file=>{const own=said.filter(row=>row.source.location.artifact===`${file.kind}/${file.name}`);return own.length?{...file,csv:blankRows(file.csv,new Set(own.map(row=>row.source.location.row!)))}:file;})});
 for(const row of next.rows){const was=before.get(place(row));if(was){row.id=row.source.sourceId=`erased:${place(row)}`;row.error=undefined;erased.set(row,was);}}
 return {...next,erased};
}
