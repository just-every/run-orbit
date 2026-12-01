import assert from 'node:assert/strict';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:https';
import {connect} from 'node:tls';
import {pinnedPost} from '../../src/core/features/api/webhooks/destination';
import {createSourceSecurity} from '../../src/core/platform/source-security';
import {createId} from '../../src/core/shared/ids';
import {createApp} from './app';
import {closeServer,customCertificate,serverOrigin,transportDirectory} from './http-listener-fixture';
import {testAuth} from './test-auth';

export async function proveDealWebhooks(db:D1Database,ownerCookie:string){
 const name='receiver.example.net',publicAddress='93.184.215.14';
 const files=await transportDirectory(),certificate=await customCertificate(files.directory,name);
 let offset=1000,secret='',receiverStatus=422,echo=false,addresses=[publicAddress],beforeSend:(()=>Promise<void>)|undefined;
 const now=()=>Date.now()+offset;
 let resolutions=0,dials=0,redirects=0;
 const captured:{id:string;body:string}[]=[], processed=new Set<string>();
 const server=createServer(certificate,async(req,res)=>{
  if(req.url==='/redirected'){redirects++;res.writeHead(204).end();return;}
  if(req.method!=='POST'||req.url!=='/orbit'||!req.headers.host?.startsWith(name)){res.writeHead(404).end();return;}
  const chunks:Buffer[]=[];
  for await(const chunk of req)chunks.push(chunk);
  const body=Buffer.concat(chunks).toString(),timestamp=req.headers['x-orbit-webhook-timestamp'],id=req.headers['x-orbit-webhook-event'];
  const mac=Buffer.from('v1='+createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex'));
  const received=Buffer.from(String(req.headers['x-orbit-webhook-signature']));
  if(received.length!==mac.length||!timingSafeEqual(mac,received)||Math.abs(now()-Number(timestamp)*1000)>300_000||typeof id!=='string'){
   res.writeHead(401).end();return;
  }
  const event=JSON.parse(body);
  if(event.type==='webhook.challenge'){
   if(echo)res.setHeader('X-Orbit-Webhook-Challenge',event.challenge);
   res.writeHead(204).end();return;
  }
  captured.push({id,body});
  if(receiverStatus===302)res.setHeader('Location','/redirected');
  if(receiverStatus===204)processed.add(id);
  res.writeHead(receiverStatus).end();
 });
 try{
  const origin=await serverOrigin(server,'127.0.0.1',true);
  const post=pinnedPost(options=>{
   assert.equal(options.host,publicAddress,'The verified numeric address is the TLS destination');
   assert.equal(options.servername,name,'TLS still verifies the registered name');
   assert.equal(options.rejectUnauthorized,true);
   dials++;
   return connect({...options,host:origin.hostname,port:Number(origin.port),ca:certificate.cert});
  });
  const security=createSourceSecurity({ORBIT_ENCRYPTION_KEY:randomBytes(32).toString('hex')});
  const app=createApp({
   database:db,assets:{fetch:async()=>new Response(null,{status:404})},sourceSecurity:security,clock:{now:()=>new Date(now())},
   webhookNetwork:{resolve:async host=>{assert.equal(host,name);resolutions++;return addresses;},post:(url,address,request)=>post(url,address,async()=>{
    const change=beforeSend;beforeSend=undefined;
    await change?.();
    return request();
   })},
  });
  const api=(path:string,method='GET',body?:unknown,cookie=ownerCookie,origin='https://orbit.test')=>app.request('https://orbit.test/api/v1/'+path,{
   method,headers:{Cookie:cookie,Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const json=async(path:string,method='GET',body?:unknown,status=200)=>{
   const response=await api(path,method,body);
   assert.equal(response.status,status,path+' '+method+' '+(response.ok?'':await response.clone().text()));
   return response.json();
  };
  const path='settings/deal-webhooks';
  assert.equal((await api(path,'GET',undefined,'')).status,401);
  const peer=await testAuth(db).createSession('peer');
  assert.equal((await api(path,'GET',undefined,`__Host-orbit_session=${peer.token}`)).status,403);

  const company=await json('records/company','POST',{name:'Webhook customer'},201);
  const other=await json('records/company','POST',{name:'Unsubscribed customer'},201);
  const stages=[{name:'Private stage name',probability:10,requiredFields:[],staleIntervalDays:3},{name:'New stage',probability:50,requiredFields:[],staleIntervalDays:3}];
  const pipeline=await json('settings/pipelines','POST',{name:'Webhook pipeline',stages},201);
  const [initial,next]=(await json('settings')).stages.filter((stage:{pipeline_id:string})=>stage.pipeline_id===pipeline.id);
  const contact=await json('records/contact','POST',{name:'Private webhook contact',email:'private-webhook@example.test',company_id:company.id},201);
  const input={title:'Private deal title',stage_id:initial.id,company_id:company.id,value_cents:123456};
  const deal=await json('records/opportunity','POST',{...input,contact_ids:[contact.id],primary_contact_id:contact.id},201);
  const outOfScope=await json('records/opportunity','POST',{...input,title:'Other deal',company_id:other.id},201);
  const move=(id:string,from:string,to:string)=>json(`records/opportunity/${id}/move`,'POST',{reviewedStageId:from,stageId:to});
  const definition={endpoint:`https://${name}:${origin.port}/orbit`,companyId:company.id,fields:['stageId']};
  assert.equal((await api(path,'POST',definition,ownerCookie,'https://foreign.example')).status,403);
  for(const endpoint of ['http://receiver.example.net/orbit','https://user:pass@receiver.example.net/orbit','https://localhost/orbit','https://127.0.0.1/orbit','https://[::1]/orbit','https://169.254.169.254/orbit','https://metadata.google.internal/orbit']){
   await json(path,'POST',{...definition,endpoint},400);
  }
  await json(path,'POST',{...definition,fields:['title']},400);
  assert.equal(resolutions,0);
  addresses=['10.12.0.1'];
  await json(path,'POST',definition,400);
  assert.equal(dials,0);
  addresses=[publicAddress];
  const issued=await json(path,'POST',definition,201);
  secret=issued.secret;
  const base=`${path}/${issued.id}`,history=()=>json(base+'/deliveries');
  assert.ok(!JSON.stringify(await json(path)).includes(secret));
  await move(deal.id,initial.id,next.id);
  assert.equal((await history()).deliveries.length,0,'Registration alone does not subscribe');
  await json(base+'/verify','POST',undefined,400);
  offset+=16_000;echo=true;
  assert.deepEqual(await json(base+'/verify','POST'),{state:'active'});

  await move(outOfScope.id,initial.id,next.id);
  assert.equal(captured.length,0,'The subscription is limited to its selected company');
  await move(deal.id,next.id,initial.id);
  const event=(await json(`records/opportunity/${deal.id}`)).movementHistory.find((entry:{current:string})=>entry.current===initial.id);
  assert.equal(captured.length,1);
  assert.equal(captured[0].id,event.id);
  assert.deepEqual(JSON.parse(captured[0].body),{
   id:event.id,type:'deal.stage_changed',occurredAt:event.occurred_at,dealId:deal.id,fields:{stageId:initial.id},
  });
  const replay=()=>json(base+'/deliveries/'+event.id+'/replay','POST');
  assert.match((await history()).deliveries[0].failure,/HTTP 422/);

  const dialsBefore=dials;
  addresses=[publicAddress,'127.0.0.1'];
  assert.match((await replay()).failure,/public IPv4/);
  addresses=['169.254.169.254'];
  assert.match((await replay()).failure,/public IPv4/);
  assert.equal(dials,dialsBefore,'Every replay resolves again and refuses all connections if an address is unsafe');
  addresses=[publicAddress];
  receiverStatus=302;
  assert.match((await replay()).failure,/redirected/);
  assert.equal(redirects,0);

  receiverStatus=204;
  beforeSend=async()=>{await db.prepare('UPDATE opportunities SET company_id=? WHERE id=?').bind(other.id,deal.id).run();};
  assert.match((await replay()).failure,/outside current access/);
  assert.equal(captured.length,2,'Concurrent company reassignment withholds the body after TLS connects');
  await db.prepare('UPDATE opportunities SET company_id=? WHERE id=?').bind(company.id,deal.id).run();

  secret=(await json(base+'/rotate','POST')).secret;
  const responses=await Promise.all([api(base+'/deliveries/'+event.id+'/replay','POST'),api(base+'/deliveries/'+event.id+'/replay','POST')]);
  assert.deepEqual(responses.map(response=>response.status).sort(),[200,409]);
  assert.equal(captured.length,3);
  assert.deepEqual(captured[2],captured[0],'Replay signs the original journal event with its stable ID');
  assert.equal(processed.size,1);
  assert.equal((await history()).deliveries[0].state,'delivered');
  const audits=await db.prepare("SELECT actor_id,json_extract(details_json,'$.eventId') AS event FROM audit_entries WHERE action='api.webhook_replayed' AND entity_id=?").bind(issued.id).all();
  assert.equal(audits.results.length,5);
  assert.ok(audits.results.every(row=>row.actor_id==='owner'&&row.event===event.id));

  receiverStatus=503;
  await move(deal.id,initial.id,next.id);
  const retrying=(await history()).deliveries.find((entry:{eventId:string})=>entry.eventId!==event.id);
  assert.equal(retrying.state,'pending');
  const retryOccurredAt=await db.prepare('SELECT occurred_at FROM timeline_entries WHERE id=?').bind(retrying.eventId).first('occurred_at');
  await json(`records/contact/${contact.id}`,'DELETE',{confirmed:true});
  const kick=()=>json('records/company','POST',{name:'Webhook retry clock '+offset},201);
  offset+=61_000;await kick();
  offset+=301_000;await kick();
  offset+=301_000;await kick();
  const exhausted=(await history()).deliveries.find((entry:{eventId:string})=>entry.eventId===retrying.eventId);
  assert.equal(exhausted.state,'failed');
  assert.equal(exhausted.attempts,3);
  const retries=captured.filter(request=>request.id===retrying.eventId);
  assert.equal(retries.length,3);
  assert.ok(retries.every(request=>request.body===retries[0].body),'Erasing a linked contact while queued leaves only the originally permitted fields');
  assert.deepEqual(JSON.parse(retries[0].body),{
   id:retrying.eventId,type:'deal.stage_changed',occurredAt:retryOccurredAt,dealId:deal.id,fields:{stageId:next.id},
  });

  await json(base+'/disable','POST');
  assert.equal((await api(base+'/deliveries/'+retrying.eventId+'/replay','POST')).status,409);
  await move(deal.id,next.id,initial.id);
  assert.equal((await history()).deliveries.length,2);
 }finally{
  await closeServer(server);
  await files.dispose();
 }
}
