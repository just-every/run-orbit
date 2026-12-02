import {fields,type ImportInput,type ImportKind} from '../contracts';
import {email,nativeId,type ConnectedSource} from '../source';
import {RecordError} from '../../records/shared';
import {badIdentity,disposition,exportId,sourceDeleted,stringValue as text,type Disposition,type ExportFile,type ExportRow} from './export-file';
import {exportAccount,type exportMetadata} from './export-metadata';

const artifact='pipedrive-api-export.json';
const kinds={organizations:'company',persons:'contact',deals:'deal',notes:'note',activities:'task'} as const;
const held={
 archivedDeals:'Orbit has no archive state for opportunities. Importing this deal would put it back into live selling.',
 files:'This response contains metadata and a download link only. Orbit does not fetch authenticated Pipedrive file contents.',
 leads:'Orbit cannot represent an unconverted Pipedrive lead with its own lifecycle.',
 products:'Orbit has no native Pipedrive product catalog or deal-product line item import.',
 projects:'Orbit has no native Pipedrive project lifecycle.',
} as const;
const definitionEntities={organizationFields:'company',personFields:'contact',dealFields:'deal'} as const;
const scalarTypes=new Set(['varchar','text','double','date','time','enum']);
const stoppedMarketing=new Set(['unsubscribed','bounced','archived','no_consent','pending']);
function ambiguousPrimary(value:unknown) {
 return Array.isArray(value)&&value.length>1&&value.filter(item=>item?.primary===true).length!==1;
}
const csv=(rows:string[][])=>rows.map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n');
const nonempty=(value:unknown)=>value!=null&&value!==''&&(!Array.isArray(value)||value.length>0)&&
 (typeof value!=='object'||Object.keys(value).length>0);

function primary(value:unknown) {
 if (!Array.isArray(value)) return '';
 return text((value.find(item=>item?.primary===true)??value[0])?.value);
}

function timestamp(value:unknown) {
 const raw=text(value);
 // Pipedrive v1 notes document UTC, including the space-separated representation.
 const normalized=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(raw)?raw.replace(' ','T')+'Z':raw;
 return /^\d{4}-\d\d-\d\dT/.test(normalized)&&/(Z|[+-]\d\d:\d\d)$/i.test(normalized)&&Number.isFinite(Date.parse(normalized))?new Date(normalized).toISOString():'';
}

type Projection = {item:ExportRow; kind:ImportKind; nativeId:string};
type Workspace = {currency:string;timezone:string};

