import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {join} from 'node:path';
import {request} from './operator-fixture.mjs';

export async function processDueRuns(page){
 const button=page.getByRole('button',{name:'Process due runs',exact:true});
 const processed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/workflows/process'&&response.request().method()==='POST');
 await button.click();
 assert.equal((await processed).status(),200);
 await expect(button).toBeEnabled();
}

// Collection precedes dispatch. The next collection sees the write's own
// record_changed event, even if the minute timer dispatched before the click.
export async function accountReviewHistory({page,directory,width,workflowId,version,recordId}){
 const path=`/api/v1/records/opportunity/${recordId}`;
 const get=path=>request(page,path,undefined,'GET');
 const candidate='Account review candidate',ready='Account review ready';
 const changes=record=>record.timeline.filter(entry=>entry.source==='workflow')
  .map(entry=>JSON.parse(entry.payload_json)).filter(change=>change.workflowId===workflowId);
 const applied=await get(path);
 assert.equal(applied.record.title,ready);
 assert.equal(changes(applied).length,1);
 await processDueRuns(page);

 const runs=async()=>(await get('/api/workflows')).runs.filter(row=>row.workflowId===workflowId);
 const rows=await runs();
 assert.deepEqual(rows.map(row=>row.status).sort(),['completed','stopped']);
 const completed=rows.find(row=>row.status==='completed'),stopped=rows.find(row=>row.status==='stopped');
 for(const row of rows){
  assert.equal(row.recordId,recordId);
  assert.equal(row.version,version);
 }
 const detail=id=>get('/api/workflows/runs/'+id);
 const original=await detail(completed.id),loop=await detail(stopped.id);
 assert.equal(original.event.kind,'record_changed');
 assert.deepEqual(JSON.parse(original.event.chain_json),[]);
 assert.equal(completed.attempts,1);
 assert.equal(original.steps.length,1);
 assert.equal(original.steps[0].status,'completed');
 assert.equal(original.steps[0].attempts,1);
 const writes=JSON.parse(original.steps[0].result_json);
 assert.equal(writes.length,1);
 const [write]=writes;
 expect(write).toMatchObject({recordId,field:'title',before:candidate,after:ready,applied:true,replayed:false});
 assert.notEqual(loop.event.id,original.event.id);
 assert.equal(loop.event.kind,'record_changed');
 assert.deepEqual(JSON.parse(loop.event.chain_json),[workflowId]);
 assert.equal(stopped.reason,'Workflow loop stopped');
 assert.equal(stopped.attempts,0);
 assert.deepEqual(loop.plan,[]);
 assert.deepEqual(loop.steps,[]);
 assert.deepEqual(loop.outcome,[]);

 const history=page.getByRole('region',{name:'Execution history',exact:true});
 const cards=history.locator('details.workflows-card')
  .filter({has:page.getByText(`Prepare account review · Version ${version}`,{exact:true})})
  .filter({has:page.locator(`summary a[href="/app/opportunities/${recordId}"]`)});
 const card=status=>cards.filter({has:page.locator(':scope > summary').filter({hasText:status})});
 await expect(cards).toHaveCount(2);
 const run=card('Completed'),guard=card('Stopped');
 await expect(guard.getByText('Workflow loop stopped',{exact:true})).toBeVisible();
 await expect(run.locator(':scope > summary')).toContainText('Completed');
 await expect(run.getByRole('link',{name:ready,exact:true})).toBeVisible();
 await run.locator(':scope > summary').click();
 await expect(run.getByText('Trigger and source evidence',{exact:true})).toBeVisible();
 await expect(run.getByText(`${candidate} → ${ready}`,{exact:true})).toBeVisible();
 await page.screenshot({path:join(directory,`workflow-execution-${width}.png`),fullPage:false});

 const undo=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname.endsWith('/undo'));
 await run.getByRole('button',{name:'Undo applied changes',exact:true}).click();
 const response=await undo;
 assert.equal(new URL(response.url()).pathname,`/api/workflows/runs/${completed.id}/undo`);
 assert.equal(response.status(),200);
 const undone=card('Undone');
 await expect(undone).toHaveCount(1);
 await expect(undone.locator(':scope > summary').getByText('Undo inspected every recorded write',{exact:true})).toBeVisible();
 await expect(undone.getByText(`${ready} → ${candidate}`,{exact:true})).toBeVisible();
 await expect(guard.getByText('Workflow loop stopped',{exact:true})).toBeVisible();
 assert.equal((await get(path)).record.title,candidate);

 // Another collection after undo must leave the same two receipts and the restored title.
 await processDueRuns(page);
 const retained=await runs();
 assert.deepEqual(retained.map(r=>[r.id,r.status]).sort(),[[completed.id,'undone'],[stopped.id,'stopped']].sort());
 const restored=await get(path);
 assert.equal(restored.record.title,candidate);
 const timeline=changes(restored);
 assert.equal(timeline.length,2);
 const attribution={runId:completed.id,eventId:original.event.id,version,field:'title'};
 expect(timeline.find(change=>!change.undoOf)).toMatchObject({...attribution,writeId:write.id,previous:candidate,current:ready});
 expect(timeline.find(change=>change.undoOf)).toMatchObject({...attribution,undoOf:write.id,previous:ready,current:candidate});
}
