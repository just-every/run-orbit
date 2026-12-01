import {reconcileLegacyOwnership} from '../ownership/legacy';
import {IngestionRepository} from '../ingestion/repository';
import type {SignalTarget} from '../ingestion/linking-repository';
import {RecordsRepository} from '../records/repository';
import {suppressionContextFence,suppressionHashes} from '../records/suppression';
import {linkTargetFence} from '../ingestion/linking-fence';
import {createId} from '../../shared/ids';
import {RecordError} from '../records/shared';
import type {FormDefinition,FormIntake} from './definition';
import {mappedFormValues} from './mappings';
import {submittedFormValues} from './field-values';
import {existingFieldIntake,formFieldProposals,recordSnapshotFence} from './field-intake';
import {formCompany} from './company-intake';
import {formOpportunity} from './opportunity-intake';
import {deferCompanyContactOwner} from '../ownership/company-rules';
import {formAssignment,formAssignmentTimeline,formSubmissionNotice} from './assignment';
import {contactBasis} from './contact-basis';
export async function nativeCapture(db:D1Database,input:{form:FormDefinition;intake:FormIntake;formId:string;ownerId:string;operationId:string;artifactHash:string;publishedHtml:string;payloadHash:string;consentOccurredAt?:string}){
 const {form,intake}=input,submitted=submittedFormValues(form,intake.values,intake.consent);
 const values=mappedFormValues(form.fields,submitted),email=String(values.contact.email??'');if(!email)throw new RecordError(400,'Enter a valid email address.');
 const matches=(await db.prepare("SELECT * FROM contacts WHERE email_key=? UNION SELECT c.* FROM record_aliases a JOIN contacts c ON c.id=a.survivor_id WHERE a.record_type='contact' AND a.identity_key=?").bind(email,email).all<Record<string,any>>()).results;
 if(matches.length>1)throw new RecordError(409,'This identity needs operator review before capture.');
 const at=new Date().toISOString(),basis=contactBasis(form,intake.consent,intake.revision,input.artifactHash,input.consentOccurredAt??at,input.publishedHtml),existing=matches[0],statements:D1PreparedStatement[]=[],company=await formCompany(db,form,values.company,email,input.ownerId,at);
 statements.push(...company.statements);
 const contactValues={...values.contact,contactability:basis?.accepted?'contactable':'do_not_contact',...(company.id&&!company.created?{company_id:company.id}:{})},saved=existing?null:await new RecordsRepository(db).prepareSave('contact',contactValues,input.ownerId,undefined,{ordinaryEdit:true});
 const contactId=existing?.id??saved!.id,submissionId=createId(),signalId=createId(),source=`form:${input.formId}`,event={eventId:submissionId,type:'form.submitted',subject:form.title,occurredAt:at,email,record:{type:'contact' as const,id:contactId}};
 const proposals=[...company.proposals];
 if(saved){statements.push(...saved.statements);if(company.id&&company.created)statements.push(db.prepare('UPDATE contacts SET company_id=?,updated_at=? WHERE id=?').bind(company.id,at,contactId));}
 else{const fields=await existingFieldIntake(db,'contact',existing,values.contact,at);statements.push(recordSnapshotFence(db,'contact',existing),...fields.statements);proposals.push(...fields.proposals);
  if(company.id&&!existing.company_id)statements.push(db.prepare('UPDATE contacts SET company_id=?,updated_at=? WHERE id=? AND company_id IS NULL').bind(company.id,at,contactId));
 }
 if(existing)await reconcileLegacyOwnership(db);
 const assignment=await formAssignment(db,form,input.formId,contactId,Boolean(existing),at),companyRule=(existing?.company_id||company.id)?deferCompanyContactOwner(db,contactId,!existing?.company_id&&Boolean(company.id)):null;
 if(companyRule)statements.unshift(companyRule.begin);
 statements.push(...assignment.statements,...formAssignmentTimeline(db,contactId,submissionId,assignment.ownerId,assignment.reason,source,at),...(companyRule?.finish??[]));
 const contactTarget:SignalTarget={type:'contact',id:contactId,basis:'Published form exact email'};
 const targets=[contactTarget];
 const returning=Boolean(form.createReturningOpportunity);
 if(existing){
  const linkedDeals=`SELECT o.id FROM opportunities o JOIN opportunity_contacts link ON link.opportunity_id=o.id
   WHERE link.contact_id=? AND (?=0 OR o.lifecycle='open') ORDER BY o.id`;
  const bindings=[contactId,Number(returning)] as const;
  const linked=await db.prepare(linkedDeals).bind(...bindings).all<{id:string}>();
  for(const {id} of linked.results)targets.push({type:'opportunity',id,basis:contactTarget.basis});
  statements.push(db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'form_opportunity_fence',NULL
   WHERE (SELECT json_group_array(id) FROM (${linkedDeals}))<>?`).bind(...bindings,JSON.stringify(linked.results.map(({id})=>id))));
 }
 const createDeal=existing?returning&&targets.length===1:form.createOpportunity!==false;
 const companyId=existing?.company_id??company.id;
 const opportunity=createDeal?await formOpportunity(db,form,values.opportunity,{contactId,companyId,ownerId:assignment.ownerId,email,name:submitted.name,at}):null;
 const opportunityId=opportunity?.id;
 if(opportunity)statements.push(...opportunity.statements);
 statements.push(...suppressionContextFence(db,await suppressionHashes(db,email)),...linkTargetFence(db,{...event,record:undefined} as any,[contactTarget],false));
 if(company.id&&!existing?.company_id)targets.push({type:'company',id:company.id,basis:'Exact submitted company domain'});
 if(returning&&existing?.company_id)targets.push({type:'company',id:existing.company_id,basis:'Primary company of the matched contact'});
 if(opportunityId)targets.push({type:'opportunity',id:opportunityId,basis:'Created from this enquiry'});
 statements.push(db.prepare("INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,'form.submitted',?,?,?,?,'observed','Published form exact email',?,?)").bind(signalId,source,submissionId,form.title,at,at,input.payloadHash,at,JSON.stringify({formId:input.formId,operationId:input.operationId,values:submitted,contactBasis:basis})),db.prepare('UPDATE signal_sources SET last_accepted_at=?,updated_at=? WHERE id=?').bind(at,at,source),...await new IngestionRepository(db).linkStatements(signalId,event,targets,source,at,'source',source,{text:submitted.message??''}),...await formFieldProposals(db,source,signalId,submissionId,input.formId,submitted,proposals,at),db.prepare('INSERT INTO marketing_form_submissions VALUES(?,?,?,?,?,?,?,?,?,?)').bind(submissionId,input.formId,input.operationId,intake.idempotencyKey,input.payloadHash,contactId,signalId,JSON.stringify(submitted),Number(Boolean(proposals.length||existing)),at),...formSubmissionNotice(db,submissionId,assignment.ownerId,opportunityId??targets.find(target=>target.type==='opportunity')?.id??null,at));
 // The submission trigger journals its contact. A newly created deal has its own
 // event identity, in the same transaction, so deal workflows see it exactly once.
 if(opportunityId)statements.push(db.prepare("INSERT INTO workflow_events(id,kind,record_type,record_id,occurred_at,evidence) VALUES(?,'form_submitted','opportunity',?,?,'Deal created by form submission')").bind(`${submissionId}:opportunity`,opportunityId,at));
 if(form.consentWording&&intake.consent)statements.push(db.prepare('INSERT INTO consent_events VALUES(?,?,?,?,?,?,?)').bind(createId(),submissionId,contactId,form.consentWording,intake.revision,input.artifactHash,input.consentOccurredAt??at));
 // Only the submission notice recipient's NOW event is redundant. Keep this
 // recipient marker in the atomic batch; unassigned queues retain normal notices.
 if(assignment.ownerId){
  statements.unshift(db.prepare("INSERT INTO runtime_controls(name,value) VALUES('form_submission',?)").bind(assignment.ownerId));
  statements.push(db.prepare("DELETE FROM runtime_controls WHERE name='form_submission'"));
 }
 return{statements,created:!existing,result:{submissionId,contactId,signalId,reviewRequired:Boolean(proposals.length||existing),...(opportunityId?{opportunityId}:{})}};
}
