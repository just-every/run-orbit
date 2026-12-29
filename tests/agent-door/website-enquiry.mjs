// A signed enquiry from another website tool becomes one contact, one deal and one permitted answer.
// The agent starts from orbit.enquiries.list. Steps that belong to the owner, the sending tool or the customer say so.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,operator,draft,done,send,args,question} = trial;
const {request,native,call,adopt} = worker;
const wording = 'Please reply to me by email about this enquiry.';
const source = key(), base = '/api/v1/signals/'+source;
let secret;

// The sending tool's part: sign the exact body, for an enquiry and for its outcomes alike.
const sign = (key,time,body) => createHmac('sha256',key).update(time+'.'+body).digest('hex');
async function post(path,body,key=secret) {
  const time = String(Math.floor(Date.now()/1000));
  const response = await request(path,body,{'X-Orbit-Timestamp':time,'X-Orbit-Signature':sign(key,time,JSON.stringify(body))});
  return {status:response.status,...await response.json()};
}
const deliver = body => post(base,body);
const outcomes = (...eventIds) => post(base+'/outcomes',{eventIds});
async function outcome(id) {
  const {status,outcomes:[found]} = await outcomes(id);
  assert.equal(status,200);
  assert.deepEqual(Object.keys(found),['eventId','state','at']);
  assert.equal(found.eventId,id);
  return found;
}
const enquiry = (email,data={},top={}) => ({eventId:key(),type:'form.submitted',subject:'Question from the courses page',
  occurredAt:new Date().toISOString(),email,...top,data:{name:'Reader',message:'Do you run evening courses?',
    page:'https://site.example.test/courses',revision:'12',source:'newsletter',medium:'email',campaign:'autumn',
    consent:{text:wording,at:new Date().toISOString()},...data}});
async function settings(change) {
  const response = await native('/api/v1/sources/'+source,change,'PATCH');
  assert.equal(response.status,200,JSON.stringify(change));
}
// The agent's part.
const list = async (input={}) => (await done('enquiries.list',input,'signals:read')).enquiries;
const find = async id => (await list({state:'all'})).find(item=>item.enquiry_id===id);
const person = item => ({contactId:item.contact_id,opportunityId:item.opportunity_ids[0],firstEmailEvidenceId:item.id});
const reply = (item,saved) => ({id:saved.id,revision:saved.revision,evidence_id:item.id,idempotency_key:key()});
const contact = (input,state) => call('orbit.prospects.contact',input,'outreach:send',state);
async function refused(item,saved) {
  assert.equal(item.can_answer,false);
  const fresh = await call('orbit.drafts.create',{kind:'opportunity',id:item.opportunity_ids[0],contact_id:item.contact_id,
    subject:'Courses',body:'Yes, on Tuesdays.',idempotency_key:key()},'drafts:write');
  assert.equal(fresh.data,undefined);
  if (saved) assert.equal((await contact(reply(item,saved))).code,'resource_unavailable');
}
const count = async kind => (await done('records.list',{kind,limit:100},'records:read')).items.length;

