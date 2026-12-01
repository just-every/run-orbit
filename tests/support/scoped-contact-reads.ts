import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createApp} from './app';
import {closeServer,serverOrigin} from './http-listener-fixture';
import {reviewTokens} from './reviewed-merge';

/** Exercise the native administration and standalone bearer routes over loopback HTTP. */
export async function proveScopedContactReads(db:D1Database,cookie:string){
 const app=createApp({database:db,assets:{fetch:async()=>new Response(null,{status:404})}});
 // Terminate transport at loopback while preserving the installed HTTPS origin for Base auth.
 const installationOrigin=new URL('https://orbit.test');
 const server=createServer(async(req,res)=>{
  try{
   const chunks:Buffer[]=[];
   for await(const chunk of req)chunks.push(chunk);
   const headers=new Headers(req.headers as Record<string,string>);
   headers.set('Host',installationOrigin.host);
   const response=await app.request(new URL(req.url!,installationOrigin),{
    method:req.method,headers,
    body:chunks.length?Buffer.concat(chunks):undefined,
   });
   const body=Buffer.from(await response.arrayBuffer());
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(body);
  }catch{
   res.writeHead(500).end();
  }
 });
 try{
  const origin=await serverOrigin(server);
  const native=(path:string,method='GET',body?:unknown)=>fetch(new URL('/api/v1'+path,origin),{
   method,headers:{Cookie:cookie,Origin:installationOrigin.origin,'Content-Type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body),
  });
  const payload=async<T>(response:Response,status=200)=>{
   assert.equal(response.status,status,new URL(response.url).pathname);
   return response.json() as Promise<T>;
  };
  const create=async(name:string,email:string)=>{
   const {id}=await payload<{id:string}>(await native('/records/contact','POST',{name,email,phone:'+1 202 555 0148'}),201);
   return {id,name,email};
  };
  const first=await create('Contact API 1','contact-api-1@example.test');
  const second=await create('Contact API 2','contact-api-2@example.test');
  const outside=await create('Contact API 3','contact-api-3@example.test');
  const principal=await payload<{id:string}>(await native('/settings/operators','POST',{
   email:'contact-api-operator@example.test',displayName:'Contact API Operator',
  }),201);
  const [earlier,later]=first.id<second.id?[first,second]:[second,first];
  const definition={
   name:'Scoped contact reporting',principalId:principal.id,operations:['contact.read'],
   recordIds:[later.id,earlier.id],fields:['name','email'],
   expiresAt:new Date(Date.now()+86400000).toISOString(),
  };
  const path='/settings/api-credentials';
  const issue=(change:Record<string,unknown>={})=>native(path,'POST',{...definition,...change});
  assert.equal((await issue({operations:['contact.read','deal.read']})).status,400);
  assert.equal((await issue({fields:['name','title']})).status,400);
  assert.equal((await issue({operations:['deal.read'],fields:['title']})).status,409);
  const issued=await payload<{credential:{id:string;revision:number};secret:string}>(await issue(),201);
  const single=await payload<{secret:string}>(await issue({recordIds:[earlier.id]}),201);
  const api=(path:string,secret=issued.secret,method='GET')=>fetch(new URL('/api/rest/v1'+path,origin),{
   method,headers:{Authorization:'Bearer '+secret},
  });
  const pagePath='/contacts?limit=1&fields=name';
  const response=await api(pagePath);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal(response.headers.get('RateLimit-Limit'),'300');
  assert.deepEqual(await payload(response),{contacts:[{id:earlier.id,name:earlier.name}],nextCursor:earlier.id});
  assert.deepEqual(await payload(await api(pagePath+'&cursor='+earlier.id)),{
   contacts:[{id:later.id,name:later.name}],nextCursor:null,
  });
  assert.deepEqual(await payload(await api('/contacts/'+earlier.id)),{contact:earlier});
  assert.deepEqual(await payload(await api('/contacts/'+earlier.id+'?fields=email')),{contact:{id:earlier.id,email:earlier.email}});
  assert.equal((await api('/contacts/'+outside.id)).status,403);
  assert.equal((await api('/contacts/'+earlier.id+'?fields=phone')).status,403);
  assert.equal((await api('/contacts?fields=email_key')).status,403);
  assert.equal((await api('/contacts?limit=0')).status,400);
  assert.equal((await api('/contacts?limit=1&limit=2')).status,400);
  assert.equal((await api('/deals')).status,403);
  assert.equal((await api('/contacts/'+earlier.id,issued.secret,'PATCH')).status,404);
  assert.equal((await fetch(new URL('/api/rest/v1/contacts',origin),{headers:{Cookie:cookie}})).status,401);

  const membership=db.prepare("UPDATE access_memberships SET status=? WHERE workspace_id='workspace' AND operator_id=?");
  await membership.bind('removed',principal.id).run();
  try{
   assert.equal((await api('/contacts')).status,401);
   assert.equal((await api('/contacts/'+earlier.id)).status,401);
   assert.equal((await issue()).status,409);
   assert.equal((await native(path+'/'+issued.credential.id+'/rotate','POST',{revision:issued.credential.revision})).status,409);
  }finally{
   await membership.bind('active',principal.id).run();
  }

  await payload(await native('/records/contact/'+earlier.id,'DELETE',{confirmed:true}));
  assert.deepEqual(await payload(await api('/contacts?limit=1')),{contacts:[later],nextCursor:null});
  assert.deepEqual(await payload(await api('/contacts?cursor='+earlier.id)),{contacts:[later],nextCursor:null});
  assert.equal((await api('/contacts/'+earlier.id)).status,403);
  assert.equal((await api('/contacts',single.secret)).status,401);
  const {credentials}=await payload<{credentials:{id:string;recordIds:string[];revision:number}[]}>(await native(path));
  const current=credentials.find(row=>row.id===issued.credential.id)!;
  assert.deepEqual(current.recordIds,[later.id]);
  assert.equal(current.revision,issued.credential.revision+1);
  assert.equal((await native(path+'/'+current.id+'/rotate','POST',{revision:issued.credential.revision})).status,409);
  const rotated=await payload<{secret:string}>(await native(path+'/'+current.id+'/rotate','POST',{revision:current.revision}));
  assert.equal((await api('/contacts')).status,401);
  assert.deepEqual(await payload(await api('/contacts',rotated.secret)),{contacts:[later],nextCursor:null});

  const mergeOnly=await payload<{secret:string}>(await issue({recordIds:[outside.id]}),201);
  const mergeMixed=await payload<{secret:string}>(await issue({recordIds:[outside.id,later.id]}),201);
  await payload(await native('/records/contact/merge','POST',{
   survivorId:later.id,retiredId:outside.id,choices:{name:'survivor',email:'survivor'},
   reviewed:await reviewTokens(db,'contact',later.id,outside.id),confirmed:true,
  }));
  assert.equal((await api('/contacts/'+later.id,mergeOnly.secret)).status,401,'Merge does not transfer the retired contact’s grant');
  assert.equal((await api('/contacts/'+outside.id,mergeMixed.secret)).status,403,'Merge removes the retired ID from a surviving scope');
  assert.deepEqual(await payload(await api('/contacts',mergeMixed.secret)),{contacts:[later],nextCursor:null});
 }finally{
  await closeServer(server);
 }
}
