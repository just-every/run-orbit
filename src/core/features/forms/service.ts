import {intakePrivacy,textMailboxes} from '../records/intake-privacy';
import {submittedFormValues} from './field-values';
import {mappedFormValues} from './mappings';
import {operatorListingPredicate} from '../identity/operator-listing';
import {FormAbuse,type FormAbuseOptions} from './abuse';
import {admittedFormOrigin,formOriginFence} from './admission';
import {validateFormAssignment} from './assignment';
import {stagePolicy} from '../pipelines/stage-policy';
import {previousRefusal,recordRefusal,refusalResult} from './abuse-store';
import {RecordError} from '../records/shared';
import {formSchema,hiddenValues,submissionTags,landingSchema,intakeSchema,type FormDefinition,type FormIntake,type PublicationApproval,type CompileInput} from './definition';
import {captureTerms,currentAuthority,hasCapacity,newAuthority,publicFormSql} from './capture-authority';
import {publicationApprovalStatements,captureStatus} from './publication-approval';
import {publicationUnavailableReason} from './publication-availability';
import {compileLanding} from '../publication/fixed-compiler';
import {cohortSnapshot,enquiryCohort,type EvidenceRow,type CohortWindow} from './enquiry-cohort';
import {enquiryEvidenceSql} from './enquiry-evidence';
import {nativeCapture} from './native-capture';
import {AccessService} from '../access/service';
import {isFullOperator,fullOperatorFence} from '../access/identity-class';
import {ScopedMutations,sha256} from '../access/mutations';
import {AccessError,check,deny} from '../access/errors';
import {domainEventStatements} from '../effects/event-statements';
import type {ActorContext,SqlStatement} from '../../shared/expansion-contracts';
export {formSchema,type FormDefinition} from './definition';
interface Entity{id:string;kind:string;revision:number;body_json:string;content_hash:string;created_by:string;updated_at:string}
export interface Publication{id:string;slug:string;form_id:string;form_revision:number;artifact_id:string;artifact_hash:string;authority_id:string;state:string;approved_by:string|null;receipt_json:string|null}
/** Exact reviewed D1 content is the only publication provider in the folded edition. */
export class FormService extends ScopedMutations{
 constructor(db:D1Database,access=new AccessService(db)){super(db,access,domainEventStatements);}
 private async custodian(c:ActorContext,action='content.write'){await this.access.authorize(c,action,{...c,type:'form',id:'*'},[]);if(c.principal.kind!=='operator'||!await isFullOperator(this.db,c.principal.operatorId))deny('Form access requires an active full operator or their scoped delegation.');this.access.addDependencyFences(c,fullOperatorFence(c),'publication-owner');return c.principal.operatorId;}
 async save(c:ActorContext,input:{id?:string;revision?:number;form:unknown;landing:unknown}){
  const owner=await this.custodian(c),form=formSchema.parse(input.form),landing=landingSchema.parse(input.landing);await validateFormAssignment(this.db,form);if(form.opportunity){const policy=await stagePolicy(this.db,form.opportunity.stageId);check(!form.opportunity.pipelineId||form.opportunity.pipelineId===policy.pipeline_id,'Choose a stage in the selected pipeline.');}const id=input.id??crypto.randomUUID(),before=input.id?await this.entity(input.id,'form'):null;
  check(!before||before.revision===input.revision,'Form changed; reload before saving.');const revision=(before?.revision??0)+1,body=JSON.stringify({form,landing}),hash=await sha256(body),now=new Date().toISOString(),guard=crypto.randomUUID();
  const statements:SqlStatement[]=[{sql:'INSERT INTO access_write_guards VALUES(?,CASE WHEN COALESCE((SELECT revision FROM content_entities WHERE id=?),0)=? THEN 1 ELSE 0 END)',bindings:[guard,id,revision-1]},{sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]},{sql:"INSERT INTO content_entities VALUES(?,'form',?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,body_json=excluded.body_json,content_hash=excluded.content_hash,updated_at=excluded.updated_at",bindings:[id,revision,body,hash,owner,now]},...this.event(c,'form.saved',{...c,type:'form',id},revision,{hash})];await this.commit(c,statements);return{id,revision,hash,form,landing};
 }
 async entity(id:string,kind:string){const row=await this.db.prepare('SELECT * FROM content_entities WHERE id=? AND kind=?').bind(id,kind).first<Entity>();if(!row)throw new AccessError('validation','Content not found.');return row;}
 async builderOptions(c:ActorContext){await this.custodian(c,'content.read');const [operators,stages]=await Promise.all([this.read(c,`SELECT id,display_name FROM operators WHERE status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id) AND ${operatorListingPredicate('operators')} ORDER BY display_name,id`),this.read(c,"SELECT s.id AS stage_id,s.name AS stage_name,p.id AS pipeline_id,p.name AS pipeline_name FROM pipeline_stages s JOIN pipeline_stage_rules r ON r.stage_id=s.id JOIN pipelines p ON p.id=r.pipeline_id ORDER BY p.is_default DESC,p.created_at,p.id,s.position")]);return {operators:operators.results,stages:stages.results};}
 async list(c:ActorContext){await this.custodian(c,'content.read');const rows=await this.read<Pick<Entity,'id'|'revision'|'body_json'|'content_hash'|'updated_at'>&{latest_publication_state:string|null}>(c,"SELECT f.id,f.revision,f.body_json,f.content_hash,f.updated_at,(SELECT p.state FROM publication_operations p JOIN content_entities a ON a.id=p.artifact_id WHERE p.form_id=f.id ORDER BY a.updated_at DESC,p.rowid DESC LIMIT 1) AS latest_publication_state FROM content_entities f WHERE f.kind='form' ORDER BY f.updated_at DESC");return rows.results;}
 async compile(c:ActorContext,input:CompileInput){
  const owner=await this.custodian(c),stored=await this.entity(input.formId,'form');check(stored.revision===input.revision&&stored.content_hash===input.reviewedHash,'Review the exact current form before compiling.');check(/^[a-z0-9][a-z0-9-]{0,79}$/.test(input.slug),'Choose a lowercase publication path.');const terms=captureTerms({maxRecords:input.maxRecords,expiresAt:input.expiresAt});
  const body=JSON.parse(stored.body_json),form=formSchema.parse(body.form),landing=landingSchema.parse(body.landing),operationId=crypto.randomUUID(),artifactId=crypto.randomUUID(),authorityId=crypto.randomUUID(),html=compileLanding({form,landing,slug:input.slug,revision:stored.revision,operationId}),hash=await sha256(html),now=new Date().toISOString(),guard=crypto.randomUUID();
  await this.commit(c,[{sql:'INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM content_entities WHERE id=? AND revision=? AND content_hash=?) THEN 1 ELSE 0 END)',bindings:[guard,stored.id,stored.revision,stored.content_hash]},{sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]},{sql:"INSERT INTO content_entities VALUES(?,'artifact',1,?,?,?,?)",bindings:[artifactId,JSON.stringify({html}),hash,owner,now]},newAuthority(authorityId,stored.id,stored.revision,owner,hash,terms),{sql:"INSERT INTO publication_operations VALUES(?,?,?,?,?,?,?,'compiled',NULL,NULL,NULL,NULL)",bindings:[operationId,input.slug,stored.id,stored.revision,artifactId,hash,authorityId]},...this.event(c,'publication.compiled',{...c,type:'publication',id:operationId},1,{artifactId,hash,formId:stored.id,formRevision:stored.revision})]);return{operationId,artifactId,authorityId,capture:{...terms,capturedRecords:0,exhausted:false},hash,html,formRevision:stored.revision,path:`/p/${input.slug}`,hidden:hiddenValues(form)};
 }
 async approve(c:ActorContext,id:string,reviewed:PublicationApproval){
  if(c.principal.kind!=='operator'||c.principal.agent)deny('Agents cannot mark a native approval.');
  const actor=await this.custodian(c),operation=await this.operation(id);await this.commit(c,[...(await publicationApprovalStatements(this.db,operation,actor,reviewed)).statements,...this.event(c,'publication.approved',{...c,type:'publication',id},1,reviewed)]);return this.operation(id);}
 async operation(id:string){const row=await this.db.prepare('SELECT * FROM publication_operations WHERE id=?').bind(id).first<Publication>();if(!row)throw new AccessError('validation','Publication not found.');return row;}
 async publish(c:ActorContext,id:string,decision?:{state:string;authorityId:string;reviewed:PublicationApproval;delegation:string}){
  const actor=await this.custodian(c),operation=await this.operation(id);
  if(c.principal.kind==='operator'&&c.principal.agent&&!decision)deny();
  const prepared:SqlStatement[]=[];
  let authorityId=operation.authority_id;
  if(decision){
   check(c.principal.kind==='operator'&&c.principal.agent,'A signed publication decision is required.');
   check(decision.state===operation.state&&decision.authorityId===authorityId,'The publication changed. Inspect it again.');
   const plan=await publicationApprovalStatements(this.db,operation,actor,decision.reviewed,
    {delegation:decision.delegation,approvedBy:c.agentApprovers?.[0]?.id??null});
   authorityId=plan.authorityId;
   prepared.push(...plan.statements,...this.event(c,'publication.authorized',{...c,type:'publication',id},1,
    {...decision.reviewed,authorityId,approvers:c.agentApprovers}));
  }else{
   if(operation.state==='published'){
    await this.publicDocument(operation.slug);
    check((await this.publicState(operation.slug)).id===operation.id,'The publication changed; reopen its latest version.');
    await this.read(c,'SELECT 1');return operation;
   }
   check(operation.state==='approved','Approve the compiled artifact before publication.');
   await this.artifactHtml(operation);
  }
  const at=new Date().toISOString(),receipt={provider:'orbit-d1',operationId:id,artifactHash:operation.artifact_hash,
   formRevision:operation.form_revision,path:`/p/${operation.slug}`,publishedAt:at},guard=crypto.randomUUID();
  // A delayed decision must never displace another page or reset a newer authorization.
  await this.commit(c,[...prepared,{
   sql:`INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM publication_operations p
    JOIN content_entities f ON f.id=p.form_id JOIN access_form_authorities a ON a.id=p.authority_id
    WHERE p.id=? AND p.state='approved' AND a.id=? AND f.revision=p.form_revision AND ${currentAuthority} AND ${hasCapacity}
    ${decision?`AND NOT EXISTS(SELECT 1 FROM publication_targets t WHERE t.slug=p.slug AND t.operation_id<>p.id)
    AND NOT EXISTS(SELECT 1 FROM signal_sources s WHERE s.id='form:'||p.form_id AND (s.removed_at IS NOT NULL OR s.type<>'fixed_form'))
    ${decision.state==='published'?`AND EXISTS(SELECT 1 FROM publication_targets t WHERE t.slug=p.slug AND t.operation_id=p.id)
    AND EXISTS(SELECT 1 FROM signal_sources s WHERE s.id='form:'||p.form_id AND s.enabled=1)`:''}`:''})
    THEN 1 ELSE 0 END)`,bindings:[guard,id,authorityId]},
   {sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]},
   {sql:"UPDATE publication_operations SET state='published',published_at=?,receipt_json=? WHERE id=?",bindings:[at,JSON.stringify(receipt),id]},
   {sql:'INSERT INTO publication_targets VALUES(?,?,1) ON CONFLICT(slug) DO UPDATE SET operation_id=excluded.operation_id,revision=revision+1',bindings:[operation.slug,id]},
   {sql:"INSERT INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,?,'fixed_form',1,?,?) ON CONFLICT(id) DO UPDATE SET enabled=1",bindings:[`form:${operation.form_id}`,'Published contact form',at,at]},
   ...this.event(c,'publication.published',{...c,type:'publication',id},1,receipt)]);
  return decision?{...operation,authority_id:authorityId,state:'published',receipt_json:JSON.stringify(receipt)}:this.operation(id);
 }
 /** Whoever asked through the page keeps their one answer, unless whoever takes it down stops answers too. */
 async withdraw(c:ActorContext,id:string,{expectedAuthority,stopAnswers=false}:{expectedAuthority?:string;stopAnswers?:boolean}={}){
  await this.custodian(c);const operation=await this.operation(id),guard=crypto.randomUUID();
  check(expectedAuthority===undefined||expectedAuthority===operation.authority_id,'The publication changed. Inspect it again.');
  await this.commit(c,[
   {sql:'INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM publication_operations WHERE id=? AND authority_id=? AND state=?) THEN 1 ELSE 0 END)',bindings:[guard,id,operation.authority_id,operation.state]},
   {sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]},
   {sql:"UPDATE publication_operations SET state='withdrawn' WHERE id=?",bindings:[id]},{sql:'DELETE FROM publication_targets WHERE operation_id=?',bindings:[id]},{sql:"UPDATE signal_sources SET enabled=0 WHERE id=? AND NOT EXISTS(SELECT 1 FROM publication_targets t JOIN publication_operations p ON p.id=t.operation_id WHERE p.form_id=? AND p.state='published')",bindings:[`form:${operation.form_id}`,operation.form_id]},{sql:'UPDATE access_form_authorities SET revoked_at=? WHERE id=?',bindings:[new Date().toISOString(),operation.authority_id]},...this.event(c,'publication.withdrawn',{...c,type:'publication',id},1,{stopAnswers})]);return{id,state:'withdrawn',...(stopAnswers?{stopAnswers}:{})};}
 async publications(c:ActorContext,formId:string){await this.custodian(c,'content.read');return(await this.read(c,'SELECT p.id,p.state,p.slug,p.form_revision,p.artifact_hash,p.receipt_json FROM publication_operations p JOIN content_entities a ON a.id=p.artifact_id WHERE p.form_id=? ORDER BY a.updated_at DESC,p.rowid DESC',[formId])).results;}
 async reviewPublication(c:ActorContext,id:string){await this.custodian(c,'content.read');const operation=await this.operation(id),artifact=await this.entity(operation.artifact_id,'artifact'),html=JSON.parse(artifact.body_json).html,{requiresAuthorization,capture}=await captureStatus(this.db,operation);check(typeof html==='string'&&await sha256(html)===operation.artifact_hash,'Artifact bytes changed.');const stored=await this.entity(operation.form_id,'form'),unavailableReason=await publicationUnavailableReason(operation,stored.revision,requiresAuthorization,()=>this.publicState(operation.slug));await this.read(c,'SELECT 1');return{unavailableReason,capture,authorityId:operation.authority_id,formId:operation.form_id,operationId:operation.id,artifactId:operation.artifact_id,hash:operation.artifact_hash,html,formRevision:operation.form_revision,path:`/p/${operation.slug}`,state:operation.state,receipt:operation.receipt_json,requiresAuthorization,...(stored.revision===operation.form_revision?{hidden:hiddenValues(formSchema.parse(JSON.parse(stored.body_json).form))}:{})};}
 async publicState(slug:string){const operation=await this.db.prepare(`SELECT p.* ${publicFormSql} AND t.slug=?`).bind(slug).first<Publication>();if(!operation)throw new AccessError('permission','This form is not currently published.');return operation;}
 private async artifactHtml(operation:Publication){const artifact=await this.entity(operation.artifact_id,'artifact'),html=JSON.parse(artifact.body_json).html;if(typeof html!=='string'||await sha256(html)!==operation.artifact_hash)throw new AccessError('conflict','Published artifact verification failed.');return html as string;}
 async publicDocument(slug:string){const operation=await this.publicState(slug),html=await this.artifactHtml(operation);check((await this.publicState(slug)).id===operation.id,'The publication changed; reload this page.');return html;}
 private async submission(slug:string,raw:unknown){
  const intake=intakeSchema.parse(raw),operation=await this.publicState(slug),stored=await this.entity(operation.form_id,'form'),form=formSchema.parse(JSON.parse(stored.body_json).form);
  // Preserve the pre-protection semantic representation and its property order.
  const payloadHash=await sha256(JSON.stringify({revision:intake.revision,operationId:intake.operationId,idempotencyKey:intake.idempotencyKey,values:intake.values,...(intake.consent===undefined?{}:{consent:intake.consent})}));return {intake,operation,stored,form,payloadHash};
 }
 private async replay(slug:string,stored:Entity,intake:FormIntake,payloadHash:string){
  const previous=await this.db.prepare('SELECT id,payload_hash,review_required FROM marketing_form_submissions WHERE form_id=? AND idempotency_key=?').bind(stored.id,intake.idempotencyKey).first<{id:string;payload_hash:string;review_required:number}>();if(previous){if(previous.payload_hash!==payloadHash)throw new AccessError('conflict','This submission key was already used with different contents.');await this.publicState(slug);return{submissionId:previous.id,reviewRequired:Boolean(previous.review_required),replayed:true};}
  const refused=await previousRefusal(this.db,stored.id,intake.idempotencyKey,payloadHash);if(refused)return refusalResult(refused);return null;
 }
 /** Browser admission owns transport, rate controls and external verification. */
 async submitPublic(slug:string,raw:unknown,options:FormAbuseOptions,request:Request){
  const admission=await admittedFormOrigin(this.db,request);const {intake,operation,stored,form,payloadHash}=await this.submission(slug,raw);if(intake.operationId!==operation.id||intake.revision!==operation.form_revision){await this.refuse(slug,'publication',options,request);throw new AccessError('validation','The published form changed; reload before submitting.');}const replay=await this.replay(slug,stored,intake,payloadHash);if(replay)return replay;
  const abuse=new FormAbuse(this.db,options),{limited,flood}=await abuse.counters(stored.id,request);if(flood)throw new RecordError(429,'Too many submissions from this network. Try again in a minute.');const reason=limited?'rate_limit':await abuse.reason(intake,operation.id,form.turnstileSiteKey,admission.hostname);
  const privacy=await intakePrivacy(this.db);
  const omitValues=(await privacy.matches([intake.values.email??'',...Object.values(intake.values).flatMap(textMailboxes)])).size>0;
  const guards=[privacy.fence,...admission.external?formOriginFence(this.db,admission.origin):[]];
  const refuse=async(why:string)=>refusalResult(await recordRefusal(this.db,operation,why,intake,payloadHash,{omitValues,guards}));
  if(reason)return refuse(reason);
  try{
   if(omitValues){
    // Validate the same published fields and authority, but keep only an
    // anonymous receipt. No spam payload, assignment, quota or enquiry.
    mappedFormValues(form.fields,submittedFormValues(form,intake.values,intake.consent));
    const current=this.db.prepare(`INSERT INTO access_write_guards SELECT 'form_omission',0
     WHERE NOT EXISTS(SELECT 1 ${publicFormSql} AND t.slug=? AND p.id=? AND ${hasCapacity})`).bind(slug,operation.id);
    const row=await recordRefusal(this.db,operation,'erasure',intake,payloadHash,{omitValues,guards:[...guards,current]});
    return 'fresh' in row?{submissionId:row.id,replayed:false}:refusalResult(row);
   }
   return await this.capture(slug,operation,stored,form,intake,payloadHash,guards);
  }catch(error){
   if(error instanceof RecordError)return refuse('invalid_fields');
   if(/CHECK constraint failed/.test(String(error)))return refuse('capture_authority');
   throw error;
  }
 }
 async preflight(slug:string,_options:FormAbuseOptions,request:Request){await admittedFormOrigin(this.db,request);await this.publicState(slug);}
 async challenge(slug:string,key:string,options:FormAbuseOptions,request?:Request){const operation=await this.publicState(slug);if(request)await admittedFormOrigin(this.db,request);return {token:await new FormAbuse(this.db,options).challenge(operation.id,key)};}
 async refuse(slug:string,reason:string,options:FormAbuseOptions,request?:Request){const operation=await this.publicState(slug);const {flood}=await new FormAbuse(this.db,options).counters(operation.form_id,request);if(!flood)await recordRefusal(this.db,operation,reason);}
 private async capture(slug:string,operation:Publication,stored:Entity,form:FormDefinition,intake:FormIntake,payloadHash:string,extra:D1PreparedStatement[]=[],releaseId?:string,consentOccurredAt?:string){
  const refusalGuard=crypto.randomUUID();
  const authority=await this.db.prepare('SELECT custodian_id FROM access_form_authorities WHERE id=?').bind(operation.authority_id).first<{custodian_id:string}>();if(!authority)deny();const plan=await nativeCapture(this.db,{form,intake,formId:stored.id,ownerId:authority.custodian_id,operationId:operation.id,artifactHash:operation.artifact_hash,publishedHtml:await this.artifactHtml(operation),payloadHash,consentOccurredAt}),guard=crypto.randomUUID();
  // Bind the actual counter being incremented. A racing renewal must not charge the superseded grant.
  const fence=this.db.prepare(`INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 ${publicFormSql}
   AND t.slug=? AND p.id=? AND a.id=? AND p.artifact_hash=? AND f.revision=? AND f.content_hash=?
   AND (?=0 OR ${hasCapacity})) THEN 1 ELSE 0 END)`)
   .bind(guard,slug,operation.id,operation.authority_id,operation.artifact_hash,stored.revision,stored.content_hash,Number(plan.created));
  try{await this.db.batch([...extra,fence,...(releaseId?[]:[this.db.prepare('INSERT INTO access_write_guards VALUES(?,CASE WHEN NOT EXISTS(SELECT 1 FROM form_abuse_refusals WHERE form_id=? AND idempotency_key=?) THEN 1 ELSE 0 END)').bind(refusalGuard,stored.id,intake.idempotencyKey)]),...plan.statements,this.db.prepare('UPDATE access_form_authorities SET captured_records=captured_records+? WHERE id=?').bind(Number(plan.created),operation.authority_id),this.db.prepare('DELETE FROM access_write_guards WHERE id=?').bind(guard),this.db.prepare('DELETE FROM access_write_guards WHERE id=?').bind(refusalGuard),...(releaseId?[this.db.prepare("UPDATE form_spam SET state='released',receipt_json=? WHERE id=?").bind(JSON.stringify({submissionId:plan.result.submissionId,reviewRequired:plan.result.reviewRequired,replayed:false}),releaseId)]:[])]);}catch(error){const refused=releaseId?null:await previousRefusal(this.db,stored.id,intake.idempotencyKey,payloadHash);if(refused)return refusalResult(refused);const committed=await this.db.prepare('SELECT id,payload_hash,review_required FROM marketing_form_submissions WHERE form_id=? AND idempotency_key=?').bind(stored.id,intake.idempotencyKey).first<{id:string;payload_hash:string;review_required:number}>();if(!committed)throw error;if(committed.payload_hash!==payloadHash)throw new AccessError('conflict','This submission key was already used with different contents.');await this.publicState(slug);return{submissionId:committed.id,reviewRequired:Boolean(committed.review_required),replayed:true};}return{submissionId:plan.result.submissionId,reviewRequired:plan.result.reviewRequired,replayed:false};
 }
 async spam(c:ActorContext,formId:string){await this.custodian(c,'content.read');return(await this.read(c,"SELECT r.id,r.reason,COALESCE(s.state,'refused') AS state,r.created_at,COALESCE(s.values_json,'{}') AS values_json FROM form_abuse_refusals r LEFT JOIN form_spam s ON s.id=r.id WHERE r.form_id=? ORDER BY r.created_at DESC",[formId])).results;}
 async eraseSpam(c:ActorContext,formId:string,id:string){await this.custodian(c);await this.commit(c,[{sql:"UPDATE form_spam SET values_json='{}',intake_json='{}',state='erased',receipt_json=NULL WHERE id IN(SELECT id FROM form_abuse_refusals WHERE form_id=? AND id=?)",bindings:[formId,id]},...this.event(c,'form.spam_erased',{...c,type:'form',id:formId},1,{refusalId:id})]);return {erased:true};}
 async releaseSpam(c:ActorContext,formId:string,id:string){
  await this.custodian(c);const row=await this.db.prepare('SELECT r.operation_id,r.payload_hash,r.created_at AS consent_occurred_at,s.* FROM form_abuse_refusals r JOIN form_spam s ON s.id=r.id WHERE r.form_id=? AND r.id=?').bind(formId,id).first<{operation_id:string;payload_hash:string;consent_occurred_at:string;state:string;intake_json:string;receipt_json:string|null}>();check(row,'Spam submission not found.');
  if(row.state==='released'&&row.receipt_json){await this.read(c,'SELECT 1');return {...JSON.parse(row.receipt_json),replayed:true};}check(row.state==='pending','This payload has been erased.');
  const operation=await this.operation(row.operation_id);check((await this.publicState(operation.slug)).id===operation.id,'The publication changed; this submission cannot be released.');const stored=await this.entity(formId,'form'),form=formSchema.parse(JSON.parse(stored.body_json).form),intake=intakeSchema.parse(JSON.parse(row.intake_json)),guard=crypto.randomUUID();
  const privacy=await intakePrivacy(this.db);
  check(!(await privacy.matches([intake.values.email??'',...Object.values(intake.values).flatMap(textMailboxes)])).size,'This submission cannot be released after erasure.');
  const extra=[...this.access.fence(c),...this.event(c,'form.spam_released',{...c,type:'form',id:formId},1,{refusalId:id}),{sql:"INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM form_spam WHERE id=? AND state='pending' AND intake_json=?) THEN 1 ELSE 0 END)",bindings:[guard,id,row.intake_json]},{sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]}].map(s=>this.db.prepare(s.sql).bind(...s.bindings));
  const result=await this.capture(operation.slug,operation,stored,form,intake,row.payload_hash,[privacy.fence,...extra],id,row.consent_occurred_at);await this.read(c,'SELECT 1');return result;
 }
 async cohort(c:ActorContext,formId:string,window:CohortWindow){
  await this.custodian(c,'content.read');
  await this.entity(formId,'form');
  const {results}=await this.read<EvidenceRow>(c,enquiryEvidenceSql,
   [c.tenantId,c.workspaceId,formId,window.from,window.to,window.asOf]);
  const snapshot=await cohortSnapshot(formId,window,results);
  return {snapshot,page:(limit:number,before?:string)=>enquiryCohort(formId,window,results,snapshot,limit,before)};
 }
 async submissions(c:ActorContext,formId:string,page?:{before?:string;limit:number}){
  await this.custodian(c,'content.read');
  // Older captures kept accepted checkbox wording in consent_events before signals included contactBasis.
  // An erased submission has no signal link, so its retained consent receipt is never shown.
  const rows=await this.read<{id:string;operation_id:string;contact_id:string|null;signal_id:string|null;created_at:string;review_required:number;signal_payload:string|null;consent_receipt:string|null;tag_values:string;tag_form:string|null}>(c,`
   SELECT ${page?'m.id,m.operation_id,m.contact_id,m.signal_id,m.created_at,m.review_required':'m.*'},
    json_extract(s.payload_json,'$.contactBasis') AS signal_payload,m.values_json AS tag_values,f.body_json AS tag_form,
    CASE WHEN s.id IS NOT NULL AND json_extract(s.payload_json,'$.contactBasis') IS NULL THEN (
     SELECT json_object('kind','marketing','wording',e.wording,'accepted',json('true'),
      'formRevision',e.form_revision,'artifactHash',e.artifact_hash,'occurredAt',e.occurred_at)
     FROM consent_events e WHERE e.submission_id=m.id AND e.contact_id=m.contact_id
     LIMIT 1
    ) END AS consent_receipt
   FROM marketing_form_submissions m LEFT JOIN signals s ON s.id=m.signal_id
   LEFT JOIN publication_operations p ON p.id=m.operation_id
   LEFT JOIN content_revisions f ON f.id=m.form_id AND f.revision=p.form_revision AND f.kind='form'
   WHERE m.form_id=? ${page?.before?'AND m.rowid<(SELECT rowid FROM marketing_form_submissions WHERE form_id=? AND id=?)':''}
   ORDER BY ${page?'m.rowid DESC LIMIT ?':'m.created_at DESC'}`,[formId,...(page?.before?[formId,page.before]:[]),...(page?[page.limit]:[])]);
  return rows.results.map(({signal_payload,consent_receipt,tag_values,tag_form,...submission})=>{
   const captured=signal_payload?JSON.parse(signal_payload):null;
   return {...submission,tags:tag_form?submissionTags(formSchema.parse(JSON.parse(tag_form).form),JSON.parse(tag_values)):null,contact_basis:captured??(consent_receipt?JSON.parse(consent_receipt):null)};
  });
 }
}
