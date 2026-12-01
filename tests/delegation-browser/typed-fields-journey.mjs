import {expect} from '@playwright/test';
import {savedDealValueJourney} from './saved-deal-value-journey.mjs';
import AxeBuilder from '@axe-core/playwright';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function typedFieldsJourney(page,contact){const evidence=resolve('.orbit-viewport-evidence/typed-fields');await mkdir(evidence,{recursive:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(/hydration|hydrated|did not match/i.test(message.text()))errors.push(message.text());});
 await page.goto('/app/settings/pipeline');const fields=page.getByRole('region',{name:'Fields',exact:true});await expect(fields.getByRole('combobox',{name:'Field record type'})).toBeVisible();await expect(fields.getByLabel('Field name',{exact:true})).toBeVisible();await fields.getByLabel('Field name',{exact:true}).fill('Synthetic required field');await fields.getByRole('checkbox',{name:'Required',exact:true}).check();
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('field-settings',width,fields,'[aria-labelledby="typed-fields"]');}
 await fields.getByRole('button',{name:'Preview affected records',exact:true}).click();const preview=fields.getByRole('region',{name:'Affected field records',exact:true});await expect(preview).toContainText('Synthetic Calendar Contact: a value is required');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('affected-record-preview',width,fields,'[aria-labelledby="typed-fields"]');}
 await page.route('**/api/v1/settings/custom-fields/confirm',route=>route.abort('failed'),{times:1});await preview.getByRole('button',{name:'Apply reviewed definition',exact:true}).click();const refused=preview.getByRole('alert');await expect(refused).toBeFocused();await expect(fields.getByLabel('Field name',{exact:true})).toHaveValue('Synthetic required field');await refused.getByRole('button',{name:'Retry',exact:true}).click();await expect(fields.getByRole('status')).toBeFocused();await expect(fields.getByRole('button',{name:'Change Synthetic required field',exact:true})).toBeVisible();expect((await definitions()).find(f=>f.label==='Synthetic required field')).toMatchObject({required:1,archived:0});
 // OR4: each value saves on its own; while a required field is empty the server refuses a change, in words, under it.
 const record=async()=>(await page.request.get(`/api/v1/records/contact/${contact}`)).json();
 await page.setViewportSize({width:1440,height:900});await page.goto(`/app/contacts/${contact}`);const details=page.getByTestId('record-details'),job=details.getByLabel('Job title',{exact:true});
 await job.fill('Synthetic buyer');await job.press('Enter');const refusal=details.getByRole('alert').filter({hasText:'Synthetic required field: a value is required.'});await expect(refusal).toBeVisible();await expect(job).toHaveValue('Synthetic buyer');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('refused-save',width,details,'[data-testid="record-details"]');}
 await page.setViewportSize({width:1440,height:900});const required=details.getByLabel('Synthetic required field',{exact:true});await required.fill('Required value');await required.press('Enter');await expect(details.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
 await refusal.getByRole('button',{name:'Retry',exact:true}).click();await expect.poll(async()=>(await record()).record.job_title).toBe('Synthetic buyer');
 // A value typed and then left by the menu's Records link is saved before the next page, with one Timeline line.
 const lines=async()=>(await record()).timeline.filter(entry=>entry.kind==='record.updated'&&String(JSON.parse(entry.payload_json).text??'').includes('Job title')).length;
 const menu=page.getByRole('navigation',{name:'Main menu'});let before=await lines();
 await job.fill('Synthetic buyer lead');await menu.getByRole('link',{name:'Records',exact:true}).click();await page.waitForURL('**/app/opportunities');
 await page.goto(`/app/contacts/${contact}`);await expect(details.getByLabel('Job title',{exact:true})).toHaveValue('Synthetic buyer lead');expect(await lines()).toBe(before+1);
 // With Orbit unreachable a typed value stays in its field with Not saved and Retry; leaving keeps the page with its note;
 // Retry once Orbit answers writes the change once.
 before=await lines();let patches=0;page.on('request',request=>{if(request.method()==='PATCH'&&new URL(request.url()).pathname===`/api/v1/records/contact/${contact}`)patches++;});
 await page.route('**/api/v1/records/**',route=>route.abort('failed'));
 await job.fill('Synthetic buyer offline');await job.press('Enter');const failure=details.getByRole('alert').filter({hasText:'Not saved: Orbit could not be reached.'});await expect(failure).toBeVisible();await expect(job).toHaveValue('Synthetic buyer offline');await expect(failure.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
 await menu.getByRole('link',{name:'Records',exact:true}).click();await expect(page.getByRole('main').getByRole('alert').filter({hasText:'Job title is not saved'})).toBeVisible();await expect(page).toHaveURL(new RegExp(`/app/contacts/${contact}$`));await expect(job).toHaveValue('Synthetic buyer offline');
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('leave-refused',width,page.getByRole('main'),'main');}
 await page.setViewportSize({width:1440,height:900});await page.unroute('**/api/v1/records/**');const sent=patches;
 await failure.getByRole('button',{name:'Retry',exact:true}).click();await expect.poll(async()=>(await record()).record.job_title).toBe('Synthetic buyer offline');expect(await lines()).toBe(before+1);expect(patches).toBe(sent+1);
 await page.goto('/app/settings/pipeline');await fields.getByRole('button',{name:'Change Synthetic required field',exact:true}).click();await fields.getByLabel('Field name',{exact:true}).fill('Synthetic renamed field');await fields.getByRole('button',{name:'Preview affected records',exact:true}).click();await preview.getByRole('button',{name:'Apply reviewed definition',exact:true}).click();await expect(fields.getByRole('button',{name:'Change Synthetic renamed field',exact:true})).toBeVisible();
 await fields.getByRole('button',{name:'Change Synthetic renamed field',exact:true}).click();await fields.getByRole('checkbox',{name:'Archive field',exact:true}).check();await fields.getByRole('button',{name:'Preview affected records',exact:true}).click();await preview.getByRole('button',{name:'Apply reviewed definition',exact:true}).click();await expect(fields.getByRole('button',{name:'Change Synthetic renamed field',exact:true})).toHaveCount(0);
 const renamed=(await definitions()).find(f=>f.label==='Synthetic renamed field');expect(renamed).toMatchObject({archived:1});const history=fields.getByRole('listitem').filter({hasText:'Synthetic renamed field',has:page.locator('details')}).locator('details');await history.locator('summary').click();const revisions=history.getByRole('listitem');await expect(revisions).toHaveCount(3);for(const label of ['Synthetic required field','Synthetic renamed field'])await expect(revisions.filter({hasText:label})).not.toHaveCount(0);const saved=await (await page.request.get(`/api/v1/settings/custom-fields/history?kind=contact&fieldKey=${renamed.field_key}`)).json();for(const [index,revision] of saved.revisions.entries()){expect(revision.changedBy).toBeTruthy();await expect(revisions.nth(index)).toContainText(revision.changedBy);}
 for(const width of [1440,390]){await page.setViewportSize({width,height:width===390?844:900});await proof('archived-definition-history',width,fields,'[aria-labelledby="typed-fields"]');}
 // Saved lists reopen their real filters, chosen archived columns and sort in a fresh page.
 await page.setViewportSize({width:1440,height:900});await page.goto('/app/contacts?owner=all');
 const savedViews=page.getByRole('region',{name:'Saved record views',exact:true});await savedViews.locator('summary').click();
 // The native column catalog arrives after the server-rendered controls hydrate.
 // Wait for its read before typing, then let the debounced search reach the URL.
 await expect(savedViews.getByRole('checkbox',{name:'Synthetic renamed field (archived, read-only)',exact:true})).toBeVisible();
 await page.getByRole('searchbox',{name:'Search records and timeline'}).fill('Synthetic Calendar Contact');
 await page.waitForURL(url=>url.searchParams.get('q')==='Synthetic Calendar Contact');
 await savedViews.getByLabel('View name',{exact:true}).fill('Synthetic contact view');await savedViews.getByLabel('View visibility',{exact:true}).selectOption('workspace');
 await savedViews.getByLabel('Sort column',{exact:true}).selectOption('name');await savedViews.getByLabel('Sort direction',{exact:true}).selectOption('desc');
 await savedViews.getByRole('checkbox',{name:'Synthetic renamed field (archived, read-only)',exact:true}).check();await savedViews.getByRole('checkbox',{name:'Email',exact:true}).uncheck();await expect(savedViews.getByLabel('View name',{exact:true})).toHaveValue('Synthetic contact view');await savedViews.getByRole('button',{name:'Save new view',exact:true}).click();await expect(savedViews.getByRole('status')).toHaveText('View saved.');
 const viewId=await savedViews.getByLabel('Saved view',{exact:true}).inputValue();expect(viewId).toBeTruthy();
 await page.goto('/app/opportunities');await page.goto('/app/contacts');await savedViews.getByLabel('Saved view',{exact:true}).selectOption(viewId);await savedViews.locator('summary').click();
 await expect(page.getByRole('searchbox',{name:'Search records and timeline'})).toHaveValue('Synthetic Calendar Contact');await expect(savedViews.getByLabel('Sort direction',{exact:true})).toHaveValue('desc');await expect(savedViews.getByLabel('View visibility',{exact:true})).toHaveValue('workspace');await expect(savedViews.getByRole('checkbox',{name:'Synthetic renamed field (archived, read-only)',exact:true})).toBeChecked();
 const savedRow=page.locator('.records-list li').filter({has:page.getByRole('heading',{name:'Synthetic Calendar Contact',exact:true})});await expect(savedRow.locator('dt').filter({hasText:'Synthetic renamed field (archived, read-only)'})).toBeVisible();await expect(savedRow).toContainText('Required value');await expect(savedViews.getByRole('checkbox',{name:'Email',exact:true})).not.toBeChecked();await expect(savedRow.locator('dt').filter({hasText:'Email'})).toHaveCount(0);const savedContact=await record();expect(savedContact.record.email).toBeTruthy();await expect(savedRow).not.toContainText(savedContact.record.email);
 // Reopening in place refreshes definition metadata changed through another native door.
 for(const archived of [false,true]){const input={kind:'contact',fieldKey:renamed.field_key,label:renamed.label,valueType:renamed.value_type,required:Boolean(renamed.required),unique:Boolean(renamed.is_unique),options:JSON.parse(renamed.options_json),archived};const previewResponse=await page.request.post('/api/v1/settings/custom-fields/preview',{headers:{Origin:new URL(page.url()).origin},data:input});expect(previewResponse.status()).toBe(200);const review=await previewResponse.json();const confirmed=await page.request.post('/api/v1/settings/custom-fields/confirm',{headers:{Origin:new URL(page.url()).origin},data:{input,reviewHash:review.reviewHash,confirmed:true}});expect(confirmed.status()).toBe(200);await savedViews.getByRole('button',{name:'Reopen saved view',exact:true}).click();await expect(savedViews.getByRole('checkbox',{name:archived?'Synthetic renamed field (archived, read-only)':'Synthetic renamed field',exact:true})).toBeChecked();}
 const currentHeaders={Origin:new URL(page.url()).origin},addedResponse=await page.request.post('/api/v1/records/contact',{headers:currentHeaders,data:{name:'Synthetic Calendar Contact added after opening'}});expect(addedResponse.status()).toBe(201);const added=await addedResponse.json();await savedViews.getByRole('button',{name:'Reopen saved view',exact:true}).click();await expect(page.locator('.records-list>li')).toHaveCount(2);const removed=await page.request.delete(`/api/v1/records/contact/${added.id}`,{headers:currentHeaders,data:{confirmed:true}});expect(removed.status()).toBe(200);await savedViews.getByRole('button',{name:'Reopen saved view',exact:true}).click();await expect(page.locator('.records-list>li')).toHaveCount(1);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await proof('saved-filtered-view',width,page.getByRole('main'),'main');}
 await page.setViewportSize({width:1440,height:900});await page.goto('/app/settings/pipeline');
 await fields.getByRole('button',{name:'Restore Synthetic renamed field',exact:true}).click();await preview.getByRole('button',{name:'Apply reviewed definition',exact:true}).click();await expect(fields.getByRole('button',{name:'Change Synthetic renamed field',exact:true})).toBeVisible();expect((await definitions()).find(f=>f.label==='Synthetic renamed field')).toMatchObject({archived:0});await savedDealValueJourney(page);
 await createWithTypedFields(page,contact);
 expect(errors).toEqual([]);
 async function definitions(){return (await (await page.request.get('/api/v1/settings/custom-fields?kind=contact')).json()).fields;}
 async function proof(name,width,region,selector){expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const axe=await new AxeBuilder({page}).include(selector).analyze();expect(axe.violations.filter(v=>['serious','critical'].includes(v.impact))).toEqual([]);await region.screenshot({path:`${evidence}/${name}-${width}.png`});}
}

