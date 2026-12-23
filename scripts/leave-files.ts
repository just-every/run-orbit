import {taskLocalInput} from '../src/core/features/tasks/time';
import {isTestEvent} from '../src/core/features/signals/test-events';
import {mailStopReason} from '../src/core/shared/mail-stop';
import type {ArchiveRow, ArchiveTables} from './archive-tables';
import {dealAmount, payment} from './leave-money';
import {addressStops, newsletters} from './leave-stops';
import {leaveCounts, leaveManifest} from './leave-summary';

export type FileRow = Record<string,string|number|null|undefined>;
const read = (value:string|number|null|undefined):Record<string,any> => value ? JSON.parse(String(value)) : {};
const text = (value:unknown) => value===null||value===undefined ? '' : typeof value==='object' ? JSON.stringify(value) : String(value);
const askedForNone = 'They asked for no more email.';
const kinds = {company:'company',contact:'contact',opportunity:'deal'} as const;

/** A time as the company's own clock shows it, with its offset: a date read off it is the day the company meant. */
function zoned(value:string,timezone:string){
 const wall = taskLocalInput(value,timezone), minutes = Math.round((Date.parse(`${wall}Z`)-Date.parse(value))/60_000), size = Math.abs(minutes);
 return `${wall.slice(0,19)}${minutes<0 ? '-' : '+'}${String(Math.floor(size/60)).padStart(2,'0')}:${String(size%60).padStart(2,'0')}`;
}

/** Everything a company goes on with elsewhere, one list per file, with the totals and what is in none of them.
 * Every value is Orbit's own; what is not known stays empty. */
