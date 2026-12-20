import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {unstable_DevEnv} from 'wrangler';
import {accessToken,autonomousPolicy,policyEnvelope,signJws} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {availablePort} from '../support/available-port';
import {isolatedDatabase} from '../support/isolated-database';
import {identityVars} from '../support/worker-identity.mjs';

// Run after build. Only the clock tie is arranged directly in disposable D1.
const port = await availablePort(), origin = 'http://127.0.0.1:'+port;
const issuer = 'https://issuer.example.test', installationId = 'synthetic-orbit', business = 'synthetic-sales';
const person = {sub:'synthetic-seller',email:'seller@orbit.example.test'};
const {privateKey,publicKey} = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const keys = {test:await crypto.subtle.exportKey('jwk',publicKey)};
const signer = {privateKey,kid:'test',issuer,installationId};
const context = {origin,signer,person,business,agentId:'synthetic-reader',consent:'synthetic-consent',
  surface:{tools:[],specialist:'sales rep'},revision:0,seq:0};
const vars = {...identityVars(origin,person.email),SETUP_TOKEN:crypto.randomUUID(),RER_OWNER_CLAIM_ISSUER:issuer,
  RER_OWNER_CLAIM_INSTALLATION_ID:installationId,RER_OWNER_CLAIM_APP_ORIGIN:origin,RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify(keys),
  RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:origin,subject:installationId,keys})};
