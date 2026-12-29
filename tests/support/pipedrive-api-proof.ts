import {createId} from '../../src/core/shared/ids';
import {restoredPipedriveAuthority} from './pipedrive-archive-proof';
import assert from 'node:assert/strict';
import type {launchFixture} from './launch-fixture';
import {createApp} from './app';
import {createDependencies} from './dependencies';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {nativeId} from '../../src/core/features/imports/source';
import {json as responseJson,finish} from './crm-import-flow';
import {publicArchive,importCopies} from './crm-import-privacy';
import {pipedriveNetwork} from './pipedrive-network';
const json=async(response:Response|Promise<Response>)=>responseJson(await response);
type Fixture=Awaited<ReturnType<typeof launchFixture>>;
export async function pipedriveApiProof(f:Fixture,progress:(phase:string)=>void=()=>{}){
 const network=pipedriveNetwork(),token='synthetic-orbit-182-sealed-credential',security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:'7a'.repeat(32)})!,session=await createDependencies(f.db).auth.createSession(f.actor);
 let now=Date.parse('2026-11-01T12:00:00Z');
 const app=()=>createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})},sourceSecurity:security,pipedriveFetch:network.fetcher,pipedriveNow:()=>now});
 const request=(path:string,method='GET',body?:any)=>app().request(`https://orbit.test/api/v1/${path}`,{method,headers:{Cookie:`__Host-orbit_session=${session.token}`,Origin:'https://orbit.test','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const api=(path:string,method='GET',body?:any)=>request(`imports/pipedrive${path==='/'?'':path}`,method,body);
 const imported=()=>f.db.prepare("SELECT count(*) n FROM contacts WHERE name LIKE 'Synthetic Orbit %'").first<number>('n');
 const connect=()=>json(api('/connection','POST',{token,confirmedReadOnly:true}));
 assert.equal((await api('/connection','POST',{token,confirmedReadOnly:true})).status,403,'An ordinary operator cannot connect');assert.equal(network.requests.length,0);
 await f.db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(f.actor).run();
 network.setDenied('users/me');const refused=await api('/connection','POST',{token,confirmedReadOnly:true});assert.equal(refused.status,403);assert.match((await refused.json() as any).error,/read permission.*users\/me/);assert.equal(await f.db.prepare('SELECT count(*) n FROM crm_import_pipedrive_connections').first('n'),0);
 network.setDenied('');assert.equal((await connect()).account,'99');
 const credential=await f.db.prepare('SELECT ciphertext FROM crm_import_pipedrive_connections').first<{ciphertext:string}>();assert.ok(credential&&!credential.ciphertext.includes(token));assert.equal(await security.open(credential!.ciphertext),token);assert.ok(!JSON.stringify(await json(api('/'))).includes(token));
 progress('Connected credential is sealed; non-owner and provider refusal changed nothing.');
 // A denied field read is visible and cannot silently become an incomplete import.
 network.setDenied('organizationFields');let denied=await json(api('/pulls','POST'));for(let i=0;i<3;i++)denied=await json(api(`/pulls/${denied.id}/advance`,'POST'));assert.equal(denied.state,'permission_refused');assert.match(denied.error,/organizationFields.*Export data/);assert.equal((await api(`/pulls/${denied.id}/preview`,'POST',{stages:{},owners:{}})).status,409);assert.equal(await imported(),0);network.setDenied('');await connect();
 let pull=await json(api('/pulls','POST'));for(let i=0;i<20&&pull.state!=='waiting';i++)pull=await json(api(`/pulls/${pull.id}/advance`,'POST'));assert.equal(pull.state,'waiting');assert.equal(pull.checkpoint.cursor,'source-page-2');assert.equal(pull.counts.organizations,1);assert.equal(pull.nextAt,'2026-11-01T12:01:00.000Z');assert.equal(await imported(),0);
 const before=network.requests.length;assert.equal((await api(`/pulls/${pull.id}/advance`,'POST')).status,409);assert.equal(network.requests.length,before);
 const checkpoint=pull.checkpoint;await f.restart();pull=await json(api(`/pulls/${pull.id}`));assert.deepEqual(pull.checkpoint,checkpoint,'Actual persisted store reopens at the source cursor');assert.equal(pull.state,'waiting');now+=60001;
 for(let i=0;i<20&&pull.state!=='ready';i++)pull=await json(api(`/pulls/${pull.id}/advance`,'POST'));assert.equal(pull.state,'ready');assert.deepEqual(pull.counts,{pipelines:2,stages:2,organizationFields:2,personFields:1,dealFields:1,organizations:2,persons:3,deals:3,notes:4});assert.equal(pull.stages[0].key,'1:101');assert.equal(pull.stages[1].key,'2:201');assert.deepEqual(pull.associations,{peopleToOrganizations:3,dealsToOrganizations:3,dealsToPeople:3,noteLinks:8});
 progress('Two pipelines and all source counts reconciled after actual persisted-store reopen and rate-limit resume.');
 const second=await json(await f.request('settings/operators','POST',{email:`synthetic-orbit-182-rep${'@'}migration.test`,displayName:'Synthetic separate receiving rep'}));
 const secondStage=createId();await createDependencies(f.db).workspace.ensurePipelineStage({id:secondStage,name:'Proposal',position:1});
 const mapping={stages:{'1:101':f.stage,'2:201':secondStage},owners:{'71':f.actor,'72':second.id}};
 const setCurrency=(currency:string)=>json(request('settings','PUT',{name:'Pipedrive review',timezone:'UTC',currency,workingHours:{days:[1,2,3,4,5],start:'09:00',end:'17:00'},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]}));
 await setCurrency('EUR');const wrongCurrency=await api(`/pulls/${pull.id}/preview`,'POST',mapping);assert.equal(wrongCurrency.status,409);assert.match((await wrongCurrency.json() as any).error,/USD workspace/);assert.equal(await imported(),0);await setCurrency('USD');
 const dry=await json(api(`/pulls/${pull.id}/preview`,'POST',mapping));assert.equal(await imported(),0);assert.equal(dry.counts.rejected,2);assert.equal(dry.counts.input,12);assert.equal(dry.rows.filter((row:any)=>row.kind==='note'&&row.status==='ready').length,3);assert.ok(dry.diagnostics.some((d:any)=>d.code==='UNSUPPORTED_CURRENCY'&&d.sourceId==='33'&&d.message.includes('Export data')));assert.ok(dry.diagnostics.some((d:any)=>d.code==='UNSUPPORTED_FIELD'&&d.field===network.unsupported&&d.sourceId==='2'&&d.location.artifact==='pipedrive-source.json'));const fieldDiagnostic=dry.diagnostics.find((d:any)=>d.code==='UNSUPPORTED_FIELD'&&d.field===network.unsupported);assert.equal(fieldDiagnostic.location.pointer.split('/').slice(1).reduce((value:any,key:string)=>value[key.replaceAll('~1','/').replaceAll('~0','~')],network.snapshot),network.unsupported);assert.equal(dry.owners.find((owner:any)=>owner.value==='71').count,4,'One company, two people and their deal');assert.equal(dry.owners.find((owner:any)=>owner.value==='72').count,3,'One company, one person and their deal');
 assert.ok(!dry.diagnostics.some((diagnostic:any)=>diagnostic.code==='UNSUPPORTED_FIELD'&&diagnostic.field==='deal_id'),'Imported note-to-deal links must not be labelled unsupported');
 await setCurrency('EUR');assert.equal((await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true})).status,409,'A currency change after review must refuse Apply');assert.equal(await imported(),0);assert.equal(await f.db.prepare('SELECT count(*) n FROM crm_import_stops').first('n'),0);await setCurrency('USD');progress('USD preview and Apply refuse a non-USD workspace without creating records or stops.');
 assert.equal((await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:false})).status,400);assert.equal(await imported(),0);
 progress('Saved dry run lists unsupported currency and fields without importing any customer.');
 // Reject creation of any fixture person unless its suppression set was already published.
 const sourceContacts=['21','22','23'].map(source=>nativeId('orbit:pipedrive:company-99','contact',source));
 await f.db.prepare(`CREATE TRIGGER pipedrive_suppression_order_probe BEFORE INSERT ON contacts WHEN NEW.id IN(${sourceContacts.map(id=>"'"+id+"'").join(',')}) AND NOT EXISTS(SELECT 1 FROM crm_import_stops s,json_each(s.value_json,'$.emails') address WHERE address.value=lower(NEW.email)) BEGIN SELECT RAISE(ABORT,'Source suppression must publish before customer creation'); END`).run();
 // First native batch publishes every stop before it creates a customer. Inspect the real kit checkpoint.
 let applying=await json(await request(`imports/${dry.id}/apply`,'POST',{fingerprint:dry.fingerprint,confirmed:true}));assert.notEqual(applying.job.state,'failed',applying.job.error);assert.ok(applying.job.checkpoint>0);assert.equal(await f.db.prepare('SELECT count(*) n FROM crm_import_stops').first('n')!==0,true);await f.restart();await finish({...f,request},dry);await f.db.prepare('DROP TRIGGER pipedrive_suppression_order_probe').run();progress('Suppression-first Apply completed from its native checkpoint.');
 const namespace='orbit:pipedrive:company-99',id=(kind:string,source:string)=>nativeId(namespace,kind,source);
 assert.equal(await imported(),3);assert.equal(await f.db.prepare("SELECT count(*) n FROM companies WHERE name LIKE 'Synthetic Orbit %'").first('n'),2);assert.equal(await f.db.prepare("SELECT count(*) n FROM opportunities WHERE title LIKE 'Synthetic Orbit %'").first('n'),2);assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries WHERE kind='import.note' AND actor_id=?").bind(namespace).first('n'),3);
 assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entry_records WHERE timeline_entry_id IN(SELECT id FROM timeline_entries WHERE kind='import.note' AND actor_id=?)").bind(namespace).first('n'),7);assert.equal(await f.db.prepare('SELECT count(*) n FROM opportunity_contacts WHERE opportunity_id IN(?,?)').bind(id('deal','31'),id('deal','32')).first('n'),2);
 const contact=await json(await request(`records/contact/${id('contact','21')}`)),company=await json(await request(`records/company/${id('company','11')}`)),deal=await json(await request(`records/opportunity/${id('deal','31')}`));assert.equal(contact.record.company_id,company.record.id);assert.equal(contact.ownership.ownerId,second.id);assert.equal(company.ownership.ownerId,f.actor);assert.equal(contact.record.contactability,'do_not_contact');assert.equal(deal.record.value_cents,125025);assert.equal(deal.record.owner_id,f.actor,'The mapped owner of a source deal owns it in Orbit');assert.equal((await json(await request(`records/opportunity/${id('deal','32')}`))).record.lifecycle,'won');assert.equal(JSON.parse(contact.record.custom_fields_json)[`Pipedrive ${network.number}: Seats`],7);assert.equal(JSON.parse(company.record.custom_fields_json)[`Pipedrive ${network.text}: Region`],'North');assert.equal(await f.db.prepare('SELECT id FROM opportunities WHERE id=?').bind(id('deal','33')).first(),null);
 progress('Exact supported record, money, scalar-field, note, association and separate-owner counts reconciled.');
 assert.equal(deal.record.stage_id,f.stage);assert.equal(deal.record.company_id,id('company','11'));assert.deepEqual(deal.contacts.map((record:any)=>record.id),[id('contact','21')]);
 const south=await json(await request(`records/opportunity/${id('deal','32')}`));assert.equal(south.record.stage_id,secondStage);assert.equal(south.record.company_id,id('company','12'));assert.deepEqual(south.contacts.map((record:any)=>record.id),[id('contact','22')]);
 for(const [kind,source,note] of [['contact','21','41'],['contact','22','42'],['contact','23','43'],['company','11','41'],['company','12','42'],['opportunity','31','41'],['opportunity','32','42']]){const detail=await json(await request(`records/${kind}/${id(kind==='opportunity'?'deal':kind,source)}`));assert.deepEqual(detail.timeline.filter((entry:any)=>entry.kind==='import.note').map((entry:any)=>JSON.parse(entry.payload_json).importSource.sourceId),[note]);}
 // Fresh source pull, same account and exact source identities: native data and associations stay unchanged.
 let again=await json(api('/pulls','POST'));for(let i=0;i<20&&again.state!=='ready';i++)again=await json(api(`/pulls/${again.id}/advance`,'POST'));const replay=await json(api(`/pulls/${again.id}/preview`,'POST',mapping));await finish({...f,request},replay);assert.equal(await imported(),3);assert.equal(await f.db.prepare("SELECT count(*) n FROM timeline_entries WHERE kind='import.note' AND actor_id=?").bind(namespace).first('n'),3);await finish({...f,request},replay,'undo');
 progress('Unchanged connected rerun retained the original native identities and notes.');
 // A later native note retains its deal and dependency closure through source undo.
 const nativeNote=await json(await request(`records/opportunity/${id('deal','31')}/entries`,'POST',{kind:'note',text:'Later native note must survive',occurredAt:'2025-02-01T12:00:00Z'}));assert.ok(nativeNote.id);await finish({...f,request},dry,'undo');assert.equal((await json(await request(`records/opportunity/${id('deal','31')}`))).timeline.some((entry:any)=>JSON.parse(entry.payload_json).text==='Later native note must survive'),true);
 progress('Undo preserved a later native note and its dependency closure.');
 // A retained source containing a deleted person's mailbox cannot resume or expose that person.
 const fresh=await json(api(`/pulls/${again.id}/preview`,'POST',mapping));await finish({...f,request},fresh);const person=id('contact','23');await json(await request(`records/contact/${person}`,'DELETE',{confirmed:true}));assert.equal((await json(api(`/pulls/${again.id}`))).state,'withdrawn');assert.equal((await api(`/pulls/${again.id}/advance`,'POST')).status,409);assert.equal((await request(`imports/${fresh.id}/apply`,'POST',{fingerprint:fresh.fingerprint,confirmed:true})).status,409);assert.ok(!(await importCopies(f.db)).includes(network.address(23)));assert.ok(!JSON.stringify((await f.db.prepare('SELECT snapshot_json FROM crm_import_pipedrive_pulls').all()).results).includes(network.address(23)));
 progress('Erasure withdrew source snapshots, saved reviews and replay authority.');
 const archive=await publicArchive({...f,request});assert.ok(!JSON.stringify(archive).includes(token));assert.ok(!JSON.stringify(archive).includes(credential!.ciphertext));assert.ok(!JSON.stringify(archive).includes('crm_import_pipedrive'));
 await restoredPipedriveAuthority(archive,security,again.id,fresh.id);progress('The actual exported archive restored with no provider credential, pull or saved-review authority.');
 // Reconnecting cannot import the erased person from a fresh page either.
 await connect();
 let mixed=await json(api('/pulls','POST'));
 for(let page=0;page<20&&mixed.state==='pulling';page++)mixed=await json(api(`/pulls/${mixed.id}/advance`,'POST'));
 assert.equal(mixed.state,'failed');assert.match(mixed.error,/1 source row.*prior erasure/);
 assert.equal(mixed.counts.persons,undefined);
 assert.equal((await api(`/pulls/${mixed.id}/preview`,'POST',mapping)).status,409);
 assert.ok(!JSON.stringify((await f.db.prepare('SELECT snapshot_json FROM crm_import_pipedrive_pulls').all()).results).includes(network.address(23)));
 // Removing the person alone leaves a deal with an explicit buyer ID.
 // Even a deal rejected earlier for its currency must stay out of custody.
 network.snapshot.persons=network.snapshot.persons.filter(person=>person.id!==23);
 let linked=await json(api('/pulls','POST'));
 for(let page=0;page<20&&linked.state==='pulling';page++)linked=await json(api(`/pulls/${linked.id}/advance`,'POST'));
 assert.equal(linked.state,'failed');assert.equal(linked.resource,'deals');
 assert.equal(linked.counts.persons,2);assert.equal(linked.counts.deals,undefined);
 assert.match(linked.error,/1 source row.*prior erasure/);
 // Exclude the deal and both notes at source. Revocation must still
 // invalidate the remaining customers' saved Apply authority.
 network.snapshot.deals=network.snapshot.deals.filter(deal=>deal.person_id!==23);
 network.snapshot.notes=network.snapshot.notes.filter(note=>note.person_id!==23&&note.deal_id!==33);
 let authorized=await json(api('/pulls','POST'));for(let page=0;page<20&&authorized.state!=='ready';page++)authorized=await json(api(`/pulls/${authorized.id}/advance`,'POST'));
 assert.equal(authorized.state,'ready',authorized.error);
 assert.equal(authorized.counts.persons,2);assert.equal(authorized.counts.deals,2);assert.equal(authorized.counts.notes,2);
 const reviewed=await json(api(`/pulls/${authorized.id}/preview`,'POST',mapping));
 network.setRevoked(true);let revoked=await json(api('/pulls','POST'));revoked=await json(api(`/pulls/${revoked.id}/advance`,'POST'));assert.equal(revoked.state,'permission_refused');assert.match(revoked.error,/read permission/);
 assert.equal((await api('/pulls','POST')).status,409);assert.equal((await request(`imports/${reviewed.id}/apply`,'POST',{fingerprint:reviewed.fingerprint,confirmed:true})).status,409);assert.equal((await json(await request(`imports/${reviewed.id}`))).rows,undefined);assert.equal(await f.db.prepare('SELECT count(*) n FROM crm_import_pipedrive_connections').first('n'),0);
 network.setRevoked(false);assert.equal((await api(`/pulls/${authorized.id}/advance`,'POST')).status,409,'A provider recovering cannot revive a revoked credential');
 // Current native authority is checked on every source door, including an otherwise valid saved checkpoint.
 await createDependencies(f.db).auth.revoke(session.id);assert.equal((await api('/')).status,401);
 const freshSession=await createDependencies(f.db).auth.createSession(f.actor);session.token=freshSession.token;
 await json(api('/connection','DELETE'));assert.equal((await api('/pulls','POST')).status,409);assert.equal((await json(api('/'))).connected,false);assert.equal(await f.db.prepare('SELECT count(*) n FROM crm_import_pipedrive_connections').first('n'),0);
 assert.ok(network.requests.every(request=>request.method==='GET'&&request.authorization===`Bearer ${token}`));
}
