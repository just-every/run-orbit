import {OutreachService} from '../../src/core/features/outreach/service';
import {createId} from '../../src/core/shared/ids';
import assert from 'node:assert/strict';
import type {CaptureFixture} from './capture-fixture';
import {isolatedDatabase} from './isolated-database';
import {localArchiveRoundTrip} from './capture-privacy-archive';
import {proveOptOutArchive,type OptOutArchive} from './opt-out-archive';

/** The local CLI's real transfer engine must strip approval just like Records HTTP. */
export async function proveLocalSalesArchive(source:CaptureFixture,optOut:OptOutArchive,setTime:(at:number)=>void){
 const target=await isolatedDatabase();
 try{
  const messages=async(db:D1Database)=>(await db.prepare('SELECT * FROM outbound_messages ORDER BY id').all<Record<string,unknown>>()).results;
  const before=await messages(source.db);assert.ok(before.some(row=>row.state==='scheduled'));
  const workflows=async(db:D1Database)=>({
   versions:(await db.prepare('SELECT * FROM workflow_versions ORDER BY workflow_id,version').all<Record<string,unknown>>()).results,
   runs:(await db.prepare('SELECT * FROM workflow_runs ORDER BY id').all<Record<string,unknown>>()).results,
   approvals:(await db.prepare('SELECT * FROM workflow_approvals ORDER BY id').all<Record<string,unknown>>()).results,
   writes:(await db.prepare('SELECT * FROM workflow_record_writes ORDER BY id').all<Record<string,unknown>>()).results
  });
  const workflowBefore=await workflows(source.db);
  const callbackId=createId(),at=new Date().toISOString();
  await source.db.batch([
   source.db.prepare(`INSERT INTO handoff_tasks(id,opportunity_id,title,description,assignee_id,status,actor_id,revision,created_at,updated_at)
    VALUES(?,?,'Requested callback','Prepared private material',?,'open',?,'open-callback',?,?)`)
    .bind(callbackId,source.opportunity,source.operator,source.operator,at,at),
   source.db.prepare(`INSERT INTO prospect_reserved_acts(handoff_id,contact_id,source_revision,installation_id,owner_id,
    assignee_id,channel,destination,body,limitation,revision,authority_revision,expires_at)
    VALUES(?,?,'source','original',?,?,'phone','+12025550131','Synthetic opener','Owner must answer','open-callback','authority',?)`)
    .bind(callbackId,source.ana,source.operator,source.operator,new Date(Date.now()+86_400_000).toISOString()),
  ]);
  await localArchiveRoundTrip(source.db,target.db);
  const callback=(db:D1Database)=>db.prepare(`SELECT h.status,a.body FROM handoff_tasks h JOIN prospect_reserved_acts a
   ON a.handoff_id=h.id WHERE h.id=?`).bind(callbackId).first();
  assert.deepEqual(await callback(target.db),{status:'cancelled',body:'Synthetic opener'});
  assert.deepEqual(await callback(source.db),{status:'open',body:'Synthetic opener'});
  await proveOptOutArchive(source.db,target.db,optOut,setTime,'one-click');
  const after=await messages(target.db);assert.equal(after.length,before.length);
  for(const row of before){
   const restored=after.find(candidate=>candidate.id===row.id);assert.ok(restored);
   if(row.state==='scheduled'){
    assert.equal(restored.state,'cancelled');assert.ok(String(restored.failure).includes('review'));
    assert.deepEqual(restored,{...row,state:'cancelled',failure:restored.failure});
   }else if(['queued','reconciling','delivery-unknown'].includes(String(row.state))){
    assert.equal(restored.state,row.state==='queued'?'delivery-unknown':row.state);
     if(row.state==='queued')assert.match(String(restored.failure),/reconcile/);
    assert.deepEqual(restored,{...row,state:restored.state,mailbox_submission_claimed:restored.mailbox_submission_claimed,failure:restored.failure});
   }else assert.deepEqual(restored,row);
  }
  let attempts=0;
  const sender=new OutreachService(target.db,{
   provider:'sendgrid',async send(){attempts++;throw new Error('Restored work must stay inactive');},
   async lookup(){attempts++;return null;},
  });
  await sender.reconcile(new Date(Date.now()+86_400_000));
  assert.equal(attempts,0);
  assert.deepEqual(await messages(target.db),after,'An interrupted archived submission remains historical');
  assert.deepEqual(await messages(source.db),before,'export leaves the source installation approval unchanged');
  const workflowAfter=await workflows(target.db);
  assert.equal(workflowAfter.versions.length,workflowBefore.versions.length);
  for(const row of workflowBefore.versions){const restored=workflowAfter.versions.find(candidate=>candidate.workflow_id===row.workflow_id&&candidate.version===row.version);assert.ok(restored);assert.deepEqual(restored,{...row,status:row.status==='active'||row.status==='needs_reactivation'?'paused':row.status,preview_id:null,preview_json:null});}
  assert.equal(workflowAfter.runs.length,workflowBefore.runs.length);
  for(const row of workflowBefore.runs){const restored=workflowAfter.runs.find(candidate=>candidate.id===row.id);assert.ok(restored);assert.deepEqual(restored,{...row,status:row.status==='completed'||row.status==='undone'?row.status:'stopped',reason:row.status==='completed'||row.status==='undone'?row.reason:restored.reason});if(!['completed','undone'].includes(String(row.status))){assert.equal(typeof restored.reason,'string');assert.notEqual(restored.reason,row.reason,'restored pending runs receive a fresh stop reason');}}
  assert.equal(workflowAfter.approvals.length,workflowBefore.approvals.length);
  for(const row of workflowBefore.approvals){const restored=workflowAfter.approvals.find(candidate=>candidate.id===row.id);assert.ok(restored);assert.deepEqual(restored,{...row,status:row.status==='pending'?'expired':row.status});}
  assert.deepEqual(workflowAfter.writes,workflowBefore.writes,'workflow write receipts retain source fields, values and versions');
  assert.deepEqual(await workflows(source.db),workflowBefore,'local export leaves source workflow authority and history unchanged');
  for(const table of ['sessions','access_grants','access_invitations','access_form_authorities','delegation_grants','delegation_codes','capture_credentials'])assert.equal(Number(await target.db.prepare(`SELECT count(*) n FROM ${table}`).first('n')),0,`${table} authority never travels through the local CLI`);
 }finally{await target.dispose();}
}
