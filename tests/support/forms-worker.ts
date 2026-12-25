import {retainedReturnRoute,type ReturnWire} from './return-mailbox';
import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {unstable_DevEnv} from 'wrangler';
import {availablePort} from './available-port';
import {accessToken,autonomousPolicy,policyEnvelope,signJws} from '../../src/base/modules/agent-door/conformance/crypto.mjs';
import {isolatedDatabase} from './isolated-database';
import {openedFromBusiness} from './business-open';

/** Real emitted Worker and edition D1. Keep the signing pair in this process only. */
export async function formsWorker(mail?:{parseKey:string; eventKey?:string; sends:unknown[]; timezone?:string; config?:string; /** Null leaves first-run setup to the owner. */setup?:object|null; owner?:string; respond?:()=>Promise<Response>;
 /** Sell through a company mail relay instead: everything Orbit asks of it arrives at `answer`. */
 relay?:{url:string;key:string;/** Null: none is set. */replyTo?:string|null;answer:(request:Request)=>Promise<Response>}},eventKey=mail?.eventKey){
 const port=await availablePort(),origin='https://127.0.0.1:'+port,issuer='https://business.example.test',installationId='orbit-forms',business='test-business';
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const keys={test:await crypto.subtle.exportKey('jwk',publicKey)},email=mail?.owner??'owner@orbit.example.test';
 const ctx={origin,business,person:{sub:'company-owner',email},agentId:'forms-agent',consent:'forms-consent',
  signer:{issuer,installationId,privateKey,kid:'test'},surface:{specialist:'sales rep',tools:[]},seq:0,revision:0};
 const fixture=await isolatedDatabase();
 await fixture.close();
 const values={...(eventKey?{SENDGRID_WEBHOOK_PUBLIC_KEY:eventKey}:{}),...(mail?{
   MAIL_PROVIDER:'sendgrid',MAIL_FROM:'seller@orbit.example.test',MAIL_REPLY_TO:'reply@orbit.example.test',
   SENDGRID_UNSUBSCRIBE_GROUP_ID:'1',SENDGRID_API_KEY:crypto.randomUUID(),SENDGRID_PARSE_PUBLIC_KEY:mail.parseKey,
 }:{}),AUTH_ORIGIN:origin,OWNER_EMAIL:email,SETUP_TOKEN:crypto.randomUUID().repeat(2),SESSION_SECRET:crypto.randomUUID()+crypto.randomUUID(),
   ORBIT_ENCRYPTION_KEY:(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-',''),
   RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,RER_OWNER_CLAIM_APP_ORIGIN:origin,
   RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify(keys),RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:origin,subject:installationId,keys})};
 const bindings=Object.fromEntries(Object.entries(values).map(([name,value])=>[name,{type:'secret_text' as const,value}]));
 const returnRoutes=new Map<string,string>();
 let runtime=new unstable_DevEnv(),cookie='',rpc=0,outbound=0;
 const start=async()=>{
  if(mail?.relay?.replyTo===null)delete bindings.MAIL_REPLY_TO;
  if(mail?.relay)Object.assign(bindings,Object.fromEntries(Object.entries({MAIL_PROVIDER:'rer',MAIL_RELAY_URL:mail.relay.url,MAIL_API_KEY:mail.relay.key,...(mail.relay.replyTo?{MAIL_REPLY_TO:mail.relay.replyTo}:{})}).map(([name,value])=>[name,{type:'secret_text' as const,value}])));
  const instance=await runtime.startWorker({config:mail?.config??'dist/server/wrangler.json',bindings,dev:{
   remote:false,persist:fixture.directory,watch:false,inspector:false,origin:{secure:true},server:{hostname:'127.0.0.1',port},
   outboundService:async request=>{
    if(mail?.relay&&new URL(request.url).origin===new URL(mail.relay.url).origin)return mail.relay.answer(request as unknown as Request);
    if(mail && request.method==='POST' && request.url==='https://api.sendgrid.com/v3/mail/send'){
     const wire=await request.json() as ReturnWire;
     mail.sends.push(wire);
     const local=runtime.runtimes.find(controller=>controller.mf)?.mf;
     assert.ok(local);
     await retainedReturnRoute(await local.getD1Database('DB'),wire);
     returnRoutes.set(wire.headers['Message-ID']!,wire.reply_to.email);
     if(mail.respond)return mail.respond();
     return new Response(null,{status:202,headers:{'x-message-id':'synthetic-workshop'}});
    }
    outbound++;throw Error('unexpected outbound request');
   }
  }});
  await instance.ready;
  return instance;
 };
 let worker:Awaited<ReturnType<typeof start>>;
 const request=(path:string,body?:unknown,headers:Record<string,string>={},method='POST')=>worker.fetch(origin+path,{
  ...(body===undefined?{}:{method,body:JSON.stringify(body)}),headers:{Origin:origin,'Content-Type':'application/json',...headers},redirect:'manual'});
 const native=async(path:string,body?:unknown,method?:string)=>{
  if(!(body instanceof FormData))return request(path,body,{Cookie:cookie},method);
  const upload=new Request(origin+path,{method:method??'POST',body});
  return worker.fetch(upload.url,{method:upload.method,body:new Uint8Array(await upload.arrayBuffer()),redirect:'manual',
    headers:{Origin:origin,Cookie:cookie,'Content-Type':upload.headers.get('content-type')!}});
 };
 const formPost=(path:string,fields:Record<string,string>,operator=false,headers:Record<string,string>={})=>worker.fetch(origin+path,{
  method:'POST',headers:{Origin:origin,...(operator?{Cookie:cookie}:{}),...headers},body:new URLSearchParams(fields),redirect:'manual'});
 const inbound=(body:Uint8Array<ArrayBuffer>,headers:Record<string,string>)=>worker.fetch(origin+'/api/v1/mail/events/reply',{
  method:'POST',body,headers,redirect:'manual'});
 const signed=(scope:string,claims:object={})=>accessToken(ctx,{...claims,scope});
 const agentPost=async(path:string,body:object)=>request(path,body,{Authorization:'Bearer '+await signed('forms:publish')});
 async function sendCall(name:string,args:object,scope:string,requestState?:string,claims?:object){
  const method=name?'tools/call':'resources/read',version='2026-07-28';
  return request('/mcp',{jsonrpc:'2.0',id:++rpc,method,params:{...(name?{name,arguments:args,requestState}:args),_meta:{'io.modelcontextprotocol/protocolVersion':version}}},
   {Authorization:'Bearer '+await signed(scope,claims),'MCP-Method':method,'MCP-Name':name||String((args as {uri:string}).uri),'MCP-Protocol-Version':version});
 }
 async function discover(scope:string){
  const method='tools/list',version='2026-07-28';
  const response=await request('/mcp',{jsonrpc:'2.0',id:++rpc,method,params:{_meta:{'io.modelcontextprotocol/protocolVersion':version}}},
   {Authorization:'Bearer '+await signed(scope),'MCP-Method':method,'MCP-Protocol-Version':version});
  assert.equal(response.status,200);
  return (await response.json() as any).result.tools;
 }
 async function call(name:string,args:object,scope:string,requestState?:string,claims?:object){
  const response=await sendCall(name,args,scope,requestState,claims);
  const {result,error}=await response.json() as any;
  // The door's word about whose text this can be stands beside the tool's own answer.
  const {_notice:notice,...data}=result?.structuredContent??{};
  return {status:response.status,contents:result?.contents,data:result?.structuredContent&&data,notice,requestState:result?.requestState,meta:result?._meta,code:result?._meta?.['com.runeditrun/error']?.code??error?.data?.code};
 }
 // A withdrawal is permanent. A later policy that leaves it out is refused, so the
 // agent comes back under a consent the person gives again. 'forms-consent' in a
 // journey's revoked list means the consent its calls carry at that moment.
 const withdrawn:string[]=[];
 async function adopt(document=autonomousPolicy(),{revoked,...flags}:{revoked?:{agents:string[];consents:string[]};[name:string]:unknown}={}){
  if(revoked){
   assert.deepEqual(revoked,{agents:[],consents:['forms-consent']});
   withdrawn.push(ctx.consent);
  }else if(withdrawn.includes(ctx.consent)){
   const forgetful=await request('/api/rer/agent-policy',{policy:(await policyEnvelope(ctx,document,flags)).policy});
   assert.equal(forgetful.status,409);
   assert.equal((await forgetful.json() as {code:string}).code,'policy_stale');
   ctx.consent='forms-consent-'+(withdrawn.length+1);
  }
  const envelope=await policyEnvelope(ctx,document,{...flags,...(withdrawn.length?{revoked:{agents:[],consents:[...withdrawn]}}:{})});
  assert.equal((await request('/api/rer/agent-policy',{policy:envelope.policy})).status,200);
  ctx.seq++;ctx.revision++;
 }
 /** The Business sends the same policy again before it expires. Its revision stays, so earlier decisions hold. */
 const refresh=(document?:ReturnType<typeof autonomousPolicy>)=>{ctx.revision--;return adopt(document);};
 const dispose=async()=>{await runtime.teardown();await fixture.dispose();assert.equal(outbound,0);};
 try{
  worker=await start();
  const iat=Math.floor(Date.now()/1000),claims={v:1,iss:issuer,aud:origin,email,iat,exp:iat+300};
  const token=await signJws(privateKey,'test','rer-owner-claim+jwt',{...claims,installationId,jti:crypto.randomUUID()});
  const claim=await request('/auth/owner-claim',{token,displayName:'Test Owner',returnTo:'/setup'});
  assert.equal(claim.status,303);
  cookie=claim.headers.get('set-cookie')!.split(';')[0];
  if(mail?.setup!==null)assert.equal((await native('/api/v1/setup',{ownerName:'Test Owner',name:'Test Business',timezone:mail?.timezone??'UTC',currency:'USD',stages:'Open\nQualified\nProposal',...mail?.setup})).status,200);
  async function settings(rev:number,detached=false,team:object[]=[]){
   const iat=Math.floor(Date.now()/1000),settings=await signJws(privateKey,'test','rer-business-settings+jwt',{...claims,iat,exp:iat+300,sub:installationId,business,jti:crypto.randomUUID(),
    rev,values:{display_name:'Test Business'},logo:null,team,owner_id:ctx.person.sub,...(detached?{detached}:{})});
   assert.equal((await request('/api/rer/business-settings',{settings})).status,200);
  }
  await settings(1);
  // The claim only reads in a linked Orbit. The owner decides after opening it from the Business.
  const open=async()=>{
   const local=runtime.runtimes.find(controller=>controller.mf)?.mf;
   assert.ok(local);
   cookie=await openedFromBusiness({DB:await local.getD1Database('DB') as unknown as D1Database,AUTH_ORIGIN:origin,RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId},
    (typ,claims)=>signJws(privateKey,'test',typ,claims),{ownerId:ctx.person.sub,cookie,
    // Node's fetch overwrites Sec-Fetch-Mode, which tells a browser's form post from any other.
    send:async post=>{
     const body=await post.text(),{status,headers,text}=await new Promise<{status:number;headers:Headers;text:string}>((resolve,reject)=>{
      const sent=httpRequest({host:'127.0.0.1',port,path:new URL(post.url).pathname,method:'POST',headers:Object.fromEntries(post.headers)},answer=>{
       const headers=new Headers(),chunks:Buffer[]=[];
       for(let i=0;i<answer.rawHeaders.length;i+=2)headers.append(answer.rawHeaders[i]!,answer.rawHeaders[i+1]!);
       answer.on('data',chunk=>chunks.push(chunk)).on('error',reject).on('end',()=>resolve({status:answer.statusCode!,headers,text:Buffer.concat(chunks).toString()}));
      });
      sent.on('error',reject).end(body);
     });
     return new Response(text||null,{status,headers});
    }});
  };
  await open();
  /** The owner has just confirmed by email, which a new connector asks for. The emailed link itself is tested elsewhere. */
  async function confirm(){
   const local=runtime.runtimes.find(controller=>controller.mf)?.mf;
   assert.ok(local);
   const {meta}=await (await local.getD1Database('DB')).prepare(`UPDATE identity_sessions SET proof_at=?,proof_version=authority_version
    WHERE session_id=(SELECT id FROM sessions ORDER BY created_at DESC,rowid DESC LIMIT 1)`).bind(Date.now()).run();
   assert.equal(meta.changes,1);
  }
  async function restart(inspect:(db:D1Database)=>Promise<void>,replyTo?:string){
   await runtime.teardown();
   await fixture.reopen();
   try{await inspect(fixture.db);}finally{await fixture.close();}
   if(replyTo)bindings.MAIL_REPLY_TO={type:'secret_text',value:replyTo};
   runtime=new unstable_DevEnv();worker=await start();
   // Wrangler's ready promise covers the proxy. Wait for the actual Worker
   // and the reopened D1 before a test can dispatch Cron directly.
   const health=await worker.fetch(origin+'/health');
   assert.equal(health.status,200);
   assert.equal((await health.json() as {ok:boolean}).ok,true);
  }
  /** The Business retires one agent key, named by its token id. */
  const retireKey=async(jti:string,exp:number)=>{
   const iat=Math.floor(Date.now()/1000);
   const revocation=await signJws(privateKey,'test','rer-agent-access-revocation+jwt',{iss:issuer,aud:origin,installation_id:installationId,
    business,token_id:jti,token_exp:exp,iat,exp:iat+200});
   assert.equal((await request('/api/rer/agent-access/revoke',{revocation})).status,200);
  };
  /** The paired Business reads one request for the owner's Today, with the arguments the held call gave it. */
  const today=async(asked:Record<string,string>)=>{
   const iat=Math.floor(Date.now()/1000);
   const pull=await signJws(privateKey,'test','rer-native-approval-read+jwt',{v:1,iss:issuer,aud:origin,sub:installationId,business,manager:asked.actor,
    owner:asked.owner,approval:asked.id,decision:asked.decision,jti:crypto.randomUUID(),iat,exp:iat+60});
   return request('/api/rer/native-approval-read',{pull},{'Rer-Native-Approval-Owner-Authority':'v1','Rer-Native-Approval-Policy-Change':'v1','Rer-Business-Today':'v1'});
  };
  const tick=async()=>{
   // The Wrangler proxy handles fetch. Dispatch Cron directly to the
   // emitted Worker in its local runtime, as in records-layout.test.ts.
   const local=runtime.runtimes.find(controller=>controller.mf)?.mf;
   assert.ok(local,'The emitted Worker requires a running local runtime');
   const emitted=await local.getWorker(worker.config.name);
   const result=await emitted.scheduled({cron:'* * * * *',scheduledTime:new Date()});
   assert.equal(result.outcome,'ok');
  };
  return {open,confirm,request,native,formPost,inbound,returnRoutes,agentPost,call,sendCall,discover,adopt,refresh,dispose,restart,settings,tick,today,retireKey,stop:()=>settings(2,true)};
 }catch(error){await dispose();throw error;}
}
