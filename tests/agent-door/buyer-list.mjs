// After build: pnpm exec tsx tests/agent-door/buyer-list.mjs
// Eight buyers who share one mail domain, from intake to a message the owner refuses. Fictional people only.
import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';
import {key,now} from './conversation-lab.mjs';

const worker = await formsWorker({parseKey:'',sends:[],setup:null});
const done = async (tool,args,scope) => {
  const {result} = await (await worker.sendCall('orbit.'+tool,/:write/.test(scope) ? {...args,idempotency_key:key()} : args,scope)).json();
  assert.ok(result && !result.isError,tool+' '+JSON.stringify(result?.content));
  return result.structuredContent;
};
const start = () => done('start.read',{},'records:read');
const buyer = (company,name) => ({...(company ? {company:{name:company}} : {}),person:{name,email:name.toLowerCase()+'@hub.example.test'},
  fit:{value:'fit',reason:name+' runs a kitchen we equip'},eligibility:{value:'supports',basis:name+' publishes this address for suppliers'}});

try {
  await worker.adopt();
  const names = ['Alder Bakery','Birch Garage','Cedar Dental','Dogwood Florist','Elm Print','ALDER BAKERY Ltd.','Birch Garage North',null];
  const people = ['Ann','Bo','Cem','Dee','Eli','Fay','Gus','Hal'];
  const {results} = await done('prospects.add',{source:{name:'Market hall list',asOf:now()},leads:names.map((name,index)=>buyer(name,people[index]))},'prospects:write');
  const [ann,bo,,,,fay,gus,hal] = results;

  // Each name given on purpose is its own company with its own deal and its own reasons.
  assert.deepEqual(results.map(item=>item.outcome),Array(8).fill('added'));
  assert.equal(new Set(results.slice(0,5).concat(gus).map(item=>item.companyId)).size,6);
  for (const item of [...results.slice(0,5),gus]) assert.ok(item.opportunityId && item.firstEmailEvidenceId,item.reason);
  assert.deepEqual(gus.maybeSameCompany.map(item=>item.id),[bo.companyId,ann.companyId]);
  // One company under two spellings stays one. What it cannot use, it names.
  assert.equal(fay.companyId,ann.companyId);
  assert.equal(fay.claimsNotRecorded.email_eligibility.basis,'Fay publishes this address for suppliers');
  // Nobody named Hal's company, and several could be it.
  assert.equal(hal.companyId,undefined);
  assert.ok(hal.maybeSameCompany.length>1 && hal.claimsNotRecorded.fit);

  // Saved drafts are not asked for again, and the owner sees them waiting.
  const drafts = [];
  for (const {opportunityId,contactId} of [ann,bo]) drafts.push((await done('drafts.create',
    {kind:'opportunity',id:opportunityId,contact_id:contactId,subject:'A quieter oven',body:'We equip kitchens like yours.'},'drafts:write')).id);
  const before = await start(), link = '/app/drafts/'+drafts[0];
  assert.equal(before.drafts.saved,2);
  assert.match(before.next.find(step=>step.tool==='orbit.drafts.create').do,/for 5 of your open deals/);
  assert.match(before.next.find(step=>step.url?.endsWith('/setup')).do,/saved draft/);
  assert.ok((await (await worker.native('/agents')).text()).includes(`href="${link}"`));

  // The link to the draft leads through first-run setup to the draft.
  const setup = (await worker.native(link)).headers.get('location');
  assert.match(setup,/^\/setup\?/);
  assert.ok((await (await worker.native(setup)).text()).includes(`value="${link}"`));
  const confirmed = await worker.formPost('/api/v1/setup',{ownerName:'Test Owner',name:'Test Business',timezone:'UTC',currency:'USD',stages:before.default_pipeline.stages.join('\n'),returnTo:link},true,{Accept:'text/html'});
  assert.equal(confirmed.headers.get('location'),link);
  assert.equal((await worker.native(link)).status,200);
  // Confirming the workspace leaves the recorded reasons current.
  const evidence = JSON.parse((await worker.call('',{uri:'orbit://prospects/'+ann.companyId},'prospects:read')).contents[0].text);
  assert.ok(evidence.claims.every(claim=>claim.freshness==='fresh'));

  // The owner refuses one message. The agent learns when and why, and is not sent back to write it.
  const reason = 'Ann is my neighbour. I will call her myself.';
  assert.equal((await worker.native(`/api/v1/workbench/drafts/${drafts[0]}/discard`,{revision:1,reason})).status,200);
  const {draft,discarded} = await done('drafts.read',{id:drafts[0]},'drafts:read');
  assert.equal(draft,null);
  assert.equal(discarded.reason,reason);
  assert.ok(Date.parse(discarded.at));
  const after = await start();
  assert.deepEqual(after.drafts.refused.map(item=>[item.draft_id,item.reason]),[[drafts[0],reason]]);
  assert.match(after.next.find(step=>step.tool==='orbit.drafts.create').do,/for 5 of your open deals/);
  assert.deepEqual((await done('events.list',{type:'draft.discarded'},'events:read records:read drafts:read')).events.map(event=>event.type).filter(type=>type!=='draft.discarded'),[]);
  console.log('Buyer list: company names, open questions, the draft link and the refused message verified');
} finally {
  await worker.dispose();
}
