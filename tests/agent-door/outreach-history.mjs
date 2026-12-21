// Run against dist/server/wrangler.json with a disposable migrated D1 and no provider.
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {repeatEnquiry,selectedRecordOnly} from './outreach-context.mjs';
import {mailCutoff} from './mail-cutoff.mjs';
import {createId} from '../../src/core/shared/ids.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {formsWorker} from '../support/forms-worker.ts';

const provider = mailTransportKeys();
const worker = await formsWorker(undefined,provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY);
const {call, native} = worker;
async function operator(path, body) {
  const response = await native('/api/v1/' + path, body);
  assert.ok(response.ok, path + ' HTTP ' + response.status);
  return response.json();
}
async function tool(name, args, scope) {
  const result = await call('orbit.' + name, args, scope);
  assert.ok(result.data, name + ' HTTP ' + result.status + ' ' + result.code);
  return result.data;
}

// Exercise signature verification, correlation, local receipt times and replay
// in the built Worker. The network edge signs only synthetic delivery events.
async function report(email, id, event, at, type, eventId=crypto.randomUUID()) {
  const timestamp = Math.floor(Date.parse(at)/1000);
  const body = [{sg_event_id:eventId,event,type,timestamp,email,rer_delivery_id:id,rer_product:'orbit'}];
  const headers = await provider.headers('sendgrid',Buffer.from(JSON.stringify(body)),'192.0.2.20');
  const path = '/api/v1/mail/events/sendgrid';
  assert.equal((await worker.request(path,body)).status,401);
  for (let attempt=0; attempt<2; attempt++) {
    assert.equal((await worker.request(path,body,headers)).status,200);
  }
  return new Date(timestamp*1000).toISOString();
}

// Historical states, including incomplete joins, are arranged offline only.
// Keep the actual native drafts and use different rendered and source text.
async function retain(db, draft, state, body, at) {
  const id = createId(), prefix = draft.record ? 'record_mail_' : '';
  const result = await db.prepare(`INSERT INTO ${prefix}outbound_messages
    (id,draft_id,revision,opportunity_id,operator_id,contact_id,recipient_email,subject,body,state,
     created_at,approved_at,first_attempt_at,updated_at,idempotency_key,message_id)
    SELECT ?,id,revision,opportunity_id,author_id,recipient_contact_id,recipient_email,subject,?,?,
      ?,?,?,?,?,? FROM ${prefix}drafts WHERE id=?`)
    .bind(id,body,state,at,at,at,at,id,'<'+id+'@sender.example.test>',draft.id).run();
  assert.equal(result.meta.changes, 1);
  return id;
}

