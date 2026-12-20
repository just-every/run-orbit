// DATA-002 / RECORD-013. Run with tsx after build:app. Populate through
// Records only. Read the retained D1 while the built Worker is stopped.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {formsWorker} from '../support/forms-worker.ts';

const {values} = parseArgs({options: {
  activities: {type: 'string', default: '1120'},
  preview: {type: 'boolean'},
}});
const count = Number(values.activities);
assert.ok(Number.isSafeInteger(count) && count > 0);
const worker = await formsWorker();
const contacts = '/api/v1/records/contact';
const workflows = '/api/workflows';
const uri = id => 'orbit://records/contact/' + id;
async function native(path, body) {
  const response = await worker.native(path, body);
  assert.equal(response.status, path === contacts ? 201 : 200, path);
  return response.json();
}

async function snapshot() {
  let state;
  await worker.restart(async db => {
    state = {};
    for (const table of ['contacts', 'timeline_entries', 'timeline_entry_records', 'agent_door_events',
      'audit_entries', 'workflow_events', 'workflow_event_snapshots', 'workflow_versions']) {
      state[table] = (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
    }
    assert.equal(await db.prepare('SELECT count(*) n FROM ik_jobs').first('n'), 0);
  });
  return state;
}

try {
  await worker.adopt();
  const name = 'Synthetic busy contact';
  const {id} = await native(contacts, {name});
  const path = contacts + '/' + id;
  const occurredAt = new Date().toISOString();
  for (let i = 0; i < count; i++) {
    await native(path + '/entries', {kind: 'note', occurredAt, text: 'Synthetic private note ' + i});
  }
  const peer = await native(contacts, {name: 'Synthetic neighbour', job_title: 'Retained'});
  const peerPath = contacts + '/' + peer.id;
  const neighbour = await native(peerPath);
  let review, previewId;
  if (values.preview) {
    const {workflow} = await native(workflows, {name: 'Synthetic erasure review', definition: {
      trigger: {kind: 'schedule', recordType: 'contact', staleDays: 0},
      conditions: [{field: 'job_title', operator: 'empty'}],
      actions: [{kind: 'set', field: 'phone', value: 'Reviewed value'}],
    }});
    review = workflows + '/' + workflow.id;
    const preview = await native(review + '/preview', {});
    assert.deepEqual(preview.records.map(row => row.recordId), [id]);
    assert.ok(preview.previewId);
    previewId = preview.previewId;
  }

  const before = await snapshot();
  assert.equal(before.workflow_versions.length, values.preview ? 1 : 0);
  const receipts = before.agent_door_events.filter(row => row.uri === uri(id));
  assert.equal(receipts.length, count + 1);
  console.log('Before DELETE', {activities: count, receipts: receipts.length, versions: before.workflow_versions.length, imports: 0});
  assert.equal((await worker.request(path, {confirmed: true}, {}, 'DELETE')).status, 401);
  assert.equal((await worker.native(path, {confirmed: false}, 'DELETE')).status, 400);
  const erase = await worker.native(path, {confirmed: true}, 'DELETE');
  const result = await erase.json();
  const after = await snapshot();
  assert.deepEqual(await native(peerPath), neighbour);
  if (!erase.ok) {
    assert.deepEqual(after, before, 'failed erasure changed retained data');
    assert.equal((await worker.native(path)).status, 200);
    console.log('Refused DELETE left the contact, timeline, receipts, audit and workflow data unchanged after restart');
  }
  assert.equal(erase.status, 200, 'native erasure HTTP ' + erase.status);
  assert.deepEqual(result, {deleted: true});

  assert.equal((await worker.native(path)).status, 404);
  assert.deepEqual((await native(contacts + '?q=' + encodeURIComponent(name))).records, []);
  assert.equal((await worker.native(workflows + '/records/contact/' + id + '/history')).status, 404);
  if (review) {
    assert.equal((await worker.native(review + '/activate', {previewId})).status, 409);
    assert.deepEqual((await native(review + '/preview', {})).records, []);
    console.log('PASS old preview refused and fresh review empty after restart');
  }
  for (const [table, rows] of Object.entries(after)) {
    const stored = JSON.stringify(rows);
    for (const value of [id, name, 'Synthetic private note']) assert.ok(!stored.includes(value), table);
  }
  const audit = new Map(after.audit_entries.map(row => [row.id, row]));
  for (const entry of before.audit_entries) {
    assert.deepEqual(audit.get(entry.id), entry.entity_id === id
      ? {...entry, entity_id: 'erased', details_json: '{}'} : entry);
  }
  const deleted = after.audit_entries.filter(row => row.action === 'record.deleted');
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].entity_id, 'erased');
  assert.equal(deleted[0].details_json, '{}');
  assert.equal(after.agent_door_events.length, before.agent_door_events.length);
  const retained = new Map(after.agent_door_events.map(row => [row.sequence, row]));
  let tombstone;
  for (const row of before.agent_door_events) {
    const current = retained.get(row.sequence);
    if (row.uri !== uri(id)) {
      assert.deepEqual(current, row);
      continue;
    }
    assert.equal(current.uri, '');
    const event = JSON.parse(current.event);
    assert.equal(event.id, current.id);
    assert.equal(event.at, JSON.parse(row.event).at);
    assert.ok(event.tombstone.erasure_id && event.tombstone.at);
    tombstone ??= event.tombstone;
    assert.deepEqual(event.tombstone, tombstone);
  }
  const feed = await worker.call('orbit.events.list', {after: receipts[0].id, limit: 200}, 'events:read records:read');
  assert.deepEqual(feed.data?.events.map(event => event.uri), [uri(peer.id)]);
  const next = await worker.call('orbit.events.list', {after: feed.data.cursor, limit: 200}, 'events:read records:read');
  assert.deepEqual(next.data?.events, []);
  assert.equal(next.data.cursor, feed.data.cursor);
  const search = await worker.call('orbit.records.list', {kind: 'contact', query: name}, 'records:read');
  assert.deepEqual(search.data?.items, []);
  console.log('PASS native erasure, anonymous receipts and audit, neighbour and signed cursor after restart');
} finally {
  await worker.dispose();
}
