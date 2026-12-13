import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';

const forms = '/api/v2/workspaces/workspace/forms';
let callbackSuffix = 0;

export async function prepareProspects({request,origin,cookie,database}, ownerId) {
 const db = await database('DB');
 // Different policy phases share the disposable installation and its loopback
 // network. Wait for its public form rate window when it cannot fit two more.
 const expiry = await db.prepare(`SELECT max(expires_at) AS expires_at FROM public_rate_limits
  WHERE bucket LIKE 'form-network:%' AND count>8`).first('expires_at');
 const remaining = Number(expiry)-Date.now();
 if(remaining>0) await wait(remaining+5);
 async function native(path, body, {authenticated = true, method = body ? 'POST' : 'GET'} = {}) {
  const response = await request(new URL(path,origin).href,{
   method, headers:{Origin:origin,'Content-Type':'application/json',...(authenticated?{Cookie:cookie}:{})},
   ...(body?{body:JSON.stringify(body)}:{}),
  });
  assert.ok(response.ok,path+' '+response.status);
  return response.json();
 }
 await native('/api/v1/calls/settings',{
  accountSid:'AC'+'1'.repeat(32),token:'synthetic-orbit-calling-edge',from:'+12025550132',operatorPhone:'+12025550133',
 },{method:'PUT'});
 async function inquiry(channel) {
  const nonce=randomUUID(),slug='prospect-'+nonce;
  const phone=channel==='Phone'?'+120255501'+String(callbackSuffix++).padStart(2,'0'):null;
  const fields=[
   {id:'name',label:'Name',required:true},{id:'email',label:'Email',required:true},{id:'message',label:'Request',required:true},
   ...(phone?[{id:'phone',label:'Callback number',required:true},
    {id:'preferred_channel',label:'How should we respond?',required:true,type:'picklist',choices:['Phone','Email']}]:[]),
  ];
  const form=await native(forms,{
   form:{title:'Sales enquiry',fields,consentWording:null,createOpportunity:true,companyByEmailDomain:true,
    assignment:{mode:'fixed',operatorIds:[ownerId]}},
   landing:{title:'Sales enquiry',heading:'Talk with sales',paragraphs:['Ask about reporting.']},
  });
  const publication=await native(forms+'/compile',{formId:form.id,revision:form.revision,reviewedHash:form.hash,slug,
   maxRecords:3,expiresAt:new Date(Date.now()+86_400_000).toISOString()});
  const operation=forms+'/publications/'+publication.operationId;
  await native(operation+'/approve',{artifactHash:publication.hash,formRevision:form.revision});
  await native(operation+'/publish',{});
  const capture='/api/public/forms/'+slug,idempotencyKey=randomUUID();
  const challenge=await native(capture+'/challenge',{idempotencyKey},{authenticated:false});
  const values={name:'Synthetic enquiry customer',email:'buyer@'+nonce+'.example.invalid',message:'Please follow up about reporting.',
   ...(phone?{phone,preferred_channel:channel}:{})};
  await wait(2100);
  const submitted=await native(capture,{revision:form.revision,operationId:publication.operationId,idempotencyKey,
   values,honeypot:'',fillToken:challenge.token},{authenticated:false});
  const observations=await native(forms+'/'+form.id+'/submissions');
  const observation=observations.find(item=>item.id===submitted.submissionId);
  assert.equal(observation?.contact_basis.kind,'inquiry');
  assert.equal(observation.contact_basis.accepted,true);
  const source=await db.prepare(`SELECT o.id AS opportunityId,o.company_id AS companyId
   FROM signal_links link JOIN opportunities o ON o.id=link.record_id
   WHERE link.record_type='opportunity' AND link.signal_id=?`).bind(observation.signal_id).first();
  assert.ok(source?.companyId);
  return {...source,contactId:observation.contact_id,signalId:observation.signal_id,
   ...(phone?{destination:phone,handoffId:'callback-'+nonce}:{})};
 }
 return {email:await inquiry('Email'),phone:await inquiry('Phone'),expiresAt:new Date(Date.now()+43_200_000).toISOString()};
}