async function createWithTypedFields(page,contact){
 await page.goto('/app/settings/pipeline');
 const fields=page.getByRole('region',{name:'Fields',exact:true});
 const recordType=fields.getByRole('combobox',{name:'Field record type'});
 await recordType.selectOption('company');
 await expect(fields.getByRole('button',{name:'Change Synthetic renamed field'})).toHaveCount(0);
 await fields.getByLabel('Field name',{exact:true}).fill('Deployment environment');
 await fields.getByLabel('Field type',{exact:true}).selectOption('picklist');
 await fields.getByLabel('Picklist options').fill('Ambient warehouse\nCold storage');
 await fields.getByRole('button',{name:'Preview affected records'}).click();
 await fields.getByRole('button',{name:'Apply reviewed definition'}).click();
 await expect(fields.getByRole('button',{name:'Change Deployment environment'})).toBeVisible();

 await page.goto('/app/companies/new');
 await page.getByLabel('Name',{exact:true}).fill('Synthetic warehouse operator');
 await page.getByLabel('Deployment environment',{exact:true}).selectOption('Cold storage');
 await page.getByRole('button',{name:'Create company',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/companies\/[0-9A-HJKMNP-TV-Z]{26}$/);
 await expect(page.getByLabel('Deployment environment',{exact:true})).toHaveValue('Cold storage');
 await page.goto('/app/companies?owner=all&q=Cold%20storage');
 await expect(page.locator('.records-list>li')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'Synthetic warehouse operator'})).toBeVisible();

 await page.goto('/app/contacts/new');
 await page.getByLabel('Name',{exact:true}).fill('Synthetic site engineer');
 await page.getByLabel('Synthetic renamed field',{exact:true}).fill('Site safety lead');
 await page.getByRole('button',{name:'Create contact',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/contacts\/[0-9A-HJKMNP-TV-Z]{26}$/);
 await expect(page.getByLabel('Synthetic renamed field',{exact:true})).toHaveValue('Site safety lead');

 const headers={Origin:new URL(page.url()).origin};
 const settings='/api/v1/settings/custom-fields';
 const input={kind:'opportunity',fieldKey:'safety_review',label:'Safety review complete',valueType:'boolean',options:[],required:true,unique:false,archived:false};
 const preview=await page.request.post(settings+'/preview',{headers,data:input});
 expect(preview.status()).toBe(200);
 const {reviewHash}=await preview.json();
 const applied=await page.request.post(settings+'/confirm',{headers,data:{input,reviewHash,confirmed:true}});
 expect(applied.status()).toBe(200);
 await page.goto(`/app/opportunities/new?contact=${contact}`);
 await page.getByLabel('Opportunity title',{exact:true}).fill('Synthetic warehouse pilot');
 await page.getByLabel('Safety review complete',{exact:true}).selectOption('false');
 await page.getByRole('button',{name:'Save opportunity',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/opportunities\/[0-9A-HJKMNP-TV-Z]{26}$/);
 await expect(page.getByLabel('Safety review complete',{exact:true})).toHaveValue('false');
}
