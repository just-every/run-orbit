import {workflowJourney} from '../support/workflow-journey';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureFixture, fixtureMailbox, eml } from '../support/capture-fixture';
import {createApp} from '../support/app';
import {createOutboundMail} from '../../src/core/platform/outbound-mail';
import {OutreachService} from '../../src/core/features/outreach/service';
import {recordMailDatabase} from '../../src/core/features/outreach/record-mail-storage';

interface Proposal { revision?: string; id: string; kind: string; record_id: string; field: string | null; current_value: string | null; proposed_value: string | null; details: { evidence: { sender: string; date: string; subject: string; quote: string[] } } }
const rfc = (minutes: number) => new Date(Date.now() - minutes * 60000).toUTCString().replace('GMT', '+0000');

test('CAPTURE-004 CAPTURE-005 OUT-027 captured evidence uses reviewed changes, guarded workflows and exact timeline replies', async context => {
  const f = await captureFixture();
  try {
    const mail = fixtureMailbox(f);
    const direct = eml({ From: '"Ana Ruiz-Lopez" <ana@acme.example>', To: 'seller@orbit.test', Cc: 'Dan Ito <dan@acme.example>', Subject: 'Budget', Date: rfc(12), 'Message-ID': '<direct-1@acme.example>' }, 'We have budget for Q1.\nMobile: +44 20 7946 0000\n\n--\nAna');
    const lookalike = eml({ From: '"Ana Ruiz" <ana.ruiz@freemail.example>', To: 'seller@orbit.test', Subject: 'Hello', Date: rfc(11), 'Message-ID': '<lookalike-1@freemail.example>' }, 'Same name, different person.');
    const files = [{ name: 'direct.eml', text: direct }, { name: 'forward.eml', text: mail.forward }, { name: 'invite.ics', text: mail.invite }, { name: 'lookalike.eml', text: lookalike }];
    // The stop a reply or booking makes at once (OUT-007) records its own cancellation entry; everything else waits for review.
    const snapshot = async () => Object.fromEntries(await Promise.all(['contacts', 'companies', 'signal_links', 'timeline_entry_records', 'opportunity_contacts'].map(async table => [table, (await f.db.prepare(`SELECT * FROM ${table}${table === 'timeline_entry_records' ? " WHERE timeline_entry_id NOT LIKE 'schedule-stop:%'" : ''} ORDER BY 1,2`).all()).results])));
    const opportunityBefore = await f.db.prepare('SELECT queue_state,queue_reason,next_due_at,stage_id,owner_id,score FROM opportunities WHERE id=?').bind(f.opportunity).first<Record<string, unknown>>();
    const before = await snapshot();
    const { summary } = await (await f.upload(files)).json() as { summary: Record<string, any> };
    assert.equal(summary.captured, 3); assert.deepEqual(summary.skipReasons, { 'No known contact or company domain': 1 }, 'a lookalike name on a free-mail address is not a known participant');
    assert.deepEqual(await snapshot(), before, 'no record, link or timeline entry changes before review');
    const opportunityAfter = await f.db.prepare('SELECT queue_state,queue_reason,next_due_at,stage_id,owner_id,score FROM opportunities WHERE id=?').bind(f.opportunity).first<Record<string, unknown>>();
    assert.deepEqual({ ...opportunityAfter, queue_state: undefined, queue_reason: undefined, next_due_at: undefined }, { ...opportunityBefore, queue_state: undefined, queue_reason: undefined, next_due_at: undefined }, 'stage, owner and score wait for review');
    assert.deepEqual([opportunityAfter!.queue_state, opportunityAfter!.queue_reason], ['now', 'Customer reply'], 'only the stopped scheduled send returned it to NOW (OUT-009)');

    const list = async (query = '') => ((await (await f.request(`/api/v1/capture/proposals${query}`)).json()) as { proposals: Proposal[] }).proposals;
    const proposals = await list();
    const of = (kind: string, field?: string) => proposals.filter(p => p.kind === kind && (field === undefined || p.field === field));
    assert.deepEqual(proposals.map(p => p.kind).sort(), ['create_contact', 'create_contact', 'link_signal', 'link_signal', 'link_signal', 'next_action', 'set_field', 'set_field'].sort());
    assert.ok(proposals.every(p => p.details.evidence.date && p.details.evidence.quote.length), 'every proposal carries its evidence');
    const name = of('set_field', 'name')[0]!, phone = of('set_field', 'phone')[0]!;
    assert.deepEqual([name.current_value, name.proposed_value], ['Ana Ruiz', 'Ana Ruiz-Lopez'], 'old and new side by side');
    assert.deepEqual([phone.current_value, phone.proposed_value], [null, '+44 20 7946 0000']);
    assert.match(phone.details.evidence.quote.join('\n') + '\n' + JSON.stringify(phone), /Mobile: \+44 20 7946 0000/);
    assert.ok(!proposals.some(p => JSON.stringify(p).includes('ana.ruiz@freemail.example')), 'a guessed identity is never proposed');
    assert.equal((await list(`?recordType=company&recordId=${f.company}`)).length, proposals.length, 'the account shows every proposal for its people');

    // Accept a link: the evidence appears once, attributed to the person and to the capture source.
    const nextAction = of('next_action')[0]!;
    const acceptNext = (proposal: Proposal) => f.request(`/api/v1/capture/proposals/${proposal.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: proposal.revision }) });
    const freshNext = async (id: string) => (await list()).find(proposal => proposal.id === id)!;
    const queue = async () => (await (await f.request(`/api/v1/opportunities/${f.opportunity}`)).json() as any).opportunity;
    const meeting = proposals.find(p => p.kind === 'link_signal' && p.details.evidence.subject === 'Acme rollout review')!;
    assert.equal((await f.request(`/api/v1/capture/proposals/${meeting.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
    assert.equal((await f.request(`/api/v1/capture/proposals/${meeting.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 409);
    const entries = (await f.db.prepare("SELECT t.id,t.actor_type,t.actor_id,t.source,t.payload_json FROM timeline_entries t JOIN timeline_entry_records r ON r.timeline_entry_id=t.id WHERE r.record_type='company' AND r.record_id=? AND t.kind='signal.recorded'").bind(f.company).all<{ id: string; actor_type: string; actor_id: string; source: string; payload_json: string }>()).results;
    assert.equal(entries.length, 1);
    assert.deepEqual([entries[0]!.actor_type, entries[0]!.actor_id, entries[0]!.source], ['operator', f.operator, 'capture-files']);
    assert.equal(JSON.parse(entries[0]!.payload_json).proposalId, meeting.id);
    const detail = await (await f.request(`/api/v1/records/company/${f.company}`)).json() as { timeline: { kind: string }[] };
    assert.equal(detail.timeline.filter(entry => entry.kind === 'signal.recorded').length, 1, 'the account timeline shows it once');

    // Linking changes its own companion's review basis. An old screen refuses, and a reload permits the newly reviewed queue.
    assert.equal((await acceptNext(nextAction)).status, 409);
    const refreshed = await freshNext(nextAction.id);
    assert.notEqual(refreshed.revision, nextAction.revision);
    assert.equal((await acceptNext(refreshed)).status, 200);
    const proposedQueue = JSON.parse(refreshed.proposed_value!);
    assert.equal((await queue()).queueState, proposedQueue.state);
    assert.equal((await acceptNext(refreshed)).status, 409, 'a reviewed proposal applies only once');

    // A later unthreaded reply has the same link-then-next-action path.
    const reply = eml({ From: 'Ana Ruiz <ana@acme.example>', To: 'seller@orbit.test', Subject: 'New reply', Date: rfc(25), 'Message-ID': '<companion-reply@acme.example>' }, 'Please call me tomorrow.');
    await f.upload([{ name: 'reply.eml', text: reply }]);
    const replyProposals = (await list()).filter(proposal => proposal.details.evidence.subject === 'New reply');
    const replyLink = replyProposals.find(proposal => proposal.kind === 'link_signal')!, replyNext = replyProposals.find(proposal => proposal.kind === 'next_action')!;
    assert.equal((await f.request(`/api/v1/capture/proposals/${replyLink.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
    const reviewedReply = await freshNext(replyNext.id);
    // A due-date change is genuinely stale even when the state and reason stay the same.
    const dueAt = new Date(Date.now() + 86400000).toISOString();
    await f.db.prepare('UPDATE opportunities SET next_due_at=? WHERE id=?').bind(dueAt, f.opportunity).run();
    assert.equal((await acceptNext(reviewedReply)).status, 409);
    assert.equal(await f.db.prepare('SELECT next_due_at FROM opportunities WHERE id=?').bind(f.opportunity).first('next_due_at'), dueAt);
    // Another reply can be linked more recently than the specific reply the seller then accepts.
    const budget = of('link_signal').find(proposal => proposal.details.evidence.subject === 'Budget')!;
    assert.equal((await f.request(`/api/v1/capture/proposals/${budget.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
    assert.equal((await acceptNext(await freshNext(replyNext.id))).status, 200);
    const replyQueue = await queue();
    assert.equal(replyQueue.queueState, JSON.parse(replyNext.proposed_value!).state);
    const cited = replyQueue.signals.find((signal: { id: string }) => signal.id === replyQueue.nextActionSignalId);
    assert.deepEqual([cited?.subject, cited?.occurredAt], [replyNext.details.evidence.subject, replyNext.details.evidence.date],
      'Why NOW cites the accepted reply even when another reply and a booking have later timestamps');

    // Edit before accepting; refuse a value that changed since review.
    assert.equal((await f.request(`/api/v1/capture/proposals/${name.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'Ana Ruiz López' }) })).status, 200);
    assert.equal(await f.db.prepare('SELECT name FROM contacts WHERE id=?').bind(f.ana).first('name'), 'Ana Ruiz López');
    const ana = await (await f.request(`/api/v1/records/contact/${f.ana}`)).json() as { record: Record<string, unknown> };
    assert.equal((await f.request(`/api/v1/records/contact/${f.ana}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: ana.record.name, email: ana.record.email, company_id: f.company, phone: '+1 000 000 0000' }) })).status, 200);
    assert.equal((await f.request(`/api/v1/capture/proposals/${phone.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 409);
    assert.equal(await f.db.prepare('SELECT phone FROM contacts WHERE id=?').bind(f.ana).first('phone'), '+1 000 000 0000');

    // Create only by exact key, never contactable; decline is remembered for the same evidence.
    const dan = of('create_contact').find(p => p.proposed_value === 'dan@acme.example')!, cara = of('create_contact').find(p => p.proposed_value === 'cara@acme.example')!;
    assert.equal((await f.request(`/api/v1/capture/proposals/${dan.id}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
    assert.deepEqual(await f.db.prepare("SELECT name,company_id,contactability FROM contacts WHERE email='dan@acme.example'").first(), { name: 'Dan Ito', company_id: f.company, contactability: 'do_not_contact' });
    assert.equal((await f.request(`/api/v1/capture/proposals/${cara.id}/decline`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
    await f.upload(files);
    const pending = await list();
    assert.ok(!pending.some(p => p.id === cara.id || p.proposed_value === 'cara@acme.example'), 'the declined proposal does not return');
    assert.equal(await f.db.prepare("SELECT count(*) n FROM capture_proposals WHERE proposed_value='cara@acme.example'").first('n'), 1);
    assert.equal(await f.db.prepare("SELECT count(*) n FROM contacts WHERE email='cara@acme.example'").first('n'), 0);
    assert.ok(await f.db.prepare("SELECT 1 FROM audit_entries WHERE action='capture.declined' AND entity_id=?").bind(cara.id).first());
    await exerciseTimelineReply(f,context.mock);
    await workflowJourney(f);
  } finally { await f.dispose(); }
});

async function exerciseTimelineReply(f:Awaited<ReturnType<typeof captureFixture>>,mock:import('node:test').MockTracker){
 const requests:{subject:string;personalizations:{to:{email:string}[]}[];headers:Record<string,string>}[]=[];
 const fetch=globalThis.fetch;
 const transport=mock.method(globalThis,'fetch',async (url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  if(String(url)!=='https://api.sendgrid.com/v3/mail/send')return fetch(url,init);
  requests.push(JSON.parse(String(init?.body)));
  return new Response(null,{status:202,headers:{'x-message-id':'timeline-reply-receipt'}});
 });
 try{
  const outboundMail=createOutboundMail({
   MAIL_FROM:'orbit@customer-mail.example',MAIL_REPLY_TO:'orbit@customer-mail.example',SENDGRID_UNSUBSCRIBE_GROUP_ID:'1',SENDGRID_API_KEY:'test-only'
  })!;
  const app=createApp({database:f.platform.db,assets:{fetch:async()=>new Response('')},outboundMail});
  const request=(path:string,method='GET',body?:unknown)=>app.request(`https://orbit.test/api/v1/${path}`,{
   method,headers:{cookie:f.cookie,origin:'https://orbit.test','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)
  });
  const read=async<T>(path:string,method='GET',body?:unknown,status=200):Promise<T>=>{
   const response=await request(path,method,body);assert.equal(response.status,status,await response.clone().text());return response.json() as Promise<T>;
  };
  const subject='Re: Rollout conversation {{company.name}}',parent='<timeline-reply@acme.example>',root='<root@acme.example>';
  const mail=eml({
   From:'Ana Ruiz <ana@acme.example>', 'Reply-To':'Bob Stone <bob@acme.example>',To:'seller@orbit.test',Subject:subject,Date:rfc(2),
   'Message-ID':parent,References:`${root}\r\n ${f.anaThread}`,'In-Reply-To':f.anaThread
  },'Bob is coordinating the rest of this conversation.');
  const files=new FormData();files.append('files',new File([mail],'reply-address.eml'));
  const capture=await app.request('https://orbit.test/api/v1/capture/imports',{method:'POST',headers:{cookie:f.cookie,origin:'https://orbit.test'},body:files});
  assert.equal(capture.status,201,await capture.clone().text());
  const timeline=async(kind:string,id:string,subject:string)=>{
   const detail=await read<{timeline:{id:string;kind:string;payload_json:string}[]}>(`records/${kind}/${id}`);
   const entry=detail.timeline.find(entry=>entry.kind==='signal.recorded'&&JSON.parse(entry.payload_json).subject===subject);
   assert.ok(entry,`Expected ${subject} on the ${kind} timeline`);return entry.id;
  };
  const entryId=await timeline('contact',f.ana,subject),path=`workbench/records/contact/${f.ana}/entries/${entryId}/reply`;
  const other=await read<{id:string}>('records/company','POST',{name:'A different company'},201);
  await read(`workbench/records/company/${other.id}/entries/${entryId}/reply`,'POST',{},404);
  const {id}=await read<{id:string}>(path,'POST',{},201);
  const {draft}=await read<{draft:{recipientEmail:string;subject:string;body:string;capturedReply:boolean}}>(`drafts/${id}`);
  assert.deepEqual([draft.recipientEmail,draft.subject,draft.body,draft.capturedReply],['bob@acme.example',subject,'',true]);
  const references=`${root} ${f.anaThread} ${parent}`;
  const render=await read<{recipientEmail:string;subject:string;fields:unknown[];reply:{inReplyTo:string;references:string}}>(`library/drafts/${id}/render`);
  assert.deepEqual([render.recipientEmail,render.subject,render.fields,render.reply],['bob@acme.example',subject,[],{inReplyTo:parent,references}]);
  const preview=await read<{localTime:string}>(`workbench/drafts/${id}/approval-preview`);
  const approval=`workbench/drafts/${id}/approve`;
  assert.match((await read<{error:string}>(approval,'POST',{revision:1,quietHoursConfirmation:preview.localTime},409)).error,/Write and save the reply/);
  assert.equal(requests.length,0);
  await read(`drafts/${id}`,'PUT',{revision:1,recipientEmail:'ana@acme.example',subject:draft.subject,body:'A redirected reply.'},409);
  await read(`drafts/${id}`,'PUT',{revision:1,recipientEmail:draft.recipientEmail,subject:draft.subject,body:'Hi Bob, thanks for picking this up.'});
  const accepted=await read<{id:string;state:string}>(approval,'POST',{revision:2,quietHoursConfirmation:preview.localTime});
  assert.equal(accepted.state,'accepted');
  assert.equal(requests.length,1);
  assert.equal(requests[0]!.subject,subject);
  assert.deepEqual(requests[0]!.personalizations[0]!.to,[{email:'bob@acme.example'}]);
  assert.equal(requests[0]!.headers['In-Reply-To'],parent);
  assert.equal(requests[0]!.headers.References,references);

  const fromEntry=await timeline('company',f.company,'Budget');
  const native=await app.request(`https://orbit.test/api/v1/workbench/records/company/${f.company}/entries/${fromEntry}/reply`,{
   method:'POST',headers:{cookie:f.cookie,origin:'https://orbit.test',accept:'text/html','content-type':'application/x-www-form-urlencoded'},body:''
  });
  assert.equal(native.status,303,await native.clone().text());
  const location=native.headers.get('location')??'';
  assert.match(location,/^\/app\/drafts\/[0-9A-HJKMNP-TV-Z]{26}$/);
  const fromId=location.split('/').at(-1);
  const from=await read<{draft:{recipientEmail:string;subject:string}}>(`drafts/${fromId}`);
  assert.deepEqual([from.draft.recipientEmail,from.draft.subject],['ana@acme.example','Re: Budget']);
  const pending=await read<{id:string}>(path,'POST',{},201);
  await read(`drafts/${pending.id}`,'PUT',{revision:1,recipientEmail:draft.recipientEmail,subject:draft.subject,body:'Another unsent reply.'});
  const queued=await read<{id:string}>(path,'POST',{},201);
  await read(`drafts/${queued.id}`,'PUT',{revision:1,recipientEmail:draft.recipientEmail,subject:draft.subject,body:'A reply scheduled while both contacts are at Acme.'});
  const scheduled=await read<{id:string;state:string;scheduledAt:string}>(`workbench/drafts/${queued.id}/approve`,'POST',{
   revision:2,scheduledAt:new Date(Date.now()+86400000).toISOString()
  });
  assert.equal(scheduled.state,'scheduled');
  const sender=await read<{record:{name:string;email:string;company_id:string}}>(`records/contact/${f.ana}`);
  const moveSender=(companyId:string)=>read(`records/contact/${f.ana}`,'PUT',{name:sender.record.name,email:sender.record.email,company_id:companyId});
  await moveSender(other.id);
  const companyPath=`workbench/records/company/${f.company}/entries/${entryId}/reply`;
  assert.match((await read<{error:string}>(companyPath,'POST',{},409)).error,/same account|on this account/);
  await read(`workbench/drafts/${pending.id}/approve`,'POST',{revision:2,quietHoursConfirmation:preview.localTime},409);
  await new OutreachService(recordMailDatabase(f.db),outboundMail).dispatchDue(new Date(scheduled.scheduledAt));
  assert.equal(await f.db.prepare('SELECT state FROM record_mail_outbound_messages WHERE id=?').bind(scheduled.id).first('state'),'failed');
  assert.equal(requests.length,1);
  await moveSender(sender.record.company_id);
  const contact=await read<{record:{name:string;email:string;company_id:string}}>(`records/contact/${f.bob}`);
  await read(`records/contact/${f.bob}`,'PUT',{name:contact.record.name,email:contact.record.email,company_id:contact.record.company_id,contactability:'do_not_contact'});
  assert.match((await read<{error:string}>(path,'POST',{},409)).error,/must not be contacted/);
  await read(`workbench/drafts/${pending.id}/approve`,'POST',{revision:2,quietHoursConfirmation:preview.localTime},409);
  assert.equal(requests.length,1);
 }finally{transport.mock.restore();}
}
