import {Hono} from 'hono';
import {z} from 'zod';
import {systemClock} from '../../../platform/clock';
import {random} from '../../delegation/protocol';
import type {AuthenticatedOperator} from '../../identity';
import {RecordError} from '../../records/shared';
import {WebhookDelivery,type WebhookOptions} from './delivery';
import {resolveDestination,webhookEndpoint,WebhookFailure,webhookNetwork} from './destination';
import {requireSuccess,signedWebhook} from './message';
import {stageFields,WebhookRepository} from './repository';

const identity=z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const definition=z.object({
 companyId:identity,
 endpoint:z.string().trim().min(1).max(2048),
 fields:z.array(z.enum(stageFields)).min(1).max(stageFields.length),
}).strict();

export function dealWebhookRoutes(db:D1Database,options:WebhookOptions){
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>();
 const repo=new WebhookRepository(db),network=options.network??webhookNetwork,clock=options.clock??systemClock;
 const requireSigning=()=>{
  if(!options.security)throw new RecordError(409,'This installation needs an encryption key to sign webhooks.');
  return options.security;
 };
 app.onError((error,c)=>{
  if(error instanceof RecordError)return c.json({error:error.message},error.status);
  if(error instanceof WebhookFailure)return c.json({error:error.message},400);
  return c.json({error:'The webhook operation could not be confirmed.'},500);
 });
 app.use('*',async(c,next)=>{
  c.header('Cache-Control','no-store');
  await repo.administer(c.get('operator'),[]);
  await next();
 });
 app.get('/',async c=>c.json({available:!!options.security,subscriptions:await repo.subscriptions()}));
 app.get('/:id/deliveries',async c=>{
  const id=identity.safeParse(c.req.param('id')),cursor=identity.optional().safeParse(c.req.query('before'));
  if(!id.success||!cursor.success)return c.json({error:'Invalid subscription or history cursor.'},400);
  return c.json(await repo.history(id.data,cursor.data));
 });
 app.post('/',async c=>{
  const body=await (async()=>{
   if(c.req.header('Content-Type')?.includes('application/json'))return c.req.json().catch(()=>null);
   const form=await c.req.raw.formData().catch(()=>null);
   return form&&{companyId:form.get('companyId'),endpoint:form.get('endpoint'),fields:form.getAll('fields')};
  })();
  const input=definition.safeParse(body);
  if(!input.success)return c.json({error:'Choose one company, a public HTTPS endpoint and at least one stage field.'},400);
  const security=requireSigning(),url=webhookEndpoint(input.data.endpoint);
  await resolveDestination(url,network);
  const secret='orbit_hook_'+random();
  const id=await repo.register(c.get('operator'),input.data.companyId,url.href,[...new Set(input.data.fields)],await security.seal(secret),clock.now().toISOString());
  return c.json({id,secret},201);
 });
 app.post('/:id/verify',async c=>{
  const id=identity.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'Invalid subscription.'},400);
  const security=requireSigning(),actor=c.get('operator'),now=clock.now();
  const subscription=await repo.startChallenge(actor,id.data,now.toISOString(),new Date(now.getTime()+15_000).toISOString());
  const url=webhookEndpoint(subscription.endpoint),address=await resolveDestination(url,network),challenge=random();
  const request=await signedWebhook(await security.open(subscription.secret_ciphertext!),challenge,JSON.stringify({type:'webhook.challenge',challenge}),clock.now());
  const response=await network.post(url,address,async()=>{
   await repo.assertChallenge(actor,subscription);
   return request;
  });
  requireSuccess(response.status);
  if(response.headers.get('X-Orbit-Webhook-Challenge')!==challenge)throw new WebhookFailure('The receiver did not echo the verification challenge.');
  await repo.confirmChallenge(actor,subscription);
  return c.json({state:'active'});
 });
 app.post('/:id/rotate',async c=>{
  const id=identity.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'Invalid subscription.'},400);
  const security=requireSigning(),secret='orbit_hook_'+random();
  await repo.rotate(c.get('operator'),id.data,await security.seal(secret));
  return c.json({id:id.data,secret});
 });
 app.post('/:id/reconnect',async c=>{
  const id=identity.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'Invalid subscription.'},400);
  const security=requireSigning(),secret='orbit_hook_'+random();
  await repo.renew(c.get('operator'),id.data,await security.seal(secret));
  return c.json({id:id.data,secret});
 });
 app.post('/:id/disable',async c=>{
  const id=identity.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'Invalid subscription.'},400);
  await repo.disable(c.get('operator'),id.data);
  return c.json({state:'disabled'});
 });
 app.post('/:id/deliveries/:eventId/replay',async c=>{
  const id=identity.safeParse(c.req.param('id')),eventId=identity.safeParse(c.req.param('eventId'));
  if(!id.success||!eventId.success)return c.json({error:'Invalid subscription or event.'},400);
  return c.json(await new WebhookDelivery(db,options).replay(c.get('operator'),id.data,eventId.data));
 });
 return app;
}
