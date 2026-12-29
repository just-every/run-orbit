import {publicFormSql} from '../forms/capture-authority';
import {externalSourceSql,externalSourceTypes,isNativeSource,signedSource,signedSourcePredicate,websiteEnquirySource} from './source-authority';
import { contactStopStatements } from '../records/suppression-effects';
import { weights } from '../workbench/policies';
import { createId } from '../../shared/ids';
import type { SourceSecurity } from '../../platform/source-security';
import { evaluationStatements } from '../workbench/evaluation-repository';
import { confidence, IngestionError, type SignalEvent } from './contracts';
import { resolveTarget, targetsFor, type SignalTarget } from './linking-repository';
import { mailboxStopStatements, stopsMailbox } from './stop-repository';
import { linkTargetFence } from './linking-fence';
import { attendanceCorrection, meetingAttention } from './attendance-correction';
import { reconcileBookingQueue } from '../meetings/queue';
import {isTestEvent,customerSignalSql} from '../signals/test-events';
import {stopReason} from '../outreach/stop-reason';
import {stopLinkedContactFollowUps} from '../outreach/contact-follow-up-stop';
import {formSchema,hiddenValues} from '../forms/definition';
import {prepareReplyLink,replyEventKey,replyNotificationStatements} from '../notifications/reply-events';
import {factOf} from './sales-facts';
import {prepareFact} from './sales-ingest';
import {inputMailboxes,intakePrivacy,textMailboxes} from '../records/intake-privacy';

