import {canonicalJson,sha256,type D1Database,type D1UndoEffect,type ImportPlan,type ProvenanceRow,type TargetEffect} from '../../../modules/import-kit/d1/index';
import {ids,nativeId,type Row} from './source';
import {tables,type NativeValue} from './targets';
import {readUndoTargets} from './undo-targets';
import {mailboxListSql} from './mailboxes';

/** What an earlier import under the same name brought for a row. `same`: the row and its record are as they were then, and `value` is what
 * was saved. `differs`: one of them changed, and `now` is the record as Orbit holds it. */
export type Before={state:'same';value:any}|{state:'differs';now:NativeValue;owner:string|null}|{state:'gone'|'erased'};
const nativeKind=(kind:string)=>['call','meeting','email'].includes(kind)?'note':kind,within='IN(SELECT value FROM json_each(?))';
const hash=(value:unknown)=>sha256(canonicalJson(value));
const proofs=async(db:D1Database,targets:string[])=>new Map((await db.prepare(`SELECT target_kind,target_id,record_json FROM ik_provenance WHERE destination='workspace' AND reversed=0 AND target_id ${within}`).bind(JSON.stringify(targets)).all()).results
 .map(row=>[`${row.target_kind}:${row.target_id}`,JSON.parse(row.record_json) as ProvenanceRow]));

export interface PointedRecord {id:string;mailboxes:string[]}
/** Which of these records are in Orbit, a merged one as the record that was kept. */
async function living(db:D1Database,kind:string,ids:string[]){
 const known=JSON.stringify(ids);
 const merged=new Map((await db.prepare(`SELECT retired_id,survivor_id FROM record_merge_claims WHERE record_type=? AND retired_id ${within}`).bind(kind,known).all()).results.map(row=>[row.retired_id,row.survivor_id]));
 const live=new Map((await db.prepare(`SELECT id,${kind==='contact'?mailboxListSql('r'):"'[]'"} AS mailboxes FROM ${tables[kind]} r WHERE id ${within} OR id ${within}`).bind(known,JSON.stringify([...merged.values()])).all()).results.map(row=>[row.id,JSON.parse(row.mailboxes)]));
 return (id:string|undefined):PointedRecord|undefined=>{const now=[id,id&&merged.get(id)].find(id=>live.has(id));return now?{id:now,mailboxes:live.get(now)}:undefined;};
}
/** The person or company each row's source ID stands for in Orbit, whatever address either side has now. */
export async function pointedRecords(db:D1Database,namespace:string,rows:Row[]){
 const found=new Map<Row,PointedRecord>();
 for(const kind of ['contact','company']){
  const own=rows.filter(row=>row.kind===kind),native=(row:Row)=>nativeId(namespace,kind,row.id),reference=(row:Row)=>nativeId(namespace,'reference',`${kind}:${row.id}`);
  const linked=new Map((await db.prepare(`SELECT id,record_id FROM crm_import_references WHERE id ${within}`).bind(JSON.stringify(own.map(reference))).all()).results.map(row=>[row.id,row.record_id]));
  const record=await living(db,kind,[...own.map(native),...linked.values()]);
  for(const row of own){const now=record(native(row))??record(linked.get(reference(row)));if(now)found.set(row,now);}
 }
 return found;
}
/** The people in Orbit whom any earlier import brought under one of these addresses, whatever address they have now. */
export async function broughtUnder(db:D1Database,addresses:string[]){
 if(!addresses.length)return [];
 const wanted=JSON.stringify(addresses),brought=(await db.prepare(`SELECT id,lower(trim(json_extract(original_json,'$.row.email'))) AS address FROM crm_import_targets WHERE kind='contact' AND lower(trim(json_extract(original_json,'$.row.email'))) ${within}
  UNION SELECT record_id,lower(trim(mailbox)) FROM crm_import_references WHERE record_kind='contact' AND lower(trim(mailbox)) ${within}`).bind(wanted,wanted).all<{id:string;address:string}>()).results;
 const record=await living(db,'contact',brought.map(row=>row.id));
 return brought.flatMap(({id,address})=>{const now=record(id);return now?[{...now,address}]:[];});
}

