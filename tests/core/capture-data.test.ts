import assert from 'node:assert/strict';
import {test} from 'node:test';
import {captureFixture} from '../support/capture-fixture';
import {launchFixture} from '../support/launch-fixture';
import {nextWeeklyOccurrence} from '../support/test-clock';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {connectSource} from '../../src/core/features/capture/sources';
import {currentSalesData} from '../support/current-sales-data';
import {proveCurrentArchive} from '../support/current-sales-archive';
import {exported,captured} from '../support/capture-data-archive';
import {archiveHash,type ArchivePart} from '../../src/core/features/records/archive-schema';

test('DATA-003 current sales capabilities round-trip without authority and erase across public reads', async context => {
  context.mock.timers.enable({apis:['Date'],now:nextWeeklyOccurrence('2030-01-07T10:00:00Z')});
  const f = await captureFixture(), target = await launchFixture();
  try {
    await captured(f);
    const security = createSourceSecurity({ ORBIT_ENCRYPTION_KEY: '44'.repeat(32) })!;
    await connectSource(f.db, { id: 'capture-provider', adapter: 'fake-mail', name: 'Provider mailbox', scope: { mail: { folders: ['INBOX'] } }, credential: 'provider-grant-never-exported' }, security, f.operator);
    const sealed = await f.db.prepare("SELECT ciphertext FROM capture_credentials WHERE source_id='capture-provider'").first<{ ciphertext: string }>();
    const current=await currentSalesData(f);
    const sequencePath=current.sequencePath.replace('/api/v1/', '');
    assert.equal((await target.request(sequencePath)).status,404,'A different installation cannot read the shared sequence by ID');
    assert.equal((await target.request(sequencePath,'GET',undefined,{Cookie:f.cookie})).status,401,'A source session grants no access in another installation');
    const archive = await exported(f), names = archive.manifest.tables.map((table: { name: string }) => table.name), text = JSON.stringify(archive);
    for (const table of ['capture_sources', 'capture_items', 'capture_proposals']) assert.ok(names.includes(table), `${table} is exported`);
    assert.ok(!names.includes('capture_credentials'));
    assert.ok(!text.includes(sealed!.ciphertext) && !text.includes('provider-grant-never-exported'), 'no credential travels');
    assert.ok(text.includes('Can we talk on Tuesday?'), 'the captured original travels');

    let imported = (await (await target.request('records/archive/imports', 'POST', { confirmed: true, manifest: archive.manifest })).json()) as any;
    for (const part of archive.parts as ArchivePart[]) {
      if (part.records.some(record => record.row.id === current.draftRecipients.recordDraft && record.table === 'record_mail_drafts')) {
        const invalid = part.records.map(record => record.table === 'record_mail_drafts' && record.row.id === current.draftRecipients.recordDraft
          ? {...record,row:{...record.row,additional_recipients_json:'{"bcc":"ana@acme.example"}'}}
          : record);
        const refused = await target.request(`records/archive/imports/${imported.id}/parts/${part.index}`, 'PUT', { ...part, records: invalid, sha256: await archiveHash(invalid) });
        assert.equal(refused.status, 400);
        assert.match((await refused.json() as {error:string}).error, /invalid draft recipient list/);
      }
      assert.ok((await target.request(`records/archive/imports/${imported.id}/parts/${part.index}`, 'PUT', part)).ok);
    }
    for (let n = 0; n < 700 && imported.state !== 'complete'; n++) imported = await (await target.request(`records/archive/imports/${imported.id}/finalize`, 'POST', {})).json();
    assert.equal(imported.state, 'complete');
    for (const table of ['capture_sources', 'capture_items', 'capture_proposals', 'signals', 'signal_links', 'unlinked_signals'])
      assert.deepEqual((await target.db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results, (await f.db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results, `${table} restores equivalently`);
    assert.equal(await target.db.prepare('SELECT count(*) n FROM capture_credentials').first('n'), 0, 'a restored provider source has no credential and must be reconnected');
    await proveCurrentArchive(f,target,current,archive,at=>context.mock.timers.setTime(at));
  } finally { await f.dispose(); await target.dispose(); }
});
