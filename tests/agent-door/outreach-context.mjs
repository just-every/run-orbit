import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {reviewedConsent} from '../support/delegation-consent.mjs';
import {challenge} from '../../src/core/features/delegation/token.ts';
import {random} from '../../src/core/features/delegation/protocol.ts';

// Replay and then repeat a real public enquiry. Do not infer a unique deal
// when the form links the same person to more than one.
export async function repeatEnquiry({native,request},tool,email,contact) {
  const root = '/api/v2/workspaces/workspace/forms';
  async function post(path, body) {
    const response = await native(root+path,body);
    assert.ok(response.ok, path+' HTTP '+response.status);
    return response.json();
  }
  const title = 'Synthetic enquiry';
  const form = await post('', {
    form:{title,consentWording:null,createOpportunity:true,companyByEmailDomain:true,
      assignment:{mode:'unassigned',operatorIds:[]},fields:['name','email','message'].map(id=>({id,label:id,required:true}))},
    landing:{title,heading:title,paragraphs:['Describe the project.']},
  });
  const slug = 'outreach-history', capture = {maxRecords:5,expiresAt:new Date(Date.now()+3600000).toISOString()};
  const page = await post('/compile',{slug,formId:form.id,revision:form.revision,reviewedHash:form.hash,...capture});
  const operation = '/publications/'+page.operationId;
  await post(operation+'/approve',{artifactHash:page.hash,formRevision:page.formRevision,capture});
  await post(operation+'/publish',{});
  return async deals => {
    const path = '/api/public/forms/'+slug, idempotencyKey = crypto.randomUUID();
    const proof = await request(path+'/challenge',{idempotencyKey});
    assert.equal(proof.status,200);
    const body = {operationId:page.operationId,revision:page.formRevision,idempotencyKey,fillToken:(await proof.json()).token,
      values:{name:'Case',email,message:'Synthetic request'}};
    await wait(2100);
    const original = await request(path,body);
    assert.equal(original.status,200);
    const {submissionId} = await original.json();
    const replay = await (await request(path,body)).json();
    assert.equal(replay.replayed,true);
    assert.equal(replay.submissionId,submissionId);
    const {submissions} = await tool('forms.submissions',{formId:form.id},'forms:submissions');
    const matches = submissions.filter(s=>s.id===submissionId);
    assert.equal(matches.length,1);
    const [receipt] = matches;
    assert.equal(receipt.contact_id,contact);
    assert.equal(receipt.review_required,1);
    const {signal,links} = await tool('signals.read',{id:receipt.signal_id},'signals:read');
    assert.equal(signal.received_at,receipt.created_at);
    assert.deepEqual(links.filter(l=>l.record_type==='opportunity').map(l=>l.record_id).sort(),deals.sort());
    assert.doesNotMatch(JSON.stringify([submissions,signal]),/Private |Source text/);
    return receipt;
  };
}

export async function selectedRecordOnly({native,formPost,request},opportunity_id,message_id) {
  const client_id = 'history-reader', redirect_uri = 'https://reader.example.test/callback';
  assert.equal((await formPost('/delegation/clients',{id:client_id,redirect_uri},true)).status,303);
  const verifier = random();
  const input = {client_id,redirect_uri,response_type:'code',state:random(),account_id:'workspace',
    code_challenge:await challenge(verifier),code_challenge_method:'S256',scope:'crm.evidence.read',
    targets:JSON.stringify(['opportunities/'+opportunity_id])};
  const consent = await formPost('/delegation/authorize',await reviewedConsent(input,native),true);
  assert.equal(consent.status,303);
  const code = new URL(consent.headers.get('location')).searchParams.get('code');
  const exchange = await formPost('/api/delegation/v1/token',{
    client_id,redirect_uri,grant_type:'authorization_code',code,code_verifier:verifier,
  });
  assert.equal(exchange.status,200);
  const {access_token} = await exchange.json();
  const version = '2026-07-28', method = 'tools/call';
  async function read(name,args,status) {
    const response = await request('/mcp',{jsonrpc:'2.0',id:1,method,
      params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':version}}},
      {Authorization:'Bearer '+access_token,'MCP-Method':method,'MCP-Name':name,'MCP-Protocol-Version':version});
    assert.equal(response.status,status);
    const body = await response.json();
    assert.doesNotMatch(JSON.stringify(body),/Private |Source text/);
    return body.result?.structuredContent;
  }
  assert.equal((await read('orbit.records.read',{kind:'opportunity',id:opportunity_id},200)).ref.id,opportunity_id);
  await read('orbit.drafts.read',{opportunity_id,message_id},403);
  const cutoff = new Date().toISOString();
  await read('orbit.prospects.list',{supplyFrom:'2025-01-01T00:00:00Z',supplyTo:cutoff,
    supplyReach:{asOf:cutoff},supplyOpportunityId:opportunity_id},403);
  await read('orbit.assistance.preview',{opportunity_id,feature:'explanation'},403);
}
