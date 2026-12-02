import {z} from 'zod';
import {parseCsv} from '../../../shared/csv';
import type {Diagnostic} from '../../../../modules/import-kit/types';
import {canonicalJson,sha256} from '../../../../modules/import-kit/d1/index';
import {defaultMapping, importInput, type ImportFile, type ImportKind} from '../contracts';
import {email, type ConnectedSource} from '../source';
import {HubSpotError} from './provider';
import {archivedIds, notesCsv, vendorId} from './file-notes';

const nativeId=z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const optionsSchema=z.object({
 sourceCurrency:z.string().regex(/^[A-Z]{3}$/).optional(),
 portalId:z.string().regex(/^\d{1,30}$/),
 stages:z.record(z.string().max(200),z.object({id:nativeId,lifecycle:z.enum(['open','won','lost'])}).strict()).default({}),
 owners:z.record(z.string().max(200),nativeId.nullable()).optional(),
}).strict();
const recordParts={companies:'company',contacts:'contact',deals:'deal',notes:'note',suppression:'suppression'} as const;
const extraParts=['confirmedSubscribers','archivedContacts','archivedDeals','tickets','notesApi'] as const;
const sourceLocation=(artifact:string,row:number)=>({artifact,row});
const abort=(message:string):never=>{throw new HubSpotError(400,message);};

function parseTable(csv:string,name:string){
 let lines:string[][];
 try{lines=parseCsv(csv.replace(/^\uFEFF/,''));}catch{throw new HubSpotError(400,`${name}: upload readable UTF-8 CSV with quoted multiline values.`);}
 const headers=lines.shift()??[];
 if(!headers.length||headers.some(header=>!header.trim())||new Set(headers.map(header=>header.trim().toLowerCase())).size!==headers.length)
  abort(`${name}: use nonempty, unique column headers.`);
 if(lines.length>1000)abort(`${name}: at most 1,000 rows can go into one reviewed file.`);
 const column=(label:string)=>headers.findIndex(header=>header.trim().toLowerCase()===label.toLowerCase());
 return {headers,lines,column};
}

async function readFile(file:File){
 if(file.size>2_000_000)abort(`${file.name}: files must be at most 2 MB.`);
 try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());}
 catch{throw new HubSpotError(400,`${file.name}: upload a UTF-8 export.`);}
}

