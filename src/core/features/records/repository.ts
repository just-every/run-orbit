import {freeMailDomains} from './public-mail-domains';
import {keepLoggedSends} from '../switch-on/logged-contact';
import {approvedWaits} from '../outreach/approved-wait';
import {closeDateSaved} from '../outreach/stale-end';
import {noDealYet} from '../opportunities/no-deal-yet';
import {sortViewRecords,type ViewSort} from './saved-views';
import {advanceObligationsStatements} from '../obligations/repository';
import {workflowAssociationEvent} from '../workflows/events';
import {normalizedTypedFields,typedFieldFences,typedFieldSave,type TypedField} from './typed-fields';
import {fieldLabel,valueText} from '../operator/ui/data-value';
import {importProvenance} from '../operator/ui/import-provenance';
import {legacyActorContext} from '../access/legacy-database';
import {reconcileLegacyOwnership} from '../ownership/legacy';
import {readOwnership,ownershipForRecords} from '../ownership/read';
import {closedReason,stageChangedReason} from '../outreach/stop-reason';
import {stopContactFollowUps} from '../outreach/contact-follow-up-stop';
import {assertRequiredFields,stagePolicy,stagePolicyFence,type StagePolicy} from '../pipelines/stage-policy';
import {movementHistory,movementPayload} from '../pipelines/movement';
import {contactPrimaryCompanyActivity} from '../relationships';
import { activeProof, bareProofs, erasedAddressPredicate, keptStops, stopProofs, suppressionContextFence, suppressionHashes, suppressionPredicate, clearSuppressionStatements, suppressionStatements, contactSuppressionStatements } from './suppression';
import { companyStopFollows } from './company-stops';
import { opportunityAssignmentPolicy } from '../../../ext/records';
import { eligibleOpportunityOwners } from '../ownership/writes';
import { contactEmailKey, companyDomainKey } from './identity';
import { RecordSeedRepository } from './seed-repository';
import { evaluationStatements } from '../workbench/evaluation-repository';
import { createId } from '../../shared/ids';
import { schemas } from './schema';
import { paymentNotes } from '../ingestion/payment-notes';
import { audit, mutationJob, recordTimelineQuery, RecordError, requireRecord, tables, timeline, type RecordKind } from './shared';
const changeLabels:Record<string,string>={company_id:'Company',stage_id:'Stage',owner_id:'Owner',expected_close_at:'Expected close date',primary_domain:'Website domain'};
const bookkeeping=new Set(['updated_at','email_key','primary_domain_key']);
/** The timeline says which fields an edit changed, so the owner reads who changed what. */
function changedText(before:Record<string,any>,after:Record<string,any>,definitions:TypedField[],separateFields:string[]=[]){
 const changed=Object.keys(after).filter(key=>!separateFields.includes(key)&&key!=='custom_fields_json'&&!bookkeeping.has(key)&&key in before&&(before[key]??null)!==(after[key]??null));
 const lines=changed.filter(key=>key!=='value_cents').map(key=>changeLabels[key]??fieldLabel(key));
 const text=lines.length?[`Changed ${lines.join(', ')}`]:[];
 // An agreed amount stays readable after it was changed. A deal without one is saved as 0.
 const amount=(cents:number|null)=>cents?(cents/100).toLocaleString('en-US',{minimumFractionDigits:2}):'none';
 if(changed.includes('value_cents'))text.push(`Changed Value: ${amount(before.value_cents)} → ${amount(after.value_cents)}`);
 const oldValues=JSON.parse(before.custom_fields_json),newValues=JSON.parse(after.custom_fields_json);
 const labels=new Map(definitions.map(field=>[field.field_key,field.label]));
 const display=(key:string,value:unknown)=>value===undefined||value===null||value===''?'Empty':valueText(importProvenance(key,value)??value);
 for(const key of new Set([...Object.keys(oldValues),...Object.keys(newValues)])){
  if(oldValues[key]!==newValues[key]){
   const label=labels.get(key)??fieldLabel(key),previousImport=importProvenance(key,oldValues[key]);
   if(previousImport&&typeof newValues[key]==='string'&&!importProvenance(key,newValues[key]))text.push(`Changed ${label}: Replaced import details from ${previousImport.imported_from} with ${newValues[key]===''?'empty text':`text: ${newValues[key]}`}`);
   else text.push(`Changed ${label}: ${display(key,oldValues[key])} → ${display(key,newValues[key])}`);
  }
 }
 return text.length?{text:text.join('\n')}:null;
}
export class RecordsRepository extends RecordSeedRepository {
 constructor(readonly db:D1Database){super(db);}
 async prepareSave(kind:RecordKind,input:unknown,actor:string,id?:string, options:{ordinaryEdit?:boolean;createId?:string;workflowContactIds?:string[];undoOf?:string;expectedRecord?:Record<string,any>}={}){
  const before=id?await requireRecord(this.db,kind,id):null;
  const links=kind==='opportunity'&&before?(await this.db.prepare('SELECT contact_id,is_primary FROM opportunity_contacts WHERE opportunity_id=?').bind(id).all<{contact_id:string;is_primary:number}>()).results:[];
  let source=input;
  if(kind==='opportunity'&&before&&input&&typeof input==='object'&&!Array.isArray(input)){
   const provided=input as Record<string,unknown>;
   source={...provided,
    custom_fields:Object.hasOwn(provided,'custom_fields')?provided.custom_fields:JSON.parse(before.custom_fields_json),
    contact_ids:Object.hasOwn(provided,'contact_ids')?provided.contact_ids:links.map(link=>link.contact_id),
    primary_contact_id:Object.hasOwn(provided,'primary_contact_id')?provided.primary_contact_id:links.find(link=>link.is_primary)?.contact_id??null
   };
  }
  const parsed=schemas[kind].safeParse(source);if(!parsed.success)throw new RecordError(400,parsed.error.issues.map(i=>i.message).join(' '));
  const data:Record<string,any>={...parsed.data};id??=options.createId??createId();
  const policies:StagePolicy[]=[];let stageMovement:ReturnType<typeof movementPayload>|undefined;
  const now=new Date().toISOString();
  if(data.company_id)await requireRecord(this.db,'company',data.company_id);
  let key:string|null=null,keyColumn:string|null=null;
  if(kind==='contact'&&data.timezone){try{new Intl.DateTimeFormat('en',{timeZone:data.timezone});}catch{throw new RecordError(400,'Unknown contact timezone.');}}
  if(kind==='contact'){
   data.email=data.email===undefined?(before?.email??null):(data.email?.trim().toLowerCase()||null);
   key=contactEmailKey(data.email);keyColumn='email_key';
   if(options.ordinaryEdit&&before?.contactability==='do_not_contact'&&data.contactability==='contactable')throw new RecordError(409,'Use the reviewed operator action to clear do-not-contact.');
   data.contactability??=before?.contactability??'contactable';
  }
  if(kind==='company'){
   data.primary_domain=data.primary_domain?.trim().toLowerCase().replace(/^www\./,'')||null;
   if(data.primary_domain&&!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(data.primary_domain))throw new RecordError(400,'Enter a primary domain without a URL path.');
   const settings=await this.db.prepare('SELECT free_mail_domains_json FROM workspace_settings').first<{free_mail_domains_json:string}>();
   key=companyDomainKey(data.primary_domain,freeMailDomains(settings?.free_mail_domains_json)); keyColumn='primary_domain_key';
  }
  if(keyColumn){data[keyColumn]=key;if(key){const duplicate=await this.db.prepare(`SELECT id FROM ${tables[kind]} WHERE ${keyColumn}=? AND id<>? UNION SELECT survivor_id AS id FROM record_aliases WHERE record_type=? AND identity_key=? AND survivor_id<>?`).bind(key,id,kind,key,id).first<{id:string}>();if(duplicate)throw new RecordError(409,'Identity already belongs to another record.',duplicate.id);}}
  const contacts:string[]=data.contact_ids??[];delete data.contact_ids;const primary=data.primary_contact_id;delete data.primary_contact_id;
  if(kind==='opportunity'){
   if(!before&&data.owner_id===undefined)data.owner_id=opportunityAssignmentPolicy.ownerForNewOpportunity({actorId:actor,eligibleOperatorIds:await eligibleOpportunityOwners(this.db)});
   const current=await stagePolicy(this.db,data.stage_id);policies.push(current);
   if(before&&before.stage_id!==data.stage_id){
    const previous=await stagePolicy(this.db,before.stage_id);policies.push(previous);
    if(previous.pipeline_id!==current.pipeline_id)throw new RecordError(409,'Review an explicit pipeline move before changing pipelines.');
    stageMovement=movementPayload(previous,current);
   }
   assertRequiredFields(current,{...before,...data,contact_ids:contacts,primary_contact_id:primary??null});
   if(data.owner_id&&!await this.db.prepare("SELECT id FROM operators WHERE id=? AND status='active'").bind(data.owner_id).first())throw new RecordError(400,'Owner must be an active operator.');
   for(const contact of contacts)await requireRecord(this.db,'contact',contact);
  }
  const previousFields=JSON.parse(before?.custom_fields_json??'{}');
  const typedSave=await typedFieldSave(this.db,kind,id,data.custom_fields,previousFields);
  data.custom_fields_json=JSON.stringify(normalizedTypedFields(data.custom_fields,previousFields,typedSave.fields));delete data.custom_fields;data.updated_at=now;
  const changes=before?changedText(before,data,typedSave.fields):{};
  const associationsChanged=kind==='opportunity'&&before&&(links.length!==contacts.length||links.some(link=>!contacts.includes(link.contact_id)||Boolean(link.is_primary)!==(link.contact_id===primary)));
  const columns=Object.keys(data),values=columns.map(k=>data[k]??null);
  const statements:D1PreparedStatement[]=policies.length?stagePolicyFence(this.db,policies,before?{id,stage_id:before.stage_id,updated_at:before.updated_at}:undefined):[];
  // PATCH merged its changed fields into this exact row. Refuse atomically if
  // another control saved meanwhile; autosave rereads and retries disjoint edits.
  // Compare the values too: two writes can share the same millisecond timestamp.
  if(options.expectedRecord){
   const expected=Object.entries(options.expectedRecord);
   statements.unshift(this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'record_partial_save',NULL WHERE NOT EXISTS(SELECT 1 FROM ${tables[kind]} WHERE ${expected.map(([column])=>`"${column.replaceAll('"','""')}" IS ?`).join(' AND ')})`).bind(...expected.map(([,value])=>value??null)));
  }
  const emailTokens=kind==='contact'?await suppressionHashes(this.db,data.email):[];
  statements.push(...typedSave.statements);
  statements.push(...suppressionContextFence(this.db,emailTokens));
  // Only a trusted internal operator call with an explicit field can clear. HTTP edits/imports opt out.
  const explicitClear=kind==='contact'&&!!before&&!options.ordinaryEdit&&(input as any)?.contactability==='contactable';
  if(explicitClear&&!await this.db.prepare("SELECT id FROM operators WHERE id=? AND status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id)").bind(actor).first())throw new RecordError(409,'An active operator must review this action.');
  if(kind==='contact'&&before?.contactability==='do_not_contact'&&!explicitClear)statements.push(...await contactSuppressionStatements(this.db,id));
  // A stop goes with the person to their new address. At the old one only the bare proof stays, unless somebody else has it.
  if(kind==='contact'&&before?.email&&before.email!==data.email){
   const kept=await keptStops(this.db),stop=(await suppressionHashes(this.db,before.email)).flatMap(token=>kept.get(token)??[])[0];
   if(stop&&before.contactability==='do_not_contact'&&!explicitClear)statements.push(...stopProofs(this.db,emailTokens.map(token=>({token,at:stop.at,said_to:stop.said_to,...(stop.asked?{asked:true as const}:{})}))));
   statements.push(...await bareProofs(this.db,[before.email],"NOT EXISTS(SELECT 1 FROM contacts WHERE email=? AND id<>?) AND NOT EXISTS(SELECT 1 FROM record_aliases WHERE record_type='contact' AND identity_key=?)",[before.email,id,before.email]));
  }
  // Somebody marking a contactable person passes on a stop, and the page says so. A new record, or a workflow's rule, says only that they are not cleared for mail.
  const marked=before?.contactability==='contactable'&&!options.workflowContactIds;
  if(kind==='contact'&&data.contactability==='do_not_contact')statements.push(...await suppressionStatements(this.db,[data.email],marked?'asked':undefined,marked?{at:now,said_to:'Orbit, marked Do not contact on their record'}:undefined));
  if(kind==='contact'&&before?.contactability==='do_not_contact'&&!explicitClear&&before.email&&data.email&&before.email!==data.email)statements.push(companyStopFollows(this.db,[before.email],await suppressionHashes(this.db,before.email),[data.email]));
  if(explicitClear)statements.push(this.db.prepare("INSERT INTO runtime_controls(name,value) SELECT 'contact_clear_class',NULL WHERE NOT EXISTS(SELECT 1 FROM operators WHERE id=? AND status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id))").bind(actor),...clearSuppressionStatements(this.db,emailTokens));
  // An address whose person was erased starts on Do not contact, on a new record and on one that is given it later.
  const newAddress=!before||before.email!==data.email;
  const contactabilityValue=(update:boolean)=>`CASE WHEN ${update&&!explicitClear?"contactability='do_not_contact' OR ":''}${suppressionPredicate(emailTokens,newAddress)} THEN 'do_not_contact' ELSE ? END`;

  // Validation and authority fences still run; an ordinary no-op changes no record or history.
  if(before&&options.ordinaryEdit&&!changes&&!associationsChanged)return {id,statements,key,keyColumn,kind,changed:false};

  if(kind==='contact'&&before)statements.push(...stopContactFollowUps(this.db,
   `SELECT id FROM contacts WHERE id=? AND (${contactabilityValue(true)})='do_not_contact'`,
   [id,data.contactability??null],now,'Contact set do-not-contact'));
  if(before)statements.push(this.db.prepare(`UPDATE ${tables[kind]} SET ${columns.map(k=>`${k}=${kind==='contact'&&k==='contactability'?contactabilityValue(true):'?'}`).join(',')} WHERE id=?`).bind(...values,id));
  else {
   if(kind==='opportunity')Object.assign(data,{lifecycle:'open',score:0,band:'low',queue_state:'none'});
   data.id=id;data.created_at=now;const keys=Object.keys(data);
   statements.push(this.db.prepare(`INSERT INTO ${tables[kind]}(${keys.join(',')}) VALUES(${keys.map(k=>kind==='contact'&&k==='contactability'?contactabilityValue(false):'?').join(',')})`).bind(...keys.map(k=>data[k]??null)));
  }
  if(kind==='opportunity'){
   statements.push(this.db.prepare('DELETE FROM opportunity_contacts WHERE opportunity_id=? AND contact_id NOT IN(SELECT value FROM json_each(?))').bind(id,JSON.stringify(contacts)),this.db.prepare('UPDATE opportunity_contacts SET is_primary=0 WHERE opportunity_id=?').bind(id));
   for(const contact of contacts)statements.push(this.db.prepare('INSERT INTO opportunity_contacts VALUES(?,?,?,?) ON CONFLICT(opportunity_id,contact_id) DO UPDATE SET is_primary=excluded.is_primary').bind(id,contact,contact===primary?1:0,now));
   if(before&&Object.hasOwn(data,'expected_close_at'))statements.push(...closeDateSaved(this.db,actor,before,data.expected_close_at,now));
   statements.push(...evaluationStatements(this.db,id,actor,'Opportunity fields or associations changed'),this.db.prepare("UPDATE drafts SET is_stale=1,stale_reason='Opportunity fields or associations changed',updated_at=? WHERE opportunity_id=?").bind(now,id));
   const ownerNames=before&&before.owner_id!==data.owner_id?new Map((await this.db.prepare('SELECT id,display_name FROM operators WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify([before.owner_id,data.owner_id].filter(Boolean))).all<{id:string;display_name:string}>()).results.map(person=>[person.id,person.display_name])):new Map<string,string>();
   for(const field of ['stage_id','owner_id'])if(before&&before[field]!==data[field])statements.push(...timeline(this.db,actor,kind,id,field==='stage_id'?'stage.changed':'owner.changed',field==='stage_id'?{...stageMovement,...(options.undoOf?{undoOf:options.undoOf}:{})}:{previous:before[field],current:data[field],previousOwnerName:ownerNames.get(before[field])??null,currentOwnerName:ownerNames.get(data[field])??null}));
   if(before&&before.stage_id!==data.stage_id&&!options.undoOf)statements.push(...advanceObligationsStatements(this.db,id,data.stage_id,actor,now));
   if(before&&before.stage_id!==data.stage_id&&!options.undoOf)statements.push(this.db.prepare("UPDATE outbound_messages SET state='cancelled',failure=?,updated_at=? WHERE opportunity_id=? AND (state='scheduled' OR "+approvedWaits('outbound_messages')+")").bind(stageChangedReason,now,id));
  }
  if(kind==='contact'&&before&&Object.hasOwn(data,'company_id'))statements.push(...contactPrimaryCompanyActivity(this.db,actor,id,before.company_id??null,data.company_id??null,now));
  if(kind==='contact')statements.push(this.db.prepare("UPDATE drafts SET is_stale=1,stale_reason='Contact changed',updated_at=? WHERE recipient_contact_id=?").bind(now,id));
  if(kind==='contact'&&before?.email_key&&before.email_key!==key)statements.push(keepLoggedSends(this.db,id,before.email_key));
  if(explicitClear)statements.push(audit(this.db,actor,'contactability.cleared','contact',id));
  if(associationsChanged)statements.push(...workflowAssociationEvent(this.db,id,now));
  // Stage/owner mutations already have their own attributed entries. Keep the
  // ordinary entry for the other changed fields and associations only.
  const fieldHistory=before&&kind==='opportunity'?changedText(before,data,typedSave.fields,['owner_id','stage_id']):changes;
  const history=associationsChanged?{text:[fieldHistory&&'text' in fieldHistory?fieldHistory.text:null,'Changed Associated contacts'].filter(Boolean).join('\n')}:fieldHistory;
  if(history)statements.push(...timeline(this.db,actor,kind,id,before?'record.updated':'record.created',{...history,...(options.workflowContactIds?.length?{contactIds:options.workflowContactIds}:{})}));
  // The address somebody leaves is still theirs when it is stopped or erased later: see former-addresses.ts. It goes when they are erased.
  statements.push(audit(this.db,actor,before?'record.updated':'record.created',kind,id,kind==='contact'&&before?.email_key&&before.email_key!==key?{formerEmail:before.email}:{}));
  return {id,statements,key,keyColumn,kind,changed:true};
 }
 async save(kind:RecordKind,input:unknown,actor:string,id?:string,options:{ordinaryEdit?:boolean;createId?:string;workflowContactIds?:string[];expectedRecord?:Record<string,any>}={}){
  const prepared=await this.prepareSave(kind,input,actor,id,options);id=prepared.id;const {statements,key,keyColumn}=prepared;
  try{await this.db.batch(statements);}catch(error){if(/identity_guards|CHECK constraint failed: value\s*=\s*1/.test(String(error))){const current=await requireRecord(this.db,kind,id).catch(()=>null);await typedFieldFences(this.db,kind,id,(input as any)?.custom_fields??{},JSON.parse(current?.custom_fields_json??'{}'));throw new RecordError(409,'Custom fields changed concurrently. Review their definitions and values before saving.');}if(/runtime_controls.value/.test(String(error)))throw new RecordError(409,options.expectedRecord?'This record changed while you were editing. Reload before saving.':'The opportunity or pipeline rules changed. Reload before saving.');if(String(error).includes('UNIQUE')||String(error).includes('RECORD_IDENTITY_CONFLICT')){const duplicate=key&&keyColumn?await this.db.prepare(`SELECT id FROM ${tables[kind]} WHERE ${keyColumn}=? AND id<>? UNION SELECT survivor_id AS id FROM record_aliases WHERE record_type=? AND identity_key=? AND survivor_id<>?`).bind(key,id,kind,key,id).first<{id:string}>():null;throw new RecordError(409,'Identity or association changed concurrently; reload records.',duplicate?.id);}throw error;}
  return {id,changed:prepared.changed};
 }
 // Scoped record reads omit native ownership enrichment, as the collaborator route does.
 async detail(kind:RecordKind,id:string,options:{ownership?:boolean}={}){const record=await requireRecord(this.db,kind,id);if(kind==='contact'&&record.contactability==='do_not_contact'){
  const tokens=await suppressionHashes(this.db,record.email);
  if(await this.db.prepare(`SELECT 1 WHERE ${erasedAddressPredicate(tokens)}`).first())record.contactability_reason='erased_address';
  else if(await this.db.prepare("SELECT 1 FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE r.record_type='contact' AND r.record_id=? AND (t.kind='capture.contact_created' OR (t.kind='contactability.started' AND json_extract(t.payload_json,'$.reason')='captured_evidence')) LIMIT 1").bind(id).first())record.contactability_reason='captured_evidence';
  record.asked_no_email_at=await this.db.prepare(`SELECT max(json_extract(proof.details_json,'$.at')) AS at FROM audit_entries proof WHERE ${activeProof} AND proof.entity_id IN(SELECT value FROM json_each(?)) AND json_extract(proof.details_json,'$.asked')`).bind(JSON.stringify(tokens)).first('at');
 }if(kind==='opportunity'){const policy=await stagePolicy(this.db,record.stage_id);Object.assign(record,{pipeline_id:policy.pipeline_id,pipeline_name:policy.pipeline_name,stage_name:policy.stage_name});}
 const activity=recordTimelineQuery(kind,id,undefined,!legacyActorContext(this.db)),entries=await this.db.prepare(activity.sql).bind(...activity.bindings).all<Record<string,unknown>&{id:string;signal_type:string|null}>(),payments=await paymentNotes(this.db,entries.results.map(entry=>({id:entry.id,type:entry.signal_type})));
 const contacts=kind==='company'?await this.db.prepare('SELECT c.*,CASE WHEN c.company_id=? THEN 1 ELSE 0 END AS relationship_primary FROM contacts c WHERE c.company_id=? OR EXISTS(SELECT 1 FROM contact_company_relationships r WHERE r.contact_id=c.id AND r.company_id=?) ORDER BY c.name,c.id').bind(id,id,id).all():kind==='opportunity'?await this.db.prepare('SELECT c.*,oc.is_primary FROM contacts c JOIN opportunity_contacts oc ON oc.contact_id=c.id WHERE oc.opportunity_id=?').bind(id).all():{results:[]};
 const opportunities=kind==='company'?await this.db.prepare('SELECT o.*,s.name AS stage_name,p.display_name AS owner_name FROM opportunities o JOIN pipeline_stages s ON s.id=o.stage_id LEFT JOIN operators p ON p.id=o.owner_id WHERE company_id=?').bind(id).all():kind==='contact'?await this.db.prepare('SELECT o.*,s.name AS stage_name,p.display_name AS owner_name FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id JOIN pipeline_stages s ON s.id=o.stage_id LEFT JOIN operators p ON p.id=o.owner_id WHERE oc.contact_id=?').bind(id).all():{results:[]};
 const company=record.company_id?await this.db.prepare('SELECT * FROM companies WHERE id=?').bind(record.company_id).first():null;
 const ownership=kind!=='opportunity'&&options.ownership!==false&&!legacyActorContext(this.db)?(await reconcileLegacyOwnership(this.db),await readOwnership(this.db,kind,id)):undefined;
 return {record,company,...(ownership?{ownership}:{}),timeline:entries.results.map(entry=>payments.has(entry.id)?{...entry,payment_note:payments.get(entry.id)}:entry),movementHistory:kind==='opportunity'?movementHistory(entries.results):[],contacts:contacts.results,opportunities:opportunities.results,openValueCents:opportunities.results.reduce((sum:number,o:any)=>sum+(o.lifecycle==='open'?o.value_cents:0),0)};}
 async search(kind:RecordKind,query:string,filters:Record<string,string>={},options:{ownership?:boolean;sort?:ViewSort}={}){
  if(kind!=='opportunity'&&options.ownership!==false&&!legacyActorContext(this.db))await reconcileLegacyOwnership(this.db);
  const clauses=['1=1'],values:string[]=[];if(query.trim()){
   const match=query.trim().split(/\s+/).map(token=>`"${token.replaceAll('"','""')}"*`).join(' AND ');
   clauses.push(`id IN (SELECT record_id FROM record_search WHERE record_search MATCH ? AND record_type=? UNION SELECT r.record_id FROM timeline_search s JOIN timeline_entry_records r ON r.timeline_entry_id=s.entry_id WHERE timeline_search MATCH ? AND r.record_type=?)`);values.push(match,kind,match,kind);
  }
  if(kind!=='opportunity'&&filters.owner_id){clauses.push(filters.owner_id==='unassigned'?`NOT EXISTS(SELECT 1 FROM record_ownership x WHERE x.record_type=? AND x.record_id=${tables[kind]}.id AND x.owner_id IS NOT NULL)`:`EXISTS(SELECT 1 FROM record_ownership x WHERE x.record_type=? AND x.record_id=${tables[kind]}.id AND x.owner_id=?)`);values.push(kind,...(filters.owner_id==='unassigned'?[]:[filters.owner_id]));}
  if(kind==='opportunity'&&filters.owner_id==='unassigned'){clauses.push('owner_id IS NULL');delete filters.owner_id;}
  if(kind==='opportunity')for(const field of ['lifecycle','stage_id','owner_id','band','queue_state'])if(filters[field]){clauses.push(`${field}=?`);values.push(filters[field]);}
  if(kind==='opportunity'&&filters.pipeline_id){clauses.push('stage_id IN(SELECT stage_id FROM pipeline_stage_rules WHERE pipeline_id=?)');values.push(filters.pipeline_id);}
  const selection=kind==='opportunity'?`*,${noDealYet('opportunities')} AS no_deal_yet,(SELECT pipeline_id FROM pipeline_stage_rules WHERE stage_id=opportunities.stage_id) AS pipeline_id,(SELECT name FROM companies WHERE id=opportunities.company_id) AS company_name,(SELECT name FROM pipeline_stages WHERE id=opportunities.stage_id) AS stage_name,(SELECT display_name FROM operators WHERE id=opportunities.owner_id) AS owner_name`:kind==='contact'?'*,(SELECT name FROM companies WHERE id=contacts.company_id) AS company_name':'*';
  // The page is chosen first, so what is looked up beside a record is looked up for its rows only.
  const matching=`${tables[kind]} WHERE ${clauses.join(' AND ')}`,rows=options.sort?matching:`(SELECT * FROM ${matching} ORDER BY updated_at DESC,id LIMIT 50) ${tables[kind]}`;
  const records=(await this.db.prepare(`SELECT ${selection} FROM ${rows} ORDER BY updated_at DESC,id`).bind(...values).all()).results;
  if(kind!=='opportunity'&&options.ownership!==false&&!legacyActorContext(this.db)){const owners=await ownershipForRecords(this.db,kind,records.map(record=>String(record.id)));const enriched=records.map(record=>({...record,ownership:owners.get(String(record.id))??{ownerId:null,ownerName:null,revision:0}}));return options.sort?sortViewRecords(enriched,options.sort):enriched;}
  return options.sort?sortViewRecords(records,options.sort):records;
 }
 async lifecycle(id:string,state:'open'|'won'|'lost',reason:string,actor:string,closedAt?:string){await requireRecord(this.db,'opportunity',id);if(state!=='open'&&!reason.trim())throw new RecordError(400,'Give a closing reason.');const now=new Date().toISOString();await this.db.batch([this.db.prepare("UPDATE opportunities SET lifecycle=?,closed_at=?,closed_by=?,close_reason=?,queue_state='none',queue_reason=?,next_due_at=NULL,updated_at=? WHERE id=?").bind(state,state==='open'?null:closedAt??now,state==='open'?null:actor,state==='open'?null:reason,state==='open'?'Operator reopened':'Operator closed',now,id),this.db.prepare("UPDATE drafts SET is_stale=1,stale_reason='Opportunity lifecycle changed' WHERE opportunity_id=?").bind(id),...(state==='open'?[]:[this.db.prepare("UPDATE outbound_messages SET state='cancelled',failure=?,updated_at=? WHERE opportunity_id=? AND (state='scheduled' OR "+approvedWaits('outbound_messages')+")").bind(closedReason(state),now,id)]),...(state==='open'?[mutationJob(this.db,id,actor,'Operator reopened')]:[]),...timeline(this.db,actor,'opportunity',id,'lifecycle.changed',{state,reason}),audit(this.db,actor,'lifecycle.changed','opportunity',id,{state,reason})]);return {id,state};}
}