export async function leaveFiles(archive:ArchiveTables){
 const used = new Set<string>(), tables = (table:string) => {used.add(table); return archive.get(table)??[];};
 const byId = (table:string) => new Map(tables(table).map(row=>[row.id,row]));
 const people = byId('operators'), companies = byId('companies'), contacts = byId('contacts'), stages = byId('pipeline_stages'), pipelines = byId('pipelines');
 const pipelineOf = new Map(tables('pipeline_stage_rules').map(row=>[row.stage_id,row.pipeline_id]));
 const [workspace] = tables('workspace_settings'), {timezone} = workspace, currency = String(workspace.currency);
 const time = (value:FileRow[string]) => value ? zoned(String(value),String(timezone)) : '';
 const seller = (id:unknown) => people.get(id as string)?.email??'';
 const owners = new Map(tables('record_ownership').map(row=>[`${row.record_type}:${row.record_id}`,row.owner_id]));
 const labels = new Map(tables('record_custom_fields').map(row=>[`${row.kind}:${row.field_key}`,row.label]));
 const own = (row:ArchiveRow,kind:keyof typeof kinds) => {
  const {import_source,...custom} = read(row.custom_fields_json), source = import_source ? read(import_source) : {};
  return {old_id:source.sourceId??'',source,description:source.description,old_owner:source.owner,custom:Object.fromEntries(Object.entries(custom).map(([name,value])=>[`Field: ${labels.get(`${kind}:${name}`)??name}`,text(value)]))};
 };
 const hidden = new Set(tables('entry_privacy').map(row=>`${row.source}:${row.entry_id}`));
 const isPrivate = (source:'entry'|'task',row:ArchiveRow) => hidden.has(`${source}:${row.id}`) ? 'yes' : 'no';
 // One line per record, with the IDs of everything it belongs to.
 const linked = (table:string,key:string) => {
  const links = new Map<unknown,Record<'company'|'contact'|'deal',string[]>>();
  for(const row of tables(table)){
   const kind = kinds[row.record_type as keyof typeof kinds]; if(!kind) continue;
   const entry = links.get(row[key])??{company:[],contact:[],deal:[]};
   entry[kind].push(String(row.record_id)); links.set(row[key],entry);
  }
  return (id:unknown) => {const {company=[],contact=[],deal=[]} = links.get(id)??{}; return {company_ids:company.join(';'),contact_ids:contact.join(';'),deal_ids:deal.join(';')};};
 };
 const entryLinks = linked('timeline_entry_records','timeline_entry_id'), signalLinks = linked('signal_links','signal_id');
 const members = Map.groupBy(tables('opportunity_contacts'),row=>row.opportunity_id);
 const entries = tables('timeline_entries').map(row=>({row,payload:read(row.payload_json)}));
 const received = tables('signals').map(row=>({row,payload:read(row.payload_json)})), signals = received.filter(({payload})=>!isTestEvent(payload));
 const {stops:addresses,imported,people:holders,withoutAddress} = await addressStops(tables), agreed = newsletters(tables), tools = byId('signal_sources');
 const isMail = (type:unknown) => type==='email.replied'||type==='email.sent';
 // A stop Orbit heard itself comes before what an import said. Where neither is recorded, the file says so and guesses nothing.
 const stops = new Map([
  ...entries.filter(({row})=>row.kind==='contactability.stopped').map(({row})=>[entryLinks(row.id).contact_ids,`Stopped in Orbit on ${time(row.occurred_at)}.`]),
  ...signals.filter(({row})=>row.type==='email.unsubscribed').map(({row})=>[signalLinks(row.id).contact_ids,`Unsubscribed on ${time(row.occurred_at)}.`]),
 ].flatMap(([ids,reason])=>ids.split(';').map(id=>[id,reason] as const)));
 const stopOf = (address:unknown) => addresses.get(String(address??'').trim().toLowerCase());
 const mayEmail = (row:ArchiveRow) => row.contactability==='contactable' && !stopOf(row.email);
 const stopReason = (row:ArchiveRow) => mayEmail(row) ? '' : stopOf(row.email)?.asked ? askedForNone : stops.get(String(row.id))??mailStopReason(own(row,'contact').source.mailStop)??imported.get(String(row.email??'').trim().toLowerCase())??'Not recorded.';
 /** Everybody Orbit does not write to: contacts, the addresses they had before, and stopped addresses that are nobody's contact. */
 const stopRows = () => [...new Set([...tables('contacts').filter(row=>!mayEmail(row) && row.email).map(row=>String(row.email).trim().toLowerCase()),...addresses.keys()])].map(address=>{
  const person = contacts.get(holders.get(address) as string), stop = stopOf(address);
  return {email:address,contact_id:person?.id,name:person?.name,since:stop?.since,why:person && !mayEmail(person) ? stopReason(person) : stop?.asked ? askedForNone : imported.get(address)??'Not recorded.',asked_at:stop?.at,told:stop?.said_to};
 });
 const answers = () => {const subjects = new Map(signals.map(({row})=>[row.id,row.subject])); return tables('marketing_form_submissions').map(row=>({id:row.id,created_at:row.created_at,form:subjects.get(row.signal_id)??row.form_id,contact_ids:row.contact_id,
  ...Object.fromEntries(Object.entries(read(row.values_json)).map(([name,value])=>[`Answer: ${name}`,text(value)]))}));};
 const note = (kind:string) => entries.filter(({row})=>new RegExp(`^(import|manual)\\.${kind}$`).test(String(row.kind))).map(({row,payload})=>({id:row.id,old_id:payload.importSource?.sourceId,occurred_at:row.occurred_at,text:payload.text,...kind==='note' ? {} : {minutes:payload.durationMinutes},private:isPrivate('entry',row),
  written_by:people.get(row.actor_id as string)?.email??payload.importSource?.owner,...entryLinks(row.id)}));
 const changes = ['lifecycle.changed','stage.changed','owner.changed','contactability.stopped','record.updated'];
 const taskEntries = (kind:string) => new Map(entries.filter(({row})=>row.kind===kind).toSorted((a,b)=>String(a.row.occurred_at).localeCompare(String(b.row.occurred_at))).map(entry=>[entry.payload.taskId,entry]));
 const taskStarts = taskEntries('task.created'), taskEnds = taskEntries('task.completed');
 const files:Record<string,FileRow[]> = {
  companies:tables('companies').map(row=>{const {old_id,old_owner,description,custom} = own(row,'company'); return {id:row.id,old_id,name:row.name,website:row.primary_domain,description,owner:seller(owners.get(`company:${row.id}`)),old_owner,created_at:row.created_at,...custom};}),
  contacts:tables('contacts').map(row=>{const {old_id,old_owner,description,custom} = own(row,'contact'); return {id:row.id,old_id,name:row.name,email:row.email,phone:row.phone,job_title:row.job_title,company_id:row.company_id,company_name:companies.get(row.company_id as string)?.name,
   may_email:mayEmail(row) ? 'yes' : 'no',why_not:stopReason(row),newsletter:agreed.get(row.id),description,owner:seller(owners.get(`contact:${row.id}`)),old_owner,created_at:row.created_at,...custom};}),
  deals:tables('opportunities').map(row=>{const {old_id,old_owner,description,source,custom} = own(row,'opportunity'), group = (members.get(row.id)??[]).toSorted((a,b)=>Number(b.is_primary)-Number(a.is_primary)); return {id:row.id,old_id,title:row.title,status:row.lifecycle,
   pipeline:pipelines.get(pipelineOf.get(row.stage_id) as string)?.name,stage:stages.get(row.stage_id as string)?.name,old_stage:source.stage,description,
   // Orbit keeps a deal without a price as zero and shows it as unknown, so it leaves as unknown.
   amount:row.value_cents ? dealAmount(Number(row.value_cents)) : '',currency,expected_close:row.expected_close_at,closed_at:row.closed_at,close_reason:row.close_reason,
   company_id:row.company_id,company_name:companies.get(row.company_id as string)?.name,contact_ids:group.map(member=>member.contact_id).join(';'),owner:seller(row.owner_id),old_owner,created_at:row.created_at,...custom};}),
  // A task hangs on one record; what else it was about stands in the entry that started it.
  tasks:tables('sales_tasks').map(row=>{const start = taskStarts.get(row.id), about = entryLinks(start?.row.id); return {id:row.id,old_id:start?.payload.importSource?.sourceId,title:row.title,status:row.status,due_at:row.due_at,finished_at:row.status==='completed' ? taskEnds.get(row.id)?.row.occurred_at : '',priority:row.priority,type:row.task_type,notes:row.notes,private:isPrivate('task',row),repeats:row.recurrence,
   company_ids:row.company_id??about.company_ids,contact_ids:row.contact_id??about.contact_ids,deal_ids:row.opportunity_id??about.deal_ids,owner:seller(row.owner_id),created_at:row.created_at};}),
  notes:note('note'),calls:note('call'),meetings:note('meeting'),
  emails:[
   ...['outbound_messages','record_mail_outbound_messages'].flatMap(tables).map(row=>({id:row.id,direction:'sent',occurred_at:row.first_attempt_at??'',subject:row.subject,text:row.body,address:row.recipient_email,state:row.state,company_ids:contacts.get(row.contact_id as string)?.company_id,contact_ids:row.contact_id,deal_ids:row.opportunity_id})),
   ...signals.filter(({row})=>isMail(row.type)).map(({row,payload})=>({id:row.id,direction:row.type==='email.replied' ? 'received' : 'sent',occurred_at:row.occurred_at,subject:row.subject,text:payload.data?.body,address:payload.email,state:'recorded',...signalLinks(row.id)})),
   ...tables('unlinked_replies').filter(row=>!row.opportunity_id).map(row=>({id:row.id,direction:'received',occurred_at:row.occurred_at,subject:row.subject,text:row.body,address:row.sender,state:'not matched'})),
   ...entries.filter(({row})=>row.kind==='import.email').map(({row,payload})=>({id:row.id,old_id:payload.importSource?.sourceId,direction:payload.direction,occurred_at:row.occurred_at,subject:payload.subject,text:payload.text,address:'',state:'imported',...entryLinks(row.id)})),
  ],
  payments:signals.flatMap(({row,payload})=>{const found = payment(row,payload,tools.get(row.source_id as string)?.name); return found ? [{...found,...signalLinks(row.id)}] : [];}),
  stops:stopRows(),
  stages:tables('pipeline_stages').map(row=>({pipeline:pipelines.get(pipelineOf.get(row.id) as string)?.name,position:row.position,stage:row.name})),
  'form-answers':answers(),
  // Bookings, form answers, payments and whatever else arrived from outside, as it was received.
  events:signals.filter(({row})=>!isMail(row.type)).map(({row})=>({id:row.id,type:row.type,occurred_at:row.occurred_at,subject:row.subject,details:row.payload_json,...signalLinks(row.id)})),
  history:entries.filter(({row})=>changes.includes(String(row.kind))).map(({row,payload})=>({id:row.id,kind:row.kind,occurred_at:row.occurred_at,details:payload.text??text({...payload,preparedBy:undefined,approvers:undefined}),by:people.get(row.actor_id as string)?.email,...entryLinks(row.id)})),
  sellers:tables('operators').map(row=>({id:row.id,name:row.display_name,email:row.email,status:row.status})),
 };
 const times = ['occurred_at','created_at','due_at','finished_at','expected_close','closed_at','since','asked_at'];
 const written = Object.fromEntries(Object.entries(files).map(([name,rows])=>[name,rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,times.includes(key) ? time(value) : value])))]));
 // Letters, events, tasks and their history stand in a file of their own; every other line of a record's history is counted here.
 const elsewhere = new Set([...changes,'message.accepted','signal.recorded','task.created','task.completed','import.email',...['import','manual'].flatMap(by=>['note','call','meeting'].map(kind=>`${by}.${kind}`))]);
 const unused = new Map([...archive].filter(([table,rows])=>rows.length && !used.has(table)).map(([table,rows])=>[table,rows.length]));
 for(const {row} of entries) if(!elsewhere.has(String(row.kind))) unused.set(`timeline_entries: ${row.kind}`,(unused.get(`timeline_entries: ${row.kind}`)??0)+1);
 if(received.length>signals.length) unused.set('signals: connection test',received.length-signals.length);
 return {files:written,counts:leaveCounts(written,currency,withoutAddress,unused),manifest:leaveManifest(written,workspace)};
}

// Text from strangers must not run as a formula when a spreadsheet opens it. Phone numbers and amounts stay as they are.
const inert = (value:string) => /^[=@\t\r]|^[+-](?![\d\s().-]*$)/.test(value) ? `'${value}` : value;
const cell = (value:string) => /[",\r\n]/.test(value) ? `"${inert(value).replaceAll('"','""')}"` : inert(value);
/** UTF-8 with a mark, so that a spreadsheet opens names such as Küche correctly. */
export function csvFile(rows:FileRow[]){
 const headers = [...new Set(rows.flatMap(row=>Object.keys(row)))];
 return '\uFEFF'+[headers,...rows.map(row=>headers.map(header=>text(row[header])))].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
