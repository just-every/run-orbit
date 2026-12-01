import {importOwnersBrowserJourney} from './browser-import-owners';
import assert from 'node:assert/strict';
import type {Browser,Page} from '@playwright/test';
import {expect} from '@playwright/test';
import {accessible,watchBrowser} from './browser-observations';

/** Native record ownership and the same bulk review at both supported widths. */
export async function ownershipBrowserJourney(browser:Browser,origin:string,directory:string,cookie:string,receiver:{id:string;cookie:string}) {
 for(const width of [1440,390]) {
  const context=await browser.newContext({baseURL:origin,viewport:{width,height:1000},ignoreHTTPSErrors:true,extraHTTPHeaders:{Cookie:cookie}}),errors=watchBrowser(context),page=await context.newPage();
  try {
   async function create(path:string,body:unknown):Promise<any> {
    const response=await context.request.post(`/api/v1/${path}`,{data:body,headers:{Origin:origin}});assert.ok(response.ok(),await response.text());return response.json();
   }
   const owner={id:receiver.id};
   const company=await create('records/company',{name:`Northstar Manufacturing ${width}`,primary_domain:`northstar-${width}.example`});
   const contact=await create('records/contact',{name:`Morgan Chen ${width}`,email:`synthetic-orbit-buyer-${width}@northstar.example`,job_title:'Operations director',company_id:company.id});
   for(const [kind,id,name]of [['contact',contact.id,`Morgan Chen ${width}`],['company',company.id,`Northstar Manufacturing ${width}`]]) {
    // OR3: a record's one owner is a value on its page; choosing runs the reviewed assignment in one go.
    await page.goto(`/app/${kind==='company'?'companies':'contacts'}/${id}`);
    await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible();
    const details=page.getByTestId('record-details'),ownerField=details.getByLabel('Owner',{exact:true});
    await expect(ownerField).toHaveValue('');
    await ownerField.selectOption(owner.id);
    await expect(details.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
    await expect.poll(async()=>(await(await context.request.get(`/api/v1/records/${kind}/${id}`)).json()).ownership.ownerId).toBe(owner.id);
    await expect(ownerField).toHaveValue(owner.id);
    const ownerEntry=page.locator('li[id^="entry-"]').filter({hasText:'Jordan Reyes'});await expect(ownerEntry).toHaveCount(1);await ownerEntry.getByText('Recorded details',{exact:true}).click();await expect(ownerEntry.getByText('Jordan Reyes',{exact:true}).first()).toBeVisible();
    await accessible(page,`ownership-${kind}-assigned-${width}`,directory);
   }
   await page.goto('/app/contacts');
   await expect(page.getByRole('checkbox',{name:`Select Morgan Chen ${width}`,exact:true})).toBeVisible();
   await page.getByRole('checkbox',{name:`Select Morgan Chen ${width}`,exact:true}).check();
   const review=page.getByRole('region',{name:'Record ownership'});
   await review.getByLabel('New owner',{exact:true}).selectOption('');
   await review.getByRole('button',{name:'Review assignment',exact:true}).click();
   await expect(review.getByRole('button',{name:'Apply assignment',exact:true})).toBeEnabled();
   await accessible(page,`ownership-bulk-review-${width}`,directory);
   await review.getByRole('button',{name:'Apply assignment',exact:true}).click();
   await expect(review.getByRole('button',{name:'Undo assignment',exact:true})).toBeEnabled();
   await review.getByRole('button',{name:'Undo assignment',exact:true}).click();
   await expect(review.getByText('Previous owner restored',{exact:true})).toBeVisible();
   await accessible(page,`ownership-bulk-undone-${width}`,directory);
   const response=await context.request.get(`/api/v1/records/contact/${contact.id}`);assert.equal((await response.json()).ownership.ownerId,owner.id);
   const recipient=await browser.newContext({baseURL:origin,viewport:{width,height:1000},ignoreHTTPSErrors:true,extraHTTPHeaders:{Cookie:receiver.cookie}});
   try {
    const inbox=await recipient.newPage();await inbox.goto('/app/notifications');
    await inbox.getByLabel('Notification type',{exact:true}).selectOption('assignment');
    await expect(inbox.locator('.notification-list').first()).toContainText(`Morgan Chen ${width}`);
    const href=`/app/contacts/${contact.id}`,notifications=await(await recipient.request.get('/api/v1/notifications')).json(),notification=notifications.notifications.find((item:any)=>item.kind==='record.assigned'&&item.href===href);
    assert.ok(notification);assert.equal(notification.recordTitle,`Morgan Chen ${width}`);await inbox.locator('.notification-list--inbox li').filter({has:inbox.locator(`a[href="${href}"]`)}).first().getByRole('link').click();
    await expect(inbox.getByRole('heading',{name:`Morgan Chen ${width}`,exact:true,level:1})).toBeVisible();
    await expect.poll(async()=>(await(await recipient.request.get('/api/v1/notifications')).json()).notifications.find((item:any)=>item.id===notification.id)?.readAt).toBeTruthy();
    await accessible(inbox,`ownership-notifications-${width}`,directory);
   } finally {await recipient.close();}
   await companyContactOwnerJourney(page,origin,directory,width,owner.id);
   await errors.check(directory,`ownership-${width}`);
  } finally {await context.close();}
 }
 await importOwnersBrowserJourney(browser,origin,directory,cookie,receiver);
}

export async function companyContactOwnerJourney(page:Page,origin:string,directory:string,width:number,jordan:string){
 async function request(path:string,method='GET',body?:unknown):Promise<any>{
  const response=await page.request.fetch(`/api/v1/${path}`,{method,data:body,headers:{Origin:origin}});
  assert.ok(response.ok(),await response.text());
  return response.json();
 }
 const settings=await request('settings'),actor=settings.operators.find((operator:any)=>operator.setup_owner===1)?.id;
 assert.ok(actor&&actor!==jordan);
 const company=async(name:string)=>({name,id:(await request('records/company','POST',{name})).id as string});
 const source=await company(`Ownership source ${width}`),destination=await company(`Ownership destination ${width}`),outside=await company(`Ownership outside ${width}`);
 const contact=async(name:string,companyId:string)=>({name,id:(await request('records/contact','POST',{name,company_id:companyId})).id as string});
 const filling=await contact(`Unassigned primary ${width}`,source.id),assigned=await contact(`Assigned primary ${width}`,source.id);
 const moving=await contact(`Moving primary ${width}`,outside.id),secondary=await contact(`Secondary only ${width}`,outside.id);
 const relations=await request(`relationships/contact/${secondary.id}`);
 await request(`relationships/contact/${secondary.id}`,'PUT',{revision:relations.revision,secondaryCompanies:[{companyId:source.id,verified:false}]});
 async function assign(kind:'contact'|'company',id:string,ownerId:string){
  const review=await request('records/ownership/review','POST',{kind,ids:[id],ownerId});
  const result=await request(`records/ownership/${review.id}/apply`,'POST',{});
  assert.equal(result.items[0].applied,true);
 }
 await assign('company',source.id,actor);
 await assign('company',destination.id,jordan);
 await assign('contact',assigned.id,jordan);
 async function ownerOf(id:string){return (await request(`records/contact/${id}`)).ownership.ownerId;}
 assert.equal(await ownerOf(filling.id),null,'owner rules start off');

 const section=page.getByRole('region',{name:'Assign contacts from their company'});
 const modeField=section.getByLabel('Company-to-contact ownership');
 async function openRule(target:{name:string;id:string},mode:'off'|'fill'|'sync'){
  await page.goto('/app/settings/workspace');
  await section.getByRole('searchbox',{name:'Find a company for owner rules',exact:true}).fill(target.name);
  await section.getByRole('button',{name:target.name,exact:true}).click();
  await expect(modeField).toHaveValue(mode);
 }
 const fillRule='Fill unassigned contact owners',syncRule='Always sync primary contact owners';
 async function preview(mode:'fill'|'sync',affected:string[]){
  await modeField.selectOption(mode);
  await section.getByRole('button',{name:'Preview rule',exact:true}).click();
  await expect(section.getByRole('button',{name:'Apply rule',exact:true})).toBeVisible();
  for(const name of affected)await expect(section.getByText(name,{exact:true})).toBeVisible();
  await expect(section.getByText(secondary.name,{exact:true})).toHaveCount(0);
 }
 async function apply(){
  await section.getByRole('button',{name:'Apply rule',exact:true}).click();
  await expect(section.getByRole('status')).toHaveText('Assignment rule saved.');
 }
 async function changeCompanyOwner(id:string,ownerId:string){
  await page.goto(`/app/companies/${id}`);
  const details=page.getByTestId('record-details');
  await details.getByLabel('Owner',{exact:true}).selectOption(ownerId);
  await expect(details.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
 }
 async function move(id:string,company:{name:string;id:string}){
  await page.goto(`/app/contacts/${id}`);
  const details=page.getByTestId('record-details');
  await details.getByLabel('Company',{exact:true}).fill(company.name);
  await details.getByRole('button',{name:company.name,exact:true}).click();
  await expect(details.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
  assert.equal((await request(`relationships/contact/${id}`)).primaryCompany.id,company.id);
 }
 async function readAfterReload(id:string,ownerId:string,rule:string,previousOwnerId:string|null){
  await page.goto(`/app/contacts/${id}`);
  await page.reload();
  await expect(page.getByTestId('record-details').getByLabel('Owner',{exact:true})).toHaveValue(ownerId);
  const {timeline}=await request(`records/contact/${id}`);
  const entry=timeline.find((item:any)=>{
   if(item.kind!=='owner.changed')return false;
   const payload=JSON.parse(item.payload_json);
   return payload.rule===rule&&payload.previous===previousOwnerId&&payload.current===(ownerId||null);
  });
  assert.ok(entry,`Expected ${rule} to record the old and new owners.`);
  await expect(page.locator(`li[id="entry-${entry.id}"] .r-entry-line`)).toHaveText(rule);
 }

 await openRule(source,'off');
 await preview('fill',[filling.name]);
 await expect(section.getByText(assigned.name,{exact:true})).toHaveCount(0);
 assert.equal(await ownerOf(filling.id),null,'the preview does not save owners');
 await accessible(page,`company-contact-owner-fill-${width}`,directory);
 await apply();
 assert.equal(await ownerOf(filling.id),actor);
 assert.equal(await ownerOf(assigned.id),jordan);

 await changeCompanyOwner(source.id,'');
 const late=await contact(`Late primary ${width}`,source.id);
 assert.equal(await ownerOf(late.id),null);
 await changeCompanyOwner(source.id,jordan);
 assert.equal(await ownerOf(filling.id),actor,'fill preserves existing owners');
 await readAfterReload(late.id,jordan,fillRule,null);
 await move(moving.id,source);
 await readAfterReload(moving.id,jordan,fillRule,null);
 assert.equal(await ownerOf(secondary.id),null,'secondary companies do not assign owners');

 await openRule(source,'fill');
 await preview('sync',[filling.name]);
 await accessible(page,`company-contact-owner-sync-${width}`,directory);
 await apply();
 await readAfterReload(filling.id,jordan,syncRule,actor);
 await changeCompanyOwner(source.id,actor);
 await readAfterReload(assigned.id,actor,syncRule,jordan);
 assert.equal(await ownerOf(moving.id),actor);

 await openRule(destination,'off');
 await preview('sync',[]);
 await apply();
 await move(filling.id,destination);
 await readAfterReload(filling.id,jordan,syncRule,actor);
 assert.equal(await ownerOf(assigned.id),actor,'moving a contact does not touch other primary contacts');

 await changeCompanyOwner(source.id,'');
 await readAfterReload(assigned.id,'',syncRule,actor);
 assert.equal(await ownerOf(filling.id),jordan,'clearing a company owner does not touch a different company');
 assert.equal(await ownerOf(secondary.id),null);
 await openRule(source,'sync');
}
