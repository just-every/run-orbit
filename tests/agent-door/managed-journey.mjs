import assert from 'node:assert/strict';
import {currentManagedSubmission} from '../../src/core/features/outreach/managed-eligibility.ts';

export async function managedJourney({worker,operator,edge,sends,mail,draft,done},submit){
 const {origin,restart}=worker,from='seller@orbit.example.test',domain='orbit.example.test';
 const check=(DB,request,settings={})=>currentManagedSubmission({DB,AUTH_ORIGIN:origin,MAIL_FROM:from,
  MAIL_PROVIDER:'rer',MAIL_RELAY_URL:edge.managed,MAIL_API_KEY:'synthetic',...settings},request);
 const attempts=[],live=[],revoked=[];
 edge.respond=async()=>{
  const attempt={...sends.at(-1),from,domain,origin};
  attempts.push(attempt);
  live.push(await check(await worker.database(),attempt));
  if(attempts.length===4){
   await worker.adopt(undefined,{revoked:{agents:[],consents:['forms-consent']}});
   revoked.push(await check(await worker.database(),attempt));
  }
  return Response.json({messageId:'<fixture-'+attempts.length+'@example.test>'},{status:202});
 };
 await operator('settings/opt-out/one_to_one',{carries:true,removalAllowed:true});
 const a=await submit('first@workshop.example.test'),b=await submit('second@workshop.example.test');
 async function approve(person,record){
  const {id,path}=await mail.draft(person,record),render='library/drafts/'+id+'/render';
  const {revision,reviewHash}=await operator(render);
  await operator(render,{revision,reviewHash});
  const {managed}=await operator(path+'/approval-preview');
  assert.equal(managed.from,from);
  assert.equal(managed.origin,origin);
  const wrong=await worker.native('/api/v1/'+path+'/approve',{revision,managedReviewHash:'0'.repeat(64)});
  assert.equal(wrong.status,409);
  const result=await operator(path+'/approve',{revision,managedReviewHash:managed.hash});
  assert.equal(result.state,'accepted');
  return result.id;
 }
 const first=await approve(a,false),second=await approve(b,true);
 assert.deepEqual(live,[true,true]);
 const [one,two]=attempts;
 assert.notEqual(one.messageKey,two.messageKey);
 for(const request of attempts){
  assert.equal(request.listUnsubscribePost,true);
  assert.equal(request.text.split('/unsubscribe/').length,2);
  assert.ok(request.text.endsWith('Unsubscribe: '+request.listUnsubscribe.slice(1,-1)));
 }
 await restart(async db=>{
  assert.equal(await check(db,one),true);
  assert.equal(await check(db,two),true);
  for(const change of [{from:'other@'+domain},{domain:'other.test'},{origin:'https://other.test'},
   {messageKey:two.messageKey},{to:two.to},{text:one.text+' '},{subject:'changed'},{html:'extra'},
   {listUnsubscribe:two.listUnsubscribe},{listUnsubscribePost:false},{references:'<other@example.test>'}])
   assert.equal(await check(db,{...one,...change}),false,Object.keys(change)[0]);
  assert.equal(await check(db,{...one,from:'other@'+domain},{MAIL_FROM:'other@'+domain}),false);
  assert.equal(await check(db,two,{MAIL_RELAY_URL:'https://other.example.test/send'}),false);
  // Only on the disposable reopened installation. Restore the exact original
  // snapshot after each independent retained-data fault.
  const snapshot=await db.prepare('SELECT render_snapshot_json FROM outbound_messages WHERE id=?').bind(first).first('render_snapshot_json');
  for(const mutation of ["render_snapshot_json=json_remove(render_snapshot_json,'$.managed')",
    "render_snapshot_json=json_remove(render_snapshot_json,'$.reservation')",
    "render_snapshot_json=json_remove(render_snapshot_json,'$.managed.authority')",
    "render_snapshot_json=json_set(render_snapshot_json,'$.managed.capability','changed')",
    "revision=revision+1","reference_ids='<other@example.test>'","state='delivery-unknown'"]){
   await db.prepare('UPDATE outbound_messages SET '+mutation+' WHERE id=?').bind(first).run();
   assert.equal(await check(db,one),false,mutation);
   await db.prepare("UPDATE outbound_messages SET render_snapshot_json=?,revision=1,reference_ids='',state='accepted' WHERE id=?").bind(snapshot,first).run();
   assert.equal(await check(db,one),true);
  }
  assert.equal(await db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(first).first('state'),'accepted');
  assert.equal(await db.prepare('SELECT state FROM record_mail_outbound_messages WHERE id=?').bind(second).first('state'),'accepted');
 });
 const click=async request=>{
  const path=new URL(request.listUnsubscribe.slice(1,-1)).pathname;
  assert.equal((await worker.formPost(path,{'List-Unsubscribe':'One-Click'})).status,200);
 };
 await click(one);
 await restart(async db=>{
  assert.equal(await check(db,one),false);
  assert.equal(await check(db,two),true);
  assert.equal(await db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(a.contactId).first('contactability'),'do_not_contact');
 });
 const legacy=await submit('legacy@workshop.example.test');
 const {path}=await mail.draft(legacy,false);
 await operator(path+'/approve',{revision:1});
 assert.equal(live.at(-1),false,'missing sender review stays unbound');
 const third=await submit('third@workshop.example.test'),saved=await draft(third);
 const receipt=await done('prospects.contact',{id:saved.id,revision:saved.revision,
  evidence_id:third.firstEmailEvidenceId,idempotency_key:crypto.randomUUID()},'outreach:send');
 assert.equal(receipt.state,'accepted');
 assert.deepEqual(live,[true,true,false,true]);
 assert.deepEqual(revoked,[false]);
 await restart(async db=>{
  assert.equal(await check(db,attempts[2]),false);
  assert.equal(await check(db,attempts[3]),false);
  assert.equal(await db.prepare("SELECT count(*) n FROM agent_door_audit WHERE json_extract(row,'$.tool')='orbit.prospects.contact' AND json_extract(row,'$.outcome')='running'").first('n'),0);
  assert.equal(await check(db,two),true);
 });
 await worker.stop();
 await restart(async db=>assert.equal(await check(db,two),false));
 await click(two);
 await restart(async db=>{
  assert.equal(await db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(b.contactId).first('contactability'),'do_not_contact');
  assert.equal(await db.prepare("SELECT count(*) n FROM record_mail_outbound_messages WHERE state='delivered'").first('n'),0);
 });
 assert.equal(sends.length,4);
 console.log('PASS managed approval, both stores, exact attempt, native opt-out, completed agent and Stop');
}