/** A saved stop is used again only while everything it covers is as it left it. Otherwise the file's stops get a new one beside it. */
export async function reusableStop(db:D1Database,namespace:string,first:string){
 for(let id=first;;){
  const current=(await readUndoTargets(db,'workspace',[{expected:{targetKind:'suppression',targetId:id}} as D1UndoEffect])).get(`suppression:${id}`);
  const erased=await db.prepare('SELECT 1 found FROM ik_d1_erased_targets WHERE destination=? AND identity=?').bind('workspace',hash(['workspace','suppression',id])).first();
  if(!current&&!erased)return id;
  const proof=(await proofs(db,[id])).get(`suppression:${id}`);
  if(current&&proof?.valueHash===hash(current.value)&&proof.appliedRevision===current.revision)return id;
  id=nativeId(namespace,'suppression',hash([id,current?.value??null]));
 }
}

export const ownerSourceId=(namespace:string,row:Row,record:string)=>nativeId(namespace,'owner-source',`${row.kind}:${row.id}:${record}`);
export const ownerSourcePayload=(row:Row,effect:TargetEffect)=>{const history=(effect.value as any).history;return {ownerMapping:row.ownerMapping!,sourceRowId:row.id,mailbox:row.kind==='contact'?row.data.email??null:null,recordId:effect.targetId,actorId:history.actor,previousOwnerId:history.previous};};

/** Compare each row with what an earlier import brought for it. A row no import brought is not in the answer.
 * `stopped`: people this import is about to stop, and deals with a letter to them: those records are then no longer the ones that were brought. */
export async function loadedBefore(db:D1Database,namespace:string,rows:Row[],references:ReadonlyMap<string,string>,linked:ReadonlySet<Row>,stopped:ReadonlySet<string>,ownerEffect:(row:Row)=>TargetEffect|undefined){
 const found=new Map<Row,Before>(),places=rows.map(row=>{
  const record=references.get(`${row.kind}:${row.id}`)!,reference=row.kind==='suppression'?nativeId(namespace,'suppression-reference',row.id):nativeId(namespace,'reference',`${row.kind}:${row.id}`);
  const native={kind:nativeKind(row.kind),id:record},own=row.kind==='suppression'||linked.has(row)?{kind:'reference',id:reference}:native;
  return {row,native,brought:[own,...own===native&&row.kind==='task'?[{kind:'task-series',id:nativeId(namespace,'task-series',row.id)},{kind:'note',id:nativeId(namespace,'task-entry',row.id)}]:[]],owner:{kind:`${row.kind}-owner`,id:record}};
 });
 const all=places.flatMap(place=>[...place.brought,place.native,place.owner]).filter(target=>target.id&&(tables[target.kind]||/^(contact|company)-owner$/.test(target.kind)));
 const proof=await proofs(db,all.map(target=>target.id)),current=await readUndoTargets(db,'workspace',all.map(target=>({expected:{targetKind:target.kind,targetId:target.id}}) as D1UndoEffect));
 const saved=new Map((await db.prepare(`SELECT kind,id,original_json FROM crm_import_targets WHERE id ${within}`).bind(JSON.stringify(all.map(target=>target.id))).all()).results.map(row=>[`${row.kind}:${row.id}`,JSON.parse(row.original_json)]));
 const sources=({row}:{row:Row})=>[row.kind,`${row.kind}-reference`].map(kind=>hash(['workspace',namespace,kind,row.id]));
 const erased=new Set((await db.prepare(`SELECT identity FROM ik_d1_erased_sources WHERE destination='workspace' AND identity ${within}`).bind(JSON.stringify(places.flatMap(sources))).all()).results.map(row=>row.identity));
 const untouched=(target:{kind:string;id:string})=>{const key=`${target.kind}:${target.id}`,now=current.get(key),was=proof.get(key);return !!now&&!!was&&was.appliedRevision===now.revision&&was.valueHash===hash(now.value)&&was.valueHash===hash(saved.get(key)??null);};
 for(const place of places){
  const {row,native,brought,owner}=place,key=(target:{kind:string;id:string})=>`${target.kind}:${target.id}`;
  if(sources(place).some(source=>erased.has(source))){found.set(row,{state:'erased'});continue;}
  if(!proof.has(key(brought[0]))&&(brought[0]!==native||!saved.has(key(native))))continue;
  const now=current.get(key(native));
  if(row.kind!=='suppression'&&!now){found.set(row,{state:'gone'});continue;}
  const effect=ownerEffect(row),ownerProof=proof.get(key(owner));
  const same=proof.get(key(brought[0]))?.sourceHash===row.source.payloadHash&&brought.every(untouched)&&!(brought[0]===native&&stopped.has(native.id))
   &&(!effect||untouched(owner)&&ownerProof?.sourceId===ownerSourceId(namespace,row,native.id)&&ownerProof.sourceHash===hash(ownerSourcePayload(row,effect)));
  found.set(row,same?{state:'same',value:saved.get(key(brought[0]))}:{state:'differs',now:now?.value as any,owner:(current.get(key(owner))?.value as any)?.row.owner_id??null});
 }
 return found;
}

