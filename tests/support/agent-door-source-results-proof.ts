import assert from 'node:assert/strict';
import {shiftTaskDay} from '../../src/core/features/tasks/time';
import {localDay,weekStart} from '../../src/core/features/sources/weeks';
import type {CaptureSecurityProofContext} from './agent-door-capture-security-proof';

/** REPORT-001: an agent records spend, follows leads to won and lost, and compares sources by week. */
export async function agentDoorSourceResultsProof({bindings,businessCall}:Pick<CaptureSecurityProofContext,'bindings'|'businessCall'>) {
  const db = bindings.DB, scopes = 'reports:read costs:write prospects:write records:write records:read';
  let rpc = 950;
  const send = async (name:string, args:Record<string,unknown>, scope=scopes) => {
    const write = /\.(record|correct|add|update)$/.test(name);
    const {status,body} = await businessCall(name,{...args,...(write ? {idempotency_key:crypto.randomUUID()} : {})},{scope},'tools/call',++rpc);
    return {status,data:body.result?.structuredContent,code:body.result?._meta?.['com.runeditrun/error']?.code??body.error?.data?.code};
  };
  const done = async (name:string, args:Record<string,unknown>) => {
    const answer = await send(name,args);
    assert.ok(answer.data && !answer.code,name+' '+answer.code);
    return answer.data;
  };
  const {timezone,currency} = (await db.prepare("SELECT timezone,currency FROM workspace_settings WHERE id='workspace'").first<{timezone:string;currency:string}>())!;
  const thisWeek = weekStart(localDay(Date.now(),timezone)), lastWeek = shiftTaskDay(thisWeek,-7);
  const other = currency==='EUR' ? 'USD' : 'EUR';
  const {results:leads} = await done('orbit.prospects.add',{source:{name:'Proof Ads',asOf:new Date().toISOString()},
    leads:['north','south','east'].map(id => ({company:{name:'Proof '+id,domain:`proof-${id}.example.test`},
      person:{name:id,email:`reader@proof-${id}.example.test`},fit:{value:'fit',reason:'Synthetic fit'}}))});
  const [won,lost] = leads.map((lead:{opportunityId:string}) => lead.opportunityId);
  await done('orbit.records.update',{kind:'opportunity',id:won,fields:{value_cents:480_000}});
  await db.batch([db.prepare("UPDATE opportunities SET lifecycle='won' WHERE id=?").bind(won),db.prepare("UPDATE opportunities SET lifecycle='lost' WHERE id=?").bind(lost)]);
  const read = async (args={}) => done('orbit.sources.results',{from:lastWeek,...args});
  const row = (data:any, name='Proof Ads') => data.sources.find((item:any) => item.source===name);

  const before = await read();
  assert.equal(row(before).spendCents,null);
  assert.equal(row(before).netSoFarCents,null);
  // Nobody has made a deal of the third lead yet.
  assert.deepEqual([row(before).leads,row(before).won,row(before).lost,row(before).open,row(before).leadsWithoutDeal],[3,1,1,0,1]);
  assert.ok(before.noRecordedSource.deals>0);

  const spend = await done('orbit.costs.record',{kind:'spend',source:'proof-ads',incurredOn:lastWeek,amountCents:3_000_00});
  assert.equal(spend.leadsRecorded,true);
  await done('orbit.costs.record',{kind:'spend',source:'Proof flyers',incurredOn:lastWeek,amountCents:0});
  await done('orbit.costs.record',{kind:'spend',source:'Proof flyers',incurredOn:lastWeek,amountCents:9_900,currency:other});
  await done('orbit.costs.record',{kind:'job',opportunityId:won,incurredOn:lastWeek,amountCents:310_000});
  const page = await read({limit:1});
  assert.ok(page.next);
  await done('orbit.costs.correct',{id:spend.entry.id,amountCents:30_000,reason:'The invoice says 300.00.',expected_revision:1});
  assert.equal((await send('orbit.sources.results',{from:lastWeek,limit:1,cursor:page.next})).code,'revision_conflict');
  assert.equal((await send('orbit.costs.correct',{id:spend.entry.id,amountCents:1,reason:'Stale',expected_revision:1})).code,'revision_conflict');

  const after = await read(), ads = row(after), flyers = row(after,'Proof flyers');
  assert.deepEqual([ads.spendCents,ads.contributionCents,ads.netSoFarCents],[30_000,170_000,140_000]);
  assert.deepEqual(ads.weeks.map((week:any) => [week.week,week.leads,week.spendCents]),[[lastWeek,0,30_000],[thisWeek,3,null]]);
  assert.deepEqual([flyers.spendCents,flyers.netSoFarCents],[0,null]);
  assert.deepEqual(flyers.otherSpend,[{currency:other,spendCents:9_900,spendEntries:1}]);
  const pages = [];
  for (let cursor:string|undefined; ;) {
    const next = await read({limit:1,...(cursor ? {cursor} : {})});
    pages.push(...next.sources);
    if (!next.next) break;
    cursor = next.next;
  }
  assert.deepEqual(pages,after.sources);
  const {history} = await done('orbit.costs.list',{id:spend.entry.id});
  assert.deepEqual(history.map((entry:any) => entry.amountCents),[30_000,300_000]);
  assert.equal(history[0].recordedBy,'Ari for Morgan Lee');

  assert.equal((await send('orbit.sources.results',{},'records:read')).status,403);
  assert.equal((await send('orbit.costs.record',{kind:'spend',source:'Proof Ads',incurredOn:lastWeek,amountCents:1},'reports:read')).status,403);
}
