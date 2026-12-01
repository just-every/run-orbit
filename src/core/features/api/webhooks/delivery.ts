import {systemClock,type Clock} from '../../../platform/clock';
import type {SourceSecurity} from '../../../platform/source-security';
import type {AuthenticatedOperator} from '../../identity';
import {RecordError} from '../../records/shared';
import {resolveDestination,webhookEndpoint,WebhookFailure,webhookNetwork,type WebhookNetwork} from './destination';
import {requireSuccess,signedWebhook} from './message';
import {stageFields,type StageField,type DeliveryClaim,WebhookRepository} from './repository';

const maximumAttempts=3;
const retryDelay=[60_000,300_000];
const leaseExpires=(now:Date)=>new Date(now.getTime()+30_000).toISOString();

export type WebhookOptions={security?:SourceSecurity;network?:WebhookNetwork;clock?:Clock};

export class WebhookDelivery {
 private readonly repository:WebhookRepository;
 private readonly clock:Clock;
 private readonly network:WebhookNetwork;

 constructor(db:D1Database,private readonly options:WebhookOptions){
  this.repository=new WebhookRepository(db);
  this.clock=options.clock??systemClock;
  this.network=options.network??webhookNetwork;
 }

 async drain(limit=4){
  if(!this.options.security)return;
  await this.repository.failInterruptedDeliveries(this.clock.now().toISOString(),maximumAttempts);
  for(let index=0;index<limit;index++){
   const now=this.clock.now();
   const claim=await this.repository.claimDelivery(now.toISOString(),crypto.randomUUID(),leaseExpires(now),maximumAttempts);
   if(!claim)return;
   await this.deliver(claim);
  }
 }

 async replay(actor:AuthenticatedOperator,subscriptionId:string,eventId:string){
  if(!this.options.security)throw new RecordError(409,'Signing is unavailable in this installation.');
  const now=this.clock.now();
  const claim=await this.repository.claimReplay(actor,subscriptionId,eventId,crypto.randomUUID(),now.toISOString(),leaseExpires(now));
  if(!claim)throw new RecordError(409,'Only a failed delivery for an active subscription can be replayed.');
  return this.deliver(claim,actor);
 }

 private async deliver(claim:DeliveryClaim,actor?:AuthenticatedOperator){
  const load=(revision?:number)=>this.repository.loadDelivery(claim,this.clock.now().toISOString(),revision);
  let state:'delivered'|'failed'|'pending'='delivered',failure:string|null=null,due=this.clock.now().toISOString();
  try{
   const subscription=await load();
   if(!subscription)throw new WebhookFailure('The subscription or deal is outside current access.');
   const url=webhookEndpoint(subscription.endpoint),address=await resolveDestination(url,this.network);
   const secret=await this.options.security!.open(subscription.secret_ciphertext!);
   const response=await this.network.post(url,address,async()=>{
    const current=await load(subscription.revision);
    if(!current)throw new WebhookFailure('The subscription or deal is outside current access.');
    const stageValues={previousStageId:current.previous_stage,stageId:current.current_stage};
    const selected=(JSON.parse(current.fields_json) as StageField[]).filter(field=>stageFields.includes(field));
    const fields=Object.fromEntries(selected.map(field=>[field,stageValues[field]]));
    const body=JSON.stringify({id:claim.event_id,type:'deal.stage_changed',occurredAt:current.occurred_at,dealId:current.deal_id,fields});
    const request=await signedWebhook(secret,claim.event_id,body,this.clock.now());
    if(actor)await this.repository.administer(actor,[]);
    if(!await load(subscription.revision))throw new WebhookFailure('The subscription or deal is outside current access.');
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
  await this.repository.finishDelivery(claim,state,failure,due);
  return {state,failure};
 }
}
