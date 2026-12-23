import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, dirname, resolve} from 'node:path';
import {z} from 'zod';
import {parseCsv} from '../src/core/shared/csv';
import {defaultMapping, importInput, maxFileRows, type ImportFile} from '../src/core/features/imports/contracts';
import {readableText} from '../src/core/features/imports/readable-text';
import {bookedMeeting, cancelledMeeting, mailDirection, unsentMail} from './hubspot-activities';
import {mailLine, openWork} from './hubspot-switch';
import {currencyColumn, customColumns, mergedCompany, primaryCompanyColumn, settleTable, sharedDomains, statusColumn, tableChoices, type Table} from './hubspot-tables';

const path = z.string().min(1);
const activityKinds = ['note', 'call', 'meeting', 'task', 'email'] as const;
const manifest = z.object({
 account: z.string().min(1).max(100),
 files: z.object({company:path, contact:path, deal:path, suppression:path.optional()}).strict(),
 activities: z.partialRecord(z.enum(activityKinds), z.array(path).min(1)).default({}),
 stages: z.record(z.string(), z.object({pipeline:z.string(), stage:z.string()}).strict()),
 members: z.object({
  active:path, inactive:path.optional(), operatorIds:z.array(z.string().regex(/^\d+$/)),
  owners:z.record(z.string(), z.string().regex(/^\d+$/).nullable()),
 }).strict().optional(),
 subscriptions: z.object({optedIn:path, type:z.string().min(1), optedOutColumn:z.string().min(1).optional(), stopColumns:z.array(z.string().min(1)).default([])}).strict().optional(),
 ...tableChoices,
}).strict();

const recordId = z.string().regex(/^\d+$/);
const page = z.object({
 results:z.array(z.object({
  id:recordId, archived:z.boolean(), createdAt:z.string(), updatedAt:z.string(),
  properties:z.record(z.string(), z.string().nullable()),
  associations:z.record(z.string(), z.object({
   results:z.array(z.object({id:recordId, type:z.string()})),
   paging:z.object({next:z.unknown().optional()}).optional(),
  })).optional(),
 }).passthrough()),
 paging:z.object({next:z.object({after:z.string()}).optional()}).optional(),
});
export interface SourceRow {kind:string; file:string; row:number; id:string; reviewKind?:string; reviewFile?:string; reviewRow?:number}
export interface Finding extends SourceRow {reason:string}
export interface Member extends SourceRow {email:string; name:string; approved:boolean; active:boolean}
export interface Subscription extends SourceRow {contactId:string; email:string}
const marker = 'Orbit: reviewed HubSpot permission';
const stopMarker = 'Orbit: reviewed HubSpot opt-out';
const whyColumn = 'HubSpot email stop';
const fileBytes = 2_000_000;
const csv = (rows:string[][]) => rows.map(row => row.map(value => '"' + value.replaceAll('"','""') + '"').join(',')).join('\r\n');

function readCsv(original:string, file:string, required:string[]) {
 const [headers = [], ...rows] = parseCsv(original.replace(/^\uFEFF/,''));
 if(new Set(headers).size !== headers.length || required.some(header => !headers.includes(header)))
  throw new Error(`${basename(file)} needs unique headers and these columns: ${required.join(', ')}.`);
 return {original, headers, rows};
}
function requireShape(file:string, headers:string[], rows:string[][]) {
 if(rows.some(row => row.length !== headers.length)) throw new Error(`${basename(file)} contains a row with the wrong column count.`);
}
const entries = (headers:string[], values:string[]) => Object.fromEntries(headers.map((header,index) => [header,values[index] ?? '']));
const activityFields = {
 note:{text:'hs_note_body', occurred_at:'hs_timestamp'},
 call:{text:'hs_call_body', occurred_at:'hs_timestamp', duration:'hs_call_duration'},
 meeting:{text:'hs_meeting_body', occurred_at:'hs_meeting_start_time', duration:'hs_meeting_end_time'},
 task:{title:'hs_task_subject', text:'hs_task_body', due_at:'hs_timestamp', status:'hs_task_status', priority:'hs_task_priority', task_type:'hs_task_type'},
 email:{title:'hs_email_subject', text:'hs_email_text', occurred_at:'hs_timestamp', direction:'hs_email_direction'},
};

