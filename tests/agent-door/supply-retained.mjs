import assert from 'node:assert/strict';

// Arrange incomplete older history only while the disposable Worker is down.
// The original approvals, human replies and reports all went through the doors.
export async function retainedProof({worker, read, fixed, page, c, later, query, reply, report}) {
  await reply(later);
  const check = args => read({...args, supplyOpportunityId: c.opportunityId}, 11);
  const answered = await check(query());
  assert.deepEqual(answered.reach.total, {...page.reach.total, replied: 2, matchedReplies: 3});
  const {firstReply, firstOutreach} = answered.leads[0].evidence;
  assert.equal(firstReply.messageId, later.id);
  assert.equal(firstOutreach.delivery, 'unknown');
  await report(later, firstOutreach.acceptedAt, 'bounce');
  const failed = await check(query());
  assert.equal(failed.reach.coverage.deliveryFailed, 1);
  await report(later, firstOutreach.acceptedAt);
  const conflicting = await check(query());
  assert.equal(conflicting.reach.coverage.deliveryConflicting, 1);
  assert.equal(conflicting.leads[0].evidence.firstDelivery, null);
  assert.equal(conflicting.reach.total.delivered, 1);
  assert.deepEqual(await read(fixed, 10), page);

  const acceptance = async (db, recordedAt) => {
    const change = await db.prepare("UPDATE timeline_entries SET recorded_at=? WHERE id=? AND kind='message.accepted' RETURNING id")
      .bind(recordedAt, firstOutreach.acceptanceEntryId).all();
    assert.deepEqual(change.results, [{id: firstOutreach.acceptanceEntryId}]);
  };
  await worker.restart(db => acceptance(db, firstReply.receivedAt));
  const tied = await check(query());
  assert.equal(tied.leads[0].evidence.firstReply, null);
  assert.equal(tied.reach.total.replied, 1);
  assert.equal(tied.reach.coverage.unmatchedReplies, 1);
  await worker.restart(async db => {
    await acceptance(db, firstOutreach.acceptedAt);
    // Even a matching payload hash cannot replace the exact inbound receipt.
    const wrong = await db.prepare(`UPDATE mail_provider_events SET id='reply:unrelated'
      WHERE payload_hash=(SELECT payload_hash FROM signals WHERE id=?) RETURNING id`)
      .bind(firstReply.signalId).all();
    assert.deepEqual(wrong.results, [{id: 'reply:unrelated'}]);
  });
  const unmatched = await check(query());
  assert.equal(unmatched.reach.total.matchedReplies, 2);
  assert.equal(unmatched.leads[0].evidence.firstReply, null);
  assert.equal(unmatched.reach.coverage.unmatchedReplies, 1);
  assert.deepEqual(await read(fixed, 10), page);
  console.log('PASS conflicting reports, tied acceptance and reply, mismatched receipt identity');
}

export async function capacityProof(worker, read, lead) {
  const from = '2025-08-01T00:00:00.000Z', to = '2025-09-01T00:00:00.000Z';
  await worker.restart(async db => {
    // Reuse one real company-only intake as the shape of a large retained store.
    await db.batch([
      db.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5001)
        INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,
          payload_hash,confidence,linking_basis,created_at,payload_json)
        SELECT printf('%026d',i),source_id,'synthetic:'||i,type,subject,?1,?1,
          payload_hash,confidence,linking_basis,?1,payload_json FROM signals,n WHERE id=?2`).bind(from,lead.leadId),
      db.prepare(`INSERT INTO signal_links
        SELECT id,'company',?,linking_basis,received_at FROM signals WHERE source_event_id LIKE 'synthetic:%'`)
        .bind(lead.companyId),
    ]);
    const count = await db.prepare('SELECT count(*) AS n FROM signals WHERE received_at=?').bind(from).first('n');
    assert.equal(count, 5001);
  });
  const capped = await read({supplyFrom: from, supplyTo: to, supplyReach: {asOf: to}, limit: 1}, 5001);
  assert.deepEqual(capped.reach.coverage, {complete: false, reason: 'narrow_window'});
  assert.equal(capped.reach.total, null);
  assert.deepEqual(capped.reach.bySource, []);
  assert.deepEqual(capped.leads, []);
  assert.equal(capped.nextLead, null);
  const detail = await read({supplyFrom: from, supplyTo: to, supplyReach: {asOf: to, includeReplies: true}, limit: 1}, 5001);
  assert.deepEqual(detail, capped);
  console.log('PASS over-limit history withholds rows, totals and cursor');
}
