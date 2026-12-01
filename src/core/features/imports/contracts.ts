import { z } from 'zod';
export const kinds = ['suppression','company','contact','deal','note','call','meeting','task','contact_role'] as const;
export type ImportKind = typeof kinds[number];
export const salesforceKinds = ['company','contact','deal','contact_role','suppression'] as const satisfies readonly ImportKind[];
export const importInput = z.object({
 vendor:z.enum(['csv','hubspot','pipedrive','salesforce']), account:z.string().trim().min(1).max(100),
 files:z.array(z.object({kind:z.enum(kinds),name:z.string().min(1).max(150),csv:z.string().max(2_000_000),mapping:z.record(z.string().max(60),z.string().max(200)),customFields:z.array(z.string().min(1).max(200)).max(100).optional(),separator:z.enum([';',',','|']).default(';')}).strict()).min(1).max(8),
 owners:z.record(z.string().max(200),z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/).nullable()).optional(),
 stages:z.record(z.string().max(200),z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/)).default({}),
 contactability:z.enum(['mapped_permission','confirmed_contactable']).default('mapped_permission'),
}).strict().refine(input=>input.files.every(file=>input.vendor==='salesforce'
 ? salesforceKinds.some(kind=>kind===file.kind)
 : file.kind!=='contact_role'),{message:'Salesforce accepts Accounts, Contacts, Opportunities, Opportunity Contact Roles and a Do not contact list.'});
export type ImportInput=z.infer<typeof importInput>;
export type ImportFile=ImportInput['files'][number];
/** Kinds whose records keep custom fields; a column of theirs can become one. */
export const customFieldKinds:ReadonlySet<ImportKind>=new Set(['contact','company','deal']);
export const fields:Record<ImportKind,string[]>={suppression:['id','email','reason'],company:['id','name','domain','owner','description'],contact:['id','name','first_name','last_name','email','phone','job_title','company_ids','company_name','owner','dnc','bounce','quarantined','permission'],deal:['id','title','company_ids','contact_ids','stage','owner','amount','close_date','description'],note:['id','text','occurred_at','contact_ids','company_ids','deal_ids','owner'],call:['id','text','occurred_at','duration','contact_ids','company_ids','deal_ids','owner'],meeting:['id','text','occurred_at','duration','contact_ids','company_ids','deal_ids','owner'],task:['id','title','text','due_at','status','priority','task_type','contact_ids','company_ids','deal_ids','owner'],contact_role:['id','opportunity_id','contact_id','is_primary','role']};
export function mappingFields(vendor:ImportInput['vendor'],kind:ImportKind){
 if(vendor==='salesforce'&&kind==='company')return [...fields.company,'website'];
 if(vendor==='salesforce'&&kind==='deal')return [...fields.deal,'currency','is_closed','is_won'];
 if(vendor==='salesforce'&&kind==='contact')return fields.contact.filter(field=>field!=='company_name');
 return fields[kind];
}
export const presets:Record<ImportInput['vendor'],Partial<Record<ImportKind,Record<string,string>>>>={
 csv:{suppression:{email:'email'},company:{id:'id',name:'name',domain:'domain',owner:'owner',description:'description'},contact:{id:'id',name:'name',first_name:'first_name',last_name:'last_name',email:'email',phone:'phone',job_title:'job_title',company_ids:'company_ids',company_name:'company',owner:'owner',dnc:'dnc',bounce:'bounce',quarantined:'quarantined',permission:'permission'},deal:{id:'id',title:'title',stage:'stage',owner:'owner',company_ids:'company_ids',contact_ids:'contact_ids',amount:'amount',close_date:'close_date',description:'description'},note:{id:'id',text:'text',occurred_at:'occurred_at',contact_ids:'contact_ids',company_ids:'company_ids',deal_ids:'deal_ids',owner:'owner'}},
 hubspot:{suppression:{email:'Email'},company:{id:'Record ID',name:'Company name',domain:'Company domain name',owner:'Company owner',description:'Description'},contact:{id:'Record ID',first_name:'First Name',last_name:'Last Name',email:'Email',phone:'Phone Number',job_title:'Job Title',company_name:'Company Name',company_ids:'Associated Company IDs',owner:'Contact owner',dnc:'Unsubscribed from all email',bounce:'Email hard bounce reason',quarantined:'Email address quarantined'},deal:{id:'Record ID',title:'Deal name',stage:'Deal stage',owner:'Deal owner',company_ids:'Associated Company IDs',contact_ids:'Associated Contact IDs',amount:'Amount',close_date:'Close date',description:'Deal description'},note:{id:'Record ID',text:'Note Body',occurred_at:'Activity date',owner:'Activity assigned to',contact_ids:'Associated Contact IDs',company_ids:'Associated Company IDs',deal_ids:'Associated Deal IDs'}},
 pipedrive:{suppression:{email:'Email'},company:{id:'Organization - ID',name:'Organization - Name',domain:'Domain',owner:'Owner',description:'Description'},contact:{id:'Person - ID',name:'Person - Name',email:'Email',company_ids:'Organization - ID',owner:'Owner',dnc:'Do not contact',permission:'Marketing status'},deal:{id:'Deal - ID',title:'Deal - Title',stage:'Stage',owner:'Owner',company_ids:'Organization - ID',contact_ids:'Person - ID',amount:'Value',close_date:'Expected close date'},note:{id:'Note ID',text:'Content',occurred_at:'Add time',contact_ids:'Person - ID',company_ids:'Organization - ID',deal_ids:'Deal - ID',owner:'Owner'}},
 salesforce:{
  suppression:{email:'Email'},
  company:{id:'Id',name:'Name',website:'Website',owner:'OwnerId',description:'Description'},
  contact:{id:'Id',first_name:'FirstName',last_name:'LastName',email:'Email',phone:'Phone',job_title:'Title',company_ids:'AccountId',owner:'OwnerId',dnc:'HasOptedOutOfEmail',bounce:'EmailBouncedDate'},
  deal:{id:'Id',title:'Name',company_ids:'AccountId',contact_ids:'ContactId',stage:'StageName',owner:'OwnerId',amount:'Amount',close_date:'CloseDate',description:'Description',currency:'CurrencyIsoCode',is_closed:'IsClosed',is_won:'IsWon'},
  contact_role:{id:'Id',opportunity_id:'OpportunityId',contact_id:'ContactId',is_primary:'IsPrimary',role:'Role'},
 },
};

