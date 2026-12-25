// A new installation, from no pipeline of its own to a won deal and a lost one,
// using only what the agent door says. Only the mail edge is synthetic.
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {inbound} from './form-reply.mjs';
import {lab,key,now} from './conversation-lab.mjs';

function client(worker) {
  async function ask(tool,args,scope,state) {
    const response = await worker.sendCall('orbit.'+tool,args,scope,state), {result,error} = await response.json();
    const refusal = result?._meta?.['com.runeditrun/error'];
    return {data:result?.isError?undefined:result?.structuredContent,state:result?.requestState,meta:result?._meta,
      code:refusal?.code??error?.data?.code,refusal,text:(result?.content??[]).map(item=>item.text).join('\n')+(error?.message??'')};
  }
  async function done(...input) {
    const result = await ask(...input);
    assert.ok(result.data,input[0]+' '+result.code+' '+result.text);
    return result.data;
  }
  const write = args => ({...args,idempotency_key:key()});
  const start = () => done('start.read',{},'records:read');
  const deal = id => done('records.read',{kind:'opportunity',id},'records:read');
  async function approve(held) {
    assert.ok(held.state,held.code+' '+held.text);
    const path = '/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
    const {approval} = await (await worker.native(path)).json();
    const mark = {revision:approval.revision,summary_sha256:approval.summary_sha256};
    assert.equal((await worker.agentPost(path+'/approve',mark)).status,403);
    assert.equal((await worker.native(path+'/approve',mark)).status,200);
    return approval.summary;
  }
  return {ask,done,write,start,deal,approve};
}
const directory = person => ({source:{name:'Trade directory',asOf:now()},leads:[person]});
const lead = (name,eligible=true) => ({company:{name,domain:name.toLowerCase()+'.example.test'},person:{name:'Ann',email:'ann@'+name.toLowerCase()+'.example.test'},
  fit:{value:'fit',reason:'Runs the workshops we equip'},...(eligible?{eligibility:{value:'supports',basis:'Published business address'}}:{})});
const refusedWith = (result,code,words,next) => {
  assert.equal(result.code,code,result.text);
  assert.match(result.text,words);
  if (next) assert.match(result.refusal?.next??result.text,next);
};

async function withoutSender() {
  const worker = await formsWorker();
  try {
    const {ask,done,write,start} = client(worker);
    await worker.adopt();
    const first = await start();
    assert.equal(first.mail.ready,false);
    assert.deepEqual(first.deals,{open:0,won:0,lost:0,unassigned:0,people_without_deal_yet:0,yours_without_email:0,says:'0 open deals.'});
    assert.deepEqual(first.default_pipeline.stages,['Open','Qualified','Proposal']);
    const sender = first.next.find(step=>step.url?.endsWith('/app/settings/mail'));
    assert.equal(sender.who,'person');
    assert.equal((await worker.native('/app/settings/mail')).status,200);
    assert.equal((await worker.native(new URL(first.next.find(step=>/moving from HubSpot/.test(step.do)).url).pathname)).status,200);
    const tools = new Set((await worker.discover('records:read records:write pipelines:write prospects:write drafts:write outreach:send forms:write briefs:read reports:read')).map(tool=>tool.name));
    for (const step of first.next) if (step.who==='agent') assert.ok(tools.has(step.tool),step.tool);
    const {results:[person]} = await done('prospects.add',write(directory(lead('Sendless'))),'prospects:write');
    const {id} = await done('drafts.create',write({kind:'opportunity',id:person.opportunityId,contact_id:person.contactId,subject:'Workshops',body:'We equip workshops.'}),'drafts:write');
    const second = await start();
    assert.equal(second.deals.yours_without_email,1);
    assert.equal(second.drafts.saved,1);
    assert.ok(!second.next.some(step=>step.tool==='orbit.drafts.create'));
    assert.ok(!second.next.some(step=>step.tool==='orbit.prospects.contact'));
    refusedWith(await ask('prospects.contact',write({id,revision:1,evidence_id:person.firstEmailEvidenceId}),'outreach:send'),
      'native_unavailable',/no authorized installation customer-mail sender/,/Settings › Mail .*\/app\/settings\/mail/);
  } finally {
    await worker.dispose();
  }
}

