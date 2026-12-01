import {equalOperatorBrowser} from './team-operator-browser';
import {equalOperatorDoors} from './team-operator-doors';
import {privateEntriesProof} from './private-entries-proof';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fixture,collaborator,nativeRecord,signIn} from './fixture';
import {createDependencies} from '../../tests/support/dependencies';
import {createId} from '../../src/core/shared/ids';
import {legacyDatabase} from '../../src/core/features/access/legacy-database';
import {GraphRecords} from '../../src/core/features/graph/repository';
import {AccessService} from '../../src/core/features/access/service';
import {domainEventStatements} from '../../src/core/features/effects/event-statements';
import {isFullOperator} from '../../src/core/features/access/identity-class';
import {createApp} from '../../tests/support/app';

test('TEAM-001 signed-in peers use native and shared record actions while collaborators obey fields, grants and lifecycle fences',async()=>{const f=await fixture();try{
 const peerId=createId();await createDependencies(f.db).auth.ensureOperator({id:peerId,email:'peer@fold.test',displayName:'Native peer'});const peer=await signIn(f.db,'peer@fold.test');assert.equal(await isFullOperator(f.db,peerId),true);assert.equal((await f.access.listWorkspaces(peer.operator)).length,1);{const operator=peer.operator;assert.equal((await f.access.listWorkspaces(operator)).length,1);}
 const record=await nativeRecord(f,'company',{name:'Visible original',primary_domain:'secretneedle.test'}),hidden={result:await nativeRecord(f,'company',{name:'Forbidden original'})};
 await f.db.prepare("UPDATE graph_records SET visibility='restricted',owner_id=? WHERE id=? AND kind='company'").bind(f.nativeOperator.operatorId,hidden.result.ref.id).run();await f.db.prepare("UPDATE schema_types SET fields_json=? WHERE name='company'").bind(JSON.stringify({primary_domain:{sensitivity:'private'}})).run();
 const viewer=await collaborator(f,'seller'),context=await f.access.resolveOperatorContext(viewer.operator,'workspace','fields'),scoped=legacyDatabase(f.db,context),visible={result:record};
 const records=(await scoped.prepare('SELECT id,name,primary_domain FROM companies ORDER BY id').all<any>()).results;assert.deepEqual(records,[{id:visible.result.ref.id,name:'Visible original',primary_domain:null}]);
 assert.equal((await scoped.prepare('SELECT count(*) AS n FROM companies').first<any>())?.n,1);assert.equal((await f.graph.searchRecords(context,{types:['company'],query:'secretneedle',fields:[],filters:{},limit:10})).items.length,0);assert.equal((await f.graph.searchRecords(context,{types:['company'],query:'Visible',fields:[],filters:{},limit:10})).items.length,1);
 const {RecordsRepository}=await import('../../src/core/features/records/repository');const repository=new RecordsRepository(scoped);const search=await repository.search('company','secretneedle',{});assert.equal(JSON.stringify(search).includes(visible.result.ref.id),false);
 await assert.rejects(scoped.prepare('SELECT * FROM graph_records').all());await assert.rejects(scoped.prepare('SELECT * FROM sqlite_master').all());
 await assert.rejects(scoped.prepare('UPDATE companies SET name=? WHERE id=?').bind('Intrusion',hidden.result.ref.id).run());await assert.rejects(scoped.prepare('UPDATE companies SET primary_domain=? WHERE id=?').bind('leak.test',visible.result.ref.id).run());await scoped.prepare('UPDATE companies SET name=? WHERE id=?').bind('Permitted edit',visible.result.ref.id).run();
 const native=await f.access.resolveOperatorContext(peer.operator,'workspace','full');assert.equal((await f.graph.getRecord(native,record.ref,['primary_domain'])).fields.primary_domain,'secretneedle.test');assert.equal((await f.graph.getRecord(native,hidden.result.ref,['name'])).fields.name,'Forbidden original');
 await assert.rejects(f.admin.setMembership(await f.nativeContext(),peerId,'guest','removed'));await assert.rejects(f.admin.invite(await f.nativeContext(),{email:peer.operator.email,role:'guest',expiresAt:new Date(Date.now()+86400000).toISOString()}));
 const grant=await f.admin.grant(await f.nativeContext(),{subjectKind:'operator',subjectId:viewer.operator.operatorId,resourceType:'company',resourceId:record.ref.id,actions:['graph.read'],fields:['primary_domain'],purpose:'Review this exact field',expiresAt:null});const granted=await f.access.resolveOperatorContext(viewer.operator,'workspace','grant');assert.equal((await f.graph.getRecord(granted,record.ref,['primary_domain'])).fields.primary_domain,'secretneedle.test');const prepared=legacyDatabase(f.db,granted).prepare('SELECT primary_domain FROM companies WHERE id=?').bind(record.ref.id);await f.admin.revokeGrant(await f.nativeContext(),grant.id);await assert.rejects(prepared.first());
 const query=legacyDatabase(f.db,await f.access.resolveOperatorContext(viewer.operator,'workspace','before-removal')).prepare('SELECT id FROM companies');await f.admin.setMembership(await f.nativeContext(),viewer.operator.operatorId,'seller','removed');await assert.rejects(query.all());assert.equal(await createDependencies(f.db).auth.authenticate(viewer.cookie),undefined);await assert.rejects(f.admin.setMembership(await f.nativeContext(),viewer.operator.operatorId,'seller','active'));assert.equal(await isFullOperator(f.db,viewer.operator.operatorId),false);
 const newSession=await createDependencies(f.db).auth.createSession(viewer.operator.operatorId),operator=(await createDependencies(f.db).auth.authenticate(`__Host-orbit_session=${newSession.token}`))!;await assert.rejects(f.access.resolveOperatorContext(operator,'workspace','removed'));const invitation=await f.admin.invite(await f.nativeContext(),{email:operator.email,role:'guest',expiresAt:new Date(Date.now()+86400000).toISOString()});await f.admin.accept(operator,invitation.token);const renewed=await f.access.resolveOperatorContext(operator,'workspace','reauthorized');assert.equal((await f.graph.searchRecords(renewed,{types:['company'],query:'',fields:[],filters:{},limit:10})).items.length,0);assert.equal(await isFullOperator(f.db,operator.operatorId),false);
 await privateEntriesProof(f);
 await equalOperatorDoors();
 await equalOperatorBrowser();
 }finally{await f.close();}});

