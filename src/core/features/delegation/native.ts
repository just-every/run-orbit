import {escapeHtml as esc,nativePage as page,nativeError} from './native-page';
import {settingsPage,connectionSummary,expired,ownCallback,recordList,scopeList,day} from './settings-page';
import {manualConnectionRoutes} from './manual-connection';
import {grantRecords} from './listing';
import {Hono} from 'hono';
import {z} from 'zod';
import type {AuthenticatedOperator} from '../identity';
import type {StepUpAction} from '@runeditrun/rer/modules/operator-auth';
import {archiveImportActive} from '../../platform/archive-maintenance';
import {boundedRequestBody,RequestBodyTooLarge} from '../../platform/bounded-request-body';
import {DelegationError,deny,hash,grantId,random,effectSchema} from './protocol';
import {snapshot} from './evidence';
import {nativeFullPredicate} from './authority';
import {nativeAuthority,nativeMutation} from './native-authority';
import {writeHandoff} from './effects';
import {evidenceLabels} from '../today/evidence-labels';
import {reservedCallbackRoutes} from '../prospecting/reserved-page';
import {reviewConsent} from './consent';
import {expiryFor} from './lifetime';

export function nativeDelegationRoutes(db:D1Database,authenticate:(request:Request)=>Promise<AuthenticatedOperator|undefined>,stepUp:(request:Request,action:StepUpAction,returnTo?:string)=>Promise<Response|null>){
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>();
 app.onError((e,c)=>{c.header('Cache-Control','no-store');if(String(e).includes('delegation_grants.consent_key'))return nativeError(c,'INVALID_REQUEST',400);if(e instanceof DelegationError)return nativeError(c,e.code,e.status as 400);return nativeError(c,'UNAVAILABLE',503);});
 app.use('*',async(c,next)=>{c.header('Cache-Control','no-store');try{if(await archiveImportActive(db))deny(503,'UNAVAILABLE');const operator=await authenticate(c.req.raw);if(!operator)return c.redirect('/signin?returnTo='+encodeURIComponent(c.req.path+'?'+new URL(c.req.url).searchParams.toString()));await nativeAuthority(db,operator.operatorId);c.set('operator',operator);if(c.req.method!=='GET'){if(c.req.header('Origin')!==new URL(c.req.url).origin)deny(403,'SCOPE_DENIED');const body=await boundedRequestBody(c.req.raw,64*1024);c.req.raw=new Request(c.req.raw,{body});}await next();if(c.res.status<400)await nativeAuthority(db,operator.operatorId);}catch(e){c.header('Location',undefined);const response=e instanceof RequestBodyTooLarge?nativeError(c,'SOURCE_TOO_LARGE',413):e instanceof DelegationError?nativeError(c,e.code,e.status as 400):nativeError(c,'INVALID_REQUEST',400);c.res=response;return response;}});
 type Connection={
  id:string;client_id:string;person:string|null;expires_at:string;revoked_at:string|null;
  scopes_json:string;targets_json:string;allowed:number;collected:number;enabled:number;
 };
 const connectionQuery=`SELECT g.id,g.client_id,o.display_name person,g.expires_at,g.revoked_at,g.scopes_json,g.targets_json,
  (${nativeFullPredicate}) allowed,g.token_hash IS NOT NULL collected,c.enabled
  FROM delegation_grants g JOIN delegation_clients c ON c.id=g.client_id LEFT JOIN operators o ON o.id=g.principal_id`;
 app.get('/settings',async c=>{
  const clients=await db.prepare('SELECT id,redirect_uri,enabled FROM delegation_clients ORDER BY id').all<{id:string;redirect_uri:string;enabled:number}>();
  const grants=await db.prepare(`${connectionQuery} ORDER BY g.revoked_at IS NOT NULL,g.expires_at DESC`).all<Connection>();
  const delegations=[];
  for(const g of grants.results)delegations.push({...g,records:await grantRecords(db,g)});
  return c.html(settingsPage(new URL(c.req.url).origin,clients.results,delegations));
 });
 app.get('/grants/:id/check',async c=>{
  const grant=await db.prepare(`${connectionQuery} WHERE g.id=?`).bind(c.req.param('id')).first<Connection>();
  if(!grant)return deny(404,'NOT_FOUND');
  const records=await grantRecords(db,grant);
  const problem=grant.revoked_at?`it was revoked on ${day(grant.revoked_at)}`
   :expired(grant.expires_at)?`it expired on ${day(grant.expires_at)}`
   :!grant.allowed?'the granting person no longer has access'
   :!grant.enabled?'its application is disabled'
   :!grant.collected?'the application has not collected its access key yet (it must finish the connection within 10 minutes of your Allow)':null;
  const status=problem?`<p class="lead" role="alert">Not working: ${esc(problem)}.</p>`
   :connectionSummary(grant.client_id,grant.person??'a removed person',grant,records);
  return c.html(page(`Check ${grant.client_id}`,`${status}<h2>Chosen records</h2>${recordList(records)}
<h2>It may</h2>${scopeList(JSON.parse(grant.scopes_json))}<p><a href="/delegation/settings">Back to Connected applications</a></p>`));
 });
 app.route('/',manualConnectionRoutes(db));
 app.post('/clients',async c=>{const p=z.object({id:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),redirect_uri:z.string().url(),allow_loopback:z.literal('1').optional()}).strict().safeParse(await c.req.parseBody());if(!p.success)deny(400,'INVALID_REQUEST');const x=p.data!,url=new URL(x.redirect_uri),loopback=url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&(Boolean(x.allow_loopback)||url.href===ownCallback(new URL(c.req.url).origin));if(url.username||url.password||url.hash||!(url.protocol==='https:'||loopback))deny(400,'INVALID_REQUEST');await nativeMutation(db,c.get('operator').operatorId,[db.prepare('INSERT INTO delegation_clients(id,redirect_uri,origin,allow_loopback) VALUES(?,?,?,?)').bind(x.id,url.href,url.origin,loopback?1:0)]);return c.redirect('/delegation/settings',303);});
 app.post('/clients/:id/disable',async c=>{await nativeMutation(db,c.get('operator').operatorId,[db.prepare('UPDATE delegation_clients SET enabled=0 WHERE id=?').bind(c.req.param('id')),db.prepare('UPDATE delegation_grants SET revoked_at=? WHERE client_id=? AND revoked_at IS NULL').bind(new Date().toISOString(),c.req.param('id'))]);return c.redirect('/delegation/settings',303);});
 app.post('/grants/:id/revoke',async c=>{await nativeMutation(db,c.get('operator').operatorId,[db.prepare('UPDATE delegation_grants SET revoked_at=? WHERE id=? AND revoked_at IS NULL').bind(new Date().toISOString(),c.req.param('id'))]);return c.redirect('/delegation/settings',303);});
 app.get('/authorize',async c=>{
  const consent=await reviewConsent(db,c.get('operator'),c.req.query());
  return c.html(consent.render());
 });
 app.post('/authorize',async c=>{
  const operator=c.get('operator');
  const {x,selected,targets,epoch,duration,render}=await reviewConsent(db,operator,await c.req.parseBody({all:true}),true);
  if(!duration)return deny(400,'INVALID_REQUEST');
  // A large selection cannot fit Base's 2048-character sign-in return path.
  // Keep the review in this tab and require Allow again after fresh proof.
  const returnTo='/delegation/authorize?'+new URLSearchParams(x);
  const refused=await stepUp(c.req.raw,'credentials:mint',returnTo.length<=2048?returnTo:'/delegation/settings');
  if(refused)return c.html(render(refused.status===403
   ?'Orbit sent a confirmation link to your email address. Open it in this browser, then return here, choose the duration and allow again within 10 minutes.'
   :'The confirmation email could not be sent. Try again later.'),refused.status as 403);

  const now=Date.now(),id=grantId(),code=random(),consentKey=await hash(operator.sessionId+'|'+x.client_id+'|'+x.state);
  const committed=await nativeMutation(db,operator.operatorId,[
   db.prepare(`INSERT INTO delegation_grants(id,client_id,principal_id,account_id,scopes_json,targets_json,expires_at,consent_key)
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT epoch FROM delegation_installation)=?
    AND EXISTS(SELECT 1 FROM delegation_clients WHERE id=? AND redirect_uri=? AND enabled=1)`)
    .bind(id,x.client_id,operator.operatorId,x.account_id,JSON.stringify(selected),JSON.stringify(targets),expiryFor(duration,now),consentKey,epoch,x.client_id,x.redirect_uri),
   db.prepare('INSERT INTO delegation_codes(hash,grant_id,challenge,expires_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM delegation_grants WHERE id=?)')
    .bind(await hash(code),id,x.code_challenge,new Date(now+600000).toISOString(),id),
   // A credential minted from a local dev session counts only behind the checkout's dev key.
   ...(operator.devSession?[db.prepare('INSERT INTO identity_dev_grants(grant_id) SELECT id FROM delegation_grants WHERE id=?').bind(id)]:[]),
  ]);
  if(!committed[1]!.meta.changes)deny(400,'INVALID_REQUEST');
  const url=new URL(x.redirect_uri);
  url.searchParams.set('code',code);
  url.searchParams.set('state',x.state);
  return c.redirect(url.href,303);
 });
 app.route('/handoffs',reservedCallbackRoutes(db,authenticate));
 app.get('/handoffs/:id',async c=>{const tasks=(await db.prepare('SELECT id FROM handoff_tasks WHERE opportunity_id=? ORDER BY created_at,id').bind(c.req.param('id')).all<{id:string}>()).results;const entries=[];for(const t of tasks){const target=`opportunities/${c.req.param('id')}/handoffs/${t.id}`,s=await snapshot(db,target);const task=s.value.handoff as {evidence?:string[]};entries.push({target,revision:s.revision,audienceRevision:s.audience.audienceRevision,task:{...task,evidence:task.evidence??[]},evidence:await evidenceLabels(db,c.req.param('id'),task.evidence??[])});}return c.json({tasks:entries,operators:(await db.prepare(`SELECT o.id,o.display_name FROM operators o WHERE ${nativeFullPredicate} ORDER BY o.display_name,o.id`).all()).results});});
 app.post('/handoffs',async c=>{const p=effectSchema.extend({review:z.enum(['accepted','edited','dismissed']).optional()}).safeParse(await c.req.json());if(!p.success)deny(400,'INVALID_REQUEST');const {review,...effect}=p.data!;return c.json(await writeHandoff(db,effect,{actor:c.get('operator').operatorId,review}));});
 return app;
}