export function projectExport(file:ExportFile,metadata:Awaited<ReturnType<typeof exportMetadata>>,workspace:Workspace) {
 const account=exportAccount(file),namespace=`orbit:pipedrive:${account}`;
 const dispositions=[...metadata.rows],projected:Projection[]=[];
 const diagnostics:ConnectedSource['diagnostics']=[];
 const stoppedEmails=new Set<string>();
 const nativeCustom:NonNullable<ConnectedSource['nativeCustom']>={};
 const values:NonNullable<ConnectedSource['values']>={};
 const buckets=new Map<ImportKind,{data:Record<string,string>;custom:Record<string,string|number>}[]>();
 const priorities=new Map<string,string>();
 const definitions=new Map<string,{label:string;type:string;options:unknown}>();
 const warn=(item:ExportRow,code:string,message:string,field?:string)=>diagnostics.push({
  severity:'warning',code,message,kind:item.entity,sourceId:item.id,location:{artifact,pointer:item.pointer},...field?{field}:{},
 });
 for (const item of file.rows.filter(row=>row.entity==='activityFields')) {
  if (!badIdentity(item)&&item.id==='priority'&&Array.isArray(item.data.options)){
   for(const option of item.data.options){
    const id=exportId(option?.id),label=text(option?.label).trim().toUpperCase();
    if(id)priorities.set(id,priorities.has(id)?'':label);
   }
  }
  dispositions.push(disposition(item,'not_carried',badIdentity(item)??'Activity field definitions stay in the source. Recognized priority labels are applied to tasks.'));
 }
 for (const item of file.rows.filter(({entity})=>entity in definitionEntities)) {
  const {entity,id,data}=item;
  const kind=definitionEntities[entity as keyof typeof definitionEntities];
  const problem=badIdentity(item)??(data.is_custom_field!==true||!scalarTypes.has(text(data.field_type))?
   'Standard and non-scalar definitions are not installed as Orbit custom fields.':
   !text(data.field_name).trim()?'Custom field has no display name.':null);
  if (problem) {dispositions.push(disposition(item,'not_carried',problem));continue;}
  definitions.set(`${kind}:${id}`,{label:`Pipedrive ${id}: ${text(data.field_name).slice(0,140)}`,type:text(data.field_type),options:data.options});
  dispositions.push(disposition(item,'not_carried','The label and supported scalar values are carried on records; the Pipedrive field definition and rules are not installed.'));
 }
 for (const item of file.rows) {
  const {entity,id,data}=item;
  const kind=kinds[entity as keyof typeof kinds];
  const heldReason=held[entity as keyof typeof held];
  if (!kind&&!heldReason) continue;
  const marketing=text(data.marketing_status);
  const pendingDoi=marketing==='subscribed'&&nonempty(data.doi_status)&&!['confirmed','not_required'].includes(text(data.doi_status));
  if (entity==='persons'&&(stoppedMarketing.has(marketing)||pendingDoi)) {
   // A mailbox stop survives even when the private CRM record cannot be carried.
   const addresses=ambiguousPrimary(data.emails)?data.emails as {value?:unknown}[]:[{value:primary(data.emails)}];
   for (const entry of addresses) {
    const address=email(text(entry?.value).trim());
    if (address) stoppedEmails.add(address);
   }
  }
  const reason=badIdentity(item)??(sourceDeleted(data)?'Deleted source row.':heldReason);
  if (!kind||reason) {dispositions.push(disposition(item,'not_carried',reason));continue;}
  const organization=exportId(data.org_id),person=exportId(data.person_id),deal=exportId(data.deal_id);
  const sourceOwner=exportId(data.owner_id),owner=sourceOwner||'';
  const mapped:Record<string,string>={id};
  const custom:Record<string,string|number>={};
  const used=new Set(['id','is_deleted','active_flag']);
  const use=(...keys:string[])=>keys.forEach(key=>used.add(key));
  const fieldsToKeep:Record<string,string>={};
  const invalidLink=['org_id','person_id','deal_id'].find(key=>data[key]!=null&&!exportId(data[key]));
  let rejected=invalidLink?`Invalid source association in ${invalidLink}.`:undefined;
  if (kind==='company'||kind==='contact'||kind==='deal') {
   for (const field of ['add_time','update_time']) {
    const date=timestamp(data[field]);
    if (date) {fieldsToKeep[field==='add_time'?'source_created_at':'source_updated_at']=date;use(field);}
   }
   use('owner_id');
   if (sourceOwner&&!metadata.ownerIds[sourceOwner]) warn(item,'UNSUPPORTED_OWNER','This source owner has no active Orbit access; native ownership remains unassigned.','owner_id');
   mapped.owner=owner;
   // Any explicit narrower Pipedrive visibility stays outside Orbit's shared records.
   if (String(data.visible_to)!=='7') rejected='Source visibility does not establish access for all Orbit sales operators.';
   use('visible_to');
   if (data.custom_fields&&typeof data.custom_fields==='object') {
    use('custom_fields');
    for (const [key,value] of Object.entries(data.custom_fields)) {
     if (!nonempty(value)) continue;
     const definition=definitions.get(`${kind}:${key}`);
     const enumId=typeof value==='object'&&value&&'id' in value?value.id:value;
     const option=definition?.type==='enum'&&Array.isArray(definition.options)
      ?definition.options.find(option=>String(option?.id)===String(enumId)):undefined;
     const scalar=definition?.type==='enum'?option?.label:value;
     if (definition&&(typeof scalar==='string'||typeof scalar==='number')) custom[definition.label]=scalar;
     else warn(item,'UNSUPPORTED_FIELD','Custom value has no supported scalar definition or option label.',`custom_fields/${key}`);
    }
   }
  }
  if (kind==='company') {
   mapped.name=text(data.name);
   // Preserve full structured address and website in visible custom fields when present.
   const address=data.address;
   if (address&&typeof address==='object'&&'value' in address&&text(address.value)) custom['Pipedrive address']=text(address.value);
   if (text(data.website)) {custom['Pipedrive website']=text(data.website);use('website');}
   use('name');
  }
  if (kind==='contact') {
   if (ambiguousPrimary(data.emails)) rejected??='Several email addresses have no unique primary mailbox. Resolve the primary before carrying consent.';
   Object.assign(mapped,{name:text(data.name),first_name:text(data.first_name),last_name:text(data.last_name),
    email:primary(data.emails),phone:primary(data.phones),job_title:text(data.job_title),company_ids:organization,permission:marketing,
    dnc:stoppedMarketing.has(marketing)?'true':''});
   if (pendingDoi) {
    mapped.permission='pending';
    mapped.dnc='true';
    warn(item,'HELD_CONSENT','The source reports subscribed with an unrecognized or pending double opt-in state. The address stays held.','doi_status');
   }
   if (!marketing) warn(item,'HELD_CONSENT','No marketing status in the export. New contacts are held; existing Orbit permission is retained.','marketing_status');
   if (marketing) custom['Pipedrive marketing status']=marketing;
   if (Array.isArray(data.emails)&&data.emails.length>1) warn(item,'UNSUPPORTED_FIELD','Only the primary email is a native Orbit address.','emails');
   if (Array.isArray(data.phones)&&data.phones.length>1) warn(item,'UNSUPPORTED_FIELD','Only the primary phone is a native Orbit phone.','phones');
   use('name','first_name','last_name','emails','phones','job_title','org_id','marketing_status','doi_status');
  }
  if (kind==='deal') {
   const stage=`${exportId(data.pipeline_id)}:${exportId(data.stage_id)}`,status=text(data.status);
   if (data.is_archived===true) rejected??=held.archivedDeals;
   if (data.currency!==workspace.currency) rejected??=`Source currency ${/^[A-Z]{3}$/.test(text(data.currency))?text(data.currency):'(missing or invalid)'} differs from the Orbit workspace currency. No conversion is applied.`;
   if (!metadata.stageIds[stage]) rejected??='The source pipeline and stage could not be matched.';
   if (!['open','won','lost'].includes(status)) rejected??='The source deal lifecycle is missing or unsupported.';
   if (typeof data.value!=='number'||!Number.isFinite(data.value)||data.value<0||data.value>1_000_000_000||
       Math.round(data.value*100)/100!==data.value) rejected??='The deal value cannot be represented exactly in Orbit cents.';
   Object.assign(mapped,{title:text(data.title),company_ids:organization,contact_ids:person,stage,amount:text(data.value),close_date:text(data.expected_close_date)});
   Object.assign(fieldsToKeep,{status,source_currency:workspace.currency,source_close_date:timestamp(data.close_time)||text(data.close_time),source_lost_reason:text(data.lost_reason)});
   use('title','org_id','person_id','stage_id','pipeline_id','value','currency','expected_close_date','status','is_archived','close_time','lost_reason');
  }
  if (kind==='note') {
   const author=exportId(data.user_id);
   Object.assign(mapped,{text:text(data.content),occurred_at:timestamp(data.add_time),company_ids:organization,contact_ids:person,deal_ids:deal,
    owner:metadata.ownerNames[author]??author});
   if (/<[a-z!/]/i.test(mapped.text)) warn(item,'UNSUPPORTED_FORMAT','Source HTML is preserved as literal text. Formatting and embedded content are inert.','content');
   use('content','add_time','org_id','person_id','deal_id','user_id');
  }
  if (kind==='task') {
   const date=text(data.due_date),time=text(data.due_time),type=text(data.type).toUpperCase();
   // Pipedrive API date/time pairs are UTC, independent of the operator’s display time zone.
   let due='';
   if (/^\d{4}-\d\d-\d\d$/.test(date)&&/^\d\d:\d\d(?::\d\d)?$/.test(time)) {
    const clock=time.length===5?time+':00':time, instant=timestamp(`${date}T${clock}Z`);
    if (instant.slice(0,19)===`${date}T${clock}`) due=instant;
   }
   if (!due) rejected='Activity has no valid timed due date in the API export. Orbit tasks require a due time.';
   if (typeof data.done!=='boolean') rejected??='Activity completion state is missing.';
   if (sourceOwner&&!metadata.ownerIds[sourceOwner]) warn(item,'UNSUPPORTED_OWNER','This source owner has no active Orbit access; native ownership remains unassigned.','owner_id');
   // Pipedrive priority numbers identify this account's options, not Orbit ranks.
   const priority=data.priority==null||data.priority===0?'NORMAL':priorities.get(text(data.priority));
   if(!priority||!['LOW','NORMAL','HIGH','URGENT'].includes(priority))rejected??='Supply the source activityFields priority option with a supported Orbit label.';
   Object.assign(mapped,{title:text(data.subject),text:text(data.note),due_at:due,status:data.done===true?'COMPLETED':'OPEN',
    task_type:type,priority:priority??'',company_ids:organization,contact_ids:person,deal_ids:deal,owner});
   fieldsToKeep.source_timezone=workspace.timezone;
   const completed=timestamp(data.marked_as_done_time);
   if (completed) {fieldsToKeep.source_completed_at=completed;use('marked_as_done_time');}
   if (!['TASK','CALL','EMAIL','MEETING','FOLLOW_UP'].includes(type)) warn(item,'UNSUPPORTED_ACTIVITY_TYPE','This activity is an Orbit task of type Other.','type');
   use('priority','subject','note','due_date','due_time','done','type','org_id','person_id','deal_id','owner_id');
  }
  if (rejected) {dispositions.push(disposition(item,'not_carried',rejected));continue;}
  const unused=Object.keys(data).filter(field=>!used.has(field)&&nonempty(data[field]));
  if (unused.length) warn(item,'UNSUPPORTED_FIELDS','These fields or associations remain only in the private source file.',unused.join(', '));
  const bucket=buckets.get(kind)??[];
  bucket.push({data:mapped,custom});
  buckets.set(kind,bucket);
  values[`${kind}:${id}`]=fieldsToKeep;
  nativeCustom[`${kind}:${id}`]=custom;
  projected.push({item,kind,nativeId:nativeId(namespace,kind,id)});
 }
 const files:ImportInput['files']=[];
 for (const kind of Object.values(kinds)) {
  const rows=buckets.get(kind)??[];
  const customFields=[...new Set(rows.flatMap(row=>Object.keys(row.custom)))].sort();
  if (customFields.length>100) throw new RecordError(413,`The ${kind} export has more than 100 supported custom fields.`);
  const names=[...fields[kind],...customFields];
  files.push({kind,name:`pipedrive-api-${kind}.csv`,csv:csv([names,...rows.map(({data,custom})=>names.map(name=>String(data[name]??custom[name]??'')))]),
   mapping:Object.fromEntries(fields[kind].map(field=>[field,field])),customFields,separator:';'});
 }
 const input:ImportInput={vendor:'pipedrive',account,files,stages:metadata.stageIds,owners:metadata.ownerIds,contactability:'mapped_permission'};
 const unavailableLinks=Object.fromEntries(dispositions.flatMap(row=>{
  const kind=row.entity==='archivedDeals'?'deal':kinds[row.entity as keyof typeof kinds];
  return row.status==='not_carried'&&kind&&row.sourceId?[[`${kind}:${row.sourceId}`,row.reason!]]:[];
 }));
 const connected:ConnectedSource={stoppedEmails:[...stoppedEmails],nativeCustom,unavailableLinks,diagnostics,errors:{},values,literalText:true,artifacts:[{name:artifact,sha256:file.digest,size:Buffer.byteLength(file.raw),
  original:{status:'available',base64:Buffer.from(file.raw).toString('base64')}}]};
 return {input,connected,dispositions,projected};
}
