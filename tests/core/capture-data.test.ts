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
import {replyWithPdf} from '../support/capture-mail';
import {receiveForwarded} from '../../src/core/features/capture/forward/receive';
import {mailboxConfig} from '../../src/core/features/capture/forward/address';
import {createForwardAddress} from '../../src/core/features/capture/forward/source';
import {testAuth} from '../support/test-auth';

test('DATA-003 current sales capabilities round-trip without authority and erase across public reads', async context => {
  context.mock.timers.enable({apis:['Date'],now:nextWeeklyOccurrence('2030-01-07T10:00:00Z')});
  const f = await captureFixture(), target = await launchFixture();
  try {
    await captured(f);
    const security = createSourceSecurity({ ORBIT_ENCRYPTION_KEY: '44'.repeat(32) })!;
    const config=mailboxConfig('orbit@capture.example.test')!;
    const address=await createForwardAddress(f.db,security,config,f.operator,[]);
    const pdf=replyWithPdf({From:'Ana Ruiz <ana@acme.example>',To:'seller@orbit.test',Date:new Date().toUTCString(),
      'Message-ID':'<archive-pdf@acme.example>','In-Reply-To':f.anaThread},600*1024);
    const received=await receiveForwarded(f.db,security,config,{recipients:[address],raw:pdf.raw});
    assert.equal(received.result,'captured');
    assert.equal(received.summary.attached,1);
    await connectSource(f.db, { id: 'capture-provider', adapter: 'fake-mail', name: 'Provider mailbox', scope: { mail: { folders: ['INBOX'] } }, credential: 'provider-grant-never-exported' }, security, f.operator);
    const sealed = await f.db.prepare("SELECT ciphertext FROM capture_credentials WHERE source_id='capture-provider'").first<{ ciphertext: string }>();
    const current=await currentSalesData(f);
    const archive = await exported(f), names = archive.manifest.tables.map((table: { name: string }) => table.name), text = JSON.stringify(archive);
    for (const table of ['capture_sources', 'capture_items', 'capture_proposals']) assert.ok(names.includes(table), `${table} is exported`);
    assert.ok(!names.includes('capture_credentials'));
    assert.ok(!text.includes(sealed!.ciphertext) && !text.includes('provider-grant-never-exported'), 'no credential travels');
    assert.ok(text.includes('Can we talk on Tuesday?'), 'the captured original travels');

    let imported = (await (await target.request('records/archive/imports', 'POST', { confirmed: true, manifest: archive.manifest })).json()) as any;
    for (const part of archive.parts) assert.ok((await target.request(`records/archive/imports/${imported.id}/parts/${part.index}`, 'PUT', part)).ok);
    for (let n = 0; n < 700 && imported.state !== 'complete'; n++) imported = await (await target.request(`records/archive/imports/${imported.id}/finalize`, 'POST', {})).json();
    assert.equal(imported.state, 'complete');
    const dealPath=`records/opportunity/${f.opportunity}`;
    assert.equal((await target.request(dealPath)).status,401,'restore revokes the original session');
    const session=await testAuth(target.db).createSession(target.actor);
    const headers={Cookie:`__Host-orbit_session=${session.token}`};
    const detail=await target.request(dealPath,'GET',undefined,headers);
    assert.equal(detail.status,200,await detail.clone().text());
    const {files}=await detail.json() as {files:{id:string}[]};
    assert.equal(files.length,1);
    const restoredPdf=await target.request(`${dealPath}/files/${files[0]!.id}`,'GET',undefined,headers);
    assert.equal(restoredPdf.status,200);
    assert.deepEqual(Buffer.from(await restoredPdf.arrayBuffer()),pdf.bytes);
    for (const table of ['capture_sources', 'capture_items', 'capture_proposals', 'captured_mail_files', 'signals', 'signal_links', 'unlinked_signals'])
      assert.deepEqual((await target.db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results, (await f.db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results, `${table} restores equivalently`);
    assert.equal(await target.db.prepare('SELECT count(*) n FROM capture_credentials').first('n'), 0, 'a restored provider source has no credential and must be reconnected');
    await proveCurrentArchive(f,target,current,archive,at=>context.mock.timers.setTime(at));
  } finally { await f.dispose(); await target.dispose(); }
});
