import {createHash, randomUUID} from 'node:crypto';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
import {privateText} from './capture-proof/input.mjs';
import type {RequestOrbit} from './move-hubspot';

interface Refusal {code?:string; message?:string; next?:string; approval?:{url:string}}
interface Lists {rows?:unknown[]; diagnostics?:unknown[]; undo?:{dispositions:unknown[]}|null; next_offset?:number|null}
interface Answer {
 result?:{isError?:boolean; resultType?:string; requestState?:string; content?:{text:string}[]; structuredContent?:unknown; _meta?:Record<string,unknown>};
 error?:{message?:string; data?:Refusal};
}
const protocol = '2026-07-28';
/** The door is doing this very call, or asks for a moment. The same call is right again shortly. */
const soon = new Set(['call_in_progress','decision_busy','rate_limited']);
const finished = new Set(['completed','undone','rolled_back']);

/** The agent's own key: the owner makes it on the Agents page, and Orbit's policy, pause and stop apply to every step. */
export async function keyConnection(origin:string, keyFile:string):Promise<RequestOrbit>{
 const key = (await privateText(keyFile,'Key file')).trim();
 if(!/^rerk_[0-9a-f]{64}$/.test(key)) throw new Error('Key file must contain only the key from the Agents page of Orbit.');
 return agentConnection(origin,key,`${keyFile}.waiting`);
}

/** The requests of the move commands as calls of Orbit's import tools. `waitingFile` keeps the names of calls that wait
 * for a yes, reads included, so that the same command goes on with them. It holds no key and no customer data. */
