import assert from 'node:assert/strict';

const name = 'orbit.signals.list', scope = 'signals:read';

export async function replyPages(worker,deal,person,replies) {
  const {call} = worker;
  const asOf = new Date().toISOString();
  const pair = {opportunity_id:deal,contact_id:person,asOf};
  const list = (changes={}) => call(name,{...pair,...changes},scope);
  const page = async changes => {
    const result = await list(changes);
    assert.ok(result.data,result.code);
    assert.deepEqual(result.meta['com.runeditrun/decision'].classes.map(c=>c.facts),[{measure:1}]);
    assert.equal(result.meta['com.runeditrun/untrusted'],true);
    assert.doesNotMatch(JSON.stringify(result.data),/subject|body|Confidential|payload|@/);
    assert.equal(result.data.coverage.complete,false);
    assert.equal(result.data.chronologyComplete,false);
    return result.data;
  };
  assert.equal((await call(name,pair,'drafts:read')).status,403);
  for (const changes of [{limit:0},{limit:51},{asOf:undefined},{contact_id:undefined},{asOf:'2026-01-01T00:00:00.0001Z'}])
    assert.equal((await list(changes)).code,'invalid_arguments');
  assert.deepEqual((await page({contact_id:'outside'})).signals,[]);
  const expected = replies.map(s=>s.id).sort();
  // Arrange only disposable retained rows with the Worker stopped.
  await worker.restart(async db=>{
    await db.prepare(`INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,
      payload_hash,confidence,linking_basis,created_at)
      WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<51)
      SELECT 'noise-'||i,source_id,'noise-'||i,'page.viewed','Later',?,?,payload_hash,'inferred','fixture',?
      FROM signals,n WHERE signals.id=?`).bind(asOf,asOf,asOf,expected[0]).run();
    await db.prepare(`INSERT INTO signal_links SELECT id,'opportunity',?,'fixture',?
      FROM signals WHERE id LIKE 'noise-%'`).bind(deal,asOf).run();
  });
  const live = (await call(name,{opportunity_id:deal},scope)).data.signals;
  assert.equal(live.length,50);
  assert.ok(live.every(s=>s.type==='page.viewed'));
  const first = await page({limit:1});
  assert.equal(first.next_signal_id,expected[0]);
  const next = {after_signal_id:first.next_signal_id,limit:1};
  await worker.adopt(undefined,{revoked:{agents:[],consents:['forms-consent']}});
  assert.equal((await list(next)).status,401);
  await worker.adopt();
  const second = await page(next);
  const third = await page({...next,after_signal_id:second.next_signal_id});
  assert.equal(third.next_signal_id,null);
  assert.deepEqual([first,second,third].flatMap(p=>p.signals.map(s=>s.id)),expected);
  const review = (id,changes={},grant='signals:read drafts:read') => call('orbit.signals.read',
    {id,asOf,reply_opportunity_id:deal,reply_contact_id:person,...changes},grant);
  assert.equal((await review(expected[0],{},scope)).code,'insufficient_scope');
  assert.equal((await review(expected[0],{},'drafts:read')).status,403);
  for (const changes of [{asOf:undefined},{reply_opportunity_id:undefined}])
    assert.equal((await review(expected[0],changes)).code,'invalid_arguments');
  for (const changes of [{reply_contact_id:'outside'},{reply_opportunity_id:'outside'}])
    assert.deepEqual((await review(expected[0],changes)).data.parent,{status:'unknown'});
  const parents = [];
  assert.ok([first,second,third].every(p=>p.signals[0].ambiguousLinks===false));
  for (const id of expected) {
    const read = await call('orbit.signals.read',{id,asOf,reply_opportunity_id:deal},scope);
    assert.equal(read.data.reply.body,'Confidential');
    assert.equal(read.data.parent,undefined);
    const result = await review(id);
    assert.ok(result.data,result.code);
    assert.equal(result.meta['com.runeditrun/untrusted'],true);
    assert.deepEqual(result.meta['com.runeditrun/decision'].classes.map(c=>c.facts),
      [{measure:1},{kind:'customer_correspondence',measure:1}]);
    assert.doesNotMatch(JSON.stringify(result.data),/@|Confidential|Thread [AB]|subject|body|references|payload/i);
    assert.equal(result.data.signal_id,id);
    parents.push(result.data.parent);
  }

  assert.deepEqual(parents.map(p=>p.status).sort(),['ambiguous','exact','exact']);
  assert.deepEqual(parents.find(p=>p.status==='ambiguous'),{status:'ambiguous',matches:2});
  const mail = (await call('orbit.drafts.read',pair,'drafts:read')).data.messages;
  assert.deepEqual(parents.filter(p=>p.status==='exact').map(p=>p.message_id).sort(),mail.map(m=>m.id));

  const prefix = new Date(Date.parse(asOf)-60000).toISOString().slice(0,19);
  const late = new Date().toISOString();
  const clocks = ['.1Z','.100Z','.101Z'];
  await worker.restart(async db=>{
    for (const [i,id] of expected.entries()) {
      await db.prepare('UPDATE signals SET received_at=?,occurred_at=? WHERE id=?')
        .bind(prefix+clocks[i],prefix+(i===2?'.001Z':'.099Z'),id).run();
    }
  });
  const tied = await page(next);
  assert.equal(tied.signals[0].receiptTied,true);
  assert.equal(tied.signals[0].received_at,prefix+'.100Z');
  const all = (await page()).signals;
  assert.deepEqual(all.map(s=>s.receiptTied),[true,true,false]);
  assert.ok(all.every(s=>s.occurrenceOrder==='disagrees'));
  await worker.restart(async db=>{
    await db.prepare('UPDATE signals SET created_at=? WHERE id=?').bind(late,expected[0]).run();
    await db.prepare("UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='contact'")
      .bind(late,expected[1]).run();
  });
  assert.deepEqual((await page()).signals.map(s=>s.id),[expected[2]]);
  assert.deepEqual((await page({asOf:late})).signals,all.map((s,i)=>i===0?{...s,created_at:late}:i===1?{...s,contact_linked_at:late}:s));
  await worker.restart(async db=>{
    for (const row of replies) {
      await db.prepare('UPDATE signals SET created_at=?,received_at=?,occurred_at=? WHERE id=?')
        .bind(row.received_at,row.received_at,row.occurred_at,row.id).run();
      await db.prepare("UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='contact'")
        .bind(row.received_at,row.id).run();
    }
    await db.prepare("DELETE FROM signals WHERE id LIKE 'noise-%'").run();
  });
  console.log('PASS 51 newer signals, signed pages, revoked consent, receipt precision, inversion, late storage and link');
}
