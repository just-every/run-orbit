import assert from 'node:assert/strict';
import { createId } from '../../src/core/shared/ids';
import { localArchiveRoundTrip } from './capture-privacy-archive';
import { emailLinkSignIn } from './email-link';
import { isolatedDatabase } from './isolated-database';
import { todayApp } from './today-workspace';

export async function leadConversionProof() {
  const installation = await isolatedDatabase();
  try {
    const { db } = installation;
    const t = await todayApp(db);
    const root = '/api/v1/records';
    const inbox = root + '/lead';
    const email = 'synthetic-blocked-lead@example.test';
    const source = 'Synthetic conference enquiry';
    const company = await t.json(root + '/company', { body: { name: 'Original company', primary_domain: 'example.test' } }, 201);
    const contact = await t.json(root + '/contact', { body: {
      name: 'Original contact', email, company_id: company.id, contactability: 'do_not_contact',
    } }, 201);
    const original = await t.json(root + '/contact/' + contact.id);
    const { id } = await t.json(inbox, { body: {
      name: 'Synthetic lead', email: '  SYNTHETIC-BLOCKED-LEAD@Example.Test  ',
      companyName: 'Name on enquiry', companyDomain: 'example.test', source, consent: 'contactable',
    } }, 201);
    const leadPath = inbox + '/' + id;
    const stageId = await db.prepare('SELECT id FROM pipeline_stages ORDER BY position LIMIT 1').first<string>('id');
    const conversion = { stageId, title: 'Synthetic conference deal', valueCents: 12000 };
    assert.equal((await t.app.request('https://orbit.test' + leadPath)).status, 401);
    assert.equal((await t.call(leadPath + '/convert', { body: conversion })).status, 409);
    assert.deepEqual((await t.json(inbox + '?status=new')).leads.map((lead: { id: string }) => lead.id), [id]);

    const { id: activityId } = await t.json(leadPath + '/activities', {
      body: { kind: 'call', text: 'Asked for pricing.\nRecord the source.' },
    }, 201);
    await t.json(leadPath + '/qualify', { body: {} }, 200);
    await t.json(leadPath + '/qualify', { body: {} }, 200);
    const inventory = async () => Promise.all(['company', 'contact', 'opportunity'].map(async kind =>
      (await t.json(root + '/' + kind)).records.map((row: { id: string }) => row.id).sort(),
    ));
    const before = await inventory();
    assert.equal((await t.call(leadPath + '/convert', { body: { ...conversion, stageId: createId() } })).status, 400);
    assert.deepEqual(await inventory(), before);
    const qualified = await t.json(leadPath);
    assert.equal(qualified.lead.status, 'qualified');
    assert.deepEqual(qualified.history.map((entry: { kind: string }) => entry.kind).sort(),
      ['lead.call', 'lead.created', 'lead.qualified']);

    const [converted, concurrentReplay] = await Promise.all([1, 2].map(() =>
      t.json(leadPath + '/convert', { body: conversion }, 200)));
    assert.deepEqual(concurrentReplay, converted);
    assert.equal(converted.lead.status, 'converted');
    assert.equal(converted.lead.source, source);
    assert.equal(converted.lead.consent, 'contactable');
    assert.equal(converted.contactability, 'do_not_contact');
    assert.equal(converted.lead.contact_id, contact.id);
    assert.equal(converted.lead.company_id, company.id);
    const dealId = converted.lead.opportunity_id;
    const expectedInventory = [before[0], before[1], [...before[2], dealId].sort()];
    assert.deepEqual(await inventory(), expectedInventory);

    const savedEntry = converted.history.find((entry: { id: string }) => entry.id === activityId);
    assert.deepEqual(savedEntry, qualified.history.find((entry: { id: string }) => entry.id === activityId));
    assert.equal(savedEntry.actor_name, 'Sam Seller');
    assert.equal(JSON.parse(savedEntry.payload_json).text, 'Asked for pricing.\nRecord the source.');
    const conversionEntries = converted.history.filter((entry: { kind: string }) => entry.kind === 'lead.converted');
    assert.equal(conversionEntries.length, 1);
    assert.deepEqual(JSON.parse(conversionEntries[0].payload_json), {
      text: 'Converted lead', source, consent: 'contactable', contactability: 'do_not_contact',
    });
    for (const [kind, recordId] of [['contact', contact.id], ['company', company.id], ['opportunity', dealId]]) {
      const record = await t.json(root + '/' + kind + '/' + recordId);
      const entries = record.timeline.filter((entry: { kind: string }) => entry.kind.startsWith('lead.'));
      assert.deepEqual(entries.map((entry: { id: string }) => entry.id).sort(),
        converted.history.map((entry: { id: string }) => entry.id).sort(), 'each linked record reads the same activity entries once');
      if (kind === 'contact') assert.deepEqual(record.record, original.record, 'conversion preserves the blocked contact and its revision');
      if (kind === 'opportunity') {
        assert.equal(record.record.company_id, company.id);
        assert.deepEqual(record.contacts.map((row: { id: string; is_primary: number }) => [row.id, row.is_primary]), [[contact.id, 1]]);
      }
    }
    assert.deepEqual(await t.json(leadPath + '/convert', { body: { ...conversion, title: 'Ignored replay title' } }, 200), converted);
    assert.deepEqual(await t.json(leadPath), converted);
    assert.deepEqual(await inventory(), expectedInventory);

    const otherCompany = await t.json(root + '/company', { body: {
      name: 'Lead company', primary_domain: 'other-company.test',
    } }, 201);
    const movedContact = await t.json(root + '/contact', { body: {
      name: 'Contact at two companies', email: 'two-companies@example.test', company_id: company.id,
    } }, 201);
    const otherLead = await t.json(inbox, { body: {
      name: 'Lead at a different company', email: 'two-companies@example.test', companyName: 'Lead company',
      companyDomain: 'other-company.test', source: 'External account meeting',
    } }, 201);
    const otherPath = inbox + '/' + otherLead.id;
    const privateText = 'Crosscompanydetails from the second company';
    const otherEntry = await t.json(otherPath + '/activities', { body: { kind: 'note', text: privateText } }, 201);
    await t.json(otherPath + '/qualify', { body: {} }, 200);
    const beforeOtherConversion = await inventory();
    const reviewed = { ...conversion, ownerId: null, expectedContactId: movedContact.id };
    assert.equal((await t.call(otherPath + '/convert', { body: { ...reviewed, expectedCompanyId: company.id } })).status, 409);
    assert.deepEqual(await inventory(), beforeOtherConversion);
    const otherReceipt = await t.json(otherPath + '/convert', { body: { ...reviewed, expectedCompanyId: otherCompany.id } }, 200);
    const otherDeal = await t.json(root + '/opportunity/' + otherReceipt.lead.opportunity_id);
    assert.equal(otherReceipt.lead.contact_id, movedContact.id);
    assert.equal(otherReceipt.lead.company_id, otherCompany.id);
    assert.equal(otherDeal.record.company_id, otherCompany.id);
    assert.equal(otherDeal.record.owner_id, null);
    assert.equal((await t.json(root + '/contact/' + movedContact.id)).record.company_id, company.id);
    const companyHistory = async (id: string) => (await t.json(root + '/company/' + id)).timeline;
    assert.ok((await companyHistory(otherCompany.id)).some((entry: { id: string }) => entry.id === otherEntry.id));
    assert.ok(!(await companyHistory(company.id)).some((entry: { id: string }) => entry.id === otherEntry.id));
    await proveCollaboratorLeadPrivacy(t, db, otherReceipt.lead, privateText);

    const newEmail = 'synthetic-new-lead@new.example.test';
    const fresh = await t.json(inbox, { body: {
      name: 'New prospect', email: newEmail, companyName: 'New company',
      companyDomain: 'new.example.test', source: 'Synthetic referral',
    } }, 201);
    const freshPath = inbox + '/' + fresh.id;
    await t.json(freshPath + '/qualify', { body: {} }, 200);
    const afterReplay = await inventory();
    assert.equal((await t.call(freshPath + '/convert', { body: { ...conversion, stageId: createId() } })).status, 400);
    assert.deepEqual(await inventory(), afterReplay, 'failed conversion of a new identity leaves no company, contact or deal');
    const newRecords = await t.json(freshPath + '/convert', { body: { ...conversion, title: 'New deal' } }, 200);
    assert.equal(newRecords.contactability, 'do_not_contact', 'new contacts without recorded consent start blocked');
    assert.equal((await t.json(root + '/contact/' + newRecords.lead.contact_id)).record.company_id, newRecords.lead.company_id);

    const restored = await isolatedDatabase();
    try {
      await localArchiveRoundTrip(db, restored.db);
      const reopened = await todayApp(restored.db, { operatorId: t.actor });
      assert.deepEqual(await reopened.json(leadPath), converted, 'the archived lead, consent and links remain readable');
      assert.deepEqual(await reopened.json(leadPath + '/convert', { body: conversion }, 200), converted);
    } finally {
      await restored.dispose();
    }

    await t.json(root + '/contact/' + contact.id, { method: 'DELETE', body: { confirmed: true } }, 200);
    assert.equal((await t.call(leadPath)).status, 404);
    const erasedDeal = await t.json(root + '/opportunity/' + dealId);
    assert.ok(!erasedDeal.timeline.some((entry: { id: string }) => entry.id === activityId), 'contact erasure removes lead activity from the linked timelines');

    const erasable = await t.json(inbox, { body: {
      name: 'Erase this lead', email: 'synthetic-erase-lead@example.test', companyName: 'Company', source: 'Synthetic',
    } }, 201);
    const erasablePath = inbox + '/' + erasable.id;
    await t.json(erasablePath + '/erase', { body: { confirmed: true } }, 200);
    assert.equal((await t.call(erasablePath)).status, 404);
  } finally {
    await installation.dispose();
  }
}

