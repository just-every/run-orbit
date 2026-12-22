// An invented company leaves HubSpot on a Friday and works its next week in Orbit, on the emitted Worker.
// After the Orbit build: pnpm exec tsx tests/agent-door/move-in.mjs
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readHubSpotExport} from '../../scripts/hubspot-export.ts';
import {byReason} from '../../scripts/hubspot-switch.ts';
import {moveReceipt, prepareMove} from '../../scripts/move-hubspot.ts';
import {nativeId} from '../../src/core/features/imports/source.ts';
import * as faro from '../fixtures/hubspot-faro/company.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {agent} from './move-in-door.mjs';
import {arrived, week} from './move-in-week.mjs';
import {weekClock} from './week-clock.mjs';

const monday = '2027-01-11', day = 86_400_000;
// Madrid winter time. The old product stops on Friday at 18:00 and the export is taken then.
const instant = (offset, hour, minute = 0) => new Date(Date.parse(monday + 'T00:00:00Z') + offset * day + ((hour - 1) * 60 + minute) * 60_000).toISOString();
const clock = await weekClock(instant(-3, 18)), dir = await mkdtemp(join(tmpdir(), 'move-in-'));
const provider = mailTransportKeys(), sends = [], owner = faro.team[0];
const worker = await formsWorker({sends, parseKey: provider.bindings.SENDGRID_PARSE_PUBLIC_KEY, timezone: faro.timezone, config: clock.config, owner: owner.email,
  setup: {name: 'Faro Clima', ownerName: 'Nuria Faro', currency: faro.currency, stages: faro.stages.join('\n')}});
const door = agent(worker), {act, all, tasks} = door;
// The owner's session, used only for the two decisions that are the owner's: team access and Apply.
const session = (path, method = 'GET', body) => worker.native('/api/v1/' + path, body, method);
const id = (kind, source) => nativeId('orbit:hubspot:Faro Clima 48201177', kind, source);
const began = performance.now(), show = (title, value) => console.log(`== ${title} [${Math.round((performance.now() - began) / 1000)} s]\n${JSON.stringify(value)}`);
const at = async (offset, hour) => { await clock.set(instant(offset, hour), worker.request); await worker.refresh(); };

try {
  await worker.adopt();
  const data = await faro.writeCompany(dir, monday);
  const start = await act('start.read', {}, 'records:read');
  show('start', start.next.map(step => step.do));
  const {pipelines: [pipeline]} = await act('pipelines.list', {}, 'records:read');

  // Prepare. The manifest is the agent's; each choice in it answers something the plan said.
  const manifest = {account: 'Faro Clima 48201177', currency: faro.currency,
    files: {company: 'hubspot-crm-exports-all-companies.csv', contact: 'hubspot-crm-exports-all-contacts.csv', deal: 'hubspot-crm-exports-all-deals.csv'}, activities: data.files,
    stages: Object.fromEntries(faro.stages.map(stage => [stage, {pipeline: pipeline.name, stage}])),
    members: {active: 'users-active.csv', inactive: 'users-inactive.csv', operatorIds: faro.team.map(p => p.user),
      owners: Object.fromEntries([...faro.team.flatMap(p => [[`${p.first} ${p.last}`, p.user], [p.owner, p.user]]), ['Lucía Ferrer', null], [faro.leaver.owner, null]])},
    subscriptions: {type: 'One to One', optedIn: 'segment-podemos-escribir.csv', stopColumns: ['Prometido no contactar', 'Opted out of email: Marketing Information']}};
  const read = async () => { await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest)); return readHubSpotExport(join(dir, 'manifest.json')); };
  const plan = async (label, source, admit) => {
    const prepared = await prepareMove(session, source, admit), receipt = await moveReceipt(session, source, prepared);
    show(label, {eligible: receipt.eligible, notCarried: byReason(receipt.reportedNotCarried)});
    return {source, prepared, receipt};
  };
  const first = await plan('first look', await read(), false);
  // The older record of each pair stays. The first look listed the pairs.
  manifest.mergeCompanies = Object.fromEntries(first.receipt.sharedDomains.flatMap(({companies}) => {
    const [kept, ...rest] = companies.map(company => company.id).sort((a, b) => Number(a) - Number(b));
    return rest.map(copy => [copy, kept]);
  }));
  manifest.dealsWithoutAmount = 'zero';
  // The owner's part: approve six people, then approve the reviewed plan.
  const move = await plan('plan the owner approved', await read(), true);
  show('warnings', byReason(move.receipt.warnings).filter(row => !/^Column “|^Activity property/.test(row.reason)));
  const applied = await moveReceipt(session, move.source, move.prepared, true);

  await worker.refresh();
  const firm = {worker, door, data, sponsorEmail: owner.email, id, instant, at, show, sends, session, atTheSwitch: applied.atTheSwitch};
  await arrived(firm, applied.counts);
  const newcomers = await week(firm);

  // Friday: nothing doubled. The only new people and deals are the ones who asked this week.
  const later = {companies: (await all('company')).length, contacts: (await all('contact')).length, deals: (await all('opportunity')).length};
  show('Friday', {...later, tasksLeft: (await tasks({due_through: '2027-01-15'})).length, mailSentByOrbit: sends.length});
  assert.deepEqual(later, {companies: 146, contacts: 399 + newcomers, deals: 95 + newcomers});
  show('refusals', byReason(door.refusals.map(({tool, refused}) => ({kind: tool, id: tool, reason: refused}))));
  show('calls', door.tally);
  assert.equal(sends.length, 0);
  assert.equal((await tasks({due_through: '2027-01-15'})).length, 0);
} finally {
  await worker.dispose();
  await clock.dispose();
  await rm(dir, {recursive: true, force: true});
}
