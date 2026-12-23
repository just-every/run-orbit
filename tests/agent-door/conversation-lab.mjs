import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {supplyMail} from './supply-mail.mjs';
import {inbound, retainedAmbiguity} from './form-reply.mjs';

export const name = 'orbit.prospects.continue', scope = 'outreach:continue';
export const answerScope = scope+' outreach:answer signals:read drafts:read';
export const key = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

// Exercise real recipient hours without a clock override. Use a zone well
// inside the window so that the approval and provider claim agree.
function zone(open) {
  const instant = new Date();
  return Intl.supportedValuesOf('timeZone').find(timeZone => {
    const [day,hour] = new Intl.DateTimeFormat('en-US',{timeZone,weekday:'short',hour:'2-digit',hourCycle:'h23'})
      .formatToParts(instant).filter(p=>p.type==='weekday'||p.type==='hour').map(p=>p.value);
    return open ? !['Sat','Sun'].includes(day) && +hour>=8 && +hour<17 : +hour<6;
  });
}

export async function lab(open = true, relay) {
  const timezone = zone(open);
  assert.ok(timezone,'Run when at least one recipient zone has weekday sending hours.');
  const provider = mailTransportKeys(), sends = [];
  const edge = {parseKey:provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,
    eventKey:provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY, sends, timezone, relay};
  const worker = await formsWorker(edge);
  const {native,call} = worker;
  async function operator(path, body) {
    const response = await native('/api/v1/'+path,body);
    assert.ok(response.ok,path+' HTTP '+response.status);
    return response.json();
  }
  const mail = supplyMail({worker, provider, sends, operator});
  async function done(tool,args,grant) {
    const response = await call('orbit.'+tool,args,grant);
    assert.ok(response.data,tool+' '+response.status+' '+response.code);
    return response.data;
  }
  async function lead() {
    const id = key();
    const result = await done('prospects.add',{source:{name:'Conversation lab',asOf:now()},idempotency_key:id,
      leads:[{company:{name:'Synthetic '+id,domain:id+'.example.test'},person:{name:'Reader',email:'reader@'+id+'.example.test'},
        fit:{value:'fit',reason:'Synthetic project'},eligibility:{value:'supports',basis:'Test directory'}}]},'prospects:write');
    const [person] = result.results;
    assert.ok(person.firstEmailEvidenceId);
    return person;
  }
  const readDraft = async id => (await done('drafts.read',{id},'drafts:read')).draft;
  async function draft(person, record=true) {
    const {id} = record ? await done('drafts.create',{kind:'opportunity',id:person.opportunityId,
      contact_id:person.contactId,subject:'Workshop information',body:'The workshop guide covers reporting.',idempotency_key:key()},'drafts:write')
      : await mail.draft(person,false);
    return readDraft(id);
  }
  async function correspondence(tool,input,grant) {
    const read = state => call(tool,input,grant,state);
    const result = await read();
    if (result.requestState) {
      const path = '/agents/api/approvals/'+result.meta['com.runeditrun/approval'].id;
      const {approval} = await (await native(path)).json();
      assert.equal(approval.tool,tool);
      assert.equal((await native(path+'/approve',{revision:approval.revision,summary_sha256:approval.summary_sha256})).status,200);
    }
    const evidence = result.data??(await read(result.requestState)).data;
    assert.ok(evidence);
    return evidence;
  }
  const threads = new Map();
  async function question(person,first,text='Could you send the workshop guide?',headers=[]) {
    let event = '<'+key()+'@thread.example.test>';
    if (first.reference.includes(' ')) {
      event = await retainedAmbiguity(worker,provider,first.email,first.reference,event,text);
    } else {
      const post = await inbound(worker,provider,first.email,first.reference,event,text,headers);
      assert.equal((await post()).status,200);
    }
    const {signals} = await done('signals.list',{opportunity_id:person.opportunityId},'signals:read');
    const candidates = signals.filter(s=>s.type==='email.replied');
    for (const {id} of candidates) {
      const input = {id,reply_opportunity_id:person.opportunityId,asOf:now()};
      const evidence = await correspondence('orbit.signals.read',input,'signals:read');
      if (evidence.signal.source_event_id!==event) continue;
      assert.equal(evidence.reply?.body,text);
      const replies = [[id,event,evidence.signal.subject,evidence.reply.body],...threads.get(person.contactId)??[]];
      threads.set(person.contactId,replies);
      const scope = {opportunity_id:person.opportunityId,contact_id:person.contactId,asOf:now()};
      const page = await done('drafts.read',scope,'drafts:read');
      assert.equal(page.next_message_id,null);
      const messages = [];
      for (const row of page.messages.sort((a,b)=>b.approved_at.localeCompare(a.approved_at))) {
        if (!row.acceptedAt) continue;
        const {message} = await correspondence('orbit.drafts.read',{...scope,message_id:row.id},'drafts:read');
        assert.ok(message.body);
        messages.push([message.id,message.subject,message.body]);
      }
      return {id,event,replies,messages,conflict:async()=>{
        const changed = await inbound(worker,provider,first.email,first.reference,event,'Different contents');
        assert.equal((await changed()).status,200);
      }};
    }
    return null;
  }
  function args(person,first,draft,reply=null) {
    const decision = reply?.messages ? {clear_request_sha256:createHash('sha256').update(JSON.stringify([
      'clear-request-v1',person.contactId,person.opportunityId,person.firstEmailEvidenceId,first.id,reply.id,
      reply.messages,reply.replies,[draft.id,draft.revision,draft.recipientEmail,draft.subject,draft.body],
    ])).digest('hex')} : {};
    return {...decision,id:draft.id,revision:draft.revision,opportunity_id:person.opportunityId,contact_id:person.contactId,
      evidence_id:person.firstEmailEvidenceId,message_id:first.id,reply_signal_id:reply?.id??null,idempotency_key:key()};
  }
  const send = (args,grant=args.reply_signal_id?answerScope:scope,state) => call(name,args,grant,state);
  return {worker,provider,edge,mail,operator,done,lead,readDraft,draft,question,args,send,sends};
}