interface SourceAuthority {secret_ciphertext:string|null}
interface PreparedIngest {id:string;linked:boolean;held?:string|null;statements:D1PreparedStatement[]}
export interface SourceKind {websiteEnquiries:boolean;ownerId:string}
const sourceType=(kind:SourceKind)=>kind.websiteEnquiries?websiteEnquirySource:signedSource;
const sourceOwner=(kind:SourceKind)=>kind.websiteEnquiries?JSON.stringify({ownerId:kind.ownerId}):null;
const contactFollowUpStop=(type:string)=>type==='email.replied'||type==='meeting.booked';
export class IngestionRepository {
  constructor(readonly db:D1Database){}
  async hasEvent(source:string,event:string){return Boolean(await this.existing(source,event));}
  async recipeContacts(){return (await this.db.prepare('SELECT id,name,email FROM contacts ORDER BY created_at DESC,rowid DESC LIMIT 100').all()).results;}
  async contact(id:string){return this.db.prepare('SELECT id FROM contacts WHERE id=?').bind(id).first();}
  /** Framed embeds forward only the query parameters each reviewed form declares. */
  async publishedForms(){return (await this.db.prepare(`SELECT p.slug,p.id AS operationId,p.form_revision AS revision,f.body_json
    ${publicFormSql}
    ORDER BY p.published_at DESC LIMIT 100`).all<{slug:string;operationId:string;revision:number;body_json:string}>()).results.map(({body_json,...form})=>({...form,parameters:hiddenValues(formSchema.parse(JSON.parse(body_json).form)).flatMap(item=>'parameter' in item?[item.parameter]:[])}));}
  async source(id:string){return this.db.prepare('SELECT id,name,type,enabled,secret_ciphertext,removed_at FROM signal_sources WHERE id=?').bind(id).first<{id:string;name:string;type:string;enabled:number;secret_ciphertext:string|null;removed_at:string|null}>();}
  async sources(){return (await this.db.prepare(`SELECT id,name,type,enabled,secret_ciphertext IS NOT NULL AS has_signing_secret,last_accepted_at,last_error,rejected_count,cursor,CASE WHEN type='${websiteEnquirySource}' AND json_valid(cursor) THEN json_extract(cursor,'$.ownerId') END AS owner_id FROM signal_sources WHERE removed_at IS NULL ORDER BY name`).all()).results;}
  async sellers(){return (await this.db.prepare("SELECT id,display_name AS name FROM operators WHERE status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id) ORDER BY setup_owner DESC,display_name").all<{id:string;name:string}>()).results;}
  /** Marking a source lets its enquiries permit an email, so only the installation owner does it, for an active seller. */
  async kind(websiteEnquiries:boolean,actor:string,ownerId=actor):Promise<SourceKind>{
    if(websiteEnquiries&&!await this.db.prepare("SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active'").bind(actor).first())throw new IngestionError(403,'Only the installation owner can mark a source as sending website enquiries.');
    if(websiteEnquiries&&!(await this.sellers()).some(seller=>seller.id===ownerId))throw new IngestionError(400,'Choose an active seller for new enquiries.');
    return {websiteEnquiries,ownerId};
  }
  /** Without `kind`, a new source sends events and an existing one keeps what the owner marked. */
  async configure(input:{id:string;name:string;secret:string;enabled:boolean;kind?:SourceKind},security:SourceSecurity){
    const source=await this.source(input.id);
    if(source?.removed_at)throw new IngestionError(404,'Source not found.');
    if(isNativeSource(input.id,source?.type))throw new IngestionError(403,'Capture and mail provider sources cannot accept signed events.');
    const now=new Date().toISOString();
    const result=await this.db.prepare(`INSERT INTO signal_sources(id,name,type,enabled,created_at,updated_at,secret_ciphertext,cursor) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ${input.kind?'type=excluded.type,cursor=excluded.cursor,':''}name=excluded.name,enabled=excluded.enabled,secret_ciphertext=excluded.secret_ciphertext,updated_at=excluded.updated_at WHERE removed_at IS NULL AND ${signedSourcePredicate}${input.kind?` AND ${externalSourceSql}`:''}`).bind(input.id,input.name,input.kind?sourceType(input.kind):signedSource,Number(input.enabled),now,now,await security.seal(input.secret),input.kind?sourceOwner(input.kind):null).run();
    if(result.meta.changes!==1)throw new IngestionError(403,'Capture and mail provider sources cannot accept signed events.');
  }
  async setEnabled(id:string,enabled:boolean,security?:SourceSecurity){return this.change(id,{enabled},security);}
  /** What the owner says this source sends. Unmarking it ends the authority of its past enquiries too. */
  async setKind(id:string,kind:SourceKind,security?:SourceSecurity){return this.change(id,{kind},security);}
  private async change(id:string,input:{enabled?:boolean;kind?:SourceKind},security?:SourceSecurity){
    const source=await this.source(id);if(isNativeSource(id,source?.type))throw new IngestionError(403,'Capture and mail provider sources cannot accept signed events.');if(!source||source.removed_at)throw new IngestionError(404,'Source not found.');
    if(source.secret_ciphertext&&!security)throw new IngestionError(503,'Source security is unavailable.');
    // A fresh encryption nonce revokes in-flight requests without changing the
    // tool's signing secret or adding local authority to portable record data.
    const ciphertext=source.secret_ciphertext?await security!.seal(await security!.open(source.secret_ciphertext)):null;
    const result=await this.db.prepare(`UPDATE signal_sources SET enabled=?,${input.kind?'type=?,cursor=?,':''}secret_ciphertext=?,updated_at=? WHERE id=? AND removed_at IS NULL AND secret_ciphertext IS ? AND ${signedSourcePredicate}${input.kind?` AND ${externalSourceSql}`:''}`).bind(input.enabled===undefined?source.enabled:Number(input.enabled),...(input.kind?[sourceType(input.kind),sourceOwner(input.kind)]:[]),ciphertext,new Date().toISOString(),id,source.secret_ciphertext).run();
    if(result.meta.changes!==1)throw new IngestionError(409,'Source changed. Reload before changing it.');
  }
  async remove(id:string){
    const source=await this.source(id);
    if(!source||source.removed_at)throw new IngestionError(404,'Source not found.');
    if(!(externalSourceTypes as readonly string[]).includes(source.type)||isNativeSource(id,source.type))throw new IngestionError(403,'Only connected external sources can be removed.');
    const at=new Date().toISOString();
    // Keep the source identity and recorded name for immutable customer evidence.
    const result=await this.db.prepare(`UPDATE signal_sources SET enabled=0,secret_ciphertext=NULL,removed_at=?,updated_at=? WHERE id=? AND ${externalSourceSql} AND removed_at IS NULL`).bind(at,at,id).run();
    if(result.meta.changes!==1)throw new IngestionError(409,'Source changed. Reload before removing it.');
  }
  async reject(source:string,eventId:string|null,reason:string,fences:D1PreparedStatement[]=[]){const now=new Date().toISOString();await this.db.batch([...fences,this.db.prepare('UPDATE signal_sources SET last_error=?,rejected_count=rejected_count+1,updated_at=? WHERE id=?').bind(reason,now,source),this.db.prepare('INSERT INTO source_event_errors(id,source_id,source_event_id,reason,created_at) VALUES(?,?,?,?,?)').bind(createId(),source,eventId,reason,now)]);}
  private sourceFence(source:string,authority:SourceAuthority){return this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'source_authority_fence',NULL WHERE NOT EXISTS(SELECT 1 FROM signal_sources WHERE id=? AND removed_at IS NULL AND enabled=1 AND secret_ciphertext=? AND ${signedSourcePredicate})`).bind(source,authority.secret_ciphertext);}
  private async assertAuthority(source:string,authority:SourceAuthority){
    try{await this.db.batch([this.sourceFence(source,authority)]);}catch{throw new IngestionError(403,'Source authority changed; use its current signing secret.');}
  }
  private async sourceChanged(source:string,authority:SourceAuthority){const current=await this.source(source);return !current?.enabled||Boolean(current.removed_at)||isNativeSource(source,current.type)||current.secret_ciphertext!==authority.secret_ciphertext;}
  async ingest(source:string,event:SignalEvent,hash:string,raw:string,authority?:SourceAuthority,prepare:()=>Promise<PreparedIngest>=()=>this.prepare(source,event,hash,raw)){
    const existing=await this.existing(source,event.eventId);
    if(existing){
      if(authority)await this.assertAuthority(source,authority);
      return this.replay(existing,hash);
    }
    const privacy=await intakePrivacy(this.db);
    if(privacy.marked&&(await privacy.matches([event.email??'',...textMailboxes(raw),...inputMailboxes(event)])).size){
      // Nothing of an erased person comes back. A stop still counts: it is kept as a proof that holds no address.
      const stop=isTestEvent(event)?[]:await mailboxStopStatements(this.db,event,new Date().toISOString(),true);
      if(authority||stop.length)await this.db.batch([...(authority?[this.sourceFence(source,authority)]:[]),...stop]);
      return {id:null,linked:false,erased:true};
    }
    const plan=await prepare();
    try{await this.db.batch([privacy.fence,...(authority?[this.sourceFence(source,authority)]:[]),...plan.statements]);}
    catch(error){
      if(authority&&await this.sourceChanged(source,authority))throw new IngestionError(403,'Source authority changed; use its current signing secret.');
      const raced=await this.existing(source,event.eventId);if(raced){if(authority)await this.assertAuthority(source,authority);return this.replay(raced,hash);}throw error;
    }
    return {id:plan.id,linked:plan.linked,...(plan.held?{held:plan.held}:{})};
  }
  async prepare(source:string,event:SignalEvent,hash:string,raw:string){
    const fact=isTestEvent(event)?null:factOf(event);
    if(fact)return prepareFact(this,source,event,fact,hash,raw);
    const test=isTestEvent(event),target=test?null:await resolveTarget(this.db,event),id=createId(),at=new Date().toISOString();
    const targets=target?await targetsFor(this.db,target):[],identityFences:D1PreparedStatement[]=[];
    // An explicit deal preserves the source's deal attribution. Its exact
    // mailbox can still stop this person's competing work on other deals.
    if(target?.type==='opportunity'&&event.email&&contactFollowUpStop(event.type)&&!isNativeSource(source)){
      const mailboxEvent={...event,record:undefined},contact=await resolveTarget(this.db,mailboxEvent);
      const association='SELECT 1 FROM opportunity_contacts WHERE opportunity_id=? AND contact_id=?';
      if(contact?.type==='contact'&&await this.db.prepare(association).bind(target.id,contact.id).first()){
        targets.push(contact);
        identityFences.push(...linkTargetFence(this.db,mailboxEvent,[contact],false),
          this.db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'follow_up_signal_contact',NULL WHERE NOT EXISTS(${association})`).bind(target.id,contact.id));
      }
    }
    const statements=[...identityFences,this.db.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,source,event.eventId,test?`${source}:test`:event.type,event.subject,event.occurredAt,at,hash,test?'inferred':confidence(event.type),test?'Source connection test':target?.basis??'Unlinked',at,raw),
      this.db.prepare('UPDATE signal_sources SET last_accepted_at=?,updated_at=? WHERE id=?').bind(at,at,source),
      ...(test?[]:await mailboxStopStatements(this.db,event,at)),
      ...(test||!event.corrects?[]:await attendanceCorrection(this.db,source,event,at)),
      ...await this.linkStatements(id,event,targets,source,at)];
    if(!target&&!test)statements.push(this.db.prepare('INSERT INTO unlinked_signals(signal_id,reason) VALUES(?,?)').bind(id,['page.viewed','chat.started','content.downloaded'].includes(event.type)&&!event.identityBasis?'Source visitor identity basis is missing':'No unique record match'));
    return {id,linked:Boolean(target),statements};
  }
  private async existing(source:string,eventId:string){return this.db.prepare('SELECT id,payload_hash FROM signals WHERE source_id=? AND source_event_id=?').bind(source,eventId).first<{id:string;payload_hash:string}>();}
  private replay(row:{id:string;payload_hash:string},hash:string){if(row.payload_hash!==hash)throw new IngestionError(409,'Source event identity already carries different payload.');return {id:row.id,replayed:true};}
  /** `evidence` adds what the timeline shows of a captured original (sender, date, quoted lines). */
  async linkStatements(id:string,event:SignalEvent,targets:SignalTarget[],actor:string,at:string,actorType:'source'|'operator'='source',sourceName=actor,evidence?:Record<string,unknown>){
    if(isTestEvent(event))return [];
    const statements=linkTargetFence(this.db,event,targets,actorType==='operator'),notificationEventKey=await replyEventKey(id,event);
    if(notificationEventKey)statements.push(prepareReplyLink(this.db,id,notificationEventKey));
    if(targets.length)statements.push(this.db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'signal.recorded',?,?,?,?,?,?)").bind(id,event.occurredAt,at,actorType,actor,sourceName,JSON.stringify({signalId:id,subject:event.subject,...evidence,...(notificationEventKey?{notificationEventKey}:{})})));
    const contacts=targets.filter(target=>target.type==='contact');
    const follows=contactFollowUpStop(event.type),mailboxStop=stopsMailbox(event)&&event.email===undefined;
    const contactLinks:D1PreparedStatement[]=[];
    for(const target of targets){
      const links=target.type==='contact'&&(follows||mailboxStop)?contactLinks:statements;
      links.push(this.db.prepare('INSERT INTO signal_links(signal_id,record_type,record_id,linking_basis,linked_at) VALUES(?,?,?,?,?)').bind(id,target.type,target.id,target.basis,at),this.db.prepare('INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,?,?)').bind(id,target.type,target.id));
      if(target.type==='opportunity'&&(weights[event.type]??0)!==0)statements.push(...evaluationStatements(this.db,target.id,actor,'New customer evidence',new Date(at),{signalType:event.type}));
    }
    // Preserve the specific stop after evaluation and before contact-link triggers run.
    if(follows)statements.push(...stopLinkedContactFollowUps(this.db,contacts.map(contact=>contact.id),at,stopReason(event.type)));
    if(mailboxStop)for(const contact of contacts)statements.push(...await contactStopStatements(this.db,contact.id,[],event.type==='email.unsubscribed'?'asked':undefined,{at}));
    statements.push(...contactLinks);
    if(event.type==='form.submitted')for(const target of targets.filter(t=>t.type==='opportunity'))statements.push(this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason=CASE WHEN queue_state='now' AND queue_reason IN ('Customer reply','Delivery problem') THEN queue_reason ELSE 'Form submitted' END,next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(at,target.id));
    for(const target of targets)if(target.type==='opportunity'){
      if(evidence?.lateCancellation!==true)statements.push(...meetingAttention(this.db,target.id,at,event));
      // The same change can arrive in the meeting ledger, from a signed
      // calendar, or when a seller joins a held call to this deal.
      if(event.type==='meeting.rescheduled'||event.type==='meeting.booked')
        statements.push(reconcileBookingQueue(this.db,target.id,id,at));
    }
    if(['email.replied','email.bounced'].includes(event.type))for(const target of targets.filter(t=>t.type==='opportunity'))statements.push(this.db.prepare("UPDATE opportunities SET queue_state='now',queue_reason=?,next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(event.type==='email.replied'?'Customer reply':'Delivery problem',at,target.id));
    if(notificationEventKey)statements.push(...replyNotificationStatements(this.db,id,notificationEventKey,targets.filter(t=>t.type==='opportunity').map(t=>t.id),at,contacts.map(t=>t.id)));
    return statements;
  }
  async unlinked(){return (await this.db.prepare(`SELECT s.id,s.source_id,ss.name AS source_name,s.type,s.subject,s.occurred_at,u.reason,json_extract(s.payload_json,'$.email') AS email,json_extract(s.payload_json,'$.domain') AS domain,json_extract(s.payload_json,'$.data.name') AS name FROM unlinked_signals u JOIN signals s ON s.id=u.signal_id LEFT JOIN signal_sources ss ON ss.id=s.source_id WHERE u.resolved_at IS NULL AND ${customerSignalSql()} ORDER BY s.received_at DESC LIMIT 100`).all()).results;}
  async link(id:string,target:SignalTarget,actor:string){
    const signal=await this.db.prepare('SELECT s.payload_json,s.source_event_id,s.type,s.subject,s.occurred_at FROM signals s JOIN unlinked_signals u ON u.signal_id=s.id WHERE s.id=? AND u.resolved_at IS NULL').bind(id).first<{payload_json:string;source_event_id:string;type:string;subject:string;occurred_at:string}>();if(!signal)throw new IngestionError(409,'Signal is already linked or missing.');
    // Vendor payloads retain their original bytes; canonical event identity and
    // meaning come from the verified signal columns when an operator links one.
    const event={...JSON.parse(signal.payload_json),eventId:signal.source_event_id,type:signal.type,subject:signal.subject,occurredAt:signal.occurred_at} as SignalEvent;
    if(isTestEvent(event))throw new IngestionError(409,'Source connection tests cannot become customer evidence.');
    // Visitor data lacking a basis must not become contact history through review either.
    if(['page.viewed','chat.started','content.downloaded'].includes(event.type)&&!event.identityBasis)throw new IngestionError(409,'A source-held visitor identity basis is required.');
    const resolved=await resolveTarget(this.db,{...event,record:{type:target.type,id:target.id}});if(!resolved)throw new IngestionError(404,'Record not found.');
    const at=new Date().toISOString();await this.db.batch([...await this.linkStatements(id,event,await targetsFor(this.db,{...resolved,basis:'Operator reviewed record link'}),actor,at,'operator','operator.review'),this.db.prepare('UPDATE unlinked_signals SET resolved_at=? WHERE signal_id=?').bind(at,id)]);
  }
}