export function agentConnection(origin:string, key:string, waitingFile:string, send:(url:string,init:RequestInit)=>Promise<Response>=fetch):RequestOrbit{
 const waiting = ():Record<string,string> => existsSync(waitingFile) ? JSON.parse(readFileSync(waitingFile,'utf8')) : {};
 const keep = (name:string, value?:string) => {
  const {[name]:_,...rest} = waiting(), next = value ? {...rest,[name]:value} : rest;
  if(Object.keys(next).length) writeFileSync(waitingFile,JSON.stringify(next),{mode:0o600}); else rmSync(waitingFile,{force:true});
 };
 const answered = new Set<string>(), plans = new Map<string,string>();
 // A command that ends well needs its answered calls no more. One that still waits asks for them again.
 const done = (name:string) => {
  if(!answered.size) process.once('exit',code=>{if(!code) for(const name of answered) keep(name);});
  answered.add(name);
 };

 const nameOf = (tool:string, args:object) => createHash('sha256').update(JSON.stringify([origin,tool,args])).digest('hex');

 async function call<T>(tool:string, args:object, write:boolean):Promise<T>{
  // A step that changes something waits under its own name. A read waits under the name Orbit gives it.
  const name = nameOf(tool,args), held = waiting()[name];
  const step = held ?? randomUUID(), body = JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:tool,
   ...(write ? {arguments:{...args,idempotency_key:step}} : {arguments:args,requestState:held}),_meta:{'io.modelcontextprotocol/protocolVersion':protocol}}});
  for(let tries=1;;tries++){
   let lost = '';
   const response = await send(`${origin}/mcp`,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(2*60_000),headers:{
    Authorization:`Bearer ${key}`,'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':protocol,'MCP-Method':'tools/call','MCP-Name':tool}}).catch((error:Error&{cause?:Error})=>{lost = error.cause?.message ?? error.message; return null;});
   const answer = await response?.json().catch(()=>null) as Answer|null|undefined;
   const said = (answer?.error ? {message:answer.error.message,...answer.error.data} : answer?.result?.isError ? JSON.parse(answer.result.content![0].text) : {}) as Refusal;
   if(response && response.status<500 && response.status!==429 && !answer?.result && typeof answer?.error!=='object')
    throw new Error(`${origin} answered HTTP ${response.status}, not as an Orbit agents can use. Check the address.`);
   // No answer says nothing about what happened. The same name asks for that step again and never does it twice.
   if(!answer?.result && !answer?.error || soon.has(said.code!)){
    if(tries===10) throw new Error(`${said.message ?? `Orbit did not answer (${response ? `HTTP ${response.status}` : lost}).`} The outcome is uncertain. Check Activity, the receipt and any checkpoint with the owner. Do not retry.`);
    await pause(Math.min(Number(response?.headers.get('retry-after')) || 2**Math.min(tries,5),60)*1000);
    continue;
   }
   if(answer.result?.resultType==='input_required'){
    keep(name,write ? step : answer.result.requestState);
    const {url} = answer.result._meta!['com.runeditrun/approval'] as {url:string};
    throw new Error(`This step waits for the owner’s yes. The owner answers at ${url}. Continue only from this checkpoint after approval. Respect a refusal or expiry.`);
   }
   if(said.code || said.message){
    if(held) keep(name);
    if(response!.status===401) throw new Error(`Orbit does not accept this key. It may be stopped or expired. Tell the owner. If ${origin}/agents/keys shows “Mail me a link”, it fails before sending. Do not retry or use an owner session.`);
    // A yes to a look that ran out, or was given under other rules, is worth nothing. Asking anew changes nothing.
    if(held && !write && said.code!=='approval_rejected') return call<T>(tool,args,write);
    throw new Error([said.message ?? said.code,said.next].filter(Boolean).join(' '));
   }
   const value = answer.result!.structuredContent as T, job = (value as {job?:{state:string}|null}).job;
   if(!held) return value;
   if(!write || !job || finished.has(job.state)){done(name); return value;}
   // The yes brought one part through. The parts after it are new calls.
   keep(name);
   return call<T>(tool,args,write);
  }
 }

 /** A long review comes in parts. The commands read it whole. */
 async function whole<T extends Lists>(id:string, first:T):Promise<T>{
  const review = {...first};
  for(let offset=first.next_offset ?? null;offset!==null;){
   const more = await call<Lists>('orbit.imports.read',{id,offset},false);
   if(review.undo && more.undo) review.undo = {...review.undo,dispositions:[...review.undo.dispositions,...more.undo.dispositions]};
   if(review.diagnostics) review.diagnostics = [...review.diagnostics,...more.diagnostics ?? []];
   if(review.rows) review.rows = [...review.rows,...more.rows ?? []];
   offset = !first.rows && more.rows?.length ? null : more.next_offset ?? null;
  }
  return review;
 }

 return async(path,method='GET',body) => {
  const [,id,action] = /^imports\/([0-9A-HJKMNP-TV-Z]{26})(?:\/(apply|undo))?$/.exec(path) ?? [], contact = /^records\/contact\/([^/]+)$/.exec(path)?.[1];
  const setup = () => call<{workspace:object; stages:object[]; sellers:object[]}>('orbit.imports.setup',{},false);
  if(path==='settings'){
   const {workspace,stages,sellers} = await setup();
   return Response.json({owner:{editable:true},workspace,stages,operators:sellers.map(seller=>({...seller,status:'active',collaborator:0}))});
  }
  if(path==='imports/owners') return Response.json({owners:(await setup()).sellers});
  if(path==='imports' && method==='GET') return Response.json(await call('orbit.imports.read',{},false));
  if(path==='imports/dry-run'){
   const plan = await call<Lists & {id:string}>('orbit.imports.plan',body as object,true);
   plans.set(plan.id,nameOf('orbit.imports.plan',body as object));
   return Response.json(await whole(plan.id,plan));
  }
  // The command has this review in its receipt now. A later plan of the same files is a new one.
  if(id && action!=='undo' && plans.has(id)) keep(plans.get(id)!);
  if(id && action==='apply') return Response.json(await call('orbit.imports.apply',{id,fingerprint:(body as {fingerprint:string}).fingerprint},true));
  if(id && action==='undo') return Response.json(await whole(id,await call<Lists>('orbit.imports.undo',{id},true)));
  if(id) return Response.json(await whole(id,await call<Lists>('orbit.imports.read',{id},false)));
  if(contact) return Response.json({record:(await call<{fields:object}>('orbit.records.read',{kind:'contact',id:contact},false)).fields});
  if(path==='settings/operators') throw new Error('A key adds nobody to Orbit. The owner adds these people in Settings › Team; then plan again without --confirm-team.');
  throw new Error(`A key does not open ${method} ${path}. Stop and tell the owner. Never share a sign-in.`);
 };
}