export async function pending(lab,input) {
  const {send,sends,worker:{native,agentPost}} = lab, before = sends.length;
  const held = await send(input);
  assert.ok(held.requestState,held.code);
  const path = '/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(path)).json();
  assert.equal(approval.tool,name);
  const {items,recipients,text,target} = approval.summary;
  assert.equal(recipients.length,1);
  assert.ok(items.includes('Contact: '+input.contact_id));
  assert.ok(items.includes('Opportunity: '+input.opportunity_id));
  assert.ok(items.includes('Prior accepted message: '+input.message_id));
  assert.ok(items.includes('Draft revision: '+input.revision));
  if (input.reply_signal_id) {
    assert.ok(items.includes('Answer inbound question: '+input.reply_signal_id));
    assert.ok(items.includes('Request review SHA-256: '+input.clear_request_sha256));
  }
  const mark = {revision:approval.revision,summary_sha256:approval.summary_sha256};
  assert.equal((await agentPost(path+'/approve',mark)).status,403);
  assert.equal(sends.length,before);
  const markApproved = () => native(path+'/approve',mark);
  return {items,recipients,text,subject:target.name,markApproved,approve:async()=>{
    assert.equal((await markApproved()).status,200);
    return send(input,input.reply_signal_id?answerScope:scope,held.requestState);
  }};
}

export function checkCopy(sent,draft,reference,optOut=true) {
  assert.equal(sent.from.email,'seller@orbit.example.test');
  assert.equal(sent.reply_to.email,'reply@orbit.example.test');
  assert.deepEqual(sent.personalizations.map(p=>p.to.map(t=>t.email)),[[draft.recipientEmail]]);
  assert.equal(sent.personalizations[0].cc,undefined);
  assert.equal(sent.personalizations[0].bcc,undefined);
  assert.equal(sent.subject,draft.subject);
  assert.equal(sent.content[0].value,draft.body);
  assert.equal(sent.headers['In-Reply-To'],reference);
  assert.equal(sent.headers.References,reference);
  assert.notEqual(sent.headers['Message-ID'],reference);
  assert.equal(sent.asm?.group_id,optOut?1:undefined);
}
