import {expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function callingJourney(page,calling){
 const evidence=resolve(process.env.ORBIT_CALL_EVIDENCE??'.orbit-viewport-evidence/calling');await mkdir(evidence,{recursive:true});
 page.on('requestfailed',request=>console.error('Calling browser request failed',new URL(request.url()).pathname,request.failure()?.errorText));
 const errors=[],expectedConsoleErrors=[];page.on('pageerror',e=>errors.push({text:e.message,url:'pageerror'}));page.on('console',m=>{if(m.type()==='error')errors.push({text:m.text(),url:m.location().url});});
 // Twilio is a row in Settings › Integrations; its connection opens in place under the row.
 await page.goto('/app/settings/integrations');
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'Connect Zoom',exact:true}).click();
 const zoom=page.getByRole('region',{name:'Zoom meetings',exact:true});await expect(zoom.getByRole('status')).toContainText('Unresolved setup');await expect(zoom.getByLabel('Zoom client secret',{exact:true})).toHaveValue('');
 const zoomAxe=await new AxeBuilder({page}).include('[aria-labelledby="zoom-settings"]').analyze();expect(zoomAxe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await zoom.screenshot({path:`${evidence}/zoom-unconnected-${width}.png`});}
 await page.setViewportSize({width:1440,height:900});
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'Connect Slack',exact:true}).click();
 const slack=page.getByRole('region',{name:'Slack sales notices',exact:true}),declaration=slack.getByLabel('Slack connector declaration',{exact:true});
 await expect(declaration).toBeVisible();await expect(slack.getByLabel('Bot token',{exact:true})).toHaveValue('');await expect(slack.getByLabel('Slack app signing secret',{exact:true})).toHaveValue('');
 const setup=await(await page.request.get('/api/v1/settings/slack')).json();expect(setup.installation).toBeNull();
 for(const scope of setup.declaration.scopes)await expect(declaration.locator('code').filter({hasText:scope.name}).first()).toBeVisible();
 for(const callback of Object.values(setup.declaration.callbacks))await expect(declaration.locator('code').filter({hasText:callback.url})).toBeVisible();
 for(const field of setup.declaration.allowedFields)await expect(declaration).toContainText(field.label);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const result=await new AxeBuilder({page}).include('[aria-labelledby="slack-settings"]').analyze();expect(result.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);await slack.screenshot({path:`${evidence}/slack-declaration-${width}.png`});}
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'Connect Slack',exact:true}).click();await page.getByRole('button',{name:'Open Twilio',exact:true}).click();
 const settings=page.getByRole('region',{name:'Twilio calling',exact:true});
 await expect(settings.getByRole('status').filter({hasText:'Twilio connected'})).toBeVisible();
 await expect(settings.getByLabel('Auth token',{exact:true})).toHaveValue('');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('calling-connected',width,settings);}
 await mailchimpJourney();
 const origin=new URL(page.url()).origin;
 const response=await page.request.post('/api/v1/records/contact',{headers:{Origin:origin},data:{name:'Synthetic Orbit Caller',email:['synthetic-orbit-302','example.test'].join(String.fromCharCode(64)),phone:'+12025550103'}});
 expect(response.status(),await response.text()).toBe(201);const contact=await response.json();
 // A call from a number no contact has waits on Review until the owner matches it.
 await page.goto('/app/review');const held=page.getByRole('region',{name:'Calls without a contact',exact:true});
 await held.getByRole('searchbox',{name:'Find a contact',exact:true}).fill('Synthetic Orbit Caller');
 await expect(held.getByRole('option',{name:'Synthetic Orbit Caller',exact:true})).toHaveCount(1);await held.getByLabel('Match held call',{exact:true}).selectOption(contact.id);await held.getByRole('button',{name:'Confirm call match',exact:true}).click();await expect(held).toHaveCount(0);
 // OR3: Log a call opens in the contact's Activity; its Call button shows once Twilio is connected.
 await page.goto(`/app/contacts/${contact.id}`);await page.getByRole('button',{name:'Log a call',exact:true}).click();
 const call=page.getByRole('region',{name:'Call with Twilio',exact:true});
 await call.getByRole('button',{name:'Call',exact:true}).click();
 await expect(call.getByRole('heading',{name:'Review exact call'})).toBeVisible();
 await expect(call).toContainText('+12025550103');await expect(call).toContainText('+12025550101');await expect(call).toContainText('+12025550102');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('contact-call-review',width,call);}
 await call.getByText('Call log',{exact:true}).click();await expect(call).toContainText('Twilio inbound call: completed');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('contact-call-log',width,call);}
 await call.getByRole('button',{name:'Cancel call',exact:true}).click();
 await expect(call.getByRole('button',{name:'Confirm and call once'})).toHaveCount(0);
 const dialPath=`/api/v1/calls/contacts/${contact.id}/dial`,attempts=call.getByRole('list',{name:'Call attempts',exact:true});
 await call.getByRole('button',{name:'Call',exact:true}).click();
 let refusalConsole=page.waitForEvent('console',{predicate:message=>message.type()==='error'&&message.location().url===origin+dialPath&&/^Failed to load resource:.*\b502\b/.test(message.text())});
 let dialResponse=page.waitForResponse(response=>new URL(response.url()).pathname===dialPath&&response.request().method()==='POST');
 await call.getByRole('button',{name:'Confirm and call once',exact:true}).click();
 const failed=await dialResponse;expect(failed.status()).toBe(502);expect(await failed.json()).toMatchObject({status:'failed',providerErrorCode:21217});{const message=await refusalConsole;expectedConsoleErrors.push({text:message.text(),url:message.location().url});}
 await expect(call.getByRole('alert')).toContainText(/Twilio refused the call.*21217/);await expect(call.getByRole('alert')).toContainText('No call was created');
 await expect(call.getByRole('button',{name:'Confirm and call once',exact:true})).toHaveCount(0);
 await expect(attempts.getByRole('listitem')).toHaveCount(1);await expect(attempts.getByRole('listitem')).toContainText(/Call failed.*Twilio code 21217/);
 expect(calling.provider.submissions).toBe(1);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('contact-call-refused',width,call);}
 calling.provider.status=503;calling.provider.code=21217;
 await call.getByRole('button',{name:'Call',exact:true}).click();
 refusalConsole=page.waitForEvent('console',{predicate:message=>message.type()==='error'&&message.location().url===origin+dialPath&&/^Failed to load resource:.*\b502\b/.test(message.text())});
 dialResponse=page.waitForResponse(response=>new URL(response.url()).pathname===dialPath&&response.request().method()==='POST');
 await call.getByRole('button',{name:'Confirm and call once',exact:true}).click();
 const uncertain=await dialResponse;expect(uncertain.status()).toBe(502);expect(await uncertain.json()).toMatchObject({status:'uncertain'});{const message=await refusalConsole;expectedConsoleErrors.push({text:message.text(),url:message.location().url});}
 await expect(call.getByRole('alert')).toContainText(/Check Twilio before placing another call/);
 await expect(call.getByRole('button',{name:'Confirm and call once',exact:true})).toHaveCount(0);
 await expect(attempts.getByRole('listitem')).toHaveCount(2);await expect(attempts.getByRole('listitem').filter({hasText:/outcome unknown/})).toContainText(/Check Twilio/);
 expect(calling.provider.submissions).toBe(2);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('contact-call-uncertain',width,call);}
 const outcomes=['no-answer','busy','canceled','failed'];
 for(const outcome of outcomes){const sid='CA'+crypto.randomUUID().replaceAll('-','');expect(await callback(sid,2,outcome)).toEqual({replay:false,held:false});expect(await callback(sid,2,outcome)).toEqual({replay:true});expect(await callback(sid,1,'ringing')).toEqual({replay:false,held:false});}
 await page.reload();await page.getByRole('button',{name:'Log a call',exact:true}).click();await call.getByText('Call log',{exact:true}).click();
 const log=call.locator('details');
 for(const outcome of outcomes)await expect(log.getByRole('listitem').filter({hasText:`Twilio outbound-dial call: ${outcome}`})).toHaveCount(1);
 await expect(log.getByRole('listitem').filter({hasText:/Twilio .* call:/})).toHaveCount(5);await expect(log.getByRole('listitem').filter({hasText:'Twilio outbound-dial call: ringing'})).toHaveCount(0);
 await expect(attempts.getByRole('listitem')).toHaveCount(2);await expect(attempts.getByRole('listitem').filter({hasText:/Call failed/})).toContainText('21217');await expect(attempts.getByRole('listitem').filter({hasText:/outcome unknown/})).toBeVisible();
 await expect(call.getByRole('button',{name:'Confirm and call once',exact:true})).toHaveCount(0);expect(calling.provider.submissions).toBe(2);
 const loggedResponse=await page.evaluate(async path=>{const response=await fetch(path);return {status:response.status,body:await response.json()};},`/api/v1/calls/contacts/${contact.id}/log`);expect(loggedResponse.status).toBe(200);const logged=loggedResponse.body;expect(logged.calls).toHaveLength(5);expect(logged.attempts.map(({state,provider_error_code})=>({state,provider_error_code}))).toEqual(expect.arrayContaining([{state:'failed',provider_error_code:21217},{state:'uncertain',provider_error_code:null}]));expect(logged.attempts).toHaveLength(2);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('contact-call-terminal-log',width,call);}
 const workspace=await (await page.request.get('/api/v1/settings')).json(),dealResponse=await page.request.post('/api/v1/records/opportunity',{headers:{Origin:origin},data:{title:'Synthetic reviewed calling deal',stage_id:workspace.stages[0].id,value_cents:0,contact_ids:[contact.id],primary_contact_id:contact.id}});expect(dealResponse.status(),await dealResponse.text()).toBe(201);const deal=await dealResponse.json();
 await page.goto(`/app/opportunities/${deal.id}`);await page.getByRole('button',{name:'Log a call',exact:true}).click();await call.getByRole('button',{name:'Call',exact:true}).click();await expect(call.getByRole('heading',{name:'Review exact call'})).toBeVisible();await call.getByText('Call log',{exact:true}).click();await expect(call).toContainText('Twilio inbound call: completed');
 for(const outcome of outcomes)await expect(call.locator('details').getByRole('listitem').filter({hasText:`Twilio outbound-dial call: ${outcome}`})).toHaveCount(1);await expect(attempts.getByRole('listitem')).toHaveCount(2);expect(calling.provider.submissions).toBe(2);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('deal-call-review',width,call);}
 await page.goto('/app/settings/integrations');await page.getByRole('button',{name:'Open Twilio',exact:true}).click();await expect(settings.getByRole('button',{name:'Disconnect Twilio',exact:true})).toBeVisible();
 await settings.getByRole('button',{name:'Disconnect Twilio',exact:true}).click();
 await expect(settings.getByRole('status').filter({hasText:'Unresolved setup'})).toBeVisible();
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('calling-unconnected',width,settings);}
 await page.goto('/app/settings/team');const policy=page.getByRole('region',{name:'Sign-in',exact:true});await expect(policy.getByRole('option',{name:/auth · https/})).toHaveCount(1);
 await policy.getByLabel('Email domain',{exact:true}).fill('example.com');await policy.getByLabel('Required provider',{exact:true}).selectOption('auth');await policy.getByRole('group',{name:'Confirm change'}).getByRole('button',{name:'Require it',exact:true}).click();await expect(policy).toContainText('example.com → auth');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const axe=await new AxeBuilder({page}).include('[aria-labelledby="sign-in-policy"]').analyze();expect(axe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);await policy.screenshot({path:`${evidence}/sign-in-policy-${width}.png`});}
 await page.goto('/signin?notice=oidc_admission_denied');await expect(page.getByRole('alert')).toContainText('Provider sign-in was refused.');
 // The styled sign-in page keeps a strict CSP, so axe's own stylesheet fetch and inline probes log CSP errors; those are the tool's, not the page's.
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const before=errors.length;const axe=await new AxeBuilder({page}).analyze();errors.length=before;expect(axe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);await page.screenshot({path:`${evidence}/refused-sign-in-${width}.png`,fullPage:true});}
 expect(calling.provider.submissions).toBe(2);expect(errors).toEqual(expectedConsoleErrors);
 async function mailchimpJourney(){
  const edge=calling.mailchimp;if(!edge)return;
  await page.getByRole('button',{name:'Connect Mailchimp',exact:true}).click();
  const card=page.getByRole('region',{name:'Mailchimp audience handoff',exact:true});
  await page.setViewportSize({width:1440,height:900});
  await card.getByLabel('Mailchimp API key',{exact:true}).fill('synthetic-orbit-browser-us1');await card.getByRole('button',{name:'Check key and connect',exact:true}).click();
  await card.getByRole('button',{name:'Load audiences',exact:true}).click();await card.getByRole('button',{name:'Use this audience',exact:true}).click();
  await expect(card.getByRole('status').filter({hasText:'Unresolved setup'})).toContainText('Mailchimp has not checked');
  await expect(card.getByRole('button',{name:'Preview handoff',exact:true})).toHaveCount(0);
  await mailchimpScreens('mailchimp-unverified');
  await page.setViewportSize({width:1440,height:900});edge.validationEnabled=true;
  await card.getByRole('button',{name:'Check connection',exact:true}).click();await expect(page.getByRole('button',{name:'Open Mailchimp',exact:true})).toBeVisible();await expect(card.getByRole('status').filter({hasText:'Connected'})).toBeVisible();
  await expect(card.getByRole('link',{name:'Open the audience in Mailchimp',exact:true})).toHaveAttribute('href','https://us1.admin.mailchimp.com/lists/members?id=4242');
  await mailchimpScreens('mailchimp-connected');
  await page.setViewportSize({width:1440,height:900});edge.pingStatus=401;
  const failedConsole=page.waitForEvent('console',{predicate:message=>message.type()==='error'&&message.location().url===calling.origin+'/api/v1/settings/mailchimp/check'&&/^Failed to load resource:.*\b409\b/.test(message.text())});
  await card.getByRole('button',{name:'Check connection',exact:true}).click();
  {const message=await failedConsole;expectedConsoleErrors.push({text:message.text(),url:message.location().url});}
  await expect(page.getByRole('button',{name:'Connect Mailchimp',exact:true})).toBeVisible();await expect(card.getByRole('status').filter({hasText:'Unresolved setup'})).toContainText('Mailchimp refused the API key');
  await mailchimpScreens('mailchimp-refused');
  await page.setViewportSize({width:1440,height:900});edge.pingStatus=200;
  const api=async(path,method='GET',body)=>{const response=await page.request.fetch('/api/v1/'+path,{method,headers:{Origin:calling.origin},...(body===undefined?{}:{data:body})});expect(response.status(),await response.text()).toBe(200);return response.json();};
  await api('settings/mailchimp/connect','POST',{apiKey:'synthetic-orbit-browser-us1'});await api('settings/mailchimp/audience','PUT',{audienceId:'synthlist1'});
  const contacts=[];
  for(const label of ['queued','uncertain','paused']){
   const email=[`synthetic-orbit-scheduled-${label}`,'example.test'].join(String.fromCharCode(64)),response=await page.request.post('/api/v1/records/contact',{headers:{Origin:calling.origin},data:{name:`Synthetic scheduled ${label}`,email}});expect(response.status()).toBe(201);const contact=await response.json();contacts.push({...contact,email});
   await api(`marketing/mailchimp/consents/${contact.id}`,'POST',{source:'Synthetic explicit signup',basis:'Product news agreed at signup',confirmed:true});
  }
  const preview=await api('marketing/mailchimp/preview?fields=name');await api('marketing/mailchimp/handoffs','POST',{fields:preview.fields,previewDigest:preview.digest,operationId:crypto.randomUUID()});
  const removals=()=>edge.calls.filter(call=>call.path.endsWith('/actions/delete-permanent')).length;
  edge.faults.set(edge.md5(contacts[1].email),0);await api(`records/contact/${contacts[1].id}`,'DELETE',{confirmed:true});
  edge.faults.set(edge.md5(contacts[1].email),0);edge.faults.set(edge.md5(contacts[0].email),429);await api(`records/contact/${contacts[0].id}`,'DELETE',{confirmed:true});
  const waiting=(await api('settings/mailchimp')).deletions;expect(waiting.map(item=>item.state).sort()).toEqual(['queued','uncertain']);const before=removals();
  const tick=await calling.scheduled();expect(tick.outcome).toBe('ok');
  expect(removals()).toBe(before+2);expect((await api('settings/mailchimp')).deletions.every(item=>item.state==='deleted')).toBe(true);
  edge.faults.set(edge.md5(contacts[2].email),0);await api(`records/contact/${contacts[2].id}`,'DELETE',{confirmed:true});await api('settings/mailchimp/disconnect','POST',{});
  const paused=removals();expect((await calling.scheduled()).outcome).toBe('ok');expect(removals()).toBe(paused);expect((await api('settings/mailchimp')).deletions.some(item=>item.state==='paused')).toBe(true);
  await api('settings/mailchimp/connect','POST',{apiKey:'synthetic-orbit-browser-us1'});await api('settings/mailchimp/audience','PUT',{audienceId:'synthlist1'});
  expect((await calling.scheduled()).outcome).toBe('ok');expect(removals()).toBe(paused);const held=(await api('settings/mailchimp')).deletions.find(item=>item.state==='held');expect(held).toBeTruthy();
  await api(`settings/mailchimp/deletions/${held.id}/retry`,'POST',{});expect(removals()).toBe(paused+1);expect((await api('settings/mailchimp')).deletions.every(item=>item.state==='deleted')).toBe(true);
  await page.goto('/app/settings/integrations');await page.getByRole('button',{name:'Open Twilio',exact:true}).click();
  async function mailchimpScreens(name){for(const width of [1440,390]){await page.setViewportSize({width,height:900});await card.screenshot({path:`${evidence}/${name}-${width}.png`,style:'.mailchimp-webhook { visibility: hidden !important; }'});}const axe=await new AxeBuilder({page}).include('[aria-labelledby="mailchimp-settings"]').analyze();expect(axe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);}
 }
 async function callback(sid,sequence,status){const url=calling.origin+'/api/v1/calls/twilio/events',form=new URLSearchParams({AccountSid:calling.accountSid,CallSid:sid,SequenceNumber:String(sequence),Direction:'outbound-dial',From:'+12025550101',To:'+12025550103',CallStatus:status,CallDuration:'0'}),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(calling.token),{name:'HMAC',hash:'SHA-1'},false,['sign']),raw=url+[...form.keys()].sort().map(name=>name+form.get(name)).join(''),signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))).toString('base64'),response=await calling.fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':signature},body:form});expect(response.status,await response.clone().text()).toBe(200);return response.json();}
 async function proof(name,width,region){await expect(region).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const result=await new AxeBuilder({page}).include((name.startsWith('contact')||name.startsWith('deal'))?'[aria-label="Call with Twilio"]':'[aria-labelledby="calling-settings"]').analyze();expect(result.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);await region.screenshot({path:`${evidence}/${name}-${width}.png`});}
}
