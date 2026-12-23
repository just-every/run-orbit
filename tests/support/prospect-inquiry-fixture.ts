import assert from 'node:assert/strict';
import type {createApp} from '../../src/core/app/app';
import {createId} from '../../src/core/shared/ids';

export async function submitProspectInquiry(
  app: ReturnType<typeof createApp>, db: D1Database, origin: string, cookie: string, ownerId: string, advance: (ms: number) => void | Promise<void>, callbackNumber?: string,
) {
  const base = '/api/v2/workspaces/workspace/forms';
  const post = async <T>(path: string, data: unknown, session?: string) => {
    const response = await app.request(origin + path, {
      method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', ...(session ? {Cookie: session} : {})},
      body: JSON.stringify(data),
    });
    assert.ok(response.ok, path + ' ' + response.status + ' ' + await response.clone().text());
    return response.json() as Promise<T>;
  };
  const form = await post<{id: string; revision: number; hash: string}>(base, {
    form: {
      title: 'Sales enquiry',
      fields: [
        {id: 'name', label: 'Name', required: true},
        {id: 'email', label: 'Email', required: true},
        {id: 'message', label: 'What would you like to discuss?', required: true},
        ...(callbackNumber ? [
          {id: 'phone', label: 'Your callback number', required: true},
          {id: 'preferred_channel', label: 'How should we respond?', required: true, type: 'picklist', choices: ['Phone', 'Email']},
        ] : []),
      ],
      consentWording: null, createOpportunity: true, companyByEmailDomain: true,
      assignment: {mode: 'fixed', operatorIds: [ownerId]},
    },
    landing: {title: 'Sales enquiry', heading: 'Talk with sales', paragraphs: ['Tell us what your team needs.']},
  }, cookie);
  const slug = 'inquiry-' + createId().toLowerCase();
  const publication = await post<{operationId: string; hash: string}>(base + '/compile', {
    formId: form.id, revision: form.revision, reviewedHash: form.hash, slug,
    maxRecords: 3, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  }, cookie);
  const operation = base + '/publications/' + publication.operationId;
  await post(operation + '/approve', {artifactHash: publication.hash, formRevision: form.revision}, cookie);
  await post(operation + '/publish', {}, cookie);
  const capture = '/api/public/forms/' + slug;
  const idempotencyKey = crypto.randomUUID();
  const challenge = await post<{token: string}>(capture + '/challenge', {idempotencyKey});
  const recipient = ['inquiry-' + createId().toLowerCase(), 'buyer-' + createId().toLowerCase() + '.example.invalid'].join('@');
  await advance(2100);
  const submitted = await post<{submissionId:string}>(capture, {
    revision: form.revision, operationId: publication.operationId, idempotencyKey,
    values: {name: 'Jamie Seller Test', email: recipient, message: 'Please reply about the reporting options for our sales team.',
      ...(callbackNumber ? {phone: callbackNumber, preferred_channel: 'Phone'} : {})},
    honeypot: '', fillToken: challenge.token,
  });
  const response = await app.request(origin + base + '/' + form.id + '/submissions', {headers:{Cookie:cookie}});
  assert.equal(response.status,200,await response.clone().text());
  const submissions = await response.json() as {id:string;contact_id:string;signal_id:string;contact_basis:{kind:string;accepted:boolean}}[];
  const receipt = submissions.find(row=>row.id===submitted.submissionId);
  assert.equal(receipt?.contact_basis.kind,'inquiry');
  assert.equal(receipt.contact_basis.accepted,true);
  const opportunityId = await db.prepare("SELECT record_id FROM signal_links WHERE record_type='opportunity' AND signal_id=?")
    .bind(receipt.signal_id).first<string>('record_id');
  assert.ok(opportunityId);
  return {contactId:receipt.contact_id,signalId:receipt.signal_id,opportunityId,recipient};
}
