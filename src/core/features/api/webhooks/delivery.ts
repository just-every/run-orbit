import {systemClock,type Clock} from '../../../platform/clock';
import type {SourceSecurity} from '../../../platform/source-security';
import type {AuthenticatedOperator} from '../../identity';
import {RecordError} from '../../records/shared';
import {resolveDestination,webhookEndpoint,WebhookFailure,webhookNetwork,type WebhookNetwork} from './destination';
import {requireSuccess,signedWebhook} from './message';
import {currentSubscription,maintenanceClear,stageFields,type StageField,type Subscription,WebhookRepository} from './repository';

const maximumAttempts=3;
const retryDelay=[60_000,300_000];
type Claim={subscription_id:string;event_id:string;lease_id:string;attempts:number};

export type WebhookOptions={security?:SourceSecurity;network?:WebhookNetwork;clock?:Clock};

export class WebhookDelivery {
 private readonly repository:WebhookRepository;
 private readonly clock:Clock;
 private readonly network:WebhookNetwork;

 constructor(private readonly db:D1Database,private readonly options:WebhookOptions){
  this.repository=new WebhookRepository(db);
  this.clock=options.clock??systemClock;
  this.network=options.network??webhookNetwork;
 }

 async drain(limit=4){
  if(!this.options.security)return;
  const now=this.clock.now().toISOString();
  await this.db.prepare(`UPDATE deal_webhook_deliveries SET state='failed',lease_id=NULL,
   failure='The final attempt was interrupted. The receiver may have accepted it.'
   WHERE state='sending' AND due_at<=? AND attempts>=? AND ${maintenanceClear}`).bind(now,maximumAttempts).run();
  for(let index=0;index<limit;index++){
   const clock=this.clock.now();
   const claim=await this.db.prepare(`UPDATE deal_webhook_deliveries SET state='sending',lease_id=?,due_at=?,
     attempts=attempts+1,total_attempts=total_attempts+1,last_attempt_at=?
    WHERE (subscription_id,event_id)=(SELECT subscription_id,event_id FROM deal_webhook_deliveries
     WHERE state IN('pending','sending') AND due_at<=? AND attempts<? ORDER BY due_at,event_id LIMIT 1)
     AND ${maintenanceClear} RETURNING subscription_id,event_id,lease_id,attempts`)
    .bind(crypto.randomUUID(),new Date(clock.getTime()+30_000).toISOString(),clock.toISOString(),clock.toISOString(),maximumAttempts).first<Claim>();
   if(!claim)return;
   await this.deliver(claim);
  }
 }

 async replay(actor:AuthenticatedOperator,subscriptionId:string,eventId:string){
  if(!this.options.security)throw new RecordError(409,'Signing is unavailable in this installation.');
  const lease=crypto.randomUUID(),now=this.clock.now();
  const [result]=await this.repository.administer(actor,[
   this.db.prepare(`UPDATE deal_webhook_deliveries SET state='sending',lease_id=?,due_at=?,
    attempts=1,total_attempts=total_attempts+1,last_attempt_at=?
    WHERE subscription_id=? AND event_id=? AND state='failed'
    AND EXISTS(SELECT 1 FROM deal_webhook_subscriptions WHERE id=? AND state='active'
     AND installation_id IN(SELECT id FROM delegation_installation))
    RETURNING subscription_id,event_id,lease_id,attempts`).bind(lease,new Date(now.getTime()+30_000).toISOString(),now.toISOString(),subscriptionId,eventId,subscriptionId),
   this.repository.replayAudit(actor,subscriptionId,eventId,lease),
  ]);
  const claim=result.results[0] as Claim|undefined;
  if(!claim)throw new RecordError(409,'Only a failed delivery for an active subscription can be replayed.');
  return this.deliver(claim,actor);
 }

 private async load(claim:Claim,revision?:number){
  return this.db.prepare(`SELECT s.*,d.deal_id, t.occurred_at,
    json_extract(t.payload_json,'$.previous') AS previous_stage, json_extract(t.payload_json,'$.current') AS current_stage
   FROM deal_webhook_deliveries d JOIN deal_webhook_subscriptions s ON s.id=d.subscription_id
   JOIN opportunities odeal ON odeal.id=d.deal_id AND odeal.company_id=s.company_id
   JOIN timeline_entries t ON t.id=d.event_id AND t.kind='stage.changed'
   WHERE s.id=? AND d.event_id=? AND d.lease_id=? AND d.due_at>? AND s.state='active' AND s.secret_ciphertext IS NOT NULL
   AND (? IS NULL OR s.revision=?) AND ${currentSubscription}`)
   .bind(claim.subscription_id,claim.event_id,claim.lease_id,this.clock.now().toISOString(),revision??null,revision??null)
   .first<Subscription&{deal_id:string;occurred_at:string;previous_stage:string;current_stage:string}>();
 }

 private async deliver(claim:Claim,actor?:AuthenticatedOperator){
  let state='delivered',failure:string|null=null,due=this.clock.now().toISOString();
  try{
   const subscription=await this.load(claim);
   if(!subscription)throw new WebhookFailure('The subscription or deal is outside current access.');
   const url=webhookEndpoint(subscription.endpoint),address=await resolveDestination(url,this.network);
   const secret=await this.options.security!.open(subscription.secret_ciphertext!);
   const response=await this.network.post(url,address,async()=>{
    const current=await this.load(claim,subscription.revision);
    if(!current)throw new WebhookFailure('The subscription or deal is outside current access.');
    const stageValues={previousStageId:current.previous_stage,stageId:current.current_stage};
    const selected=(JSON.parse(current.fields_json) as StageField[]).filter(field=>stageFields.includes(field));
    const fields=Object.fromEntries(selected.map(field=>[field,stageValues[field]]));
    const body=JSON.stringify({id:claim.event_id,type:'deal.stage_changed',occurredAt:current.occurred_at,dealId:current.deal_id,fields});
    const request=await signedWebhook(secret,claim.event_id,body,this.clock.now());
    if(actor)await this.repository.administer(actor,[]);
    if(!await this.load(claim,subscription.revision))throw new WebhookFailure('The subscription or deal is outside current access.');
    return request;
   });
   requireSuccess(response.status);
  }catch(error){
   failure=error instanceof WebhookFailure||error instanceof RecordError?error.message:'The delivery could not be completed.';
   state='failed';
   if(!actor&&error instanceof WebhookFailure&&error.retryable&&claim.attempts<maximumAttempts){
    state='pending';
    due=new Date(this.clock.now().getTime()+retryDelay[claim.attempts-1]).toISOString();
   }
  }
  await this.db.prepare(`UPDATE deal_webhook_deliveries SET state=?,failure=?,lease_id=NULL,due_at=?
   WHERE subscription_id=? AND event_id=? AND lease_id=?`).bind(state,failure,due,claim.subscription_id,claim.event_id,claim.lease_id).run();
  return {state,failure};
 }
}
