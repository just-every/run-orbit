// After build: pnpm exec tsx tests/agent-door/evening-yes.mjs
// The owner answers when they have time. On the emitted Worker with a moved clock: an agent asks at night, the paired
// Business links to the exact email, the owner says yes at night, and the email leaves once when the recipient's day
// begins. The same for a sending limit. Whatever ends the yes in between stops it. Invented people only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {autonomousPolicy} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {formsWorker} from '../support/forms-worker.ts';
import {mailTransportKeys} from '../support/mail-transport-client.ts';
import {supplyMail} from './supply-mail.mjs';
import {weekClock} from './week-clock.mjs';

const day = 86_400_000, hour = 3_600_000, timezone = 'America/Chicago', key = () => crypto.randomUUID();
// A Monday in Chicago winter time.
const monday = Date.UTC(2027,0,11,6), instant = (days,hours) => new Date(monday+days*day+hours*hour).toISOString();
const clock = await weekClock(instant(0,9)), provider = mailTransportKeys(), sends = [];
const worker = await formsWorker({sends,parseKey:provider.bindings.SENDGRID_PARSE_PUBLIC_KEY,eventKey:provider.bindings.SENDGRID_WEBHOOK_PUBLIC_KEY,timezone,config:clock.config});
const {native,sendCall,today,tick,stop} = worker, open = autonomousPolicy();
const at = async (days,hours,policy=open) => { await clock.set(instant(days,hours),worker.request); await worker.adopt(policy); };
const said = (step,value='') => console.log(`${new Date().toISOString()} | ${step} | emails sent ${sends.length}${value ? ' | '+value : ''}`);
const page = async path => (await (await native(path)).text()).replace(/<(script|style)[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
async function operator(path,body,method) {
  const response = await native('/api/v1/'+path,body,method);
  assert.ok(response.ok,path+' '+response.status+' '+await response.clone().text());
  return response.json();
}
const mail = supplyMail({worker,provider,sends,operator});
async function door(tool,args,scope) {
  const body = await (await sendCall('orbit.'+tool,args,scope)).json();
  assert.ok(body.result,JSON.stringify(body.error));
  const {result} = body, meta = result._meta;
  return {data:result.isError || meta['com.runeditrun/approval'] ? undefined : result.structuredContent,error:meta['com.runeditrun/error'],request:meta['com.runeditrun/approval']?.id,
    asked:meta['com.runeditrun/business-request'],text:result.content?.[0]?.text ?? '',
    said:(result.content ?? []).filter(part => part.type==='text').slice(1).map(part => part.text)};
}
async function done(tool,args,scope) {
  const {data,text} = await door(tool,args,scope);
  assert.ok(data,tool+' '+text);
  return data;
}
async function lead() {
  const id = key().slice(0,8), {results:[person]} = await done('prospects.add',{source:{name:'Evening',asOf:new Date().toISOString()},idempotency_key:id,
    leads:[{company:{name:'Synthetic '+id,domain:id+'.example.test'},person:{name:'Reader '+id,email:'reader@'+id+'.example.test'},
      fit:{value:'fit',reason:'Synthetic project'},eligibility:{value:'supports',basis:'Test directory'}}]},'prospects:write');
  return {...person,email:'reader@'+id+'.example.test'};
}
const words = 'The workshop guide covers reporting.\n\nWould a short look help?';
async function draft(person,subject='Workshop information') {
  const {id} = await done('drafts.create',{kind:'opportunity',id:person.opportunityId,contact_id:person.contactId,subject,body:words,idempotency_key:key()},'drafts:write');
  return (await done('drafts.read',{id},'drafts:read')).draft;
}
/** The agent's one step for a stranger. `again` repeats the same call; `fresh` asks anew. */
async function first(person) {
  const saved = await draft(person), args = {id:saved.id,revision:saved.revision,evidence_id:person.firstEmailEvidenceId};
  const same = {...args,idempotency_key:key()}, send = input => door('prospects.contact',input,'outreach:send');
  return {person,saved,...await send(same),again:() => send(same),fresh:() => send({...args,idempotency_key:key()})};
}
async function second(person,message) {
  const saved = await draft(person,'Once more'), args = {id:saved.id,revision:saved.revision,opportunity_id:person.opportunityId,contact_id:person.contactId,
    evidence_id:person.firstEmailEvidenceId,message_id:message,reply_signal_id:null,idempotency_key:key()}, send = () => door('prospects.continue',args,'outreach:continue');
  return {person,saved,...await send(),again:send};
}
/** The owner reads the page and presses a button. */
async function owner(letter,yes='once',times=1) {
  assert.ok(letter.request,letter.text);
  const path = '/agents/api/approvals/'+letter.request, {approval} = await (await native(path)).json();
  const answers = await Promise.all(Array.from({length:times},() => native(path+'/approve',{revision:approval.revision,summary_sha256:approval.summary_sha256,yes})));
  assert.ok(answers.some(answer => answer.status===200),await answers[0].clone().text());
  assert.ok(answers.every(answer => [200,409].includes(answer.status)));
  return approval;
}
const receipt = async id => {
  const {result} = await (await sendCall('',{uri:'orbit://outreach/'+id},'drafts:read')).json();
  return JSON.parse(result.contents[0].text);
};
const standing = async () => (await (await native('/agents/api/standing')).json()).standing.filter(row => !row.revoked_at);
const unsent = async () => (await done('start.read',{},'records:read')).drafts.unsent.map(letter => letter.draft_id);
const takeBack = async () => { for (const row of await standing()) assert.equal((await native('/agents/api/standing/'+row.id+'/take-back',{})).status,200); };
const to = () => sends.at(-1).personalizations[0].to[0].email;
/** The email the owner approved is kept, says when it goes and does not go before. */
async function waits(letter,leaves,why='sending hours') {
  const {data} = await letter.again();
  assert.equal(data?.state,'scheduled',JSON.stringify(data));
  if (leaves) assert.equal(data.leaves_at,leaves);
  assert.match(data.failure,new RegExp(why));
  assert.equal((await receipt(data.id)).leaves_at,data.leaves_at);
  return data;
}
/** Something ended the yes: nothing left and nothing leaves. The receipt says why. */
async function stopped(letter,reason) {
  const {data} = await letter.again(), {state,failure,leaves_at} = await receipt(data.id);
  assert.ok(['draft','cancelled'].includes(state) && !leaves_at,state);
  assert.match(failure,reason);
  assert.ok(!sends.some(sent => sent.personalizations[0].to[0].email===letter.person.email && sent.subject===letter.saved.subject),failure);
  said('stopped',failure);
}

try {
  // In hours: the owner answers an hour after the agent asked. The email goes at once.
  await at(0,14);
  const slow = await first(await lead());
  await at(0,15);
  await owner(slow);
  assert.equal((await slow.again()).data?.state,'accepted');
  assert.equal(sends.length,1);
  said('a yes an hour later','sent at once');
  const {id:reached} = (await slow.again()).data;

  // The ordinary Today pull stays private. Open the owner's decision to read the exact email.
  await at(0,21);
  const night = await first(await lead());
  assert.ok(night.request,night.text);
  assert.equal(night.asked.tool,'native_approval.reference');
  const shown = await (await today(night.asked.arguments)).json();
  assert.equal(shown.state,'pending',JSON.stringify(shown));
  assert.ok(shown.ask.title && shown.ask.more);
  for (const value of [night.person.email,night.saved.subject,words]) assert.ok(!JSON.stringify(shown).includes(JSON.stringify(value).slice(1,-1)));
  assert.equal(shown.path,'/agents/approvals/'+night.request);
  const {approval:ownerView} = await (await native('/agents/api/approvals/'+night.request)).json();
  assert.equal(ownerView.summary_sha256,shown.summary_sha256);
  assert.deepEqual([ownerView.summary.recipients,ownerView.summary.target.name,ownerView.summary.text],[[night.person.email],night.saved.subject,words]);
  assert.ok(ownerView.standing.words && ownerView.summary.items.some(line=>line.includes(timezone)));
  assert.equal(shown.standing,true);
  said('asked at night','the owner sees the addressed draft');

  // The other letters of that night, each approved for itself and each ended by something else.
  const [changed,refused,cancelled,moved] = await Promise.all([0,1,2,3].map(async () => first(await lead())));
  const replied = await second(slow.person,reached);
  assert.equal(replied.request,undefined,'a person began this one, so it needs no yes');
  assert.equal(replied.error.code,'outside_sending_hours');

  // An hour later the owner says yes, to this one and later ones, twice. Nothing leaves at night.
  await at(0,22);
  await owner(night,'standing',2);
  const {id} = await waits(night,instant(1,8));
  assert.equal((await standing()).length,1);
  const decided = await (await today(night.asked.arguments)).json();
  assert.ok(['executed','ended'].includes(decided.state),JSON.stringify(decided));
  assert.equal(decided.ask,undefined);
  assert.ok((await night.again()).said.some(text => /^Waits to go out on .*, 8:00 AM \(America\/Chicago\)\.$/.test(text)));
  assert.match(await page('/agents/approvals/'+night.request),/Approved\. Waits to go out on [^.]*, 8:00 AM/);
  const twice = await night.fresh();
  assert.deepEqual([twice.error.code,twice.error.leaves_at],['already_approved',instant(1,8)]);
  const {messages} = await operator('workbench/opportunities/'+night.person.opportunityId+'/messages');
  assert.deepEqual([messages[0].state,messages[0].scheduledAt],['scheduled',instant(1,8)]);
  assert.doesNotMatch(await page('/agents'),new RegExp('Draft to Reader '+night.person.email.slice(7,15)));
  for (const letter of [changed,refused,cancelled,moved]) { await owner(letter); await waits(letter,instant(1,8)); }
  await Promise.all([tick(),tick()]);
  assert.equal(sends.length,1);
  said('yes at night, pressed twice; the Business reads '+decided.state,'kept, leaves '+instant(1,8));

  // A new first email under the lasting yes is not kept for the agent. The same call works when the day begins.
  const alone = await first(await lead());
  assert.deepEqual([alone.error?.code,alone.error?.retry_at],['outside_sending_hours',instant(1,8)]);

  // An approved draft cannot be reworded under its yes, only thrown away.
  assert.equal((await door('drafts.update',{id:changed.saved.id,recipient_email:changed.person.email,subject:'Other words',body:words,expected_revision:changed.saved.revision,idempotency_key:key()},'drafts:write')).error.code,'revision_conflict');
  await done('drafts.discard',{id:changed.saved.id,revision:changed.saved.revision,idempotency_key:key()},'drafts:write');
  await done('contacts.record_refusal',{email:refused.person.email,source:'Telephone',idempotency_key:key()},'records:write');
  await operator('workbench/messages/'+(await cancelled.again()).data.id+'/cancel',{});
  const deal = await operator('records/opportunity/'+moved.person.opportunityId);
  await done('opp.lifecycle',{id:moved.person.opportunityId,state:'lost',reason:'Bought elsewhere',
    expected_revision:(await done('records.read',{kind:'opportunity',id:deal.record.id},'records:read')).ref.revision,idempotency_key:key()},'records:write');

  // Tuesday, one minute before the day begins, and then one minute after, with the timer running twice at once.
  await at(1,8-1/60); await tick();
  assert.equal(sends.length,1);
  await at(1,8+1/60);
  await Promise.all([tick(),tick()]); await tick();
  assert.deepEqual([sends.length,to(),sends.at(-1).subject,sends.at(-1).content[0].value],[2,night.person.email,night.saved.subject,words]);
  assert.equal((await receipt(id)).state,'accepted');
  assert.equal((await standing()).length,1);
  said('the day begins','sent once');
  await stopped(changed,/Draft discarded/);
  await stopped(refused,/./);
  await stopped(cancelled,/Cancelled by operator/);
  await stopped(moved,/./);
  const {data:met} = await alone.again();
  assert.equal(met?.state,'accepted');
  assert.equal((await replied.again()).data?.state,'accepted');
  assert.equal(sends.length,4);

  // Tuesday night: a yes taken back, a pause and a reply. Each ends at once, also when it is undone within the minute.
  await at(1,20);
  await takeBack();
  const back = await first(await lead());
  await owner(back,'standing'); await waits(back,instant(2,8));
  await takeBack();
  await stopped(back,/took back their yes/);
  const paused = await first(await lead());
  await owner(paused); await waits(paused,instant(2,8));
  for (const state of [true,false]) assert.equal((await native('/agents/api/pause',{paused:state})).status,200);
  await stopped(paused,/stopped or paused agents/);

  // A second touch that needs its own yes, and a person who writes back during the night.
  const each = {...open,rules:[{id:'each',class:'external',do:'approval',approver:['role:owner'],wait:'PT12H'},...open.rules]};
  await at(1,21,each);
  const touch = await second(alone.person,met.id), unanswered = await second(night.person,id);
  // A letter that waits for the owner's yes is not one that never went: the agent would ask twice.
  assert.ok(touch.request && unanswered.request);
  assert.deepEqual(await unsent(),[]);
  await owner(touch); await waits(touch,instant(2,8));
  await mail.reply({email:alone.person.email,reference:sends.find(sent => sent.personalizations[0].to[0].email===alone.person.email).headers['Message-ID']});
  await at(2,9); await tick();
  await stopped(touch,/./);
  assert.equal(sends.length,4);

  // A sending limit is the same: ask, say yes, and it leaves when there is room.
  await worker.adopt(open);
  const [{id:seller}] = (await operator('settings')).operators.filter(row => row.setup_owner===1);
  await operator('settings/sending/operators/'+seller,{oneToOnePerDay:1},'PUT');
  const last = await first(await lead());
  await owner(last);
  assert.equal((await last.again()).data?.state,'accepted');
  const limited = await first(await lead());
  await owner(limited);
  const {leaves_at} = await waits(limited,undefined,'sending limit');
  await tick();
  assert.equal(sends.length,5);
  said('over the sending limit','kept, leaves '+leaves_at);
  await clock.set(new Date(Date.parse(leaves_at)+60_000).toISOString(),worker.request); await worker.adopt(open);
  await Promise.all([tick(),tick()]);
  assert.deepEqual([sends.length,to()],[6,limited.person.email]);
  said('there is room again','sent once');

  // Unanswered, it stays expired. A separate request would still need a person.
  await operator('settings/sending/operators/'+seller,{oneToOnePerDay:null},'PUT');
  const ignored = await first(await lead()), {approval:{expires_at}} = await (await native('/agents/api/approvals/'+ignored.request)).json();
  await clock.set(new Date(Date.parse(expires_at)+60_000).toISOString(),worker.request); await worker.adopt(open);
  const over = await ignored.again();
  assert.equal(over.error.code,'approval_expired');
  const {message,next} = JSON.parse(over.text);
  assert.ok(message && next);
  assert.equal((await ignored.again()).error.code,'approval_expired');
  const another = await ignored.fresh();
  assert.ok(another.request && another.request!==ignored.request);
  assert.equal(sends.length,6);
  // The second touch nobody answered ran out too, so now it is one that never went.
  assert.ok((await unsent()).includes(unanswered.saved.id));

  // Records nobody asked about change while requests wait: another deal closes, which also moves the forecast's own clock.
  await at(7,14);
  const [kept,barred,reworded] = await Promise.all([0,1,2].map(async () => first(await lead()))), other = await lead();
  const ask = async (tool,args,scope) => { const same = {...args,idempotency_key:key()}, send = () => door(tool,same,scope); return {...await send(),again:send}; };
  await worker.adopt({...open,rules:[{id:'asks',class:'standard',do:'approval',approver:['role:owner'],wait:'PT12H'},...open.rules]});
  const plan = {id:kept.person.opportunityId,forecast:{probability:40,category:'best_case',closeDate:'2027-02-15',schedules:[],reason:'A synthetic estimate'}};
  const {error:{current_revision}} = await ask('forecasts.update',{...plan,expected_revision:1},'forecasts:write');
  const forecast = await ask('forecasts.update',{...plan,expected_revision:current_revision},'forecasts:write');
  const closed = await ask('opp.lifecycle',{id:other.opportunityId,state:'lost',reason:'Bought elsewhere'},'records:write');
  await owner(closed);
  assert.ok((await closed.again()).said.includes('Closed the deal as lost.'));
  assert.match(await page('/agents/approvals/'+closed.request),/Approved\. Closed the deal as lost\./);
  await owner(forecast);
  const estimated = await forecast.again();
  assert.equal(estimated.error,undefined,estimated.text);
  assert.ok(estimated.said.includes('Recorded the forecast for the deal. The deal itself is unchanged.'));
  await worker.adopt(open);
  // The owner has the requests open. One person says no and one draft gets other words before the owner presses yes.
  const asked = await Promise.all([barred,reworded].map(async letter => (await (await native('/agents/api/approvals/'+letter.request)).json()).approval));
  await done('contacts.record_refusal',{email:barred.person.email,source:'Telephone',idempotency_key:key()},'records:write');
  await done('drafts.update',{id:reworded.saved.id,recipient_email:reworded.person.email,subject:reworded.saved.subject,body:'Other words.',expected_revision:reworded.saved.revision,idempotency_key:key()},'drafts:write');
  await owner(kept,'once',2);
  const handed = await kept.again();
  assert.equal(handed.data?.state,'accepted',handed.text);
  assert.ok(handed.said.includes('Handed to the mail provider.'));
  assert.match(await page('/agents/approvals/'+kept.request),/Approved\. Handed to the mail provider\./);
  assert.deepEqual([sends.length,to()],[7,kept.person.email]);
  // Nothing goes to either. The owner reads what changed, and the agent that calls again reads why it may not write.
  const changes = [];
  for (const [index,letter] of [barred,reworded].entries()) {
    const {revision,summary_sha256} = asked[index];
    const {approval} = await (await native('/agents/api/approvals/'+letter.request+'/approve',{revision,summary_sha256,yes:'once'})).json();
    assert.deepEqual([approval.state,approval.code],['refused','revision_conflict']);
    assert.equal(new Set(approval.changed).size,2);
    changes.push(approval.changed);
    assert.ok((await page('/agents/approvals/'+letter.request)).includes(approval.changed.join(', ')));
    assert.equal((await letter.again()).error.code,'resource_unavailable');
    said('ended',approval.changed.join(', '));
  }
  // Both change the draft. One also changes permission and the other, the addressed email.
  assert.equal(changes[0].filter(field=>changes[1].includes(field)).length,1);
  await tick();
  assert.equal(sends.length,7);

  // The old mail tool sends until Tuesday, and its list comes a day late. The owner lets no first email go until it has stopped.
  await at(7,15);
  const lastDay = instant(8,9).slice(0,10), oldList = (sendsUntil=lastDay,coveredTo=new Date().toISOString()) => done('switch_on.load_sends',{name:'old-tool.csv',csv:`to,sent_at\nother@old.example.test,${coveredTo}`,
    coveredTo,sendsUntil,idempotency_key:key()},'prospects:write');
  const hold = wait => operator('switch-on/first-emails',{wait},'PUT');
  const press = async (person,more={}) => {
    const saved = await draft(person,'From the owner'), response = await native('/api/v1/workbench/drafts/'+saved.id+'/approve',{revision:saved.revision,...more});
    return {status:response.status,...await response.json()};
  };
  assert.equal((await native('/api/v1/switch-on/first-emails',{wait:true},'PUT')).status,409,'no last day is known');
  const morning = instant(7,8);
  assert.equal((await oldList(lastDay,morning)).oldTool.firstEmailsHeld,null);
  const soon = await lead(), timed = await press(soon,{scheduledAt:instant(7,17)});
  assert.equal(timed.state,'scheduled',timed.error);
  await hold(true);
  const choice = new RegExp('The owner decided that Orbit sends no first email .* Its last day is '+lastDay);
  const again = await oldList(lastDay,morning);
  assert.equal(again.alreadyLoaded,true);
  assert.match(again.oldTool.firstEmailsHeld,choice);
  const guide = await done('start.read',{},'records:read');
  assert.match(guide.old_tool.firstEmailsHeld,choice);
  assert.match(guide.first_email.explanation,choice);
  assert.ok(guide.next.some(step => choice.test(step.do)) && !guide.next.some(step => step.tool==='orbit.prospects.contact'));
  // The agent, the owner's own button and the schedule all hold a first email. Nobody is asked for a yes.
  const early = await first(await lead());
  assert.deepEqual([early.request,early.error?.code,early.error?.retry_at],[undefined,'first_emails_held',instant(9,8)]);
  assert.match(early.text,choice);
  const pressed = await press(await lead());
  assert.equal(pressed.status,409);
  assert.match(pressed.error,choice);
  assert.equal((await press(await lead(),{scheduledAt:instant(8,10)})).status,409);
  assert.equal((await press(await lead(),{scheduledAt:instant(9,10)})).state,'scheduled');
  await at(7,17+1/60); await tick();
  const [later] = (await operator('workbench/opportunities/'+soon.opportunityId+'/messages')).messages;
  assert.deepEqual([later.state,later.retryAfter],['scheduled',instant(9,8)]);
  assert.match(later.failure,choice);
  assert.equal(sends.length,7);
  // A follow-up to somebody Orbit already wrote to goes, by the agent and by the owner.
  await worker.adopt({...open,rules:[...open.rules,{id:'sends',class:'external',do:'autonomous'}]});
  assert.equal((await second(kept.person,handed.data.id)).data?.state,'accepted');
  assert.equal((await press(kept.person)).state,'accepted');
  assert.equal(sends.length,9);
  // Where each email is asked about, the request says that it waits, and so does the approved email.
  await worker.adopt(each);
  const patient = await first(await lead());
  assert.ok((await owner(patient)).summary.items.some(item => item.startsWith('When it goes: not yet. ') && choice.test(item)));
  await waits(patient,instant(9,8),'no first email');
  // An agent cannot end the wait with an earlier last day. The owner's change of mind ends it at once.
  await assert.rejects(oldList(instant(7,9).slice(0,10)),/only the owner decides/);
  await hold(false); await tick();
  assert.equal(sends.length,11);
  assert.deepEqual([patient.person,soon].map(({email}) => sends.filter(sent => sent.personalizations[0].to[0].email===email).length),[1,1]);
  // Two more that the owner approved for later wait too. The old tool will write to one of them in the meantime.
  const [untouched,overtaken] = [await lead(),await lead()];
  for (const person of [untouched,overtaken]) assert.equal((await press(person,{scheduledAt:instant(7,17.2)})).state,'scheduled');
  await hold(true);
  await at(7,17.5,each); await tick();
  assert.equal(sends.length,11);
  const waiting = await first(await lead());
  await owner(waiting); await waits(waiting,instant(9,8),'no first email');
  await at(8,17,each); await tick();
  assert.equal(sends.length,11);
  // The day has passed, and its sends are not loaded yet: the old tool may have written to anybody meanwhile, so all of them wait on.
  await at(9,8+1/60,each); await tick();
  assert.equal(sends.length,11);
  const stateOf = async person => (await operator('workbench/opportunities/'+person.opportunityId+'/messages')).messages[0];
  assert.match((await stateOf(untouched)).failure,/its log is loaded only up to .* Load its last log/);
  // Its log names one of them. The others go once, that one goes back to its author, and the scheduled one goes at its time.
  await done('switch_on.load_sends',{name:'old-tool.csv',csv:`to,sent_at\n${overtaken.email},${instant(8,12)}`,coveredTo:new Date().toISOString(),sendsUntil:lastDay,idempotency_key:key()},'prospects:write');
  await tick(); await Promise.all([tick(),tick()]);
  // The one an agent asked for is looked at again within the hour.
  await at(9,9+2/60,each); await tick(); await Promise.all([tick(),tick()]);
  assert.equal(sends.length,13);
  assert.equal((await receipt((await waiting.again()).data.id)).state,'accepted');
  assert.deepEqual([waiting.person,untouched,overtaken].map(({email}) => sends.filter(sent => sent.personalizations[0].to[0].email===email).length),[1,1,0]);
  const returned = await stateOf(overtaken);
  assert.equal(returned.state,'draft');
  assert.match(returned.failure,/your old tool wrote to this person after you approved/);
  assert.equal((await done('start.read',{},'records:read')).old_tool.firstEmailsHeld,null);
  await at(9,10+1/60); await tick();
  assert.equal(sends.length,14);
  said('the old tool has stopped','every first email that waited went once');
  // The choice ended with that day: a later file that names another last day does not bring it back.
  assert.equal((await oldList(instant(20,9).slice(0,10))).oldTool.firstEmailsHeld,null);

  // Stop, the evening after. The approved email ends with it.
  await at(9,20); await oldList();
  const halted = await first(await lead());
  await owner(halted); await waits(halted,instant(10,8));
  await stop();
  await clock.set(instant(10,9),worker.request); await tick();
  const [ended] = (await operator('workbench/opportunities/'+halted.person.opportunityId+'/messages')).messages;
  assert.equal(ended.state,'draft');
  assert.match(ended.failure,/stopped or paused agents/);
  assert.equal(sends.length,14);
  said('Business Stop',ended.failure);
  console.log('PASS a yes at any hour counts, and the email leaves once in the recipient’s hours or not at all');
} finally { await worker.dispose(); await clock.dispose(); }
