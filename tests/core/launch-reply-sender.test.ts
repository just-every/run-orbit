import {TestDataRepository} from '../support/record-data';
import {OutreachRepository} from '../../src/core/features/workbench/outreach-repository';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateKeyPairSync,sign} from 'node:crypto';
import {launchFixture} from '../support/launch-fixture';
import {createMailEventRoutes} from '../../src/core/features/outreach/provider-routes';
import {createId} from '../../src/core/shared/ids';
import {signedReplies,bindReturnMailbox,routeReply,seedAcceptance} from '../support/signed-reply';
import {contactFollowUpStopProof} from '../support/contact-follow-up-stop';
import {proveReplyReading} from '../support/reply-reading-proof';
import {todayApp,type TodayApp} from '../support/today-workspace';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {registerHooks} from 'node:module';

test('OUT-004 OUT-007 DATA-002 signed reply headers cannot impersonate another contact; normalized legitimate threads apply once to their sender only',async()=>{
 proveReplyReading();
 const f=await launchFixture();try{
  const a=await f.customer(),b=await f.customer(),sentA=await f.message(a.contactId,a.opportunityId,'accepted'),sentB=await f.message(b.contactId,a.opportunityId,'accepted'),scheduledA=await f.message(a.contactId,a.opportunityId),scheduledB=await f.message(b.contactId,a.opportunityId);
  await f.db.prepare('INSERT INTO opportunity_contacts VALUES(?,?,0,?)').bind(a.opportunityId,b.contactId,new Date().toISOString()).run();
  const outreach=new OutreachRepository(f.db),draftA=await outreach.createDraft(a.opportunityId,{contactId:a.contactId,subject:'A followup',body:'Review A'},f.actor),draftB=await outreach.createDraft(b.opportunityId,{contactId:b.contactId,subject:'B followup',body:'Review B'},f.actor);
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),app=createMailEventRoutes(f.db,{parseKey:keys.publicKey.export({type:'spki',format:'der'}).toString('base64')});
  await bindReturnMailbox(f.db,sentA.id);
  await seedAcceptance(f.db,sentA.id,f.actor,new Date(Date.now()-1000).toISOString());
  const replyDate=new Date().toUTCString();
  async function post(sender:string,id:string,bodyText='Actual reply text',mixed=false){const form=routeReply(new FormData(),a.email);form.set('from',sender);form.set('subject','Customer reply');form.set('text',bodyText);form.set('headers',`Message-ID: <${id}@customer.test>\r\nDate: ${replyDate}\r\nReferences: ${sentA.messageId}\r\n ${mixed?sentB.messageId:sentA.messageId}\r\nIn-Reply-To: ${sentA.messageId}\r\nAuthentication-Results: attacker.test; dkim=pass header.from=${a.email}`);
   const request=new Request('https://orbit.test/reply',{method:'POST',body:form}),raw=Buffer.from(await request.arrayBuffer()),timestamp=String(Math.floor(Date.now()/1000)),signature=sign('sha256',Buffer.concat([Buffer.from(timestamp),raw]),keys.privateKey).toString('base64');
   return app.request(request.url,{method:'POST',headers:{'Content-Type':request.headers.get('Content-Type')!,'X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':signature},body:raw});
  }
  const before=await f.db.prepare('SELECT queue_state,queue_reason FROM opportunities WHERE id=?').bind(a.opportunityId).first();
  assert.equal((await post(a.email,createId(),'Mixed reply',true)).status,200);
  assert.equal((await post('Spurious <someone-else@customer.test>',createId(),'Spurious reply body')).status,200);
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM signals').first())!.n,0);assert.deepEqual(await f.db.prepare('SELECT queue_state,queue_reason FROM opportunities WHERE id=?').bind(a.opportunityId).first(),before);
  for(const message of [scheduledA,scheduledB])assert.equal((await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(message.id).first())!.state,'scheduled');
  for(const draft of [draftA,draftB])assert.equal((await f.db.prepare('SELECT is_stale FROM drafts WHERE id=?').bind(draft.id).first())!.is_stale,0);
  assert.equal((await f.db.prepare('SELECT opportunity_id FROM unlinked_replies').first())!.opportunity_id,null);
  // OUT-004: a signed reply from the customer with no reply headers is held for review and changes no schedule, draft or queue.
  const heldBefore=Number((await f.db.prepare('SELECT COUNT(*) n FROM unlinked_replies').first())!.n),bare=new FormData();bare.set('from',`Customer <${a.email}>`);bare.set('subject','Customer reply');bare.set('text','Reply without thread headers');bare.set('headers',`Message-ID: <${createId()}@customer.test>\r\nDate: ${replyDate}`);
  assert.equal((await signedReplies(f.db)(bare)).status,200);
  assert.equal(Number((await f.db.prepare('SELECT COUNT(*) n FROM unlinked_replies').first())!.n),heldBefore+1,'The headerless reply waits for review');assert.equal((await f.db.prepare("SELECT opportunity_id FROM unlinked_replies WHERE body='Reply without thread headers'").first())!.opportunity_id,null,'It is linked to no opportunity');
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM signals').first())!.n,0);assert.deepEqual(await f.db.prepare('SELECT queue_state,queue_reason FROM opportunities WHERE id=?').bind(a.opportunityId).first(),before);
  for(const message of [scheduledA,scheduledB])assert.equal((await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(message.id).first())!.state,'scheduled');
  for(const draft of [draftA,draftB])assert.equal((await f.db.prepare('SELECT is_stale FROM drafts WHERE id=?').bind(draft.id).first())!.is_stale,0);
  const replyId=createId();await f.db.prepare("CREATE TRIGGER test_reply_failure BEFORE INSERT ON unlinked_replies BEGIN SELECT RAISE(ABORT,'Injected reply persistence failure'); END").run();
  assert.equal((await post(`Customer <${a.email.toUpperCase()}>`,replyId)).status,503);assert.equal((await f.db.prepare('SELECT count(*) n FROM signals').first())!.n,0);assert.equal((await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(scheduledA.id).first())!.state,'scheduled');await f.db.prepare('DROP TRIGGER test_reply_failure').run();
  assert.deepEqual((await Promise.all([post(`Customer <${a.email.toUpperCase()}>`,replyId),post(`Customer <${a.email.toUpperCase()}>`,replyId)])).map(response=>response.status),[200,200]);
  assert.equal((await post(`Customer <${a.email.toUpperCase()}>`,replyId,'Conflicting replacement body')).status,200);assert.equal((await f.db.prepare('SELECT count(*) n FROM mail_provider_conflicts').first())!.n,1);
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM signals').first())!.n,1);
  assert.equal((await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(scheduledA.id).first())!.state,'cancelled');assert.equal((await f.db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(scheduledB.id).first())!.state,'scheduled');
  assert.equal((await f.db.prepare('SELECT is_stale FROM drafts WHERE id=?').bind(draftA.id).first())!.is_stale,1);assert.equal((await f.db.prepare('SELECT is_stale FROM drafts WHERE id=?').bind(draftB.id).first())!.is_stale,0);
  assert.equal((await f.db.prepare('SELECT queue_state FROM opportunities WHERE id=?').bind(a.opportunityId).first())!.queue_state,'now');
  // The people who approve the answer read what the customer wrote. An outside seller who may open the same records sees
  // only that a reply came, and a guest's grants never open this page.
  const longId=createId(),longReply=`Yes, <b>go ahead</b>.\r\n${'We start on Monday. '.repeat(20)}The last line counts too.`;
  assert.equal((await post(a.email,longId,longReply)).status,200);
  const owner=await todayApp(f.db,{operatorId:f.actor}),access='/api/v2/access/workspaces/workspace';
  await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
  async function outsider(role:'seller'|'guest'){
   const id=createId();await f.db.prepare('INSERT INTO access_collaborators VALUES(?,?)').bind(id,new Date().toISOString()).run();
   const person=await todayApp(f.db,{operatorId:id});
   const invited=await owner.json<{token:string}>(`${access}/invitations`,{body:{email:`${id.toLowerCase()}@seller.test`,role,expiresAt:new Date(Date.now()+86400000).toISOString()}},200);
   await person.json('/api/v2/access/invitations/accept',{body:{token:invited.token}},200);
   for(const [resourceType,resourceId] of [['opportunity',a.opportunityId],['contact',a.contactId],['contact',b.contactId]])await owner.json(`${access}/grants`,{body:{subjectKind:'operator',subjectId:id,resourceType,resourceId,actions:['graph.read'],fields:['*'],purpose:'Review the deal',expiresAt:null}},200);
   return person;
  }
  const signalId=(await f.db.prepare('SELECT id FROM signals WHERE source_event_id=?').bind(`<${longId}@customer.test>`).first<string>('id'))!;
  type Line={id:string;kind:string;occurredAt:string;recordedAt:string;actorType:string;actorName:string;sourceName:string;payload:Record<string,unknown>};
  const reads=async(who:TodayApp)=>({deal:(await who.json<{opportunity:{timeline:Line[]}}>(`/api/v1/opportunities/${a.opportunityId}`,{},200)).opportunity.timeline.find(line=>line.id===signalId)!,
   records:await Promise.all([`contact/${a.contactId}`,`opportunity/${a.opportunityId}`].map(async path=>JSON.parse((await who.json<{timeline:{id:string;payload_json:string}[]}>(`/api/v1/records/${path}`,{},200)).timeline.find(line=>line.id===signalId)!.payload_json) as Record<string,unknown>))});
  const read=await reads(owner),shared=await reads(await outsider('seller')),guest=await outsider('guest');
  for(const path of [`opportunities/${a.opportunityId}`,`records/contact/${a.contactId}`])assert.equal((await guest.call(`/api/v1/${path}`)).status,403);
  for(const payload of [read.deal.payload,...read.records]){assert.equal(payload.body,longReply);assert.equal(payload.subject,'Customer reply');}
  for(const payload of [shared.deal.payload,...shared.records]){assert.equal(payload.subject,'Customer reply','The outside seller does see that a reply came');assert.equal('body' in payload,false,'but not its words');}
  // The page module brings its stylesheets along; Node has no use for them.
  const hooks=registerHooks({resolve:(specifier,context,next)=>specifier.endsWith('.css')?{url:'data:text/javascript,',shortCircuit:true}:next(specifier,context)});
  const {timelineEntry}=await import('../../src/core/features/operator/ui/record/timeline-entries');hooks.deregister();
  const shown=timelineEntry({line:{...read.deal,signalType:'email.replied'},kind:'opportunity',recordId:a.opportunityId,contactNames:new Map(),reload(){}})!;
  assert.match(String(shown.line),/^“Yes, <b>go ahead<\/b>\.\r\nWe start on Monday\..*…”\nFrom SendGrid authenticated replies$/s);
  const details=renderToStaticMarkup(createElement('div',null,shown.details));
  assert.ok(details.includes('The last line counts too.'));assert.ok(details.includes('&lt;b&gt;go ahead'),'The words are text, never HTML');
  const data=new TestDataRepository(f.db);await data.remove('contact',a.contactId,f.actor);
  assert.equal(JSON.stringify(await owner.json(`/api/v1/opportunities/${a.opportunityId}`,{},200)).includes('We start on Monday'),false,'Erasing the person takes their words off the deal');
  assert.equal((await f.db.prepare('SELECT count(*) n FROM signals').first())!.n,0);assert.equal(JSON.stringify(await data.export()).includes('Actual reply text'),false);
  await contactFollowUpStopProof(f);
 }finally{await f.dispose();}
});
