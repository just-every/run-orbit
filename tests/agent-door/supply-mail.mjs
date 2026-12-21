import assert from 'node:assert/strict';
import {inbound, retainedAmbiguity} from './form-reply.mjs';

// Only the mail edge is synthetic. Each message goes through the operator's
// exact review and approval, and every event through signature verification.
export function supplyMail({worker, provider, sends, operator}) {
  async function draft({contactId, opportunityId}, record) {
    const path = record ? 'records/contact/' + contactId : 'opportunities/' + opportunityId;
    const {id} = await operator('workbench/' + path + '/drafts', {
      contactId, subject: 'Private mail', body: 'Confidential draft text',
      ...(record ? {opportunityId} : {}),
    });
    return {id, path: 'workbench/drafts/' + id};
  }
  async function approve(lead, record = false) {
    const {id, path} = await draft(lead, record);
    const render = 'library/drafts/' + id + '/render';
    const {revision, reviewHash, recipientEmail} = await operator(render);
    await operator(render, {revision, reviewHash});
    const {localTime} = await operator(path + '/approval-preview');
    const before = sends.length;
    const message = await operator(path + '/approve', {revision, quietHoursConfirmation: localTime});
    assert.equal(message.state, 'accepted');
    assert.equal(sends.length, before + 1);
    const sent = sends[before], reference = sent.headers['Message-ID'];
    assert.ok(reference);
    assert.equal(sent.personalizations[0].to[0].email, recipientEmail);
    return {id: message.id, draftId: id, revision, reference, email: recipientEmail, deliveryId: sent.custom_args.rer_delivery_id};
  }
  async function ambiguous(first, second) {
    assert.equal(first.email, second.email);
    await retainedAmbiguity(worker, provider, first.email, first.reference+' '+second.reference,
      '<'+crypto.randomUUID()+'@thread.example.test>', 'Confidential response');
  }
  async function reply({email, reference}, headers) {
    const post = await inbound(worker, provider, email, reference,
      '<' + crypto.randomUUID() + '@thread.example.test>', 'Confidential response', headers);
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
  }
  async function report({email, deliveryId}, at, event = 'delivered') {
    const body = [{event, timestamp: Math.floor(Date.parse(at) / 1000), email, sg_event_id: crypto.randomUUID(),
      rer_product: 'orbit', rer_delivery_id: deliveryId}];
    const headers = await provider.headers('sendgrid', Buffer.from(JSON.stringify(body)), '192.0.2.29');
    const path = '/api/v1/mail/events/sendgrid';
    assert.equal((await worker.request(path, body)).status, 401);
    for (let i = 0; i < 2; i++) assert.equal((await worker.request(path, body, headers)).status, 200);
  }
  return {draft, approve, reply, report, ambiguous};
}
