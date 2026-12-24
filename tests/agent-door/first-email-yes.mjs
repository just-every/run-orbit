// After build: pnpm exec tsx tests/agent-door/first-email-yes.mjs
// The owner's one yes to first emails, on the emitted Worker: what the agent is told before it calls, the page the
// owner reads, No, a lasting yes, later emails without asking, take back, a yes to one email only, and a stricter
// policy that keeps deciding.
import assert from 'node:assert/strict';
import {autonomousPolicy,heldPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {lab,key} from './conversation-lab.mjs';

const {worker,sends,draft,done,lead} = await lab(), {native,sendCall,agentPost} = worker;
const said = (step,value) => console.log(`${step} | emails sent ${sends.length} | ${value}`);
const start = () => done('start.read',{},'records:read'), permission = async () => (await start()).first_email;
const page = async path => (await (await native(path)).text()).replace(/<(script|style)[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

/** The agent's own step: one saved draft for one researched person, submitted once. */
async function submit(person) {
  const saved = await draft(person), args = {id:saved.id,revision:saved.revision,evidence_id:person.firstEmailEvidenceId,idempotency_key:key()};
  const send = async (input=args) => {
    const {result} = await (await sendCall('orbit.prospects.contact',input,'outreach:send')).json(), meta = result._meta;
    return {data:result.isError ? undefined : result.structuredContent,code:meta['com.runeditrun/error']?.code,request:meta['com.runeditrun/approval']?.id,
      receipt:meta['com.runeditrun/receipt'],text:result.content?.[0]?.text??''};
  };
  return {id:saved.id,...await send(),again:() => send(),fresh:() => send({...args,idempotency_key:key()})};
}
/** The owner's step: read the page and answer with what it showed. */
async function owner(id,action,yes) {
  const path = '/agents/api/approvals/'+id, {approval} = await (await native(path)).json();
  const answer = {revision:approval.revision,summary_sha256:approval.summary_sha256,...(yes ? {yes} : {}),...(action==='reject' ? {reason:'I know them.'} : {})};
  assert.equal((await agentPost(path+'/'+action,answer)).status,403);
  return {approval,answer:() => native(path+'/'+action,answer)};
}

try {
  await worker.adopt();
  assert.equal((await permission()).state,'first_asks');
  said('open policy, before any call',(await permission()).explanation);

  const stranger = await lead(), no = await submit(stranger);
  assert.ok(no.request,no.code+' '+no.text);
  said('first contact held',no.text);
  assert.equal((await (await owner(no.request,'reject')).answer()).status,200);
  assert.equal((await no.again()).code,'approval_rejected');
  assert.equal(sends.length,0);
  said('owner says No',(await no.again()).code);
  // The start page counts it as refused and does not ask for it again.
  const {drafts,next} = await start();
  assert.deepEqual([drafts.saved,drafts.refused.map(row => [row.draft_id,row.by,row.reason])],[0,[[no.id,'Test Owner','I know them.']]]);
  assert.ok(!next.some(step => step.tool==='orbit.prospects.contact'));

  const yes = await submit(await lead());
  assert.ok(yes.request);
  const shown = await page('/agents/approvals/'+yes.request);
  assert.match(shown,/First emails to people who have not written to your company, and one follow-up to each\./);
  assert.match(shown,/Yes, to this and later ones .* Yes to this one only/);
  const approve = await owner(yes.request,'approve','standing');
  await Promise.all([approve.answer(),approve.answer()]);
  assert.equal((await yes.again()).data?.state,'accepted');
  assert.equal(sends.length,1);
  said('held again, owner gives a lasting yes, pressed twice','sent once');

  assert.equal((await permission()).state,'allowed');
  const second = await submit(await lead());
  assert.equal(second.data?.state,'accepted',second.code+' '+second.text);
  assert.equal(sends.length,2);
  said('second contact','sent without asking, receipt '+JSON.stringify(second.receipt));
  assert.equal((await no.fresh()).code,'draft_declined');
  // The No is to the words, so a new draft with the same ones is refused as well.
  assert.equal((await submit(stranger)).code,'draft_declined');
  assert.equal(sends.length,2);
  said('the email the owner said No to, under the lasting yes','not sent');

  const {standing:[row]} = await (await native('/agents/api/standing')).json();
  assert.equal(second.receipt.standing_approval,row.id);
  assert.match(await page('/agents'),/Goes out without asking you .* First emails to people/);
  assert.match(await page('/agents/standing/'+row.id),/Agents do this without asking you\./);
  assert.notEqual((await agentPost('/agents/api/standing/'+row.id+'/take-back',{})).status,200);
  assert.equal((await native('/agents/api/standing/'+row.id+'/take-back',{})).status,200);
  assert.match(await page('/agents/standing/'+row.id),/Taken back /);
  const third = await submit(await lead());
  assert.ok(third.request);
  assert.equal(sends.length,2);
  said('taken back, next contact','held again');

  // A yes to this one only sends this one. The next one asks.
  assert.equal((await (await owner(third.request,'approve','once')).answer()).status,200);
  assert.equal((await third.again()).data?.state,'accepted');
  assert.equal(sends.length,3);
  assert.equal((await permission()).state,'first_asks');
  const person = await lead();
  assert.ok((await submit(person)).request);
  said('yes to this one only','sent, and the next one is held');

  // A bare "*" with a daily cap has not named customer sends either, so the first one still asks.
  const open = autonomousPolicy();
  await worker.adopt({...open,rules:[{id:'capped',class:'*',seed:'orbit',do:'autonomous',max_per_day:1000},...open.rules]});
  assert.equal((await permission()).state,'first_asks');
  assert.ok((await submit(await lead())).request);
  said('"*" with a daily cap','still held');

  // A policy rule that names customer sends and lets them run is the owner's yes already. The bare "*" is not.
  await worker.adopt({...open,rules:[...open.rules,{id:'sends',class:'external',do:'autonomous'}]});
  assert.equal((await permission()).state,'allowed');
  const named = await submit(person);
  assert.equal(named.data?.state,'accepted',named.code+' '+named.text);
  assert.equal(named.receipt,undefined);
  assert.equal(sends.length,4);
  said('same contact, with a rule that lets external sends run','sent without asking');

  // A policy that asks each time decides by itself: its own request, no lasting yes.
  await worker.adopt(heldPolicy());
  assert.equal((await permission()).state,'each_asks');
  for (const count of [5,6]) {
    const each = await submit(await lead());
    assert.ok(each.request);
    assert.doesNotMatch(await page('/agents/approvals/'+each.request),/Yes, to this and later ones/);
    assert.equal((await (await owner(each.request,'approve')).answer()).status,200);
    assert.equal((await each.again()).data?.state,'accepted');
    assert.equal(sends.length,count);
    said('policy asks each time','held, approved, sent');
  }
  const {standing} = await (await native('/agents/api/standing')).json();
  assert.ok(standing.every(item=>item.revoked_at));

  // A daily cap on customer sends decides by itself too: it lets its number through and asks past it.
  await worker.adopt({...open,rules:[...open.rules,{id:'cap',class:'external',seed:'orbit',do:'autonomous',max_per_day:sends.length+1},
    {id:'past',class:'external',do:'approval',approver:['role:owner'],wait:'PT1H'}]});
  said('daily cap, before any call',(await permission()).explanation);
  assert.equal((await permission()).state,'allowed');
  const within = await submit(await lead());
  assert.equal(within.data?.state,'accepted',within.code+' '+within.text);
  assert.equal(within.receipt,undefined);
  const past = await submit(await lead());
  assert.ok(past.request,past.code+' '+past.text);
  assert.equal(sends.length,7);
  said('daily cap','one inside the cap sent, the next held by the policy');

  // The lasting yes was taken back long ago. A policy that blocks customer sends then refuses the next one and asks nobody.
  await worker.adopt({...open,rules:[...open.rules,{id:'none',class:'external',do:'blocked'}]});
  assert.equal((await permission()).state,'blocked');
  const none = await submit(await lead());
  assert.deepEqual([none.code,none.request,sends.length],['policy_blocked',undefined,7]);
  said('policy blocks customer sends','refused, nobody asked');

  // A new lasting yes, given after the take-back, counts again until it is taken back too.
  await worker.adopt(open);
  const anew = await submit(await lead());
  assert.ok(anew.request,anew.code+' '+anew.text);
  assert.equal((await (await owner(anew.request,'approve','standing')).answer()).status,200);
  assert.equal((await submit(await lead())).data?.state,'accepted');
  assert.equal(sends.length,9);
  const newer = (await (await native('/agents/api/standing')).json()).standing.find(item=>!item.revoked_at);
  assert.equal((await native('/agents/api/standing/'+newer.id+'/take-back',{})).status,200);
  assert.ok((await submit(await lead())).request);
  assert.equal(sends.length,9);
  said('a newer lasting yes, then taken back','two sent, the next one held');

  await worker.stop();
  assert.ok((await (await sendCall('orbit.start.read',{},'records:read')).json()).error);
  console.log('PASS the owner’s one yes to first emails, taken back, and a stricter policy that keeps deciding');
} finally { await worker.dispose(); }
