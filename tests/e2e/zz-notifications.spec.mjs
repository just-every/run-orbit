import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {authenticateOperator} from './operator-session.mjs';
test('NOTIFY-002 direct actions stay silent while another person updates the badge within five seconds and opening persists one read; RECORD-021 a reassigned rep opens the assigned deal once',async({page,context,browser})=>{
 test.setTimeout(90_000);
 const person=await authenticateOperator(context),colleague=await browser.newContext();
 try{
  const assigner=await authenticateOperator(colleague,{colleague:true});
  const origin=`http://127.0.0.1:${process.env.ORBIT_BROWSER_PORT ?? 8722}`,headers={Origin:origin};
  await page.goto('/app/notifications',{waitUntil:'networkidle'});
  const before=await(await page.request.get('/api/v1/notifications')).json(),inventory=await(await page.request.get('/api/v1/workbench')).json(),name=`Notification journey ${Date.now()}`;
  const created=await page.request.post('/api/v1/workbench/opportunities',{headers,data:{title:`Own ${name}`,companyName:name,contactName:'Notification contact',email:`notification-${Date.now()}@example.test`,stageId:inventory.stages[0].id,valueCents:0}});expect(created.status()).toBe(201);
  expect((await(await page.request.get('/api/v1/notifications')).json()).unread).toBe(before.unread);
  const target=await page.request.post('/api/v1/records/opportunity',{headers,data:{title:name,stage_id:inventory.stages[0].id,owner_id:person.operatorId,value_cents:0}});expect(target.status()).toBe(201);
  const {id}=await target.json();
  expect((await(await page.request.get('/api/v1/notifications')).json()).unread).toBe(before.unread);
  const event={type:'meeting.booked',subject:'Another person recorded an enquiry',occurredAt:new Date().toISOString(),eventId:`synthetic-orbit-${Date.now()}`};
  expect((await colleague.request.post(origin+`/api/v1/workbench/opportunities/${id}/events`,{headers,data:event})).status()).toBe(201);
  await expect(page.getByRole('link',{name:`Notifications, ${before.unread+1} unread`})).toBeVisible({timeout:5000});
  const title=page.getByRole('link',{name,exact:true}),item=page.locator('.notification-list--inbox li').filter({has:title}),mark=item.getByRole('button',{name:'Mark read',exact:true});
  await expect(item).toBeVisible();await title.focus();await expect(title).toBeFocused();await expect(mark).toBeInViewport();await mark.focus();await expect(mark).toBeFocused();await expect(mark).toBeEnabled();
  const inbox=await(await page.request.get('/api/v1/notifications')).json();expect(inbox.unread).toBe(inbox.notifications.filter(row=>!row.readAt).length);
  if(process.env.ORBIT_NOTIFICATION_PROOF_DIR){
   await mkdir(process.env.ORBIT_NOTIFICATION_PROOF_DIR,{recursive:true});
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:`${process.env.ORBIT_NOTIFICATION_PROOF_DIR}/notifications-${width}.png`,fullPage:true});
   }
   await page.setViewportSize({width:1440,height:900});
  }
  await title.press('Enter');await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible();
  const readNotification=async()=>(await(await page.request.get('/api/v1/notifications')).json()).notifications.find(row=>row.opportunityTitle===name);
  await expect.poll(async()=>(await readNotification()).readAt).toBeTruthy();
  const notification=await readNotification();expect((await(await page.request.get('/api/v1/notifications')).json()).unread).toBe(before.unread);
  await page.request.post(`/api/v1/notifications/${notification.id}/read`,{headers});expect((await(await page.request.get('/api/v1/notifications')).json()).unread).toBe(before.unread);

  const assignedTitle=`Assigned deal ${Date.now()}`;
  const createDeal=await colleague.request.post(origin+'/api/v1/records/opportunity',{headers,data:{title:assignedTitle,stage_id:inventory.stages[0].id,owner_id:null,value_cents:0}});
  expect(createDeal.status()).toBe(201);
  const assigned=await createDeal.json(),href=`/app/opportunities/${assigned.id}`,api=origin+`/api/v1/records/opportunity/${assigned.id}`;
  const editor=await colleague.newPage();
  await editor.goto(origin+href);
  const owner=editor.getByRole('combobox',{name:'Owner',exact:true});
  const saving=editor.waitForResponse(response=>response.url()===api&&response.request().method()==='PATCH');
  await owner.selectOption(person.operatorId);
  const save=await saving;
  expect(save.ok()).toBe(true);
  const replay=save.request().postDataJSON();
  expect(replay.assignmentId).toBeTruthy();
  await expect.poll(async()=>(await(await colleague.request.get(api)).json()).record.owner_id).toBe(person.operatorId);

  const assignmentNotices=async(request,dealId=assigned.id)=>(await(await request.get(origin+'/api/v1/notifications')).json()).notifications.filter(row=>row.kind==='record.assigned'&&row.opportunityId===dealId);
  const assignment=(await assignmentNotices(page.request))[0];
  expect(assignment).toMatchObject({href,readAt:null,message:`Deal: ${assignedTitle}. Previous owner: Unassigned. Assigned by Notification colleague.`});
  await page.goto('/app/notifications');
  await page.getByRole('combobox',{name:'Notification type'}).selectOption('assignment');
  const assignedLink=page.getByRole('link',{name:assignedTitle,exact:true});
  await expect(assignedLink.locator('../..')).toContainText(assignment.message);
  await assignedLink.click();
  await expect(page).toHaveURL(origin+href);
  await expect(page.getByRole('heading',{name:assignedTitle,exact:true,level:1})).toBeVisible();
  await expect.poll(async()=>(await assignmentNotices(page.request))[0].readAt).toBeTruthy();

  const repeated=await colleague.request.patch(api,{headers,data:replay});
  expect(repeated.status()).toBe(200);
  expect((await repeated.json()).changed).toBe(false);
  await owner.selectOption(assigner.operatorId);
  await expect.poll(async()=>(await(await colleague.request.get(api)).json()).record.owner_id).toBe(assigner.operatorId);
  const unkeyedReplay={changes:replay.changes,base:replay.base};
  expect((await colleague.request.patch(api,{headers,data:unkeyedReplay})).status()).toBe(409);
  await owner.selectOption('');
  await expect.poll(async()=>(await(await colleague.request.get(api)).json()).record.owner_id).toBeNull();
  const delayedReplay=await colleague.request.patch(api,{headers,data:replay});
  expect(delayedReplay.status()).toBe(200);
  expect(await delayedReplay.json()).toMatchObject({changed:false,record:{owner_id:null}});
  expect((await assignmentNotices(page.request)).map(row=>row.id)).toEqual([assignment.id]);
  expect(await assignmentNotices(colleague.request)).toEqual([]);

  const newTitle=`New assigned deal ${Date.now()}`;
  await editor.goto(origin+'/app/opportunities/new');
  await editor.getByLabel('Contact name',{exact:true}).fill('Assigned buyer');
  await editor.getByLabel('Contact email',{exact:true}).fill(`assigned-${Date.now()}@example.test`);
  await editor.getByLabel('Opportunity title',{exact:true}).fill(newTitle);
  await editor.getByRole('combobox',{name:'Owner',exact:true}).selectOption(person.operatorId);
  await editor.getByRole('button',{name:'Save opportunity',exact:true}).click();
  await expect(editor.getByRole('heading',{name:newTitle,exact:true,level:1})).toBeVisible();
  const newHref=new URL(editor.url()).pathname;
  expect(await assignmentNotices(page.request,newHref.split('/').pop())).toEqual([
   expect.objectContaining({href:newHref,readAt:null,message:`Deal: ${newTitle}. Previous owner: Unassigned. Assigned by Notification colleague.`})
  ]);
 }finally{await colleague.close();}
});
