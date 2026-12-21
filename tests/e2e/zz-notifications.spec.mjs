import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {authenticateOperator} from './operator-session.mjs';
test('NOTIFY-002 direct actions stay silent while another person updates the badge within five seconds and opening persists one read',async({page,context,browser})=>{
 test.setTimeout(90_000);
 const person=await authenticateOperator(context),colleague=await browser.newContext();
 try{
  await authenticateOperator(colleague,{colleague:true});
  const origin=`http://127.0.0.1:${process.env.ORBIT_BROWSER_PORT ?? 8722}`,headers={Origin:origin};
  await page.goto('/app/notifications',{waitUntil:'networkidle'});
  const url=origin+'/api/v1/notifications';
  async function inboxState(){
   const response=await page.request.get(url);
   expect(response.status()).toBe(200);
   return response.json();
  }
  const before=await inboxState(),inventory=await(await page.request.get('/api/v1/workbench')).json(),name=`Notification journey ${Date.now()}`;
  const created=await page.request.post('/api/v1/workbench/opportunities',{headers,data:{title:`Own ${name}`,companyName:name,contactName:'Notification contact',email:`notification-${Date.now()}@example.test`,stageId:inventory.stages[0].id,valueCents:0}});expect(created.status()).toBe(201);
  expect(await inboxState()).toEqual(before);
  const other=await colleague.request.post(origin+'/api/v1/records/opportunity',{headers,data:{title:name,stage_id:inventory.stages[0].id,owner_id:person.operatorId,value_cents:0}});expect(other.status()).toBe(201);
  const {id}=await other.json();
  // Commit just after a poll. Throttle only the browser's next inbox fetches,
  // leaving the real Worker, the colleague's write and the API check untouched.
  const network=await context.newCDPSession(page);
  const poll=await page.waitForResponse(url);
  expect(await poll.json()).toEqual(before);
  await network.send('Network.emulateNetworkConditionsByRule',{offline:false,matchedNetworkConditions:[
   {urlPattern:url,latency:1700,downloadThroughput:-1,uploadThroughput:-1}
  ]});
  const event={type:'meeting.booked',subject:'Another person recorded an enquiry',occurredAt:new Date().toISOString(),eventId:`synthetic-orbit-${Date.now()}`};
  expect((await colleague.request.post(origin+`/api/v1/workbench/opportunities/${id}/events`,{headers,data:event})).status()).toBe(201);
  const started=performance.now();
  const badge=page.getByRole('link',{name:`Notifications, ${before.unread+1} unread`,exact:true});
  const [elapsed,published]=await Promise.all([
   expect(badge).toBeVisible({timeout:5000}).then(()=>performance.now()-started),
   inboxState()
  ]);
  await network.detach();
  expect(elapsed).toBeLessThanOrEqual(5000);
  expect(published.unread).toBe(before.unread+1);
  const notices=published.notifications.filter(row=>row.opportunityId===id);
  expect(notices).toHaveLength(1);
  const [notice]=notices;
  expect(notice).toMatchObject({kind:'opportunity.now',opportunityTitle:name,readAt:null});
  console.log(`NOTIFY-002 ${before.unread} → ${published.unread} unread in ${Math.round(elapsed)} ms`);
  const title=page.getByRole('link',{name,exact:true}),item=page.locator('.notification-list--inbox li').filter({has:title}),mark=item.getByRole('button',{name:'Mark read',exact:true});
  await expect(item).toBeVisible();await title.focus();await expect(title).toBeFocused();await expect(mark).toBeInViewport();await mark.focus();await expect(mark).toBeFocused();await expect(mark).toBeEnabled();
  const inbox=await inboxState();expect(inbox).toEqual(published);expect(inbox.unread).toBe(inbox.notifications.filter(row=>!row.readAt).length);
  if(process.env.ORBIT_NOTIFICATION_PROOF_DIR){
   await mkdir(process.env.ORBIT_NOTIFICATION_PROOF_DIR,{recursive:true});
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:`${process.env.ORBIT_NOTIFICATION_PROOF_DIR}/notifications-${width}.png`,fullPage:true});
   }
   await page.setViewportSize({width:1440,height:900});
  }
  const reads=[];
  page.on('request',request=>{
   if(request.method()==='POST'&&request.url().startsWith(url+'/'))reads.push(request.url());
  });
  await title.press('Enter');await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible();
  const readNotification=async()=>(await inboxState()).notifications.find(row=>row.id===notice.id);
  await expect.poll(async()=>(await readNotification()).readAt).toBeTruthy();
  expect(reads).toEqual([`${url}/${notice.id}/read`]);
  const opened=await inboxState();
  expect(opened.unread).toBe(before.unread);
  expect(opened.notifications.filter(row=>row.id!==notice.id)).toEqual(before.notifications);
  expect((await page.request.post(`${url}/${notice.id}/read`,{headers})).status()).toBe(200);
  expect(await inboxState()).toEqual(opened);
 }finally{await colleague.close();}
});
