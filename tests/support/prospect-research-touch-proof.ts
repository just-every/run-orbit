import type {ReturnWire} from './return-mailbox';
import {routeReply} from './signed-reply';
import assert from 'node:assert/strict';
import {createMailEventRoutes} from '../../src/core/features/outreach/provider-routes';
import {autonomousPolicy, heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import type {CaptureSecurityProofContext} from './agent-door-capture-security-proof';
import type {mailTransportKeys} from './mail-transport-client';
import {approve} from './approve-request';
import {prospectLeadSupplyProof} from './prospect-lead-supply-proof';

type Answer = {status: number; body: any};
export interface ResearchTouchContext extends Pick<CaptureSecurityProofContext, 'bindings' | 'door' | 'cookie' | 'ownerId' | 'adopt'> {
  tick: (ms: number) => void;
  call: (name: string, args: Record<string, unknown>, scope?: string) => Promise<Answer>;
  read: (name: string, args: Record<string, unknown>, scope: string) => Promise<Answer>;
  native: (path: string, body?: object, status?: number) => Promise<any>;
  done: (answer: Answer) => any;
  sends: Array<ReturnWire & {subject: string}>;
  providerKeys: ReturnType<typeof mailTransportKeys>;
}

const day = 86_400_000;
const code = (answer: Answer) => answer.body.result?._meta?.['com.runeditrun/error'];

/** PROSPECT-001–006: an outbound first touch from the seller's own research on
 * existing CRM records, with no enquiry from the person, reconciled into the
 * same opportunity when they reply. */
export async function prospectResearchTouchProof({tick, bindings, door, cookie, ownerId, adopt, call, read, native, done, sends, providerKeys}: ResearchTouchContext) {
  const db = bindings.DB, origin = bindings.AUTH_ORIGIN!;
  const sentBefore = sends.length;
  const company = await native('/records/company', {name: 'Northwind Field Analytics', primary_domain: 'northwind-field.example.test'}, 201);
  const recipient = ['dana.ops', 'northwind-field.example.test'].join('@');
  const contact = await native('/records/contact', {name: 'Dana Okafor', email: recipient, job_title: 'Head of Revenue Operations', company_id: company.id}, 201);
  const colleague = await native('/records/contact', {name: 'Lee Park', email: ['lee.park', 'northwind-field.example.test'].join('@'), company_id: company.id}, 201);
  const stage = (await db.prepare('SELECT id FROM pipeline_stages ORDER BY position LIMIT 1').first<string>('id'))!;
  const opportunity = await native('/records/opportunity', {
    title: 'Northwind field reporting', stage_id: stage, owner_id: ownerId, value_cents: 0, company_id: company.id,
    contact_ids: [contact.id, colleague.id], primary_contact_id: contact.id,
  }, 201);

  await adopt(autonomousPolicy());
  let revision = done(await call('orbit.prospects.select', {
    companyId: company.id, contactId: contact.id, opportunityId: opportunity.id, expectedRevision: 0, idempotency_key: 'research-select',
  })).revision;
  const observedAt = new Date(Date.now() - 2 * day).toISOString(), expiresAt = new Date(Date.now() + 30 * day).toISOString();
  const claim = async (dimension: string, value: string, url: string, key: string, basis = 'observed') => {
    const saved = done(await call('orbit.prospects.record_claim', {
      companyId: company.id, expectedRevision: revision, dimension, value, expiresAt,
      source: {kind: 'external', url, version: 'fetched ' + observedAt.slice(0, 10), observedAt, basis}, idempotency_key: key,
    }));
    revision = saved.revision;
    return saved.claimId as string;
  };
  let eligible = await claim('email_eligibility', 'supports', 'https://northwind-field.example.test/team/revenue', 'research-eligible');
  // Two dated role sources disagree. The case keeps both rather than choosing.
  await claim('role', 'Head of Revenue Operations', 'https://northwind-field.example.test/team', 'research-role');
  await claim('role', 'VP Sales Operations', 'https://news.example.test/northwind-hires', 'research-role-press', 'inferred');
  const subject = 'Field reporting for Northwind', body = 'Saw the new field team. Would a short look at route-level reporting help?';
  const draft = done(await call('orbit.drafts.create', {
    kind: 'opportunity', id: opportunity.id, contact_id: contact.id, subject, body, idempotency_key: 'research-draft',
  }));
  const draftRevision = done(await call('orbit.drafts.read', {id: draft.id})).draft.revision;
  const touch = (evidence: string, key: string) => call('orbit.prospects.contact', {id: draft.id, revision: draftRevision, evidence_id: evidence, idempotency_key: key});

  // Fit is missing, then contested: no touch goes until research is current.
  const noFit = await touch(eligible, 'research-touch-no-fit');
  assert.match(code(noFit)?.message ?? JSON.stringify(noFit.body), /fit/, JSON.stringify(noFit.body));
  await claim('fit', 'fit', 'https://northwind-field.example.test/careers/field-ops', 'research-fit');
  const concern = await claim('email_eligibility', 'raises_concern', 'https://northwind-field.example.test/privacy', 'research-concern');
  const conflicted = await touch(eligible, 'research-touch-conflict');
  assert.match(JSON.stringify(conflicted.body), /conflicts/, JSON.stringify(conflicted.body));
  revision = done(await call('orbit.prospects.withdraw_claim', {companyId: company.id, expectedRevision: revision, claimId: concern, idempotency_key: 'research-withdraw'})).revision;
  const evidence = JSON.parse((await read('', {uri: `orbit://prospects/${company.id}`}, 'prospects:read')).body.result.contents[0].text);
  assert.deepEqual(Object.fromEntries(evidence.evidence.map((row: any) => [row.dimension, row.status])),
    {fit: 'current', role: 'conflict', timing: 'gap', email_eligibility: 'current'});
  assert.equal(sends.length, sentBefore);

  // The company's own scripts already wrote to this person: the agent alone is refused and told why.
  const log = done(await call('orbit.switch_on.load_sends', {name: 'scripts.csv', csv: `to,sent_at\n${recipient},${observedAt}`, idempotency_key: 'research-log'}));
  const repeated = await touch(eligible, 'research-touch-logged');
  assert.equal(code(repeated)?.code, 'already_contacted', JSON.stringify(repeated.body));
  assert.match(repeated.body.result.content[0].text, /own scripts already wrote to/);
  assert.equal(sends.length, sentBefore);
  await db.prepare('DELETE FROM outside_send_logs WHERE id=?').bind(log.id).run();

  // An old tool still sends. Until its sends up to today are loaded, nobody knows whether it wrote yesterday, so the agent's email stays here.
  const dayOf = (ago: number) => new Date(Date.now() - ago * day).toISOString().slice(0, 10), others = `to,sent_at,status\nother@old-tool.example.test,${dayOf(3)}T09:00:00Z,unsubscribed`;
  const running = done(await call('orbit.switch_on.load_sends', {name: 'old-tool.csv', csv: others, sendsUntil: dayOf(-5), idempotency_key: 'research-old-tool'}));
  assert.deepEqual([running.oldTool.outOfDate, running.oldTool.sendsUntil, running.stopped], [true, dayOf(-5), {people: 1, emails: ['other@old-tool.example.test']}]);
  const behind = await touch(eligible, 'research-touch-old-tool');
  assert.equal(code(behind)?.code, 'send_log_out_of_date', JSON.stringify(behind.body));
  assert.match(behind.body.result.content[0].text, /still sends until/);
  assert.ok(done(await call('orbit.start.read', {}, 'records:read')).next.some((step: any) => step.tool === 'orbit.switch_on.load_sends'));
  // Another tool's file, up to now, says nothing about this one. "No reply" is not an answer, a verified address is no outcome, and a stop counts in whichever column it stands.
  const another = done(await call('orbit.switch_on.load_sends', {name: 'newsletter.csv', csv: `Recipient,Email Status,Outcome,Lead Status\nreader@other-tool.example.test,Verified,No reply,Open\nwriter@other-tool.example.test,Verified,Replied,Open\nleaver@other-tool.example.test,Verified,No reply,Unsubscribed`, coveredTo: new Date().toISOString(), idempotency_key: 'research-another-tool'}));
  assert.deepEqual([another.oldTool.outOfDate, another.replied, another.stopped], [true, {people: 1, emails: ['writer@other-tool.example.test']}, {people: 1, emails: ['leaver@other-tool.example.test']}]);
  // Its quiet day says nothing about the old tool either.
  const elsewhere = done(await call('orbit.switch_on.load_sends', {name: 'newsletter-quiet.csv', csv: 'Recipient,Outcome', coveredTo: new Date().toISOString(), idempotency_key: 'research-another-quiet'}));
  assert.equal(elsewhere.oldTool.outOfDate, true);
  // A quiet day is loaded too, and then the next refusal is about the person again.
  const quiet = done(await call('orbit.switch_on.load_sends', {name: 'quiet.csv', csv: 'to,sent_at,status', coveredTo: new Date().toISOString(), idempotency_key: 'research-quiet'}));
  assert.deepEqual([quiet.sends, quiet.oldTool.outOfDate], [0, false]);
  assert.ok(!done(await call('orbit.start.read', {}, 'records:read')).next.some((step: any) => step.tool === 'orbit.switch_on.load_sends'));
  assert.equal(sends.length, sentBefore);
  await db.prepare('DELETE FROM outside_send_logs').run();

  // Prepared under the company's held policy, then the identity changes.
  await adopt(heldPolicy());
  const held = await touch(eligible, 'research-touch-stale');
  const staleApproval = held.body.result?._meta?.['com.runeditrun/approval']?.id;
  assert.ok(staleApproval, JSON.stringify(held.body));
  revision = done(await call('orbit.prospects.select', {
    companyId: company.id, contactId: colleague.id, opportunityId: opportunity.id, expectedRevision: revision, idempotency_key: 'research-reselect',
  })).revision;
  await approve(door, origin, cookie, staleApproval);
  const stale = await touch(eligible, 'research-touch-stale');
  assert.equal(stale.body.result?.isError, true, JSON.stringify(stale.body));
  assert.equal(sends.length, sentBefore);
  assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_outbound_messages WHERE draft_id=?').bind(draft.id).first('n'), 0);

  // Fresh research on the right person enters the native send flow exactly once.
  revision = done(await call('orbit.prospects.select', {
    companyId: company.id, contactId: contact.id, opportunityId: opportunity.id, expectedRevision: revision, idempotency_key: 'research-reselect-back',
  })).revision;
  eligible = await claim('email_eligibility', 'supports', 'https://northwind-field.example.test/team/revenue-ops', 'research-eligible-again');
  const pending = await touch(eligible, 'research-touch');
  const approval = pending.body.result?._meta?.['com.runeditrun/approval']?.id;
  assert.ok(approval, JSON.stringify(pending.body));
  const reviewed = JSON.stringify(await approve(door, origin, cookie, approval));
  // The person approving sees each cited, dated source behind the touch.
  assert.ok(reviewed.includes('/team/revenue-ops') && reviewed.includes('/careers/field-ops'), reviewed);
  const sent = done(await touch(eligible, 'research-touch'));
  assert.equal(sent.state, 'accepted', JSON.stringify(sent));
  assert.equal(sends.length, sentBefore + 1);
  assert.equal(sends.at(-1)!.subject, subject);
  assert.equal(sends.at(-1)!.personalizations?.[0]?.to[0]?.email, recipient);
  assert.deepEqual(done(await touch(eligible, 'research-touch')), sent);
  assert.equal(sends.length, sentBefore + 1);

  // A second deal cannot start a competing first touch on the same person.
  await adopt(autonomousPolicy());
  const rival = await native('/records/opportunity', {
    title: 'Northwind second desk', stage_id: stage, owner_id: ownerId, value_cents: 0, company_id: company.id,
    contact_ids: [contact.id], primary_contact_id: contact.id,
  }, 201);
  revision = done(await call('orbit.prospects.select', {
    companyId: company.id, contactId: contact.id, opportunityId: rival.id, expectedRevision: revision, idempotency_key: 'research-rival',
  })).revision;
  const rivalDraft = done(await call('orbit.drafts.create', {
    kind: 'opportunity', id: rival.id, contact_id: contact.id, subject: 'Another angle', body: 'A second first touch.', idempotency_key: 'research-rival-draft',
  }));
  const competing = await call('orbit.prospects.contact', {
    id: rivalDraft.id, revision: done(await call('orbit.drafts.read', {id: rivalDraft.id})).draft.revision,
    evidence_id: eligible, idempotency_key: 'research-rival-touch',
  });
  assert.equal(code(competing)?.code, 'resource_unavailable', JSON.stringify(competing.body));
  assert.equal(sends.length, sentBefore + 1);

  // A due follow-up is queued; the person's reply lands on the same deal and stops it.
  const followAt = new Date(Date.now() + 5 * day).toISOString();
  const next = await native('/workbench/records/opportunity/' + opportunity.id + '/drafts', {contactId: contact.id, subject: 'Following up', body: 'Checking in.'}, 201);
  const preview = await native('/workbench/drafts/' + next.id + '/approval-preview?scheduledAt=' + encodeURIComponent(followAt));
  const scheduled = await native('/workbench/drafts/' + next.id + '/approve', {
    revision: 1, scheduledAt: followAt, scheduledAtConfirmation: preview.scheduledAt ?? followAt, quietHoursConfirmation: preview.localTime,
  });
  const followUp = scheduled.id ?? scheduled.message?.id;
  const message = await db.prepare('SELECT message_id FROM record_mail_outbound_messages WHERE id=?').bind(sent.id).first<string>('message_id');
  assert.ok(message);
  tick(1000);
  const form = routeReply(new FormData(), recipient, sends.at(-1)!.reply_to.email);
  assert.equal(message, sends.at(-1)!.headers['Message-ID']);
  form.set('from', recipient);
  form.set('subject', 'Re: ' + subject);
  form.set('text', 'Yes, send times for next week.');
  form.set('headers', [`Message-ID: <${['northwind-reply', 'example.invalid'].join('@')}>`, `Date: ${new Date().toUTCString()}`,
    `In-Reply-To: ${message}`, `References: ${message}`].join('\r\n'));
  const reply = new Request(origin + '/reply', {method: 'POST', body: form});
  const raw = new Uint8Array(await reply.arrayBuffer());
  const headers = await providerKeys.headers('reply', raw, '192.0.2.31');
  const edge = createMailEventRoutes(db, {parseKey: providerKeys.bindings.SENDGRID_PARSE_PUBLIC_KEY});
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await edge.request(origin + '/reply', {method: 'POST', headers: {...headers, 'Content-Type': reply.headers.get('content-type')!}, body: raw});
    assert.equal(answer.status, 200, await answer.clone().text());
    assert.deepEqual(await answer.json(), {accepted:true, results:[{index:0, outcome:attempt ? 'duplicate-of-applied' : 'applied'}]});
  }
  assert.equal(await db.prepare('SELECT state FROM record_mail_outbound_messages WHERE id=?').bind(followUp).first('state'), 'cancelled');
  const signals = done(await read('orbit.signals.list', {opportunity_id: opportunity.id}, 'signals:read')).signals;
  assert.equal(signals.filter((row: any) => row.type === 'email.replied').length, 1);
  const deal = done(await read('orbit.records.read', {kind: 'opportunity', id: opportunity.id}, 'records:read')).fields;
  assert.equal(deal.queue_state, 'now');
  assert.equal(deal.queue_reason, 'Customer reply');
  const after = await call('orbit.prospects.contact', {id: draft.id, revision: draftRevision, evidence_id: eligible, idempotency_key: 'research-touch-after-reply'});
  assert.equal(after.body.result?.isError, true);
  assert.equal(sends.length, sentBefore + 1);
  console.log(JSON.stringify({proof: 'PROSPECT-003.researched-first-touch', opportunity: opportunity.id, message: sent.id,
    refusals: ['no-fit', 'conflict', 'stale-identity', 'competing-deal', 'after-reply'], sends: sends.length - sentBefore,
    reply: 'email.replied on the same opportunity', nextAction: deal.queue_reason}));
  await prospectLeadSupplyProof({tick, bindings, door, cookie, ownerId, adopt, call, read, native, done, sends, providerKeys});
}
