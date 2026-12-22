// After build: pnpm exec tsx tests/agent-door/first-email-yes.mjs
// The owner's one yes to first emails, on the emitted Worker: what the agent is told before it calls, the page the
// owner reads, No, yes, later emails without asking, take back, and a stricter policy that keeps deciding.
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key} from './conversation-lab.mjs';

const {worker,sends,draft,done,lead} = await lab(), {native,sendCall,agentPost} = worker;
const said = (step,value) => console.log(`${step} | emails sent ${sends.length} | ${value}`);
const permission = async () => (await done('start.read',{},'records:read')).first_email;
const page = async path => (await (await native(path)).text()).replace(/<(script|style)[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

/** The agent's own step: one saved draft for one researched person, submitted once. */
async function submit(person) {
  const saved = await draft(person), args = {id:saved.id,revision:saved.revision,evidence_id:person.firstEmailEvidenceId,idempotency_key:key()};
  const send = async () => {
    const {result} = await (await sendCall('orbit.prospects.contact',args,'outreach:send')).json(), meta = result._meta;
    return {data:result.isError ? undefined : result.structuredContent,code:meta['com.runeditrun/error']?.code,request:meta['com.runeditrun/approval']?.id,
      receipt:meta['com.runeditrun/receipt'],text:result.content?.[0]?.text??''};
  };
  return {...await send(),again:send};
}
/** The owner's step: read the page and answer with what it showed. */
async function owner(id,action) {
  const path = '/agents/api/approvals/'+id, {approval} = await (await native(path)).json();
  const answer = {revision:approval.revision,summary_sha256:approval.summary_sha256,yes:approval.yes};
  assert.equal((await agentPost(path+'/'+action,answer)).status,403);
  return {approval,answer:() => native(path+'/'+action,answer)};
}

try {
  await worker.adopt();
  assert.equal((await permission()).state,'first_asks');
  said('open policy, before any call',(await permission()).explanation);

  const no = await submit(await lead());
  assert.ok(no.request,no.code+' '+no.text);
  said('first contact held',no.text);
  assert.equal((await (await owner(no.request,'reject')).answer()).status,200);
  assert.equal((await no.again()).code,'approval_rejected');
  assert.equal(sends.length,0);
  said('owner says No',(await no.again()).code);

  const yes = await submit(await lead());
  assert.ok(yes.request);
  const shown = await page('/agents/approvals/'+yes.request);
  assert.match(shown,/Your yes sends this email and lets .* until you take it back on the Agents page under Standing approvals\./);
  said('owner reads on the page',/Your yes sends[^.]*\./.exec(shown)[0]);
  const approve = await owner(yes.request,'approve');
  await Promise.all([approve.answer(),approve.answer()]);
  assert.equal((await yes.again()).data?.state,'accepted');
  assert.equal(sends.length,1);
  said('owner says yes, twice','sent once');

  assert.equal((await permission()).state,'allowed');
  const second = await submit(await lead());
  assert.equal(second.data?.state,'accepted',second.code+' '+second.text);
  assert.equal(sends.length,2);
  said('second contact','sent without asking, receipt '+JSON.stringify(second.receipt));

  const {standing:[row]} = await (await native('/agents/api/standing')).json();
  assert.equal(second.receipt.standing_approval,row.id);
  assert.match(await page('/agents'),/Standing approvals First emails/);
  assert.match(await page('/agents/standing/'+row.id),/Your agents can do this without asking you\./);
  assert.notEqual((await agentPost('/agents/api/standing/'+row.id+'/take-back',{})).status,200);
  assert.equal((await native('/agents/api/standing/'+row.id+'/take-back',{})).status,200);
  assert.match(await page('/agents/standing/'+row.id),/Taken back .* The next one asks you again, unless your company policy decides these itself\./);
  const person = await lead(), third = await submit(person);
  assert.ok(third.request);
  assert.equal(sends.length,2);
  said('taken back, next contact','held again');

  // A policy rule that names customer sends and lets them run is the owner's yes already. The bare "*" is not.
  const open = autonomousPolicy();
  await worker.adopt({...open,rules:[...open.rules,{id:'sends',class:'external',do:'autonomous'}]});
  assert.equal((await permission()).state,'allowed');
  const named = await submit(person);
  assert.equal(named.data?.state,'accepted',named.code+' '+named.text);
  assert.equal(named.receipt,undefined);
  assert.equal(sends.length,3);
  said('same contact, with a rule that lets external sends run','sent without asking');

  // A policy that asks each time decides by itself: its own request, no lasting yes.
  await worker.adopt(heldPolicy());
  assert.equal((await permission()).state,'each_asks');
  for (const count of [4,5]) {
    const each = await submit(await lead());
    assert.ok(each.request);
    assert.doesNotMatch(await page('/agents/approvals/'+each.request),/Your yes sends/);
    assert.equal((await (await owner(each.request,'approve')).answer()).status,200);
    assert.equal((await each.again()).data?.state,'accepted');
    assert.equal(sends.length,count);
    said('policy asks each time','held, approved, sent');
  }
  const {standing} = await (await native('/agents/api/standing')).json();
  assert.ok(standing.every(item=>item.revoked_at));

  // A daily cap decides by itself too: it lets its number through and asks past it.
  await worker.adopt({...open,rules:[...open.rules,{id:'cap',class:'external',seed:'orbit',do:'autonomous',max_per_day:sends.length+1},
    {id:'past',class:'external',do:'approval',approver:['role:owner'],wait:'PT1H'}]});
  said('daily cap, before any call',(await permission()).explanation);
  assert.equal((await permission()).state,'allowed');
  const within = await submit(await lead());
  assert.equal(within.data?.state,'accepted',within.code+' '+within.text);
  assert.equal(within.receipt,undefined);
  const past = await submit(await lead());
  assert.ok(past.request,past.code+' '+past.text);
  assert.equal(sends.length,6);
  said('daily cap','one inside the cap sent, the next held by the policy');

  await worker.stop();
  assert.ok((await (await sendCall('orbit.start.read',{},'records:read')).json()).error);
  console.log('PASS the owner’s one yes to first emails, taken back, and a stricter policy that keeps deciding');
} finally { await worker.dispose(); }
