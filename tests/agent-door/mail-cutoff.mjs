import assert from 'node:assert/strict';

const tool = 'orbit.drafts.read', scope = 'drafts:read';
const justBefore = at => new Date(Date.parse(at)-1).toISOString();

export async function mailCutoff(worker, fixture) {
  const {a,b,person,secondPerson,ids,bounce,later,separate,at,between,reportRow,linked,initial,bounced,receipt,permanentBounce} = fixture;
  const {call} = worker;
  const pair = {opportunity_id:a,contact_id:person};
  const read = async changes => {
    const result = await call(tool,{...pair,asOf:at,...changes},scope);
    assert.ok(result.data,tool+' '+result.status+' '+result.code);
    assert.equal(result.data.coverage.complete,false);
    return result.data;
  };
  const exact = async (message_id,asOf=at,extra={}) => (await read({message_id,asOf,...extra})).message;

  for (const asOf of [null,0,'','yesterday','2026-01-01','2026-02-30T00:00:00Z','2026-06-01T00:00:00+00:00',
    '2026-06-01T00:00Z','2026-01-01T00:00:00.0001Z','9999-12-31T00:00:00Z']) {
    for (const attempt of [await call(tool,{...pair,asOf},scope),
      await call('orbit.signals.read',{id:initial.signal_id,asOf},'signals:read')]) {
      assert.equal(attempt.code,'invalid_arguments');
      assert.equal(attempt.data,undefined);
    }
  }
  assert.equal((await call(tool,{id:linked.id,asOf:at},scope)).code,'invalid_arguments');
  assert.equal((await read({asOf:'2025-01-01T00:00:00Z'})).asOf,'2025-01-01T00:00:00.000Z');
  assert.equal((await call(tool,{...pair,asOf:at,message_id:ids.delivered},'signals:read')).status,403);
  const first = await read({asOf:between,limit:1});
  assert.deepEqual(first.messages.map(m=>m.id),[ids.delivered]);
  assert.equal(first.next_message_id,null);
  assert.equal(await exact(ids.delivered,justBefore(between)),null);
  assert.equal(await exact(ids.accepted,between),null);
  assert.equal(await exact(later),null);
  assert.equal(await exact(separate),null);
  assert.equal(await exact(ids.delivered,at,{contact_id:secondPerson}),null);
  const page = await read({limit:1});
  const next = {after_message_id:page.next_message_id};
  const rest = await read(next);
  assert.equal(page.next_message_id,page.messages[0].id);
  assert.equal(rest.next_message_id,null);
  const all = [...page.messages,...rest.messages];
  assert.deepEqual(all.map(m=>m.id),Object.values(ids).sort());
  assert.deepEqual([...new Set(all.map(m=>m.store))].sort(),['opportunity','record']);
  assert.doesNotMatch(JSON.stringify(all),/Private|Source text|subject|body|state|provider_message_id|updated_at|first_attempt_at|@/);
  assert.ok(all.every(m=>m.delivery==='unknown' && m.contactabilityNow==='contactable'));
  const rendered = await call(tool,{...pair,asOf:between,message_id:ids.delivered},scope);
  assert.deepEqual(rendered.meta['com.runeditrun/decision'].classes.map(c=>c.facts),
    [{measure:1},{kind:'customer_correspondence',measure:1}]);
  assert.equal(rendered.meta['com.runeditrun/untrusted'],true);
  assert.deepEqual(rendered.data.message,{...first.messages[0],subject:'Contact version',body:'Private A delivered'});
  // These legacy acceptance rows have only a deal link, or the wrong deal/person.
  assert.ok(all.every(m=>m.acceptedAt===null));
  assert.deepEqual((await exact(separate,at,{contact_id:secondPerson})).receipts,[]);
  assert.equal((await exact(ids.delivered,justBefore(reportRow.recorded_at))).delivery,'unknown');
  const report = await exact(ids.delivered,reportRow.recorded_at);
  assert.equal(report.delivery,'reported');
  assert.deepEqual(report.receipts,[{...reportRow,provider_recorded_at:reportRow.recorded_at}]);
  const bouncedAt = bounced.receipts[1].recorded_at;
  assert.equal((await exact(bounce,justBefore(bouncedAt),{opportunity_id:b})).delivery,'unknown');
  const observed = await exact(bounce,bouncedAt,{opportunity_id:b});
  assert.equal(observed.delivery,'failed');
  assert.equal(observed.receipts[0].occurred_at,bounced.receipts[1].occurred_at);
  assert.ok(observed.receipts[0].occurred_at<bouncedAt);
  console.log('PASS cutoff validation, both stores, mixed deals, recipients, paging, late delivery and bounce');

  // Incomplete retained clocks and duplicate evidence cannot establish a
  // unique acceptance. Change only disposable history with the Worker down.
  await worker.restart(async db=>{
    const add = async (id,recorded) => {
      const r = await receipt(db,a,id,'message.accepted',at,recorded);
      await db.prepare("INSERT INTO timeline_entry_records VALUES(?,'contact',?)").bind(r.entry_id,person).run();
    };
    await add(ids.accepted,'');
    await add(ids.accepted,'2026-02-30T00:00:00.000Z');
    await add(ids.reconciling,at);
    await add(ids.reconciling,reportRow.recorded_at);
    await db.prepare("UPDATE outbound_messages SET approved_at='' WHERE id=?").bind(ids.failed).run();
    await db.prepare("UPDATE record_mail_outbound_messages SET created_at='' WHERE id=?").bind(ids['delivery-unknown']).run();
    // The timeline is in time but the independent provider proof arrived later.
    const updated = await db.prepare(`UPDATE mail_provider_events SET created_at=?
      WHERE id=(SELECT json_extract(payload_json,'$.providerEventId') FROM timeline_entries WHERE id=?)`)
      .bind(reportRow.recorded_at,bounced.receipts[1].entry_id).run();
    assert.equal(updated.meta.changes,1);
  });
  assert.equal((await exact(bounce,bouncedAt,{opportunity_id:b})).delivery,'unknown');
  const backed = await exact(bounce,reportRow.recorded_at,{opportunity_id:b});
  assert.equal(backed.receipts[0].recorded_at,bouncedAt);
  assert.equal(backed.receipts[0].provider_recorded_at,reportRow.recorded_at);
  assert.deepEqual((await exact(ids.accepted)).receipts,[]);
  assert.equal(await exact(ids.failed),null);
  assert.equal(await exact(ids['delivery-unknown']),null);
  assert.equal((await exact(ids.reconciling)).acceptedAt,at);
  const ambiguous = await exact(ids.reconciling,reportRow.recorded_at);
  assert.equal(ambiguous.acceptedAt,null);
  assert.equal(ambiguous.receipts[0].matches,2);
  assert.equal(ambiguous.receipts[0].recorded_at,null);
  await permanentBounce();
  const stopped = await exact(ids.delivered,reportRow.recorded_at);
  assert.equal(stopped.contactabilityNow,'do_not_contact');
  assert.equal(stopped.body,null);
  assert.equal(stopped.subject,null);
  assert.deepEqual(stopped.receipts,report.receipts);
  assert.equal(stopped.delivery,'reported');
  assert.equal((await exact(ids.delivered,new Date().toISOString())).delivery,'conflicting');
  const stoppedPage = await read(next);
  assert.ok(stoppedPage.messages.length>0 && stoppedPage.messages.every(m=>m.contactabilityNow==='do_not_contact'));
  await worker.restart(async db=>{
    await db.prepare("UPDATE graph_records SET visibility='restricted' WHERE kind='contact' AND id=?").bind(person).run();
  });
  const denied = await read(next);
  assert.deepEqual(denied.messages,[]);
  assert.equal(denied.next_message_id,null);
  assert.equal(await exact(ids.delivered),null);
  // Restore visibility so the erasure assertions also exercise a visible pair.
  await worker.restart(async db=>{
    await db.prepare("UPDATE graph_records SET visibility='workspace' WHERE kind='contact' AND id=?").bind(person).run();
  });
  assert.equal((await exact(ids.delivered)).id,ids.delivered);
  assert.equal((await call('orbit.signals.read',{id:initial.signal_id,asOf:at},'signals:read')).data.signal.id,initial.signal_id);
  console.log('PASS absent clocks, duplicate cutoff, current suppression and live page visibility');
}
