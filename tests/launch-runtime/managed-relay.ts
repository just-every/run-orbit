import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {getPlatformProxy,unstable_DevEnv} from 'wrangler';
import {signRelayBody} from '../../src/base/sendgrid-event-relay/crypto';
import {WorkbenchRepository} from '../../src/core/features/workbench/repository';
import {createId} from '../../src/core/shared/ids';
import {availablePort} from '../support/available-port';
import {createDependencies} from '../support/dependencies';
import {returnFixtures} from './return-fixtures';
import {replyForm,routeReply} from '../support/signed-reply';
import {identityVars} from '../support/worker-identity.mjs';

type Wire = {to:string; subject:string; text:string; messageKey:string; references?:string; inReplyTo?:string;
  listUnsubscribe?:string; listUnsubscribePost?:boolean};
type Contact = {record:{contactability:string}; timeline:{kind:string; source:string; occurred_at:string; recorded_at:string}[]};
type History = {id:string; state:string; providerMessageId:string|null; optOut:number; retryAfter:string|null};

export async function verifyManagedRelay() {
  const directory=await mkdtemp(join(tmpdir(),'orbit-relay-')), runtime=new unstable_DevEnv();
  let platform:Awaited<ReturnType<typeof getPlatformProxy<{DB:D1Database}>>>|undefined;
  try {
    // Run the full migration chain separately from the Worker on slower builders.
    execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB',
      '--local','--config','wrangler.jsonc','--persist-to',directory],{env:{...process.env,CI:'1'},stdio:'ignore'});
    platform=await getPlatformProxy<{DB:D1Database}>({configPath:'wrangler.jsonc',envFiles:['tests/support/no-local-settings.env'],
      persist:{path:join(directory,'v3')},remoteBindings:false});
    const db=platform.env.DB, deps=createDependencies(db), actor=createId(), stage=createId(), owner='operator@sender.test';
    await deps.auth.ensureOperator({id:actor,email:owner,displayName:'Operator'});
    await db.prepare('UPDATE operators SET setup_owner=1 WHERE id=?').bind(actor).run();
    await deps.workspace.ensureWorkspace({name:'Relay exercise',timezone:'UTC',currency:'USD',workingHours:{},
      staleIntervalDays:14,awaitingResponseWorkingDays:5,freeMailDomains:[]});
    await deps.workspace.ensurePipelineStage({id:stage,name:'First',position:0});
    async function customer(name:string) {
      const email=name+'@outside.test';
      const deal=await new WorkbenchRepository(db).createOpportunity({title:name,companyName:name,
        contactName:name,email,stageId:stage,valueCents:0},actor);
      const contactId=await db.prepare('SELECT contact_id FROM opportunity_contacts WHERE opportunity_id=?')
        .bind(deal.id).first<string>('contact_id');
      return {email,contactId,dealId:deal.id,path:'workbench/opportunities/'+deal.id};
    }
    const a=await customer('first'), b=await customer('second'), c=await customer('third');
    const d=await customer('record'), originals=await returnFixtures(db,actor,c,d);
    const session=await deps.auth.createSession(actor);
    await platform.dispose();
    platform=undefined;

    const port=await availablePort(), origin='https://127.0.0.1:'+port, relay='https://relay.test/send';
    const secret=crypto.randomUUID(), auth=crypto.randomUUID(), parse=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const vars={...identityVars(origin,owner),MAIL_PROVIDER:'rer',MAIL_FROM:'sales@sender.test',MAIL_RELAY_URL:relay,
      MAIL_API_KEY:auth,RER_MAIL_RELAY_SECRET:secret,SENDGRID_PARSE_PUBLIC_KEY:parse.publicKey.export({type:'spki',format:'der'}).toString('base64')};
    const wire:Wire[]=[];
    const receipt='<Case.1+sale@sender.test>';
    const worker=await runtime.startWorker({config:'dist/server/wrangler.json',
      bindings:Object.fromEntries(Object.entries(vars).map(([name,value])=>[name,{type:'secret_text' as const,value}])),
      dev:{remote:false,persist:directory,watch:false,inspector:false,
        server:{hostname:'127.0.0.1',port,secure:true},origin:{secure:true},outboundService:async request=>{
          assert.ok(request.url===relay && request.method==='POST' && request.headers.get('authorization')==='Bearer '+auth);
          const body=await request.json() as Wire;
          wire.push(body);
          if(body.subject==='Missing')return Response.json({},{status:202});
          if(body.subject==='Rejected')return new Response(null,{status:422});
          if(body.subject==='Limited')return new Response(null,{status:429});
          return Response.json({messageId:wire.length===1?receipt:'<mail'+wire.length+'@sender.test>'},{status:202});
        }}});
    await worker.ready;
    async function api<T=unknown>(path:string,body?:unknown,status=200) {
      const response=await worker.fetch(origin+'/api/v1/'+path,{method:body===undefined?'GET':'POST',
        headers:{Cookie:'__Host-orbit_session='+session.token,Origin:origin,'Content-Type':'application/json'},
        body:JSON.stringify(body)});
      assert.equal(response.status,status,path);
      return response.json() as Promise<T>;
    }
    async function approve(person:typeof a,subject:string,state='accepted') {
      const draft=await api<{id:string}>(person.path+'/drafts',{contactId:person.contactId,subject,body:'Reviewed text'},201);
      const path='workbench/drafts/'+draft.id, preview=await api<{localTime:string}>(path+'/approval-preview');
      const options=state==='scheduled'?{scheduledAt:new Date(Date.now()+86400000).toISOString()}:{quietHoursConfirmation:preview.localTime};
      const count=wire.length;
      const result=await api<{id:string;state:string}>(path+'/approve',{revision:1,...options},['accepted','scheduled'].includes(state)?200:502);
      assert.equal(result.state,state==='deferred'?'scheduled':state);
      assert.equal(wire.length,count+(state==='scheduled'?0:1));
      if(state!=='scheduled') {
        const digest=createHash('sha256').update(draft.id+':1').digest('hex');
        assert.ok(wire[count]!.messageKey==='orbit:'+digest);
        assert.equal(wire[count]!.subject,subject);
        assert.equal(wire[count]!.to,person.email);
      }
      return async()=>{
        const {messages}=await api<{messages:History[]}>(person.path+'/messages');
        const saved=messages.find(m=>m.id===result.id);
        assert.ok(saved);
        return saved;
      };
    }
    const first=await approve(a,'First');
    assert.equal((await first()).providerMessageId,receipt);
    assert.equal((await first()).optOut,0);
    assert.deepEqual(Object.keys(wire[0]!).sort(),['messageKey','subject','text','to']);
    assert.ok(wire[0]!.text==='Reviewed text');
    await api('settings/opt-out/one_to_one',{carries:true,removalAllowed:true});
    const second=await approve(a,'Second'), follow=wire[1]!;
    assert.equal((await first()).optOut,0);
    assert.equal((await second()).optOut,1);
    assert.deepEqual(Object.keys(follow).sort(),['inReplyTo','listUnsubscribe','listUnsubscribePost','messageKey','references','subject','text','to']);
    assert.equal(follow.references,receipt);
    assert.equal(follow.inReplyTo,receipt);
    assert.ok(follow.messageKey!==wire[0]!.messageKey);
    assert.ok(follow.listUnsubscribePost===true && follow.listUnsubscribe?.startsWith('<'+origin+'/unsubscribe/'));
    const link=follow.listUnsubscribe.slice(1,-1);
    assert.ok(follow.text==='Reviewed text\n\nUnsubscribe: '+link);
    const waiting=await approve(a,'Waiting','scheduled');
    assert.equal((await worker.fetch(link)).status,200);
    assert.equal((await waiting()).state,'scheduled');
    assert.equal((await api<Contact>('records/contact/'+a.contactId)).record.contactability,'contactable');
    assert.equal((await worker.fetch(link,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:'List-Unsubscribe=One-Click'})).status,200);
    assert.equal((await waiting()).state,'cancelled');
    assert.equal((await api<Contact>('records/contact/'+a.contactId)).record.contactability,'do_not_contact');
    assert.equal(wire.length,2);

    // The relay signature authenticates a batch. It does not prove a message matched.
    const bounced=await approve(b,'Bounce'), pending=await approve(b,'Later','scheduled');
    const rfc=(await bounced()).providerMessageId!;
    assert.equal(rfc,'<mail3@sender.test>');
    const timestamp=Math.floor(Date.now()/1000), occurred=timestamp-3600;
    const event={sg_event_id:'bounce-1',email:b.email,event:'bounce',type:'bounce',timestamp:occurred,rer_product:'orbit'};
    async function relayBatch(items:object[],signer=secret,clock=timestamp) {
      const body=JSON.stringify(items.map(fields=>({...event,...fields})));
      const response=await worker.fetch(origin+'/api/v1/mail/events/relay',{method:'POST',body,
        headers:{'Content-Type':'application/json','x-rer-mail-timestamp':String(clock),
          'x-rer-mail-signature':await signRelayBody(signer,String(clock),body)}});
      return response;
    }
    async function relayEvent(fields:object,signer=secret,clock=timestamp) {
      return (await relayBatch([fields],signer,clock)).status;
    }
    async function outcomes(response:Response,...expected:string[]){
      assert.equal(response.status,200);
      assert.deepEqual(await response.json(),{accepted:true,results:expected.map((outcome,index)=>({index,outcome}))});
    }
    async function batch(items:object[],...expected:string[]){
      await outcomes(await relayBatch(items),...expected);
    }
    const match={sg_message_id:rfc};
    assert.equal(await relayEvent(match,crypto.randomUUID()),401);
    assert.equal(await relayEvent(match,secret,timestamp-600),401);
    const wrong={...match,sg_event_id:'wrong',event:'spamreport',email:a.email};
    const bare={sg_event_id:'bare',sg_message_id:rfc.slice(1,-1)};
    const early={sg_event_id:'early',messageKey:wire[2]!.messageKey};
    const collision={sg_event_id:'collision',sg_message_id:originals.duplicate.thread,email:c.email};
    const recordMatch={sg_event_id:'record',email:d.email,sg_message_id:originals.mail.thread,
      rer_delivery_id:originals.mail.id,event:'delivered'};
    await batch([
      {...match,sg_event_id:'no-product',rer_product:undefined},early,
      {...match,sg_event_id:'key-as-delivery',rer_delivery_id:wire[2]!.messageKey},
      {...match,sg_event_id:'product',rer_product:'elsewhere'},wrong,bare,collision,
      {...match,sg_event_id:'bad-key',messageKey:wire[0]!.messageKey},
      {...recordMatch,sg_event_id:'split',sg_message_id:rfc},
      {...recordMatch,sg_event_id:'record-wrong',email:b.email,event:'unsubscribe'},recordMatch
    ],'unlinked','pending','conflict','unlinked','conflict','pending','conflict','conflict','conflict','conflict','applied');
    await batch([early,bare,wrong,{...wrong,email:b.email},recordMatch,{...recordMatch,event:'spamreport'}],
      'pending','pending','conflict','conflict','duplicate-of-applied','conflict');
    await batch([
      {...recordMatch,sg_event_id:'old-drop',event:'dropped',timestamp:occurred-1},
      {...recordMatch,sg_event_id:'equal-bounce',event:'bounce',type:'blocked'},
      {...recordMatch,sg_event_id:'smtp-conflict',event:'spamreport','smtp-id':receipt}
    ],'applied','applied','conflict');
    const recordState=async(id:string)=>(await api<{messages:History[]}>('workbench/records/contact/'+d.contactId+'/mail'))
      .messages.find(row=>row.id===id)?.state;
    assert.equal(await recordState(originals.mail.id),'delivered');
    assert.equal(await recordState(originals.waiting.id),'scheduled');
    assert.equal((await api<Contact>('records/contact/'+d.contactId)).record.contactability,'contactable');
    assert.equal((await api<Contact>('records/contact/'+c.contactId)).record.contactability,'contactable');
    assert.ok((await api<{lastEventAt:string|null}>('workbench/delivery-outcomes')).lastEventAt);
    assert.equal((await bounced()).state,'accepted');
    assert.equal((await pending()).state,'scheduled');
    const permission=async()=> (await api<Contact>('records/contact/'+b.contactId)).record.contactability;
    assert.equal(await permission(),'contactable');
    assert.equal(await relayEvent({sg_event_id:'temporary',event:'deferred',type:'blocked',...match}),200);
    assert.equal(await relayEvent({sg_event_id:'temporary',...match}),200,'Changed event ID payload is held');
    assert.equal((await bounced()).state,'accepted');
    assert.equal((await pending()).state,'scheduled');
    assert.equal(await permission(),'contactable');
    await batch([{...match,sg_event_id:'exact-key',messageKey:wire[2]!.messageKey,'smtp-id':rfc,event:'processed'}],'applied');
    assert.equal((await bounced()).state,'accepted');
    const before=Date.now();
    await batch([match,match,{...match,event:'delivered'}],'applied','duplicate-of-applied','conflict');
    await batch([{...match,sg_event_id:'older-delivery',timestamp:occurred-60,event:'delivered'}],'applied');
    assert.equal((await bounced()).state,'bounced');
    assert.equal((await pending()).state,'cancelled');
    assert.equal(await permission(),'do_not_contact');
    const history=await api<Contact>('records/contact/'+b.contactId);
    const rows=history.timeline.filter(entry=>entry.kind==='provider.bounce');
    assert.equal(rows.length,1);
    assert.equal(rows[0].source,'sendgrid');
    assert.equal(rows[0].occurred_at,new Date(occurred*1000).toISOString());
    assert.ok(Date.parse(rows[0].recorded_at)>=before && Date.parse(rows[0].recorded_at)<=Date.now());

    // Parse has a separate signing identity. An automatic reply must leave the schedule intact.
    const sent=await approve(c,'Question'), scheduled=await approve(c,'Follow-up','scheduled');
    const reference=(await sent()).providerMessageId!;
    assert.equal(reference,'<mail4@sender.test>');
    async function parsePost(form:FormData,checkIdentity=false) {
      const request=new Request(origin+'/api/v1/mail/events/reply',{method:'POST',body:form});
      const bytes=Buffer.from(await request.arrayBuffer()), clock=String(Math.floor(Date.now()/1000));
      if(checkIdentity) {
        const wrongIdentity=await worker.fetch(request.url,{method:'POST',body:bytes,headers:{
          'Content-Type':request.headers.get('Content-Type')!,'x-rer-mail-timestamp':clock,
          'x-rer-mail-signature':await signRelayBody(secret,clock,bytes)}});
        assert.equal(wrongIdentity.status,401);
        assert.equal((await scheduled()).state,'scheduled');
      }
      const signature=sign('sha256',Buffer.concat([Buffer.from(clock),bytes]),parse.privateKey).toString('base64');
      return worker.fetch(request.url,{method:'POST',body:bytes,headers:{
        'Content-Type':request.headers.get('Content-Type')!,'X-Twilio-Email-Event-Webhook-Timestamp':clock,
        'X-Twilio-Email-Event-Webhook-Signature':signature}});
    }
    const routed=(refs=originals.deal.thread,email=c.email)=>routeReply(replyForm(email,'<'+createId()+'@outside.test>',refs),email);
    const headersOnly=replyForm(c.email,'<answer@outside.test>',reference);
    await outcomes(await parsePost(headersOnly,true),'unlinked');
    await outcomes(await parsePost(routed(reference)),'unlinked');
    // The managed relay chooses its own return path. Orbit retains no direct route for it in either store.
    const live=await runtime.runtimes.find(controller=>controller.mf)!.mf!.getD1Database('DB');
    assert.equal(await live.prepare('SELECT (SELECT count(*) FROM outbound_return_routes)+(SELECT count(*) FROM record_mail_outbound_return_routes) AS n').first('n'),0);
    await outcomes(await parsePost(routed(reference+' '+receipt)),'unlinked');
    const misrouted=routed();
    misrouted.set('envelope',JSON.stringify({from:c.email,to:['other@sender.test']}));
    misrouted.set('to','other@sender.test');
    await outcomes(await parsePost(misrouted),'conflict');
    const wrongTo=routed();
    wrongTo.append('headers','To: unrelated@outside.test');
    await outcomes(await parsePost(wrongTo),'unlinked');
    const missingEnvelope=routed();
    missingEnvelope.delete('envelope');
    await outcomes(await parsePost(missingEnvelope),'unlinked');
    const duplicateEnvelope=routed();
    duplicateEnvelope.append('envelope',String(duplicateEnvelope.get('envelope')));
    await outcomes(await parsePost(duplicateEnvelope),'unlinked');
    const multiple=routed();
    multiple.set('envelope',JSON.stringify({from:c.email,to:['returns@orbit.test','other@sender.test']}));
    await outcomes(await parsePost(multiple),'unlinked');
    const spoof=routed();
    spoof.set('envelope',JSON.stringify({from:b.email,to:['returns@orbit.test']}));
    await outcomes(await parsePost(spoof),'unlinked');
    const mixed=routed();
    mixed.append('headers','In-Reply-To: '+originals.mail.thread);
    await outcomes(await parsePost(mixed),'unlinked');
    await outcomes(await parsePost(routed(originals.duplicate.thread)),'conflict');
    const earlyReply=routed();
    earlyReply.set('headers',String(earlyReply.get('headers')).replace(/^Date: .+$/m,'Date: '+new Date(0).toUTCString()));
    await outcomes(await parsePost(earlyReply),'pending');
    await outcomes(await parsePost(earlyReply),'pending');
    const away=routed();
    away.append('headers','Auto-Submitted: auto-replied');
    await outcomes(await parsePost(away),'applied');
    assert.equal((await scheduled()).state,'scheduled');
    const human=routed();
    await outcomes(await parsePost(human),'applied');
    await outcomes(await parsePost(human),'duplicate-of-applied');
    human.set('text','Changed evidence');
    await outcomes(await parsePost(human),'conflict');
    assert.equal((await scheduled()).state,'cancelled');
    const premature=routed(originals.waiting.thread,d.email);
    await outcomes(await parsePost(premature),'pending');
    await outcomes(await parsePost(premature),'pending');
    const recordWrong=routed(originals.mail.thread,d.email);
    recordWrong.set('to','other@sender.test');
    await outcomes(await parsePost(recordWrong),'unlinked');
    assert.equal(await recordState(originals.waiting.id),'scheduled');
    const recordReply=routed(originals.mail.thread,d.email);
    await outcomes(await parsePost(recordReply),'applied');
    await outcomes(await parsePost(recordReply),'duplicate-of-applied');
    assert.equal(await recordState(originals.waiting.id),'cancelled');
    assert.equal((await api<Contact>('records/contact/'+d.contactId)).record.contactability,'contactable');
    await batch([{...recordMatch,sg_event_id:'record-stop',event:'bounce',timestamp:occurred-5}],'applied');
    assert.equal(await recordState(originals.mail.id),'delivered');
    assert.equal((await api<Contact>('records/contact/'+d.contactId)).record.contactability,'do_not_contact');

    const missing=await approve(c,'Missing','delivery-unknown');
    assert.equal((await missing()).providerMessageId,null);
    await batch([{sg_event_id:'missing',email:c.email,event:'delivered',messageKey:wire[4]!.messageKey}],'pending');
    const rejected=await approve(c,'Rejected','failed');
    assert.equal((await rejected()).state,'failed');
    const limited=await approve(c,'Limited','deferred');
    assert.ok((await limited()).retryAfter);
    assert.equal((await missing()).state,'delivery-unknown');
    assert.equal(wire.length,7);
    assert.equal(await relayEvent({sg_event_id:'blocked',email:c.email,type:'blocked',sg_message_id:reference}),200);
    assert.equal((await sent()).state,'bounced');
    assert.equal((await limited()).state,'scheduled');
    assert.equal((await api<Contact>('records/contact/'+c.contactId)).record.contactability,'contactable');
  } finally {
    try { await runtime.teardown(); await platform?.dispose(); }
    finally { await rm(directory,{recursive:true,force:true}); }
  }
}
