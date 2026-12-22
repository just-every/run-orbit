// A signed enquiry from another website tool becomes one contact, one deal and one permitted answer.
// The agent starts from orbit.enquiries.list. Steps that belong to the owner, the sending tool or the customer say so.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,operator,draft,done,send,args,question} = trial;
const {request,native,call,adopt} = worker;
const wording = 'Reply to me by email about this question. This does not subscribe me to anything.';
const source = key(), base = '/api/v1/signals/'+source;
let secret;

// The sending tool's part: sign the exact body, or the exact method and path.
function headers(signed) {
  const time = String(Math.floor(Date.now()/1000));
  return {'X-Orbit-Timestamp':time,'X-Orbit-Signature':createHmac('sha256',secret).update(time+'.'+signed).digest('hex')};
}
async function deliver(body) {
  const response = await request(base,body,headers(JSON.stringify(body)));
  return {status:response.status,...await response.json()};
}
async function outcome(id) {
  const path = base+'/enquiries/'+id, response = await request(path,undefined,headers('GET '+path));
  return {status:response.status,...await response.json()};
}
const enquiry = (email,data={},top={}) => ({eventId:key(),type:'form.submitted',subject:'Question from the courses page',
  occurredAt:new Date().toISOString(),email,...top,data:{name:'Reader',message:'Do you run evening courses?',
    page:'https://site.example.test/courses',campaign:{campaign:'autumn',source:'newsletter'},agreed:{wording,accepted:true},
    marketing:{choices:[{channel:'email',granted:true,wording:'Send me news.'}]},...data}});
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
  await adopt();
  // The owner connects a source, first without marking it.
  secret = (await (await native('/api/v1/sources/'+source,{name:'Company website',enabled:true},'PUT')).json()).secret;
  const before = await deliver(enquiry('before@shop.example.test'));
  assert.equal(before.status,201);
  assert.equal(before.linked,false);
  assert.equal(await count('contact'),0);
  assert.deepEqual(await list({state:'all'}),[]);
  assert.equal((await outcome(key())).status,403);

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
  assert.deepEqual(found.campaign,asked.data.campaign);
  assert.equal(found.opportunity_ids.length,1);
  const {events} = await done('events.list',{},'events:read signals:read records:read');
  assert.ok(events.some(event=>event.type==='enquiry.received'&&event.uri==='orbit://signals/'+found.id));
  const {enquiry:read} = await done('enquiries.read',{id:found.id},'signals:read');
  assert.equal(read.message,asked.data.message);
  assert.deepEqual(read.agreed,asked.data.agreed);
  assert.deepEqual(read.marketing,asked.data.marketing);
  const saved = await draft(person(found)), first = await contact(reply(found,saved));
  assert.equal(first.data?.state,'accepted',first.code);
  assert.equal(sends.length,1);
  assert.deepEqual(sends[0].personalizations[0].to.map(to=>to.email),[asked.email]);
  assert.equal((await contact(reply(found,await draft(person(found))))).code,'resource_unavailable');
  assert.equal((await send(args(person(found),first.data,await draft(person(found))))).code,'resource_unavailable','no unanswered second touch');
  assert.deepEqual(await list(),[]);
  const answered = await outcome(asked.eventId);
  assert.deepEqual([answered.state,answered.answer.status,answered.answer.by],['answered','accepted','orbit']);
  assert.ok(!JSON.stringify(answered).includes(asked.email));
  const path = base+'/enquiries/'+asked.eventId;
  assert.equal((await request(path)).status,401);
  assert.equal((await request(path,undefined,headers('GET '+base+'/enquiries/other'))).status,401);
  assert.equal((await outcome(key())).status,404);

  // The same enquiry again makes nothing new; different content under its id is refused.
  const size = [await count('contact'),await count('opportunity')];
  assert.equal((await deliver(asked)).replayed,true);
  assert.equal((await deliver({...asked,subject:'Changed'})).status,409);
  assert.deepEqual([await count('contact'),await count('opportunity')],size);
  const typo = await deliver(enquiry('typo@shop.example.test',{agred:true}));
  assert.equal(typo.status,400);
  assert.match(typo.error,/agred/);
  // Nothing a sender adds can claim a record or Orbit's own form evidence.
  assert.equal((await deliver(enquiry('typo@shop.example.test',{},{contactBasis:{kind:'inquiry'}}))).status,400);

  // The customer replies; answering that reply stays possible.
  const asking = await question(person(found),{reference:sends[0].headers['Message-ID'],email:asked.email});
  const next = await send(args(person(found),first.data,await draft(person(found)),asking));
  assert.equal(next.data?.state,'accepted',next.code);

  // The customer books, then the seller closes the deal.
  const booking = {eventId:key(),type:'meeting.booked',subject:'Meeting booked',occurredAt:new Date().toISOString(),email:asked.email};
  assert.equal((await deliver(booking)).linked,true);
  assert.equal((await outcome(asked.eventId)).state,'booked');
  await operator('records/opportunity/'+found.opportunity_ids[0]+'/lifecycle',{state:'won',reason:'Booked a course'});
  assert.deepEqual([(await outcome(asked.eventId)).state,(await find(asked.eventId)).state],['won','won']);

  // Without accepted words there is no permission, and nothing is lost.
  const silent = enquiry('silent@shop.example.test',{agreed:{wording,accepted:false}});
  assert.equal((await deliver(silent)).linked,true);
  const declined = await find(silent.eventId);
  await refused(declined);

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

  // Stop ends the agent's access and its answers.
  await worker.stop();
  assert.equal((await call('orbit.enquiries.list',{},'signals:read')).status,401);
  assert.equal((await contact(reply(ready,prepared))).status,401);
  console.log('PASS signed website enquiry: found, answered once, held, stopped, withdrawn and read back by its own id');
} finally { await worker.dispose(); }
