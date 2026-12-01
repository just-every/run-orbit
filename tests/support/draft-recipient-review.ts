import assert from 'node:assert/strict';
import { fixture } from '../../newtests/t096/fixture';
import { createApp } from './app';

export async function exerciseDraftRecipientReview() {
  const f = await fixture();
  try {
    let sends = 0;
    let senderLookups = 0;
    const app = createApp({
      database: f.db,
      assets: { fetch: async () => new Response(null, { status: 404 }) },
      outboundMail: {
        send: async () => { sends++; return { providerMessageId: 'recipient-test' }; },
        resolve: async () => {
          senderLookups++;
          return { send: async () => { sends++; return { providerMessageId: 'recipient-test' }; } };
        }
      }
    });
    async function api<T = any>(path: string, method = 'GET', body?: unknown, status = 200): Promise<T> {
      const response = await app.request(`https://orbit.test/api/v1/${path}`, {
        method,
        headers: { Cookie: f.cookie, Origin: 'https://orbit.test', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      assert.equal(response.status, status, await response.clone().text());
      return response.json() as Promise<T>;
    }
    const company = await api('records/company', 'POST', { name: 'Recipients company' }, 201);
    const otherCompany = await api('records/company', 'POST', { name: 'Another company' }, 201);
    async function contact(label: string, contactability = 'contactable', companyId = company.id) {
      const email = `${label}@recipients.test`;
      const {id} = await api('records/contact', 'POST', { name: label, email, company_id: companyId, contactability }, 201);
      return {id, email};
    }
    const primary = await contact('primary');
    const second = await contact('second');
    const cc = await contact('cc');
    const otherCc = await contact('other-cc');
    const bcc = await contact('bcc');
    const stopped = await contact('stopped', 'do_not_contact');
    const outside = await contact('outside', 'contactable', otherCompany.id);
    const additionalRecipients = { to: [second.email], cc: [otherCc.email, cc.email], bcc: [bcc.email, stopped.email] };
    const content = { subject: 'Recipient review', body: 'Exact content for the saved revision.' };
    const {id} = await api(`workbench/records/company/${company.id}/drafts`, 'POST', {
      ...content, contactId: primary.id, additionalRecipients
    }, 201);
    const draftPath = `drafts/${id}`;
    const approvalPath = `workbench/${draftPath}`;
    const readDraft = async () => (await api(draftPath)).draft;
    const preview = async () => (await api(`${approvalPath}/approval-preview`)).recipientReview;
    const scheduledAt = new Date(Date.now() + 86400000).toISOString();
    const approve = (revision: number, status: number) => api(`${approvalPath}/approve`, 'POST', { revision, scheduledAt }, status);
    const expected = { ...additionalRecipients, to: [primary.email, second.email] };
    assert.deepEqual((await readDraft()).recipients, expected);
    const reviewed = await preview();
    assert.deepEqual(reviewed.recipients, expected);
    assert.deepEqual(reviewed.issues, [{ field: 'bcc', address: stopped.email, reason: 'This contact is marked Do not contact.' }]);
    const lookupsBeforeApproval = senderLookups;
    assert.ok((await approve(reviewed.revision, 409)).error.includes(`BCC ${stopped.email}: This contact is marked Do not contact.`));
    assert.equal(senderLookups, lookupsBeforeApproval, 'recipient refusal precedes sender resolution');

    const write = (revision: number, recipients: typeof additionalRecipients) =>
      api(draftPath, 'PUT', { ...content, revision, recipientEmail: primary.email, additionalRecipients: recipients });
    await write(reviewed.revision, { ...additionalRecipients, bcc: [bcc.email] });
    const revised = await preview();
    assert.equal(revised.revision, reviewed.revision + 1);
    assert.deepEqual(revised.recipients, { ...expected, bcc: [bcc.email] });
    assert.deepEqual(revised.issues, []);
    assert.match((await approve(reviewed.revision, 409)).error, /Revision already approved, changed/);
    assert.match((await approve(revised.revision, 409)).error, /Sending supports one To address/);

    const erasedDraft = await api(`workbench/records/company/${company.id}/drafts`, 'POST', {
      ...content, contactId: primary.id, additionalRecipients: { to: [], cc: [], bcc: [stopped.email] }
    }, 201);
    await api(`records/contact/${stopped.id}`, 'DELETE', { confirmed: true });
    await api(`drafts/${erasedDraft.id}`, 'GET', undefined, 404);
    await write(revised.revision, { to: [], cc: [outside.email], bcc: [stopped.email] });
    const scoped = await preview();
    assert.deepEqual(scoped.issues, [
      { field: 'cc', address: outside.email, reason: 'This address is unavailable for this company.' },
      { field: 'bcc', address: stopped.email, reason: 'This address is suppressed.' }
    ]);
    const history = `workbench/records/contact/${primary.id}/mail`;
    assert.deepEqual((await api(history)).messages, []);
    assert.equal(sends, 0);
    await write(scoped.revision, { to: [], cc: [], bcc: [] });
    const single = await preview();
    assert.deepEqual(single.recipients, { to: [primary.email], cc: [], bcc: [] });
    assert.equal(single.deliveryBlock, null);
    assert.equal((await approve(single.revision, 200)).state, 'scheduled');
    assert.equal((await api(history)).messages[0].recipientEmail, primary.email);
    assert.equal(sends, 0);
  } finally {
    await f.close();
  }
}
