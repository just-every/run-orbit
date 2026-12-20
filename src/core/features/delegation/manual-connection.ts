import {Hono} from 'hono';
import {getCookie,setCookie,deleteCookie} from 'hono/cookie';
import type {AuthenticatedOperator} from '../identity';
import {escapeHtml as esc,nativePage as page} from './native-page';
import {deny,hash,random,revision,scopes} from './protocol';
import {challenge,exchange} from './token';
import {audience,installation} from './evidence';
import {grantRecords,pickerKinds as kinds,recordsFor} from './listing';
import {reviewConsent,selection} from './consent';
import {connectionSummary,ownCallback,recordList,scopeList,scopeWords} from './settings-page';

const cookie='orbit_delegation_connect';
const all=(value:string|string[]|undefined)=>value===undefined?[]:Array.isArray(value)?value:[value];

/** Connecting an application that uses Orbit's own callback, from this browser: choose records by name,
 * consent, and Orbit exchanges the code itself and shows the access key once, with a test of what it reads. */
export function manualConnectionRoutes(db:D1Database){
 const app=new Hono<{Variables:{operator:AuthenticatedOperator}}>();
 const client=async(id:string,origin:string)=>{const row=await db.prepare('SELECT id FROM delegation_clients WHERE id=? AND redirect_uri=? AND enabled=1').bind(id,ownCallback(origin)).first<{id:string}>();if(!row)deny(400,'INVALID_REQUEST');return row!.id;};
 app.on(['GET','POST'],'/connect',async c=>{
  const origin=new URL(c.req.url).origin;
  const form=c.req.method==='POST'?await c.req.parseBody({all:true}):c.req.queries();
  const values=(name:string)=>Object.hasOwn(form,name)?all(form[name] as string|string[]):[];
  const field=(name:string,fallback='')=>{
   const entries=values(name);
   if(entries.length>1||typeof (entries[0]??fallback)!=='string')deny(400,'INVALID_REQUEST');
   return entries[0]??fallback;
  };
  const id=await client(field('client'),origin),kind=field('kind','opportunities') as keyof typeof kinds;
  const q=field('q'),offset=Number(field('offset','0')),size=25;
  if(!Object.hasOwn(kinds,kind)||q.length>200||!Number.isSafeInteger(offset)||offset<0)deny(400,'INVALID_REQUEST');
  const picked=selection(values('picked')),chosen=values('scope');
  if(chosen.some(s=>!scopes.includes(s as typeof scopes[number])))deny(400,'INVALID_REQUEST');
  const wanted=c.req.method==='GET'&&!chosen.length?['crm.evidence.read']:chosen;
  const continuing=c.req.method==='POST'&&!values('offset').length;
  if(continuing&&picked.length&&chosen.length){
   const state=random(),verifier=random();
   const consent=await reviewConsent(db,c.get('operator'),{
    client_id:id,redirect_uri:ownCallback(origin),response_type:'code',state,
    code_challenge:await challenge(verifier),code_challenge_method:'S256',account_id:'workspace',
    scope:chosen.join(' '),targets:JSON.stringify(picked),
   });
   const binding=await revision([c.get('operator').sessionId,id,state,verifier]);
   setCookie(c,cookie,`${id}.${state}.${verifier}.${binding}`,{httpOnly:true,secure:origin.startsWith('https:'),sameSite:'Lax',path:'/delegation',maxAge:1800});
   return c.html(consent.render());
  }
  const named=await recordsFor(db,picked);
  if(named.length!==picked.length)deny(404,'NOT_FOUND');
  const source=kinds[kind];
  const target=kind==='handoff_tasks'?"'opportunities/'||opportunity_id||'/handoffs/'||id":`'${kind}/'||id`;
  const found=(await db.prepare(`SELECT ${target} AS target,${source.name} AS name FROM ${kind}
   WHERE instr(lower(${source.name}),lower(?))>0 ORDER BY ${source.name},id LIMIT ? OFFSET ?`)
   .bind(q,size+1,offset).all<{target:string;name:string|null}>()).results;
  const box=(target:string,label:string,checked:boolean)=>`<label class="check"><input type="checkbox" name="picked" value="${esc(target)}"${checked?' checked':''}><span>${esc(label)} <small>${esc(target)}</small></span></label>`;
  const matches=found.slice(0,size).filter(r=>!picked.includes(r.target));
  const move=(label:string,start:number)=>`<button class="secondary" name="offset" value="${start}">${label}</button>`;
  return c.html(page(`Connect ${id}`,`<p class="lead">Choose the records ${esc(id)} may use. Tick each record. Search and page changes keep your choices. Untick a chosen record to remove it.</p>
${continuing?'<p role="alert">Tick at least one record and at least one action to continue.</p>':''}
<form method="post" action="/delegation/connect"><input type="hidden" name="client" value="${esc(id)}">
<label for="kind">Record type</label><select id="kind" name="kind">${Object.entries(kinds).map(([value,k])=>`<option value="${value}"${value===kind?' selected':''}>${k.label}</option>`).join('')}</select>
<label for="q">Name contains</label><input id="q" name="q" type="search" maxlength="200" value="${esc(q)}">${move('Search',0)}
<fieldset><legend>${esc(source.label)} matching “${esc(q)}”</legend>
${matches.map(r=>box(r.target,r.name??r.target,false)).join('')||(found.length?'<p>All matches on this page are chosen.</p>':'<p>No matches.</p>')}
${offset?move('Previous page',Math.max(0,offset-size)):''}${found.length>size?move('Next page',offset+size):''}</fieldset>
<fieldset><legend>Chosen records (${named.length})</legend>${named.map(r=>box(r.target,r.name,true)).join('')||'<p>None chosen yet.</p>'}</fieldset>
<fieldset><legend>What it may do</legend>${scopes.map(s=>`<label class="check"><input type="checkbox" name="scope" value="${s}"${wanted.includes(s)?' checked':''}>${esc(scopeWords[s])}</label>`).join('')}</fieldset>
<button>Continue to consent</button></form><a href="/delegation/settings">Cancel</a>`),continuing?400:200);
 });
 app.get('/callback',async c=>{
  const origin=new URL(c.req.url).origin,[id,state,verifier,binding]=(getCookie(c,cookie)??'').split('.');
  if(!id||!state||!verifier||c.req.query('state')!==state||binding!==await revision([c.get('operator').sessionId,id,state,verifier]))return c.html(page('Connection not finished',`<p role="alert">This page opens after you allow an application from this browser. Start again from <a href="/delegation/settings">Connected applications</a>.</p>`),400);
  const minted=await exchange(db,{grant_type:'authorization_code',client_id:id,redirect_uri:ownCallback(origin),code:c.req.query('code')??'',code_verifier:verifier});deleteCookie(c,cookie,{path:'/delegation'});
  const grant=(await db.prepare('SELECT g.*,o.display_name FROM delegation_grants g JOIN operators o ON o.id=g.principal_id WHERE g.token_hash=?').bind(await hash(minted.access_token)).first<{id:string;targets_json:string;scopes_json:string;expires_at:string;display_name:string}>())!;
  const records=await grantRecords(db,grant),i=await installation(db),readers=await audience(db);
  const section={origin,token:minted.access_token,installationId:i.id,audiencePrincipalIds:readers.principalIds,readCostMicros:0};
  return c.html(page(`${id} is connected`,`${connectionSummary(id,grant.display_name,grant,records)}${recordList(records)}<h2>It may</h2>${scopeList(JSON.parse(grant.scopes_json))}
<h2>Copy this into ${esc(id)} now</h2><p>Orbit shows the access key only once. Anyone holding it can do what you allowed, so paste it only into the application's private settings.</p>
<label for="orbit-origin">Orbit address</label><input id="orbit-origin" readonly value="${esc(origin)}">
<label for="access-key">Access key</label><input id="access-key" readonly value="${esc(minted.access_token)}">
<label for="installation-id">Installation ID</label><input id="installation-id" readonly value="${esc(i.id)}">
<h3>For Penny</h3><p>Put this as the <code>orbit</code> section of Penny's <code>PENNY_LEARNING</code> deployment setting. <code>audiencePrincipalIds</code> lists the people who can see these records in Orbit; Penny shows learnings only to people they cover.</p><label for="penny-section">orbit section</label><textarea id="penny-section" readonly rows="8">${esc(JSON.stringify(section,null,2))}</textarea>
<p><a href="/delegation/settings">Back to Connected applications</a></p>`));
 });
 return app;
}
