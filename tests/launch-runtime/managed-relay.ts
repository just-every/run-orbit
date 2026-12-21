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
import {replyForm} from '../support/signed-reply';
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
      return {email,contactId,path:'workbench/opportunities/'+deal.id};
    }
    const a=await customer('first'), b=await customer('second'), c=await customer('third');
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
    async function relayEvent(fields:object,signer=secret,clock=timestamp) {
      const body=JSON.stringify([{...event,...fields}]);
      const response=await worker.fetch(origin+'/api/v1/mail/events/relay',{method:'POST',body,
        headers:{'Content-Type':'application/json','x-rer-mail-timestamp':String(clock),
          'x-rer-mail-signature':await signRelayBody(signer,String(clock),body)}});
      return response.status;
    }
    const match={sg_message_id:rfc};
    assert.equal(await relayEvent(match,crypto.randomUUID()),401);
    assert.equal(await relayEvent(match,secret,timestamp-600),401);
    assert.equal(await relayEvent({...match,rer_product:undefined}),200);
    assert.equal(await relayEvent({messageKey:wire[2]!.messageKey}),200);
    assert.equal(await relayEvent({...match,rer_delivery_id:wire[2]!.messageKey}),200);
    assert.equal(await relayEvent({...match,rer_product:'elsewhere'}),200);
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
    const before=Date.now();
    assert.equal(await relayEvent(match),200);
    assert.equal(await relayEvent(match),200);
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
    async function reply(automatic:boolean,refs=reference) {
      const form=replyForm(c.email,automatic?'<away@outside.test>':refs===reference?'<answer@outside.test>':'<mixed@outside.test>',refs);
      form.set('headers',String(form.get('headers')).replace(/^Date: .+$/m,'Date: '+new Date().toUTCString())
        +(automatic?'\r\nAuto-Submitted: auto-replied':''));
      const request=new Request(origin+'/api/v1/mail/events/reply',{method:'POST',body:form});
      const bytes=Buffer.from(await request.arrayBuffer()), clock=String(Math.floor(Date.now()/1000));
      if(!automatic && refs===reference) {
        const wrongIdentity=await worker.fetch(request.url,{method:'POST',body:bytes,headers:{
          'Content-Type':request.headers.get('Content-Type')!,'x-rer-mail-timestamp':clock,
          'x-rer-mail-signature':await signRelayBody(secret,clock,bytes)}});
        assert.equal(wrongIdentity.status,401);
        assert.equal((await scheduled()).state,'scheduled');
      }
      const signature=sign('sha256',Buffer.concat([Buffer.from(clock),bytes]),parse.privateKey).toString('base64');
      const response=await worker.fetch(request.url,{method:'POST',body:bytes,headers:{
        'Content-Type':request.headers.get('Content-Type')!,'X-Twilio-Email-Event-Webhook-Timestamp':clock,
        'X-Twilio-Email-Event-Webhook-Signature':signature}});
      assert.equal(response.status,200);
    }
    await reply(false,reference+' '+receipt);
    assert.equal((await scheduled()).state,'scheduled');
    await reply(true);
    assert.equal((await scheduled()).state,'scheduled');
    await reply(false);
    assert.equal((await scheduled()).state,'cancelled');

    const missing=await approve(c,'Missing','delivery-unknown');
    assert.equal((await missing()).providerMessageId,null);
    assert.equal(await relayEvent({sg_event_id:'missing',email:c.email,event:'delivered',messageKey:wire[4]!.messageKey}),200);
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
