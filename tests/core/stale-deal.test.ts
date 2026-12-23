import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ManualRepository} from '../../src/core/features/records/manual';
import {runOrbitTimers} from '../../src/core/features/outreach/timing-repository';
import {launchFixture} from '../support/launch-fixture';

test('OPP-007 a deal somebody called again is no longer stale, and a quiet one still is',async()=>{
 const f=await launchFixture();
 try{
  const add=async(title:string)=>{
   const id=(await f.records.save('opportunity',{title,stage_id:f.stage,value_cents:0},f.actor) as {id:string}).id,old=new Date(Date.now()-30*86_400_000).toISOString();
   await f.db.batch([f.db.prepare('UPDATE opportunities SET created_at=?,updated_at=? WHERE id=?').bind(old,old,id),f.db.prepare('UPDATE timeline_entries SET occurred_at=? WHERE id IN(SELECT timeline_entry_id FROM timeline_entry_records WHERE record_id=?)').bind(old,id)]);
   return id;
  };
  const called=await add('Called again'),quiet=await add('Quiet'),stale={queue_state:'now',queue_reason:'Opportunity became stale'};
  const queue=async()=>Promise.all([called,quiet].map(id=>f.db.prepare('SELECT queue_state,queue_reason FROM opportunities WHERE id=?').bind(id).first()));
  await runOrbitTimers(f.db);
  assert.deepEqual(await queue(),[stale,stale]);
  await new ManualRepository(f.db).save('opportunity',called,{kind:'call',text:'Wants a drawing first',occurredAt:new Date().toISOString(),durationMinutes:5},f.actor);
  await runOrbitTimers(f.db);
  assert.deepEqual(await queue(),[{queue_state:'none',queue_reason:null},stale]);
  const moved=()=>f.db.prepare("SELECT count(*) n FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE r.record_id=? AND t.kind='queue.moved'").bind(called).first('n');
  assert.equal(await moved(),1,'The timeline says why it left NOW');
  await runOrbitTimers(f.db);
  assert.equal(await moved(),1);
  const colleague=await (await f.request('settings/operators','POST',{email:'colleague@stale.example.test',displayName:'Colleague'})).json() as {id:string};
  await f.records.save('opportunity',{title:'Quiet',stage_id:f.stage,value_cents:0,owner_id:colleague.id},f.actor,quiet);
  assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE r.record_id=? AND t.kind='owner.changed'").bind(quiet).first('n'),1);
  await runOrbitTimers(f.db);
  assert.deepEqual((await queue())[1],stale,'Handing a quiet deal to a colleague is not contact with the customer');
  await f.db.prepare("UPDATE opportunities SET queue_state='none',queue_reason=NULL,updated_at=? WHERE id=?").bind(new Date(Date.now()-86_400_000).toISOString(),quiet).run();
  await runOrbitTimers(f.db);
  assert.deepEqual((await queue())[1],stale,'Nor does yesterday’s handover keep it out of NOW');
 }finally{await f.dispose();}
});