async function proveCollaboratorLeadPrivacy(
  t: Awaited<ReturnType<typeof todayApp>>,
  db: D1Database,
  lead: { id: string; company_id: string; contact_id: string; opportunity_id: string },
  privateText: string,
) {
  await db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(t.actor).run();
  const admin = '/api/v2/access/workspaces/workspace';
  const records = '/api/v1/records';
  const companyPath = records + '/company/' + lead.company_id;
  const sharedNote = await t.json(companyPath + '/entries', {
    body: { kind: 'note', text: 'Ordinary note on the shared company', occurredAt: new Date().toISOString() },
  }, 200);
  const email = 'lead-collaborator@example.test';
  const invitation = await t.json(admin + '/invitations', {
    body: { email, role: 'analyst', expiresAt: new Date(Date.now() + 86400000).toISOString() },
  }, 200);
  const viewer = await emailLinkSignIn(db, email);
  const call = (path: string, body?: object) => t.app.request('https://orbit.test' + path, {
    headers: { Cookie: viewer.cookie, Origin: 'https://orbit.test', 'Content-Type': 'application/json' },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  assert.equal((await call('/api/v2/access/invitations/accept', { token: invitation.token })).status, 200);
  for (const [kind, id] of [['contact', lead.contact_id], ['company', lead.company_id], ['opportunity', lead.opportunity_id]]) {
    await t.json(admin + '/grants', { body: {
      subjectKind: 'operator', subjectId: viewer.operator.operatorId, resourceType: kind, resourceId: id,
      actions: ['graph.read', 'entries.read'], fields: [], purpose: 'Review linked sales records', expiresAt: null,
    } }, 200);
  }
  assert.equal((await call(records + '/lead/' + lead.id)).status, 403);
  assert.equal((await call(records + '/lead/' + lead.id + '/convert', {})).status, 403);
  const company = await call(companyPath);
  assert.equal(company.status, 200, await company.clone().text());
  const detail = await company.json() as { timeline: { id: string; kind: string }[] };
  assert.ok(detail.timeline.some(entry => entry.id === sharedNote.id), 'the collaborator can read ordinary entries on the granted company');
  assert.ok(!detail.timeline.some(entry => entry.kind.startsWith('lead.')));
  assert.ok(!JSON.stringify(detail).includes(privateText));
}
