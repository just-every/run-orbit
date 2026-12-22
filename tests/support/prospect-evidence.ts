import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getPlatformProxy} from 'wrangler';
import {defineTool} from '../../src/base/modules/agent-door/index.ts';
import {autonomousPolicy,policyEnvelope,signJws} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {AccessError} from '../../src/core/features/access/errors';
import {orbitAgentDoor,orbitBusinessSettings} from '../../src/core/features/agent-door';
import {nativeTool} from '../../src/core/features/agent-door/errors';
import {standard} from '../../src/core/features/agent-door/records';
import {operatorFromRequest} from '../../src/core/features/identity';
import {signSource} from '../../src/core/features/ingestion/booking-webhooks';
import {ProspectEvidence,prospectEvidenceScopes} from '../../src/core/features/prospecting/evidence';
import {stageName} from '../../src/core/features/records/archive-storage';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {createId} from '../../src/core/shared/ids';
import {createApp,identityBindings} from './app';
import {createDependencies} from './dependencies';
import {sessionCookieName,testAuth} from './test-auth';

export async function prospectEvidenceProof() {
  const directory = await mkdtemp(join(tmpdir(),'orbit-prospect-evidence-'));
  let platform:Awaited<ReturnType<typeof getPlatformProxy<{DB:D1Database}>>>|undefined;
  try {
    execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB',
      '--local','--config','wrangler.jsonc','--persist-to',directory],
    {env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'},timeout:150_000,stdio:'pipe',maxBuffer:16*1024*1024});
    platform = await getPlatformProxy<{DB:D1Database}>({
      configPath:'wrangler.jsonc',envFiles:['tests/support/no-local-settings.env'],
      persist:{path:join(directory,'v3')},remoteBindings:false
    });
    const db = platform.env.DB, origin = 'https://prospect.orbit.test';
    const deps = createDependencies(db);
    await deps.workspace.ensureWorkspace({
      name:'Prospect proof',timezone:'UTC',currency:'USD',workingHours:{},staleIntervalDays:14,
      awaitingResponseWorkingDays:5,freeMailDomains:[]
    });
    const owner = createId(), stage = createId(), initial = new Date().toISOString();
    await deps.auth.ensureOperator({id:owner,email:'owner@orbit.test',displayName:'Prospect operator'});
    await db.prepare('INSERT INTO pipeline_stages VALUES(?,?,0,?,?)').bind(stage,'Review',initial,initial).run();
    const session = await deps.auth.createSession(owner);
    const cookie = sessionCookieName+'='+session.token;
    const request = new Request(origin+'/app',{headers:{Cookie:cookie}});
    const bindings = identityBindings(db,request);
    const operator = await operatorFromRequest(request,bindings);
    assert.ok(operator);
    const app = createApp({
      database:db,assets:{fetch:async()=>new Response('synthetic asset')},
      sourceSecurity:createSourceSecurity({ORBIT_ENCRYPTION_KEY:'5c'.repeat(32)})
    });
    function signedIn(path:string,method='GET',body?:object,sessionCookie=cookie) {
      return app.request(origin+path,{method,headers:{Cookie:sessionCookie,Origin:origin,'Content-Type':'application/json'},
        ...(body ? {body:JSON.stringify(body)} : {})});
    }
    const native = (path:string,method?:string,body?:object)=>signedIn('/api/v1'+path,method,body);
    async function json<T>(path:string,method='GET',body?:object) {
      const response = await native(path,method,body);
      const text = await response.text();
      assert.ok(response.ok,`${method} ${path}: ${response.status} ${text}`);
      return JSON.parse(text) as T;
    }
    const create = (kind:string,body:object)=>json<{id:string}>('/records/'+kind,'POST',body).then(row=>row.id);
    const companyId = await create('company',{name:'Synthetic buying company',primary_domain:'buyer.example.test'});
    const otherCompany = await create('company',{name:'Separate synthetic company'});
    const email = 'buyer@buyer.example.test';
    const contactId = await create('contact',{
      name:'Synthetic buyer',company_id:companyId,email,job_title:'Analyst',contactability:'do_not_contact'
    });
    const outside = await create('contact',{name:'Separate synthetic buyer',company_id:otherCompany});
    const review = await json<{id:string}>('/records/ownership/review','POST',{kind:'company',ids:[companyId],ownerId:owner});
    await json('/records/ownership/'+review.id+'/apply','POST',{});

    let clock = Date.now();
    const iso = (offset=0)=>new Date(clock+offset).toISOString();
    const evidence = await ProspectEvidence.forOperator(db,operator,{now:()=>new Date(clock)});
    const read = ()=>evidence.readCandidate({companyId});
    let revision = (await evidence.saveSelection({companyId,expectedRevision:0,contactId:null,opportunityId:null})).revision;
    let view = await read();
    assert.equal(view.opportunity,null);
    assert.equal(view.company.ownerId,owner);
    assert.equal(view.emailPermission,'needs_exact_contact');
    assert.deepEqual(view.evidence.map(item=>item.status),['gap','gap','gap','gap']);
    const ext = (path:string,version='v1',observedAt=iso(-60000))=>({
      kind:'external',url:'https://sources.example.test/'+path,version,observedAt,basis:'observed'
    });
    async function save(dimension:string,value:string,source:object,expiresAt=iso(3_600_000),note?:string) {
      const saved = await evidence.recordClaim({companyId,expectedRevision:revision,dimension,value,source,expiresAt,...(note ? {note} : {})});
      revision = saved.revision;
      return saved.claimId;
    }
    const fit = await save('fit','fit',ext('public-fit'),iso(30_000),'Published buying criteria fit the synthetic offer.');
    await assert.rejects(save('role','Director',ext('public-role')), (error:AccessError)=>error.status===400);
    await assert.rejects(save('fit','fit',ext('public-fit?token=synthetic')), (error:AccessError)=>error.status===400);
    await assert.rejects(evidence.saveSelection({companyId,expectedRevision:revision,contactId:outside,opportunityId:null}),
      (error:AccessError)=>error.status===409);

    const opportunityId = (await json<{id:string}>('/workbench/opportunities','POST',{
      title:'Sourced synthetic opportunity',companyId,ownerId:owner,stageId:stage,valueCents:5000,
      contactIds:[contactId],primaryContactId:contactId
    })).id;
    revision = (await evidence.saveSelection({companyId,expectedRevision:revision,contactId,opportunityId})).revision;
    const {secret} = await json<{secret:string}>('/sources/prospect-fixture','PUT',{name:'Synthetic signed source',enabled:true});
    const occurredAt = iso(-5000);
    const event = JSON.stringify({
      eventId:'synthetic-prospect-signal',type:'form.submitted',subject:'Synthetic buyer asked for a product summary',
      occurredAt,record:{type:'contact',id:contactId}
    });
    const timestamp = String(Math.floor(Date.now()/1000));
    const signed = await app.request(origin+'/api/v1/signals/prospect-fixture',{method:'POST',headers:{
      'Content-Type':'application/json','X-Orbit-Timestamp':timestamp,
      'X-Orbit-Signature':await signSource(secret,timestamp+'.'+event)
    },body:event});
    assert.ok(signed.ok,await signed.text());
    const signal = (await read()).nativeSignals.find(row=>row.sourceEventId==='synthetic-prospect-signal');
    assert.ok(signal);
    assert.equal(signal.link,'contact');
    assert.equal(signal.occurredAt,occurredAt);
    const timer = await save('timing','now',{kind:'signal',id:signal.id,link:'contact',basis:'inferred'});

    const role1 = await save('role','Director',ext('public-role'),iso(3_600_000),'Synthetic role observation');
    const role2 = await save('role','Analyst',ext('another-source'));
    const permission = await save('email_eligibility','supports',ext('public-channel'));
    view = await read();
    assert.equal(view.opportunity?.ownerId,owner);
    assert.equal(view.contact?.id,contactId);
    assert.deepEqual(view.claims.find(item=>item.id===role1)?.record,{kind:'contact',id:contactId});
    assert.equal(view.evidence.find(x=>x.dimension==='role')?.status,'conflict');
    assert.equal(view.emailPermission,'do_not_contact');
    assert.equal((await native('/workbench/opportunities/'+opportunityId+'/drafts','POST',{
      contactId,subject:'Synthetic proposal',body:'A private prepared message'
    })).status,409);

    const later = await save('fit','not_fit',ext('public-fit','v2',iso(-1000)),iso(45_000));
    await assert.rejects(save('fit','fit',ext('public-fit','v1',iso(-2000))), (error:AccessError)=>error.status===409);
    revision = (await evidence.withdrawClaim({companyId,expectedRevision:revision,claimId:permission})).revision;
    await json('/sources/prospect-fixture','PATCH',{enabled:false});
    await json('/sources/prospect-fixture','PATCH',{enabled:true});
    view = await read();
    const stale = (id:string)=>view.claims.find(item=>item.id===id)?.staleReason;
    assert.equal(stale(fit),'superseded');
    assert.equal(stale(timer),'source_changed','Re-enabling the source keeps previously observed material stale.');
    assert.equal(stale(permission),'withdrawn');
    assert.equal(view.evidence.find(x=>x.dimension==='email_eligibility')?.status,'gap');

    const current = await json<{record:{updated_at:string;contactability_revision:number}}>('/records/contact/'+contactId);
    await json('/records/contact/'+contactId+'/clear-do-not-contact','POST',{
      confirmed:true,email,updatedAt:current.record.updated_at,revision:current.record.contactability_revision
    });
    const draft = await json<{id:string}>('/workbench/opportunities/'+opportunityId+'/drafts','POST',{
      contactId,subject:'Synthetic proposal',body:'A private prepared message'
    });
    const {draft:saved} = await json<{draft:{id:string;revision:number;subject:string;body:string}}>('/drafts/'+draft.id);
    view = await read();
    assert.equal(view.emailPermission,'nothing_recorded','The stop is lifted and the eligibility claim is withdrawn.');
    assert.equal(stale(role1),'record_changed');
    assert.equal(stale(role2),'record_changed');
    assert.deepEqual(view.drafts,[{id:saved.id,revision:saved.revision,isStale:false,store:'opportunity'}]);
    assert.equal(saved.subject,'Synthetic proposal');
    assert.equal(saved.body,'A private prepared message');
    assert.equal((await native('/workbench/drafts/'+draft.id+'/approve','POST',{revision:saved.revision})).status,503);
    assert.equal(await db.prepare('SELECT count(*) AS n FROM outbound_messages').first('n'),0);
    assert.equal(await db.prepare('SELECT count(*) AS n FROM record_mail_outbound_messages').first('n'),0);

    clock += 60_000;
    view = await read();
    assert.equal(stale(later),'expired');
    assert.equal(view.evidence.find(x=>x.dimension==='fit')?.status,'gap');
    const competing = await Promise.allSettled([
      evidence.saveSelection({companyId,expectedRevision:revision,contactId,opportunityId}),
      evidence.saveSelection({companyId,expectedRevision:revision,contactId,opportunityId})
    ]);
    assert.equal(competing.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(competing.filter(result=>result.status==='rejected' && result.reason instanceof AccessError && result.reason.status===409).length,1);

    await agentSelectionProof(bindings,owner,otherCompany);
    const first = await evidence.list({limit:1});
    assert.equal(first.items.length,1);
    assert.ok(first.next);
    const second = await evidence.list({limit:1,after:first.next});
    assert.equal(second.items.length,1);
    assert.notEqual(first.items[0].company.id,second.items[0].company.id);
    assert.equal(second.next,null);

    const archive = await json<{id:string}>('/records/archive/exports','POST',{});
    const snapshot = stageName(archive.id,'prospect_evidence_claims').replace('archive_stage_','archive_snapshot_');
    const catalog = await db.prepare('SELECT manifest_json FROM archive_jobs WHERE id=?')
      .bind(archive.id).first<{manifest_json:string}>();
    assert.ok(catalog);
    const manifest = JSON.parse(catalog.manifest_json) as {tables:{name:string;columns:string[]}[]};
    const columns = manifest.tables.find(table=>table.name==='prospect_evidence_claims')?.columns;
    assert.ok(manifest.tables.some(table=>table.name==='prospect_candidates'));
    assert.ok(columns?.includes('id'));
    assert.ok(await db.prepare(`SELECT 1 FROM ${snapshot} WHERE c_${columns.indexOf('id')}=?`).bind(role1).first());

    const savedRevision = (await read()).revision;
    await json('/records/contact/'+contactId,'DELETE',{confirmed:true});
    assert.equal((await native('/records/archive/exports/'+archive.id)).status,404);
    assert.equal(await db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').bind(snapshot).first(),null);
    view = await read();
    assert.equal(view.selection.contactId,null);
    assert.equal(view.selection.opportunityId,opportunityId);
    assert.ok(view.revision>savedRevision);
    assert.ok(view.claims.some(item=>item.id===later));
    assert.ok(view.claims.every(item=>![role1,role2,permission,timer].includes(item.id)));
    assert.deepEqual(view.drafts,[]);
    assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);

    const collaboratorEmail = 'guest@orbit.test';
    const invite = await signedIn('/api/v2/access/workspaces/workspace/invitations','POST',{
      email:collaboratorEmail,role:'guest',expiresAt:iso(86_400_000)
    });
    assert.equal(invite.status,200);
    const {token} = await invite.json() as {token:string};
    const collaborator = await db.prepare('SELECT id FROM operators WHERE email=?').bind(collaboratorEmail).first<{id:string}>();
    assert.ok(collaborator);
    const collaboratorSession = await deps.auth.createSession(collaborator.id);
    const collaboratorCookie = sessionCookieName+'='+collaboratorSession.token;
    const accepted = await signedIn('/api/v2/access/invitations/accept','POST',{token},collaboratorCookie);
    assert.equal(accepted.status,200);
    const collaboratorOperator = await operatorFromRequest(new Request(origin+'/app',{headers:{Cookie:collaboratorCookie}}),bindings);
    assert.ok(collaboratorOperator);
    await assert.rejects(ProspectEvidence.forOperator(db,collaboratorOperator),(error:AccessError)=>error.status===403);

    // Native capability is checked again at the read, after the session was admitted.
    await testAuth(db).revoke(session.id);
    await assert.rejects(read(),(error:AccessError)=>error.status===403);
  } finally {
    try { await platform?.dispose(); } finally { await rm(directory,{recursive:true,force:true}); }
  }
}

async function agentSelectionProof(bindings:ReturnType<typeof identityBindings>,owner:string,companyId:string) {
  const key = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const origin = bindings.AUTH_ORIGIN!, issuer = 'https://business.example.test', installationId = 'prospect-evidence-test';
  const tool = nativeTool(defineTool({
    name:'orbit.prospects.select',title:'Retain a candidate',description:'Save the exact selected CRM identities.',
    scope:prospectEvidenceScopes.write,readOnly:false,classes:['standard'],clauses:['PROSPECT-001'],
    inputSchema:{type:'object',properties:{companyId:{type:'string'},contactId:{type:'null'},opportunityId:{type:'null'},
      expectedRevision:{type:'integer'}},required:['companyId','contactId','opportunityId','expectedRevision']},
    outputSchema:{type:'object'},
    target:args=>({kind:'company',id:String(args.companyId)}),
    summary:args=>({target:{id:String(args.companyId)},items:['Retain this company as a candidate without selecting a contact or opportunity.']}),
    classify:async(_args,ctx)=>{await ProspectEvidence.forAgent(bindings,ctx);return standard();},
    run:async(args,ctx)=>({result:await (await ProspectEvidence.forAgent(bindings,ctx)).saveSelection(args)})
  }));
  const publicKey = await crypto.subtle.exportKey('jwk',key.publicKey);
  const paired = {
    ...bindings,RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,
    RER_OWNER_CLAIM_APP_ORIGIN:origin,RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify({test:publicKey}),
    RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:origin,subject:installationId,keys:{test:publicKey}})
  };
  const door = orbitAgentDoor(paired,[tool],[]);
  const who = {person:{id:owner},agent:{id:'prospect-fixture-agent',name:'Prospect test agent'},scopes:[prospectEvidenceScopes.write]};
  const args = {companyId,contactId:null,opportunityId:null,expectedRevision:0,idempotency_key:'synthetic-selection'};
  const call = ()=>door.invoke(tool.name,args,who);
  assert.equal((await call()).code,'policy_unset');
  const policy = autonomousPolicy();
  async function adopt(seq:number,paused:boolean,status=200) {
    const envelope = await policyEnvelope({origin,business:'prospect-test-company',seq:seq-1,revision:0,
      signer:{privateKey:key.privateKey,kid:'test',issuer,installationId}},policy,{paused});
    const response = await door.handle(new Request(origin+'/api/rer/agent-policy',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({policy:envelope.policy})}));
    assert.equal(response?.status,status,await response?.text());
  }
  // A policy waits for the Business settings of the same installation.
  await adopt(1,true,409);
  await bindings.DB.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(owner).run();
  const now = Math.floor(Date.now()/1000);
  const settings = await signJws(key.privateKey,'test','rer-business-settings+jwt',{v:1,iss:issuer,aud:origin,sub:installationId,
    business:'prospect-test-company',email:'owner@orbit.test',jti:crypto.randomUUID(),iat:now,exp:now+300,rev:1,
    values:{display_name:'Prospect proof'},logo:null,team:[],owner_id:'prospect-business-owner'});
  const saved = await orbitBusinessSettings(paired).handle(new Request(origin+'/api/rer/business-settings',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({settings})}));
  assert.equal(saved?.status,200,await saved?.text());
  await adopt(1,true);
  assert.equal((await call()).code,'agents_paused');
  assert.equal(await bindings.DB.prepare('SELECT revision FROM prospect_candidates WHERE company_id=?').bind(companyId).first(),null);
  await adopt(2,false);
  const result = await call();
  assert.equal(result.outcome,'done',JSON.stringify(result));
  assert.deepEqual(result.result,{companyId,revision:1});
  assert.equal(await bindings.DB.prepare(`SELECT json_extract(details_json,'$.preparedBy.agent.id') AS id
    FROM audit_entries WHERE action='prospect.selection_saved' AND entity_id=?`).bind(companyId).first('id'),who.agent.id);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  await prospectEvidenceProof();
  console.log('PROSPECT-001 and PROSPECT-002 native evidence scenario passed.');
}
