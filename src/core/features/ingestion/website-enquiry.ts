import {z} from 'zod';
import {createId} from '../../shared/ids';
import {formAssignment,formAssignmentTimeline,formSubmissionNotice} from '../forms/assignment';
import {formOpportunity} from '../forms/opportunity-intake';
import {reconcileLegacyOwnership} from '../ownership/legacy';
import {consents,consentStatement} from '../marketing/ledger';
import {contactEmailKey} from '../records/identity';
import {RecordsRepository} from '../records/repository';
import {RecordError} from '../records/shared';
import {suppressionContextFence,suppressionHashes} from '../records/suppression';
import {IngestionError,type SignalEvent} from './contracts';
import {linkTargetFence} from './linking-fence';
import type {SignalTarget} from './linking-repository';
import {IngestionRepository} from './repository';
import {websiteEnquiryBasis} from './source-authority';
import {websiteConsent} from './website-consent';

const optional=(max:number)=>z.string().max(max).nullish();
/** What a website tool sends. A sender leaves out what it does not know, so only the enquiry's own id, kind and time are
 * required; without an email address Orbit can use it waits in review. Every key is named, so a misspelt one is refused instead of silently dropped. */
export const websiteEnquirySchema=z.object({
 eventId:z.string().min(1).max(128),
 type:z.literal('form.submitted'),
 subject:optional(300),
 occurredAt:z.iso.datetime(),
 email:optional(1000),
 data:z.object({
  name:optional(300),phone:optional(100),
  message:optional(20000),
  page:optional(2000),revision:z.union([z.string().max(200),z.number()]).nullish(),
  source:optional(500),medium:optional(500),campaign:optional(500),
  // Both parts are the evidence. With one missing, or with words Orbit does not know, the enquiry is kept and permits nothing.
  consent:z.object({text:z.string().max(4000).refine(value=>value.trim()!=='','Give the words the person agreed to.').nullish(),at:z.iso.datetime().nullish()}).strict().nullish(),
 }).strict().default({}),
}).strict();
/** The address rule Orbit's contacts, drafts and sends share. */
export const usableEmail=(value:string|null|undefined)=>z.string().trim().max(254).pipe(z.email()).safeParse(value).data;
export type WebsiteEnquiry=z.infer<typeof websiteEnquirySchema>;

/** The sending tool asks by its own ids. */
export const enquiryOutcomesSchema=z.object({eventIds:z.array(z.string().min(1).max(128)).max(50)}).strict();
const refusal=(what:string,problems:string[])=>new IngestionError(400,`Invalid ${what}. ${problems.slice(0,5).join(' ')}`);
const problems=(error:z.ZodError)=>error.issues.map(issue=>`${issue.path.join('.')||'body'}: ${issue.message}`);

export function parseWebsiteEnquiry(value:unknown):WebsiteEnquiry{
 const parsed=websiteEnquirySchema.safeParse(value);if(!parsed.success)throw refusal('website enquiry',problems(parsed.error));
 const {occurredAt,data}=parsed.data,limit=Date.now()+300000;
 const future=Object.entries({occurredAt,'data.consent.at':data.consent?.at}).filter(([,at])=>at&&Date.parse(at)>limit);
 if(future.length)throw refusal('website enquiry',future.map(([field])=>`${field}: This time is in the future.`));
 return parsed.data;
}
export function parseEnquiryIds(value:unknown):string[]{
 const parsed=enquiryOutcomesSchema.safeParse(value);if(!parsed.success)throw refusal('outcomes request',problems(parsed.error));
 return parsed.data.eventIds;
}

/** The operator who marked the source works its enquiries; one who has left falls back to the setup owner. */
async function sourceOwner(db:D1Database,source:string){
 const owner=await db.prepare(`SELECT o.id FROM operators o WHERE o.status='active' AND (o.setup_owner=1
  OR o.id=(SELECT json_extract(cursor,'$.ownerId') FROM signal_sources WHERE id=? AND json_valid(cursor))) ORDER BY o.setup_owner LIMIT 1`).bind(source).first<string>('id');
 if(!owner)throw new IngestionError(503,'No active operator can receive this enquiry.');
 return owner;
}

/** One enquiry becomes evidence, a contact and an open deal in one commit, by the same rules as Orbit's own form.
 * An enquiry that cannot name one contact is held in review, never lost and never guessed. */
