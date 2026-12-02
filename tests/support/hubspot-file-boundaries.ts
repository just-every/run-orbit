import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {moveHubspot} from '../../scripts/move-hubspot.mts';
import assert from 'node:assert/strict';
import {createDependencies} from './dependencies';
import {createApp} from './app';
import {finish,json} from './crm-import-flow';
import type {launchFixture} from './launch-fixture';
import {reviewPlan} from '../../src/core/features/imports/reviews';

export async function hubspotFileBoundaries(f:Awaited<ReturnType<typeof launchFixture>>){
 const session=await createDependencies(f.db).auth.createSession(f.actor);
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})}});
 const upload=async(parts:Record<string,string>)=>{
  const form=new FormData();
  form.set('options',JSON.stringify({portalId:'400',stages:{Qualified:{id:f.stage,lifecycle:'open'}}}));
  for(const [name,body] of Object.entries(parts))form.set(name,new Blob([body]),name);
  return json(await app.request('https://orbit.test/api/v1/imports/hubspot/files/dry-run',{method:'POST',body:form,
   headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test'}}));
 };
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 const linked=await f.customer('existing@example.test');
 const prior=await json(await f.request('records/ownership/review','POST',{kind:'contact',ids:[linked.contactId],ownerId:f.actor}));
 await json(await f.request(`records/ownership/${prior.id}/apply`,'POST',{}));
 const parts={
  contacts:'Record ID,Email,Contact owner,Marketing status\n1,new@example.test,,subscribed\n2,existing@example.test,Former rep,',
  deals:'Record ID,Deal name,Deal stage,Amount,Currency\n11,Exact,Qualified,19.99,USD\n12,Foreign,Qualified,44.50,EUR\n13,Subcent,Qualified,1.005,USD\n14,Unknown currency,Qualified,1.00,\n15,Invalid amount,Qualified,0x10,USD',
  confirmedSubscribers:'Record ID,Email\n2,existing@example.test',
  tickets:'Record ID,Ticket name\n220,Retain this original',
  notesApi:JSON.stringify({results:[{id:'500',archived:true,properties:{hs_note_body:'Archived original'}},
   {id:'501',archived:false,properties:{hs_note_body:'Follow up',hs_timestamp:'2025-01-01T00:00:00Z'},associations:{contacts:{results:[{id:'1',type:'note_to_contact'}]}}}]}),
 };
 const [review,second]=await Promise.all([upload(parts),upload(parts)]);
 const manifest=await f.db.prepare('SELECT plan_json FROM crm_import_reviews WHERE id=?').bind(review.id).first<string>('plan_json');
 const plan=JSON.parse(await reviewPlan(f.db,review.id,manifest!));
 const originals=plan.source.artifacts.map((item:any)=>Buffer.from(item.original.base64,'base64').toString());
 await finish(f,review);
 const actual={
  sharedReview:review.id===second.id,
  noteLocation:review.fileExport.rows.find((r:any)=>r.sourceId==='501').location,
  linkedConsent:review.fileExport.counts.confirmedSubscriber.linked,
  amounts:(await f.db.prepare("SELECT title,value_cents FROM opportunities WHERE title IN ('Exact','Foreign','Subcent','Unknown currency','Invalid amount') ORDER BY title").all()).results,
  rejectedDeals:review.fileExport.rows.filter((r:any)=>r.kind==='deal'&&r.disposition==='reported-not-carried'&&r.reason).map((r:any)=>r.sourceId).sort(),
  consent:await f.db.prepare("SELECT contactability FROM contacts WHERE email='new@example.test'").first('contactability'),
  savedOwner:(await json(await f.request(`records/contact/${linked.contactId}`))).ownership.ownerId,
  originalNotes:originals.includes(parts.notesApi),originalTickets:originals.includes(parts.tickets),
 };
 const onlyExtras=await upload({tickets:parts.tickets});
 const onlyTicketRows=onlyExtras?.fileExport.rows.map((row:any)=>[row.kind,row.sourceId,row.disposition]);
 const dir=await mkdtemp(join(tmpdir(),'orbit-file-agent-'));
 let cleartextRequests=0,agentOwner;
 try{
  const address=await f.db.prepare('SELECT email FROM operators WHERE id=?').bind(f.actor).first<string>('email');
  await writeFile(join(dir,'session'),'test-session-placeholder');
  await writeFile(join(dir,'contacts.csv'),`Record ID,Email,Contact owner\n88,agent-import@example.test,${address}`);
  await writeFile(join(dir,'move.json'),JSON.stringify({portalId:'499',files:{contacts:'contacts.csv'},stages:{},ownerEmails:{[address!]:'absent@example.test'}}));
  const args=[join(dir,'session'),join(dir,'move.json')];
  await moveHubspot(['preview','http://orbit.example.test',...args],async()=>{cleartextRequests++;throw Error('Transport observed');}).catch(()=>{});
  await moveHubspot(['apply','https://orbit.test',...args],async(url,init)=>{
   const headers=new Headers(init?.headers);
   headers.set('Cookie',`__Host-orbit_session=${session.token}`);
   return app.request(new Request(url,{...init,headers}));
  });
  agentOwner=await f.db.prepare("SELECT owner_id FROM record_ownership WHERE record_type='contact' AND record_id=(SELECT id FROM contacts WHERE email='agent-import@example.test')").first('owner_id');
 }finally{await rm(dir,{recursive:true,force:true});}
 const hosted=createApp({database:f.db,hosted:true,assets:{fetch:async()=>new Response(null,{status:404})}});
 async function timersFor(path:string){
  const timers:Promise<unknown>[]=[];
  const ctx={waitUntil:(job:Promise<unknown>)=>timers.push(job),passThroughOnException(){}};
  const res=await hosted.request('https://orbit.test/api/v1/'+path,{headers:{Cookie:`__Host-orbit_session=${session.token}`}},undefined,ctx as any);
  assert.equal(res.status,200);
  await Promise.all(timers);
  return timers.length;
 }
 const fileTimers=await timersFor(`imports/${review.id}`),ordinaryTimers=await timersFor('imports/owners');
 const many={companies:['Record ID,Company name',...Array.from({length:24},(_,i)=>`${1000+i},Undo company ${i}`)].join('\n')};
 const undoable=await upload(many);
 await finish(f,undoable);
 const reversing=await json(await f.request(`imports/${undoable.id}/undo`,'POST',{confirmed:true}));
 assert.equal(reversing.job.state,'undoing');
 const duringUndo=await upload(many);
 assert.equal(duringUndo.id,undoable.id,'An upload during reversal must keep the partially undone job');
 await finish(f,undoable,'undo');
 assert.notEqual((await upload(many)).id,undoable.id,'Completed undo permits a new review');
 const guardReview=await upload({deals:'Record ID,Deal name,Deal stage,Amount,Currency Code\n21,Review amount,Qualified,55.55,USD'});
 await f.db.prepare("UPDATE workspace_settings SET currency='EUR' WHERE id='workspace'").run();
 const currencyResult=await f.request(`imports/${guardReview.id}/apply`,'POST',{fingerprint:guardReview.fingerprint,confirmed:true});
 await f.db.prepare("UPDATE workspace_settings SET currency='USD' WHERE id='workspace'").run();
 // Older saved file reviews predate the stricter amount and consent rules.
 await f.db.prepare("UPDATE crm_import_reviews SET plan_json=json_remove(plan_json,'$.fileVersion') WHERE id=?").bind(guardReview.id).run();
 const legacyApply=await f.request(`imports/${guardReview.id}/apply`,'POST',{fingerprint:guardReview.fingerprint,confirmed:true});
 await f.db.prepare('UPDATE operators SET setup_owner=0 WHERE id=?').bind(f.actor).run();
 const ownerView=await f.request(`imports/${review.id}`);
 assert.deepEqual({...actual,legacyApply:legacyApply.ok,fileTimers,ordinaryTimers,cleartextRequests,agentOwner,onlyTicketRows,currencyChanged:currencyResult.ok,privateReview:ownerView.ok},
  {sharedReview:true,legacyApply:false,noteLocation:{artifact:'notesApi/notesApi',pointer:'/results/1'},linkedConsent:1,fileTimers:0,ordinaryTimers:1,cleartextRequests:0,agentOwner:null,onlyTicketRows:[['ticket','220','reported-not-carried']],amounts:[{title:'Exact',value_cents:1999}],rejectedDeals:['12','13','14','15'],consent:'do_not_contact',
   savedOwner:f.actor,originalNotes:true,originalTickets:true,currencyChanged:false,privateReview:false});
}
