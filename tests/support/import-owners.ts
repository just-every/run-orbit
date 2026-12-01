import {createApp} from './app';
import {emailLinkSignIn} from './email-link';
import {createDependencies} from './dependencies';
import assert from 'node:assert/strict';
import {defaultMapping} from '../../src/core/features/imports/contracts';
import {nativeId} from '../../src/core/features/imports/source';
import {json,finish} from './crm-import-flow';

/** Ownership uses the same saved dry run and guarded import reversal as customer data. */
export async function importOwnerFlow(f:any){
 assert.equal(defaultMapping('csv','contact',['email','contact-owner']).owner,'contact-owner');assert.equal(defaultMapping('csv','company',['id','name','company-owner']).owner,'company-owner');
 const owner=await json(await f.request('settings/operators','POST',{email:'synthetic-orbit-716@ownership.test',displayName:'Import receiving rep'}));
 const contactHeaders=['Record ID','First Name','Email','Contact owner'],companyHeaders=['Record ID','Company name','Company owner'];
 const source={vendor:'hubspot',account:'Synthetic owner mapping',files:[
  {kind:'contact',name:'contacts.csv',csv:[contactHeaders.join(','),'716,Synthetic contact,synthetic-orbit-717@ownership.test,synthetic-orbit-716@ownership.test','718,Unmatched contact,synthetic-orbit-718@ownership.test,Former rep','719,Second unmatched contact,synthetic-orbit-719@ownership.test,Former rep'].join('\r\n'),mapping:defaultMapping('hubspot','contact',contactHeaders)},
  {kind:'company',name:'companies.csv',csv:[companyHeaders.join(','),'720,Synthetic company,Former rep'].join('\r\n'),mapping:defaultMapping('hubspot','company',companyHeaders)}
 ]};
 const preview=await json(await f.request('imports/dry-run','POST',source));
 assert.equal(preview.owners.find((item:any)=>item.value==='Former rep').count,3);assert.equal(preview.owners.find((item:any)=>item.value==='Former rep').ownerId,null);
 assert.equal(preview.owners.find((item:any)=>item.value==='synthetic-orbit-716@ownership.test').ownerId,owner.id);
 await finish(f,preview);
 const unowned=nativeId('orbit:hubspot:Synthetic owner mapping','contact','718');assert.equal((await json(await f.request(`records/contact/${unowned}`))).ownership.ownerId,null);
 await finish(f,preview,'undo');
 const unmapped=await json(await f.request(`imports/${preview.id}`));assert.deepEqual(unmapped.owners,preview.owners);
 const mapped={...source,owners:{'Former rep':owner.id}},review=await json(await f.request('imports/dry-run','POST',mapped));
 assert.notEqual(review.fingerprint,preview.fingerprint);assert.equal(review.owners.find((item:any)=>item.value==='Former rep').ownerId,owner.id);
 await finish(f,review);
 const receiver=await createDependencies(f.db).auth.createSession(owner.id),receiverCookie={Cookie:`__Host-orbit_session=${receiver.token}`};
 const notices=()=>f.request('notifications','GET',undefined,receiverCookie).then(json).then(result=>result.notifications.filter((item:any)=>item.kind==='record.assigned'&&item.message.startsWith('CSV import')));
 const initialNotices=await notices();assert.equal(initialNotices.length,2);const notice=initialNotices.find((item:any)=>item.message.includes('Synthetic company'));assert.ok(notice);assert.match(notice.message,/Unmatched contact/);assert.match(notice.message,/previous owner: Unassigned/);assert.match(notice.message,/Launch operator/);
 const namespace='orbit:hubspot:Synthetic owner mapping',contact=nativeId(namespace,'contact','716'),company=nativeId(namespace,'company','720');
 for(const [kind,id] of [['contact',contact],['company',company]]){const detail=await json(await f.request(`records/${kind}/${id}`));assert.equal(detail.ownership.ownerId,owner.id);const history=detail.timeline.filter((entry:any)=>entry.kind==='owner.changed');assert.equal(history.length,1);assert.equal(history[0].actor_type,'source');assert.equal(history[0].actor_id,f.actor);assert.equal(history[0].source,'import');assert.equal(JSON.parse(history[0].payload_json).reason,'CSV import');}
 const replay=await json(await f.request('imports/dry-run','POST',mapped));await finish(f,replay);await finish(f,replay,'undo');assert.equal((await notices()).length,initialNotices.length);assert.equal((await json(await f.request(`records/contact/${contact}`))).timeline.filter((entry:any)=>entry.kind==='owner.changed').length,1);
 await finish(f,review,'undo');assert.equal(await f.db.prepare('SELECT id FROM contacts WHERE id=?').bind(contact).first(),null);assert.equal(await f.db.prepare('SELECT id FROM companies WHERE id=?').bind(company).first(),null);
 const ruleCompany=await json(await f.request('records/company','POST',{name:'Company owner policy',primary_domain:'company-policy.example'}));
 const assignCompany=await json(await f.request('records/ownership/review','POST',{kind:'company',ids:[ruleCompany.id],ownerId:f.actor}));
 await json(await f.request(`records/ownership/${assignCompany.id}/apply`,'POST',{}));
 const rulePath=`records/ownership/company-rule/${ruleCompany.id}`;
 for(const mode of ['fill','sync']){
  const rule=await json(await f.request(`${rulePath}/preview`,'POST',{mode}));
  await json(await f.request(rulePath,'PUT',{mode,review:rule.review}));
  const account=`Synthetic ${mode} company owner`,input={vendor:'hubspot',account,files:[
   {kind:'company',name:'companies.csv',csv:'id,name,domain\n741,Company owner policy,company-policy.example',mapping:{id:'id',name:'name',domain:'domain'}},
   {kind:'contact',name:'contacts.csv',csv:`id,name,email,company,owner\n742,Policy contact,${mode}@company-policy.example,741,synthetic-orbit-716@ownership.test`,mapping:{id:'id',name:'name',email:'email',company_ids:'company',owner:'owner'}},
  ]};
  const preview=await json(await f.request('imports/dry-run','POST',input));
  const row=preview.rows.find((row:any)=>row.kind==='contact');
  assert.match(row.reason,/Contact owner mapping skipped/);
  assert.equal(row.ownerChange,undefined);
  await finish(f,preview);
  const importedId=nativeId(`orbit:hubspot:${account}`,'contact','742'),record=await json(await f.request(`records/contact/${importedId}`));
  assert.equal(record.ownership.ownerId,f.actor);
  const change=record.timeline.find((entry:any)=>entry.kind==='owner.changed');
  assert.equal(JSON.parse(change.payload_json).rule,mode==='fill'?'Fill unassigned contact owners':'Always sync primary contact owners');
 }
 // Existing records retain their fields; explicitly mapped ownership has its own before-image.
 const native=await json(await f.request('records/contact','POST',{name:'Prior owner contact',email:'synthetic-orbit-717@ownership.test'}));
 const prior=await json(await f.request('records/ownership/review','POST',{kind:'contact',ids:[native.id],ownerId:f.actor}));await json(await f.request(`records/ownership/${prior.id}/apply`,'POST',{}));
 const stale=await json(await f.request('records/ownership/review','POST',{kind:'contact',ids:[native.id],ownerId:owner.id}));
 const changed=await json(await f.request('imports/dry-run','POST',mapped));await finish(f,changed);assert.equal((await json(await f.request(`records/contact/${native.id}`))).ownership.ownerId,owner.id);
 const secondSource={...mapped,account:'Synthetic subsequent owner',owners:{'Former rep':f.actor},files:[{...source.files[0],csv:contactHeaders.join(',')+'\r\n730,Second import owner,synthetic-orbit-717@ownership.test,Former rep'}]},second=await json(await f.request('imports/dry-run','POST',secondSource));
 await finish(f,second);assert.equal((await json(await f.request(`records/contact/${native.id}`))).ownership.ownerId,f.actor);await finish(f,second,'undo');assert.equal((await json(await f.request(`records/contact/${native.id}`))).ownership.ownerId,owner.id);
 await finish(f,changed,'undo');assert.equal((await json(await f.request(`records/contact/${native.id}`))).ownership.ownerId,f.actor);
 const ownerTimeline=(await json(await f.request(`records/contact/${native.id}`))).timeline;assert.equal(ownerTimeline.filter((entry:any)=>entry.source==='import'&&JSON.parse(entry.payload_json).reason==='CSV import undo').length,2);assert.ok(ownerTimeline.some((entry:any)=>entry.source==='import'&&JSON.parse(entry.payload_json).reason==='CSV import'));
 const staleResult=await json(await f.request(`records/ownership/${stale.id}/apply`,'POST',{}));assert.match(staleResult.items[0].failure,/Record changed/);
 const oldUndo=await json(await f.request(`records/ownership/${prior.id}/undo`,'POST',{}));assert.match(oldUndo.items[0].failure,/Record changed/);
 const selfSource={...mapped,account:'Synthetic self assignment',owners:{'Former rep':f.actor},files:[{...source.files[0],csv:contactHeaders.join(',')+'\r\n727,Self assigned contact,synthetic-orbit-727@ownership.test,Former rep'}]},selfBefore=(await json(await f.request('notifications'))).notifications.length;
 const self=await json(await f.request('imports/dry-run','POST',selfSource));await finish(f,self);assert.equal((await json(await f.request('notifications'))).notifications.length,selfBefore);await finish(f,self,'undo');assert.equal((await json(await f.request('notifications'))).notifications.length,selfBefore);
 const guarded=await json(await f.request('imports/dry-run','POST',mapped));await finish(f,guarded);
 const edit=await json(await f.request('records/ownership/review','POST',{kind:'contact',ids:[native.id],ownerId:null}));await json(await f.request(`records/ownership/${edit.id}/apply`,'POST',{}));
 const retained=await finish(f,guarded,'undo');assert.ok(retained.undo.dispositions.some((item:any)=>item.targetKind==='contact-owner'&&item.disposition==='retained'));assert.equal((await json(await f.request(`records/contact/${native.id}`))).ownership.ownerId,null);
 const privacySource={...mapped,account:'Synthetic owner privacy',files:[{...source.files[0],csv:contactHeaders.join(',')+'\r\n721,Private import,synthetic-orbit-721@ownership.test,Former rep'}]};
 const privacy=await json(await f.request('imports/dry-run','POST',privacySource));await finish(f,privacy);const privateId=nativeId('orbit:hubspot:Synthetic owner privacy','contact','721');
 await json(await f.request(`records/contact/${privateId}`,'DELETE',{confirmed:true}));assert.equal(await f.db.prepare('SELECT id FROM crm_import_targets WHERE id=?').bind(privateId).first(),null);assert.equal(await f.db.prepare('SELECT id FROM record_ownership_history WHERE record_id=?').bind(privateId).first(),null);assert.ok(!(await notices()).some((item:any)=>item.message.includes('Private import')));
 await json(await f.request(`records/contact/${native.id}`,'DELETE',{confirmed:true}));assert.ok(!(await notices()).some((item:any)=>item.message.includes('Synthetic company')),'Erasure withdraws grouped notices from older undone imports sharing the mailbox');
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})}}),nativeSession=await createDependencies(f.db).auth.createSession(f.actor),headers={Cookie:`__Host-orbit_session=${nativeSession.token}`,Origin:'https://orbit.test','Content-Type':'application/json'};
 const expiresAt=await f.db.prepare("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day') AS expires").first('expires');
 const invitation=await json(await app.request('https://orbit.test/api/v2/access/workspaces/workspace/invitations',{method:'POST',headers,body:JSON.stringify({email:'synthetic-orbit-729@ownership.test',role:'guest',expiresAt})}));
 const viewer=await emailLinkSignIn(f.db,'synthetic-orbit-729@ownership.test'),collaborator={id:viewer.operator.operatorId},collaboratorCookie={Cookie:viewer.cookie};
 await json(await app.request('https://orbit.test/api/v2/access/invitations/accept',{method:'POST',headers:{...headers,...collaboratorCookie},body:JSON.stringify({token:invitation.token})}));
 assert.equal((await f.request('imports/owners','GET',undefined,collaboratorCookie)).status,403);assert.equal((await f.request('imports/dry-run','POST',source,collaboratorCookie)).status,403);assert.equal((await f.request('imports/dry-run','POST',{...source,owners:{'Former rep':collaborator.id}})).status,409);
 // Readable mapped-owner labels must follow the same erasure as their source identity.
 const retainedLabels={vendor:'hubspot',account:'Synthetic retained owner labels',owners:{'Former rep':owner.id},stages:{Qualified:f.stage},files:[
  {kind:'contact',name:'contacts.csv',csv:'id,name,email,owner\n731,Retained label contact,synthetic-orbit-731@ownership.test,Former rep',mapping:{id:'id',name:'name',email:'email',owner:'owner'}},
  {kind:'company',name:'companies.csv',csv:'id,name,domain,owner\n732,Retained label company,synthetic-owner-label.example,Former rep',mapping:{id:'id',name:'name',domain:'domain',owner:'owner'}},
  {kind:'deal',name:'deals.csv',csv:'id,title,owner,company_ids,contact_ids,stage,amount\n733,Retained label deal,Former rep,732,731,Qualified,1000',mapping:{id:'id',title:'title',owner:'owner',company_ids:'company_ids',contact_ids:'contact_ids',stage:'stage',amount:'amount'}}
 ]};
 const retainedReview=await json(await f.request('imports/dry-run','POST',retainedLabels));await finish(f,retainedReview);
 const retainedRecords=[['contact','731'],['company','732'],['deal','733']].map(([kind,id])=>({kind:kind==='deal'?'opportunity':kind,id:nativeId('orbit:hubspot:Synthetic retained owner labels',kind,id)}));
 for(const item of retainedRecords){const detail=await json(await f.request(`records/${item.kind}/${item.id}`));assert.equal(item.kind==='opportunity'?detail.record.owner_id:detail.ownership.ownerId,owner.id);assert.ok(!detail.record.custom_fields_json.includes('Import receiving rep'),'native provenance keeps the identity, without copying a directory display name');}
 const inactiveSource={...mapped,account:'Synthetic inactive owner',files:[{...source.files[0],csv:contactHeaders.join(',')+'\r\n728,Inactive owner contact,synthetic-orbit-728@ownership.test,Former rep'}]},inactiveReview=await json(await f.request('imports/dry-run','POST',inactiveSource));
 await f.db.prepare("UPDATE operators SET status='removed' WHERE id=?").bind(owner.id).run();
 assert.equal((await f.request(`imports/${inactiveReview.id}/apply`,'POST',{confirmed:true,fingerprint:inactiveReview.fingerprint})).status,409);await finish(f,inactiveReview,'undo');assert.equal((await f.request('imports/dry-run','POST',mapped)).status,409);
 // Use the fresh session already obtained for this protected action; the full import flow can outlive its initial email proof.
 await json(await f.request(`settings/operators/${owner.id}/erase`,'POST',{confirmed:true},headers));
 for(const item of retainedRecords){const detail=await json(await f.request(`records/${item.kind}/${item.id}`)),stored=JSON.parse(detail.record.custom_fields_json).import_source,provenance=typeof stored==='string'?JSON.parse(stored):stored;assert.notEqual(provenance.ownerName,'Import receiving rep');assert.ok(!JSON.stringify(detail).includes('Import receiving rep'));}
 assert.equal((await json(await f.request(`imports/${guarded.id}`))).sourceWithdrawn,true);
 const copies=JSON.stringify((await f.db.prepare('SELECT original_json FROM crm_import_targets').all()).results);assert.ok(!copies.includes('Import receiving rep'));assert.ok(!copies.includes('synthetic-orbit-716@ownership.test'));
 assert.ok(!(await f.db.prepare("SELECT id FROM notifications WHERE message LIKE '%Import receiving rep%'").first()));
}
