import {expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function calendarJourney(page,data){
 const evidence=resolve(process.env.ORBIT_CALENDAR_EVIDENCE??'.orbit-viewport-evidence/calendar-writeback');await mkdir(evidence,{recursive:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 let authorization;
 // Playwright routing skips redirected requests. CDP intercepts only the provider edge.
 const edge=await page.context().newCDPSession(page);
 edge.on('Fetch.requestPaused',async event=>{
  authorization=new URL(event.request.url);
  await edge.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from('<!doctype html><html lang="en"><title>Provider edge</title><link rel="icon" href="data:,"><h1>Provider authorization received</h1></html>').toString('base64')});
 });
 await edge.send('Fetch.enable',{patterns:[{urlPattern:'https://accounts.google.com/o/oauth2/v2/auth*',requestStage:'Request'},{urlPattern:'https://login.microsoftonline.com/*/oauth2/v2.0/authorize*',requestStage:'Request'}]});
 try{
 for(const provider of ['google','microsoft']){
  const google=provider==='google',name=google?'Google':'Microsoft',writeScope=google?'calendar.events':'Calendars.ReadWrite';
  const readScopes=google?['gmail.readonly','calendar.readonly']:['Mail.Read','Calendars.Read'];
  for(const writeback of [false,true]){
   await page.goto(`/app/settings/capture/connect/${provider}?step=5`);
   const form=page.getByRole('form',{name:`Connect ${name}`,exact:true});
   await form.getByLabel('Client ID',{exact:true}).fill('synthetic-orbit-client');
   await form.getByLabel('Client secret',{exact:true}).fill('synthetic-orbit-1');
   await form.getByLabel('Name this connection').fill(`Sales ${name} calendar`);
   const consent=form.getByRole('checkbox',{name:`Allow reviewed calendar writeback (${writeScope})`,exact:true});await expect(consent).not.toBeChecked();
   if(writeback)await consent.check();
   const permissions=form.getByRole('list',{name:'Requested permissions',exact:true});
   await expect(permissions.locator('code')).toHaveText([...readScopes,...(writeback?[writeScope]:[])]);
   for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof(`${provider}-consent-${writeback?'writeback':'read-only'}`,width,form,'.capture-key-form');}
   authorization=undefined;
   const starting=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1/capture/oauth/${provider}/start`&&response.request().method()==='POST');
   await form.getByRole('button',{name:`Connect ${name}`,exact:true}).click();
   const started=await starting;expect(started.status()).toBe(303);const target=new URL(started.headers().location,started.url());
   expect(target.origin,target.searchParams.get('error')??'the form must reach its provider').toBe(google?'https://accounts.google.com':'https://login.microsoftonline.com');
   await expect(page.getByRole('heading',{name:'Provider authorization received',exact:true})).toBeVisible();
   expect(authorization.origin).toBe(google?'https://accounts.google.com':'https://login.microsoftonline.com');
   const scopes=[...readScopes,...(writeback?[writeScope]:[])].map(scope=>google?'https://www.googleapis.com/auth/'+scope:scope);
   expect(authorization.searchParams.get('scope').split(/\s+/).sort()).toEqual([...scopes,...(google?[]:['offline_access'])].sort());
  }
 }
 await page.setViewportSize({width:1440,height:900});
 // The existing-source form alone offers the independent Gmail send grant.
 await page.goto('/app/settings/capture/connect/google?step=5&source='+data.mailboxSource);
 const sendForm=page.getByRole('form',{name:'Reconnect Google',exact:true}),sendConsent=sendForm.getByRole('checkbox',{name:'Allow reviewed mailbox sending (gmail.send)',exact:true});
 await expect(sendConsent).not.toBeChecked();await sendConsent.check();
 await expect(sendForm.getByRole('list',{name:'Requested permissions'}).locator('code')).toHaveText(['gmail.readonly','calendar.readonly','gmail.send']);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('google-send-consent',width,sendForm,'.capture-key-form');}
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/app/settings/capture/connect/microsoft?step=5&source='+data.scopeSources.find(source=>source.provider==='microsoft').id);
 const microsoftForm=page.getByRole('form',{name:'Reconnect Microsoft',exact:true});await expect(microsoftForm).toContainText('Microsoft mailbox sending is unavailable');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('microsoft-send-boundary',width,microsoftForm,'.capture-key-form');}
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/app/drafts/'+data.mailboxDraft);
 const approval=page.locator('#send-approval');await approval.getByLabel('Sending mailbox',{exact:true}).selectOption(data.mailboxSource);
 await expect(approval).toContainText('Sending mailbox: '+data.mailboxAddress);await expect(approval).toContainText('Synthetic signature.');
 await expect(approval.getByRole('button',{name:'Approve and send exact revision',exact:true})).toBeEnabled();
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('gmail-send-as-review',width,approval,'#send-approval');}
 await page.setViewportSize({width:1440,height:900});
 for(const source of data.scopeSources){
  const card=page.locator(`#capture-source-${source.id}`),scope=card.locator('.capture-source-scope');
  const showScope=async navigate=>{
   const [options]=await Promise.all([
    page.waitForResponse(async response=>{
     if(new URL(response.url()).pathname!==`/api/v1/capture/sources/${source.id}/options`||response.request().method()!=='GET')return false;
     return response.status()!==200||!(await response.json()).continuation;
    }),
    navigate(),
   ]);
   expect(options.status()).toBe(200);
   await expect(scope.getByRole('button',{name:'Save selected scope',exact:true})).toBeVisible();
  };
  await showScope(()=>page.goto('/app/settings/capture'));
  await expect(scope.getByLabel('Start date',{exact:true})).toHaveValue(data.savedWindow.start.slice(0,10));
  await expect(scope.getByLabel('End date',{exact:true})).toHaveValue(data.savedWindow.end.slice(0,10));
  await scope.getByLabel('Start date',{exact:true}).fill('2025-01-01');
  await scope.getByLabel('End date',{exact:true}).fill('2028-01-01');
  await expect(card.getByRole('button',{name:'Save scope before syncing',exact:true})).toBeDisabled();
  const saved=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1/capture/sources/${source.id}/scope`&&response.request().method()==='POST');
  await scope.getByRole('button',{name:'Save selected scope',exact:true}).click();expect((await saved).status()).toBe(200);
  await showScope(()=>page.reload());
  await expect(scope.getByLabel('Start date',{exact:true})).toHaveValue('2025-01-01');
  await expect(scope.getByLabel('End date',{exact:true})).toHaveValue('2028-01-01');
  const response=await page.request.get('/api/v1/capture/sources');expect(response.status()).toBe(200);
  expect((await response.json()).sources.find(item=>item.id===source.id).scope).toEqual({mail:{folders:['INBOX']},calendars:['calendar'],calendarWindow:{start:'2025-01-01T00:00:00.000Z',end:'2028-01-01T00:00:00.000Z'}});
  expect(await scope.locator('input[name="folders"]:checked').evaluateAll(inputs=>inputs.map(input=>input.value))).toEqual(['INBOX']);
  expect(await scope.locator('input[name="calendars"]:checked').evaluateAll(inputs=>inputs.map(input=>input.value))).toEqual(['calendar']);
  for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof(`${source.provider}-extended-read-window`,width,scope,`#capture-source-${source.id} .capture-source-scope`);}
  await page.setViewportSize({width:1440,height:900});
  data.redirectSource(source.provider,true);
  try{expect((await page.request.get(`/api/v1/capture/sources/${source.id}/options`)).status()).toBe(503);expect(data.unexpectedRequests).toEqual([]);}finally{data.redirectSource(source.provider,false);}
  expect((await page.request.get(`/api/v1/capture/sources/${source.id}/options`)).status()).toBe(200);
 }
 const writebackLoaded=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1/capture/writeback/records/contact/${data.contact}`);
 // OR3: the contact's Activity opens Plan a meeting in place; the planner shows while a consented calendar exists.
 await page.goto(`/app/contacts/${data.contact}`);await page.getByRole('button',{name:'Plan a meeting',exact:true}).click();expect((await writebackLoaded).status()).toBe(200);const panel=page.getByRole('region',{name:'Plan a meeting',exact:true});await expect(panel).toContainText('Provider edited the meeting.');
 const meeting=panel.getByRole('listitem').filter({hasText:data.currentMeeting.title});
 const original=meeting.locator('details').filter({has:page.getByText('Original invitation',{exact:true})});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});
  await expect(meeting).toContainText('Updated from Google');
  await assertMeeting(meeting,data.currentMeeting);
  await proof('provider-conflict',width,panel);
  await proof('provider-current-details',width,panel);
  await original.getByText('Original invitation',{exact:true}).click();
  await assertMeeting(original,data.originalMeeting);
  await proof('provider-original-invitation',width,panel);
  await original.getByText('Original invitation',{exact:true}).click();
  await panel.getByLabel('Meeting',{exact:true}).selectOption(data.writebackId);
  await expect(panel.getByLabel('Meeting title',{exact:true})).toHaveValue(data.currentMeeting.title);
  await expect(panel.getByLabel('Invitation message',{exact:true})).toHaveValue(data.currentMeeting.message);
  await expect(panel.getByLabel('Exact attendee emails',{exact:true})).toHaveValue(data.currentMeeting.attendees.join('\n'));
  await expect(panel.getByLabel(/^Start \(/)).toHaveValue(localInput(data.currentMeeting.start));
  await expect(panel.getByLabel(/^End \(/)).toHaveValue(localInput(data.currentMeeting.end));
  await proof('provider-current-form',width,panel);
 }
 await panel.getByLabel('Meeting',{exact:true}).selectOption('');await panel.getByLabel('Calendar connection',{exact:true}).selectOption(data.source);await panel.getByLabel('Calendar',{exact:true}).selectOption('calendar');await panel.getByLabel('Meeting title',{exact:true}).fill('Synthetic invitation review');await panel.getByLabel('Invitation message',{exact:true}).fill('Review the exact rollout invitation.');await panel.getByLabel('Exact attendee emails',{exact:true}).fill('synthetic-orbit-calendar@example.test');await panel.getByLabel(/^Start \(/).fill('2026-11-02T15:00');await panel.getByLabel(/^End \(/).fill('2026-11-02T15:30');await panel.getByRole('button',{name:'Review invitation',exact:true}).click();
 const review=panel.getByRole('region',{name:'Invitation review',exact:true});await expect(review).toContainText('synthetic-orbit-calendar@example.test');await expect(review).toContainText('Review the exact rollout invitation.');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('invitation-review',width,panel);}
 await review.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(review).toHaveCount(0);expect(errors).toEqual([]);
 }finally{await edge.send('Fetch.disable');await edge.detach();}
 function localInput(instant){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:data.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
 }
 async function assertMeeting(region,meeting){for(const value of [meeting.title,meeting.message,meeting.start,meeting.end,...meeting.attendees])await expect(region).toContainText(value);}
 async function proof(name,width,region,selector='[aria-label="Plan a meeting"]'){await expect(region).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const axe=await new AxeBuilder({page}).include(selector).analyze();expect(axe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);if(selector==='.capture-key-form')await page.screenshot({path:`${evidence}/${name}-${width}.png`,fullPage:true});else await region.screenshot({path:`${evidence}/${name}-${width}.png`});}
}