/** Rows from an earlier import are not written again. Before anything is, ask once that the records the new rows count on are still in Orbit. */
export async function stillInOrbit(db:D1Database,plan:ImportPlan){
 const named=plan.entries.flatMap(({source})=>{const {broughtBefore,record,stop}=source.payload as {broughtBefore?:boolean;record?:string;stop?:string};
  return source.kind==='safety'&&stop?[{table:'crm_import_stops',id:stop}]:broughtBefore&&record?[{table:tables[nativeKind(source.kind)],id:record}]:[];});
 for(const table of new Set(named.map(row=>row.table))){
  const wanted=new Set(named.filter(row=>row.table===table).map(row=>row.id));
  if((await db.prepare(`SELECT count(*) n FROM ${table} WHERE id ${within}`).bind(JSON.stringify([...wanted])).first<{n:number}>())!.n!==wanted.size)return false;
 }
 return true;
}

/** One detail of a record: what Orbit holds and what the file says. An ID is given a name when the plan is written. */
export interface Difference {field:string;as:'text'|'money'|'date'|'owner'|'stage'|'company'|'records';orbit:any;file:any}
const parsed=(value:unknown)=>{try{return JSON.parse(String(value)) as Record<string,any>;}catch{return {};}};
/** Only what the file has a column for is compared: Orbit may hold more. */
export function differences(row:Row,before:{now:NativeValue;owner:string|null},next:NativeValue,customFields:string[]):Difference[]{
 const was=before.now.row,file=next.row,has=(...fields:string[])=>fields.some(field=>row.data[field]!==undefined),list:Difference[]=[];
 const plain=(value:unknown)=>value===null||value===undefined||value===''?null:Array.isArray(value)?value.join():String(value).trim();
 const add=(field:string,as:Difference['as'],orbit:any,said:any,told=true)=>{if(told&&plain(orbit)!==plain(said))list.push({field,as,orbit,file:said});};
 const others=(value:NativeValue,key:string)=>value.links.map(link=>link[key] as string).sort(),lower=(value:string|null)=>value?.toLowerCase()??null;
 if(row.kind==='company'){add('Name','text',was.name,file.name);add('Website','text',was.primary_domain,file.primary_domain,has('domain'));}
 if(row.kind==='contact'){
  add('Name','text',was.name,file.name,has('name','first_name','last_name'));add('Email','text',lower(was.email),lower(file.email),has('email'));add('Phone','text',was.phone,file.phone,has('phone'));
  add('Job title','text',was.job_title,file.job_title,has('job_title'));add('Company','company',was.company_id,file.company_id,has('company_ids','company_name'));
 }
 if(row.kind==='deal'){
  add('Name','text',was.title,file.title);add('Amount','money',was.value_cents,file.value_cents,has('amount'));add('Stage','stage',was.stage_id,file.stage_id);add('Status','text',was.lifecycle,file.lifecycle);
  add('Expected close','date',was.expected_close_at,file.expected_close_at,has('close_date'));add('Created','date',was.created_at,file.created_at,!!row.data.created_at);
  add('Won or lost on','date',was.closed_at,file.closed_at,!!row.data.closed_at&&was.lifecycle===file.lifecycle);
  add('Company','company',was.company_id,file.company_id,has('company_ids'));add('People','records',others(before.now,'contact_id'),others(next,'contact_id'),has('contact_ids'));
 }
 if(row.kind==='task'){
  const parents=(value:Record<string,any>)=>[value.opportunity_id,value.contact_id,value.company_id].filter(Boolean);
  add('Name','text',was.title,file.title);add('Due','date',was.due_at,file.due_at);add('Status','text',was.status,file.status,has('status'));add('Priority','text',was.priority,file.priority,has('priority'));
  add('Type','text',was.task_type,file.task_type,has('task_type'));add('Notes','text',was.notes,file.notes,has('text'));add('Belongs to','records',parents(was),parents(file));
 }
 if(nativeKind(row.kind)==='note'){
  const said=parsed(was.payload_json),says=parsed(file.payload_json);
  add('Subject','text',said.subject,says.subject,row.kind==='email');add('Text','text',said.text,says.text);add('When','date',was.occurred_at,file.occurred_at);
  add('Minutes','text',said.durationMinutes,says.durationMinutes,has('duration'));add('Belongs to','records',others(before.now,'record_id'),others(next,'record_id'));
 }
 if(['company','contact','deal'].includes(row.kind)){
  const {import_source:first,...orbit}=parsed(was.custom_fields_json),{import_source:_now,...says}=parsed(file.custom_fields_json);
  add('Description','text',parsed(first).description,row.data.description,has('description')&&!!first);
  for(const field of new Set([...Object.keys(says),...customFields]))add(field,'text',orbit[field],says[field]);
 }
 if(row.kind==='deal'||row.kind==='task')add('Owner','owner',was.owner_id,file.owner_id,has('owner'));
 if(row.kind==='company'||row.kind==='contact')add('Owner','owner',before.owner,row.ownerMapping?.ownerId??null,has('owner'));
 return list;
}