const activityHeaders = (fields:Record<string,string>) => ['id', 'owner', ...Object.keys(fields), 'contact_ids', 'company_ids', 'deal_ids'];
/** HubSpot's own bookkeeping times for a record. The activity keeps its own time. */
const unusedDates = ['hs_createdate','hs_lastmodifieddate'];

export async function readHubSpotExport(manifestPath:string, now=Date.now()) {
 const hashes = new Map<string,string>();
 const read = async (file:string) => {
  const bytes = await readFile(resolve(dirname(manifestPath),file));
  hashes.set(file,createHash('sha256').update(bytes).digest('hex'));
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 };
 const config = manifest.parse(JSON.parse(await read(resolve(manifestPath))));
 const readTable = async (file:string, required:string[]) => readCsv(await read(file),file,required);
 const rows:SourceRow[] = [], rejected:Finding[] = [], warnings:Finding[] = [];
 const subscriptions:Subscription[] = [], members:Member[] = [], files:ImportFile[] = [];
 const optedIn = new Map<string,string>(), leaveAlone = new Map<string,string>(), mails:ReturnType<typeof mailLine>[] = [];
 let contacts:Table = {headers:[],rows:[]}, companies:Table = contacts;
 if(config.subscriptions){
  const file = config.subscriptions.optedIn, {headers, rows:values} = await readTable(file,['Record ID','Email']);
  requireShape(file,headers,values);
  for(const [index, value] of values.entries()){
   const record = entries(headers,value), id = recordId.parse(record['Record ID'].trim());
   const address = record.Email.trim().toLowerCase();
   const location = {kind:'subscription',file:basename(file),row:index+2,id};
   if(!address || optedIn.has(id)) throw new Error(`${location.file} row ${location.row} needs a mailbox and a unique contact ID.`);
   optedIn.set(id,address);
   subscriptions.push({...location,contactId:id,email:address});
  }
 }
 for(const kind of ['company','contact','deal','suppression'] as const){
  const path = config.files[kind];
  if(!path) continue;
  const file = basename(path), idColumn = kind === 'suppression' ? 'Email' : 'Record ID';
  const explicitStop = kind === 'contact' ? config.subscriptions?.optedOutColumn : undefined;
  const stops = kind === 'contact' ? config.subscriptions?.stopColumns ?? [] : [];
  const required = [idColumn, ...kind === 'contact' && config.subscriptions ? ['Email'] : [], ...explicitStop ? [explicitStop] : [], ...stops];
  const source = await readTable(path,required), settled = settleTable(kind,source,config,file);
  const {headers, rows:values, lines} = settled;
  if(kind==='contact') contacts = settled;
  if(kind==='company') companies = settled;
  for(const {line,id,into} of settled.merged){
   const origin = {kind,file,row:line,id};
   rows.push(origin);
   rejected.push({...origin,reason:`Merged into company ${into}, as the manifest says. Its people, deals and activities went with it, and ${into} took the values it lacked.`});
  }
  warnings.push(...settled.notes.map(({line,id,reason})=>({kind,file,row:line,id,reason})));
  const mapping = defaultMapping('hubspot',kind,headers);
  if(kind==='deal' && headers.includes(statusColumn)) mapping.status = statusColumn;
  if(kind==='deal' && headers.includes(currencyColumn)) mapping.currency = currencyColumn;
  if(kind==='deal' && values.length && (!mapping.amount || !mapping.currency || !mapping.status))
   throw new Error(`${file} cannot preserve each deal's value and outcome. ${[
    mapping.amount ? '' : 'It has no Amount column.',
    mapping.currency ? '' : 'It has no Currency column: HubSpot writes one only for an account with several currencies. Give the account’s currency in the manifest, such as "currency": "EUR".',
    mapping.status ? '' : 'It has no outcome: include the “Is Closed Won” and “Is closed lost” columns.',
   ].filter(Boolean).join(' ')}`);
  if(kind==='deal'){
   const pipeline=headers.findIndex(header=>['pipeline','deal pipeline'].includes(header.trim().toLowerCase()));
   const stage=headers.indexOf(mapping.stage);
   const stages=new Map<string,string>();
   if(pipeline>=0 && stage>=0)for(const row of values){
    const label=row[stage]?.trim(),sourcePipeline=row[pipeline]?.trim();
    if(!label || sourcePipeline===undefined)continue;
    // Two HubSpot pipelines often share a label. The manifest says which one it means by naming the pipeline.
    const named=`${sourcePipeline} / ${label}`;
    if(Object.hasOwn(config.stages,named)){row[stage]=named; settled.changed=true; continue;}
    if(stages.has(label) && stages.get(label)!==sourcePipeline)
     throw new Error(`${file} uses stage "${label}" in several pipelines. Name the pipeline with the stage in the manifest: "${stages.get(label)} / ${label}" and "${named}".`);
    stages.set(label,sourcePipeline);
   }
  }
  const selectedStop = `Opted out of email: ${config.subscriptions?.type}`.toLowerCase();
  const typeStops = kind==='contact' && config.subscriptions ? headers.filter(header=>header.trim().toLowerCase()===selectedStop) : [];
  if(typeStops.length>1 || explicitStop && typeStops.length && explicitStop!==typeStops[0])
   throw new Error(`${file} has conflicting opt-out columns for the selected subscription type.`);
  const optedOutColumn = typeStops[0] ?? explicitStop;
  const stopColumns = [...new Set([...optedOutColumn ? [optedOutColumn] : [], ...stops])];
  if(kind==='contact') delete mapping.permission;
  const globalStopColumn = mapping.dnc;
  const outbound = [headers.slice()];
  const withConsent = kind === 'contact' && !!config.subscriptions;
  const contactMatches = new Map<string, {address:string;stopped:boolean}>();
  if(withConsent){
   if(!mapping.dnc || !mapping.bounce || !mapping.quarantined) throw new Error('The contacts export needs global unsubscribe, hard bounce and quarantine columns before opt-ins can carry.');
   requireShape(file,headers,values);
   if([marker,stopMarker,whyColumn].some(header=>headers.includes(header))) throw new Error(`${file} already uses a reserved Orbit column.`);
   for(const value of values){
    const record = entries(headers,value), id = record[idColumn].trim();
    if(!optedIn.has(id)) continue;
    const address = record.Email.trim().toLowerCase();
    if(contactMatches.has(id)) throw new Error(`Subscribed contact ${id} appears more than once in ${file}.`);
    const stopped = stopFlag(record[mapping.dnc]) || stopFlag(record[mapping.quarantined]) ||
     !!record[mapping.bounce]?.trim() || stopColumns.some(column=>stopFlag(record[column]));
    contactMatches.set(id,{address,stopped});
   }
   for(const sub of subscriptions){
    const matched = contactMatches.get(sub.id);
    if(!matched || matched.address !== optedIn.get(sub.id)) rejected.push({...sub,reason:'Subscription contact ID and primary mailbox do not match the contacts export.'});
    else if(matched.stopped) rejected.push({...sub,reason:'A source unsubscribe, bounce or quarantine took precedence over this opt-in.'});
   }
   outbound[0].push(marker,whyColumn);
   mapping.permission = marker;
   if(stopColumns.length){
    outbound[0].push(stopMarker);
    mapping.dnc = stopMarker;
   }
  }
  const createDateHeader=headers.find(header=>header.trim().toLowerCase()==='create date');
  for(const [index, value] of values.entries()){
   const record = entries(headers,value), id = kind === 'suppression' ? String(index+2) : record[idColumn].trim();
   const origin = {kind,file,row:lines[index],id,...settled.changed ? {reviewFile:file,reviewRow:index+2} : {}};
   rows.push(origin);
   if(kind==='deal' && ['won','lost'].includes(record[mapping.status]?.trim().toLowerCase())){
    if(!createDateHeader || !record[createDateHeader]?.trim())
     warnings.push({...origin,reason:'No HubSpot Create date was supplied. Orbit uses import time for creation, so this deal cannot supply its historical sales-cycle length.'});
    if(!record[mapping.close_date]?.trim())
     warnings.push({...origin,reason:'No HubSpot Close date was supplied. This closed deal cannot be placed in a historical revenue period.'});
   }
   if(kind==='contact' && record[mapping.company_name]?.trim() && !record[mapping.company_ids]?.trim()){
    warnings.push({...origin,reason:'Company Name is a text property. No associated company ID was supplied for this contact.'});
   }
   if(kind!=='contact') continue;
   // A person who said stop and a person nobody asked are both left alone, and a seller can tell them apart.
   const why = [globalStopColumn,mapping.quarantined,...stopColumns].filter(column=>column && stopFlag(record[column]));
   if(mapping.bounce && record[mapping.bounce]?.trim()) why.push(`${mapping.bounce}: ${record[mapping.bounce].trim()}`);
   if(config.subscriptions && record.Email.trim() && !why.length && optedIn.get(id)!==record.Email.trim().toLowerCase()) why.push(`No opt-in recorded for ${config.subscriptions.type}`);
   if(why.length) leaveAlone.set(id,why.join('; '));
   if(!withConsent) continue;
   const address = record.Email.trim().toLowerCase();
   const permission = address && optedIn.get(id) === address ? 'subscribed' : '';
   const suppliedStop = stopColumns.length>0 && (stopFlag(record[globalStopColumn]) || stopColumns.some(column=>stopFlag(record[column])));
   outbound.push([...value, permission, why.join('; '), ...stopColumns.length ? [suppliedStop ? 'true' : 'false'] : []]);
  }
  // Source record timestamps and additional scalar columns can be read in the native record.
  const customFields = kind === 'suppression' ? [] : customColumns(kind,{headers,rows:values},header =>
   Object.values(mapping).includes(header) || header === 'import_source' || header === optedOutColumn ||
   !!stopColumns.length && header === globalStopColumn || primaryCompanyColumn.test(header.trim()) || /^Associated |^Opted out of email:/i.test(header),config,file,withConsent ? 99 : 100);
  if(withConsent && outbound.slice(1).some(row=>row[headers.length+1])) customFields.push(whyColumn);
  files.push({kind,name:file,csv:withConsent ? csv(outbound) : settled.changed ? csv([headers,...values]) : source.original,mapping,customFields,separator:';'});
 }
 const visits = [activityHeaders(activityFields.task)];
 for(const kind of activityKinds){
  const paths = config.activities[kind];
  if(!paths) continue;
  const file = `hubspot-${kind}.csv`, fields:Record<string,string> = activityFields[kind];
  const outbound = [activityHeaders(fields)];
  let continuation:{archived:boolean; file:string}|undefined;
  for(const [index, path] of paths.entries()){
   const source = path, decoded = page.parse(JSON.parse(await read(path)));
   const previousPage=continuation;
   if(previousPage && decoded.results.some(item=>item.archived!==previousPage.archived))
    throw new Error(`${previousPage.file} has more results. Supply its continuation before changing archive views.`);
   if(decoded.paging?.next && (!decoded.results.length || decoded.results.some(item=>item.archived!==decoded.results[0].archived)))
    throw new Error(`${source} has an ambiguous continuation. Export separate active and archived pages.`);
   continuation = decoded.paging?.next ? {file:source,archived:decoded.results[0].archived} : undefined;
   if(decoded.paging?.next && index+1 === paths.length) throw new Error(`${source} has a next page. Supply the rest of the export.`);
   for(const [recordIndex,item] of decoded.results.entries()){
    const origin = {kind,file:source,row:recordIndex+1,id:item.id};
    for(const id of item.properties.hs_attachment_ids?.split(';').map(value=>value.trim()).filter(Boolean) ?? []){
     const attachment = {...origin,kind:'attachment',id};
     rows.push(attachment);
     rejected.push({...attachment,reason:`HubSpot ${kind} ${item.id} contains a file ID only. No file bytes or Orbit attachment upload are available through this import.`});
    }
    const notHistory = item.archived ? 'Archived in HubSpot. Orbit leaves it out of active records.' : kind === 'email' ? unsentMail(item) : null;
    if(notHistory){
     rows.push(origin);
     rejected.push({...origin,reason:notHistory});
     continue;
    }
    if(Object.values(item.associations ?? {}).some(value=>value.paging?.next)) throw new Error(`${source} record ${item.id} has incomplete association pages.`);
    const unexpected = Object.keys(item.associations ?? {}).filter(key=> !['contacts','companies','deals'].includes(key));
    for(const key of unexpected){
     if(item.associations?.[key].results.length) warnings.push({...origin,reason:`Orbit cannot carry the ${key} associations for this activity.`});
    }
    const property = (key:string) => item.properties[key] ?? '';
    const links = (key:string) => [...new Set(item.associations?.[key]?.results.map(link => key==='companies' ? mergedCompany(config,link.id) : link.id))].join(';');
    const associated = [links('contacts'),links('companies'),links('deals')];
    const booked = kind === 'meeting' ? bookedMeeting(item,now) : null;
    if(booked){
     if(cancelledMeeting(item)){rows.push(origin); rejected.push({...origin,reason:'A future meeting that HubSpot shows as cancelled.'}); continue;}
     visits.push([`meeting-${item.id}`,property('hubspot_owner_id'),...Object.keys(activityFields.task).map(field=>booked[field as keyof typeof booked]),...associated]);
     rows.push({...origin,reviewKind:'task',reviewFile:'hubspot-task.csv',reviewRow:visits.length});
     warnings.push({...origin,reason:'Still to come, so Orbit carries it as a task due when it starts. No calendar entry or invitation is created.'});
     continue;
    }
    const values = Object.fromEntries(Object.entries(fields).map(([target,key])=>[target,property(key)]));
    if(kind === 'email'){
     mails.push(mailLine(item));
     values.direction = mailDirection(item);
     if(!values.text) values.text = property('hs_email_html');
     if(property('hs_email_status').toUpperCase()==='BOUNCED') warnings.push({...origin,reason:'HubSpot recorded that this email bounced, so the person did not receive it.'});
     if(values.direction==='unknown') warnings.push({...origin,reason:'HubSpot recorded no direction for this email. Orbit keeps it as an email exchanged.'});
    }
    if(readableText(values.text)!==values.text) values.text = readableText(values.text);
    // Orbit's history knows sent and received only, so the mail itself has to say that nobody got it.
    if(kind === 'email' && property('hs_email_status').toUpperCase()==='BOUNCED') values.text = `[HubSpot recorded that this email bounced. The person did not receive it.]\n\n${values.text}`.trim();
    if(kind === 'call' || kind === 'meeting'){
     const ms = kind === 'call' ? Number(values.duration) : Date.parse(values.duration)-Date.parse(values.occurred_at);
     if(values.duration) {
      if(!Number.isFinite(ms) || ms<0) values.duration='invalid';
      else {
       values.duration=String(Math.round(ms/60_000));
       if(ms%60_000) warnings.push({...origin,reason:'Orbit stores activity durations in whole minutes. The exact duration stays in the export.'});
      }
     } else warnings.push({...origin,reason:'HubSpot supplied no activity duration. Orbit displays zero minutes.'});
    }
    if(kind==='task' && !['COMPLETED','NOT_STARTED',''].includes(values.status)){
     warnings.push({...origin,reason:'Orbit keeps this task open. The specific HubSpot task status stays in the export.'});
    }
    if(kind === 'call' || kind === 'meeting'){
     const title = property(kind === 'call' ? 'hs_call_title' : 'hs_meeting_title');
     if(!values.text) values.text = title;
     else if(title) warnings.push({...origin,reason:'Orbit keeps the activity body and has no separate field for the source title.'});
    }
    const used = new Set([...Object.values(fields),'hubspot_owner_id','hs_attachment_ids','hs_object_id',...unusedDates,...kind==='call'?['hs_call_title']:kind==='meeting'?['hs_meeting_title','hs_timestamp']:kind==='email'?['hs_email_status','hs_email_html','hs_email_headers']:[]]);
    for(const [key,value] of Object.entries(item.properties)){
     if(value && !used.has(key)) warnings.push({...origin,reason:`Activity property ${key} stays in the source export.`});
    }
    if(kind==='task') visits.push([item.id,property('hubspot_owner_id'),...Object.keys(fields).map(key=>values[key]),...associated]);
    else outbound.push([item.id,property('hubspot_owner_id'),...Object.keys(fields).map(key=>values[key]),...associated]);
    rows.push({...origin, reviewFile:file, reviewRow:kind==='task' ? visits.length : outbound.length});
   }
  }
  if(outbound.length > 1) files.push({kind,name:file,csv:csv(outbound),mapping:defaultMapping('hubspot',kind,outbound[0]),separator:';'});
 }
 if(visits.length > 1) files.push({kind:'task',name:'hubspot-task.csv',csv:csv(visits),mapping:defaultMapping('hubspot','task',visits[0]),separator:';'});
 if(config.members){
  for(const [path,active] of [[config.members.active,true],[config.members.inactive,false]] as const){
   if(!path) continue;
   const file = basename(path), {headers,rows:values} = await readTable(path,['User ID','Email address','First name','Last name']);
   requireShape(file,headers,values);
   for(const [index,value] of values.entries()){
    const record = entries(headers,value), id = recordId.parse(record['User ID'].trim());
    members.push({kind:'member',file,row:index+2,id,email:record['Email address'].trim().toLowerCase(),
     name:[record['First name'].trim(),record['Last name'].trim()].filter(Boolean).join(' '),
     approved:config.members.operatorIds.includes(id),active:active && !stopFlag(record.Deactivated)});
   }
  }
  for(const id of config.members.operatorIds){
   if(!members.some(member=>member.id===id && member.active)) throw new Error(`Approved member ${id} is absent from the active HubSpot users export.`);
  }
 }
 const input = importInput.parse({vendor:'hubspot',account:config.account,files:files.flatMap(file=>splitFile(file,rows)),requireDealValues:true});
 const digest = createHash('sha256').update(JSON.stringify([...hashes.values()])).digest('hex');
 return {input, config, rows, rejected, warnings, subscriptions, members, digest,
  sharedDomains:sharedDomains(companies),atTheSwitch:openWork(contacts,mails,leaveAlone,now)};
}