const fixture = await isolatedDatabase();
let runtime:unstable_DevEnv;
async function start() {
  await fixture.close();
  runtime = new unstable_DevEnv();
  const worker = await runtime.startWorker({config:resolve('dist/server/wrangler.json'),
    bindings:Object.fromEntries(Object.entries(vars).map(([name,value])=>[name,{type:'secret_text' as const,value}])),
    dev:{remote:false,persist:fixture.directory,watch:false,inspector:false,server:{hostname:'127.0.0.1',port},
      outboundService:async()=>{throw Error('Unexpected outbound request');}}});
  await worker.ready;
}
const post = (path:string,body:object,headers:Record<string,string>={})=>fetch(origin+path,{method:'POST',redirect:'manual',
  headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
let rpc = 0;
async function call(name:string,args:object,scope:string,status=200,bearer?:string) {
  const version = '2026-07-28';
  const response = await post('/mcp',{jsonrpc:'2.0',id:++rpc,method:'tools/call',
    params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':version}}},
    {Authorization:'Bearer '+(bearer??await accessToken(context,{scope})),'MCP-Protocol-Version':version,'MCP-Method':'tools/call','MCP-Name':name});
  assert.equal(response.status,status,name+' HTTP '+response.status);
  if(status!==200) return;
  const {result,error} = await response.json() as any;
  assert.equal(error,undefined);
  assert.equal(result.isError,false,JSON.stringify(result._meta['com.runeditrun/error']));
  return result.structuredContent;
}

try {
  await start();
  const iat = Math.floor(Date.now()/1000);
  const sign = (typ:string,fields:object)=>signJws(privateKey,'test',typ,{v:1,iss:issuer,aud:origin,email:person.email,
    jti:crypto.randomUUID(),iat,exp:iat+300,...fields});
  const claim = await post('/auth/owner-claim',{token:await sign('rer-owner-claim+jwt',{installationId}),displayName:'Synthetic Seller',returnTo:'/agents'});
  assert.equal(claim.status,303);
  const Cookie = claim.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await post('/api/rer/business-settings',{settings:await sign('rer-business-settings+jwt',{sub:installationId,
    business,rev:1,values:{display_name:'Synthetic sales'},logo:null,team:[],owner_id:person.sub})})).status,200);
  const native = async (path:string,body:object)=>{
    const response = await post('/api/v1/'+path,body,{Cookie});
    assert.ok(response.ok,path+' HTTP '+response.status);
    return response.json() as Promise<any>;
  };
  await native('setup',{ownerName:'Synthetic Seller',name:'Synthetic sales',timezone:'UTC',currency:'USD',stages:'Discovery\nQualified\nProposal'});
  const {policy} = await policyEnvelope(context,autonomousPolicy());
  assert.equal((await post('/api/rer/agent-policy',{policy})).status,200);
  const stages = (await call('orbit.pipelines.list',{},'records:read')).pipelines.find((p:any)=>p.is_default).stages;
  const stage = (name:string)=>stages.find((s:any)=>s.name===name).id;
  const company = {name:'Synthetic Mill',domain:'mill.example.test'};
  const {results:[lead,second]} = await call('orbit.prospects.add',{idempotency_key:'mill-intake',stageId:stage('Discovery'),
    source:{name:'Mill list',asOf:new Date().toISOString()},leads:['sam','bea'].map(name=>({company,
      person:{name,email:name+'@mill.example.test'},fit:{value:'fit',reason:'Synthetic fit'}}))},'prospects:write');
  assert.ok(lead.opportunityId && lead.contactId && second.contactId);
  assert.equal(second.companyId,lead.companyId);
  const id = lead.opportunityId, exact = {supplyOpportunityId:id};
  const list = async (args:object=exact)=>(await call('orbit.prospects.list',args,'prospects:read')).supply;
  const summary = await list({});
  assert.equal(summary.total.added,2);
  assert.equal(summary.leads,undefined);
  assert.equal((await list()).leads[0].leadId,lead.leadId);
  await call('orbit.prospects.list',exact,'records:read',403);
  const other = await native('records/opportunity',{title:'Other order',stage_id:stage('Discovery'),company_id:lead.companyId,
    value_cents:0,contact_ids:[lead.contactId],primary_contact_id:lead.contactId});
  const reply = (deal:string,contactId:string)=>native('workbench/opportunities/'+deal+'/events',{
    type:'email.replied',subject:'Private reply',occurredAt:new Date().toISOString(),eventId:crypto.randomUUID(),contactId});
  const edit = (fields:object)=>call('orbit.records.update',{kind:'opportunity',id,fields,idempotency_key:crypto.randomUUID()},'records:write');
  const move = (name:string)=>edit({stage_id:stage(name)});
  await edit({contact_ids:[lead.contactId,second.contactId],primary_contact_id:lead.contactId});
  await reply(other.id,lead.contactId);
  await reply(id,second.contactId);
  await move('Qualified');
  assert.deepEqual((await list({supplyOpportunityId:other.id})).leads,[]);
  const before = await list();
  assert.equal(before.total.replied,0);
  assert.equal(before.leads[0].replySignalId,null);
  const first = await reply(id,lead.contactId);
  const answered = await list();
  assert.equal(answered.leads[0].replySignalId,first.id);
  assert.equal(answered.leads[0].qualificationEntryId,null);
  assert.equal(answered.total.qualified,0);

  // Freeze a real stage event at the reply receipt time, without relying on scheduler precision.
  await runtime.teardown();
  await fixture.reopen();
  const change = await fixture.db.prepare("UPDATE timeline_entries SET occurred_at=? WHERE kind='stage.changed' AND id IN (SELECT timeline_entry_id FROM timeline_entry_records WHERE record_id=?)")
    .bind(answered.leads[0].replyReceivedAt,id).run();
  assert.equal(change.meta.changes,1);
  await start();
  assert.deepEqual((await list()).leads,answered.leads);
  assert.equal((await list()).total.qualified,0);
  await move('Proposal');
  const custom = await list({...exact,qualifiedStageId:stage('Proposal')});
  assert.equal(custom.leads[0].qualifiedStageId,stage('Proposal'));
  assert.equal(custom.total.qualified,1);
  assert.equal((await list()).total.qualified,0);
  await move('Qualified');
  const qualified = (await list()).leads[0];
  assert.ok(qualified.qualificationEntryId && qualified.qualifiedAt>qualified.replyReceivedAt);
  assert.equal(qualified.qualifiedStageId,stage('Qualified'));
  assert.equal(qualified.contactId,lead.contactId);
  assert.equal(qualified.opportunityId,id);
  assert.equal(qualified.companyId,lead.companyId);
  assert.equal(qualified.lifecycle,'open');
  await reply(id,lead.contactId);
  await move('Discovery');
  await move('Qualified');
  await move('Proposal');
  await call('orbit.prospects.select',{companyId:lead.companyId,contactId:second.contactId,opportunityId:null,
    expectedRevision:(await call('orbit.prospects.list',{},'prospects:read')).items[0].revision,idempotency_key:'change-selection'},'prospects:write');
  const lifecycle = (state:string)=>native('records/opportunity/'+id+'/lifecycle',{state,reason:'Private reason'});
  await lifecycle('lost');
  const page = await list({includeLeads:true,limit:1});
  assert.ok(page.nextLead);
  const next = await list({afterLead:page.nextLead,limit:1});
  assert.equal(next.nextLead,null);
  assert.deepEqual(page.bySource,next.bySource);
  const rows = [...page.leads,...next.leads];
  assert.deepEqual(rows.find(row=>row.leadId===lead.leadId),{...qualified,lifecycle:'lost'});
  const missing = rows.find(row=>row.leadId===second.leadId);
  assert.deepEqual([missing.opportunityId,missing.lifecycle,missing.replySignalId,missing.qualifiedAt],[null,null,null,null]);
  assert.deepEqual(page.bySource,[{source:'Mill list',...page.total}]);
  const {added,replied,qualified:count,lost,open,won} = page.total;
  assert.deepEqual([added,replied,count,lost,open,won],[2,1,1,1,0,0]);
  assert.doesNotMatch(JSON.stringify(rows),/Private|@|Other order/);
  assert.deepEqual((await list({...exact,supplyTo:qualified.addedAt})).leads,[]);
  await lifecycle('open');
  const token_id = crypto.randomUUID(), token_exp = iat+300;
  const reader = await accessToken(context,{scope:'prospects:read',jti:token_id,iat,exp:token_exp});
  await call('orbit.prospects.list',exact,'prospects:read',200,reader);
  const revocation = await signJws(privateKey,'test','rer-agent-access-revocation+jwt',{
    iss:issuer,aud:origin,installation_id:installationId,business,token_id,token_exp,iat,exp:iat+300});
  assert.equal((await post('/api/rer/agent-access/revoke',{revocation})).status,200);
  await runtime.teardown();
  await fixture.reopen();
  const evidence = await fixture.db.prepare(`SELECT lead.received_at AS addedAt,reply.occurred_at AS replyOccurredAt,
    reply.received_at AS replyReceivedAt,move.occurred_at AS qualifiedAt
    FROM signals lead,signals reply,timeline_entries move WHERE lead.id=? AND reply.id=? AND move.id=? AND move.kind='stage.changed'`)
    .bind(lead.leadId,first.id,qualified.qualificationEntryId).first();
  assert.ok(evidence);
  assert.deepEqual(qualified,{...evidence,leadId:lead.leadId,source:'Mill list',companyId:lead.companyId,contactId:lead.contactId,
    opportunityId:id,lifecycle:'open',replySignalId:first.id,qualificationEntryId:qualified.qualificationEntryId,qualifiedStageId:stage('Qualified')});
  await start();
  await call('orbit.prospects.list',exact,'prospects:read',401,reader);
  const reopened = await list();
  assert.deepEqual(reopened.leads,[qualified]);
  assert.deepEqual(reopened.total,{...page.total,lost:0,open:1});
  console.log('Reopened after restart',reopened.bySource);
} finally {
  await runtime!.teardown();
  await fixture.dispose();
}