const nouns:Record<string,[string,string]>={company:['company','companies'],contact:['person','people'],deal:['deal','deals'],note:['note','notes'],call:['call','calls'],meeting:['meeting','meetings'],email:['email','emails'],task:['task','tasks']};
const nameColumn:Record<string,string>={company:'name',contact:"COALESCE(NULLIF(name,''),email)",deal:'title',task:'title'};
async function namesOf(db:D1Database,records:string[]){
 return new Map((await Promise.all(Object.entries(nameColumn).map(async([kind,column])=>(await db.prepare(`SELECT id,${column} AS name FROM ${tables[kind]} WHERE id ${within}`).bind(JSON.stringify(records)).all()).results))).flat().map(row=>[row.id,row.name as string]));
}
const nameInFile=(row:Row)=>row.data.title||row.data.name||[row.data.first_name,row.data.last_name].filter(Boolean).join(' ')||row.data.email||row.data.text||row.id;
export interface ChangedRow {row:Row;now:NativeValue;differences:Difference[]}
export interface SecondLoading {
 changed:{kind:string;artifact:string;row:number;name:string;differences:{field:string;orbit:string;file:string}[]}[];
 gone:{kind:string;count:number;names:string[]}[];
 otherImport?:{name:string;rows:number};
 stopped:string[];
}
/** What the person who loads a newer export should know before anything is applied. The values are told once, in the answer to the dry run:
 * the saved plan keeps only the names of the fields, so that erasing a person leaves no copy behind. */
