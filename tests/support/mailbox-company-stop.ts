import assert from 'node:assert/strict';
import {createOutboundMail} from '../../src/core/platform/outbound-mail';
import {scopes,sendScopes} from '../../src/core/features/capture/providers/config';
import {OutreachService} from '../../src/core/features/outreach/service';
import {mailboxTransportResolver} from '../../src/core/features/outreach/mailbox/transport';
import {nextPermitted} from '../../src/core/features/outreach/time';
import {createApp} from './app';
import {captureFixtureSecurity as security,providerFixture} from './capture-provider-fixture';

/** OUT-033 from somebody's own mailbox: a person who left by the company relay's link gets nothing, and mail waits while the relay cannot be
 * asked. Only the mailbox provider's and the relay's HTTP are synthetic. */
export async function mailboxCompanyStopProof(){
 const f=await providerFixture('google'),origin='https://orbit.test',network=globalThis.fetch,left=new Set<string>();let reachable=true;
 globalThis.fetch=async(input,init)=>{
  const url=String(input instanceof Request?input.url:input);if(!url.startsWith('https://relay.example.test/'))return network(input,init);
  if(!reachable)throw Error('The relay is down');
  const {emails=[],opt_outs=[]}=JSON.parse(String(init!.body)) as {emails?:string[];opt_outs?:unknown[]};
  return Response.json(url.endsWith('/opt-outs')?{recorded:emails.length+opt_outs.length,invalid:[]}:{outside:'off',opted_out:emails.filter(email=>left.has(email)),invalid:[],sends:[]});
 };
 try{
  const mail=createOutboundMail({DB:f.db,MAIL_PROVIDER:'rer',MAIL_RELAY_URL:'https://relay.example.test/api/managed-mail/send',MAIL_API_KEY:crypto.randomUUID(),MAIL_FROM:'seller@orbit.example.test'});
  const app=createApp({database:f.db,assets:{fetch:async()=>new Response(null,{status:404})},sourceSecurity:security,captureOrigin:origin,captureFetch:f.fetcher,outboundMail:mail});
  const api=async(path:string,body?:unknown)=>(await app.request(origin+'/api/v1/workbench'+path,{method:body?'POST':'GET',headers:{cookie:f.cookie,origin,'content-type':'application/json'},...body?{body:JSON.stringify(body)}:{}})).json() as Promise<Record<string,any>>;
  const source=await f.connect();f.state.scope=[...scopes.google,sendScopes.google].join(' ');await f.callback(await f.start(source,f.cookie,false,true));
  const approve=async(contactId:string)=>{
   const {id}=await api('/opportunities/'+f.opportunity+'/drafts',{contactId,subject:'Hello',body:'Approved words.'}),review=await api('/drafts/'+id+'/approval-preview?mailboxSourceId='+source);
   return api('/drafts/'+id+'/approve',{revision:1,mailboxSourceId:source,mailboxReviewHash:review.mailboxReviewHash,quietHoursConfirmation:review.localTime});
  };
  left.add((await f.db.prepare('SELECT email FROM contacts WHERE id=?').bind(f.ana).first<string>('email'))!);
  assert.equal((await approve(f.ana)).state,'failed');
  assert.equal(await f.db.prepare('SELECT contactability FROM contacts WHERE id=?').bind(f.ana).first('contactability'),'do_not_contact');
  reachable=false;
  assert.equal((await approve(f.bob)).state,'scheduled');
  assert.equal(f.state.mailSubmissions.length,0);
  reachable=true;
  const zone=await f.db.prepare("SELECT timezone FROM workspace_settings WHERE id='workspace'").first<string>('timezone');
  await new OutreachService(f.db,mailboxTransportResolver(f.db,mail,{security,origin,fetcher:f.fetcher})!).dispatchDue(nextPermitted(new Date(Date.now()+120_000),zone!));
  assert.equal(f.state.mailSubmissions.length,1,'It goes once the relay answers, whatever the switch for the relay’s own mail says');
 }finally{globalThis.fetch=network;await f.dispose();}
}