const csvHeaderAliases:Record<string,string[]>={
 id:['record id','source id'],
 first_name:['first name'],last_name:['last name'],email:['email address'],phone:['phone number'],
 job_title:['job title'],company_name:['company name'],company_ids:['company id','company ids','associated company ids'],
 contact_ids:['contact ids','associated contact ids'],deal_ids:['deal ids','associated deal ids'],
 dnc:['do not contact'],bounce:['hard bounce','email hard bounce reason'],permission:['marketing status'],
 title:['deal title','deal name','opportunity title'],amount:['value','deal value'],
 stage:['pipeline stage','deal stage'],
 close_date:['close date','expected close date'],occurred_at:['occurred at'],text:['note text','note body'],
};
// Notes exported with display labels and older prepared/API-style files both retain their meaning.
// Prefer the occurrence time when present; creation time is the fallback for notes exports without it.
const hubspotNoteAliases:Record<string,string[]>={id:['Note ID','hs_object_id'],text:['hs_note_body'],occurred_at:['hs_timestamp','Create date'],owner:['hubspot_owner_id']};
const normalizedHeader=(header:string)=>header.trim().toLowerCase().replace(/[\s_-]+/g,' ');

/** Required identity columns are checked beside their mapping and at the import door. */
export function missingIdentityMapping(vendor:ImportInput['vendor'],file:ImportFile){
 if(file.kind==='suppression')return file.mapping.email?null:{field:'email',message:'Map an email for the suppression file.'};
 if(file.kind==='contact_role'&&file.mapping.id){
  if(!file.mapping.opportunity_id)return {field:'opportunity_id',message:'Map OpportunityId for the contact roles.'};
  if(!file.mapping.contact_id)return {field:'contact_id',message:'Map ContactId for the contact roles.'};
 }
 if(file.mapping.id)return null;
 if(vendor==='csv'&&file.kind==='contact')return file.mapping.email?null:{field:'id',message:'Map an email or a stable source ID for generic CSV contacts.'};
 return {field:'id',message:`Map a stable source ID for ${file.kind}.`};
}

/** An exporter's own column name wins; otherwise suggest only an unambiguous common label, for any source. */
export function defaultMapping(vendor:ImportInput['vendor'],kind:ImportKind,headers:string[]){
 return Object.fromEntries(mappingFields(vendor,kind).flatMap(field=>{
  const expected=presets[vendor][kind]?.[field],exact=expected?headers.filter(header=>header.trim().toLowerCase()===expected.toLowerCase()):[];
  if(exact.length)return exact.length===1?[[field,exact[0]]]:[];
  for(const alias of vendor==='hubspot'&&kind==='note'?hubspotNoteAliases[field]??[]:[]){
   const matches=headers.filter(header=>normalizedHeader(header)===normalizedHeader(alias));
   if(matches.length)return matches.length===1?[[field,matches[0]]]:[];
  }
  const aliases=[...(expected?[expected]:[]),field,...(field==='owner'?[`${kind} owner`]:field==='name'?(kind==='company'?['company name','name']:['full name','contact name']):csvHeaderAliases[field]??[])].map(normalizedHeader);
  const matches=headers.filter(header=>aliases.includes(normalizedHeader(header)));
  return matches.length===1?[[field,matches[0]]]:[];
 }));
}
