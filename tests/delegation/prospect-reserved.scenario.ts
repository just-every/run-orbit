import {nextMailDate} from '../support/return-mailbox';
import {gmailEdge,syntheticMailbox} from '../support/contact-follow-up-stop';
import {reviewedConsent} from '../support/delegation-consent.mjs';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { createApp, identityBindings } from '../support/app';
import { createDependencies } from '../support/dependencies';
import { isolatedDatabase } from '../support/isolated-database';
import { mailTransportKeys } from '../support/mail-transport-client';
import { eml } from '../support/capture-mail';
import { createId } from '../../src/core/shared/ids';
import { createSourceSecurity } from '../../src/core/platform/source-security';
import { orbitAgentDoor } from '../../src/core/features/agent-door';
import { bearer } from '../../src/core/features/delegation/authority';
import { snapshot } from '../../src/core/features/delegation/evidence';
import { DelegationError, random } from '../../src/core/features/delegation/protocol';
import { challenge } from '../../src/core/features/delegation/token';
import { operatorFromRequest } from '../../src/core/features/identity';
import { signSource } from '../../src/core/features/ingestion/booking-webhooks';
import { completeReservedAct, openReservedAct, proposeReservedAct, verifyReservedAct } from '../../src/core/features/prospecting/reserved';
import type { ReservedReport, ReservedRouteAuthority, ReservedSelection } from '../../src/core/features/prospecting/reserved-authority';

