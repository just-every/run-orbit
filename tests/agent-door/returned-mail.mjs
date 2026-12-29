// After build: pnpm exec tsx tests/agent-door/returned-mail.mjs
// An email that came back and a form that closed: nobody may keep waiting for an answer that cannot come. Fictional people only.
import assert from 'node:assert/strict';
import {lab,key} from './conversation-lab.mjs';
import {eml} from '../support/capture-mail.ts';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';

const {worker,sends,draft,done,lead,operator,mail} = await lab(), {call,adopt,native,request} = worker;
const contact = (person,saved,state) => call('orbit.prospects.contact',{id:saved.id,revision:saved.revision,evidence_id:person.firstEmailEvidenceId,idempotency_key:'send-'+saved.id},'outreach:send',state);
const deal = async person => (await done('records.read',{kind:'opportunity',id:person.opportunityId},'records:read')).fields;
const contactability = async person => (await operator('records/contact/'+person.contactId)).record.contactability;
const state = async (person,id) => (await done('drafts.read',{opportunity_id:person.opportunityId,contact_id:person.contactId},'drafts:read')).messages.find(message=>message.id===id).state;
async function sent(person) {
  const saved = await draft(person), answer = await contact(person,saved);
  assert.equal(answer.data?.state,'accepted',answer.code);
  assert.equal((await deal(person)).queue_reason,'Awaiting customer response');
  return {id:answer.data.id,email:saved.recipientEmail,reference:sends.at(-1).headers['Message-ID']};
}
const returned = (message,fields={}) => call('orbit.outreach.record_returned',{message_id:message.id,email:message.email,status:'5.1.1',reason:'550 5.1.1 User unknown',idempotency_key:key(),...fields},'records:write');
/** The delivery report a mail system puts in the company's inbox. */
const report = (message,status='5.1.1') => eml({From:'Mail Delivery System <mailer-daemon@mx.example.test>',To:'seller@orbit.example.test',Subject:'Undelivered Mail Returned to Sender',Date:new Date().toUTCString(),
  'Message-ID':`<${key()}@mx.example.test>`,'MIME-Version':'1.0','Content-Type':'multipart/report; report-type=delivery-status; boundary="report"'},
  ['--report','Content-Type: text/plain','','Your message could not be delivered.','','--report','Content-Type: message/delivery-status','','Reporting-MTA: dns; mx.example.test','',`Final-Recipient: rfc822; ${message.email}`,
    'Action: failed',`Status: ${status}`,status[0]==='5'?'Diagnostic-Code: smtp; 550 5.1.1 User unknown':'Diagnostic-Code: smtp; 450 Mailbox full','','--report','Content-Type: text/rfc822-headers','',`Message-ID: ${message.reference}`,`To: ${message.email}`,'','--report--'].join('\n'));

