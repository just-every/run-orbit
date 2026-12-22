import {retainedReturnRoute,type ReturnWire} from './return-mailbox';
import {routeReply} from './signed-reply';
import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';
import {createApp} from '../../src/core/app/app';
import {operatorFromRequest, requireStepUp} from '../../src/core/features/identity';
import {createMailEventRoutes} from '../../src/core/features/outreach/provider-routes';
import {recordMailDatabase} from '../../src/core/features/outreach/record-mail-storage';
import {OutreachService} from '../../src/core/features/outreach/service';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {createOutboundMail} from '../../src/core/platform/outbound-mail';
import {autonomousPolicy, heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {mailTransportKeys} from './mail-transport-client';
import {submitProspectInquiry} from './prospect-inquiry-fixture';
import {enquiryAnswersProof} from './enquiry-answers-proof';
import {firstEmailYesProof} from './first-email-yes-proof';
import {prospectResearchTouchProof, type ResearchTouchContext} from './prospect-research-touch-proof';
import type {CaptureSecurityProofContext} from './agent-door-capture-security-proof';

export const prospectFixtureSender = {
  MAIL_PROVIDER: 'sendgrid',
  MAIL_FROM: ['seller', 'orbit.example.test'].join('@'),
  MAIL_REPLY_TO: ['reply', 'orbit.example.test'].join('@'),
  SENDGRID_UNSUBSCRIBE_GROUP_ID: '1',
  SENDGRID_API_KEY: 'synthetic-confirmed-mail-edge',
};

export async function prospectFirstContactProof(context: TestContext, {
  bindings, door, cookie, reviewerCookie, ownerId, adopt, businessCall,
}: CaptureSecurityProofContext) {
  const db = bindings.DB, origin = bindings.AUTH_ORIGIN!;
  const sends: Array<ReturnWire & {subject: string; content: Array<{value: string}>}> = [];
  const providerKeys = mailTransportKeys();
  const sendEdge = context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), 'https://api.sendgrid.com/v3/mail/send');
    const wire = JSON.parse(String(init?.body));
    await retainedReturnRoute(db, wire);
    sends.push(wire);
    return new Response(null, {status: 202, headers: {'x-message-id': 'synthetic-inquiry-receipt'}});
  });
  try {
    const mail = createOutboundMail({...bindings, ...prospectFixtureSender})!;
    const app = createApp({
      database: db, assets: bindings.ASSETS, outboundMail: mail,
      authenticate: request => operatorFromRequest(request, bindings),
      stepUp: (request, action, returnTo) => requireStepUp(request, bindings, action, returnTo),
      formAbuse: {secret: bindings.SESSION_SECRET!}, sourceSecurity: createSourceSecurity(bindings), captureOrigin: origin,
    });
    const {contactId, opportunityId, signalId, recipient} = await submitProspectInquiry(app, db, origin, cookie, ownerId, ms => context.mock.timers.tick(ms));
    assert.ok(contactId && opportunityId && signalId);
    const actor = {sub: 'synthetic-inquiry-agent', name: 'Inquiry agent'};
    let rpc = 6300;
    const scopes = 'outreach:send drafts:read drafts:write prospects:read prospects:write';
    const call = (name: string, args: Record<string, unknown>, scope = scopes) =>
      businessCall(name, args, {act: actor, scope}, 'tools/call', ++rpc);
    const native = async (path: string, body?: object, status = 200) => {
      const response = await app.request(origin + '/api/v1' + path, {
        method: body ? 'POST' : 'GET', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'},
        ...(body ? {body: JSON.stringify(body)} : {}),
      });
      assert.equal(response.status, status, path + ' ' + await response.clone().text());
      return response.json() as Promise<any>;
    };
    const done = (answer: Awaited<ReturnType<typeof businessCall>>) => {
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.result?.isError, false, JSON.stringify(answer.body));
      return answer.body.result.structuredContent;
    };

    await adopt(autonomousPolicy());
    const sourceOpportunity = (await native('/records/opportunity/' + opportunityId)).record;
    const companyId = sourceOpportunity.company_id;
    assert.ok(companyId);
    const shortlist = done(await call('orbit.prospects.select', {
      companyId, contactId, opportunityId, expectedRevision: 0, idempotency_key: 'synthetic-inquiry-owned-selection',
    }));
    const cited = done(await call('orbit.prospects.record_claim', {
      companyId, expectedRevision: shortlist.revision, dimension: 'email_eligibility', value: 'supports',
      source: {kind: 'signal', id: signalId, link: 'contact', basis: 'observed'},
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      idempotency_key: 'synthetic-inquiry-recorded-basis',
    }));
    assert.ok(cited.claimId);
    const selected = done(await call('orbit.prospects.list', {})).items.find((item: any) => item.company.id === companyId);
    assert.equal(selected.contact.id, contactId);
    assert.equal(selected.opportunity.id, opportunityId);
    const subject = 'About your sales reporting enquiry', body = 'Here are the reporting options you asked to discuss.';
    const draft = done(await call('orbit.drafts.create', {
      kind: 'opportunity', id: opportunityId, contact_id: contactId, subject, body,
      idempotency_key: 'synthetic-enquiry-draft',
    }));
    const savedDraft = done(await call('orbit.drafts.read',{id:draft.id})).draft;
    const exact = {id: draft.id, revision: savedDraft.revision, evidence_id: signalId, idempotency_key: 'synthetic-enquiry-send'};
    const refusal = await call('orbit.prospects.contact', {...exact, evidence_id: 'another-enquiry', idempotency_key: 'synthetic-no-source'});
    assert.equal(refusal.body.result?.isError, true, JSON.stringify(refusal.body));
    assert.equal((await call('orbit.prospects.contact', exact, 'drafts:read drafts:write')).status, 403);

    await adopt(autonomousPolicy(),true);
    const paused = await call('orbit.prospects.contact',{...exact,idempotency_key:'synthetic-enquiry-paused'});
    assert.equal(paused.body.result?._meta?.['com.runeditrun/error']?.code,'agents_paused',JSON.stringify(paused.body));
    assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_outbound_messages WHERE draft_id=?').bind(draft.id).first('n'),0);
    assert.equal(sends.length,0);

    const monthly = heldPolicy();
    monthly.rules = [{...monthly.rules[0]!, wait: 'P30D'}, ...monthly.rules.slice(1)] as typeof monthly.rules;
    await adopt(monthly);
    const held = await call('orbit.prospects.contact', exact);
    const id = held.body.result?._meta?.['com.runeditrun/approval']?.id;
    assert.ok(id, JSON.stringify(held.body));
    assert.equal(sends.length, 0);
    const path = origin + '/agents/api/approvals/' + id;
    const reviewResponse = await door.handle(new Request(path, {headers: {Cookie: cookie}}));
    const review = (await reviewResponse!.json() as any).approval;
    assert.ok(review.summary_sha256);
    // The person says yes after the asking key has gone and the policy was issued again, then says it twice more.
    context.mock.timers.tick(6 * 60_000);
    await adopt(monthly);
    const approve = () => door.handle(new Request(path + '/approve', {
      method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'},
      body: JSON.stringify({revision: review.revision, summary_sha256: review.summary_sha256}),
    }));
    // Two at the same moment: one takes it, and the other sees the outcome or is told it lost.
    const together = await Promise.all([approve(), approve()]);
    assert.ok(together.some(answer => answer!.status === 200));
    for (const answer of together) if (answer!.status !== 200)
      assert.deepEqual([answer!.status, (await answer!.json() as any).code], [409, 'approval_conflict']);
    const again = await approve();
    assert.equal(again!.status, 200, await again!.clone().text());
    const sent = done(await call('orbit.prospects.contact', exact));
    const deliveredResource = await businessCall('', {uri:`orbit://outreach/${sent.id}`}, {act:actor,scope:'drafts:read'}, 'resources/read', ++rpc);
    assert.equal(deliveredResource.status,200);
    const contents = deliveredResource.body.result?.contents;
    assert.ok(Array.isArray(contents) && contents.length === 1);
    assert.equal(JSON.parse(contents[0].text).state,'accepted');
    assert.equal(sent.state, 'accepted');
    assert.equal(sends.length, 1);
    assert.equal(sends[0]!.subject, subject);
    assert.equal(sends[0]!.content[0]!.value, body);

    const opportunity = (await native('/records/opportunity/' + opportunityId)).record;
    const competing = await native('/records/opportunity', {
      title: 'Competing synthetic follow-up', stage_id: opportunity.stage_id, owner_id: ownerId,
      value_cents: 0, contact_ids: [contactId], primary_contact_id: contactId,
    }, 201);
    const scheduledDate = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const scheduled: string[] = [];
    for (const target of [opportunityId, competing.id]) {
      const next = await native('/workbench/records/opportunity/' + target + '/drafts', {
        contactId, subject: 'Scheduled follow-up', body: 'This should stop when the person replies.',
      }, 201);
      const preview = await native('/workbench/drafts/' + next.id + '/approval-preview?scheduledAt=' + encodeURIComponent(scheduledDate));
      const result = await native('/workbench/drafts/' + next.id + '/approve', {
        revision: 1, scheduledAt: scheduledDate, scheduledAtConfirmation: preview.scheduledAt ?? scheduledDate,
        quietHoursConfirmation: preview.localTime,
      });
      const id = result.id ?? result.message?.id;
      assert.equal(typeof id,'string');
      scheduled.push(id);
    }

    for (const id of scheduled) assert.equal(await db.prepare('SELECT state FROM record_mail_outbound_messages WHERE id=?').bind(id).first('state'),'scheduled');

    const message = await db.prepare('SELECT message_id FROM record_mail_outbound_messages WHERE id=?').bind(sent.id).first<string>('message_id');
    assert.ok(message);
    context.mock.timers.tick(1000);
    const form = routeReply(new FormData(), recipient, sends.at(-1)!.reply_to.email);
    assert.equal(message, sends.at(-1)!.headers['Message-ID']);
    form.set('from', recipient);
    form.set('subject', 'Re: ' + subject);
    form.set('text', 'Thank you. I received the reporting options.');
    form.set('headers', [`Message-ID: <${['reply-for-prospect', 'example.invalid'].join('@')}>`, `Date: ${new Date().toUTCString()}`,
      `In-Reply-To: ${message}`, `References: ${message}`].join('\r\n'));
    const reply = new Request(origin + '/reply', {method: 'POST', body: form});
    const raw = new Uint8Array(await reply.arrayBuffer());
    const headers = await providerKeys.headers('reply', raw, '192.0.2.29');
    const edge = createMailEventRoutes(db, {parseKey: providerKeys.bindings.SENDGRID_PARSE_PUBLIC_KEY});
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = await edge.request(origin + '/reply', {
        method: 'POST', headers: {...headers, 'Content-Type': reply.headers.get('content-type')!}, body: raw,
      });
      assert.equal(answer.status, 200, await answer.clone().text());
      assert.deepEqual(await answer.json(), {accepted:true, results:[{index:0, outcome:attempt ? 'duplicate-of-applied' : 'applied'}]});
    }
    assert.equal(await db.prepare("SELECT count(*) FROM signals WHERE source_id='sendgrid-replies' AND type='email.replied' AND json_extract(payload_json,'$.email')=?").bind(recipient).first<number>('count(*)'), 1);
    assert.equal(await db.prepare("SELECT count(*) FROM record_mail_outbound_messages WHERE contact_id=? AND state='cancelled'").bind(contactId).first<number>('count(*)'), scheduled.length);
    await new OutreachService(recordMailDatabase(db), mail).dispatchDue(new Date(Date.now() + 8 * 86_400_000));
    assert.deepEqual(done(await call('orbit.prospects.contact', exact)), sent);
    assert.equal(sends.length, 1);

    // The only remaining action is the customer's explicitly requested live voice call.
    const callbackNumber = '+12025550131';
    const callback = await submitProspectInquiry(app,db,origin,cookie,ownerId,ms=>context.mock.timers.tick(ms),callbackNumber);
    await adopt(autonomousPolicy());
    const phoneInquiryDraft = done(await call('orbit.drafts.create', {
      kind: 'opportunity', id: callback.opportunityId, contact_id: callback.contactId, subject, body,
      idempotency_key: 'synthetic-phone-enquiry-draft',
    }));
    const phoneRevision = done(await call('orbit.drafts.read',{id:phoneInquiryDraft.id})).draft.revision;
    const wrongChannel = await call('orbit.prospects.contact',{
      id:phoneInquiryDraft.id,revision:phoneRevision,evidence_id:callback.signalId,
      idempotency_key:'synthetic-phone-enquiry-refuses-email',
    });
    assert.equal(wrongChannel.body.result?.isError,true,JSON.stringify(wrongChannel.body));
    assert.equal(sends.length,1);
    const callbackArgs = {
      opportunity_id: callback.opportunityId, handoff_id: 'requested-callback', contact_id: callback.contactId,
      evidence_id: callback.signalId, destination: callbackNumber,
      opener: 'I’m following up on the reporting options you asked about.',
      idempotency_key: 'synthetic-requested-callback',
    };
    const missingRoute = await call('orbit.prospects.prepare_callback',callbackArgs);
    assert.equal(missingRoute.body.result?.isError,true);
    const calling = await app.request(origin+'/api/v1/calls/settings',{
      method:'PUT',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({accountSid:'AC'+'1'.repeat(32),token:'synthetic-call-edge-only',from:'+12025550132',operatorPhone:'+12025550133'}),
    });
    assert.equal(calling.status,200,await calling.clone().text());
    const prepared = done(await call('orbit.prospects.prepare_callback',{...callbackArgs,idempotency_key:'synthetic-requested-callback-ready'}));
    assert.equal(prepared.state,'reserved');
    const page = await app.request(origin+prepared.url,{headers:{Cookie:cookie,Accept:'text/html'}});
    const html = await page.text();
    assert.equal(page.status,200,html);
    assert.match(html,/owner must take the live conversation/);
    assert.ok(html.includes(callbackNumber) && html.includes(callbackArgs.opener));
    const unassigned = await app.request(origin+prepared.url,{headers:{Cookie:reviewerCookie,Accept:'text/html'}});
    assert.ok(unassigned.status>=400);
    assert.equal(await db.prepare('SELECT count(*) n FROM call_dial_attempts WHERE contact_id=?').bind(callback.contactId).first('n'),0);
    const report = await app.request(origin+prepared.url,{
      method:'POST',headers:{Cookie:cookie,Origin:origin,Accept:'text/html','Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({revision:prepared.revision,outcome:'unsent'}),
    });
    assert.equal(report.status,200,await report.clone().text());
    const observed = done(await call('orbit.prospects.callback_status',{
      opportunity_id:callback.opportunityId,handoff_id:callbackArgs.handoff_id,
    }));
    assert.equal(observed.report.kind,'operator_report');
    assert.equal(observed.report.reportedBy,ownerId);
    assert.equal(observed.report.outcome,'unsent');
    assert.equal(observed.providerEvidence,null);

    context.mock.timers.tick(1);
    await native('/workbench/opportunities/'+callback.opportunityId+'/events',{
      type:'meeting.booked',subject:'Synthetic booked follow-up',
      occurredAt:new Date().toISOString(),eventId:'synthetic-callback-meeting',contactId:callback.contactId,
    },201);
    const ended = await call('orbit.prospects.prepare_callback',{
      ...callbackArgs,handoff_id:'new-id-same-callback',idempotency_key:'synthetic-ended-callback',
    });
    assert.equal(ended.body.result?._meta?.['com.runeditrun/error']?.code,'resource_unavailable',JSON.stringify(ended.body));
    assert.equal(await db.prepare("SELECT id FROM handoff_tasks WHERE id='new-id-same-callback'").first(),null);
    assert.equal(sends.length, 1);

    const touches: ResearchTouchContext = {tick: ms => context.mock.timers.setTime(Date.now() + ms), bindings, door, cookie, ownerId, adopt, call, native, done, sends, providerKeys,
      read: (name, args, scope) => businessCall(name, args, {act: actor, scope}, name ? 'tools/call' : 'resources/read', ++rpc)};
    await prospectResearchTouchProof(touches);
    await firstEmailYesProof(touches);
    await enquiryAnswersProof({app, tick: ms => context.mock.timers.tick(ms), bindings, cookie, adopt, call, done, sends});
  } finally {
    sendEdge.mock.restore();
  }
}