async function receipt(db, deal, messageId, kind, occurred, recorded) {
  const id = createId();
  await db.batch([
    db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,source,payload_json)
      VALUES(?,?,?,?,'source','outreach',?)`).bind(id,kind,occurred,recorded,JSON.stringify({messageId,body:'Private receipt payload'})),
    db.prepare("INSERT INTO timeline_entry_records VALUES(?,'opportunity',?)").bind(id,deal),
  ]);
  return {kind, matches:1, entry_id:id, source:'outreach', occurred_at:occurred, recorded_at:recorded};
}

try {
  await worker.adopt();
  const stage = (await tool('pipelines.list', {}, 'records:read')).pipelines.find(p => p.is_default).stages[0].id;
  const email = 'case@mill.example.test';
  const {results: [lead]} = await tool('prospects.add', {
    source: {name:'Synthetic list', asOf:new Date().toISOString()}, stageId:stage, idempotency_key:crypto.randomUUID(),
    leads:[{company:{name:'Synthetic Mill',domain:'mill.example.test'},person:{name:'Case',email},
      fit:{value:'fit',reason:'Synthetic fit'},dealTitle:'Supplied opportunity'}],
  }, 'prospects:write');
  const {opportunityId:a, contactId:person, companyId} = lead;
  assert.ok(a && person && companyId);
  const supply = async () => (await tool('prospects.list', {supplyOpportunityId:a}, 'prospects:read')).supply;
  const [intake] = (await supply()).leads;
  assert.equal(intake.contactId, person);
  const submit = await repeatEnquiry(worker,tool,email,person);
  const initial = await submit([a]);
  const again = await submit([a]);
  assert.ok(again.created_at>initial.created_at && initial.created_at>intake.addedAt);
  const {id:b} = await operator('records/opportunity', {title:'Second project',company_id:companyId,
    stage_id:stage,value_cents:0,contact_ids:[person],primary_contact_id:person});
  const event = (id, subject, type='email.replied') => operator('workbench/opportunities/'+id+'/events', {
    type,subject,contactId:person,occurredAt:new Date().toISOString(),eventId:crypto.randomUUID(),
  });
  await event(b, 'Unrelated B reply');
  await event(a, 'Requested information', 'content.downloaded');
  const previewArgs = {opportunity_id:a, contact_id:person, feature:'draft'};
  const preview = () => tool('assistance.preview', previewArgs, 'drafts:read');
  const draft = async (id, subject, record=false) => ({
    ...await operator('workbench/'+(record?'records/contact/'+person:'opportunities/'+id)+'/drafts', {
      contactId:person, subject, body:'Source text for '+subject, ...(record?{opportunityId:id}:{}),
    }), record,
  });
  const earlier = await draft(b, 'Only B');
  const before = new Date(Date.parse(intake.addedAt)-60000).toISOString();
  let bounce;
  await worker.restart(async db => {
    bounce = await retain(db, earlier, 'accepted', 'Private B script', before);
    await receipt(db,b,bounce,'message.accepted',before,before);
  });
  const bouncedAt = await report(email,bounce,'bounce',before);
  const outcome = await supply();
  const reach = async () => {
    const cutoff = new Date().toISOString();
    return (await tool('prospects.list', {supplyFrom:intake.addedAt, supplyTo:initial.created_at,
      supplyReach:{asOf:cutoff}}, 'prospects:read records:read drafts:read signals:read')).supply;
  };
  const earlierBounce = await reach();
  assert.deepEqual(earlierBounce.reach.total,
    {leads:1,opportunities:1,reached:0,delivered:0,replied:0,matchedReplies:0});
  assert.equal(earlierBounce.leads[0].evidence.firstOutreach,null);
  assert.equal(outcome.total.contacted, 1);
  assert.equal(outcome.leads[0].replySignalId, null);
  const input = (await preview()).preview;
  assert.equal((await worker.request('/api/v1/workbench/opportunities/'+a+'/messages')).status,401);
  assert.equal((await worker.request('/api/v1/assistance/preview',{opportunityId:a,feature:'draft'})).status,401);
  const seller = await operator('workbench/opportunities/'+a+'/messages');
  console.log('Earlier B bounce', {contacted:outcome.total.contacted,nativeA:seller.messages.length,
    previewA:input.messages.length,unrelatedReplies:input.replies.length});
  assert.deepEqual(seller.messages, []);
  assert.deepEqual(input.messages, []);
  assert.deepEqual(input.replies, []);
  assert.match(outcome.meaning.contacted, /contact-wide.*before intake.*other opportunities/i);
  const read = args => tool('drafts.read', args, 'drafts:read');
  const pair = {opportunity_id:a, contact_id:person};
  const history = args => read({...pair, ...args});
  const exact = message_id => history({message_id}).then(r => r.message);
  assert.deepEqual((await history()).messages, []);
  assert.equal(await exact(bounce), null);
  const bounced = (await read({opportunity_id:b,message_id:bounce})).message;
  assert.equal(bounced.state, 'bounced');
  assert.equal(bounced.body, 'Private B script');
  assert.equal(bounced.opportunity_id, b);
  assert.equal(bounced.contact_id, person);
  assert.deepEqual(bounced.receipts.map(r=>r.kind), ['message.accepted','provider.bounce']);
  assert.ok(bounced.receipts[0].recorded_at < intake.addedAt);
  assert.equal(bounced.receipts[1].occurred_at,bouncedAt);
  assert.equal(bounced.receipts[1].matches,1);
  assert.ok(bounced.receipts[1].recorded_at > intake.addedAt);

  const {id:secondPerson} = await operator('records/contact',{company_id:companyId,name:'Case',email:'another@mill.example.test'});
  await tool('records.update',{kind:'opportunity',id:a,idempotency_key:crypto.randomUUID(),
    fields:{contact_ids:[person,secondPerson],primary_contact_id:person}},'records:write');
  const different = await operator('workbench/opportunities/'+a+'/drafts',{
    contactId:secondPerson,subject:'Separate recipient',body:'Separate source',
  });
  const approved = await draft(a,'Opportunity version');
  const linked = await draft(a,'Contact version',true);
  const ambiguous = await draft(a,'Duplicate receipt',true);
  const failed = await draft(a,'Refused');
  const unknown = await draft(a,'Unresolved',true);
  const unlinked = await draft(null,'Unlinked',true);
  const other = await draft(b,'Other record',true);
  const at = new Date().toISOString();
  assert.ok(at > intake.addedAt);
  const between = new Date(Date.parse(initial.created_at)+1000).toISOString();
  assert.ok(initial.created_at < between && between < again.created_at);
  const ids = {};
  let acceptance;
  let separate, later;
  await worker.restart(async db => {
    ids.accepted = await retain(db,approved,'accepted','Private A approved',at);
    ids.delivered = await retain(db,linked,'accepted','Private A delivered',between);
    ids.reconciling = await retain(db,ambiguous,'reconciling','Private A pending',at);
    ids.failed = await retain(db,failed,'failed','Private A failed',at);
    ids['delivery-unknown'] = await retain(db,unknown,'delivery-unknown','Private A uncertain',at);
    await retain(db,unlinked,'accepted','Private unlinked',at);
    later = await retain(db,other,'delivered','Private later B',at);
    separate = await retain(db,different,'accepted','Private other recipient',at);
    // Neither a draft join nor a similarly timed receipt on another deal supplies a missing fact.
    await db.prepare('UPDATE outbound_messages SET draft_id=NULL WHERE id=?').bind(ids.failed).run();
    await db.prepare('DELETE FROM record_mail_context WHERE draft_id=?').bind(unknown.id).run();
    await receipt(db,b,ids.failed,'message.accepted',at,at);
    await receipt(db,a,ids.accepted,'message.accepted',at,at);
    const wrong = await receipt(db,a,separate,'message.accepted',at,at);
    await db.prepare("INSERT INTO timeline_entry_records VALUES(?,'contact',?)").bind(wrong.entry_id,person).run();
    acceptance = await receipt(db,a,ids.delivered,'message.accepted',between,between);
    await receipt(db,a,ids.reconciling,'message.reconciling',before,before);
    await receipt(db,a,ids.reconciling,'message.reconciling',at,at);
  });

  const earlierInput = await preview();
  assert.equal((await exact(ids.delivered)).state,'accepted');
  const reportId = crypto.randomUUID();
  const deliveredAt = await report(email,ids.delivered,'delivered',again.created_at,undefined,reportId);
  // In this retained store the acceptance entries lack the exact recipient
  // link. A current delivered state and a later report cannot fill that gap.
  const incomplete = await reach();
  assert.deepEqual(incomplete.reach.total,earlierBounce.reach.total);
  assert.equal(incomplete.reach.coverage.complete,false);
  assert.equal(incomplete.reach.coverage.withoutAcceptance,5);
  assert.equal(incomplete.leads[0].evidence.firstDelivery,null);
  console.log('PASS earlier B bounce and incomplete A acceptances in both stores');
  const first = await history({limit:2});
  const second = await history({after_message_id:first.next_message_id});
  assert.equal(first.messages.length, 2);
  assert.equal(first.next_message_id, first.messages[1].id);
  assert.equal(second.next_message_id, null);
  const all = [...first.messages,...second.messages];
  const wholeDeal = (await read({opportunity_id:a})).messages;
  assert.deepEqual(wholeDeal.map(m=>m.id), [...Object.values(ids),separate].sort());
  assert.deepEqual(wholeDeal.filter(m=>m.contact_id===person),all);
  assert.equal(await exact(separate),null);
  assert.equal(await exact(later),null);
  const otherRecipient = (await read({opportunity_id:a,contact_id:secondPerson,message_id:separate})).message;
  assert.equal(otherRecipient.body,'Private other recipient');
  assert.deepEqual(otherRecipient.receipts,[]);
  assert.equal(otherRecipient.state,'accepted');
  const laterB = (await read({opportunity_id:b,message_id:later})).message;
  assert.equal(laterB.body,'Private later B');
  assert.equal(laterB.store,'record');
  assert.ok(laterB.approved_at>intake.addedAt);
  assert.deepEqual(all.map(m=>m.id), Object.values(ids).sort());
  assert.doesNotMatch(JSON.stringify([first,second,await supply()]), /Private|Source text|Contact version|Opportunity version|@/);
  const current = await preview();
  assert.notEqual(current.previewHash,earlierInput.previewHash);
  assert.notEqual(current.revision,earlierInput.revision);
  const nativePreview = await operator('assistance/preview', {opportunityId:a,contactId:person,feature:'draft'});
  assert.deepEqual(current.preview, nativePreview.preview);
  assert.doesNotMatch(JSON.stringify(current.preview.messages), /Private B|later B|unlinked|Source text/);
  assert.deepEqual(current.preview.messages.map(m=>m.id).sort(), Object.values(ids).sort());
  const {messages} = await operator('workbench/opportunities/'+a+'/messages');
  for (const row of all) {
    assert.equal(row.opportunity_id,a);
    assert.equal(row.contact_id,person);
    assert.equal(row.revision,1);
    assert.equal(row.id,ids[row.state]);
    const text = await exact(row.id);
    const local = messages.find(m=>m.id===row.id);
    assert.deepEqual(text, {...row,subject:local.subject,body:local.body});
    assert.equal(current.preview.messages.find(m=>m.id===row.id).body, text.body);
  }
  const delivered = await exact(ids.delivered);
  assert.equal(delivered.store,'record');
  assert.equal(delivered.operator_id,(await read({id:linked.id})).draft.authorId);
  assert.equal(delivered.provider_message_id,null);
  assert.equal(delivered.origin_type,'contact');
  assert.equal(delivered.origin_id,person);
  assert.equal(delivered.draft_id,linked.id);
  assert.equal(delivered.body,'Private A delivered');
  assert.equal(delivered.approved_at,between);
  assert.equal(delivered.first_attempt_at,between);
  assert.equal(delivered.receipts.length,2);
  assert.deepEqual(delivered.receipts[0],acceptance);
  const reportRow = delivered.receipts[1];
  assert.equal(reportRow.kind,'provider.delivered');
  assert.equal(reportRow.source,'sendgrid');
  assert.equal(reportRow.matches,1);
  assert.ok(reportRow.entry_id);
  assert.equal(reportRow.occurred_at,deliveredAt);
  assert.ok(reportRow.recorded_at>again.created_at);
  const nativeMessage = messages.find(m=>m.id===ids.delivered);
  assert.equal(nativeMessage.acceptedAt,acceptance.occurred_at);
  assert.equal(nativeMessage.deliveredAt,reportRow.occurred_at);
  assert.equal((await read({id:linked.id})).draft.body,'Source text for Contact version');
  const missing = await exact(ids.failed);
  assert.equal(missing.store,'opportunity');
  assert.equal(missing.origin_id,a);
  assert.equal(missing.draft_id,null);
  assert.deepEqual(missing.receipts,[]);
  assert.equal((await exact(ids['delivery-unknown'])).origin_id,null);
  assert.deepEqual((await exact(ids.reconciling)).receipts, [
    {kind:'message.reconciling',matches:2,entry_id:null,source:null,occurred_at:null,recorded_at:null},
  ]);
  assert.equal((await history({message_id:ids.delivered,contact_id:secondPerson})).message,null);
  assert.equal((await call('orbit.drafts.read',{opportunity_id:createId()},'drafts:read')).code,'resource_unavailable');
  assert.equal((await history({message_id:createId()})).message,null);
  const multiple = await submit([a,b]);
  assert.ok(multiple.created_at>at);
  assert.deepEqual((await history()).messages,all);
  const reply = await event(a,'Exact A reply');
  assert.deepEqual((await preview()).preview.replies.map(r=>r.id),[reply.id]);
  assert.equal((await supply()).leads[0].replySignalId,reply.id);
  assert.equal((await supply()).total.contacted,1);
  assert.deepEqual((await history()).messages,all);
  console.log('PASS repeat forms, replay, ambiguous enquiry, independent reply');
  console.log('PASS both stores, narrow text, independent clocks, incomplete and ambiguous joins');
  const messageArgs = {...pair,message_id:ids.delivered};
  const getText = (scope='drafts:read') => call('orbit.drafts.read',messageArgs,scope);
  for (const scope of ['records:read','prospects:read','signals:read','events:read','drafts:write','outreach:send']) {
    const denied = await getText(scope);
    assert.equal(denied.status,403,scope);
    assert.equal(denied.data,undefined);
  }
  assert.equal((await call('orbit.drafts.read',{...messageArgs,id:linked.id},'drafts:read')).code,'invalid_arguments');
  const uri = 'orbit://outreach/'+ids.delivered;
  const resource = await call('',{uri},'drafts:read');
  const metadata = JSON.parse(resource.contents[0].text);
  assert.equal(metadata.id,ids.delivered);
  assert.equal(metadata.opportunity_id,a);
  assert.equal(metadata.contact_id,person);
  assert.ok(!('body' in metadata) && !('subject' in metadata));
  assert.equal((await call('',{uri},'records:read')).status,403);
  const events = await tool('events.list',{limit:200},'events:read');
  assert.doesNotMatch(JSON.stringify(events),/Private |Contact version|Source text/);
  await selectedRecordOnly(worker,a,ids.delivered);
  const restricted = autonomousPolicy();
  restricted.rules.push({id:'deny-body',class:'sensitive',do:'blocked'});
  await worker.adopt(restricted);
  assert.equal((await getText()).code,'policy_blocked');
  const past = {...messageArgs,asOf:at};
  const historical = () => call('orbit.drafts.read',past,'drafts:read');
  assert.equal((await historical()).code,'policy_blocked');
  assert.equal((await history({asOf:at})).messages.length,all.length);
  assert.equal((await call('orbit.assistance.preview',previewArgs,'drafts:read')).code,'policy_blocked');
  assert.deepEqual((await history()).messages,all);
  await operator('records/opportunity/'+a+'/lifecycle',{state:'lost',reason:'Synthetic close'});
  assert.deepEqual((await history()).messages,all);
  await worker.adopt(heldPolicy());
  const held = await getText();
  assert.equal(held.data,undefined);
  assert.ok(held.meta?.['com.runeditrun/approval']?.id);
  await worker.adopt(autonomousPolicy(),{paused:true});
  assert.equal((await getText()).code,'agents_paused');
  assert.equal((await historical()).code,'agents_paused');
  await worker.adopt(autonomousPolicy(),{revoked:{agents:[],consents:['forms-consent']}});
  assert.equal((await getText()).status,401);
  assert.equal((await historical()).status,401);
  assert.equal((await call('orbit.assistance.preview',previewArgs,'drafts:read')).status,401);
  assert.equal((await call('',{uri},'drafts:read')).status,401);
  await worker.restart(async db=>{
    assert.equal(await db.prepare('SELECT count(*) n FROM ai_calls').first('n'),0);
    assert.equal(await db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),4);
    assert.equal(await db.prepare('SELECT count(*) n FROM record_mail_outbound_messages').first('n'),5);
  });
  assert.equal((await getText()).status,401);
  await worker.adopt();
  assert.deepEqual((await getText()).data.message,delivered);
  await mailCutoff(worker,{a,b,person,secondPerson,ids,bounce,later,separate,at,between,reportRow,
    dispute:()=>report(email,ids.delivered,'dropped',again.created_at,undefined,reportId),
    linked,initial,bounced,receipt,permanentBounce:()=>report(email,ids.delivered,'bounce',between,'bounce')});
  assert.equal((await native('/api/v1/records/contact/'+person,{confirmed:true},'DELETE')).status,200);
  assert.equal(await exact(ids.delivered),null);
  assert.equal((await historical()).data.message,null);
  assert.equal((await call('orbit.signals.read',{id:initial.signal_id,asOf:at},'signals:read')).code,'resource_unavailable');
  assert.deepEqual((await history()).messages,[]);
  assert.deepEqual((await read({opportunity_id:a,message_id:separate})).message,otherRecipient);
  assert.equal((await call('',{uri},'drafts:read')).contents,undefined);
  await worker.stop();
  assert.equal((await getText()).status,401);
  assert.equal((await historical()).status,401);
  console.log('PASS scopes, record sharing, policy, pause, revocation, restart, erasure and Stop');
} finally {
  await worker.dispose();
}