try {
  // The company's own rule names customer sends, so the first emails here need no yes.
  const policy = autonomousPolicy();
  await adopt({...policy,rules:[...policy.rules,{id:'sends',class:'external',do:'autonomous'}]});

  // The agent read the returned mail and says which message it was.
  const wrong = await lead(), first = await sent(wrong), stranger = await lead(), other = await sent(stranger);
  assert.equal((await returned({...first,email:other.email})).code,'invalid_arguments');
  assert.equal((await returned({...first,id:'unknown-message'})).code,'resource_unavailable');
  assert.equal((await deal(wrong)).queue_reason,'Awaiting customer response');
  const {data} = await returned(first);
  assert.deepEqual([data.state,data.changed,data.stopped],['bounced',true,true]);
  assert.deepEqual([(await deal(wrong)).queue_state,(await deal(wrong)).queue_reason],['now','Delivery problem']);
  assert.equal(await contactability(wrong),'do_not_contact');
  assert.equal(await state(wrong,first.id),'bounced');
  assert.equal((await returned(first)).data.changed,false);
  assert.ok((await operator('opportunities/now')).opportunities.some(item=>item.id===wrong.opportunityId),'the owner sees the deal on NOW');

  // The call that settles it is finished after the deal closes, and a closed deal takes no new work.
  const target = `opportunities/${wrong.opportunityId}/handoffs/call`, {operator_id} = (await done('start.read',{},'records:read')).you;
  const task = async status => {
    const {revision,audienceRevision} = await done('handoffs.read',{target},'handoffs:read');
    return call('orbit.handoffs.upsert',{target,source_revision:revision,audience_revision:audienceRevision,idempotency_key:key(),
      content:{title:'Ask for the right address',description:'By phone.',assigneeId:operator_id,dueAt:null,status}},'handoffs:write');
  };
  assert.ok((await task('open')).data);
  const {ref} = await done('records.read',{kind:'opportunity',id:wrong.opportunityId},'records:read');
  await done('opp.lifecycle',{id:ref.id,state:'lost',reason:'Found somebody else',expected_revision:ref.revision,idempotency_key:key()},'records:write');
  assert.ok((await task('completed')).data,'the open task can be finished');
  assert.equal((await task('open')).code,'invalid_arguments');

  // A full mailbox is temporary: the owner hears of it and the person stays reachable.
  assert.deepEqual([(await returned(other,{status:'4.2.2',reason:'Mailbox full'})).data.stopped,await contactability(stranger)],[false,'contactable']);
  assert.equal((await deal(stranger)).queue_reason,'Delivery problem');

  const permanent = (await returned(other)).data;
  assert.deepEqual([permanent.changed,permanent.stopped,await contactability(stranger)],[true,true,'do_not_contact']);
  const repeat = (await returned(other)).data;
  assert.deepEqual([repeat.changed,repeat.stopped],[false,true]);
  assert.equal((await returned(other,{status:'4.2.2',reason:'Mailbox full'})).data.changed,false);

  // A deal draft uses the other mail store. Read the actual saved failure in
  // each after a restart, including a report received through both doors.
  const ordinary = await lead(), fourth = await mail.approve(ordinary);
  assert.equal((await returned(fourth,{status:'4.2.2',reason:'Mailbox full'})).data.stopped,false);
  const inbound = new FormData();
  inbound.append('files',new File([report(fourth)],'permanent.eml'));
  assert.equal((await (await native('/api/v1/capture/imports',inbound)).json()).summary.attached,1);
  assert.equal(await contactability(ordinary),'do_not_contact');
  assert.equal((await returned(fourth)).data.changed,false);
  await worker.restart(async db=>{
    for(const [table,message] of [['record_mail_outbound_messages',other],['outbound_messages',fourth]]){
      assert.match(await db.prepare(`SELECT failure FROM ${table} WHERE id=? AND state='bounced'`).bind(message.id).first('failure'),/^5\.1\.1 .*User unknown/);
      assert.equal(await db.prepare("SELECT count(*) n FROM audit_entries WHERE action='message.returned' AND entity_id=?").bind(message.id).first('n'),2);
    }
  });
  assert.equal(await contactability(stranger),'do_not_contact');
  for(const [person,message] of [[stranger,other],[ordinary,fourth]]){
    assert.equal(await contactability(person),'do_not_contact');
    for(const fields of [{},{status:'4.2.2',reason:'Mailbox full'}]){
      const {data}=await returned(message,fields);
      assert.deepEqual([data.changed,data.stopped,await contactability(person)],[false,true,'do_not_contact']);
    }
  }
  assert.equal(sends.length,3,'Reopening and replaying reports must never send another message');
  assert.deepEqual((await done('stops.read',{},'stops:read')).stops,[],'Delivery problems are not personal refusals');

  // The owner gives Orbit the returned mail itself.
  const uploaded = await lead(), third = await sent(uploaded), form = new FormData();
  const temporary = new FormData();
  temporary.append('files',new File([report(third,'4.2.2')],'temporary.eml'));
  assert.equal((await (await native('/api/v1/capture/imports',temporary)).json()).summary.attached,1);
  assert.equal(await contactability(uploaded),'contactable');
  form.append('files',new File([report(third)],'returned.eml'));
  const {summary} = await (await native('/api/v1/capture/imports',form)).json();
  assert.equal(summary.attached,1,JSON.stringify(summary));
  assert.equal(await state(uploaded,third.id),'bounced');
  assert.equal(await contactability(uploaded),'do_not_contact');
  assert.equal((await deal(uploaded)).queue_state,'now');

  // A published form that company policy has closed says so to the agent and on the owner's NOW.
  const open = {maxRecords:null,expiresAt:null}, words = 'Tell us what you need.';
  const saved = await done('forms.create',{form:{title:'Write to us',fields:[{id:'email',label:'Your email',required:true}],consentWording:null,createOpportunity:true,assignment:{mode:'unassigned',operatorIds:[]}},
    landing:{title:'Contact',heading:'Contact us',paragraphs:[words]},idempotency_key:key()},'forms:write');
  const {operationId} = await done('forms.compile',{formId:saved.id,revision:saved.revision,reviewedHash:saved.hash,slug:'write-to-us',...open,idempotency_key:key()},'forms:write');
  const publish = async id => {
    const view = await done('forms.inspect',{operationId},'forms:read');
    return call('orbit.forms.publish',{operationId,state:view.state,authorityId:view.authorityId,artifactHash:view.hash,formRevision:view.formRevision,capture:open,idempotency_key:id},'forms:publish');
  };
  const closed = async () => ({page:(await request('/p/write-to-us')).status,owner:(await operator('workbench/onboarding')).closedForms.map(item=>item.title),
    agent:(await done('start.read',{},'records:read')).next.filter(step=>step.tool==='orbit.forms.inspect').length});
  assert.equal((await publish('publish')).data?.state,'published');
  assert.deepEqual(await closed(),{page:200,owner:[],agent:0});
  await adopt(heldPolicy());
  assert.deepEqual(await closed(),{page:404,owner:['Write to us'],agent:1});

  // What the owner is asked to approve reads as the page itself.
  const approval = async held => (await (await native('/agents/api/approvals/'+held.meta['com.runeditrun/approval'].id)).json()).approval;
  const page = await publish('again'), review = await approval(page);
  assert.ok(review.summary.items.includes('Text: '+words));
  assert.ok(review.summary.items.includes('Asks for “Your email”, required, saved on the contact as email'));
  assert.equal((await native('/agents/api/approvals/'+review.id+'/approve',{revision:review.revision,summary_sha256:review.summary_sha256})).status,200);
  assert.deepEqual(await closed(),{page:200,owner:[],agent:0});
  assert.equal(sends.length,4,'Only the four original messages reach the fake transport');
  console.log('PASS returned mail reaches the owner, a closed form is told, and approvals read as written');
} finally { await worker.dispose(); }
