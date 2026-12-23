import assert from 'node:assert/strict';
import {mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {leaveOrbit} from '../../scripts/leave-orbit';

const at = '2027-01-26T23:30:00.000Z';
const rows: [string, Record<string, string | number | null>][] = [
 ['workspace_settings', {id: 'workspace', currency: 'EUR', timezone: 'Europe/Amsterdam'}],
 ['operators', {id: 'o1', display_name: 'Marit', email: 'marit@studio.example.com', status: 'active'}],
 ['companies', {id: 'c1', name: 'Bakker, Zonen & Co', custom_fields_json: '{}'}],
 ['contacts', {id: 'p1', name: 'Daan "Dé" Bakker', email: 'daan@bakker.example.com', phone: '+31 38 000 0000', contactability: 'do_not_contact', company_id: 'c1', custom_fields_json: '{"Budget":"=1+1","import_source":"{\\"vendor\\":\\"hubspot\\",\\"sourceId\\":\\"201\\"}"}'}],
 ['pipelines', {id: 'l1', name: 'Websites'}],
 ['pipeline_stages', {id: 's1', name: 'Closed won', position: 5}],
 ['pipeline_stage_rules', {stage_id: 's1', pipeline_id: 'l1'}],
 ['opportunities', {id: 'd1', title: 'Web shop', lifecycle: 'won', stage_id: 's1', owner_id: 'o1', company_id: 'c1', value_cents: 680000, custom_fields_json: '{}'}],
 ['opportunities', {id: 'd2', title: 'No price yet', lifecycle: 'open', stage_id: 's1', owner_id: 'o1', company_id: 'c1', value_cents: 0, custom_fields_json: '{}'}],
 ['timeline_entries', {id: 't1', kind: 'import.note', occurred_at: at, actor_id: 'o1', payload_json: '{"text":"Two lines,\\nboth kept"}'}],
 ['timeline_entry_records', {timeline_entry_id: 't1', record_type: 'opportunity', record_id: 'd1'}],
 ['signals', {id: 'g1', occurred_at: at, payload_json: JSON.stringify({payment: {source: 'Bank statement', reference: 'TRF-1', amount_minor: 411400, currency: 'EUR', bill: '2027-001', paid_at: at}})}],
 ['signal_links', {signal_id: 'g1', record_type: 'opportunity', record_id: 'd1'}],
 ['audit_entries', {id: 'a1', action: 'marketing.consent-recorded', entity_id: 'p1', occurred_at: '2027-01-01T09:00:00.000Z'}],
 ['audit_entries', {id: 'a2', action: 'marketing.consent-withdrawn', entity_id: 'p1', occurred_at: '2027-01-08T09:00:00.000Z'}],
];
const archive = (partCount: number) => [
 {format: 'runeditrun-portability', kind: 'manifest', partCount},
 {kind: 'part', index: 0, items: rows.map(([table, row]) => ({kind: 'row', table, row}))},
 {kind: 'end', partCount},
].map(line => JSON.stringify(line)).join('\n') + '\n';

test('a company leaves with its records in plain files, and never with half of them', async () => {
 const dir = await mkdtemp(join(tmpdir(), 'leave-orbit-'));
 try {
  await writeFile(join(dir, 'cut.rer'), archive(2));
  await assert.rejects(leaveOrbit(join(dir, 'cut.rer'), join(dir, 'none')), /incomplete/);
  assert.deepEqual(await readdir(dir), ['cut.rer']);

  await writeFile(join(dir, 'orbit.rer'), archive(1));
  const result = await leaveOrbit(join(dir, 'orbit.rer'), join(dir, 'out'));
  const read = (name: string) => readFile(join(dir, 'out', name), 'utf8');
  assert.deepEqual([result.written['deals.csv'], result.written['notes.csv'], result.written['payments.csv']], [2, 1, 1]);
  assert.deepEqual(result.notWritten, [{table: 'audit_entries', rows: 2}]);

  const people = await read('people.csv');
  assert.match(people, /p1,"Daan ""Dé"" Bakker",daan@bakker\.example\.com,\+31 38 000 0000,,no,do_not_contact,refused,c1,"Bakker, Zonen & Co"/);
  assert.match(people, /,'=1\+1\r\n$/, 'a value typed as a formula does not run in a spreadsheet');
  const deals = await read('deals.csv');
  assert.match(deals, /d1,Web shop,won,Websites,Closed won,6800\.00,EUR,Marit/);
  assert.match(deals, /d2,No price yet,open,Websites,Closed won,,EUR/, 'an unknown price is not written as zero');
  assert.match(await read('notes.csv'), /"Two lines,\nboth kept"/);
  assert.match(await read('payments.csv'), /2027-01-27,4114\.00,EUR,Bank statement,TRF-1,2027-001,d1,Web shop/);
  await assert.rejects(leaveOrbit(join(dir, 'orbit.rer'), join(dir, 'out')), /EEXIST/);
 } finally {
  await rm(dir, {recursive: true, force: true});
 }
});
