import {workflowOutcomesBrowserJourney} from './workflow-outcomes-journey.mjs';
import {workflowValuesBrowserJourney} from './workflow-values-journey.mjs';
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {join} from 'node:path';
import {request} from './operator-fixture.mjs';

/** Configure and inspect the real owner workflow surface using the native installation. */
export async function workflowBrowserJourney({page,fixture,origin,directory},width){
 await page.setViewportSize({width,height:900});await page.goto(origin+'/app/settings/pipeline');
 await pipelineCreationJourney(page);
 const settings=page.locator('.workflows-settings');await expect(settings.getByRole('heading',{name:'Workflows',exact:true})).toBeVisible();
 await settings.getByRole('button',{name:'New workflow',exact:true}).click();
 await settings.getByLabel('Workflow name',{exact:true}).fill('Prepare account review');
 await settings.locator('.workflows-editor').getByLabel('Field',{exact:true}).fill('title');
 await settings.getByLabel('Value',{exact:true}).fill('Account review ready');
 await settings.getByLabel(/^Trigger/).selectOption('activity_logged');
 await settings.getByLabel(/^Activity type/).selectOption('meeting');
 await expect(settings.getByLabel(/^Activity type/)).toHaveValue('meeting');
 await settings.getByRole('heading',{name:'Workflows',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:join(directory,`workflow-activity-editor-${width}.png`)});
 await settings.getByLabel(/^Trigger/).selectOption('record_changed');
 await settings.getByRole('heading',{name:'Workflows',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:join(directory,`workflow-editor-${width}.png`)});
 await settings.getByRole('button',{name:'Preview changes',exact:true}).click();
 await expect(settings.getByRole('region',{name:'Workflow activation preview'})).toBeVisible();
 await expect(settings.getByRole('region',{name:'Workflow activation preview'})).toContainText('Operator review opportunity');
 await expect(settings.getByRole('region',{name:'Workflow activation preview'})).toContainText('Account review ready');
 await settings.getByRole('button',{name:'Activate reviewed version',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:join(directory,`workflow-preview-${width}.png`),fullPage:false});
 await settings.getByRole('button',{name:'Activate reviewed version',exact:true}).click();
 await expect(settings.getByRole('status').filter({hasText:'Workflow activated'})).toBeVisible();
 const activeWorkflow=(await request(page,'/api/workflows',undefined,'GET')).workflows.find(workflow=>workflow.name==='Prepare account review');
 // Editing a selected active workflow must keep one editor while the save and
 // immediate preview finish, including after choosing the workflow again.
 await settings.getByLabel(/^Choose workflow/).selectOption(activeWorkflow.id);
 await expect(settings.getByLabel('Workflow name',{exact:true})).toHaveCount(1);
 const beforeDraft=await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET');
 const draftSaved=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/workflows/${activeWorkflow.id}`&&response.request().method()==='POST');
 await settings.getByLabel(/^Trigger/).selectOption('record_created');
 await settings.getByRole('button',{name:'Preview changes',exact:true}).click();
 const draftResponse=await draftSaved;assert.equal(draftResponse.status(),200);
 const {workflow:triggerDraft}=await draftResponse.json();
 assert.equal(triggerDraft.version,activeWorkflow.version+1);
 assert.equal(triggerDraft.definition.trigger.kind,'record_created');
 await expect(settings.getByLabel('Workflow name',{exact:true})).toHaveCount(1);
 await expect(settings.getByRole('region',{name:'Workflow activation preview'})).toBeVisible();
 await expect(settings.getByRole('button',{name:'Preview changes',exact:true})).toBeEnabled();
 await expect(settings.getByText('Saving draft…',{exact:true})).toHaveCount(0);
 await expect(settings.getByRole('button',{name:'Working…',exact:true})).toHaveCount(0);
 const previewedDraft=(await request(page,'/api/workflows',undefined,'GET')).workflows.find(workflow=>workflow.id===activeWorkflow.id);
 assert.equal(previewedDraft.version,triggerDraft.version);
 assert.equal(previewedDraft.activeVersion,activeWorkflow.activeVersion);
 assert.equal(previewedDraft.status,'draft');
 assert.deepEqual((await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET')).record,beforeDraft.record);
 for(let selection=0;selection<2;selection++){
  await settings.getByLabel(/^Choose workflow/).selectOption('');
  await expect(settings.getByLabel('Workflow name',{exact:true})).toHaveCount(0);
  await settings.getByLabel(/^Choose workflow/).selectOption(activeWorkflow.id);
  await expect(settings.getByLabel('Workflow name',{exact:true})).toHaveCount(1);
  await expect(settings.getByLabel(/^Trigger/)).toHaveValue('record_created');
 }
 await settings.getByRole('button',{name:'Preview changes',exact:true}).click();
 await expect(settings.getByRole('region',{name:'Workflow activation preview'})).toBeVisible();
 assert.equal((await request(page,'/api/workflows',undefined,'GET')).workflows.find(workflow=>workflow.id===activeWorkflow.id).version,triggerDraft.version,'reselection and preview do not create extra versions');
 await settings.getByLabel('Value',{exact:true}).fill('Draft must not run');
 await expect.poll(async()=>{
  const saved=(await request(page,'/api/workflows',undefined,'GET')).workflows.find(workflow=>workflow.id===activeWorkflow.id);
  return saved.definition.actions[0].value;
 }).toBe('Draft must not run');
 await expect(settings.getByRole('status').filter({hasText:'Saved'})).toBeVisible();
 await page.goto(origin+'/app/settings/pipeline');await settings.getByLabel(/^Choose workflow/).selectOption(activeWorkflow.id);
 await expect(settings.getByLabel('Value',{exact:true})).toHaveValue('Draft must not run');
 await expect(settings.getByText(`Version ${activeWorkflow.activeVersion} is active`,{exact:true})).toBeVisible();
 const savedDraft=(await request(page,'/api/workflows',undefined,'GET')).workflows.find(workflow=>workflow.id===activeWorkflow.id);
 assert.equal(savedDraft.status,'draft');assert.ok(savedDraft.version>activeWorkflow.version);
 assert.equal(savedDraft.activeVersion,activeWorkflow.activeVersion);
 assert.deepEqual((await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET')).record,beforeDraft.record);
 await settings.getByRole('heading',{name:'Workflows',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:join(directory,`workflow-saved-draft-${width}.png`)});
 const current=await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET');
 await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,{...current.record,title:'Account review candidate',custom_fields:JSON.parse(current.record.custom_fields_json)},'PUT');
 await settings.getByRole('button',{name:'Execution history',exact:true}).click();
 await settings.getByRole('button',{name:'Process due runs',exact:true}).click();
 const run=settings.getByRole('region',{name:'Execution history',exact:true}).locator('details.workflows-card').filter({hasText:'Prepare account review'}).first();
 await expect(run).toContainText('Completed');
 const record=await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET');assert.equal(record.record.title,'Account review ready');
 await run.locator('summary').first().click();await expect(run.getByText('Trigger and source evidence',{exact:true})).toBeVisible();
 await page.screenshot({path:join(directory,`workflow-execution-${width}.png`),fullPage:false});
 await run.getByRole('button',{name:'Undo applied changes',exact:true}).click();
 // Undo emits a record-change event. Its loop-stopped run can become the first
 // row, so read the retained Undone outcome rather than whichever row is newest.
 const undone=settings.getByRole('region',{name:'Execution history',exact:true}).locator('details.workflows-card').filter({hasText:'Prepare account review'}).filter({has:page.locator(':scope > summary').filter({hasText:'Undone'})});
 await expect(undone).toHaveCount(1);
 await expect(undone.locator(':scope > summary').getByText('Undo inspected every recorded write',{exact:true})).toBeVisible();
 assert.equal((await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET')).record.title,'Account review candidate','Undo restores the title written by this workflow');
 await settings.getByRole('button',{name:'Approvals',exact:true}).click();await expect(settings.getByText('No changes are waiting for approval.',{exact:true})).toBeVisible();await page.screenshot({path:join(directory,`workflow-approvals-${width}.png`),fullPage:false});
 const workflows=await request(page,'/api/workflows',undefined,'GET');for(const workflow of workflows.workflows)await request(page,`/api/workflows/${workflow.id}/pause`,{});
 const material=await request(page,'/api/workflows',{name:'Review the account budget',definition:{trigger:{kind:'record_changed',recordType:'opportunity'},conditions:[{field:'title',operator:'equals',value:'Budget request'}],actions:[{kind:'set',field:'value_cents',value:625000}],delayMinutes:0,order:0}});
 const review=await request(page,`/api/workflows/${material.workflow.id}/preview`,{});await request(page,`/api/workflows/${material.workflow.id}/activate`,{previewId:review.previewId});const budget=await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET');await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,{...budget.record,title:'Budget request',custom_fields:JSON.parse(budget.record.custom_fields_json)},'PUT');await request(page,'/api/workflows/process',{});
 await page.goto(origin+`/app/opportunities/${fixture.opportunityId}`);const approval=page.getByRole('region',{name:'Workflow changes needing your approval'});await expect(approval).toBeVisible();await expect(approval).toContainText('Review the account budget');await approval.scrollIntoViewIfNeeded();await page.screenshot({path:join(directory,`workflow-record-approval-${width}.png`)});await approval.getByRole('button',{name:'Accept change',exact:true}).click();await expect(approval.getByRole('status')).toContainText('Accepted');assert.equal((await request(page,`/api/v1/records/opportunity/${fixture.opportunityId}`,undefined,'GET')).record.value_cents,625000);await request(page,'/api/workflows/process',{});await request(page,`/api/workflows/${material.workflow.id}/pause`,{});
 await page.goto(origin+'/app/settings/pipeline');
 const presentation=await settings.evaluate(root=>{const visible=Array.from(root.querySelectorAll('*')).filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');return {small:visible.filter(el=>Array.from(el.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim())&&parseFloat(getComputedStyle(el).fontSize)<13).map(el=>el.tagName),icons:visible.filter(el=>['BUTTON','A'].includes(el.tagName)&&!el.textContent.trim()&&!el.getAttribute('title')&&!el.getAttribute('aria-describedby')).map(el=>el.tagName)};});
 await workflowOutcomesBrowserJourney({page,fixture,origin,directory},width);
 await workflowValuesBrowserJourney({page,fixture,origin,directory},width);
 await workflowOwnershipBrowserJourney({page,fixture,origin});
 assert.deepEqual(presentation.small,[]);assert.deepEqual(presentation.icons,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'workflow view fits viewport');
}

export async function workflowOwnershipBrowserJourney({page,fixture,origin}){
 const colleague=await fixture.openFullOperator();
 try{
  const operators=(await request(page,'/api/v1/settings',undefined,'GET')).operators;
  const seller=operators.find(operator=>operator.email==='seller@dev.localhost');
  assert.ok(seller,'The signed-in seller must be an eligible owner');
  const name='Ownership undo contact',records='/api/v1/records';
  const contact=await request(page,`${records}/contact`,{name});
  const {workflow}=await request(page,'/api/workflows',{name:'Route ownership for review',definition:{
   trigger:{kind:'record_changed',recordType:'contact'},conditions:[{field:'job_title',operator:'equals',value:'Routing review'}],
   actions:[{kind:'assign_owner',mode:'fixed',operatorIds:[seller.id]}],delayMinutes:0,order:0
  }});
  const preview=await request(page,`/api/workflows/${workflow.id}/preview`,{});
  await request(page,`/api/workflows/${workflow.id}/activate`,{previewId:preview.previewId});
  await request(page,`${records}/contact/${contact.id}`,{changes:{job_title:'Routing review'}},'PATCH');
  await request(page,'/api/workflows/process',{});
  const read=()=>request(page,`${records}/contact/${contact.id}`,undefined,'GET');
  assert.equal((await read()).ownership.ownerId,seller.id);
  const review=await request(colleague.page,`${records}/ownership/review`,{kind:'contact',ids:[contact.id],ownerId:null});
  await request(colleague.page,`${records}/ownership/${review.id}/apply`,{});
  const reassigned=await read(),change=reassigned.timeline.find(entry=>entry.kind==='owner.changed'&&entry.actor_id===seller.id);
  assert.ok(change);

  await page.goto(origin+'/app/settings/pipeline');
  const settings=page.locator('.workflows-settings');
  await settings.getByRole('button',{name:'Execution history',exact:true}).click();
  const run=settings.locator('details.workflows-card').filter({hasText:'Route ownership for review'}).filter({hasText:name});
  await run.locator('summary').first().click();
  await run.getByRole('button',{name:'Undo applied changes',exact:true}).click();
  const outcome=run.getByRole('region',{name:'Run outcome',exact:true});
  const skipped=outcome.getByRole('listitem').filter({hasText:'Skipped owner restoration'});
  await expect(skipped.getByRole('link',{name,exact:true})).toHaveAttribute('href',`/app/contacts/${contact.id}`);
  await expect(skipped).toContainText(`Owner changed by ${change.actor_name} on`);
  await expect(skipped.locator('time')).toHaveAttribute('datetime',change.occurred_at);
  assert.deepEqual((await read()).ownership,reassigned.ownership);
  await request(page,`/api/workflows/${workflow.id}/pause`,{});
 }finally{await colleague.context.close();}
}

/** Pipeline settings keep both visible creation and keyboard submission available. */
export async function pipelineCreationJourney(page){
 // Create pipelines by their visible action and by Enter, then read their persisted stages.
 for(const [name,enter] of [[`Synthetic visible pipeline ${Date.now()}`,false],[`Synthetic keyboard pipeline ${Date.now()}`,true]]){
  await page.getByRole('button',{name:'New pipeline',exact:true}).click();
  const card=page.getByRole('region',{name:'New pipeline',exact:true});
  await card.getByLabel('Name',{exact:true}).fill(name);
  await card.getByLabel('First stage',{exact:true}).fill('Discovery');
  const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/settings/pipelines'&&r.request().method()==='POST');
  if(enter)await card.getByLabel('First stage',{exact:true}).press('Enter');
  else await card.getByRole('button',{name:'Create pipeline',exact:true}).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  const saved=await request(page,'/api/v1/settings',undefined,'GET');
  const pipeline=saved.pipelines.find(p=>p.name===name);assert.ok(pipeline);
  assert.deepEqual(saved.stages.filter(stage=>stage.pipeline_id===pipeline.id).map(stage=>stage.name),['Discovery']);
 }
}