export async function reviewFiles(request:Request){
 let form:FormData;
 try{form=await request.formData();}catch{throw new HubSpotError(400,'Upload multipart/form-data with an options JSON field and named HubSpot files.');}
 let options:unknown;
 try{options=JSON.parse(String(form.get('options')));}catch{throw new HubSpotError(400,'Provide options JSON with the HubSpot portalId and explicit stage mappings.');}
 const parsed=optionsSchema.safeParse(options);
 if(!parsed.success)throw new HubSpotError(400,'Provide options JSON with the HubSpot portalId and explicit stage mappings.');
 const config=parsed.data;
 const parts=new Map<string,File>();
 for(const [key,value] of form.entries()){
  if(key==='options'&&form.getAll(key).length===1&&typeof value==='string')continue;
  if(![...Object.keys(recordParts),...extraParts].includes(key)||typeof value==='string'||parts.has(key))
   throw new HubSpotError(400,`Invalid or repeated HubSpot export part “${key}”.`);
  parts.set(key,value);
 }
 if(!parts.size)abort('Supply at least one HubSpot export file.');
 const fileIdentity=[];
 const originals:ConnectedSource['artifacts']=[];
 for(const [part,file] of parts){
  if(file.size>2_000_000)abort(`${file.name}: files must be at most 2 MB.`);
  const bytes=new Uint8Array(await file.arrayBuffer()),hash=sha256(bytes);
  fileIdentity.push([part,file.name,hash]);
  if(!Object.hasOwn(recordParts,part))originals.push({name:`${part}/${file.name}`,sha256:hash,size:bytes.length,
   original:{status:'available',base64:Buffer.from(bytes).toString('base64')}});
 }
 fileIdentity.sort(([a],[b])=>a.localeCompare(b));
 const digest=sha256(canonicalJson(['hubspot-files-v2',config,fileIdentity]));
 const files:ImportFile[]=[],diagnostics:Diagnostic[]=[],rowValues:Record<string,Record<string,string>>={},errorsForRows:Record<string,string>={};
 diagnostics.push({severity:'warning',code:'HUBSPOT_FILE_EXPORT',message:'Receipt covers supplied files. HubSpot data absent from those files is outside this review.'});
 const connected:ConnectedSource={artifacts:originals,diagnostics,errors:{},rowValues,rowErrors:errorsForRows,rowOrigins:{}};
 const subscribers=new Map<string,{address:string;location:Diagnostic['location']}>();
 const stages:Record<string,string>=Object.create(null),matchedSubscribers=new Set<string>();
 const warn=(kind:string,sourceId:string,location:Diagnostic['location'],message:string,code='HUBSPOT_NOT_CARRIED')=>
  diagnostics.push({severity:'warning',code,kind,sourceId,location,message});

 const notesApi=parts.get('notesApi');
 if(notesApi&&parts.has('notes'))abort('Choose the notes CSV or the notes API JSON for this review.');
 const convertedNotes=notesApi?notesCsv(await readFile(notesApi),notesApi.name,diagnostics):undefined;

 const confirmed=parts.get('confirmedSubscribers');
 if(confirmed){
  const table=parseTable(await readFile(confirmed),confirmed.name),id=table.column('Record ID'),mail=table.column('Email');
  if(id<0||mail<0)abort('The confirmed-subscriber segment needs Record ID and Email.');
  for(const [index,row] of table.lines.entries()){
   const location=sourceLocation(`confirmedSubscribers/${confirmed.name}`,index+2),sourceId=row[id]?.trim()??'',address=email(row[mail]?.trim()??'');
   if(row.length!==table.headers.length||!vendorId.test(sourceId)||!address||subscribers.has(sourceId))
    abort(`Confirmed-subscriber row ${index+2} needs a unique HubSpot Record ID and a valid email. No permission was inferred.`);
   subscribers.set(sourceId,{address:address!,location});
  }
 }

 for(const [part,kind] of Object.entries(recordParts) as [keyof typeof recordParts,ImportKind][]){
  const file=parts.get(part)??(part==='notes'?notesApi:undefined);
  if(!file)continue;
  const csv=part==='notes'&&convertedNotes!==undefined?convertedNotes.csv:await readFile(file),table=parseTable(csv,file.name),mapping=defaultMapping('hubspot',kind,table.headers);
  const id=table.column('Record ID');
  if(kind!=='suppression'&&(id<0||mapping.id!==table.headers[id]))abort(`${file.name}: export the English Record ID column.`);
  if(kind==='suppression'&&!mapping.email)abort(`${file.name}: export the Email column.`);
  // A company-name property is free text. Only associated record IDs establish a link.
  if(kind==='contact'){
   delete mapping.company_name;
   // Only the explicitly confirmed one-to-one segment supplies positive permission.
   delete mapping.permission;
  }
  const owner=table.headers.indexOf(mapping.owner),stage=table.headers.indexOf(mapping.stage),pipeline=table.column('Pipeline');
  const currencies=['Currency','Currency Code','Deal currency code','hs_currency'].map(table.column).filter(index=>index>=0);
  const close=table.headers.indexOf(mapping.close_date),occurred=table.headers.indexOf(mapping.occurred_at);
  const contacts=table.headers.indexOf(mapping.contact_ids);
  const noteText=table.headers.indexOf(mapping.text);
  const oneToOne=table.column('Opted out of email: One to one');
  const attachment=table.column('Attachment IDs')>=0?table.column('Attachment IDs'):table.column('hs_attachment_ids');
  for(const [index,row] of table.lines.entries()){
   const sourceId=row[id]?.trim()??'',rowKey=`${kind}/${file.name}:${index+2}`;
   const original=kind==='note'?convertedNotes?.locations[index]:undefined;
   if(original)connected.rowOrigins![rowKey]={location:original,artifactHash:originals.find(item=>item.name===original.artifact)!.sha256};
   const location=original??sourceLocation(`${kind}/${file.name}`,index+2);
   if(kind!=='suppression'&&sourceId&&!vendorId.test(sourceId))abort(`${file.name}: row ${index+2} needs a numeric HubSpot Record ID.`);
   if(vendorId.test(sourceId))warn(kind,sourceId,location,'Source row supplied.','HUBSPOT_SOURCE_ROW');
   const patch:Record<string,string>={};
   if(kind==='note'&&noteText>=0&&row[noteText]?.trim())patch.text=row[noteText];
   const timestamp=row[occurred]?.trim()||row[close]?.trim();
   if(timestamp&&!/^\d{4}-\d{2}-\d{2}$/.test(timestamp)&&!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp))
    errorsForRows[rowKey]='The timestamp needs its original time-zone offset or UTC designator.';
   if(kind==='deal'){
    const codes=new Set(currencies.map(index=>row[index]?.trim().toUpperCase()).filter(Boolean));
    const amount=row[table.headers.indexOf(mapping.amount)]?.trim();
    if(codes.size>1)errorsForRows[rowKey]='Conflicting source currency columns.';
    const code=[...codes][0]??config.sourceCurrency;
    if(code)patch.source_currency=code;
    if(amount&&!code)errorsForRows[rowKey]='Supply the deal currency or confirm the single source currency in options.';
    if(amount&&!/^\d+(?:\.\d{1,2}0*)?$/.test(amount))
     errorsForRows[rowKey]='Amount must be a non-negative decimal exactly representable in cents.';
    if(!amount)warn(kind,sourceId,location,'No source amount was supplied. Orbit stores zero for an unvalued deal.','HUBSPOT_FIELD_NOT_CARRIED');
   }
   if(kind==='deal'&&stage>=0){
    const contactIds=(row[contacts]??'').split(';').map(value=>value.trim()).filter(Boolean);
    if(new Set(contactIds).size>1){
     patch.no_primary_contact='true';
     warn(kind,sourceId,location,'The export lists multiple contacts without a primary designation. Orbit preserves the links and leaves primary contact unset.','HUBSPOT_FIELD_NOT_CARRIED');
    }
    const label=row[stage]?.trim()??'',pipe=row[pipeline]?.trim(),key=pipe?`${pipe}: ${label}`:label;
    patch.stage=key;
    if(Object.hasOwn(config.stages,key)){
     stages[key]=config.stages[key].id;
     patch.status=config.stages[key].lifecycle;
     if(patch.status!=='open')patch.closed_at=row[close]?.trim()??'';
    }
   }
   if(kind==='contact'){
    const optedOut=row[oneToOne]?.trim().toLowerCase();
    if(optedOut&&!['false','no','0'].includes(optedOut))patch.dnc='true';
    const subscriber=subscribers.get(sourceId);
    if(subscriber&&subscriber.address===email(row[table.headers.indexOf(mapping.email)]?.trim()??'')){
     patch.permission='subscribed';
     matchedSubscribers.add(sourceId);
    }
   }
   if(Object.keys(patch).length)rowValues[rowKey]=patch;
   if(owner>=0&&row[owner]?.trim()&&config.owners?.[row[owner].trim()]===null)
    warn(kind,sourceId,location,'Source owner is explicitly left unassigned.','HUBSPOT_FIELD_NOT_CARRIED');
   for(const attachmentId of (row[attachment]??'').split(';').map(value=>value.trim()).filter(Boolean)){
    if(!vendorId.test(attachmentId))abort(`${file.name}: row ${index+2} needs numeric attachment IDs separated by semicolons.`);
    warn('attachment',attachmentId,location,'Only a HubSpot file ID was exported. Download the file and retain the original record association separately.');
   }
  }
  if(oneToOne>=0&&kind==='contact'&&!mapping.dnc)mapping.dnc=table.headers[oneToOne];
  files.push({kind,name:file.name,csv,mapping,separator:';'});
 }

 for(const part of ['archivedContacts','archivedDeals','tickets'] as const){
  const file=parts.get(part);
  if(!file)continue;
  const text=await readFile(file);
  if(part==='tickets'){
   const table=parseTable(text,file.name),id=table.column('Record ID');
   if(id<0)abort(`${file.name}: include Record ID to reconcile tickets.`);
   for(const [index,row] of table.lines.entries()){
    const sourceId=row[id]?.trim()??'';
    if(!vendorId.test(sourceId))abort(`${file.name}: ticket row ${index+2} needs a numeric Record ID.`);
    warn('ticket',sourceId,sourceLocation(`tickets/${file.name}`,index+2),'Orbit has no CRM ticket record. Retain this ticket in the support tool.');
   }
  }else{
   for(const [index,id] of archivedIds(text,file.name).entries())
    warn(part==='archivedContacts'?'archivedContact':'archivedDeal',id,{artifact:`${part}/${file.name}`,pointer:`/results/${index}`},'Archived in HubSpot. Orbit leaves it inactive and creates no live record.');
  }
 }

 for(const [sourceId,subscriber] of subscribers){
  const matched=matchedSubscribers.has(sourceId);
  warn('confirmedSubscriber',sourceId,subscriber.location,matched?'Explicit source subscription matched the contact. Consent remains subject to suppression and successful record import.':'No contact with this HubSpot Record ID and email was supplied. No permission was granted.',matched?'HUBSPOT_SUBSCRIBER_MATCH':'HUBSPOT_NOT_CARRIED');
 }
 // A file set made entirely of unsupported records still gets a counted receipt.
 const fileInput=importInput.extend({files:z.array(importInput.shape.files.element).max(8)});
 const input=fileInput.safeParse({vendor:'hubspot',account:`HubSpot ${config.portalId}`,files,owners:config.owners,stages});
 if(!input.success)throw new HubSpotError(400,'Provide at least one supported HubSpot record or suppression CSV with valid file names and mappings.');
 return {input:input.data,connected,digest};
}
