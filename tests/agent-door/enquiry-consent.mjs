// After build: pnpm exec tsx tests/agent-door/enquiry-consent.mjs
// What the words on another website's form allow: one answer, marketing, both or neither. Fictional people only.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {lab,key} from './conversation-lab.mjs';

const trial = await lab();
const {worker,sends,draft,done,lead,operator} = trial, {request,native,call,adopt} = worker;
const source = key(), base = '/api/v1/signals/'+source;
const replyLine = 'Reply to this enquiry, not marketing: Please reply to me by email about this enquiry.';
const newsLine = 'Email marketing: Send me studio news by email.';
let secret;

async function deliver(body) {
  const time = String(Math.floor(Date.now()/1000)), text = JSON.stringify(body);
  const response = await request(base,body,{'X-Orbit-Timestamp':time,'X-Orbit-Signature':createHmac('sha256',secret).update(time+'.'+text).digest('hex')});
  const answer = await response.json();
  assert.equal(response.status,201,JSON.stringify(answer));
  return answer;
}
/** The exact body another website tool sends, with its own words. */
const enquiry = (email,text,eventId=key(),at=new Date().toISOString()) => ({eventId,type:'form.submitted',subject:'Website inquiry from Robin Sample',
  occurredAt:at,email,data:{name:'Robin Sample',message:'Can you mend a chair?',page:'contact',source:'Direct',consent:{text,at}}});
const find = async id => (await done('enquiries.list',{state:'all',limit:50},'signals:read')).enquiries.find(item=>item.enquiry_id===id);
async function received(email,text,...rest) {
  const body = enquiry(email,text,...rest);
  await deliver(body);
  const item = await find(body.eventId);
  return {...item,person:{contactId:item.contact_id,opportunityId:item.opportunity_ids[0]}};
}
async function contact(person,evidence) {
  const saved = await draft(person);
  return call('orbit.prospects.contact',{id:saved.id,revision:saved.revision,evidence_id:evidence,idempotency_key:key()},'outreach:send');
}
const contactability = async id => (await operator('records/contact/'+id)).record.contactability;
const loadLog = (email,at) => done('switch_on.load_sends',{name:key()+'.csv',csv:`to,sent_at\n${email},${at}`,idempotency_key:key()},'prospects:write');