export async function exerciseReservedProspecting() {
  const state = await isolatedDatabase();
  try {
    const db = state.db, deps = createDependencies(db);
    const origin = 'https://orbit.test', owner = createId(), peer = createId(), stageId = createId();
    const recipient = 'buyer@example.test', otherRecipient = 'other@example.test';
    await deps.auth.ensureOperator({id:owner,email:'owner@orbit.test',displayName:'Fixture owner'});
    await deps.auth.ensureOperator({id:peer,email:'peer@orbit.test',displayName:'Fixture peer'});
    await db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(owner).run();
    await deps.workspace.ensureWorkspace({name:'Fixture workspace',timezone:'UTC',currency:'USD',
      workingHours:{days:[1,2,3,4,5],start:'00:00',end:'23:59'},staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});
    await deps.workspace.ensurePipelineStage({id:stageId,name:'Qualified',position:1});
    const ownerSession = await deps.auth.createSession(owner), peerSession = await deps.auth.createSession(peer);
    const ownerCookie = '__Host-orbit_session='+ownerSession.token, peerCookie = '__Host-orbit_session='+peerSession.token;
    const keys = mailTransportKeys();
    const edge=gmailEdge(),security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:random()})!;
    const submissions: string[] = [];
    const native = createApp({database:db,assets:{fetch:async () => new Response(null,{status:404})},
      sourceSecurity:security,captureOrigin:origin,captureFetch:async(url,init)=>{
        const response=await edge.fetcher(url,init);
        if(String(url).endsWith('/messages/send')){
          const to=/^To: (.+)\r$/m.exec(edge.submissions.at(-1)!.raw)?.[1];
          assert.ok(to);
          submissions.push(to);
        }
        return response;
      },mailEventKeys:{parseKey:keys.bindings.SENDGRID_PARSE_PUBLIC_KEY},
      outboundMail:{send:async message => {submissions.push(message.recipient_email);return {providerMessageId:'fixture-message'};}},
    });

    // The standalone mount supplies only the new seam. Sign-in, consent,
    // evidence, ordinary handoffs, drafts and provider ingress use the app.
    const app = new Hono();
    app.onError((error,c) => {
      if (error instanceof DelegationError) return c.json({code:error.code},error.status as 400);
      throw error;
    });
    const authenticate = (request:Request) => operatorFromRequest(request,identityBindings(db,request));
    let race: (() => Promise<unknown>) | undefined;
    const authSql = "SELECT value FROM runtime_controls WHERE name='fixture_reserved_transport'";
    const setTransport = (value:string) => db.prepare("INSERT INTO runtime_controls VALUES('fixture_reserved_transport',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(value).run();
    const transport:ReservedRouteAuthority = async target => {
      const state = await db.prepare(authSql).first<string>('value');
      if (state === 'banned' || state === 'agent_eligible') return {state};
      const destinations = target.contactId===contactId ? [recipient,'+12025550111']
        : target.contactId===otherId ? [otherRecipient,'+12025550112'] : [];
      if (!state || target.assigneeId !== owner || !destinations.includes(target.destination)) return {state:'unavailable'};
      if (race) {
        const interleave = race;
        race = undefined;
        await interleave();
      }
      return {state:'human_reserved',reservation:{revision:state,limitation:'Fixture transport permits only the named operator',
        expiresAt:new Date(Date.now()+300000).toISOString(),
        fence:{sql:`(${authSql})=?`,args:[state]}}};
    };
    const detail = '/delegation/handoffs/:opportunityId/reserved/:handoffId';
    app.get(detail,async c => c.json(await openReservedAct(db,c.req.raw,authenticate,transport,c.req.param()),200,{'Cache-Control':'no-store'}));
    app.post(detail,async c => c.json(await completeReservedAct(db,c.req.raw,authenticate,transport,c.req.param(),await c.req.json())));
    app.route('/',native);
    const request = (path:string, input:RequestInit = {}) => app.request(origin+path,input);
    const json = async <T = any>(response:Promise<Response>,status:number):Promise<T> => {
      const resolved = await response;
      const content = await resolved.text();
      assert.equal(resolved.status,status,content);
      return JSON.parse(content) as T;
    };
    const person = (path:string,body?:unknown,cookie=ownerCookie,method=body===undefined?'GET':'POST') => request(path,{
      method,headers:{cookie,origin,...(body===undefined?{}:{'content-type':'application/json'})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
    });
    const form = (path:string,body:Record<string,string>,cookie=ownerCookie) => request(path,{
      method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded',cookie},body:new URLSearchParams(body),
    });
    async function grant(scopes:string, targets:string[]) {
      const verifier = random(), redirect = 'https://agent.example.test/callback';
      const consent = await form('/delegation/authorize',await reviewedConsent({client_id:'fixture-agent',redirect_uri:redirect,response_type:'code',
        state:random(),code_challenge:await challenge(verifier),code_challenge_method:'S256',account_id:'workspace',
        scope:scopes,targets:JSON.stringify(targets)},(path:string)=>person(path)));
      assert.equal(consent.status,303,await consent.clone().text());
      const code = new URL(consent.headers.get('location')!).searchParams.get('code')!;
      const {access_token} = await json<{access_token:string}>(form('/api/delegation/v1/token',{
        grant_type:'authorization_code',client_id:'fixture-agent',redirect_uri:redirect,code,code_verifier:verifier,
      },''),200);
      const headers = {authorization:'Bearer '+access_token};
      return {native:await bearer(db,new Request(origin,{headers})),headers};
    }

    const {id:contactId} = await json(person('/api/v1/records/contact',{
      name:'Fixture buyer',email:recipient,phone:'+1 (202) 555-0111',
    }),201);
    const {id:otherId} = await json(person('/api/v1/records/contact',{name:'Fixture other',email:otherRecipient,phone:'+12025550112'}),201);
    async function syntheticContact(name:string, id:string) {
      return (await json(person('/api/v1/records/contact',{name,email:id+'@example.test'}),201)).id as string;
    }
    const survivor = await syntheticContact('Fixture duplicate','surviving');
    const retired = await syntheticContact('Fixture duplicate','retiring');
    const erased = await syntheticContact('Fixture erasure','to-erase');
    const {id:opportunityId} = await json(person('/api/v1/workbench/opportunities',{
      title:'Fixture owned opportunity',ownerId:owner,stageId,valueCents:2500,contactIds:[contactId,otherId,survivor,retired,erased],primaryContactId:contactId,
    }),201);
    const {secret} = await json(person('/api/v1/sources/fixture-source',{name:'Fixture external source',enabled:true},ownerCookie,'PUT'),200);
    async function submitInquiry(eventId:string, address=recipient) {
      const body=JSON.stringify({eventId,type:'form.submitted',subject:'Synthetic intake',
        occurredAt:new Date().toISOString(),record:{type:'opportunity',id:opportunityId},email:address});
      const timestamp=String(Math.floor(Date.now()/1000));
      const receipt=await json(request('/api/v1/signals/fixture-source',{method:'POST',
        headers:{'content-type':'application/json','x-orbit-timestamp':timestamp,'x-orbit-signature':await signSource(secret,`${timestamp}.${body}`)},
        body,
      }),201);
      assert.equal(receipt.linked,true);
      return receipt.id as string;
    }
    const sourceSignalId=await submitInquiry('fixture-source-event');
    let selectedSource=sourceSignalId;
    assert.equal((await form('/delegation/clients',{id:'fixture-agent',redirect_uri:'https://agent.example.test/callback'})).status,303);
    const agent = await grant('crm.evidence.read crm.handoff.write',[`opportunities/${opportunityId}`]);
    const otherScope = await grant('crm.evidence.read',[`contacts/${otherId}`]);
    const selection = async (handoffId:string, prepared?:ReservedSelection['prepared']):Promise<ReservedSelection> => ({
      opportunityId,contactId,assigneeId:owner,sourceSignalId:selectedSource,handoffId,
      opportunityRevision:(await snapshot(db,`opportunities/${opportunityId}`)).revision,
      prepared:prepared??{channel:'email',destination:recipient,subject:'Synthetic introduction',body:'Exactly this prepared material.\nNo provider call.'},
    });
    const task = (handoffId:string) => ({opportunityId,handoffId});
    const readers=new Map<string,Awaited<ReturnType<typeof grant>>>();
    async function verifySelected(target:ReturnType<typeof task>,signal?:string){
      let reader=readers.get(target.handoffId);
      if(!reader){
        reader=await grant('crm.evidence.read',[`opportunities/${target.opportunityId}/handoffs/${target.handoffId}`]);
        readers.set(target.handoffId,reader);
      }
      const {native}=reader;
      return verifyReservedAct(db,{actor:native.principal_id,client:native.client_id,grant:native},target,signal);
    }
    const url = (handoffId:string) => `/delegation/handoffs/${opportunityId}/reserved/${handoffId}`;
    const code = (expected:string) => (error:unknown) => error instanceof DelegationError && error.code === expected;
    const propose = async (handoffId:string, prepared?:ReservedSelection['prepared']) =>
      proposeReservedAct(db,{actor:agent.native.principal_id,client:agent.native.client_id,grant:agent.native},transport,await selection(handoffId,prepared));
    await assert.rejects(propose('missing'),code('RESERVED_TRANSPORT_REQUIRED'));
    for (const state of ['banned','agent_eligible']) {
      await setTransport(state);
      assert.deepEqual(await propose(state),{state:'skipped',reason:state});
      assert.equal(await db.prepare('SELECT id FROM handoff_tasks WHERE id=?').bind(state).first(),null);
    }
    await setTransport('permitted-v1');
    await assert.rejects(proposeReservedAct(db,{actor:agent.native.principal_id,client:agent.native.client_id,grant:agent.native},transport,{...await selection('unreserved-person'),assigneeId:peer}),code('RESERVED_TRANSPORT_REQUIRED'));
    await assert.rejects(propose('incorrect-destination',{channel:'email',destination:otherRecipient,
      subject:'Synthetic',body:'Fixture material.'}),code('RESERVED_TARGET_CHANGED'));
    const first = await propose('first');
    assert.equal(first.state,'reserved');
    assert.deepEqual(await propose('first'),first);
    if (first.state !== 'reserved') assert.fail('Expected a native reservation');
    const opened = await json(person(first.url),200);
    assert.deepEqual(opened.prepared,(await selection('first')).prepared);
    assert.equal(opened.revision,first.revision);
    assert.equal(opened.source.signalId,sourceSignalId);
    assert.equal(opened.limitation,'Fixture transport permits only the named operator');
    assert.equal(opened.contactId,contactId);
    assert.equal(opened.assigneeId,owner);
    assert.equal((await person(url('first'))).headers.get('cache-control'),'no-store');
    assert.equal((await person(url('first'),undefined,peerCookie)).status,404);
    assert.equal((await person(url('first'),undefined,'')).status,401);
    assert.equal((await request(url('first'),{headers:{...agent.headers,cookie:ownerCookie}})).status,403);
    assert.equal((await person(url('first').replace(opportunityId,otherId))).status,404);
    const list = await json(person('/delegation/handoffs/'+opportunityId),200);
    assert.equal(list.tasks.length,1);
    assert.ok(!JSON.stringify(list).includes(opened.prepared.body));
    assert.equal(await db.prepare("SELECT count(*) n FROM timeline_entries WHERE source='prospect-reserved'").first('n'),0);
    assert.equal(await db.prepare('SELECT count(*) n FROM outbound_messages').first('n'),0);
    assert.deepEqual(submissions,[]);
    await assert.rejects(verifyReservedAct(db,{actor:otherScope.native.principal_id,client:otherScope.native.client_id,grant:otherScope.native},task('first')),code('NOT_FOUND'));

    const report = (handoffId:string,revision:string,outcome:ReservedReport['outcome']) => person(url(handoffId),{revision,outcome});
    assert.equal((await report('first','a'.repeat(64),'reply')).status,409);
    const nativeTask = list.tasks[0];
    const review = {operation:'orbit.handoff.upsert',target:nativeTask.target,expectedRevision:nativeTask.revision,
      expectedAudienceRevision:nativeTask.audienceRevision,content:{
        title:nativeTask.task.title,description:nativeTask.task.description,assigneeId:owner,status:'open',dueAt:null,
      }};
    const denied = await person('/delegation/handoffs',{...review,operationKey:'bypass-reserved',content:{...review.content,status:'completed'}});
    assert.equal(denied.ok,false);
    await json(person('/delegation/handoffs',{...review,operationKey:'accept-reserved',review:'accepted'}),200);
    assert.equal((await json(person(url('first')),200)).revision,first.revision);
    await setTransport('banned');
    assert.deepEqual(await json(person(url('first')),200),{state:'skipped'});
    assert.deepEqual(await json(report('first',first.revision,'unsent'),200),{state:'skipped'});
    await setTransport('permitted-v2');
    assert.equal((await person(url('first'))).status,409);
    await setTransport('permitted-v1');

    const pause = (paused:boolean) => orbitAgentDoor(identityBindings(db,new Request(origin))).handle(new Request(origin+'/agents/api/pause',{
      method:'POST',headers:{origin,cookie:ownerCookie,'content-type':'application/json'},body:JSON.stringify({paused}),
    }));
    assert.equal((await pause(true))?.status,200);
    assert.equal((await person(url('first'))).status,409);
    await assert.rejects(propose('paused'),code('RESERVED_ACT_UNAVAILABLE'));
    assert.equal((await pause(false))?.status,200);
    await json(person('/api/v1/sources/fixture-source',{enabled:false},ownerCookie,'PATCH'),200);
    assert.equal((await person(url('first'))).status,409);
    await json(person('/api/v1/sources/fixture-source',{enabled:true},ownerCookie,'PATCH'),200);
    race = () => setTransport('revoked-during-report');
    assert.equal((await report('first',first.revision,'unsent')).status,409);
    await setTransport('permitted-v1');
    const temporarySession = await deps.auth.createSession(owner);
    race = () => deps.auth.revoke(temporarySession.id);
    const revokedOpen = await person(url('first'),undefined,'__Host-orbit_session='+temporarySession.token);
    assert.equal(revokedOpen.status,409);
    assert.ok(!(await revokedOpen.text()).includes(opened.prepared.body));

    const unsent = await json(report('first',first.revision,'unsent'),200);
    const observed = await verifySelected(task('first'));
    assert.equal(observed.state,'completed');
    assert.deepEqual(observed.report,{kind:'operator_report',entryId:unsent.entryId,reportedBy:owner,reportedAt:unsent.report.reportedAt,outcome:'unsent'});
    assert.equal(observed.providerEvidence,null);
    assert.equal((await report('first',first.revision,'unsent')).status,409);
    assert.equal((await request('/api/delegation/v1/evidence?target='+first.target,{headers:agent.headers})).status,404);
    const selectedTask = readers.get('first')!;
    const exact = await json(request('/api/delegation/v1/evidence?target='+first.target,{
      headers:{...selectedTask.headers,'x-rer-record-state-schema':'crm.handoff-state/1'},
    }),200);
    assert.equal(exact.recordState.state,'completed');
    assert.ok(JSON.parse(exact.text).handoff.evidence.includes(unsent.entryId));

    const phone = await propose('phone',{channel:'phone',destination:'+12025550111',subject:null,body:'Fixture script.'});
    if (phone.state !== 'reserved') assert.fail('Expected reserved phone fixture');
    const reports = await Promise.all([report('phone',phone.revision,'no_answer'),report('phone',phone.revision,'no_answer')]);
    assert.deepEqual(reports.map(response=>response.status).sort(),[200,409]);
    assert.equal((await verifySelected(task('phone'))).report?.outcome,'no_answer');

    const phoneCallback = {channel:'phone',destination:'+12025550111',subject:null,body:'Synthetic callback.'} as const;
    const dismissed = await propose('dismissed',phoneCallback);
    assert.equal(dismissed.state,'reserved');
    async function writeHandoff(id:string, status:'open'|'cancelled', review?:'dismissed') {
      const target=`opportunities/${opportunityId}/handoffs/${id}`;
      const before=await snapshot(db,target,true);
      await json(person('/delegation/handoffs',{
        operation:'orbit.handoff.upsert',operationKey:random(),target,expectedRevision:before.revision,
        expectedAudienceRevision:before.audience.audienceRevision,review,
        content:{title:'Synthetic follow-up',description:'Review the meeting materials',assigneeId:owner,dueAt:null,status},
      }),200);
    }
    await writeHandoff('dismissed','cancelled','dismissed');
    await assert.rejects(propose('before-unrelated-merge',phoneCallback),code('RESERVED_SOURCE_CHANGED'));
    const otherSource=await submitInquiry('fixture-other-source',otherRecipient);
    const other=await proposeReservedAct(db,{actor:agent.native.principal_id,client:agent.native.client_id,grant:agent.native},transport,{
      ...await selection('unrelated-open',{...phoneCallback,destination:'+12025550112'}),contactId:otherId,sourceSignalId:otherSource,
    });
    assert.equal(other.state,'reserved');
    await writeHandoff('unrelated-ordinary','open');
    const retained = async () => (await db.prepare(`SELECT id,status,revision FROM handoff_tasks
      WHERE id IN('dismissed','phone','unrelated-open','unrelated-ordinary') ORDER BY id`).all()).results;
    const beforeMerge=await retained();
    assert.equal(beforeMerge.length,4);
    const duplicates=(await json<{groups:{id:string;mergeReviewToken:string}[][]}>(person('/api/v1/records/contact/duplicates'),200)).groups;
    const pair=duplicates.find(group=>group.some(row=>row.id===survivor)&&group.some(row=>row.id===retired))!;
    const token=(id:string)=>pair.find(row=>row.id===id)!.mergeReviewToken;
    await json(person('/api/v1/records/contact/merge',{
      survivorId:survivor,retiredId:retired,confirmed:true,choices:{email:'survivor'},
      reviewed:{survivor:token(survivor),retired:token(retired)},
    }),200);
    assert.deepEqual(await retained(),beforeMerge);
    await json(person('/api/v1/records/contact/'+erased,{confirmed:true},ownerCookie,'DELETE'),200);
    assert.deepEqual(await retained(),beforeMerge);
    assert.equal((await verifySelected(task('phone'))).report?.outcome,'no_answer');
    assert.equal((await person(url('unrelated-open'))).status,200);
    await assert.rejects(propose('after-unrelated-erasure',phoneCallback),code('RESERVED_SOURCE_CHANGED'));
    assert.equal((await person(url('after-unrelated-erasure'))).status,404);
    // Continue the same customer flow from a genuine later enquiry.
    selectedSource=await submitInquiry('fixture-post-merge-fresh-source');
    const reply = await propose('reply');
    const replyCompetitor = await propose('operator-reply-competitor',phoneCallback);
    assert.equal(replyCompetitor.state,'reserved');
    if (reply.state !== 'reserved') assert.fail('Expected reserved reply fixture');
    await json(report('reply',reply.revision,'reply'),200);
    assert.equal((await verifySelected(task('reply'))).providerEvidence,null);
    assert.deepEqual(submissions,[]);
    assert.equal((await verifySelected(task('operator-reply-competitor'))).state,'cancelled');
    const afterOperator = await propose('after-operator-reply',phoneCallback).catch(error => error);
    selectedSource=await submitInquiry('fixture-post-operator-reply');

    async function draft(id:string,subject:string) {
      return (await json(person(`/api/v1/workbench/opportunities/${opportunityId}/drafts`,{contactId:id,subject,body:'Synthetic unrelated draft'}),201)).id;
    }
    const competingCallback = await propose('competing-callback',{
      channel:'phone',destination:'+12025550111',subject:null,body:'Synthetic competing callback.',
    });
    assert.equal(competingCallback.state,'reserved');
    const preceding = await draft(contactId,'Independent thread');
    const mailbox = await syntheticMailbox({db,actor:owner},security);
    const preview = await json(person(`/api/v1/workbench/drafts/${preceding}/approval-preview?mailboxSourceId=${mailbox.id}`),200);
    const sent = await json(person(`/api/v1/workbench/drafts/${preceding}/approve`,{revision:1,mailboxSourceId:mailbox.id,mailboxReviewHash:preview.mailboxReviewHash,quietHoursConfirmation:preview.localTime}),200);
    assert.deepEqual(submissions,[recipient]);
    const parentMessage = await db.prepare('SELECT message_id FROM outbound_messages WHERE id=?').bind(sent.id).first<string>('message_id');
    assert.equal(edge.submissions[0]!.messageId,parentMessage);
    assert.ok(edge.submissions[0]!.raw.includes('From: '+mailbox.address+'\r\n'));
    const mailDate=await nextMailDate();
    const replyId = '<fixture-reply@example.test>';
    const signedReply = new URLSearchParams({from:recipient,envelope:JSON.stringify({from:recipient,to:[mailbox.address]}),subject:'Independent reply',text:'Synthetic independent reply',
      headers:`Message-ID: ${replyId}\r\nDate: ${mailDate}\r\nIn-Reply-To: ${parentMessage}\r\n`}).toString();
    const result = await json(request('/api/v1/mail/events/reply',{method:'POST',body:signedReply,headers:{
      'content-type':'application/x-www-form-urlencoded',...await keys.headers('reply',Buffer.from(signedReply),'192.0.2.15'),
    }}),200);
    assert.deepEqual(result,{accepted:true,results:[{index:0,outcome:'applied'}]});
    const signedSignal = await db.prepare("SELECT id FROM signals WHERE source_id='sendgrid-replies' AND source_event_id=?").bind(replyId).first<string>('id');
    assert.ok(signedSignal);
    const verified = await verifySelected(task('reply'),signedSignal);
    assert.equal(verified.report?.outcome,'reply');
    assert.deepEqual(verified.providerEvidence,{kind:'related_provider_reply',signalId:signedSignal,
      occurredAt:await db.prepare('SELECT occurred_at FROM signals WHERE id=?').bind(signedSignal).first('occurred_at')});
    assert.equal((await verifySelected(task('reply'),sourceSignalId)).providerEvidence,null);
    assert.equal((await verifySelected(task('competing-callback'))).state,'cancelled');
    assert.equal((await person(url('competing-callback'))).status,409);

    await assert.rejects(propose('revived-callback',{
      channel:'phone',destination:'+12025550111',subject:null,body:'Same enquiry under a new ID.',
    }),code('RESERVED_SOURCE_CHANGED'));
    assert.equal(await db.prepare("SELECT id FROM handoff_tasks WHERE id='revived-callback'").first(),null);
    selectedSource=await submitInquiry('fixture-unthreaded-enquiry');
    const beforeHeld = await propose('before-held-reply',phoneCallback);
    assert.equal(beforeHeld.state,'reserved');
    const heldMail = new FormData();
    heldMail.append('files',new File([eml({
      From:recipient,To:'owner@orbit.test',Subject:'Synthetic unthreaded answer',
      Date:new Date().toUTCString(),'Message-ID':'<unthreaded-case@capture.test>',
    },'The synthetic customer replied.')],'answer.eml',{type:'message/rfc822'}));
    await json(request('/api/v1/capture/imports',{method:'POST',headers:{cookie:ownerCookie,origin},body:heldMail}),201);
    const held = await db.prepare(`SELECT s.id FROM signals s WHERE s.type='email.replied' AND s.confidence='observed'
      AND s.linking_basis='Held for review' AND json_extract(s.payload_json,'$.email')=?
      AND NOT EXISTS(SELECT 1 FROM signal_links WHERE signal_id=s.id)`).bind(recipient).first();
    assert.ok(held);
    assert.equal((await verifySelected(task('before-held-reply'))).state,'cancelled');
    const afterCapture = await propose('after-held-reply',phoneCallback).catch(error => error);
    selectedSource=await submitInquiry('fixture-fresh-source-event');
    const stopped = await propose('stop'), competing = await propose('competing');
    if (stopped.state !== 'reserved' || competing.state !== 'reserved') assert.fail('Expected two native handoffs');
    const nextAt = new Date(Date.now()+2*86400000);
    while (nextAt.getUTCDay()===0 || nextAt.getUTCDay()===6) nextAt.setUTCDate(nextAt.getUTCDate()+1);
    nextAt.setUTCHours(14,0,0,0);
    async function schedule(id:string,subject:string) {
      return (await json(person(`/api/v1/workbench/drafts/${await draft(id,subject)}/approve`,{revision:1,scheduledAt:nextAt.toISOString()}),200)).id;
    }
    const queued = await schedule(contactId,'Queued for fixture'), scheduled = await schedule(contactId,'Later fixture follow-up');
    const unaffected = await schedule(otherId,'A different person on the same deal');
    await db.prepare("UPDATE outbound_messages SET state='queued' WHERE id=?").bind(queued).run();
    await json(report('stop',stopped.revision,'stop'),200);
    const messageState = (id:string) => db.prepare('SELECT state FROM outbound_messages WHERE id=?').bind(id).first<string>('state');
    assert.deepEqual(await Promise.all([queued,scheduled,unaffected,sent.id].map(messageState)),['cancelled','cancelled','scheduled','accepted']);
    assert.equal((await verifySelected(task('competing'))).state,'cancelled');
    assert.equal((await person(url('competing'))).status,409);
    assert.equal(await db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(contactId).first('contactability'),'do_not_contact');
    assert.equal((await verifySelected(task('stop'))).report?.outcome,'stop');
    assert.deepEqual(submissions,[recipient]);
    const reopened = ['after-operator-reply','after-held-reply'];
    const openedStates = await Promise.all(reopened.map(async id=>(await person(url(id))).status));
    assert.ok(code('RESERVED_SOURCE_CHANGED')(afterOperator));
    assert.ok(code('RESERVED_SOURCE_CHANGED')(afterCapture));
    assert.deepEqual(openedStates,[404,404]);
    for (const id of reopened) assert.equal(await db.prepare('SELECT id FROM handoff_tasks WHERE id=?').bind(id).first(),null);
    await json(person('/api/v1/records/contact/'+contactId,{confirmed:true},ownerCookie,'DELETE'),200);
    assert.equal(await db.prepare('SELECT count(*) n FROM prospect_reserved_acts WHERE contact_id=?').bind(contactId).first('n'),0);
    assert.equal(await db.prepare("SELECT contact_id FROM prospect_reserved_acts WHERE handoff_id='unrelated-open'").first('contact_id'),otherId);
    assert.equal(await db.prepare('SELECT contact_id FROM prospect_follow_up_stops WHERE contact_id=?').bind(contactId).first(),null);
    assert.equal(await db.prepare("SELECT count(*) n FROM timeline_entries WHERE source='prospect-reserved'").first('n'),0);
    await assert.rejects(verifySelected(task('stop')),code('NOT_FOUND'));
  } finally {
    await state.dispose();
  }
}
