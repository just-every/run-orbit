import {inputMailboxes,intakePrivacy} from '../records/intake-privacy';
import {MailboxSendError} from '../outreach/mailbox/errors';
import {mailboxReview,sendMailboxes} from '../outreach/mailbox/binding';
import {openDraftFence} from '../obligations/repository';
import {draftMailDatabase,messageMailDatabase} from '../outreach/record-mail-storage';
import {RecordMailRepository} from '../outreach/record-mail-repository';
import {manualDraftCreateContent} from '../drafts/input';
import { followUpOutcomes } from '../outreach/follow-up-outcomes';
import { draftOptOut, markDraftOptOut } from '../outreach/opt-out';
import {senderTestRoutes} from './sender-test';
import {schedulerStatus} from '../outreach/scheduler';
import {deliveryOutcomesStatus,deliveryOutcomesTracked,type DeliveryOutcomeKeys} from '../outreach/delivery-outcomes';
import {onboardingState} from './onboarding';
import { confirmDraftReview } from '../outreach/review-repository';
import { markDraftSentByHand } from '../outreach/sent-by-hand';
import { discardDraft, discardReason } from '../drafts/discard';
import { evaluateOpportunity } from './evaluation-repository';
import { completeAction } from './action-repository';
import { ApprovalRepository } from '../outreach/approval-repository';
import { OutreachService } from '../outreach/service';
import { companyMailState, openCompanyMail } from '../outreach/company-mail';
import { decideUndecided, undecidedPeople } from '../outreach/company-stop-list';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthenticatedOperator } from '../identity';
import type { CustomerMailStatus, OutboundMail } from '../../platform/outbound-mail';
import { submissionOutcome } from '../../platform/outbound-mail';
import { WorkbenchRepository, WorkbenchError } from './repository';
import { OutreachRepository } from './outreach-repository';
import { weights } from './policies';
import {logUnexpected} from '../../platform/unexpected-error';
const id=z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const optionalText=z.preprocess(value=>typeof value==='string'&&!value.trim()?undefined:value,z.string().trim().min(1).max(200).optional());
const createSchema=z.object({fromList:z.boolean().optional(),title:z.string().trim().min(1).max(200),ownerId:id.nullable().optional(),companyId:id.optional(),companyName:optionalText,contactIds:z.array(id).max(1000).refine(values=>new Set(values).size===values.length).optional(),primaryContactId:id.optional(),contactName:optionalText,email:z.preprocess(value=>typeof value==='string'&&!value.trim()?undefined:value,z.string().trim().email().optional()),stageId:id,valueCents:z.number().int().min(0).max(100000000000)}).refine(input=>!(input.companyId&&input.companyName),'Choose an existing company or enter a new company, not both.').refine(input=>!!input.contactName===!!input.email&&!!(input.contactIds?.length||input.email),'Choose existing contacts or enter a new contact.').refine(input=>!input.primaryContactId||input.contactIds?.includes(input.primaryContactId),'The primary contact must be selected.');
export function createWorkbenchRoutes(database: D1Database, mail?: OutboundMail, aiConfigured=false, hosted=false, mailEvents:DeliveryOutcomeKeys={}, origin='', mailSettings?:CustomerMailStatus) {
  const rootDatabase=database;
  const mailReady=(actor:string)=>mail?.available?mail.available(actor):Promise.resolve(Boolean(mail));
  const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>(), repository=new WorkbenchRepository(database), outreach=new OutreachRepository(database);
  app.use('*',async(c,next)=>{const segments=c.req.path.split('/');for(const category of ['opportunities','drafts','recommendations','messages']){const index=segments.indexOf(category);if(index>=0&&segments[index+1]&&!id.safeParse(segments[index+1]).success)return c.json({error:'Invalid record ID.'},400);}await next();});
  app.onError((error,context)=>{if(error instanceof MailboxSendError)return context.json({error:error.message},503);if(error instanceof WorkbenchError)return context.json({error:error.message,recordId:error.recordId},error.status);if(/runtime_controls.value/.test(String(error)))return context.json({error:'The record, recipient or permissions changed. Reload before continuing.'},409);logUnexpected('workbench',error);return context.json({error:'The operation failed; no success was confirmed.'},500);});
  app.route('/sender-test',senderTestRoutes(database,mail));
  app.get('/delivery-outcomes',async c=>c.json(await deliveryOutcomesStatus(database,mailEvents,hosted,origin)));
  app.get('/onboarding',async c=>c.json({...await onboardingState(database,await mailReady(c.get('operator').operatorId),aiConfigured),mailSettings:mailSettings??null}));
  // Reads the relay when the owner opens Settings, so a switch just turned on shows, and the do-not-contact list is given at once.
  app.get('/company-mail',async c=>{if(!mail?.company)return c.json({companyMail:null});if(c.req.query('saved'))return c.json({companyMail:await companyMailState(database,mail.company.replyTo)});const gate=await openCompanyMail(database,mail.company,[]),state=await companyMailState(database,mail.company.replyTo);return c.json({companyMail:state&&{...state,problem:gate?.hold?.failure??state.problem}});});
  app.get('/company-mail/undecided',async c=>c.json({people:mail?.company?await undecidedPeople(database):[]}));
  app.post('/company-mail/undecided',async c=>{const input=z.object({emails:z.array(z.string().min(1).max(320)).min(1).max(1000),asked:z.boolean()}).strict().safeParse(await c.req.json());if(!input.success)return c.json({error:'Choose the people, and whether they asked to stop.'},400);return c.json(await decideUndecided(database,c.get('operator').operatorId,input.data.emails,input.data.asked));});
  const senderKind=async()=>mail?.company&&await companyMailState(database)?'company':mail?.provider??'sendgrid';
  app.get('/',async context=>context.json({...await repository.inventory(),mailConfigured:await mailReady(context.get('operator').operatorId)}));
  app.get('/records/:kind/:id/mail-context',async c=>{const kind=z.enum(['contact','company','opportunity']).safeParse(c.req.param('kind'));if(!kind.success||!id.safeParse(c.req.param('id')).success)return c.json({error:'Invalid record.'},400);return c.json(await new RecordMailRepository(database).context(kind.data,c.req.param('id')));});
  app.post('/records/:kind/:id/drafts',async c=>{const kind=z.enum(['contact','company','opportunity']).safeParse(c.req.param('kind')),input=z.object({contactId:id,opportunityId:id.nullable().optional(),obligationId:id.optional(),...manualDraftCreateContent(998)}).strict().safeParse(await c.req.json());if(!kind.success||!id.safeParse(c.req.param('id')).success||!input.success)return c.json({error:'Choose a recipient, deal link and message.'},400);return c.json(await new RecordMailRepository(database).create(kind.data,c.req.param('id'),input.data,c.get('operator').operatorId),201);});
  app.get('/records/contact/:id/mail',async c=>{if(!id.safeParse(c.req.param('id')).success)return c.json({error:'Invalid contact.'},400);return c.json({...await new RecordMailRepository(database).history(c.req.param('id')),mailProvider:await senderKind()});});
  app.post('/record-mail/:id/complete',async c=>{if(!id.safeParse(c.req.param('id')).success)return c.json({error:'Invalid message.'},400);return c.json(await new RecordMailRepository(database).complete(c.req.param('id'),c.get('operator').operatorId));});
  // Private preview, never a saved upload. The create route checks again
  // because an erasure can land between preview and submit.
  app.post('/people-preview',async context=>{
    const rows=z.array(z.object({name:z.string().max(200),email:z.string().max(320)})).max(1000).safeParse(await context.req.json());
    if(!rows.success)return context.json({error:'Check the names and email addresses in this list.'},400);
    const privacy=await intakePrivacy(database);
    const candidates=rows.data.map(person=>[person.email.trim().toLowerCase(),...inputMailboxes(person.name)]);
    const erased=await privacy.matches(candidates.flat());
    const omitted=candidates.flatMap((addresses,index)=>addresses.some(value=>erased.has(value))?[index]:[]);
    return context.json({omitted,erasedRows:omitted.length});
  });
  app.post('/opportunities',async context=>{
    const input=createSchema.safeParse(await context.req.json());if(!input.success)return context.json({error:'Enter valid contact, owner, stage and opportunity details.'},400);
    const {fromList,email}=input.data;
    const privacy=fromList&&email?await intakePrivacy(database):null;
    if(privacy&&email&&(await privacy.matches([email,...inputMailboxes(input.data)])).size)return context.json({erasedRows:1});
    return context.json(await repository.createOpportunity(input.data,context.get('operator').operatorId,privacy?.fence),201);
  });
  app.post('/opportunities/:id/events',async context=>{
    const input=z.object({type:z.string().refine(type=>Object.hasOwn(weights,type)),subject:z.string().trim().min(1).max(2000),occurredAt:z.iso.datetime(),eventId:z.string().min(1).max(128),contactId:id.optional(),permanentBounce:z.boolean().optional()}).safeParse(await context.req.json());
    if(!input.success||Date.parse(input.data.occurredAt)>Date.now())return context.json({error:'Enter a supported customer event and an occurred time no later than now.'},400);
    return context.json(await repository.recordEvent(context.req.param('id'),input.data,context.get('operator').operatorId),201);
  });
  app.post('/opportunities/:id/drafts',async context=>{
    const input=z.object({contactId:id,obligationId:id.optional(),...manualDraftCreateContent(998)}).safeParse(await context.req.json());if(!input.success)return context.json({error:'Choose a recipient and enter a subject and message.'},400);
    return context.json(await outreach.createDraft(context.req.param('id'),input.data,context.get('operator').operatorId),201);
  });
  app.get('/opportunities/:id/messages',async context=>context.json({messages:await outreach.messages(context.req.param('id')),outcomes:await followUpOutcomes(database,context.req.param('id')),mailProvider:await senderKind(),scheduler:hosted?await schedulerStatus(database):null,outcomesTracked:deliveryOutcomesTracked(mailEvents)}));
  app.post('/opportunities/:id/recommendation',async c=>{await evaluateOpportunity(database,c.req.param('id'),c.get('operator').operatorId,'Operator requested a new recommendation',new Date(),{requestRecommendation:true});return c.json({refreshed:true});});
  app.post('/recommendations/:id/complete',async c=>{const input=z.object({outcome:z.enum(['completed','skipped']),note:z.string().max(5000).default('')}).safeParse(await c.req.json());if(!input.success)return c.json({error:'Choose completed or skipped and an optional note.'},400);await completeAction(database,c.req.param('id'),c.get('operator').operatorId,input.data.outcome,input.data.note);return c.json({completed:true});});
  app.post('/drafts/:id/review',async c=>{const database=await draftMailDatabase(rootDatabase,c.req.param('id'));const input=z.object({revision:z.number().int().positive(),reviewedUpdatedAt:z.iso.datetime(),recipientContactId:id,recipientEmail:z.email(),subject:z.string().min(1).max(998),body:z.string().min(1).max(100000)}).safeParse(await c.req.json());if(!input.success)return c.json({error:'Review the latest changed draft and its exact recipient and content.'},400);return c.json(await confirmDraftReview(database,c.req.param('id'),c.get('operator').operatorId,input.data));});
  app.post('/drafts/:id/sent-by-hand',async c=>c.json(await markDraftSentByHand(await draftMailDatabase(rootDatabase,c.req.param('id')),c.req.param('id'),c.get('operator').operatorId)));
  app.post('/drafts/:id/discard', async c => {
    const key = id.safeParse(c.req.param('id'));
    const input = z.object({ revision: z.number().int().positive(), reason: discardReason }).strict().safeParse(await c.req.json().catch(() => null));
    if (!key.success || !input.success) return c.json({ error: 'Choose the current draft revision and keep the reason to 500 characters.' }, 400);
    return c.json(await discardDraft(rootDatabase, key.data, input.data.revision, c.get('operator').operatorId, input.data.reason));
  });
  app.get('/mailboxes',async c=>c.json({mailboxes:await sendMailboxes(database,c.get('operator').operatorId)}));
  app.get('/drafts/:id/approval-preview',async context=>{const database=await draftMailDatabase(rootDatabase,context.req.param('id'));
    const input=z.object({scheduledAt:z.iso.datetime().optional(),mailboxSourceId:z.string().min(1).max(100).optional()}).safeParse(context.req.query());
    if(!input.success)return context.json({error:'Choose a valid schedule and sending mailbox.'},400);
    const actor=context.get('operator').operatorId,mailboxes=await sendMailboxes(rootDatabase,actor),review=await mailboxReview(database,context.req.param('id'),actor,input.data.mailboxSourceId);
    let selected=mail;
    if(!review&&mail?.resolve){try{selected=await mail.resolve({id:'',operator_id:actor,message_id:''});}catch{selected=undefined;}}
    if(!review&&!selected)return context.json({available:false,mailboxes,reason:'Set up a mail sender or choose an authorized mailbox. Your draft is saved.',settingsUrl:'/app/settings/mail'});
    return context.json({available:true,mailboxes,...(review?{mailbox:review.mailbox,mailboxReviewHash:review.hash}:{}),...await new ApprovalRepository(database).preview(context.req.param('id'),new Date(),input.data.scheduledAt)});
  });
  app.post('/messages/:id/retry',async c=>{const database=await messageMailDatabase(rootDatabase,c.req.param('id'));if(!mail)return c.json({error:'Mail provider is required.'},503);const input=z.object({quietHoursConfirmation:z.string().optional()}).strict().safeParse(await c.req.json());if(!input.success)return c.json({error:'Invalid retry confirmation.'},400);const message=await new ApprovalRepository(database).retryBlocked(c.req.param('id'),c.get('operator').operatorId,input.data.quietHoursConfirmation);return c.json(await new OutreachService(database,mail).submit(message));});
  const optOutState=async(id:string,actor:string,sourceId?:string)=>{const database=await draftMailDatabase(rootDatabase,id),review=await mailboxReview(database,id,actor,sourceId);let selected=mail;if(mail?.resolve)try{selected=await mail.resolve({id:'',operator_id:actor,message_id:'',...(review?{mailbox_source_id:review.mailbox.sourceId,mailbox_connection_id:review.mailbox.connectionId,mailbox_address:review.mailbox.address}:{})});}catch{selected=undefined;}return {...await draftOptOut(database,id,!['rer','gmail','microsoft'].includes(selected?.provider??'')||Boolean(selected?.optOutOrigin)),origin:selected?.optOutOrigin??null};};
  app.get('/drafts/:id/opt-out',async c=>c.json(await optOutState(c.req.param('id'),c.get('operator').operatorId,c.req.query('mailboxSourceId'))));
  app.post('/drafts/:id/opt-out',async c=>{const input=z.object({choice:z.enum(['relationship','transactional','added']).nullable()}).strict().safeParse(await c.req.json());if(!input.success)return c.json({error:'Choose relationship or transactional mail, add opt-out, or clear the marking.'},400);await markDraftOptOut(await draftMailDatabase(database,c.req.param('id')),c.req.param('id'),c.get('operator').operatorId,input.data.choice);return c.json(await optOutState(c.req.param('id'),c.get('operator').operatorId,c.req.query('mailboxSourceId')));});
  app.post('/messages/:id/cancel',async context=>{await new ApprovalRepository(await messageMailDatabase(database,context.req.param('id'))).cancel(context.req.param('id'),context.get('operator').operatorId);return context.json({cancelled:true});});
  app.post('/drafts/:id/approve',async context=>{const database=await draftMailDatabase(rootDatabase,context.req.param('id')),outreach=new OutreachRepository(database);
    if(!mail)return context.json({error:'Configure mail delivery before approving customer mail.'},503);
    const input=z.object({mailboxSourceId:z.string().min(1).max(100).optional(),mailboxReviewHash:z.string().regex(/^[a-f0-9]{64}$/).optional(),revision:z.number().int().positive(),idempotencyKey:z.string().min(1).max(128).optional(),scheduledAt:z.iso.datetime().optional(),scheduledAtConfirmation:z.iso.datetime().optional(),quietHoursConfirmation:z.string().max(200).optional()}).safeParse(await context.req.json());if(!input.success)return context.json({error:'An exact draft revision and valid approval options are required.'},400);
    const allowed=await database.prepare(`SELECT d.id FROM drafts d WHERE d.id=?${openDraftFence()}`).bind(context.req.param('id')).first();if(!allowed)return context.json({error:'This follow-up is closed or paused. No approval was created.'},409);
    const actor=context.get('operator').operatorId,review=await mailboxReview(database,context.req.param('id'),actor,input.data.mailboxSourceId);
    if(review&&review.hash!==input.data.mailboxReviewHash)return context.json({error:'The sending mailbox or rendered content changed. Review the exact send-as message again.'},409);
    const selected=review?await mail.resolve?.({id:'',operator_id:actor,message_id:'',mailbox_source_id:review.mailbox.sourceId,mailbox_connection_id:review.mailbox.connectionId,mailbox_address:review.mailbox.address}):mail.resolve?await mail.resolve({id:'',operator_id:actor,message_id:''}):mail;
    if(!selected)return context.json({error:'This sending mailbox is unavailable.'},409);
    const message=await outreach.claim(context.req.param('id'),input.data.revision,actor,{...input.data,mailbox:review?.mailbox,messageIdDomain:selected.messageIdDomain,optOutTransport:!['rer','gmail','microsoft'].includes(selected.provider??'')||Boolean(selected.optOutOrigin),optOutOrigin:selected.optOutOrigin});
    if(message.state==='draft')return context.json({id:message.id,state:'draft',error:message.failure,retryAfter:message.next_attempt_at},409);
    if(message.state==='scheduled')return context.json({id:message.id,state:'scheduled',scheduledAt:message.scheduled_at});
    const result=await new OutreachService(database,mail).submit(message);
    if(result.state!=='accepted'&&mail.company&&await companyMailState(rootDatabase)){
     const saved=await new ApprovalRepository(database).message(message.id);
     // The relay has it and Orbit settles it later; a held message keeps its approval and says why.
     if(saved.state==='reconciling')return context.json(result,200);
     return context.json({...result,error:saved.failure,retryAfter:saved.next_attempt_at},['draft','scheduled'].includes(saved.state)?409:502);
    }
    return context.json(result,result.state==='accepted'?200:502);
  });
  return app;
}
