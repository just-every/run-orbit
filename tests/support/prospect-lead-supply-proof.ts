import {routeReply} from './signed-reply';
import assert from 'node:assert/strict';
import {createMailEventRoutes} from '../../src/core/features/outreach/provider-routes';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {approve} from './approve-request';
import type {ResearchTouchContext} from './prospect-research-touch-proof';

const day = 86_400_000;
const at = (local: string, domain: string) => [local, domain].join('@');

/** PROSPECT-001/002: an agent supplies its own leads from sources it chose,
 * deduped and with suppression honoured; a lead it added takes the first email
 * as-is, and the supply numbers by source follow it to the reply. */
export async function prospectLeadSupplyProof({tick, bindings, door, cookie, adopt, call, read, native, done, sends, providerKeys}: ResearchTouchContext) {
  const db = bindings.DB, origin = bindings.AUTH_ORIGIN!;
  const sentBefore = sends.length;
  await adopt(autonomousPolicy());
  await native('/records/contact', {name: 'Rae Stone', email: at('rae', 'quarry-stone.example.test'), contactability: 'do_not_contact'}, 201);

  const asOf = new Date(Date.now() - day).toISOString();
  const pasted = {name: 'Owner pasted list', kind: 'pasted', asOf};
  const fit = {value: 'fit', reason: 'Runs field crews and posts weekly route schedules.'};
  const supports = {value: 'supports', basis: 'Published as the sales contact on the company contact page.'};
  const ines = at('ines', 'harbor-kiln.example.test');
  const first = done(await call('orbit.prospects.add', {source: pasted, idempotency_key: 'leads-pasted-1', leads: [
    {company: {name: 'Harbor Kiln', domain: 'https://www.harbor-kiln.example.test/about'}, person: {name: 'Ines Ward', email: ines, jobTitle: 'Operations lead'}, fit, eligibility: supports},
    {company: {name: 'Harbor Kiln'}, person: {email: ines.toUpperCase()}, fit},
    {company: {name: 'Northwind Field Analytics'}, person: {email: at('dana.ops', 'northwind-field.example.test')}, fit},
    {company: {name: 'Quarry Stone'}, person: {email: at('rae', 'quarry-stone.example.test')}, fit, eligibility: supports},
    {company: {name: 'Copperline Bakery'}, fit},
    {company: {name: 'Northwind Field Analytics'}, person: {name: 'Sam Lee', email: at('sam.lee', 'northwind-field.example.test')}, fit},
    {company: {name: 'Juniper Loom', domain: 'juniper-loom.example.test'}, person: {name: 'Ola Berg', email: at('ola', 'juniper-loom.example.test')}, fit, eligibility: supports},
    {company: {name: 'No Address Ltd'}, person: {name: 'Kim'}, fit, eligibility: supports},
  ]}));
  const outcomes = first.results.map((item: any) => item.outcome);
  assert.deepEqual(outcomes, ['added', 'duplicate', 'existing', 'suppressed', 'added', 'added', 'added', 'refused'], JSON.stringify(first.results));
  const [harbor, , , , copperline, northwindPerson, juniper] = first.results;
  assert.ok(juniper.firstEmailEvidenceId, JSON.stringify(juniper));
  assert.ok(harbor.opportunityId && harbor.firstEmailEvidenceId && harbor.claims.fit, JSON.stringify(harbor));
  assert.equal(copperline.opportunityId, null);
  assert.equal(copperline.firstEmailEvidenceId, null);
  assert.equal(northwindPerson.selected, false);
  assert.equal(await db.prepare("SELECT count(*) n FROM contacts WHERE email_key LIKE 'rae@%'").first('n'), 1);

  // The source is an immutable, dated signal on the lead, and the claims cite it.
  const evidence = JSON.parse((await read('', {uri: `orbit://prospects/${harbor.companyId}`}, 'prospects:read')).body.result.contents[0].text);
  assert.deepEqual(Object.fromEntries(evidence.evidence.map((row: any) => [row.dimension, row.status])),
    {fit: 'current', role: 'gap', timing: 'gap', email_eligibility: 'current'});
  assert.ok(evidence.claims.every((claim: any) => claim.source.kind === 'signal' && claim.source.id === harbor.leadId && claim.observedAt === asOf));
  const leadSignal = done(await read('orbit.signals.list', {opportunity_id: harbor.opportunityId}, 'signals:read')).signals.find((row: any) => row.id === harbor.leadId);
  assert.ok(leadSignal, 'lead signal on the deal');

  // A second source: a person already in the CRM opens no deal and keeps the new interest; the same lead from the same source is a duplicate.
  tick(1000); // A later batch must leave earlier leads eligible for first contact.
  const directory = {name: 'Trade directory', kind: 'directory', url: 'https://directory.example.test/kilns?page=2', asOf};
  const second = done(await call('orbit.prospects.add', {source: directory, idempotency_key: 'leads-directory-1', leads: [
    {company: {name: 'Harbor Kiln'}, person: {email: ines}, fit},
    {company: {name: 'Pine Forge', domain: 'pine-forge.example.test'}, person: {name: 'Tove Lind', email: at('tove', 'pine-forge.example.test')}, fit,
      eligibility: {value: 'raises_concern', basis: 'Directory marks the listing as no unsolicited mail.'}},
  ]}));
  assert.deepEqual(second.results.map((item: any) => item.outcome), ['existing', 'added']);
  assert.equal(second.results[0].opportunityId, harbor.opportunityId);
  const replay = done(await call('orbit.prospects.add', {source: pasted, idempotency_key: 'leads-pasted-2', leads: [{company: {name: 'Copperline Bakery'}, fit}]}));
  assert.equal(replay.results[0].outcome, 'duplicate');
  assert.equal(replay.results[0].leadId, copperline.leadId);
  done(await call('orbit.records.update', {kind: 'contact', id: second.results[1].contactId, fields: {contactability: 'do_not_contact'}, idempotency_key: 'leads-stop-tove'}, 'records:write'));

  // The existing first-email tool acts on an added lead with no further research.
  const subject = 'Route schedules at Harbor Kiln';
  const draft = done(await call('orbit.drafts.create', {
    kind: 'opportunity', id: harbor.opportunityId, contact_id: harbor.contactId, subject, body: 'Would a weekly route view help your crews?', idempotency_key: 'leads-draft',
  }));
  const revision = done(await call('orbit.drafts.read', {id: draft.id})).draft.revision;
  const touch = {id: draft.id, revision, evidence_id: harbor.firstEmailEvidenceId, idempotency_key: 'leads-touch'};
  const held = await call('orbit.prospects.contact', touch);
  assert.equal(sends.length, sentBefore);
  await approve(door, origin, cookie, held.body.result._meta['com.runeditrun/approval'].id);
  const sent = done(await call('orbit.prospects.contact', touch));
  assert.equal(sent.state, 'accepted', JSON.stringify(sent));
  assert.equal(sends.length, sentBefore + 1);
  assert.equal(sends.at(-1)!.personalizations?.[0]?.to[0]?.email, ines);

  const message = await db.prepare('SELECT message_id FROM record_mail_outbound_messages WHERE id=?').bind(sent.id).first<string>('message_id');
  tick(1000);
  const form = routeReply(new FormData(), ines, sends.at(-1)!.reply_to.email);
  assert.equal(message, sends.at(-1)!.headers['Message-ID']);
  form.set('from', ines);
  form.set('subject', 'Re: ' + subject);
  form.set('text', 'Yes, show me.');
  form.set('headers', [`Message-ID: <${at('harbor-reply', 'example.invalid')}>`, `Date: ${new Date().toUTCString()}`,
    `In-Reply-To: ${message}`, `References: ${message}`].join('\r\n'));
  const reply = new Request(origin + '/reply', {method: 'POST', body: form});
  const raw = new Uint8Array(await reply.arrayBuffer());
  const answer = await createMailEventRoutes(db, {parseKey: providerKeys.bindings.SENDGRID_PARSE_PUBLIC_KEY}).request(origin + '/reply', {
    method: 'POST', headers: {...await providerKeys.headers('reply', raw, '192.0.2.41'), 'Content-Type': reply.headers.get('content-type')!}, body: raw,
  });
  assert.equal(answer.status, 200, await answer.clone().text());
  assert.deepEqual(await answer.json(), {accepted:true, results:[{index:0, outcome:'applied'}]});

  const replyId = done(await read('orbit.signals.list', {opportunity_id: harbor.opportunityId}, 'signals:read')).signals.find((s: any) => s.type === 'email.replied').id;
  const text = async (deal: string) => done(await read('orbit.signals.read', {id: replyId, reply_opportunity_id: deal}, 'signals:read')).reply;
  assert.equal((await text(harbor.opportunityId)).body, form.get('text'));
  assert.equal(await text(juniper.opportunityId), null);
  assert.equal(done(await call('orbit.prospects.list', {})).supply.total.qualified, 0);
  const stages = done(await read('orbit.pipelines.list', {}, 'records:read')).pipelines.find((p: any) => p.is_default).stages;
  const qualified = stages.find((stage: any) => stage.name === 'Qualified');
  tick(1); // The frozen clock must put this move strictly after receipt.
  const move = {kind: 'opportunity', id: harbor.opportunityId, fields: {stage_id: qualified.id}, idempotency_key: 'qualify-lead'};
  done(await call('orbit.records.update', move, 'records:write'));
  done(await call('orbit.records.update', move, 'records:write'));

  // Supply numbers by source.
  const supply = done(await call('orbit.prospects.list', {limit: 1})).supply;
  const detail = done(await read('orbit.prospects.list', {supplyOpportunityId: harbor.opportunityId}, 'prospects:read')).supply;
  assert.deepEqual(detail.total, supply.total);
  assert.equal(detail.leads.length, 1);
  assert.equal(detail.leads[0].replySignalId, replyId);
  assert.equal(detail.leads[0].qualifiedStageId, qualified.id);
  assert.ok(detail.leads[0].qualifiedAt > detail.leads[0].replyReceivedAt);
  const bySource = Object.fromEntries(supply.bySource.map(({source, ...row}: any) => [source, row]));
  assert.deepEqual(bySource, {
    'Owner pasted list': {url: null, added: 4, withPerson: 3, eligible: 1, suppressed: 0, contacted: 1, replied: 1, qualified: 1, won: 0, lost: 0, open: 2},
    'Trade directory': {url: directory.url, added: 1, withPerson: 1, eligible: 0, suppressed: 1, contacted: 0, replied: 0, qualified: 0, won: 0, lost: 0, open: 1},
  }, JSON.stringify(supply));
  assert.equal(supply.total.added, 5);
  const later = done(await call('orbit.prospects.list', {supplyFrom: new Date(Date.now() + day).toISOString()})).supply;
  assert.equal(later.total.added, 0);
  assert.deepEqual([later.total.won, later.total.lost, later.total.open], [0, 0, 0]);

  // The same person and company can have a different deal. Only the one
  // linked by intake contributes, even after another deal wins.
  const pine = second.results[1];
  const other = await native('/records/opportunity', {
    title: 'Separate order', stage_id: qualified.id, company_id: pine.companyId, value_cents: 50000,
    contact_ids: [pine.contactId], primary_contact_id: pine.contactId,
  }, 201);
  const moveDeal = (id: string, state: string) =>
    native('/records/opportunity/' + id + '/lifecycle', {state, reason: 'Private closing reason'});
  await moveDeal(other.id, 'won');
  await moveDeal(pine.opportunityId, 'lost');
  await moveDeal(harbor.opportunityId, 'won');
  const list = async (after?: string) => done(await read('orbit.prospects.list', {limit: 1, after}, 'prospects:read'));
  const page = await list();
  assert.ok(page.next);
  assert.deepEqual(page.supply.bySource, [
    {source: pasted.name, ...bySource[pasted.name], won: 1, open: 1},
    {source: directory.name, ...bySource[directory.name], lost: 1, open: 0},
  ]);
  assert.deepEqual(page.supply.total, {...supply.total, won: 1, lost: 1, open: 1});
  assert.deepEqual((await list(page.next)).supply.bySource, page.supply.bySource);
  assert.doesNotMatch(JSON.stringify(page.supply).replaceAll(directory.url, ''), /Private closing reason|Separate order|@|example.test/);
  assert.equal((await read('orbit.prospects.list', {}, 'records:read')).status, 403);
  await native('/workbench/opportunities/' + harbor.opportunityId + '/events', {
    type: 'meeting.booked', subject: 'Later meeting', occurredAt: new Date().toISOString(),
    eventId: 'later-harbor-meeting', contactId: harbor.contactId,
  }, 201);
  assert.deepEqual((await list()).supply.total, page.supply.total);
  await moveDeal(harbor.opportunityId, 'open');
  assert.deepEqual((await list()).supply.total, {...page.supply.total, won: 0, open: 2});
  assert.equal(sends.length, sentBefore + 1);
  console.log(JSON.stringify({proof: 'PROSPECT-001.lead-supply', sources: supply.bySource, outcomes}));
}
