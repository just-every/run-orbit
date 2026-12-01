import {WebhookFailure} from './destination';
import {signSource} from '../../ingestion/booking-webhooks';

export async function signedWebhook(secret:string,eventId:string,body:string,now:Date){
 const timestamp=String(Math.floor(now.getTime()/1000));
 return {body,headers:{
  'Content-Type':'application/json',
  'X-Orbit-Webhook-Event':eventId,
  'X-Orbit-Webhook-Timestamp':timestamp,
  'X-Orbit-Webhook-Signature':`v1=${await signSource(secret,`${timestamp}.${body}`)}`,
 }};
}

export function requireSuccess(status:number){
 if(status>=200&&status<300)return;
 if(status>=300&&status<400)throw new WebhookFailure('The endpoint redirected. Register the final HTTPS address directly.');
 throw new WebhookFailure(`Receiver returned HTTP ${status}.`,status>=500||status===429);
}