async function firstSale() {
  const {worker,sends,provider} = await lab();
  try {
    const {ask,done,write,start,deal,approve} = client(worker);
    await worker.adopt();
    assert.equal((await start()).mail.ready,true);

    // Stages: change them, keep the reviewed revision, and never lose a deal.
    const {pipelines:[pipeline]} = await done('pipelines.list',{},'records:read');
    const [open,qualified] = pipeline.stages;
    const stages = [{id:open.id,name:'New',probability:10},{id:qualified.id,name:'Qualified',probability:40,stale_interval_days:7},{name:'Quote sent',probability:70}];
    const change = {id:pipeline.id,revision:pipeline.revision,name:pipeline.name,stages:[...stages.slice(0,2),{...pipeline.stages[2],position:undefined,required_fields:[],stale_interval_days:null},stages[2]]};
    assert.equal((await ask('pipelines.save',write(change),'records:write')).code,'insufficient_scope');
    refusedWith(await ask('pipelines.save',write({...change,revision:undefined}),'pipelines:write'),'invalid_arguments',/needs the revision/,/orbit\.pipelines\.list/);
    refusedWith(await ask('pipelines.save',write({...change,revision:pipeline.revision+1}),'pipelines:write'),'revision_conflict',/Nothing changed/);
    refusedWith(await ask('pipelines.save',write({...change,stages:[{name:'New',probability:10,required_fields:['budget']}]}),'pipelines:write'),'invalid_arguments',/required_fields/,/custom:<field name>/);
    const saved = await done('pipelines.save',write(change),'pipelines:write');
    assert.deepEqual(saved.stages.map(stage=>stage.name),['New','Qualified','Proposal','Quote sent']);
    // Removing a stage is destructive, so a policy that blocks that class holds it back.
    const fewer = {id:pipeline.id,revision:saved.revision,name:pipeline.name,stages:saved.stages.filter(stage=>stage.name!=='Proposal')};
    const policy = autonomousPolicy();
    await worker.adopt({...policy,rules:[...policy.rules,{id:'keep',class:'destructive',do:'blocked'}]});
    assert.equal((await ask('pipelines.save',write(fewer),'pipelines:write')).code,'policy_blocked');
    await worker.adopt();
    assert.equal((await done('pipelines.save',write(fewer),'pipelines:write')).stages.length,3);
    const partner = await done('pipelines.save',write({name:'Partners',stages:[{name:'Introduced',probability:5}]}),'pipelines:write');
    refusedWith(await ask('pipelines.save',write({name:'Partners',stages:[{name:'Introduced',probability:5}]}),'pipelines:write'),'invalid_arguments',/already exists/,new RegExp(partner.id));
    assert.equal((await done('pipelines.list',{},'records:read')).pipelines.find(item=>item.id===partner.id).is_default,false);

    // A lead without a reason to email says what is missing, and the claim says which field is wrong.
    const {results:[person]} = await done('prospects.add',write(directory(lead('Acme',false))),'prospects:write');
    assert.equal(person.firstEmailEvidenceId,null);
    const expectedRevision = Number(/expectedRevision (\d+)/.exec(person.next)[1]);
    const claim = {companyId:person.companyId,expectedRevision,dimension:'email_eligibility',value:'supports',expiresAt:new Date(Date.now()+864e5).toISOString()};
    refusedWith(await ask('prospects.record_claim',write({...claim,source:{kind:'external',url:'https://acme.example.test/team',version:'Team page',basis:'observed'}}),'prospects:write'),'invalid_arguments',/source\.observedAt/);
    const {claimId} = await done('prospects.record_claim',write({...claim,source:{kind:'external',url:'https://acme.example.test/team',version:'Team page',observedAt:now(),basis:'observed'}}),'prospects:write');
    refusedWith(await ask('pipelines.save',write({...fewer,revision:saved.revision+1,stages:fewer.stages.slice(1)}),'pipelines:write'),'invalid_arguments',/New still holds 1 deal/,/orbit\.records\.update/);

    // Each refused first email names its own cause.
    const draft = async (deal,subject='Your workshops') => (await done('drafts.create',write({kind:'opportunity',id:deal.opportunityId,contact_id:deal.contactId,subject,body:'We equip workshops like yours.'}),'drafts:write')).id;
    const id = await draft(person), contact = {id,revision:1,evidence_id:claimId};
    const send = (args,state) => ask('prospects.contact',args,'outreach:send',state);
    refusedWith(await send(write({...contact,id:'missing'})),'resource_unavailable',/No saved draft/,/orbit\.drafts\.create/);
    refusedWith(await send(write({...contact,revision:2})),'resource_unavailable',/at revision 1, not 2/,/orbit\.drafts\.read/);
    refusedWith(await send(write({...contact,evidence_id:'missing'})),'resource_unavailable',/No enquiry or evidence claim/,/firstEmailEvidenceId/);
    refusedWith(await send(write({...contact,evidence_id:person.leadId})),'resource_unavailable',/not a one-to-one email enquiry from this person on this deal/,new RegExp('orbit://prospects/'+person.companyId));
    refusedWith(await ask('records.update',write({kind:'opportunity',id:person.opportunityId,fields:{stage_id:'Qualified'}}),'records:write'),'invalid_arguments',/not a stage name/,/orbit\.pipelines\.list/);
    await done('records.update',write({kind:'opportunity',id:person.opportunityId,fields:{value_cents:120000,stage_id:saved.stages.at(-1).id}}),'records:write');
    const stale = await send(write(contact));
    refusedWith(stale,'resource_unavailable',/out of date: Deal stage or lifecycle changed/,/orbit\.drafts\.create/);
    const {draft:current} = await done('drafts.read',{id},'drafts:read');
    refusedWith(await ask('drafts.update',write({id,recipient_email:current.recipientEmail,subject:'Edited',body:current.body,expected_revision:current.revision}),'drafts:write'),'revision_conflict',/out of date/,/orbit\.drafts\.create/);
    const fresh = {id:await draft(person),revision:1,evidence_id:claimId};
    assert.equal(sends.length,0);

    // The company's approval still holds the exact email.
    await worker.adopt(heldPolicy());
    const email = write(fresh), held = await send(email);
    assert.equal(sends.length,0);
    assert.deepEqual((await approve(held)).recipients,['ann@acme.example.test']);
    const receipt = (await send(email,held.state)).data;
    assert.equal(receipt?.state,'accepted');
    assert.equal(sends.length,1);
    await worker.adopt();
    refusedWith(await send(write(fresh)),'resource_unavailable',/already has an earlier email/,new RegExp('orbit://outreach/'+receipt.id));

    // The signed reply arrives, the deal is qualified and the buyer decides.
    const post = await inbound(worker,provider,'ann@acme.example.test',sends[0].headers['Message-ID'],'<'+key()+'@acme.example.test>','Yes please, send the quote.');
    assert.equal((await post()).status,200);
    assert.match(JSON.stringify(await done('briefs.read',{},'briefs:read')),new RegExp(person.opportunityId));
    await done('records.update',write({kind:'opportunity',id:person.opportunityId,fields:{stage_id:qualified.id}}),'records:write');
    const before = await deal(person.opportunityId);
    const win = write({id:person.opportunityId,state:'won',reason:'Best fit for the workshop',expected_revision:before.ref.revision});
    assert.equal((await ask('opp.lifecycle',win,'records:read')).code,'insufficient_scope');
    assert.equal((await ask('opp.lifecycle',{...win,idempotency_key:key(),expected_revision:before.ref.revision-1},'records:write')).code,'revision_conflict');
    refusedWith(await ask('opp.lifecycle',write({id:person.opportunityId,state:'won',reason:'   '}),'records:write'),'invalid_arguments',/Give the reason/);
    await worker.adopt({...policy,rules:[{id:'none',class:'*',do:'blocked'}]});
    assert.equal((await ask('opp.lifecycle',write({id:person.opportunityId,state:'won',reason:'Blocked'}),'records:write')).code,'policy_blocked');
    await worker.adopt(autonomousPolicy(),{paused:true});
    assert.equal((await ask('opp.lifecycle',write({id:person.opportunityId,state:'won',reason:'Paused'}),'records:write')).code,'agents_paused');
    await worker.adopt({...policy,rules:[{id:'ask',class:'*',do:'approval',approver:['sponsor'],wait:'PT1H'}]});
    const waiting = await ask('opp.lifecycle',win,'records:write');
    assert.ok((await approve(waiting)).items.includes('Reason: Best fit for the workshop'));
    const won = await done('opp.lifecycle',win,'records:write',waiting.state);
    assert.deepEqual([won.lifecycle,won.close_reason,won.value_cents],['won','Best fit for the workshop',120000]);
    await worker.adopt();
    assert.equal((await done('opp.lifecycle',win,'records:write')).closed_at,won.closed_at);
    refusedWith(await ask('opp.lifecycle',write({id:person.opportunityId,state:'lost',reason:'Changed'}),'records:write'),'invalid_arguments',/already recorded as won/,/ask a person to reopen/);

    const {results:[second]} = await done('prospects.add',write(directory(lead('Beta'))),'prospects:write');
    const unsent = await draft(second);
    // A person schedules it. Closing cancels it once, however often the close is sent, and no agent reopens the deal.
    const operator = async (path,body) => {
      const response = await worker.native('/api/v1/'+path,body);
      assert.equal(response.status,200,path);
      return response.json();
    };
    const {revision,reviewHash} = await operator('library/drafts/'+unsent+'/render');
    await operator('library/drafts/'+unsent+'/render',{revision,reviewHash});
    assert.equal((await operator('workbench/drafts/'+unsent+'/approve',{revision,scheduledAt:new Date(Date.now()+7*864e5).toISOString()})).state,'scheduled');
    const messages = async () => (await done('drafts.read',{opportunity_id:second.opportunityId},'drafts:read')).messages.map(item=>item.state);
    assert.deepEqual(await messages(),['scheduled']);
    const loss = {id:second.opportunityId,state:'lost',reason:'No budget this year'};
    assert.equal((await ask('opp.lifecycle',write({...loss,state:'open'}),'records:write')).code,'invalid_arguments');
    assert.equal((await ask('opp.lifecycle',write({id:loss.id,state:'lost'}),'records:write')).refusal.field,'reason');
    const {revision:expected_revision} = (await deal(loss.id)).ref;
    const race = await Promise.all([1,2].map(()=>ask('opp.lifecycle',write({...loss,expected_revision}),'records:write')));
    assert.equal(race.filter(item=>item.data?.changed).length,1);
    assert.deepEqual(await messages(),['cancelled']);
    const again = await done('opp.lifecycle',write({...loss,reason:'Another reason'}),'records:write');
    assert.deepEqual([again.changed,again.lifecycle,again.close_reason],[false,'lost','No budget this year']);
    refusedWith(await ask('opp.lifecycle',write({...loss,state:'won'}),'records:write'),'invalid_arguments',/already recorded as lost/,/ask a person to reopen/);
    refusedWith(await send(write({id:unsent,revision:1,evidence_id:second.firstEmailEvidenceId})),'resource_unavailable',/recorded as lost/);
    assert.equal(sends.length,1);

    // The result reads back in Orbit's own numbers.
    const {saved:none,built_in} = await done('reports.list',{},'reports:read');
    assert.deepEqual(none,[]);
    const {id:report} = await done('reports.update',write({definition:built_in.find(item=>item.id==='sales-monthly').definition}),'reports:write');
    assert.deepEqual((await done('reports.list',{},'reports:read')).saved.map(item=>[item.id,item.version]),[[report,1]]);
    // The built-in definition is measured by local calendar month. Cover a run that crosses one.
    const instants = {from:new Date(Date.now()-864e5).toISOString(),through:now()};
    refusedWith(await ask('reports.preview',{id:report,version:1,...instants},'reports:read'),'invalid_arguments',/by calendar month/,/YYYY-MM/);
    const period = {id:report,version:1,from:instants.from.slice(0,7),through:new Date(Date.now()+864e5).toISOString().slice(0,7)};
    const preview = await done('reports.preview',period,'reports:read');
    const snapshot = await done('reports.compute',write({...period,review_hash:preview.reviewHash}),'reports:write');
    const measured = JSON.stringify((await done('reports.read',{id:snapshot.id},'reports:read')).sections);
    assert.match(measured,/Best fit for the workshop/);
    assert.match(measured,/No budget this year/);
    const {supply} = await done('prospects.list',{},'prospects:read');
    assert.deepEqual([supply.total.contacted,supply.total.replied,supply.total.qualified,supply.total.won,supply.total.lost],[1,1,1,1,1]);
    const end = await start();
    assert.deepEqual([end.deals.open,end.deals.won,end.deals.lost],[0,1,1]);
    assert.deepEqual(end.default_pipeline.stages,['New','Qualified','Quote sent']);
    for (const tool of ['orbit.reports.list','orbit.prospects.add']) assert.ok(end.next.some(step=>step.tool===tool),tool);

    await worker.stop();
    const stopped = await ask('opp.lifecycle',write({id:second.opportunityId,state:'won',reason:'After Stop'}),'records:write');
    assert.ok(stopped.code && !stopped.data);
  } finally {
    await worker.dispose();
  }
}

await withoutSender();
await firstSale();
console.log('First sale: set up, contacted under approval, answered, won, lost and read back.');
