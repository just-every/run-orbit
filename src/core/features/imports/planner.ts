import {freeMailDomains} from '../records/public-mail-domains';
import {hubSpotCents} from './hubspot/deal-values';
import {sourceInstant,sourceMoment} from './source-time';
import {readableText} from './readable-text';
import {newTask} from '../tasks/mutations';
import {manualEntryPayload} from '../records/manual';
import { planD1Import,canonicalJson,sha256,type D1ImportContext,type MappingResult,type SourceRecord,type TargetEffect } from '../../../modules/import-kit/d1/index';
import { contactEmailKey,companyDomainKey } from '../records/identity';
import { privacyMatcher,activeSuppressionTokens } from '../records/suppression';
import { readImport,nativeId,email,positive,ids,type Row,type ConnectedSource } from './source';
import { tables,type NativeValue } from './targets';
import type { StopValue } from './targets-stop';
import {mailboxListSql} from './mailboxes';
import type { ImportInput } from './contracts';
import {plannedOwner,importOwnerSnapshots} from './owner-targets';
import {mapImportOwners,importOwners} from './owners';
import {namedCompanies} from './named-companies';
import {earlierRecords} from './earlier-records';
import {readWithoutErased} from './erased-rows';
import {broughtUnder,differences,loadedBefore,ownerSourceId,ownerSourcePayload,pointedRecords,reusableStop,secondLoading,type Before,type ChangedRow,type PointedRecord} from './loaded-before';
import {dealValue} from './deal-currency';
import {isDomain,websiteDomain} from './website';
import {taskCancelled,taskDone,taskPriority,taskType} from './activity';
import type {MailStop} from '../../shared/mail-stop';
import {quoted} from '../../shared/quoted';

/** A custom field keeps a whole number or decimal as a number, and everything else as text. */
function customValues(values:Record<string,string>,vendor:ImportInput['vendor']){
 return Object.fromEntries(Object.entries(values).map(([name,value])=>{
  const number=Number(value);
  const numeric=/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(value);
  return [name,numeric&&(vendor!=='hubspot'||String(number)===value)?number:value];
 }));
}

/** A permission value that is the person's own stop, not merely a missing permission. */
const leftList=(value:string|undefined)=>/^\s*(un[- ]?subscribed?|opt(ed)?[- ]?out|do[- ]not[- ](contact|e-?mail|mail))\b/i.test(value??'');

/** Why somebody is on a do-not-contact list. No reason, or one that says they asked, is their own stop; a bounce or a missing permission is
 * not. Where it says both or neither, as a mail server's "address refused" does, Orbit cannot tell, so a person decides. */
const notTheirs=[/bounc|invalid|undeliver|\bcleaned|mail action|\b[45]\.\d{1,3}\.\d{1,3}\b|\b55\d\b/i,
 /\b(mailbox|user|account|address|recipient|connection|delivery|relay\w*|access)\b.{0,12}\b(unknown|unavailable|full|disabled|not found|refused|rejected|denied)/i,
 /\bnever (opt|subscrib|ask|request|agreed|consent)|\b(not|didn.?t) (opt(ed)?[- ]?in|subscribed?|ask|request)|\b(no|without|missing) (permission|consent|opt[- ]?in|request)/i];
const listReason=(value:string|undefined)=>{
 const reason=value?.trim()??'',held=notTheirs.some(words=>words.test(reason));
 const asked=/unsubscribed?|opt(ed)?[- ]?out|complain|abuse|(marked|reported).{0,9}spam|spam report|\basked|request|refus|\bstop|do[- ]not[- ]|\bdnc\b/i.test(reason);
 return !reason||asked&&!held?'asked':held&&!asked?'held':'unsure';
};

