import assert from 'node:assert/strict';
import {readCohort} from './form-cohort.mjs';

// Start from approved mail and signed replies in form-repeat. Only arrange
// legacy clock, link and size conditions while the disposable Worker is down.
async function acceptance(db, message, at) {
  const changed = await db.prepare(`UPDATE timeline_entries SET recorded_at=?
    WHERE kind='message.accepted' AND json_extract(payload_json,'$.messageId')=?`).bind(at, message).run();
  assert.equal(changed.meta.changes, 1);
}

export async function retainedCohorts(worker, {pair, mail, fixed, window, stopped, repeat, one, reply}) {
  const [a, b] = mail, [control] = stopped.submissions;
  const read = input => readCohort(worker, input);
  await worker.restart(async db => {
    await db.prepare("UPDATE graph_records SET visibility='workspace' WHERE kind='opportunity' AND id=?")
      .bind(pair.opportunityId).run();
    await acceptance(db, a.id, b.acceptedAt);
    await acceptance(db, one.id, control.evidence.firstReply.receivedAt);
  });
  const tied = await read(fixed);
  assert.equal(tied.cohort.snapshot.roster, stopped.cohort.snapshot.roster);
  assert.notEqual(tied.cohort.snapshot.evidence, stopped.cohort.snapshot.evidence);
  assert.equal(tied.cohort.coverage.ambiguousFirst, 1);
  assert.equal(tied.submissions[2].evidence.firstOutreach, null);
  assert.equal(tied.cohort.totals.firstOutreach, 2);
  assert.equal(tied.cohort.totals.matchedReplies, 0);
  assert.equal(tied.cohort.coverage.unmatchedReplies, 1);
  assert.equal(tied.submissions[0].evidence.firstReply, null);
  assert.equal(tied.submissions[0].evidence.humanReplies[0].messageId, null);
  const narrow = await read(window);
  assert.equal(narrow.submissions[0].evidence.firstOutreach.messageId, b.id);
  assert.equal(narrow.cohort.coverage.ambiguousReplies, 1);

  await worker.restart(async db => {
    await acceptance(db, a.id, a.acceptedAt);
    await acceptance(db, one.id, control.evidence.firstOutreach.acceptedAt);
    await acceptance(db, b.id, repeat.created_at);
    await db.prepare('UPDATE record_mail_outbound_messages SET created_at=?,approved_at=? WHERE id=?')
      .bind(repeat.created_at, repeat.created_at, b.id).run();
    const linked = new Date().toISOString();
    const late = await db.prepare(`UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='opportunity'
      RETURNING record_id,linked_at`).bind(linked, control.signal_id).all();
    assert.deepEqual(late.results, [{record_id: control.opportunityId, linked_at: linked}]);
  });
  const sameInstant = await read(window);
  assert.equal(sameInstant.cohort.totals.firstOutreach, 0);
  assert.equal(sameInstant.cohort.totals.matchedReplies, 0);
  assert.equal(sameInstant.cohort.coverage.withoutAcceptance, 1);
  const missing = await read(fixed);
  assert.equal(missing.cohort.coverage.no_opportunity, 1);
  assert.equal(missing.submissions[0].opportunityId, null);
  assert.equal(missing.submissions[0].evidence, null);
  assert.equal(missing.cohort.totals.matchedReplies, 0);
  const later = await read({...fixed, cohort: {...fixed.cohort, asOf: new Date().toISOString()}});
  // The wide intake and later observation include both single-reference replies.
  assert.equal(later.cohort.totals.matchedReplies, 3);
  assert.equal(later.submissions[0].evidence.firstReply.messageId, one.id);
  assert.equal(later.submissions[2].evidence.firstReply.messageId, a.id);
  assert.deepEqual(later.submissions[2].evidence.humanReplies.map(r => r.messageId), [null, a.id, b.id]);
  assert.equal(later.cohort.coverage.ambiguousReplies, 1);
  console.log('PASS tied first acceptances, intake and reply boundaries, missing then visible link');

  await reply(one);
  const through = {...fixed, cohort: {...fixed.cohort, asOf: new Date().toISOString()}};
  const signals = (await read(through)).submissions[0].evidence.humanReplies;
  assert.equal(signals.length, 2);
  assert.ok(signals[0].receivedAt < signals[1].receivedAt);
  await worker.restart(async db => {
    await db.prepare("UPDATE signals SET received_at=? WHERE id=?")
      .bind(signals[1].receivedAt, signals[0].signalId).run();
    await db.prepare("UPDATE signal_links SET linked_at='' WHERE signal_id=? AND record_type='contact'")
      .bind(repeat.signal_id).run();
  });
  const uncertain = await read(through);
  const first = uncertain.submissions[0].evidence;
  assert.equal(first.firstReply, null);
  assert.equal(first.ambiguousFirstReply, true);
  assert.equal(first.matchedReplies, 2);
  assert.equal(uncertain.cohort.coverage.ambiguousFirstReply, 1);
  assert.equal(uncertain.submissions[1].link, 'missing_relationship');
  assert.equal(uncertain.submissions[1].evidence, null);
  const removed = await worker.native('/api/v1/records/contact/' + control.contact_id, {confirmed: true}, 'DELETE');
  assert.equal(removed.status, 200);
  const erased = await read(through);
  assert.equal(erased.cohort.snapshot.roster, uncertain.cohort.snapshot.roster);
  assert.notEqual(erased.cohort.snapshot.evidence, uncertain.cohort.snapshot.evidence);
  assert.equal(erased.cohort.coverage.missing_signal, 1);
  assert.equal(erased.submissions[0].evidence, null);
  for (const id of [control.contact_id, control.signal_id, control.opportunityId, one.id, ...signals.map(s => s.signalId)])
    assert.ok(!JSON.stringify(erased).includes(id));
  console.log('PASS tied replies keep both signals without a false first, undated link and erasure of matched mail');

  // 1 repeat + 2 real messages + 4,997 older candidates. The reply is
  // the first excess row. Page size cannot bypass the history limit.
  await worker.restart(async db => {
    await db.prepare("UPDATE signal_links SET linked_at=? WHERE signal_id=? AND record_type='contact'")
      .bind(repeat.created_at, repeat.signal_id).run();
    await db.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<4997)
      INSERT INTO outbound_messages(id,revision,opportunity_id,operator_id,contact_id,recipient_email,
        subject,body,state,created_at,updated_at,idempotency_key,message_id,approved_at)
      SELECT printf('%026d',i),revision,opportunity_id,operator_id,contact_id,recipient_email,
        'Prior','Private history','delivery-unknown',created_at,updated_at,'prior:'||i,
        '<prior'||i||'@repeat.example.test>',approved_at FROM outbound_messages,n WHERE id=?`).bind(a.id).run();
    const count = await db.prepare("SELECT count(*) n FROM outbound_messages WHERE idempotency_key LIKE 'prior:%'").first('n');
    assert.equal(count, 4997);
  });
  const full = await read({...window, cohort: {...window.cohort, asOf: b.acceptedAt}, limit: 1});
  assert.equal(full.cohort.totals.enquiries, 1);
  assert.equal(full.cohort.coverage.withoutAcceptance, 1);
  assert.ok(full.cohort.snapshot);
  const capped = await read({...window, limit: 1});
  assert.deepEqual(capped.cohort.coverage, {complete: false, visibleComplete: false, reason: 'narrow_window'});
  assert.equal(capped.cohort.totals, null);
  assert.equal(capped.cohort.snapshot, null);
  assert.deepEqual(capped.submissions, []);
  assert.equal(capped.nextBefore, null);
  console.log('PASS retained pre-window candidates count toward the 5,000-row evidence limit');
}