try {
  // The worked example a website tool checks its own code against.
  const guide = readFileSync('SIGNALS-AND-OUTREACH.md','utf8'), [,example,time] = guide.match(/The secret is `(\w+)`, the timestamp is `(\d+)`/);
  const shown = guide.split('## Calls, offers and payments')[0].match(/^\{"event.*\}$/gm);
  assert.equal(shown.length,2);
  for (const body of shown) assert.ok(guide.includes('`'+sign(example,time,body)+'`'),'documented signature: '+body);

  await adopt();
  // The owner connects a source, first without marking it.
  secret = (await (await native('/api/v1/sources/'+source,{name:'Company website',enabled:true},'PUT')).json()).secret;
  const before = await deliver(enquiry('before@shop.example.test'));
  assert.equal(before.status,201);
  assert.equal(before.linked,false);
  assert.equal(await count('contact'),0);
  assert.deepEqual(await list({state:'all'}),[]);
  assert.equal((await outcomes(key())).status,403);

  // The owner marks it as sending website enquiries. What arrived earlier gains nothing.
  await settings({websiteEnquiries:true});
  assert.deepEqual(await list({state:'all'}),[]);
  const asked = enquiry('reader@shop.example.test'), received = await deliver(asked);
  assert.deepEqual([received.status,received.linked,received.held],[201,true,undefined],JSON.stringify(received));
  assert.equal((await outcome(asked.eventId)).state,'received');

  // The agent finds it without a deal id, reads it and answers once.
  const [found,...others] = await list();
  assert.equal(others.length,0);
  assert.equal(found.enquiry_id,asked.eventId);
  assert.equal(found.can_answer,true,found.why_not);
  assert.equal(found.page,asked.data.page);
  assert.deepEqual([found.source,found.medium,found.campaign],['newsletter','email','autumn']);
  assert.equal(found.opportunity_ids.length,1);
  const {events} = await done('events.list',{},'events:read signals:read records:read');
  assert.ok(events.some(event=>event.type==='enquiry.received'&&event.uri==='orbit://signals/'+found.id));
  const {enquiry:read} = await done('enquiries.read',{id:found.id},'signals:read');
  assert.equal(read.message,asked.data.message);
  assert.deepEqual(read.consent,asked.data.consent);
  assert.equal(read.revision,asked.data.revision);
  const saved = await draft(person(found)), first = await contact(reply(found,saved));
  assert.equal(first.data?.state,'accepted',first.code);
  assert.equal(sends.length,1);
  assert.deepEqual(sends[0].personalizations[0].to.map(to=>to.email),[asked.email]);
  assert.equal((await contact(reply(found,await draft(person(found))))).code,'resource_unavailable');
  assert.equal((await send(args(person(found),first.data,await draft(person(found))))).code,'resource_unavailable','no unanswered second touch');
  assert.deepEqual(await list(),[]);
  // A second question from the same person permits its own one answer, whoever of two calls comes first.
  const more = enquiry(asked.email);
  await deliver(more);
  const [repeat] = await list(), {waiting:[queued]} = await done('waiting.list',{},'signals:read');
  assert.equal(repeat.can_answer,true,repeat.why_not);
  assert.deepEqual([queued.id,queued.answer_with],[repeat.id,repeat.answer_with]);
  const pair = [await draft(person(repeat)),await draft(person(repeat))];
  const calls = await Promise.all(pair.map(saved=>contact(reply(repeat,saved))));
  assert.deepEqual(calls.map(item=>item.data?.state??item.code).sort(),['accepted','resource_unavailable']);
  assert.equal(sends.length,2);
  assert.equal((await done('waiting.list',{},'signals:read')).total,0);
  const answered = await outcome(asked.eventId);
  assert.equal(answered.state,'answered');
  assert.ok(answered.at>=asked.occurredAt);
  assert.equal((await request(base+'/outcomes',{eventIds:[asked.eventId]})).status,401);
  assert.equal((await post(base+'/outcomes',{eventIds:[asked.eventId]},'0'.repeat(64))).status,401);
  assert.match((await post(base+'/outcomes',{eventIds:[asked.eventId,7]})).error,/eventIds\.1/);
  assert.match((await outcomes(...Array.from({length:51},key))).error,/eventIds/);

  // The owner connects a second website. Neither learns anything about the other's enquiries.
  const other = await (await native('/api/v1/sources/'+key(),{name:'Second website',enabled:true,websiteEnquiries:true},'PUT')).json();
  const sources = (await operator('sources')).sources, second = '/api/v1/signals/'+sources.find(item=>item.name==='Second website').id;
  const never = key();
  assert.deepEqual((await post(second+'/outcomes',{eventIds:[asked.eventId,never]},other.secret)).outcomes,
    [asked.eventId,never].map(eventId=>({eventId,state:'unknown',at:null})));

  // The same enquiry again makes nothing new; different content under its id is refused.
  const size = [await count('contact'),await count('opportunity')];
  assert.equal((await deliver(asked)).replayed,true);
  assert.equal((await deliver({...asked,subject:'Changed'})).status,409);
  assert.deepEqual([await count('contact'),await count('opportunity')],size);
  const at = new Date().toISOString(), ahead = minutes => new Date(Date.now()+minutes*60000).toISOString(), later = ahead(6);
  for (const [wrong,field] of [
    [enquiry('typo@shop.example.test',{consnt:{text:wording,at}}),/consnt/],
    [enquiry('typo@shop.example.test',{consent:{text:wording,at:'yesterday'}}),/data\.consent\.at/],
    [enquiry('typo@shop.example.test',{consent:{text:wording,at:later}}),/data\.consent\.at/],
    [enquiry('typo@shop.example.test',{},{occurredAt:later}),/occurredAt/],
    [enquiry(7),/email/],
    [{...enquiry('typo@shop.example.test'),occurredAt:undefined},/occurredAt/],
  ]) {
    const typo = await deliver(wrong);
    assert.equal(typo.status,400);
    assert.match(typo.error,field);
  }
  // A sender's clock may run a little ahead; the enquiry is recorded as it arrives.
  const soon = enquiry('soon@shop.example.test',{consent:{text:wording,at:ahead(4)}},{occurredAt:ahead(4)});
  assert.equal((await deliver(soon)).linked,true);
  assert.equal((await find(soon.eventId)).can_answer,true);
  assert.ok((await find(soon.eventId)).sent_at<=new Date().toISOString());
  // Nothing a sender adds can claim a record or Orbit's own form evidence.
  assert.equal((await deliver(enquiry('typo@shop.example.test',{},{contactBasis:{kind:'inquiry'}}))).status,400);

  // The customer replies; answering that reply stays possible.
  const asking = await question(person(found),{reference:sends[1].headers['Message-ID'],email:asked.email});
  const next = await send(args(person(found),calls.find(item=>item.data).data,await draft(person(found)),asking));
  assert.equal(next.data?.state,'accepted',next.code);

  // The customer books, then the seller closes the deal.
  const booking = {eventId:key(),type:'meeting.booked',subject:'Meeting booked',occurredAt:new Date().toISOString(),email:asked.email};
  assert.equal((await deliver(booking)).linked,true);
  assert.equal((await outcome(asked.eventId)).state,'booked');
  await operator('records/opportunity/'+found.opportunity_ids[0]+'/lifecycle',{state:'won',reason:'Booked a course'});
  assert.deepEqual([(await outcome(asked.eventId)).state,(await find(asked.eventId)).state],['won','won']);

  // Without the agreed words and their time there is no permission, and nothing is lost.
  const bare = {eventId:key(),type:'form.submitted',occurredAt:at,email:'silent@shop.example.test'};
  const silent = [bare,enquiry('unsaid@shop.example.test',{consent:undefined}),enquiry('undated@shop.example.test',{consent:{text:wording}}),
    enquiry('wordless@shop.example.test',{consent:{at}})];
  for (const body of silent) {
    assert.equal((await deliver(body)).linked,true,body.email);
    const declined = await find(body.eventId);
    assert.equal(declined.opportunity_ids.length,1);
    assert.match(declined.why_not,/agreed to and when/);
    await refused(declined);
  }
  // An address Orbit cannot send to is kept as sent for a person, never refused.
  for (const address of ['smith&sons@shop.example.test','jürgen@shop.example.test','reader@shop.'+'xn--zckzah','not an address']) {
    const odd = enquiry(address);
    assert.match((await deliver(odd)).held,/cannot send email/,address);
    const shown = await find(odd.eventId);
    assert.deepEqual([shown.state,shown.can_answer],['held',false]);
    assert.equal((await done('enquiries.read',{id:shown.id},'signals:read')).enquiry.email,address);
    assert.ok((await operator('sources/unlinked')).signals.some(signal=>signal.email===address));
  }
  // With only what an enquiry cannot exist without, there is nobody to answer: a person finds out who it is from.
  const nameless = {eventId:key(),type:'form.submitted',occurredAt:at,data:{phone:'312 555 0123'}};
  assert.match((await deliver(nameless)).held,/without an email address/);
  const caller = await find(nameless.eventId);
  assert.equal(caller.can_answer,false);
  assert.equal((await done('enquiries.read',{id:caller.id},'signals:read')).enquiry.phone,'312 555 0123');
  // A person links it; without an address it still permits no email.
  await operator('sources/unlinked/'+caller.id+'/link',{type:'contact',id:found.contact_id});
  assert.match((await find(nameless.eventId)).why_not,/without an email address Orbit can send to/);
  assert.deepEqual((await outcomes(asked.eventId,bare.eventId,never)).outcomes.map(item=>item.state),['won','received','unknown']);

  // Someone who opted out stays opted out; the new enquiry is still there for a person.
  const stopped = enquiry('stopped@shop.example.test');
  await deliver(stopped);
  const early = await draft(person(await find(stopped.eventId)));
  await deliver({eventId:key(),type:'email.unsubscribed',subject:'Unsubscribed',occurredAt:new Date().toISOString(),email:stopped.email});
  const again = enquiry(stopped.email);
  assert.equal((await deliver(again)).linked,true);
  const kept = await find(again.eventId);
  assert.match(kept.why_not,/Do not contact/);
  await refused(kept,early);

  // Two open deals still permit one answer in all.
  const twice = enquiry('twice@shop.example.test');
  await deliver(twice);
  const one = await find(twice.eventId), {pipelines} = await done('pipelines.list',{},'records:read');
  await done('records.create',{kind:'opportunity',record:{title:'Second deal',stage_id:pipelines[0].stages[0].id,value_cents:0,
    contact_ids:[one.contact_id],primary_contact_id:one.contact_id},idempotency_key:key()},'records:write');
  const both = enquiry(twice.email);
  await deliver(both);
  const wide = await find(both.eventId);
  assert.equal(wide.opportunity_ids.length,2);
  const [left,right] = await Promise.all(wide.opportunity_ids.map(id=>draft({...person(wide),opportunityId:id})));
  assert.equal((await contact(reply(wide,left))).data?.state,'accepted');
  assert.equal((await contact(reply(wide,right))).code,'resource_unavailable');

  // Company approval holds the answer; switching the source off while it waits withdraws it.
  const waiting = enquiry('waiting@shop.example.test');
  await deliver(waiting);
  const ready = await find(waiting.eventId), prepared = await draft(person(ready));
  await adopt(heldPolicy());
  async function hold() {
    const input = reply(ready,prepared), held = await contact(input);
    assert.ok(held.requestState,held.code);
    const approval = '/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
    const {approval:{revision,summary_sha256}} = await (await native(approval)).json();
    return async () => {
      // The owner approves.
      assert.equal((await native(approval+'/approve',{revision,summary_sha256})).status,200);
      return contact(input,held.requestState);
    };
  }
  const total = sends.length, approve = await hold();
  await settings({enabled:false});
  assert.equal((await approve()).data,undefined);
  assert.equal((await deliver(enquiry('off@shop.example.test'))).status,403);
  await settings({enabled:true});
  await settings({websiteEnquiries:false});
  assert.equal((await contact(reply(ready,prepared))).code,'resource_unavailable');
  await settings({websiteEnquiries:true});
  assert.equal(sends.length,total);
  assert.equal((await (await hold())()).data?.state,'accepted');
  assert.equal(sends.length,total+1);

  // An address that fits two contacts waits in Review instead of being guessed.
  await adopt();
  const matched = enquiry('merged@shop.example.test');
  await worker.restart(async db => {
    // Stand in for an old merge: the address is a retired alias of one contact and the current key of another.
    const now = new Date().toISOString(), survivor = one.contact_id;
    await db.prepare("INSERT INTO contacts(id,name,email,email_key,contactability,created_at,updated_at) VALUES('01K000000000000000000000AA','Other',?1,?1,'contactable',?2,?2)").bind(matched.email,now).run();
    await db.prepare("INSERT INTO record_aliases VALUES('contact',?,?,?,?)").bind(matched.email,survivor,key(),now).run();
  });
  const held = await deliver(matched);
  assert.equal(held.linked,false);
  assert.match(held.held,/more than one contact/);
  assert.equal((await outcome(matched.eventId)).state,'held');
  const unsure = (await list()).find(item=>item.enquiry_id===matched.eventId);
  assert.equal(unsure.can_answer,false);
  assert.match(unsure.why_not,/Review/);
  assert.ok((await operator('sources/unlinked')).signals.some(signal=>signal.id===unsure.id));

  // Neither replay nor a new event ID and time can restore the erased address.
  const gone = enquiry('gone@shop.example.test'), people = async () => (await operator('records/contact?q=gone%40shop.example.test')).records;
  assert.equal((await deliver(gone)).linked,true);
  const [leaving] = await people();
  assert.equal((await native('/api/v1/records/contact/'+leaving.id,{confirmed:true},'DELETE')).status,200);
  const resent = await deliver(gone);
  assert.deepEqual([resent.status,resent.id,resent.erased],[201,null,true]);
  assert.deepEqual(await people(),[]);
  const afterErasure=await deliver(enquiry('GONE@shop.example.test'));
  assert.deepEqual([afterErasure.status,afterErasure.id,afterErasure.erased],[201,null,true]);
  assert.deepEqual(await people(),[]);
  assert.equal((await deliver(enquiry('another@shop.example.test'))).linked,true);

  // Stop ends the agent's access and its answers.
  await worker.stop();
  assert.equal((await call('orbit.enquiries.list',{},'signals:read')).status,401);
  assert.equal((await contact(reply(ready,prepared))).status,401);
  console.log('PASS signed website enquiry: found, answered once, held, stopped, withdrawn and read back by its own id');
} finally { await worker.dispose(); }