export async function prepareImport(input:ImportInput,context:D1ImportContext,originals:import('../../../modules/import-kit/d1/index').SourceBundle['artifacts']=[],connected?:ConnectedSource){
 const db=context.storage.database,{source,rows,namespace,erased}=input.vendor==='csv'?await readWithoutErased(db,input):{...readImport(input,connected),erased:new Map<Row,{said:Row;record?:string}>()},at=new Date().toISOString(),results=new Map<SourceRecord,MappingResult>(),references=new Map<string,string>();
 source.artifacts.push(...originals);
 const ownerMappingTable=mapImportOwners(rows,input,await importOwners(db));
 // A file imported before other sources assigned deals says nothing of an owner. Without a chosen one it still reads as the same row.
 for(const row of rows)if(['deal','task'].includes(row.kind)&&row.ownerMapping&&(input.vendor==='hubspot'||row.ownerMapping.ownerId)){row.source.payload={...row.source.payload as any,chosenOwner:row.ownerMapping.ownerId};row.source.payloadHash=sha256(canonicalJson(row.source.payload));}
 const settings=await db.prepare("SELECT free_mail_domains_json, timezone, currency FROM workspace_settings WHERE id='workspace'").first<{free_mail_domains_json:string;timezone:string;currency:string}>();
 const timezone=settings?.timezone??'UTC';
 // Pipedrive keeps every note as HTML. The original stays in the private copy of the file.
 const written=(text:string)=>text&&input.vendor==='pipedrive'?readableText(text):text;
 // A converted deal records what it was counted in and at which rate, so a new rate is a changed source to review.
 for(const row of rows){const code=row.kind==='deal'&&row.data.currency?.toUpperCase();if(code&&settings&&code!==settings.currency){row.source.payload={...row.source.payload as any,valuedIn:{currency:settings.currency,rate:row.data.currency_rate||(input.rates?.[code]??null)}};row.source.payloadHash=sha256(canonicalJson(row.source.payload));}}
 const stages=new Set((await db.prepare('SELECT id FROM pipeline_stages').all()).results.map(r=>r.id));
 const shapes:Record<string,Record<string,any>>={};
 for(const [kind,table] of Object.entries(tables)){const columns=(await db.prepare(`PRAGMA table_info(${table})`).all()).results;shapes[kind]=Object.fromEntries(columns.map(c=>[c.name,c.dflt_value==null?null:c.dflt_value.startsWith("'")?c.dflt_value.slice(1,-1).replaceAll("''", "'"):Number(c.dflt_value)]));}
 const nativeKind=(kind:string)=>['call','meeting','email'].includes(kind)?'note':kind;
 const identityKey=(row:Row)=>row.error?null:row.kind==='contact'?contactEmailKey(row.data.email):row.kind==='company'?companyDomainKey(websiteDomain(row.data.domain),freeMailDomains(settings?.free_mail_domains_json)):null;
 const pointed=await pointedRecords(db,namespace,[...rows,...[...erased.values()].map(({said})=>said)]);
 const stopEmails=new Set<string>(),asked=new Set<string>(),unsure=new Set<string>(),consentHolds=new Set<string>(),matchEmail=await privacyMatcher(db as unknown as D1Database),activeStops=await activeSuppressionTokens(db as unknown as D1Database),creationStops=await activeSuppressionTokens(db as unknown as D1Database,true);
 const contactKeys=JSON.stringify([...rows,...[...erased.values()].map(({said})=>said)].filter(row=>row.kind==='contact').flatMap(row=>{const address=email(row.data.email??'');return address?[contactEmailKey(address)]:[];}));
 const known=new Set((await db.prepare("SELECT email_key AS key FROM contacts WHERE email_key IN(SELECT value FROM json_each(?)) UNION SELECT identity_key AS key FROM record_aliases WHERE record_type='contact' AND identity_key IN(SELECT value FROM json_each(?))").bind(contactKeys,contactKeys).all()).results.map(r=>r.key));
 const emailTokens=new Map<string,string[]>();
 for(const row of rows){if(erased.has(row))continue;if(row.kind==='suppression'){const address=email(row.data.email??'');if(address){stopEmails.add(address);const why=listReason(row.data.reason);if(why==='asked')asked.add(address);else if(why==='unsure')unsure.add(address);}else row.error??='Suppression email is invalid.';}if(row.kind==='contact'){
  const address=email(row.data.email??'');if(row.data.email&&!address)row.error??='Email is invalid; provide one address per row.';
  if(address){const tokens=await matchEmail(address);emailTokens.set(address,tokens);if(tokens.some(token=>activeStops.has(token)||!known.has(contactEmailKey(address))&&creationStops.has(token)))stopEmails.add(address);}
  if(address&&(positive(row.data.dnc)&&listReason(row.data.dnc)!=='held'||leftList(row.data.permission))){stopEmails.add(address);asked.add(address);}
  else if(address&&(!!row.data.bounce||positive(row.data.quarantined)||positive(row.data.dnc)))stopEmails.add(address);else if(address&&!permission(row)&&!pointed.has(row))consentHolds.add(address);
 }}
 // A person's own stop also holds for the record their row stands for: either side may have another address by now. A bounce is about the address alone.
 const stopRecords=new Map<string,PointedRecord>();
 const stopRecord=(record:PointedRecord,theirs:boolean)=>{stopRecords.set(record.id,record);for(const mailbox of record.mailboxes){stopEmails.add(mailbox);(theirs?asked:unsure).add(mailbox);}};
 // A stop for somebody erased in Orbit is kept as an anonymous proof, without the address, unless a contact in Orbit or in this file has that address now.
 const erasedStops=new Set<string>();
 for(const {said} of erased.values()){
  const {kind,data}=said,address=email(data.email??''),theirs=leftList(data.permission)||positive(data.dnc)&&listReason(data.dnc)!=='held',person=kind==='contact'?pointed.get(said):undefined;
  if(person&&theirs)stopRecord(person,true);
  if(!address||kind!=='suppression'&&!(kind==='contact'&&(theirs||positive(data.dnc)||!!data.bounce||positive(data.quarantined))))continue;
  if(known.has(contactEmailKey(address))||emailTokens.has(address)){stopEmails.add(address);if(theirs)asked.add(address);}
  else for(const token of await matchEmail(address))if(!activeStops.has(token))erasedStops.add(token);
 }
 // A list may name only the address an earlier import brought them under. Whoever has that address now is stopped by it as well.
 const broughtAs=await broughtUnder(db,[...asked,...unsure]);
 for(const record of broughtAs)stopRecord(record,asked.has(record.address));
 for(const row of rows){
  const record=row.kind==='contact'?pointed.get(row):undefined,address=email(row.data.email??'');if(!record)continue;
  const theirs=positive(row.data.dnc)&&listReason(row.data.dnc)!=='held'||leftList(row.data.permission)||!!address&&asked.has(address);
  if(!theirs&&!(address&&unsure.has(address)))continue;
  stopRecord(record,theirs);
 }
 const listed=new Set(rows.filter(row=>row.kind==='suppression').map(row=>email(row.data.email??'')));
 // A missing permission holds only people new to Orbit: a contact already here keeps the contactability its operators set.
 for(const address of consentHolds)if(!known.has(contactEmailKey(address)))stopEmails.add(address);
 const named=namedCompanies(rows,input.vendor==='csv');
 rows.push(...named.companies);
 // Resolve only explicit source IDs or unambiguous native identity keys. Existing records are linked, never overwritten.
 const emails=[...stopEmails].sort(),records=[...stopRecords.keys()].sort(),withoutAddress=[...stopRecords.values()].filter(record=>!record.mailboxes.length).map(record=>record.id).sort();
 const anonymous=[...erasedStops].sort(),stops=!!emails.length||!!records.length||!!anonymous.length;
 const stopId=await reusableStop(db,namespace,nativeId(namespace,'suppression',sha256(canonicalJson(withoutAddress.length||anonymous.length?{emails,records:withoutAddress,...anonymous.length?{anonymous}:{}}:emails))));
 const existing=new Set<Row>(),duplicates=new Set<string>();
 const identityRows=new Map<string,Row[]>();for(const row of rows){const key=identityKey(row);if(key){const group=identityRows.get(`${row.kind}:${key}`)??[];group.push(row);identityRows.set(`${row.kind}:${key}`,group);}}for(const group of identityRows.values())if(new Set(group.map(r=>r.id)).size>1)for(const row of group)row.error??='Several source IDs share this native identity. Consolidate them explicitly before importing.';
 const markerRows=(await db.prepare('SELECT kind,id,original_json FROM crm_import_targets WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify(rows.filter(r=>r.kind!=='suppression').flatMap(r=>[nativeId(namespace,r.kind,r.id),...r.kind==='task'?[nativeId(namespace,'task-series',r.id),nativeId(namespace,'task-entry',r.id)]:[]]))).all()).results;
 const nativeOriginals=new Map(markerRows.map(r=>[`${r.kind}:${r.id}`,r.original_json]));
 const currentIds=new Map<string,Set<string>>(),identities=new Map<string,string[]>();
 for(const kind of ['company','contact','deal','note','call','meeting','email','task']){const candidates=rows.filter(r=>r.kind===kind),ids=candidates.map(r=>nativeId(namespace,kind,r.id));currentIds.set(kind,new Set((await db.prepare(`SELECT id FROM ${tables[nativeKind(kind)]} WHERE id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all()).results.map(r=>r.id)));
  if(kind==='contact'||kind==='company'){const keys=JSON.stringify(candidates.map(identityKey).filter(Boolean)),column=kind==='contact'?'email_key':'primary_domain_key';
   const matches=(await db.prepare(`SELECT ${column} AS identity_key,id FROM ${tables[kind]} WHERE ${column} IN(SELECT value FROM json_each(?)) UNION SELECT identity_key,survivor_id AS id FROM record_aliases WHERE record_type=? AND identity_key IN(SELECT value FROM json_each(?))`).bind(keys,kind,keys).all()).results;
   for(const match of matches){const key=`${kind}:${match.identity_key}`,list=identities.get(key)??[];if(!list.includes(match.id))list.push(match.id);identities.set(key,list);}
  }
 }
 for(const row of rows){
  const key=`${row.kind}:${row.id}`;if(references.has(key)){duplicates.add(key);continue;}
  if(row.kind==='suppression'){references.set(key,stopId);continue;}
  let id=nativeId(namespace,row.kind,row.id),current=currentIds.get(row.kind)!.has(id);
  if(current&&!nativeOriginals.has(`${nativeKind(row.kind)}:${id}`))existing.add(row);
  if(!current&&(row.kind==='contact'||row.kind==='company')){
   const identity=identityKey(row),record=input.vendor==='csv'?pointed.get(row)?.id:undefined;
   // What the source ID stood for in an earlier import comes before what the address says now.
   const matches=record?[record]:identity?identities.get(`${row.kind}:${identity}`)??[]:[];
   if(matches.length>1)row.error??='Identity matches several existing records.';else if(matches.length){id=matches[0];existing.add(row);}
  }
  references.set(key,id);
 }
 for(const {said,record} of erased.values())if(record)references.set(`${said.kind}:${said.id}`,record);
 // A linked native contact keeps its company and fields. Do not create an unused company for it.
 for(let index=rows.length-1;index>=0;index--){const row=rows[index];if(row.derivedContacts?.every(contact=>existing.has(contact)||contact.error||duplicates.has(`${contact.kind}:${contact.id}`)))rows.splice(index,1);}
 const ownerSnapshots=await importOwnerSnapshots(db,rows.filter(row=>['contact','company'].includes(row.kind)).map(row=>({kind:row.kind,id:references.get(`${row.kind}:${row.id}`)!})));
 // All positive stops and no-consent holds publish in the first atomic kit entry, before any customer creation.
 const saved=await db.prepare('SELECT value_json FROM crm_import_stops WHERE id=?').bind(stopId).first();
 const value:StopValue=saved?JSON.parse(saved.value_json):{emails,asked:[...asked].sort(),unsure:[...unsure].filter(address=>!asked.has(address)).sort(),proofs:[],contacts:[],at};
 if(!saved&&stops){const match=await privacyMatcher(db as unknown as D1Database),tokens=[...new Set([...(await Promise.all(emails.map(address=>match(address)))).flat(),...anonymous])];value.proofs=tokens.map(token=>({mailboxDigest:token,id:nativeId(namespace,'proof',`${stopId}:${token}`),present:1}));
 const contacts=(await db.prepare(`SELECT c.id,c.contactability,c.contactability_revision,${mailboxListSql('c')} AS mailboxes_json FROM contacts c WHERE lower(trim(c.email)) IN(SELECT value FROM json_each(?)) OR c.id IN(SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND lower(trim(identity_key)) IN(SELECT value FROM json_each(?))) OR c.id IN(SELECT value FROM json_each(?)) ORDER BY c.id`).bind(JSON.stringify(emails),JSON.stringify(emails),JSON.stringify(records)).all()).results;
 // Whoever is stopped already stays as they are: writing the same stop again would count as an edit of their record.
 if(records.length)value.records=records;value.already=contacts.filter(c=>c.contactability==='do_not_contact').map(c=>c.id);
 value.contacts=await Promise.all(contacts.filter(c=>c.contactability!=='do_not_contact').map(async c=>{const mailboxes=JSON.parse(c.mailboxes_json) as string[],mailboxDigests=[...new Set((await Promise.all(mailboxes.map(address=>match(address)))).flat())].sort();return{id:c.id,contactability:'do_not_contact',contactability_revision:c.contactability_revision+1,prior:c.contactability,priorRevision:c.contactability_revision,mailboxes,mailboxDigests};}));}
 const stoppedNow=saved?[]:value.contacts.map(contact=>contact.id);
 // The stop also cancels their scheduled letters, and Orbit then puts the deal of such a letter in the queue.
 const lettersStopped=(await db.prepare("SELECT DISTINCT opportunity_id FROM outbound_messages WHERE state='scheduled' AND opportunity_id IS NOT NULL AND contact_id IN(SELECT value FROM json_each(?))").bind(JSON.stringify(stoppedNow)).all()).results.map(row=>row.opportunity_id);
 const ownerEffect=(row:Row)=>row.ownerMapping&&['contact','company'].includes(row.kind)?plannedOwner(ownerSnapshots,namespace,row.kind,references.get(`${row.kind}:${row.id}`)!,row.id,row.ownerMapping,context.authorization.principalId,at,input.account):[];
 // A newer export of the same source: what an earlier import brought is compared, never overwritten. The vendor exports still refuse a changed row at Apply.
 const before=await loadedBefore(db,namespace,rows.filter(row=>input.vendor==='csv'||row.kind==='suppression'),references,existing,new Set([...stoppedNow,...lettersStopped]),row=>ownerEffect(row)[0]),changed:ChangedRow[]=[];
 /** An entry that writes nothing belongs to this plan alone. Under an identity an earlier import used, Apply would prove that whole import again at every step. */
 const once=(sourceId:string)=>sha256(canonicalJson([sourceId,at]));
 /** A row that an earlier import brought. `record` is what it stands for in Orbit, so that erasing the record also finds this file. */
 const brought=(row:Row,held:boolean)=>({broughtBefore:true,record:references.get(`${row.kind}:${row.id}`)!,...held?{held}:{},...row.derivedContacts?{data:{name:row.data.name}}:{}});
 /** Keep a row in the plan without a copy of what it says. Nothing is written for it. */
 function setAside(row:Row,result:MappingResult,mark:Record<string,unknown>){results.set(row.source,result);row.source.sourceId=`rejected:${once(row.source.sourceId)}`;row.source.payload={...mark,...row.reviewColumns?{reviewColumns:row.reviewColumns}:{}};row.source.payloadHash=sha256(canonicalJson(row.source.payload));}
 /** A row that was brought before, when it or its record changed since. Orbit keeps the record; the plan names what is different. */
 function compared(row:Row,now:Extract<Before,{state:'differs'}>,next:NativeValue){
  const found=differences(row,now,next,input.files.find(file=>`${file.kind}/${file.name}`===row.source.location.artifact)?.customFields??[]),held=row.kind==='contact'&&(now.now.row.contactability==='do_not_contact'||stoppedNow.includes(now.now.row.id));
  if(found.length)changed.push({row,now:now.now,differences:found});
  const reason=held&&next.row.contactability==='contactable'?'Stays Do not contact in Orbit. A file never lifts a stop.':'Already in Orbit from an earlier import, with the same details.';
  setAside(row,found.length?{effects:[],rejection:`Already in Orbit, and different there from this file: ${found.map(item=>item.field).join(', ')}. Orbit keeps what it holds. If the file is right, change it in Orbit.`}:{effects:[],unmapped:[{reason}]},brought(row,held));
 }
 const companyFor=named.contactCompanies,earlier=await earlierRecords(db as unknown as D1Database,namespace,rows,references);
 function permission(row:Row){return row.data.permission?.toLowerCase()==='subscribed'||(!row.data.permission&&input.contactability==='confirmed_contactable');}
 /** Why this person starts as Do not contact, kept with the record: an opt-out must not look like a permission nobody asked about. */
 function mailStop(row:Row):MailStop|null{
  const address=email(row.data.email??'');
  if(address&&asked.has(address)||positive(row.data.dnc)&&listReason(row.data.dnc)!=='held'||leftList(row.data.permission))return 'asked';
  if(address&&listed.has(address)||row.data.bounce||positive(row.data.quarantined)||positive(row.data.dnc))return 'held';
  return permission(row)?null:'unknown';
 }
 const erasedKeys=new Set([...erased.values()].filter(({record})=>!record).map(({said})=>`${said.kind}:${said.id}`));
 function linked(row:Row,kind:string,field:string){const values=ids(row.data[field],row.separator);return values.map(value=>{const key=`${kind}:${value}`,match=references.get(key)??earlier.get(key);const file=kind==='deal'?'deals':kind==='company'?'companies':'contacts';if(erasedKeys.has(key))throw new Error(`This row belongs to ${kind} ${quoted(value)}, which was erased in Orbit.`);if(match&&(duplicates.has(key)||rejectedRows.has(key)))throw new Error(`This row belongs to ${kind} ${quoted(value)}, which is in the ${file} file but was not carried. Settle that row first.`);if(!match)throw new Error(`This row names a ${kind} ID that is not in the ${file} file, nor in an earlier import with this name. Add that file, or check the ID.`);return match;});}
 // An email is kept with whoever did come: losing it would make its reader look like someone never written to.
 const partly=new Map<Row,string[]>();
 function linkedMail(row:Row,kind:string,field:string,missing:string[]){return ids(row.data[field],row.separator).flatMap(value=>{try{return linked({...row,data:{[field]:value}},kind,field);}catch(error){missing.push((error as Error).message);return [];}});}
 const rejectedRows=new Set(rows.filter(row=>row.error).map(row=>`${row.kind}:${row.id}`));
 for(const row of rows.sort((a,b)=>['suppression','company','contact','deal','note','call','meeting','email','task'].indexOf(a.kind)-['suppression','company','contact','deal','note','call','meeting','email','task'].indexOf(b.kind))){try{
  if(erased.has(row)){
   const {record}=erased.get(row)!;
   if(record){setAside(row,{effects:[],unmapped:[{reason:'Already in Orbit. This row named somebody erased in Orbit, so Orbit keeps the record as it is and nothing of the row.'}]},{broughtBefore:true,record});continue;}
   if(row.kind!=='suppression')throw new Error('This record, or the person it is about, was erased in Orbit. An import does not bring it back, and Orbit keeps nothing of this row.');
   setAside(row,{effects:[],unmapped:[{reason:'This person was erased in Orbit. The stop holds, and Orbit keeps it without the address.'}]},{broughtBefore:true});continue;
  }
  if(row.error)throw new Error(row.error);if(duplicates.has(`${row.kind}:${row.id}`))throw new Error('Duplicate source ID in this file.');
  const was=before.get(row),differs=was?.state==='differs'?was:null;
  if(row.kind==='suppression'&&was&&(was.state!=='same'||input.vendor==='csv')){setAside(row,{effects:[],unmapped:[{reason:'Already on Orbit’s Do not contact list from an earlier import.'}]},{broughtBefore:true});continue;}
  if(was?.state==='erased')throw new Error('This record was erased in Orbit. An import does not bring it back.');
  if(was?.state==='gone')throw new Error('An earlier import brought this record, and it was deleted in Orbit since. An import does not bring it back.');
  // Orbit has the row as it is, so there is nothing to write. New rows still find its record.
  if(row.kind!=='suppression'&&was?.state==='same'){setAside(row,{effects:[],unmapped:[{reason:'Already in Orbit from an earlier import, with the same details.'}]},brought(row,row.kind==='contact'&&was.value.row.contactability==='do_not_contact'));continue;}
  if(row.kind==='suppression'&&was?.state==='same'){results.set(row.source,{effects:[{targetKind:'reference',targetId:nativeId(namespace,'suppression-reference',row.id),value:was.value}]});continue;}
  if(row.kind==='suppression'){const reference=nativeId(namespace,'suppression-reference',row.id);results.set(row.source,{effects:[{targetKind:'reference',targetId:reference,value:{row:{id:reference,record_kind:'suppression',record_id:stopId,source_id:row.id,mailbox:email(row.data.email)!},links:[]}}]});continue;}
  const ownerMapping=row.ownerMapping,ownerEffects=ownerEffect(row);
  if(existing.has(row)&&!differs){const reference=nativeId(namespace,'reference',`${row.kind}:${row.id}`);results.set(row.source,{effects:[{targetKind:'reference',targetId:reference,value:{row:{id:reference,record_kind:row.kind,record_id:references.get(`${row.kind}:${row.id}`)!,source_id:row.id,mailbox:row.kind==='contact'?email(row.data.email)??null:null},links:[]}},...ownerEffects],unmapped:[{reason:'Already in Orbit, with the same email or website domain. Orbit keeps the saved record and does not apply differences from the file. Only a stop in the file (unsubscribed, bounced or Do not contact) changes whether Orbit may email them.'}]});continue;}
  const id=references.get(`${row.kind}:${row.id}`)!,original=differs?undefined:nativeOriginals.get(`${nativeKind(row.kind)}:${id}`);
  if(original&&row.kind==='task'){const seriesId=nativeId(namespace,'task-series',row.id),entryId=nativeId(namespace,'task-entry',row.id),series=nativeOriginals.get(`task-series:${seriesId}`),entry=nativeOriginals.get(`note:${entryId}`);if(!series||!entry)throw new Error('The imported task source is withdrawn. Start a fresh reviewed export.');results.set(row.source,{effects:[{targetKind:'task-series',targetId:seriesId,value:JSON.parse(series)},{targetKind:'task',targetId:id,value:JSON.parse(original)},{targetKind:'note',targetId:entryId,value:JSON.parse(entry)}]});continue;}
  if(original){results.set(row.source,{effects:[{targetKind:nativeKind(row.kind),targetId:id,value:JSON.parse(original)},...ownerEffects]});continue;}
  const data=row.data,native:Record<string,any>={...shapes[nativeKind(row.kind)],id,created_at:at,updated_at:at},links:Record<string,any>[]=[];
  const stopped=row.kind==='contact'?mailStop(row):null;
  const provenance={...stopped?{mailStop:stopped}:{},vendor:input.vendor,account:input.account,sourceId:row.id,owner:data.owner??null,...ownerMapping?{ownerId:ownerMapping.ownerId}:{},stage:data.stage??null,description:data.description??null,file:row.source.location.artifact.replace(/^[a-z]+\//,''),row:row.source.location.row};
  if(['company','contact','deal'].includes(row.kind))native.custom_fields_json=JSON.stringify({...customValues(row.custom,input.vendor),import_source:JSON.stringify(provenance)});
  if(row.kind==='company'){
   if(!data.name)throw new Error('Company name is required.');const domain=websiteDomain(data.domain);
   if(domain&&!isDomain(domain))throw new Error('Company domain must be a domain without a URL path.');
   Object.assign(native,{name:data.name,primary_domain:domain,primary_domain_key:companyDomainKey(domain,freeMailDomains(settings?.free_mail_domains_json))});
  }
  if(row.kind==='contact'){
   const named=companyFor.get(row),companies=named?[references.get(`company:${named.id}`)!]:linked(row,'company','company_ids');if(named&&(named.error||duplicates.has(`company:${named.id}`)))throw new Error('The company supplied by Company Name was rejected. Check its row in the companies file.');if(companies.length>1)throw new Error('Orbit has one primary company per contact. Choose one source company ID.');
   const name=data.name||[data.first_name,data.last_name].filter(Boolean).join(' ')||null,address=data.email?email(data.email):null;if(!name&&!address)throw new Error('Contact needs a name or email.');
   Object.assign(native,{name,email:address,email_key:contactEmailKey(address),phone:data.phone||null,job_title:data.job_title||null,company_id:companies[0]??null,contactability:address&&!stopEmails.has(address)&&permission(row)?'contactable':'do_not_contact',contactability_revision:0});
  }
  if(row.kind==='deal'){
   const companies=linked(row,'company','company_ids'),contacts=linked(row,'contact','contact_ids');if(companies.length>1)throw new Error('Choose one company ID for the deal.');
   const stage=input.stages[data.stage];if(!stage||!stages.has(stage))throw new Error('Map this row’s source stage to a current Orbit stage.');
   const requireValues=input.vendor==='hubspot'&&input.requireDealValues;
   const reviewedDeal=input.vendor==='hubspot'&&(requireValues||!!data.currency||!!data.status);
   // 1.500 is one and a half in some countries and one thousand five hundred in others.
   if(!reviewedDeal&&/^[1-9]\d{0,2}\.\d{3}$/.test(data.amount??''))throw new Error('Amount can be read two ways. Write it with two decimals and no thousands separator, such as 1500.00.');
   const amount=data.amount?Number(data.amount):0;
   const cents=reviewedDeal?hubSpotCents(data.amount):Math.round(amount*100);
   if(!Number.isFinite(cents)||cents<0||amount<0||cents>100000000000)throw new Error('Amount must be a non-negative decimal in the workspace currency.');
   if(!data.title)throw new Error('Deal title is required.');
   // A date without a time is midnight on the workspace clock, as in the deal editor.
   const close=data.close_date;
   let expectedCloseAt:string|null=null;
   if(close){
    try{expectedCloseAt=reviewedDeal?sourceInstant(close,timezone):sourceMoment(close,timezone);}catch(error){throw new Error(`Close date is invalid. ${(error as Error).message}`);}
    if(!expectedCloseAt)throw new Error('Close date is invalid.');
   }
   const status=data.status?.toLowerCase()||input.outcomes?.[data.stage];
   if(requireValues&&!status)throw new Error('Export this deal with its current Deal Status.');
   if(requireValues&&!data.currency)throw new Error('Export this deal with its source currency.');
   if(status&&!['open','won','lost'].includes(status))throw new Error('Unsupported source deal status. Export the deal status as Open, Won or Lost.');
   const {cents:value,original}=dealValue(cents,data,settings!.currency,input.rates);
   native.custom_fields_json=JSON.stringify({...JSON.parse(native.custom_fields_json),...original});
   if(reviewedDeal){
    const created=Object.entries(row.custom).find(([header])=>header.toLowerCase()==='create date')?.[1];
    if(created)native.created_at=sourceInstant(created,settings?.timezone??'UTC');
   }
   // A close date still to come is a plan, not the day a deal was won or lost.
   if((status==='won'||status==='lost')&&(reviewedDeal||input.vendor==='csv'&&expectedCloseAt&&expectedCloseAt<=at))native.closed_at=expectedCloseAt;
   // A source with its own columns for them says when a deal began and when it was won or lost.
   const dated=(value:string,what:string)=>{try{return sourceInstant(value,settings?.timezone??'UTC');}catch(error){throw new Error(`${what} is invalid. ${(error as Error).message}`);}};
   if(data.created_at)native.created_at=dated(data.created_at,'Created date');
   if(data.closed_at&&(status==='won'||status==='lost')){
    native.closed_at=dated(data.closed_at,'Won or lost date');
    if(native.closed_at>at)throw new Error('Won or lost date is still to come. A deal cannot close after today.');
   }
   Object.assign(native,{title:data.title,lifecycle:status||'open',stage_id:stage,owner_id:ownerMapping?.ownerId??null,company_id:companies[0]??null,value_cents:value,expected_close_at:expectedCloseAt,score:0,band:'low',queue_state:'none',queue_reason:'Imported history; no action approved'});
   for(const [i,contact] of [...new Set(contacts)].entries())links.push({opportunity_id:id,contact_id:contact,is_primary:i===0?1:0,created_at:at});
  }
  if(['note','call','meeting','email'].includes(row.kind)){
   const mail=row.kind==='email',text=written(data.text),occurredAt=sourceMoment(data.occurred_at,timezone);if(!text?.trim()&&!(mail&&data.title))throw new Error(mail?'An email needs a subject or text.':'Note text is required.');if(!occurredAt||Date.parse(occurredAt)>Date.now())throw new Error(`The occurrence time of this ${row.kind} is missing, unreadable or later than now. Map the column that says when it happened.`);
   const missing:string[]=[];for(const kind of ['contact','company','deal'])for(const recordId of mail?linkedMail(row,kind,`${kind}_ids`,missing):linked(row,kind,`${kind}_ids`))links.push({timeline_entry_id:id,record_type:kind==='deal'?'opportunity':kind,record_id:recordId});
   if(!links.length)throw new Error(missing[0]??'A note requires at least one explicit record association.');
   if(missing.length)partly.set(row,missing);
   for(const field of ['created_at','updated_at'])delete native[field];const activity=row.kind==='call'||row.kind==='meeting';if(activity&&(!Number.isInteger(Number(data.duration))||Number(data.duration)<0))throw new Error('Call and meeting duration must be whole non-negative minutes.');
   Object.assign(native,{kind:activity?`manual.${row.kind}`:`import.${row.kind}`,occurred_at:occurredAt,recorded_at:at,actor_type:'import',actor_id:namespace,source:input.vendor,payload_json:JSON.stringify({...mail?{subject:data.title??'',direction:['sent','received'].includes(data.direction)?data.direction:'unknown'}:{},...manualEntryPayload({text,durationMinutes:activity?Number(data.duration):undefined,contactIds:mail?linkedMail(row,'contact','contact_ids',[]):linked(row,'contact','contact_ids')}),importSource:provenance})});
  }
  if(row.kind==='task'){
   const associations=['deal','contact','company'].flatMap(kind=>linked(row,kind,`${kind}_ids`).map(recordId=>({kind:kind==='deal'?'opportunity':kind,recordId}))),primary=associations[0];
   if(!primary)throw new Error('A task requires at least one explicit record association.');
   if(taskCancelled(data.status))throw new Error('This task was cancelled, so it does not come as work to do.');
   const notes=written(data.text)??'',dueAt=sourceMoment(data.due_at,timezone);
   if(notes.length>20000)throw new Error('Task notes exceed 20,000 characters. Export a shorter note explicitly.');
   if(!data.title||data.title.length>300||!dueAt)throw new Error('Task needs a title and a valid due time.');
   const task=newTask({title:data.title,recordType:primary.kind as any,recordId:primary.recordId,ownerId:ownerMapping?.ownerId??null,dueAt,priority:taskPriority(data.priority),type:taskType(data.task_type),notes,recurrence:'none',timezone,reminderMinutes:null},context.authorization.principalId,at);
   Object.assign(native,task,{id,series_id:nativeId(namespace,'task-series',row.id),status:taskDone(data.status)?'completed':'open'});
   if(differs){compared(row,differs,{row:native,links:[]});continue;}
   const seriesId=native.series_id,entryId=nativeId(namespace,'task-entry',row.id),series={row:{id:seriesId,cancelled_at:null,cancelled_by:null,created_at:at},links:[]};
   const entry={row:{id:entryId,kind:'task.created',occurred_at:at,recorded_at:at,actor_type:'import',actor_id:namespace,source:input.vendor,payload_json:JSON.stringify({taskId:id,title:data.title,ownerId:task.owner_id,dueAt:task.due_at,status:native.status,importSource:provenance})},links:associations.map(record=>({timeline_entry_id:entryId,record_type:record.kind,record_id:record.recordId})).sort((a,b)=>`${a.record_type}:${a.record_id}`.localeCompare(`${b.record_type}:${b.record_id}`)),taskId:id};
   results.set(row.source,{effects:[{targetKind:'task-series',targetId:seriesId,value:series},{targetKind:'task',targetId:id,value:{row:native,links:[]}},{targetKind:'note',targetId:entryId,value:entry}]});continue;
  }
  links.sort((a,b)=>row.kind==='deal'?a.contact_id.localeCompare(b.contact_id):`${a.record_type}:${a.record_id}`.localeCompare(`${b.record_type}:${b.record_id}`));
  if(differs){compared(row,differs,{row:native,links});continue;}
  if(Object.values(native).some(v=>typeof v==='number'&&!Number.isFinite(v)))throw new Error('Native record has an unsupported default.');
  results.set(row.source,{effects:[{targetKind:nativeKind(row.kind),targetId:id,value:{row:native,links,...row.kind==='contact'?{suppressionTokens:emailTokens.get(native.email)??[]}:{} } as any},...ownerEffects],...row.derivedContacts?{unmapped:[{reason:'New company, from the Company name column of the contacts file. Orbit does not reuse a company it already has just because the name matches.'}]}:{}});
 }catch(error){row.error=(error as Error).message;
  // A record from an earlier import is in Orbit whatever its row says now, so new history still finds it.
  const held=before.get(row)?.state==='differs';if(!held)rejectedRows.add(`${row.kind}:${row.id}`);if(connected)source.diagnostics.push({severity:'warning',code:'UNSUPPORTED_RECORD',message:row.error,kind:row.kind,sourceId:row.id,location:row.source.location});
  // The exact original remains in kit custody. Rejected rows need only their location and reason in the resumable plan, avoiding unindexed personal-data copies.
  setAside(row,{effects:[],rejection:row.error},{rejected:true,...held?brought(row,false):{}});}}
 for(const row of rows){const result=results.get(row.source);if(row.kind==='deal'&&input.vendor==='csv'&&!row.data.amount&&result&&!result.rejection&&!existing.has(row)&&!erased.has(row))result.unmapped=[...result.unmapped??[],{reason:'This deal has no amount in the file. Orbit counts it as 0 until someone enters one.'}];}
 for(const row of rows){const result=results.get(row.source);if(row.kind==='company'&&row.data.domain?.trim()&&!websiteDomain(row.data.domain)&&result&&!result.rejection&&!existing.has(row))result.unmapped=[...result.unmapped??[],{reason:`${quoted(row.data.domain)} is a page on a site many companies share, so Orbit takes no website domain from it.`}];}
 for(const row of rows){const result=results.get(row.source),deal=row.kind==='deal'&&!existing.has(row)?result?.effects.find(effect=>effect.targetKind==='deal')?.value as any:undefined;if(deal&&deal.row.lifecycle!=='open'&&!deal.row.closed_at)result!.unmapped=[...result!.unmapped??[],{reason:`This ${deal.row.lifecycle} deal has no day it was ${deal.row.lifecycle} in the file. Orbit keeps it as ${deal.row.lifecycle}, and reports for a period leave it out.`}];}
 // An old system often fills in 1 where nobody entered a rate. The deal comes as the file says, and the review names it.
 for(const row of rows){const result=results.get(row.source),code=row.data.currency?.toUpperCase();if(row.kind==='deal'&&code&&row.data.amount&&Number(row.data.currency_rate)===1&&code!==settings?.currency&&result&&!result.rejection&&!existing.has(row))result.unmapped=[...result.unmapped??[],{reason:`The file’s own rate counts 1 ${code} as 1 ${settings?.currency}. Check that somebody meant it.`}];}
 for(const [row,missing] of partly){const result=results.get(row.source)!;if(!result.rejection)result.unmapped=[...result.unmapped??[],...missing.map(reason=>({reason:`Kept without one of its links. ${reason}`}))];}
 for(const row of rows)if(!row.error&&row.unmapped.length){const result=results.get(row.source)!;result.unmapped=[...result.unmapped??[],...row.unmapped.map(column=>({field:`column:${column}`,reason:`Column ${quoted(column)} is not imported. Orbit keeps it only in its private copy of the original file.`}))];}
 // Each task projection has its own source identity. Erasure and preserved
 // undo receipts address one native target per source, just like owner effects.
 const taskSources:SourceRecord[]=[];
 for(const row of rows){const result=results.get(row.source);if(row.kind!=='task'||!result||result.rejection)continue;
  const projections=result.effects.filter(effect=>effect.targetKind!=='task');result.effects=result.effects.filter(effect=>effect.targetKind==='task');
  for(const effect of projections){const kind=effect.targetKind==='note'?'task-entry':'task-series',payload={sourceRowId:row.id,taskId:references.get(`task:${row.id}`)!},projection:SourceRecord={...row.source,kind,payload,payloadHash:sha256(canonicalJson(payload))};taskSources.push(projection);results.set(projection,{effects:[effect]});}
 }
 // Ownership has its own source identity, so erasure can withdraw either native target without sharing a reversible effect.
 const ownershipSources:SourceRecord[]=[];
 const referenceKinds=new Map((await db.prepare("SELECT target_id,json_extract(record_json,'$.sourceKind') AS source_kind FROM ik_provenance WHERE target_kind='reference' AND reversed=0 AND target_id IN(SELECT value FROM json_each(?))").bind(JSON.stringify(rows.flatMap(row=>results.get(row.source)?.effects.filter(effect=>effect.targetKind==='reference').map(effect=>effect.targetId)??[]))).all<{target_id:string;source_kind:string}>()).results.map(row=>[row.target_id,row.source_kind]));
 for(const row of rows){const result=results.get(row.source);if(!result||result.rejection)continue;const reference=result.effects.find(effect=>effect.targetKind==='reference');if(reference&&row.kind!=='suppression')row.source.kind=referenceKinds.get(reference.targetId)??`${row.kind}-reference`;const effects=result.effects.filter(effect=>effect.targetKind.endsWith('-owner'));if(!effects.length)continue;result.effects=result.effects.filter(effect=>!effect.targetKind.endsWith('-owner'));
  const payload=ownerSourcePayload(row,effects[0]),ownerSource:SourceRecord={...row.source,sourceId:ownerSourceId(namespace,row,effects[0].targetId),kind:`${row.kind}-owner`,payload,payloadHash:sha256(canonicalJson(payload))};ownershipSources.push(ownerSource);results.set(ownerSource,{effects});
 }
 if(ownerMappingTable.length){const payload={owners:ownerMappingTable},ownerSource:SourceRecord={namespace,kind:'owner-mapping',sourceId:nativeId(namespace,'owner-mapping',once(canonicalJson(payload))),payload,payloadHash:sha256(canonicalJson(payload)),artifactHash:source.artifacts[0].sha256,location:{artifact:source.artifacts[0].name,pointer:'/owner-mapping'}};ownershipSources.push(ownerSource);results.set(ownerSource,{effects:[]});}
 // Stops that Orbit holds already are named in the plan and not written again.
 const stopsHeld=input.vendor==='csv'&&(!!saved||!stops);
 const payload={emails,...stopsHeld&&saved?{stop:stopId}:{}},safety:SourceRecord={namespace,kind:'safety',sourceId:stopsHeld?once(stopId):stopId,payload,payloadHash:sha256(canonicalJson(payload)),artifactHash:source.artifacts[0].sha256,location:{artifact:source.artifacts[0].name,pointer:'/suppression-first'}};
 const effect:TargetEffect={targetKind:'suppression',targetId:stopId,value:value as any};source.records=[safety,...taskSources.filter(record=>record.kind==='task-series'),...rows.map((r,i)=>duplicates.has(`${r.kind}:${r.id}`)?{...r.source,sourceId:`duplicate-row-${i}:${once(r.id)}`} :r.source),...ownershipSources,...taskSources.filter(record=>record.kind==='task-entry')];results.set(safety,{effects:!stopsHeld&&stops?[effect]:[]});
 const plan=await planD1Import(source,{version:'orbit-csv-v1',map:record=>{const original=record.kind==='safety'?safety:[...rows.map(row=>row.source),...ownershipSources,...taskSources].find(other=>other.kind===record.kind&&other.location.artifact===record.location.artifact&&other.location.row===record.location.row),result=original?results.get(original):undefined;if(!result)throw new Error('Import source mapping is unavailable.');return result;}},{...context,namespace});
 return {plan,...input.vendor==='csv'?{secondLoading:await secondLoading(db,namespace,rows,changed,references,stoppedNow)}:{}};
}