export async function secondLoading(db:D1Database,namespace:string,rows:Row[],changed:ChangedRow[],references:ReadonlyMap<string,string>,stopped:string[]):Promise<SecondLoading>{
 const mentioned=changed.flatMap(({now,differences})=>[now.row.id,...differences.flatMap(({as,orbit,file})=>['company','records'].includes(as)?[orbit,file].flat().filter(Boolean):[])]) as string[];
 const names=await namesOf(db,[...mentioned,...stopped]);
 for(const row of rows){const id=references.get(`${row.kind}:${row.id}`);if(id&&!names.has(id))names.set(id,nameInFile(row));}
 const settings=await db.prepare("SELECT timezone,currency FROM workspace_settings WHERE id='workspace'").first<{timezone:string;currency:string}>();
 const people=new Map((await db.prepare('SELECT id,display_name FROM operators').all()).results.map(row=>[row.id,row.display_name])),stages=new Map((await db.prepare('SELECT id,name FROM pipeline_stages').all()).results.map(row=>[row.id,row.name]));
 const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:settings?.timezone??'UTC',dateStyle:'short',timeStyle:'short'});
 const told=({as,orbit,file}:Difference,side:'orbit'|'file',row:Row)=>{
  const value=side==='orbit'?orbit:file;
  if(as==='owner')return value?people.get(value)??'a former user':side==='file'&&row.data.owner?`${row.data.owner}, who is no seller in Orbit`:'nobody';
  if(value===null||value===undefined||value===''||Array.isArray(value)&&!value.length)return 'nothing';
  if(as==='money')return `${(value/100).toFixed(2)} ${settings?.currency??''}`.trim();
  if(as==='date')return clock.format(new Date(value)).replace(/ 00:00$/,'');
  if(as==='stage'){const name=stages.get(value)??value;return side==='file'&&row.data.stage!==name?`${name} (${row.data.stage})`:name;}
  if(as==='company'||as==='records')return [value].flat().map(id=>names.get(id)??'a record no longer in Orbit').join(', ');
  // Two long texts are shown from just before the place where they part.
  const text=String(value),other=String((side==='orbit'?file:orbit)??'');let at=0;while(at<text.length&&text[at]===other[at])at++;
  const from=text.length>100?Math.max(0,at-20):0;return `${from?'…':''}${text.slice(from,from+100)}${text.length>from+100?'…':''}`;
 };
 const own=(await db.prepare("SELECT DISTINCT p.target_kind,COALESCE(r.record_id,p.target_id) AS id,json_extract(p.record_json,'$.sourceKind') AS kind,json_extract(p.record_json,'$.sourceId') AS source FROM ik_provenance p JOIN ik_jobs j ON j.id=p.job_id LEFT JOIN crm_import_references r ON p.target_kind='reference' AND r.id=p.target_id WHERE p.reversed=0 AND p.destination='workspace' AND j.namespace=?").bind(namespace).all<{id:string;kind:string;source:string}>()).results
  .map(row=>({...row,kind:String(row.kind).replace(/-reference$/,'')})).filter(row=>nouns[row.kind]&&!String(row.source).startsWith('company-name:'));
 const loaded=new Set(rows.map(row=>`${row.kind}:${row.id}`)),kinds=[...new Set(rows.map(row=>row.kind))];
 const missing=own.filter(row=>kinds.includes(row.kind)&&!loaded.has(`${row.kind}:${row.source}`)),missingNames=await namesOf(db,missing.map(row=>row.id));
 const notes=new Set((await db.prepare(`SELECT id FROM timeline_entries WHERE id ${within}`).bind(JSON.stringify(missing.map(row=>row.id))).all()).results.map(row=>row.id));
 const gone=kinds.flatMap(kind=>{const still=missing.filter(row=>row.kind===kind&&(missingNames.has(row.id)||notes.has(row.id)));return still.length?[{kind,count:still.length,names:still.flatMap(row=>missingNames.get(row.id)??[]).slice(0,10)}]:[];});
 // The same record IDs under another name are most likely the same tool, about to come in a second time.
 const vendor=namespace.split(':',2).join(':')+':';
 let otherImport:SecondLoading['otherImport'];
 const others=own.length?[]:(await db.prepare("SELECT DISTINCT namespace FROM ik_jobs WHERE destination='workspace' AND substr(namespace,1,length(?))=? AND namespace<>?").bind(vendor,vendor,namespace).all<{namespace:string}>()).results;
 for(const other of others){
  const identities=rows.filter(row=>nouns[row.kind]&&!row.derivedContacts).flatMap(row=>[row.kind,`${row.kind}-reference`].map(kind=>hash(['workspace',other.namespace,kind,row.id])));
  const same=(await db.prepare(`SELECT count(DISTINCT source_identity) n FROM ik_provenance WHERE reversed=0 AND source_identity ${within}`).bind(JSON.stringify(identities)).first<{n:number}>())!.n;
  if(same){otherImport={name:other.namespace.slice(vendor.length),rows:same};break;}
 }
 return {
  changed:changed.map(({row,now,differences})=>({kind:row.kind,artifact:row.source.location.artifact,row:row.source.location.row!,name:names.get(now.row.id)??String(parsed(now.row.payload_json).subject||parsed(now.row.payload_json).text||row.id).slice(0,60),
   differences:differences.map(difference=>({field:difference.field,orbit:told(difference,'orbit',row),file:told(difference,'file',row)}))})),
  gone,...otherImport?{otherImport}:{},stopped:stopped.map(id=>names.get(id)??id),
 };
}
