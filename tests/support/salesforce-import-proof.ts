import assert from 'node:assert/strict';
import {createId} from '../../src/core/shared/ids';
import {nativeId} from '../../src/core/features/imports/source';
import type {launchFixture} from './launch-fixture';
import {createDependencies} from './dependencies';
import {finish,json} from './crm-import-flow';
import {salesforceExport,salesforceIds as ids} from './salesforce-export';

export async function salesforceImportFlow(f: Awaited<ReturnType<typeof launchFixture>>) {
  const wonStage = createId();
  await createDependencies(f.db).workspace.ensurePipelineStage({id:wonStage,name:'Won',position:1});
  const source = salesforceExport(f.stage, {closedStage:wonStage});
  const preview = (input = source) => f.request('imports/dry-run', 'POST', input).then(json);
  const list = async (kind: string, query: string) =>
    (await json(await f.request(`records/${kind}?q=${encodeURIComponent(query)}`))).records;
  const detail = async (kind: string, id: string) => json(await f.request(`records/${kind}/${id}`));
  const snapshot = async () => Promise.all([
    list('company', 'Salesforce'), list('contact', 'sf-'), list('opportunity', 'Salesforce'),
  ]);
  const before = await snapshot();
  assert.deepEqual(before, [[], [], []]);

  const invalid = structuredClone(source);
  invalid.files[1].csv = invalid.files[1].csv.replace(ids.otherAccount, '001900000000999AAA');
  invalid.files[2].csv = invalid.files[2].csv.replace('200,USD', '200,EUR');
  invalid.files[2].csv = invalid.files[2].csv.replace('150,USD', '150.001,USD');
  invalid.files[3].csv += `\r\n00K900000000103AAA,${ids.deal},003900000000999AAA,false,Reviewer`;
  const rejected = await preview(invalid);
  const reasons = rejected.rows.filter((row: any) => row.status === 'rejected').map((row: any) => row.reason);
  assert.equal(reasons.length, 5);
  assert.ok(reasons.some((reason: string) => /companies file/.test(reason)));
  assert.ok(reasons.some((reason: string) => /currency differs/.test(reason)));
  assert.ok(reasons.some((reason: string) => /fractions of a cent/.test(reason)));
  assert.ok(reasons.some((reason: string) => /contacts file/.test(reason)));
  assert.ok(reasons.some((reason: string) => /deals file/.test(reason)));

  const review = await preview();
  assert.equal(review.vendor, 'salesforce');
  assert.equal(review.counts.input, 11);
  assert.equal(review.counts.rejected, 0);
  assert.equal(review.rows.find((row: any) => row.sourceId === ids.deal).destinationStageId, f.stage);
  assert.equal(review.rows.find((row: any) => row.sourceId === ids.otherDeal).destinationStageId, wonStage);
  const role = review.rows.find((row: any) => row.sourceId === ids.primaryRole);
  assert.equal(role.status, 'ready');
  assert.equal(role.details.contact_id, ids.adviser);
  assert.match(role.reason, /ID and role label stay in the reviewed CSV/);
  const companyReview = review.rows.find((row: any) => row.sourceId === ids.account);
  assert.match(companyReview.reason, /full website URL stays in the reviewed CSV/);
  assert.match(companyReview.reason, /Column “BillingCity” is not imported/);
  assert.match(review.rows.find((row: any) => row.sourceId === ids.buyer).reason, /stores one contact name/);
  const saved = await json(await f.request(`imports/${review.id}`));
  assert.deepEqual(saved.rows, review.rows);
  assert.equal(saved.job, null);
  assert.equal((await f.request(`imports/${review.id}`, 'GET', undefined, {Cookie:''})).status, 401);
  assert.deepEqual(await snapshot(), before);
  const settings = {name:'Launch checks',timezone:'UTC',workingHours:{days:[1,2,3,4,5],start:'09:00',end:'17:00'},
    staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]};
  const unlabelled = structuredClone(source);
  unlabelled.files[2].csv = unlabelled.files[2].csv.replace(',CurrencyIsoCode', '').replaceAll(',USD', '');
  delete unlabelled.files[2].mapping.currency;
  const assumed = await preview(unlabelled);
  assert.equal(assumed.counts.rejected, 0);
  assert.match(assumed.rows.find((row: any) => row.sourceId === ids.deal).reason, /reviewed workspace currency \(USD\)/);
  await json(await f.request('settings', 'PUT', {...settings,currency:'EUR'}));
  for (const savedReview of [review, assumed]) {
    const staleCurrency = await f.request(`imports/${savedReview.id}/apply`, 'POST', {fingerprint:savedReview.fingerprint,confirmed:true});
    assert.equal(staleCurrency.status, 409);
    assert.match((await staleCurrency.json() as {error:string}).error, /currency changed/);
  }
  assert.deepEqual(await snapshot(), before);
  await json(await f.request('settings', 'PUT', {...settings,currency:'USD'}));
  await finish(f, review);

  const [accounts, contacts, deals] = await snapshot();
  assert.deepEqual([accounts.length, contacts.length, deals.length], [2, 3, 3]);
  const account = accounts.find((row: any) => row.name === 'Salesforce Alder');
  const buyer = contacts.find((row: any) => row.email === 'sf-maya@example.test');
  const adviser = contacts.find((row: any) => row.email === 'sf-ari@example.test');
  const deal = deals.find((row: any) => row.title === 'Salesforce Alder renewal');
  const otherDeal = deals.find((row: any) => row.title === 'Salesforce Birch rollout');
  for (const [kind, id, sourceId] of [
    ['company', account.id, ids.account], ['contact', buyer.id, ids.buyer], ['opportunity', deal.id, ids.deal],
  ]) {
    const {record} = await detail(kind, id);
    const provenance = JSON.parse(JSON.parse(record.custom_fields_json).import_source);
    assert.equal(provenance.sourceId, sourceId);
    assert.equal(provenance.vendor, 'salesforce');
  }
  assert.equal((await detail('company', account.id)).record.primary_domain, 'alder.example.test');
  assert.equal(buyer.company_id, account.id);
  assert.equal(adviser.company_id, account.id);
  assert.equal(buyer.contactability, 'do_not_contact');
  assert.equal(adviser.contactability, 'do_not_contact');
  const linked = await detail('opportunity', deal.id);
  assert.equal(linked.record.company_id, account.id);
  assert.equal(linked.record.stage_id, f.stage);
  assert.equal(linked.record.value_cents, 125025);
  assert.deepEqual(new Map(linked.contacts.map((contact: any) => [contact.id, contact.is_primary])),
    new Map([[buyer.id, 0], [adviser.id, 1]]));
  const closed = await detail('opportunity', otherDeal.id);
  assert.equal(closed.record.stage_id, wonStage);
  assert.equal(closed.record.lifecycle, 'won');
  assert.notEqual(closed.record.company_id, account.id);
  assert.equal(closed.contacts[0].company_id, closed.record.company_id);
  assert.equal(closed.contacts[0].email, 'sf-jo@example.test');
  assert.equal(closed.contacts[0].is_primary, 1);
  assert.equal(closed.contacts.length, 1);

  const directDeal = deals.find((row: any) => row.title === 'Salesforce Alder expansion');
  const directlyLinked = await detail('opportunity', directDeal.id);
  assert.deepEqual(directlyLinked.contacts.map((contact: any) => [contact.id, contact.is_primary]), [[buyer.id, 1]]);

  const replay = await preview();
  await finish(f, replay);
  assert.deepEqual(await snapshot(), [accounts, contacts, deals]);
  assert.deepEqual((await detail('opportunity', deal.id)).contacts, linked.contacts);
  await finish(f, replay, 'undo');

  await json(await f.request(`records/opportunity/${deal.id}`, 'PATCH', {
    changes: {title:'Alder renewal, revised in Orbit'}, base:{title:deal.title},
  }));
  const undone = await finish(f, review, 'undo');
  assert.ok(undone.undo.dispositions.some((item: any) =>
    item.targetId === deal.id && item.disposition === 'retained' && item.reason === 'edited'));
  const kept = await detail('opportunity', deal.id);
  assert.equal(kept.record.title, 'Alder renewal, revised in Orbit');
  assert.equal(kept.record.company_id, account.id);
  assert.deepEqual(kept.contacts, linked.contacts);
  assert.equal((await f.request(`records/opportunity/${otherDeal.id}`)).status, 404);
  assert.equal((await list('company', 'Salesforce Birch')).length, 0);
  assert.equal((await list('contact', 'sf-jo@example.test')).length, 0);

  const foreignOrg = {...source, account:'Separate Salesforce org', files:source.files.slice(2)};
  const missingParents = await preview(foreignOrg);
  assert.equal(missingParents.counts.rejected, 6);
  assert.ok(missingParents.rows.every((row: any) => row.status === 'rejected'));

  // The native row survives a Records restore without private import markers.
  const restoredDealId = nativeId(`orbit:salesforce:${foreignOrg.account}`, 'deal', ids.deal);
  const restored = await f.records.prepareSave('opportunity', {
    title:'Restored opportunity', stage_id:f.stage, value_cents:0,
  }, f.actor, undefined, {createId:restoredDealId});
  await f.db.batch(restored.statements);
  const existing = await preview({...source, account:foreignOrg.account});
  assert.equal(existing.rows.find((row: any) => row.sourceId === ids.deal).status, 'linked');
  const skippedRoles = existing.rows.filter((row: any) => row.kind === 'contact_role' && row.status === 'rejected');
  assert.equal(skippedRoles.length, 2);
  assert.ok(skippedRoles.every((row: any) => /kept the existing opportunity/.test(row.reason)));
  assert.deepEqual((await detail('opportunity', restoredDealId)).contacts, []);
}