test('selected original nested-private and assembled-read assertions run against an accepted collaborator and native positive',async()=>{const f=await fixture();try{
 const native=await nativeRecord(f,'company',{name:'Public name',custom_fields:{margin:'nestedsecret',ordinary:'retained source'}}),record={result:native};await f.db.prepare("UPDATE schema_types SET fields_json=? WHERE name='company'").bind(JSON.stringify({'custom_fields_json.margin':{sensitivity:'private'}})).run();const viewer=await collaborator(f,'seller');f.operator=viewer.operator;const current=await f.context();
 assert.equal((await f.graph.getRecord(current,record.result.ref,[])).fields.custom_fields_json,undefined);assert.equal((await f.graph.searchRecords(current,{types:['company'],query:'nestedsecret',fields:[],filters:{},limit:5})).items.length,0);const scoped=legacyDatabase(f.db,current);assert.equal((await scoped.prepare('SELECT custom_fields_json FROM companies WHERE id=?').bind(record.result.ref.id).first<any>())?.custom_fields_json,null);await assert.rejects(scoped.prepare('UPDATE companies SET custom_fields_json=? WHERE id=?').bind('{}',record.result.ref.id).run());
 assert.equal((await f.graph.getRecord(await f.nativeContext(),native.ref,['custom_fields_json'])).fields.custom_fields_json,'{"margin":"nestedsecret","ordinary":"retained source"}');
 await f.admin.grant(await f.nativeContext(),{subjectKind:'operator',subjectId:viewer.operator.operatorId,resourceType:'legacy',resourceId:'*',actions:['legacy.read'],fields:[],purpose:'Use the native record list with existing field grants',expiresAt:null});
 const app=createApp({database:f.db,assets:{fetch:async()=>new Response('')}});
 async function nativeSearch(query:string,cookie:string){
  const response=await app.request('https://orbit.test/api/v1/records/company?'+new URLSearchParams({q:query}),{headers:{Cookie:cookie}});
  assert.equal(response.status,200);
  return ((await response.json()) as {records:{id:string}[]}).records.map(row=>row.id);
 }
 assert.deepEqual(await nativeSearch('Public name',viewer.cookie),[native.ref.id],'the collaborator can find the shared company');
 assert.deepEqual(await nativeSearch('nestedsecret',viewer.cookie),[],'a native list match cannot disclose an unshared custom value');
 assert.deepEqual(await nativeSearch('nestedsecret',f.cookie),[native.ref.id],'the full operator can find the same custom value');
 const currentAfterGrant=await f.context();
 let intercepted=false;const db=new Proxy(f.db,{get(target,key){if(key==='batch')return async(statements:D1PreparedStatement[])=>{if(!intercepted){intercepted=true;await target.prepare('UPDATE sessions SET revoked_at=? WHERE id=?').bind(new Date().toISOString(),f.operator.sessionId).run();}return target.batch(statements);};const member=Reflect.get(target,key);return typeof member==='function'?member.bind(target):member;}});const graph=new GraphRecords(db,new AccessService(db),domainEventStatements);await assert.rejects(graph.getRecord(currentAfterGrant,record.result.ref,['name']));assert.equal(intercepted,true);
 }finally{await f.close();}});
