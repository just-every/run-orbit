import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assistanceApprovalScreens} from '../agent-door/native-journey.mjs';
import {requestOfflineFixture} from '../../scripts/browser-runtime.mjs';
import {authenticateOperator} from './operator-session.mjs';
test('AI-001 AI-003 exact provider request remains inspectable alongside readable evidence and recipient summaries; provider approval and an unsent agent draft remain inspectable',async({page,context})=>{
 test.setTimeout(180000);const errors=[];page.on('pageerror',error=>errors.push(error.message));await authenticateOperator(context);await page.goto('/app/assistance/01J0000000000000000000000F',{waitUntil:'networkidle'});await expect(page.getByRole('combobox',{name:'Recipient',exact:true})).toBeVisible();const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/assistance/preview'));await page.getByRole('button',{name:'Preview request',exact:true}).click();const preview=await(await response).json();
 await expect(page.getByRole('heading',{name:preview.preview.opportunity.title,exact:true})).toBeVisible();await expect(page.getByLabel('Recipient & goal').getByText(preview.preview.contact.email,{exact:true})).toBeVisible();for(const entry of preview.preview.evidence)await expect(page.locator('.assistance-evidence summary').filter({hasText:entry.subject??entry.type.replaceAll(/[._]/g,' ')})).toBeVisible();await expect(page.getByRole('button',{name:'Generate draft',exact:true})).toBeDisabled();await expect(page.getByText('AI is not configured. A request cannot generate content until the owner configures its provider.')).toBeVisible();
 mkdirSync('verification/ui',{recursive:true});for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await page.screenshot({path:`verification/ui/${width}-assistance-preview.png`,fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);const accessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();expect(accessibility.violations,`${width}px preview accessibility`).toEqual([]);}
 await page.getByText('View complete request',{exact:true}).click();await expect(page.locator('.assistance-complete-fields')).toBeVisible();await expectRequestFields(page.locator('.assistance-complete-fields'),{...preview.preview,contact:{...preview.preview.contact,custom_fields_json:JSON.parse(preview.preview.contact.custom_fields_json)}});const expanded=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();expect(expanded.violations).toEqual([]);await page.screenshot({path:'verification/ui/390-assistance-exact-request.png',fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.getByRole('button',{name:'Revise inputs',exact:false}).click();await expect(page.getByRole('combobox',{name:'Recipient',exact:true})).toBeVisible();expect(errors).toEqual([]);
 await requestOfflineFixture('tests/support/agent-door-ai-browser-source.ts');
 const id=await assistanceApprovalScreens({page});
 await checkProviderChange(page,context,id,preview.preview);
 expect(errors).toEqual([]);
});

async function checkProviderChange(page,context,id,input){
 const get=async path=>{
  const response=await page.request.get(path);
  expect(response.status()).toBe(200);
  return response.json();
 };
 const read=async()=> (await get('/agents/api/approvals/'+id)).approval;
 const usage=async()=> (await get('/api/v1/assistance/usage')).totals;
 const before=await usage();
 const inspect=async()=>{
  const response=await page.request.post('/api/v1/assistance/preview',{
   headers:{Origin:new URL(page.url()).origin},data:{opportunityId:input.opportunity.id,feature:input.feature}
  });
  expect(response.status()).toBe(200);
  const current=await response.json();
  expect(current.preview).toEqual(input);
  return current;
 };
 const current=await inspect(),live=await read();
 expect(current.configured).toBe(true);
 expect(live).toMatchObject({state:'pending',waits_for_you:true});
 const hash=createHash('sha256').update(JSON.stringify(current.preview)).digest('hex');
 for(const value of [current.provider,current.model,hash])expect(live.summary.items).toContainEqual(expect.stringContaining(value));

 // The next operator session restarts the same store without the fixture provider.
 await authenticateOperator(context);
 expect((await inspect()).configured).toBe(false);
 const closed=await read();
 expect(closed).toMatchObject({state:'refused',code:'revision_conflict',waits_for_you:false});
 expect(closed.summary.items).toBeUndefined();
 expect(closed.summary.recipients).toBeUndefined();
 expect(closed.summary.target?.name).toBeUndefined();
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  await page.goto('/agents/approvals/'+id,{waitUntil:'networkidle'});
  const summary=page.locator('[data-approval-summary]');
  await expect(summary).toBeVisible();
  for(const value of [current.provider,current.model,hash,input.opportunity.title])await expect(summary).not.toContainText(value);
  await expect(page.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
  await page.screenshot({path:`verification/ui/${width}-ai-provider-refused.png`,fullPage:true});
 }
 expect(await usage()).toEqual(before);
}

async function expectRequestFields(container,value){
 if(value===null){await expect(container).toHaveText('No value');return;}
 if(Array.isArray(value)){if(!value.length){await expect(container).toHaveText('No items');return;}const rows=container.locator(':scope > ol > li');await expect(rows).toHaveCount(value.length);for(let i=0;i<value.length;i++)await expectRequestFields(rows.nth(i),value[i]);return;}
 if(typeof value==='object'){const rows=container.locator(':scope > dl > div');await expect(rows).toHaveCount(Object.keys(value).length);for(const [key,item]of Object.entries(value)){const exact=container.locator(`:scope > dl > div[data-field="${key}"] > dd`);await expectRequestFields(exact,item);}return;}
 await expect(container).toHaveText(String(value));
}