export async function prepareWebsiteEnquiry(db:D1Database,source:string,enquiry:WebsiteEnquiry,hash:string,raw:string){
 const repository=new IngestionRepository(db),id=createId(),at=new Date().toISOString(),email=usableEmail(enquiry.email);
 // A sender's clock may run slightly ahead; evidence never happens after it was received.
 const occurredAt=new Date(Math.min(Date.parse(enquiry.occurredAt),Date.parse(at))).toISOString();
 const event:SignalEvent={eventId:enquiry.eventId,type:enquiry.type,subject:enquiry.subject?.trim()||'Website enquiry',occurredAt,...(email?{email}:{})};
 const evidence=[
  db.prepare("INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,'form.submitted',?,?,?,?,'observed',?,?,?)").bind(id,source,enquiry.eventId,event.subject,occurredAt,at,hash,websiteEnquiryBasis,at,raw),
  db.prepare('UPDATE signal_sources SET last_accepted_at=?,updated_at=? WHERE id=?').bind(at,at,source),
  // The change feed names the enquiry itself; reading it applies the caller's own scopes.
  db.prepare("INSERT INTO agent_door_events(id,uri,event) VALUES(?1,?2,json_object('id',?1,'type','enquiry.received','uri',?2,'at',?3,'actor',json('{\"kind\":\"business\"}')))").bind(`${id}:enquiry`,`orbit://signals/${id}`,at),
 ];
 const held=(reason:string)=>({id,linked:false,held:reason,statements:[...evidence,db.prepare('INSERT INTO unlinked_signals(signal_id,reason) VALUES(?,?)').bind(id,reason)]});
 if(!email)return held(enquiry.email?.trim()?'Website enquiry: Orbit cannot send email to its address':'Website enquiry: it came without an email address');
 const key=contactEmailKey(email);
 const matches=(await db.prepare("SELECT id,company_id FROM contacts WHERE email_key=?1 UNION SELECT c.id,c.company_id FROM record_aliases a JOIN contacts c ON c.id=a.survivor_id WHERE a.record_type='contact' AND a.identity_key=?1").bind(key).all<{id:string;company_id:string|null}>()).results;
 if(matches.length>1)return held('Website enquiry: more than one contact matches this address');
 const existing=matches[0],owner=await sourceOwner(db,source),allows=websiteConsent(enquiry.data.consent);
 try{
  // A line that allows a reply or marketing makes a new person contactable. RecordsRepository still keeps a suppressed or erased address do-not-contact.
  const saved=existing?null:await new RecordsRepository(db).prepareSave('contact',{name:enquiry.data.name?.trim()||null,email,phone:enquiry.data.phone?.trim()||null,
   contactability:allows.reply||allows.marketing?'contactable':'do_not_contact'},owner,undefined,{ordinaryEdit:true});
  const contactId=existing?.id??saved!.id,statements=[...(saved?.statements??[])];
  // An earlier withdrawal stands until a person lifts it; a new enquiry does not.
  if(allows.marketing&&(!existing||(await consents(db,contactId)).get(contactId)?.state!=='withdrawn'))statements.push(consentStatement(db,null,contactId,'Website enquiry',allows.marketing));
  if(existing)await reconcileLegacyOwnership(db);
  const assignment=await formAssignment(db,{assignment:{mode:'fixed',operatorIds:[owner]}},source,contactId,Boolean(existing),at);
  statements.push(...assignment.statements,...formAssignmentTimeline(db,contactId,enquiry.eventId,assignment.ownerId,assignment.changed?'Owner of this website source':assignment.reason,source,at));
  const openDeals="SELECT o.id FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id WHERE oc.contact_id=? AND o.lifecycle='open' ORDER BY o.id";
  const open=existing?(await db.prepare(openDeals).bind(contactId).all<{id:string}>()).results.map(row=>row.id):[];
  if(existing)statements.push(db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'website_enquiry_deals',NULL WHERE (SELECT json_group_array(id) FROM(${openDeals}))<>?`).bind(contactId,JSON.stringify(open)));
  const deal=await formOpportunity(db,{},{},{newContact:!open.length,contactId,companyId:existing?.company_id??null,ownerId:assignment.ownerId,email,name:enquiry.data.name?.trim(),at});
  const basis='Website enquiry exact email',targets:SignalTarget[]=[{type:'contact',id:contactId,basis},
   ...open.map(id=>({type:'opportunity' as const,id,basis})),...(deal.id?[{type:'opportunity' as const,id:deal.id,basis:'Created from this enquiry'}]:[])];
  statements.push(...deal.statements,...suppressionContextFence(db,await suppressionHashes(db,email)),
   ...linkTargetFence(db,event,[targets[0]!],false),...evidence,
   ...await repository.linkStatements(id,event,targets,source,at,'source',source,{text:enquiry.data.message,page:enquiry.data.page,campaign:enquiry.data.campaign??null}),
   ...formSubmissionNotice(db,id,assignment.ownerId,deal.id??open[0]??null,at));
  // As with Orbit's own form, the owner's enquiry notice replaces a second notice about the same deal.
  if(assignment.ownerId){
   statements.unshift(db.prepare("INSERT INTO runtime_controls(name,value) VALUES('form_submission',?)").bind(assignment.ownerId));
   statements.push(db.prepare("DELETE FROM runtime_controls WHERE name='form_submission'"));
  }
  return {id,linked:true,held:null,statements};
 }catch(error){
  // Company rules such as a required deal field need a person; the enquiry itself is already real.
  if(error instanceof RecordError)return held(`Website enquiry: ${error.message}`);
  throw error;
 }
}
