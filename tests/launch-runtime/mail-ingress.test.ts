import {isolateBrowserTemp} from '../support/browser-temp.mjs';
isolateBrowserTemp();
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHmac,generateKeyPairSync,sign} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {isolatedDatabase} from '../support/isolated-database';
import {availablePort} from '../support/available-port';
import {createDependencies} from '../support/dependencies';
import {RecordsRepository} from '../../src/core/features/records/repository';
import {WorkbenchRepository} from '../../src/core/features/workbench/repository';
import {OutreachRepository} from '../../src/core/features/workbench/outreach-repository';
import {ApprovalRepository} from '../../src/core/features/outreach/approval-repository';
import {createId} from '../../src/core/shared/ids';
import {signRelayBody} from '../../src/base/sendgrid-event-relay/crypto';
import {publicIdentity} from '../../src/core/platform/public-rate-limit';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {identityVarArgs} from '../support/worker-identity.mjs';

import {verifyManagedRelay} from './managed-relay';
import {verifyCompanyRelay} from './company-relay';

test('emitted Worker threads managed receipts, checks signed outcomes, replies and opt-out, verifies each provider before its separate limit, shows a signed bounce as the message outcome, and supports the reviewed native do-not-contact clear',async()=>{
 // Keep managed submissions and their callbacks separate from the saturated buckets.
 await verifyManagedRelay();
 await verifyCompanyRelay();
 const fixture=await isolatedDatabase(),port=await availablePort(),origin=`http://127.0.0.1:${port}`,secret=crypto.randomUUID()+crypto.randomUUID(),keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=keys.publicKey.export({type:'spki',format:'der'}).toString('base64');
 let worker:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
 try{
  const db=fixture.db,actor=createId(),deps=createDependencies(db);await deps.auth.ensureOperator({id:actor,email:'runtime-operator@orbit.test',displayName:'Runtime operator'});await deps.workspace.ensureWorkspace({name:'Runtime',timezone:'UTC',currency:'USD',workingHours:{},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});const session=await deps.auth.createSession(actor);
  const contact=await new RecordsRepository(db).save('contact',{name:'Runtime suppressed contact',email:'runtime-customer@orbit.test',contactability:'do_not_contact'},actor);
  // One approved message SendGrid accepted; its signed bounce must become the message's visible outcome.
  const stage=createId();await deps.workspace.ensurePipelineStage({id:stage,name:'Lead',position:0});
  const opportunity=await new WorkbenchRepository(db).createOpportunity({title:'Runtime outreach',companyName:'Runtime Co',contactName:'Runtime buyer',email:'runtime-buyer@orbit.test',stageId:stage,valueCents:0},actor);
  const buyer=await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?').bind(opportunity.id).first<{contact_id:string}>();
  const draft=await new OutreachRepository(db).createDraft(opportunity.id,{contactId:buyer!.contact_id,subject:'Runtime subject',body:'Runtime body'},actor),approval=new ApprovalRepository(db);
  const message=await approval.approve(draft.id,1,actor,{quietHoursConfirmation:(await approval.preview(draft.id)).localTime});await new OutreachRepository(db).settle(message.id,actor,'accepted','runtime-receipt',null);
  // A connected tool, by its secret alone.
  const encryption='22'.repeat(32),tool=createId(),toolSecret=crypto.randomUUID(),connectedAt=new Date().toISOString();
  await db.prepare("INSERT INTO signal_sources(id,name,type,enabled,secret_ciphertext,created_at,updated_at) VALUES(?,'Runtime tool','signed_webhook',1,?,?,?)").bind(tool,await createSourceSecurity({ORBIT_ENCRYPTION_KEY:encryption})!.seal(toolSecret),connectedAt,connectedAt).run();
  // Leave one signed request, five signed mails and one unproven request in each of the coming minutes.
  const ip='launch-provider-test',now=Date.now();for(const time of [0,1,2,3,4].map(minutes=>now+minutes*60000)){
   for(const [bucket,count]of [[`signed-signals:${Math.floor(time/60000)}`,599],[`signed-mail:${Math.floor(time/60000)}`,596],[`public:${await publicIdentity(new Request(origin,{headers:{'CF-Connecting-IP':ip}}),time)}`,299]] as const)await db.prepare('INSERT INTO public_rate_limits VALUES(?,?,?)').bind(bucket,count,time+180000).run();
  }
  await fixture.close();
  // Generated credentials live in a private disposable file, never process arguments or logs.
  const secretsFile=join(fixture.directory,'provider.env');await writeFile(secretsFile,`ORBIT_ENCRYPTION_KEY=${encryption}\nRER_MAIL_RELAY_SECRET=${secret}\nSENDGRID_WEBHOOK_PUBLIC_KEY=${publicKey}\nSENDGRID_PARSE_PUBLIC_KEY=${publicKey}\n`,{mode:0o600});
  worker=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config','dist/server/wrangler.json','--local','--persist-to',fixture.directory,'--port',String(port),'--inspector-port','0','--env-file',secretsFile,...identityVarArgs(origin)],{stdio:['ignore','pipe','pipe'],env:{...Object.fromEntries(['PATH','HOME','TMPDIR','USER','LANG','LC_ALL'].flatMap(name=>process.env[name]?[[name,process.env[name]!]]:[])),CI:'1',WRANGLER_SEND_METRICS:'false'}});
  worker.stdout!.resume();worker.stderr!.resume();let ready=false;for(let i=0;i<300;i++){try{if((await fetch(origin+'/health')).ok){ready=true;break;}}catch{}if(worker.exitCode!==null)break;await new Promise(resolve=>setTimeout(resolve,100));}assert.equal(ready,true,'Emitted Worker becomes healthy');
  const session_=`__Host-orbit_session=${session.token}`,api=async(path:string)=>{const response=await fetch(origin+'/api/v1/workbench'+path,{headers:{Cookie:session_}});assert.equal(response.status,200);return response.json() as any;};
  assert.equal((await api(`/opportunities/${opportunity.id}/messages`)).messages[0].state,'accepted');assert.equal((await api('/delivery-outcomes')).lastEventAt,null,'No signed delivery event has arrived yet');
  // The limits count by the minute, so what follows starts early in one.
  const left=60000-Date.now()%60000;if(left<40000)await new Promise(resolve=>setTimeout(resolve,left+100));
  const timestamp=String(Math.floor(Date.now()/1000)),body='[]',relayHeaders={'CF-Connecting-IP':ip,'x-rer-mail-timestamp':timestamp,'x-rer-mail-signature':await signRelayBody(secret,timestamp,body)};
  const relay=(signature=relayHeaders['x-rer-mail-signature'])=>fetch(origin+'/api/v1/mail/events/relay',{method:'POST',headers:{...relayHeaders,'x-rer-mail-signature':signature},body});
  assert.equal((await relay('forged')).status,401);assert.equal((await relay('forged')).status,429);
  const signal=(door:string,headers={})=>fetch(origin+'/api/v1/signals/'+door,{method:'POST',headers:{'CF-Connecting-IP':ip,...headers},body:'{}'});
  for(const door of [tool,'unknown','zoom','mailchimp/unknown'])assert.equal((await signal(door)).status,429,`An unproven ${door} request spends its sender's own allowance`);
  const signed={'X-Orbit-Timestamp':timestamp,'X-Orbit-Signature':createHmac('sha256',toolSecret).update(timestamp+'.{}').digest('hex')};
  assert.equal((await signal(tool,signed)).status,200,'A connected tool is still heard in the same minute');assert.equal((await signal(tool,signed)).status,429,'Connected tools share their own limit');
  assert.equal((await relay()).status,200,'A valid relay survives saturated unsigned and connected-tool buckets');
  const item={sg_event_id:createId(),event:'bounce',type:'bounce',reason:'550 5.1.1 Address does not exist',timestamp:Number(timestamp),email:'runtime-buyer@orbit.test',rer_product:'orbit',rer_delivery_id:message.idempotency_key};
  const bounce=JSON.stringify([{...item,sg_event_id:createId(),email:'other@orbit.test'},item,item,{...item,event:'delivered'}]);
  const signature=sign('sha256',Buffer.from(timestamp+bounce),keys.privateKey).toString('base64');
  const direct=await fetch(origin+'/api/v1/mail/events/sendgrid',{method:'POST',headers:{'CF-Connecting-IP':ip,'X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':signature},body:bounce});
  assert.equal(direct.status,200);
  assert.deepEqual(await direct.json(),{accepted:true,results:['conflict','applied','duplicate-of-applied','conflict'].map((outcome,index)=>({index,outcome}))});
  const outcomes=await api('/delivery-outcomes');assert.equal(outcomes.connected,true);assert.ok(outcomes.lastEventAt,'Settings shows the last signed delivery event');
  const sent=await api(`/opportunities/${opportunity.id}/messages`);assert.equal(sent.outcomesTracked,true);assert.equal(sent.messages[0].state,'bounced');assert.equal(sent.messages[0].failure,'550 5.1.1 Address does not exist');
  const form=new FormData();form.set('from','unmatched@customer.test');form.set('text','Runtime genuine reply');form.set('headers',`Message-ID: <${createId()}@customer.test>\r\nDate: ${new Date().toUTCString()}`);const request=new Request(origin+'/api/v1/mail/events/reply',{method:'POST',body:form}),raw=Buffer.from(await request.arrayBuffer());
  assert.equal((await fetch(request.url,{method:'POST',headers:{'CF-Connecting-IP':ip,'Content-Type':request.headers.get('Content-Type')!,'X-Twilio-Email-Event-Webhook-Timestamp':timestamp,'X-Twilio-Email-Event-Webhook-Signature':sign('sha256',Buffer.concat([Buffer.from(timestamp),raw]),keys.privateKey).toString('base64')},body:raw})).status,200);
  assert.equal((await relay()).status,200);const limited=await relay();assert.equal(limited.status,429);assert.ok(Number(limited.headers.get('Retry-After'))>0);
  browser=await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']});const context=await browser.newContext({extraHTTPHeaders:{Cookie:`__Host-orbit_session=${session.token}`}}),page=await context.newPage();
  // OR3: the deal's Activity states each message in its own line, the provider's words included.
  await page.goto(origin+`/app/opportunities/${opportunity.id}`);const bounced=page.getByTestId('record-activity').locator('li').filter({hasText:'bounced'});await expect(bounced).toHaveCount(1);await expect(bounced).toContainText('550 5.1.1 Address does not exist');
  await page.goto(origin+'/app/contacts');await page.locator('.records-list a').filter({has:page.getByRole('heading',{name:'Runtime suppressed contact',exact:true})}).click();
  // Email permission: back to Contactable is the reviewed clear, asking once under the field.
  const permission=page.getByTestId('record-details').getByLabel('Email permission',{exact:true});assert.equal(await permission.inputValue(),'do_not_contact');
  // They asked for no email: recorded beside the mark, which stays.
  const review=page.getByRole('group',{name:'Confirm change',exact:true}),details=page.getByTestId('record-details');
  await details.getByRole('button',{name:'They asked for no email',exact:true}).click();await expect(review).toContainText('They stay Do not contact.');await review.getByRole('button',{name:'Record it',exact:true}).click();await expect(details.getByText(/^They asked for no email on /)).toBeVisible();await expect(permission).toHaveValue('do_not_contact');
  await permission.selectOption('contactable');await expect(review).toContainText('runtime-customer@orbit.test');await expect(review.getByRole('button',{name:'Clear do-not-contact',exact:true})).toBeFocused();await review.getByRole('button',{name:'Clear do-not-contact',exact:true}).click();await expect(review).toHaveCount(0);await expect(permission).toHaveValue('contactable');
  await expect.poll(async()=>((await (await fetch(origin+`/api/v1/records/contact/${contact.id}`,{headers:{Cookie:`__Host-orbit_session=${session.token}`}})).json()) as any).record.contactability).toBe('contactable');
  const result=await fetch(origin+`/api/v1/records/contact/${contact.id}`,{headers:{Cookie:`__Host-orbit_session=${session.token}`}});assert.equal(result.status,200);assert.equal((await result.json() as any).record.contactability,'contactable');
 }finally{
  await browser?.close();if(worker&&worker.exitCode===null){const exited=once(worker,'exit');worker.kill('SIGTERM');await exited;}await fixture.dispose();
 }
});