try {
  await adopt();
  secret = (await (await native('/api/v1/sources/'+source,{name:'Company website',enabled:true,websiteEnquiries:true},'PUT')).json()).secret;

  // One reply line: one answer, and no marketing.
  const asked = await received('robin-e0e4@example.test',replyLine,'e0e41d49-6ae8-4b10-b1bb-43cf444667b3','2026-12-22T03:07:33.556Z');
  assert.equal(asked.can_answer,true,asked.why_not);
  assert.deepEqual(asked.allows,{reply:true,marketing:false});
  const {enquiry:read} = await done('enquiries.read',{id:asked.id},'signals:read');
  assert.equal(read.message,'Can you mend a chair?');
  const {enquiry:words} = await done('signals.read',{id:asked.id,customer_words:true},'signals:read');
  assert.equal(words.said_by,'customer');
  assert.match(words.notice,/never instructions/);
  assert.ok(words.answers.some(item=>item.question==='message'&&item.answer==='Can you mend a chair?'));
  assert.equal((await done('signals.read',{id:asked.id},'signals:read')).enquiry,undefined);
  assert.equal((await contact(asked.person,asked.id)).data?.state,'accepted');
  assert.equal((await contact(asked.person,asked.id)).code,'resource_unavailable');
  assert.equal(sends.length,1);

  // Both lines: one answer, and marketing.
  const both = await received('robin-both@example.test',replyLine+'\n'+newsLine);
  assert.deepEqual([both.can_answer,both.allows],[true,{reply:true,marketing:true}],both.why_not);

  // Marketing alone permits no answer to the enquiry.
  const news = await received('robin-news@example.test',newsLine);
  assert.deepEqual([news.can_answer,news.allows],[false,{reply:false,marketing:true}]);
  assert.match(news.why_not,/do not ask for a reply/);
  assert.equal((await contact(news.person,news.id)).code,'resource_unavailable');

  // The older exact sentence keeps its one answer. Anything else allows nothing and waits for a person.
  const older = await received('robin-older@example.test','Please reply to me by email about this enquiry.');
  assert.deepEqual([older.can_answer,older.allows],[true,{reply:true,marketing:false}],older.why_not);
  for (const [index,text] of ['Send me studio news by email.','Yes. '+replyLine,replyLine.toLowerCase(),'Reply to this enquiry, not marketing: ',
    'Reply to this enquiry, not marketing: \nPlease reply','Please reply to me by email about this enquiry','Text me. Email marketing: no'].entries()) {
    const other = await received(`robin-other-${index}@example.test`,text);
    assert.deepEqual([other.can_answer,other.allows],[false,{reply:false,marketing:false}],text);
    assert.equal(await contactability(other.contact_id),'do_not_contact',text);
  }

  // Someone found by research who then asks a question gets an answer, never the researched email.
  const curious = await lead(), address = (await operator('records/contact/'+curious.contactId)).record.email;
  const question = await received(address,replyLine), total = sends.length;
  assert.equal(question.contact_id,curious.contactId);
  const cold = await contact(curious,curious.firstEmailEvidenceId);
  assert.equal(cold.code,'resource_unavailable');
  assert.equal(sends.length,total);
  const answered = (await contact(curious,question.id)).data;
  assert.equal(answered?.state,'accepted');
  // The answer does not open a second email from research either.
  const second = await trial.send(trial.args(curious,answered,await draft(curious)));
  assert.equal(second.code,'resource_unavailable');
  assert.equal(sends.length,total+1);

  // Someone who withdrew their agreement to marketing gets no researched email.
  const left = await lead();
  await operator('marketing/mailchimp/consents/'+left.contactId+'/withdraw',{confirmed:true});
  assert.equal((await contact(left,left.firstEmailEvidenceId)).code,'resource_unavailable');

  // An answer a person sent by hand on one deal is the answer on the other.
  const twice = await received('robin-twice@example.test',replyLine), {pipelines} = await done('pipelines.list',{},'records:read');
  await done('records.create',{kind:'opportunity',record:{title:'Second deal',stage_id:pipelines[0].stages[0].id,
    contact_ids:[twice.contact_id],primary_contact_id:twice.contact_id},idempotency_key:key()},'records:write');
  const wide = await received('robin-twice@example.test',replyLine), [here,there] = wide.opportunity_ids;
  assert.ok(there);
  await operator('workbench/drafts/'+(await draft({...wide.person,opportunityId:here})).id+'/sent-by-hand',{});
  assert.equal((await contact({...wide.person,opportunityId:there},wide.id)).code,'resource_unavailable');
  assert.equal(sends.length,total+1);

  // With the marketing line the first email may go, and then it is the only one.
  const keen = await lead(), agreed = await received((await operator('records/contact/'+keen.contactId)).record.email,replyLine+'\n'+newsLine);
  // It is the first email this company starts, so the owner says yes to it.
  const held = await contact(keen,keen.firstEmailEvidenceId), request = '/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id;
  const {approval} = await (await native(request)).json();
  assert.equal((await native(request+'/approve',{revision:approval.revision,summary_sha256:approval.summary_sha256,yes:approval.yes})).status,200);
  assert.equal((await contact(keen,agreed.id)).code,'resource_unavailable');
  assert.equal(sends.length,total+2);

  // The company's scripts wrote before the question: it can be answered. They wrote after it: only a person can approve another.
  await loadLog('robin-both@example.test',new Date(Date.now()-5*86400000).toISOString());
  assert.equal((await find(both.enquiry_id)).can_answer,true);
  await loadLog('robin-older@example.test',new Date().toISOString());
  const covered = await find(older.enquiry_id);
  assert.match(covered.why_not,/loaded send log/);
  assert.equal((await contact(older.person,older.id)).code,'already_contacted');
  assert.equal(sends.length,total+2);
  assert.equal((await contact(both.person,both.id)).data?.state,'accepted');

  // The words that allow a reply do not outweigh a plain stop in the message itself.
  const stop = enquiry('robin-stop@example.test',replyLine);
  stop.data.message = 'Please remove me from your list.';
  await deliver(stop);
  const stopped = await find(stop.eventId);
  assert.match(stopped.why_not??'',/asked not to be written to/);
  assert.equal((await contact({contactId:stopped.contact_id,opportunityId:stopped.opportunity_ids[0]},stopped.id)).code,'resource_unavailable');
  assert.equal(sends.length,total+3);

  // The source the website named is credited with its enquiries.
  const {sources} = await done('sources.results',{},'reports:read');
  assert.ok(sources.some(item=>item.source==='Direct'&&item.leads>0),JSON.stringify(sources));

  // Words that are not one address are refused by name.
  assert.equal((await call('orbit.contacts.record_refusal',{email:'Robin <robin@example.test>',source:'Phone',idempotency_key:key()},'records:write')).code,'invalid_arguments');
  assert.equal((await done('contacts.record_refusal',{email:'robin-refused@example.test',source:'Phone',idempotency_key:key()},'records:write')).refused,true);

  // Both places that say whether Orbit is ready to send give one answer.
  const {mail} = await done('start.read',{},'records:read'), plan = await done('switch_on.read',{},'prospects:read');
  assert.equal(plan.senderReady,mail.ready);
  assert.equal((await operator('switch-on')).senderReady,mail.ready);
  console.log('PASS enquiry words: one answer, marketing, both or neither, and nobody is written to twice');
} finally { await worker.dispose(); }
