import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename, dirname, resolve} from 'node:path';
import {z} from 'zod';
import {parseCsv} from '../src/core/shared/csv';
import {defaultMapping, importInput, type ImportFile} from '../src/core/features/imports/contracts';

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
 subscriptions: z.object({optedIn:path, type:z.string().min(1), optedOutColumn:z.string().min(1).optional()}).strict().optional(),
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
export interface SourceRow {kind:string; file:string; row:number; id:string; reviewFile?:string; reviewRow?:number}
export interface Finding extends SourceRow {reason:string}
export interface Member extends SourceRow {email:string; name:string; approved:boolean; active:boolean}
export interface Subscription extends SourceRow {contactId:string; email:string}
const marker = 'Orbit: reviewed HubSpot permission';
const stopMarker = 'Orbit: reviewed HubSpot opt-out';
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
};

export async function readHubSpotExport(manifestPath:string) {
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
 const optedIn = new Map<string,string>();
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
  const required = [idColumn, ...kind === 'contact' && config.subscriptions ? ['Email'] : [], ...explicitStop ? [explicitStop] : []];
  const {original, headers, rows:values} = await readTable(path,required);
  const mapping = defaultMapping('hubspot',kind,headers);
  if(kind==='deal' && values.length && (!mapping.amount || !mapping.currency || !mapping.status))
   throw new Error(`${file} needs Amount, Currency and Deal Status to preserve each deal's value and outcome.`);
  if(kind==='deal'){
   const pipeline=headers.findIndex(header=>['pipeline','deal pipeline'].includes(header.trim().toLowerCase()));
   const stage=headers.indexOf(mapping.stage);
   const stages=new Map<string,string>();
   if(pipeline>=0 && stage>=0)for(const row of values){
    const label=row[stage]?.trim(),sourcePipeline=row[pipeline]?.trim();
    if(!label || sourcePipeline===undefined)continue;
    if(stages.has(label) && stages.get(label)!==sourcePipeline)
     throw new Error(`${file} uses stage "${label}" in multiple source pipelines. Review one pipeline per export.`);
    stages.set(label,sourcePipeline);
   }
  }
  const selectedStop = `Opted out of email: ${config.subscriptions?.type}`.toLowerCase();
  const typeStops = kind==='contact' && config.subscriptions ? headers.filter(header=>header.trim().toLowerCase()===selectedStop) : [];
  if(typeStops.length>1 || explicitStop && typeStops.length && explicitStop!==typeStops[0])
   throw new Error(`${file} has conflicting opt-out columns for the selected subscription type.`);
  const optedOutColumn = typeStops[0] ?? explicitStop;
  if(kind==='contact') delete mapping.permission;
  const globalStopColumn = mapping.dnc;
  const outbound = [headers.slice()];
  const withConsent = kind === 'contact' && !!config.subscriptions;
  const contactMatches = new Map<string, {address:string;stopped:boolean}>();
  if(withConsent){
   if(!mapping.dnc || !mapping.bounce || !mapping.quarantined) throw new Error('The contacts export needs global unsubscribe, hard bounce and quarantine columns before opt-ins can carry.');
   requireShape(file,headers,values);
   if(headers.includes(marker)||headers.includes(stopMarker)) throw new Error(`${file} already uses a reserved Orbit column.`);
   for(const value of values){
    const record = entries(headers,value), id = record[idColumn].trim();
    if(!optedIn.has(id)) continue;
    const address = record.Email.trim().toLowerCase();
    if(contactMatches.has(id)) throw new Error(`Subscribed contact ${id} appears more than once in ${file}.`);
    const stopped = stopFlag(record[mapping.dnc]) || stopFlag(record[mapping.quarantined]) ||
     !!record[mapping.bounce]?.trim() || !!optedOutColumn && stopFlag(record[optedOutColumn]);
    contactMatches.set(id,{address,stopped});
   }
   for(const sub of subscriptions){
    const matched = contactMatches.get(sub.id);
    if(!matched || matched.address !== optedIn.get(sub.id)) rejected.push({...sub,reason:'Subscription contact ID and primary mailbox do not match the contacts export.'});
    else if(matched.stopped) rejected.push({...sub,reason:'A source unsubscribe, bounce or quarantine took precedence over this opt-in.'});
   }
   outbound[0].push(marker);
   mapping.permission = marker;
   if(optedOutColumn){
    outbound[0].push(stopMarker);
    mapping.dnc = stopMarker;
   }
  }
  const createDateHeader=headers.find(header=>header.trim().toLowerCase()==='create date');
  for(const [index, value] of values.entries()){
   const record = entries(headers,value), id = kind === 'suppression' ? String(index+2) : record[idColumn].trim();
   const origin = {kind,file,row:index+2,id};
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
   if(!withConsent) continue;
   const address = record.Email.trim().toLowerCase();
   const permission = address && optedIn.get(id) === address ? 'subscribed' : '';
   const suppliedStop = optedOutColumn ? stopFlag(record[optedOutColumn]) || stopFlag(record[globalStopColumn]) : false;
   outbound.push([...value, permission, ...optedOutColumn ? [suppliedStop ? 'true' : 'false'] : []]);
  }
  // Source record timestamps and additional scalar columns can be read in the native record.
  const customFields = kind === 'suppression' ? [] : headers.filter(header =>
   !Object.values(mapping).includes(header) && header !== 'import_source' && header !== optedOutColumn &&
   !(optedOutColumn && header === globalStopColumn) && !/^Associated |^Opted out of email:/i.test(header));
  files.push({kind,name:file,csv:withConsent ? csv(outbound) : original,mapping,customFields,separator:';'});
 }
 for(const kind of activityKinds){
  const paths = config.activities[kind];
  if(!paths) continue;
  const file = `hubspot-${kind}.csv`, fields:Record<string,string> = kind === 'email' ? {} : activityFields[kind];
  const outbound = [['id', 'owner', ...Object.keys(fields), 'contact_ids', 'company_ids', 'deal_ids']];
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
    if(item.archived || kind === 'email'){
     rows.push(origin);
     rejected.push({...origin,reason:item.archived ? 'Archived in HubSpot. Orbit leaves it out of active records.' : 'The reviewed Orbit import has no destination for historical email activity.'});
     continue;
    }
    if(Object.values(item.associations ?? {}).some(value=>value.paging?.next)) throw new Error(`${source} record ${item.id} has incomplete association pages.`);
    const unexpected = Object.keys(item.associations ?? {}).filter(key=> !['contacts','companies','deals'].includes(key));
    for(const key of unexpected){
     if(item.associations?.[key].results.length) warnings.push({...origin,reason:`Orbit cannot carry the ${key} associations for this activity.`});
    }
    const property = (key:string) => item.properties[key] ?? '';
    const links = (key:string) => [...new Set(item.associations?.[key]?.results.map(link => link.id))].join(';');
    const values = Object.fromEntries(Object.entries(fields).map(([target,key])=>[target,property(key)]));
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
    const used = new Set([...Object.values(fields),'hubspot_owner_id','hs_attachment_ids','hs_object_id',...kind==='call'?['hs_call_title']:kind==='meeting'?['hs_meeting_title']:[]]);
    for(const [key,value] of Object.entries(item.properties)){
     if(value && !used.has(key)) warnings.push({...origin,reason:`Activity property ${key} stays in the source export.`});
    }
    const location = {...origin, reviewFile:file, reviewRow:outbound.length+1};
    rows.push(location);
    outbound.push([item.id,property('hubspot_owner_id'),...Object.keys(fields).map(key=>values[key]),links('contacts'),links('companies'),links('deals')]);
   }
  }
  if(outbound.length > 1 && kind !== 'email'){
   const mapping = defaultMapping('hubspot',kind,outbound[0]);
   files.push({kind,name:file,csv:csv(outbound),mapping,separator:';'});
  }
 }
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
 const input = importInput.parse({vendor:'hubspot',account:config.account,files,requireDealValues:true});
 const digest = createHash('sha256').update(JSON.stringify([...hashes.values()])).digest('hex');
 return {input, config, rows, rejected, warnings, subscriptions, members, digest};
}

function stopFlag(value:string|undefined) {
 return !!value?.trim() && !['false','no','0','none'].includes(value.trim().toLowerCase());
}
