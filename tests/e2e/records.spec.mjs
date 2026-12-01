import {dealQuoteJourney} from './deal-quotes.mjs';
import {erasedContactConsent} from './contact-consent.mjs';
import { test,expect } from '@playwright/test';
import {exerciseRemovalHandover} from './removal-handover.mjs';
import { authenticateOperator } from './operator-session.mjs';
test.use({timezoneId:'Australia/Brisbane'});
test('record creation, edits, manual entries and workspace operator management persist through the interface',async({page,context})=>{
 test.setTimeout(120_000);const session=await authenticateOperator(context);await erasedContactConsent(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));const unique=Date.now();
 // OR3: each kind is created on its own page and opens at its own address; OR4: its values then save as they change.
 await page.goto('/app/companies');await page.getByRole('link',{name:'New company',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill(`Browser account ${unique}`);await page.getByLabel('Website',{exact:true}).fill(`browser-${unique}.example`);await page.getByRole('button',{name:'Create company',exact:true}).click();await expect(page.getByRole('heading',{name:`Browser account ${unique}`,exact:true})).toBeVisible();await expect(page).toHaveURL(/\/app\/companies\/[0-9A-HJKMNP-TV-Z]{26}$/);
 await page.getByRole('link',{name:'Records',exact:true}).click();await page.getByRole('link',{name:'Contacts',exact:true}).click();await page.getByRole('link',{name:'New contact',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill(`Browser contact ${unique}`);await page.getByLabel('Email',{exact:true}).fill(`browser-${unique}@example.test`);await page.getByRole('searchbox',{name:'Company',exact:true}).fill(`Browser account ${unique}`);await page.getByRole('list',{name:'Company: matches'}).getByRole('button').first().click();await page.getByRole('button',{name:'Create contact',exact:true}).click();await expect(page.getByRole('heading',{name:`Browser contact ${unique}`,exact:true})).toBeVisible();
 const details=page.getByTestId('record-details'),saved=()=>expect(details.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
 await expect(details.getByLabel('Phone',{exact:true})).toBeFocused();await details.getByLabel('Phone',{exact:true}).fill('+61 400 123 456');await details.getByLabel('Phone',{exact:true}).press('Enter');await saved();
 for(const [name,value] of [['Owner segment','Independent studio'],['Seats','25']]){await details.getByRole('button',{name:'Add a field',exact:true}).click();await details.getByLabel('Field name',{exact:true}).fill(name);await details.getByLabel('Field name',{exact:true}).press('Enter');const field=details.getByLabel(name,{exact:true});await field.fill(value);await field.press('Enter');await expect(field).toHaveValue(value);}
 await details.getByLabel('Email permission',{exact:true}).selectOption('do_not_contact');await details.getByRole('group',{name:'Confirm change'}).getByRole('button',{name:'Stop mail',exact:true}).click();
 const contactPath=new URL(page.url()).pathname.replace('/app/contacts/','/api/v1/records/contact/');
 await expect.poll(async()=>{const record=(await(await page.request.get(contactPath)).json()).record,custom=JSON.parse(record.custom_fields_json);return [record.phone,record.contactability,custom['Owner segment']??custom.owner_segment,custom.Seats??custom.seats];}).toEqual(['+61 400 123 456','do_not_contact','Independent studio','25']);
 const noteStarted=await page.evaluate(()=>Date.now());await page.getByRole('button',{name:'Add a note',exact:true}).click();await page.getByLabel('Text',{exact:true}).fill('Browser manual note');
 const noteSaved=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname.endsWith('/entries'));
 await page.getByRole('button',{name:'Add note',exact:true}).click();const noteResponse=await noteSaved;expect(noteResponse.ok()).toBe(true);
 const readNote=async id=>{const response=await page.request.get(contactPath);expect(response.ok()).toBe(true);return(await response.json()).timeline.find(entry=>id?entry.id===id:JSON.parse(entry.payload_json).text==='Browser manual note');};
 const savedNote=await readNote();expect(Math.abs(Date.parse(savedNote.occurred_at)-noteStarted)).toBeLessThan(60000);
 await page.goto(contactPath.replace('/api/v1/records/contact/','/app/contacts/'));const note=page.locator('li[id^="entry-"]').filter({hasText:'Browser manual note'});await expect(note).toBeVisible();await expect(note).toHaveCount(1);
 await note.getByText('Edit entry',{exact:true}).click();const edited=page.waitForResponse(response=>response.request().method()==='PUT'&&new URL(response.url()).pathname.includes('/entries/'));
 const text=note.getByLabel('Text',{exact:true});await text.fill('Browser manual note, revised');await text.blur();expect((await edited).ok()).toBe(true);const revised=await readNote(savedNote.id);expect(JSON.parse(revised.payload_json).text).toBe('Browser manual note, revised');expect(revised.occurred_at).toBe(savedNote.occurred_at);
 await expect(details.getByLabel('Email permission',{exact:true})).toHaveValue('do_not_contact');await expect(details.getByLabel('Seats',{exact:true})).toHaveValue('25');if(process.env.RECORDS_SCREENSHOT)await page.screenshot({path:process.env.RECORDS_SCREENSHOT,fullPage:true});
 await page.goto('/app/settings/team');await expect(page.getByRole('heading',{name:'People',exact:true})).toBeVisible();await page.getByLabel('Name',{exact:true}).fill(`Invited ${unique}`);await page.getByLabel('Email',{exact:true}).fill(`operator-${unique}@example.test`);await page.getByRole('button',{name:'Invite',exact:true}).click();const operator=page.locator('.settings-rows li').filter({hasText:`Invited ${unique}`});await expect(operator).toContainText(`operator-${unique}@example.test`);const settings=await(await page.request.get('/api/v1/settings')).json();const invited=settings.operators.find(row=>row.email===`operator-${unique}@example.test`);
 await exerciseRemovalHandover({page,operatorId:invited.id,operatorName:`Invited ${unique}`,receiverId:session.operatorId,contactId:contactPath.split('/').at(-1)});
 await page.getByText(/^Removed \(\d+\)$/).click();await expect(operator).toContainText('Removed');await operator.getByRole('button',{name:'Erase personal details',exact:true}).click();await page.getByRole('dialog',{name:'Erase personal details',exact:true}).getByRole('button',{name:'Erase personal details',exact:true}).click();await expect(page.getByText(`Invited ${unique}`,{exact:true})).toHaveCount(0);await expect(page.getByText(`operator-${unique}@example.test`,{exact:false})).toHaveCount(0);await expect(page.locator('.settings-rows strong').filter({hasText:/^Erased operator$/}).first()).toBeVisible();expect(errors).toEqual([]);
});
test('record summaries show saved fields and QUOTE-001 approves exact deal PDF versions',async({page,context})=>{
 test.setTimeout(120_000);
 page.setDefaultTimeout(15_000);
 await authenticateOperator(context);await page.goto('/app/opportunities');const unique=Date.now(),origin=new URL(page.url()).origin;
 async function create(kind,body){
  const response=await page.request.post(`/api/v1/records/${kind}`,{headers:{Origin:origin},data:body});expect(response.status(),await response.text()).toBe(201);
  const {id}=await response.json(),read=await page.request.get(`/api/v1/records/${kind}/${id}`);expect(read.ok()).toBe(true);return(await read.json()).record;
 }
 const noDomain=await create('company',{name:`No domain ${unique}`}),withDomain=await create('company',{name:`With domain ${unique}`,primary_domain:`summary-${unique}.example`});
 const blocked=await create('contact',{name:`Do not contact ${unique}`,email:`summary-${unique}@example.test`,contactability:'do_not_contact'}),contactable=await create('contact',{name:`Contact ${unique}`,email:`summary-contactable-${unique}@example.test`,contactability:'contactable'});
 const settingsResponse=await page.request.get('/api/v1/settings');expect(settingsResponse.ok()).toBe(true);const settings=await settingsResponse.json(),stage=settings.stages[0];
 const opportunity=await create('opportunity',{title:`Summary opportunity ${unique}`,company_id:withDomain.id,contact_ids:[contactable.id],primary_contact_id:contactable.id,stage_id:stage.id,value_cents:123400});
 expect(noDomain.primary_domain).toBeNull();expect(withDomain.primary_domain).toBe(`summary-${unique}.example`);expect(blocked.contactability).toBe('do_not_contact');expect(contactable.contactability).toBe('contactable');
 expect(opportunity.company_id).toBe(withDomain.id);expect(opportunity.stage_id).toBe(stage.id);expect(opportunity.value_cents).toBe(123400);
 await page.getByRole('link',{name:'Companies',exact:true}).click();
 const owner=page.getByRole('combobox',{name:'Owner',exact:true});
 await expect(owner).toHaveValue('my');await owner.selectOption('unassigned');
 const card=name=>page.locator('.operator-queue-card').filter({has:page.getByRole('heading',{name,exact:true})});
 await expect(card(noDomain.name)).toBeVisible();await expect(card(noDomain.name).locator('p')).toBeEmpty();await expect(card(withDomain.name).locator('p')).toHaveText(withDomain.primary_domain);if(process.env.RECORD_SUMMARY_SCREENSHOT)await page.screenshot({path:process.env.RECORD_SUMMARY_SCREENSHOT,fullPage:true});
 await expect(page.locator('.operator-queue__list')).not.toContainText(/undefined|null/);
 await page.getByRole('link',{name:'Contacts',exact:true}).click();
 await expect(owner).toHaveValue('my');await owner.selectOption('unassigned');
 const blockedMeta=card(blocked.name).locator('p');await expect(blockedMeta).toContainText(blocked.email);await expect(card(contactable.name).locator('p')).toHaveText(contactable.email);
 const blockedParts=(await blockedMeta.innerText()).split(' · ');expect(blockedParts[0]).toBe(blocked.email);expect(blockedParts).toHaveLength(2);expect(blockedParts[1].toLowerCase().replaceAll(' ','_')).toBe(blocked.contactability);
 await expect(page.locator('.operator-queue__list')).not.toContainText(/undefined|null|do_not_contact/);
 await page.getByRole('link',{name:'Opportunities',exact:true}).click();const opportunityMeta=card(opportunity.title).locator('p');
 await expect(opportunityMeta).toContainText(withDomain.name);await expect(opportunityMeta).toContainText(stage.name);await expect(opportunityMeta).toContainText(new Intl.NumberFormat('en-AU',{maximumFractionDigits:0}).format(opportunity.value_cents/100));
 for(const state of [opportunity.lifecycle,opportunity.band,opportunity.queue_state])await expect(opportunityMeta).not.toContainText(new RegExp(`\\b${state}\\b`));
 await expect(page.locator('.operator-queue__list')).not.toContainText(/undefined|null/);
 const buyer=await create('contact',{name:`Quote buyer ${unique}`,email:`quote-${unique}@example.test`,company_id:withDomain.id,contactability:'contactable'});
 const quoteDeal=await create('opportunity',{title:`Quote opportunity ${unique}`,company_id:withDomain.id,contact_ids:[buyer.id],primary_contact_id:buyer.id,stage_id:stage.id,value_cents:123400});
 const otherOpportunity=await create('opportunity',{title:`Other opportunity ${unique}`,company_id:noDomain.id,stage_id:stage.id,value_cents:0});
 await dealQuoteJourney(page,{opportunity:quoteDeal,company:withDomain,recipient:buyer,otherOpportunity,otherContact:blocked,create});
});

test('record editor and workspace settings remain usable at mobile width',async({page,context})=>{await authenticateOperator(context);await page.setViewportSize({width:375,height:812});await page.goto('/app/contacts');await page.getByRole('link',{name:'New contact',exact:true}).click();await expect(page.getByLabel('Name',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);await page.goto('/app/settings/team');await expect(page.getByRole('button',{name:'Invite',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);if(process.env.RECORDS_MOBILE_SCREENSHOT)await page.screenshot({path:process.env.RECORDS_MOBILE_SCREENSHOT,fullPage:true});});
