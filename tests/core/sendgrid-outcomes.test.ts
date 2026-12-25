import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { isolatedDatabase } from '../support/isolated-database';
import { createDependencies } from '../support/dependencies';
import { createId } from '../../src/core/shared/ids';
import { WorkbenchRepository } from '../../src/core/features/workbench/repository';
import { OutreachRepository } from '../../src/core/features/workbench/outreach-repository';
import { ApprovalRepository } from '../../src/core/features/outreach/approval-repository';
import { OutreachService } from '../../src/core/features/outreach/service';
import { createOutboundMail } from '../../src/core/platform/outbound-mail';
import { createMailEventRoutes } from '../../src/core/features/outreach/provider-routes';
import { signRelayBody } from '../../src/base/sendgrid-event-relay/crypto';
import { signedReplies, replyForm, routeReply } from '../support/signed-reply';

test('SendGrid 202 and 408 persist honest outcome, never resubmit, and reconcile real evidence', async context => {
  for (const status of [202, 408]) await outcome(context, status);
});

async function outcome(context: TestContext, status: number) {
  const platform = await isolatedDatabase();
  try {
    const db = platform.db, deps = createDependencies(db), actor = createId(), stage = createId();
    await deps.auth.ensureOperator({ id: actor, email: 'owner@test.invalid', displayName: 'Owner' });
    await deps.workspace.ensureWorkspace({ name: 'Receipt test', timezone: 'UTC', currency: 'USD', workingHours: { days: [1,2,3,4,5], start: '08:00', end: '18:00' }, staleIntervalDays: 14, awaitingResponseWorkingDays: 5, freeMailDomains: [] });
    await deps.workspace.ensurePipelineStage({ id: stage, name: 'First', position: 0 });
    const opportunity = await new WorkbenchRepository(db).createOpportunity({ title: 'Reviewed outreach', companyName: 'Customer', contactName: 'Contact', email: 'customer@test.invalid', stageId: stage, valueCents: 0 }, actor);
    const contact = await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?').bind(opportunity.id).first<{contact_id:string}>();
    const approval = new ApprovalRepository(db);
    const draft = await new OutreachRepository(db).createDraft(opportunity.id, { contactId: contact!.contact_id, subject: 'Reviewed subject', body: 'Reviewed body' }, actor);
    const message = await approval.approve(draft.id, 1, actor, { quietHoursConfirmation: (await approval.preview(draft.id)).localTime });
    let sends = 0, lookups = 0, edge = status;
    const wires: { reply_to: { email: string }; headers: Record<string, string> }[] = [];
    const originalFetch = globalThis.fetch;
    context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.sendgrid.com/v3/mail/send') {
        sends++;
        const body = JSON.parse(String(init?.body));
        wires.push(body);
        if (sends === 1) assert.equal(body.custom_args.rer_delivery_id, message.idempotency_key);
        return new Response(null, { status: edge });
      }
      if (String(input).startsWith('https://api.sendgrid.com/v3/messages?')) {
        lookups++;
        assert.ok(new URL(String(input)).searchParams.get('query')?.includes(message.idempotency_key));
        return Response.json({ messages: [{ msg_id: 'provider-verified-receipt', status: 'processed' }] });
      }
      return originalFetch(input, init);
    });
    const mail = createOutboundMail({ SENDGRID_API_KEY: 'test-key', MAIL_FROM: 'owner@test.invalid', SENDGRID_UNSUBSCRIBE_GROUP_ID: '1', MAIL_REPLY_TO: 'reply@test.invalid' })!;
    const service = new OutreachService(db, mail);
    assert.equal((await service.submit(message)).state, status === 202 ? 'accepted' : 'delivery-unknown');
    assert.equal((await approval.message(message.id)).provider_message_id, null);
    assert.equal(sends, 1);
    const parse = signedReplies(db), customer = 'customer@test.invalid';
    const early = routeReply(replyForm(customer, `<${createId()}@customer.invalid>`, message.message_id), customer, wires[0]!.reply_to.email);
    async function held() {
      assert.deepEqual(await (await parse(early)).json(), { accepted: true, results: [{ index: 0, outcome: 'pending' }] });
      assert.equal(await db.prepare("SELECT count(*) n FROM signals WHERE type='email.replied'").first('n'), 0);
    }
    if (status === 408) await held();
    await service.dispatchDue(new Date(Date.now() + 600_000));
    await service.reconcile(new Date(Date.now() + 600_000));
    assert.equal(sends, 1);
    assert.equal(lookups, status === 202 ? 0 : 1);
    assert.equal((await approval.message(message.id)).state, 'accepted');
    // The signed durable delivery key, not a fabricated provider ID, establishes delivery.
    const secret = 'test-relay-secret-'.repeat(3), timestamp = String(Math.floor(Date.now() / 1000));
    if(status===408){
      const wrong=JSON.stringify([{sg_event_id:createId(),event:'delivered',timestamp:Number(timestamp),email:'customer@test.invalid',sg_message_id:'actual-delivery-receipt',rer_product:'orbit',rer_delivery_id:message.idempotency_key}]);
      const response=await createMailEventRoutes(db,{relaySecret:secret}).request('https://orbit.test/relay',{method:'POST',headers:{'x-rer-mail-timestamp':timestamp,'x-rer-mail-signature':await signRelayBody(secret,timestamp,wrong)},body:wrong});
      assert.deepEqual(await response.json(),{accepted:true,results:[{index:0,outcome:'conflict'}]});
      assert.equal((await approval.message(message.id)).state,'accepted');
    }
    const body = JSON.stringify([{ sg_event_id: createId(), event: 'delivered', timestamp: Number(timestamp), email: 'customer@test.invalid', sg_message_id: status===408?'provider-verified-receipt':'actual-delivery-receipt', rer_product: 'orbit', rer_delivery_id: message.idempotency_key }]);
    const signature = await signRelayBody(secret, timestamp, body);
    const app = createMailEventRoutes(db, { relaySecret: secret });
    const post = () => app.request('https://orbit.test/relay', { method: 'POST', headers: { 'x-rer-mail-timestamp': timestamp, 'x-rer-mail-signature': signature }, body });
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
    assert.equal((await approval.message(message.id)).state, 'delivered');
    assert.equal(sends, 1);
    // Orbit retained the exact wire Reply-To when the claim crossed the send boundary, including the uncertain 408.
    const routes = async (id: string) => (await db.prepare('SELECT reply_to,message_id FROM outbound_return_routes WHERE outbound_id=? ORDER BY recorded_at,reply_to').bind(id).all()).results;
    assert.equal(wires[0]!.reply_to.email, 'reply@test.invalid');
    assert.deepEqual(await routes(message.id), [{ reply_to: wires[0]!.reply_to.email, message_id: wires[0]!.headers['Message-ID'] }]);
    await assert.rejects(db.prepare('UPDATE outbound_return_routes SET reply_to=? WHERE outbound_id=?').bind('other@test.invalid', message.id).run(), /immutable/);
    if (status === 408) await held(); // Identical early evidence stays held after reconciliation.
    const answer = async (destination: string, references: string, outcome: string) => {
      const response = await parse(routeReply(replyForm(customer, `<${createId()}@customer.invalid>`, references), customer, destination));
      assert.deepEqual(await response.json(), { accepted: true, results: [{ index: 0, outcome }] });
    };
    const humanReplies = () => db.prepare("SELECT count(*) n FROM signals WHERE source_id='sendgrid-replies' AND type='email.replied'").first<number>('n');
    // The From mailbox is not the return route; a matching recipient and thread cannot substitute for it.
    await answer('owner@test.invalid', message.message_id, 'conflict');
    assert.equal(await humanReplies(), 0);
    await answer('reply@test.invalid', message.message_id, 'applied');
    assert.equal(await humanReplies(), 1);
    if (status === 202) {
      // A definitive 429 sent nothing; the retry submits under a changed Reply-To. Both routes stay retained, so neither attributes.
      // Recipient working hours on a later weekday; the retry stays inside its one-hour window.
      const today = new Date(), noon = [1, 2, 3].map(day => Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + day, 12)).find(at => ![0, 6].includes(new Date(at).getUTCDay()))!;
      context.mock.timers.enable({ apis: ['Date'], now: noon });
      const second = await new OutreachRepository(db).createDraft(opportunity.id, { contactId: contact!.contact_id, subject: 'Retried subject', body: 'Retried body' }, actor);
      const retried = await approval.approve(second.id, 1, actor, { quietHoursConfirmation: (await approval.preview(second.id)).localTime });
      edge = 429;
      assert.equal((await service.submit(retried)).state, 'scheduled');
      context.mock.timers.setTime(noon + 120_000);
      edge = 202;
      await new OutreachService(db, createOutboundMail({ SENDGRID_API_KEY: 'test-key', MAIL_FROM: 'owner@test.invalid', SENDGRID_UNSUBSCRIBE_GROUP_ID: '1', MAIL_REPLY_TO: 'changed@test.invalid' })!).dispatchDue();
      assert.equal((await approval.message(retried.id)).state, 'accepted');
      assert.deepEqual(wires.slice(1).map(wire => [wire.reply_to.email, wire.headers['Message-ID']]), [['reply@test.invalid', retried.message_id], ['changed@test.invalid', retried.message_id]]);
      assert.deepEqual((await routes(retried.id)).map(row => row.reply_to).sort(), ['changed@test.invalid', 'reply@test.invalid']);
      for (const destination of ['changed@test.invalid', 'reply@test.invalid']) await answer(destination, retried.message_id, 'unlinked');
      assert.equal(await humanReplies(), 1);
    }
  } finally { context.mock.timers.reset(); context.mock.restoreAll(); await platform.dispose(); }
}