/** Orbit reads a limited number of rows from one file. A longer list goes as several files of the same review,
 * and each source row keeps the place where Orbit reports on it. */
function splitFile(file:ImportFile, origins:SourceRow[]):ImportFile[] {
 const [headers, ...values] = parseCsv(file.csv.replace(/^\uFEFF/,''));
 if(values.length<=maxFileRows && Buffer.byteLength(file.csv)<=fileBytes) return [file];
 const parts:string[][][] = [], places:{part:number; row:number}[] = [], width = (row:string[]) => Buffer.byteLength(csv([row]))+2;
 let size = Infinity;
 for(const value of values){
  if(size+width(value)>fileBytes || parts.at(-1)!.length>maxFileRows){parts.push([headers]); size = width(headers);}
  parts.at(-1)!.push(value);
  size += width(value);
  places.push({part:parts.length-1,row:parts.at(-1)!.length});
 }
 const name = (part:number) => part ? file.name.replace(/(\.[^.]*)?$/,`-${part+1}$1`) : file.name;
 for(const origin of origins){
  if((origin.reviewKind ?? origin.kind)!==file.kind || (origin.reviewFile ?? origin.file)!==file.name) continue;
  const place = places[(origin.reviewRow ?? origin.row)-2];
  if(place) Object.assign(origin,{reviewFile:name(place.part),reviewRow:place.row});
 }
 return parts.map((part,index) => ({...file,name:name(index),csv:csv(part)}));
}

function stopFlag(value:string|undefined) {
 return !!value?.trim() && !['false','no','0','none'].includes(value.trim().toLowerCase());
}
