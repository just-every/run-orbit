import {validateRerConfig} from '../../base/modules/mail/src/adapters/rer/contract.mjs';
import type {OutreachEnvironment} from './outbound-mail';

/** The company's mail relay for people outside the company. This file is the whole wire contract: every address, field, status
 * and code the relay uses. What Orbit does about an answer is in features/outreach/company-mail*.ts. */
export interface CompanyMessage{to:string;subject:string;text:string;messageKey:string;references?:string}
export type RelayAnswer={kind:'accepted';messageId:string}|{kind:'off'|'unsigned'|'key'|'reply_address'|'opted_out'|'uncertain'}|{kind:'wait';seconds:number;/** This recipient's own limit; the others can go on. */person:boolean}|{kind:'rejected';/** `malformed`: the same words would be refused again. Otherwise the reason is one Orbit does not know. */malformed:boolean;code:string};
export type RelayOutcome='accepted'|'handed_on'|'refused'|'unconfirmed';
export interface RelayStatus{outside:'on'|'off';/** With when each said stop, null where the relay does not say. */optedOut:Map<string,string|null>;sends:{messageId:string;outcome:RelayOutcome;reason:string|null}[];
 /** One for each message key asked about, in that order. Null is an answer Orbit cannot read, which settles nothing. */
 keys:({messageId:string|null;outcome:RelayOutcome|'not_found';reason:string|null}|null)[]}
/** Why a read or a hand-over gave no answer. `absent` is a relay that has no such call. */
export interface RelayProblem{problem:'key'|'absent'|'unreachable'|'wait';seconds?:number}
export interface CompanyRelay{
 fingerprint():Promise<string>;
 replyTo:string|undefined;
 send(message:CompanyMessage):Promise<RelayAnswer>;
 status(ask:{emails?:string[];messageIds?:string[];messageKeys?:{to:string;messageKey:string}[]}):Promise<RelayStatus|RelayProblem>;
 /** Tell the relay about people who asked to stop; answers with the addresses it could not read. `at` is when Orbit heard it: a repeat with the
  * same time changes nothing. */
 optOuts(stops:{email:string;at:string}[]):Promise<{invalid:string[]}|RelayProblem>;
}
/** The person told the company to stop, or answered that they had not asked for its mail. */
const relayStops:readonly string[]=['business_mail_recipient_opted_out','business_mail_recipient_did_not_ask'];
export const relayBatch={emails:1000,messages:100} as const;

const outcomes:readonly unknown[]=['accepted','handed_on','refused','unconfirmed'],mailId=/^<[\x21-\x3b=\x3f-\x7e]{3,996}>$/;
const sendPath='/api/managed-mail/send',timeoutMs=15_000,maximumSubject=200;
const seconds=(response:Response)=>{const value=Number(response.headers.get('Retry-After'));return Number.isFinite(value)&&value>0?Math.min(Math.ceil(value),172_800):60;};
const words=(value:unknown)=>typeof value==='string'&&/^[a-z0-9_]{1,100}$/.test(value)?value:null;
const list=(value:unknown):value is string[]=>Array.isArray(value)&&value.every(item=>typeof item==='string');
const stopTimes=(value:unknown)=>new Map((Array.isArray(value)?value as (Record<string,unknown>|null)[]:[]).flatMap(item=>{
 const time=typeof item?.at==='string'?Date.parse(item.at):NaN;
 return typeof item?.email==='string'&&!Number.isNaN(time)?[[item.email,new Date(time).toISOString()] as const]:[];
}));

/** Undefined unless Orbit sends through a relay at the assigned path; every other setup never reaches this code. */
export function createCompanyRelay(env:OutreachEnvironment):CompanyRelay|undefined{
 const relayUrl=env.MAIL_RELAY_URL,key=env.MAIL_API_KEY;
 if(env.MAIL_PROVIDER!=='rer'||!relayUrl||!key)return undefined;
 try{validateRerConfig({relayUrl});}catch{return undefined;}
 if(new URL(relayUrl).pathname!==sendPath)return undefined;
 async function post(path:string,body:unknown):Promise<{status:number;response:Response;body:Record<string,unknown>|null}|null>{
  try{
   const response=await fetch(new URL(path,relayUrl),{method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeoutMs),
    headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
   const value:unknown=await response.json().catch(()=>null);
   return {status:response.status,response,body:value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null};
  }catch{return null;}
 }
 function problem(answer:Awaited<ReturnType<typeof post>>):RelayProblem{
  if(!answer||answer.status>=500||answer.status===408)return {problem:'unreachable'};
  if(answer.status===401)return {problem:'key'};
  if(answer.status===429)return {problem:'wait',seconds:seconds(answer.response)};
  return {problem:'absent'};
 }
 return {
  replyTo:env.MAIL_REPLY_TO?.trim()||undefined,
  async fingerprint(){
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(relayUrl+'\n'+key));
   return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  },
  async send(message){
   if(message.subject.length>maximumSubject)return {kind:'rejected',malformed:true,code:'subject_over_200_characters'};
   // The relay adds From, the footer and the unsubscribe link itself. `listUnsubscribe` says that this is outreach, so an installed app's mail
   // follows the owner's switch and the opt-outs too; the relay puts its own link there.
   const answer=await post(sendPath,{to:message.to,subject:message.subject,text:message.text,messageKey:message.messageKey,
    ...(this.replyTo?{replyTo:this.replyTo}:{}),
    ...(message.references?{references:message.references,inReplyTo:message.references.trim().split(/ +/).at(-1)}:{}),
    listUnsubscribe:`<${new URL('/unsubscribe',relayUrl).href}>`});
   if(!answer)return {kind:'uncertain'};
   if(answer.status===202){const messageId=answer.body?.messageId;return typeof messageId==='string'&&mailId.test(messageId)?{kind:'accepted',messageId}:{kind:'uncertain'};}
   if(answer.status===429)return {kind:'wait',seconds:seconds(answer.response),person:answer.body?.limit==='person'};
   if(answer.status===401)return {kind:'key'};
   if(answer.status<400||answer.status>=500||answer.status===408)return {kind:'uncertain'};
   const code=words(answer.body?.code);
   if(code&&relayStops.includes(code))return {kind:'opted_out'};
   if(code==='business_mail_reply_address_forbidden')return {kind:'reply_address'};
   if(code==='business_mail_recipient_forbidden'&&answer.body?.reason==='outside_mail_off')return {kind:'off'};
   if(code==='business_mail_domain_unsigned')return {kind:'unsigned'};
   return {kind:'rejected',malformed:[400,413,422].includes(answer.status),code:code??`http_${answer.status}`};
  },
  async status(ask){
   const answer=await post('outside/status',ask),body=answer?.body;
   if(answer?.status!==200)return problem(answer);
   if(!body||body.outside!=='on'&&body.outside!=='off'||!list(body.opted_out)||!Array.isArray(body.sends))return {problem:'absent'};
   const times=stopTimes(body.opt_outs),asked=ask.messageKeys??[],lines:unknown[]=Array.isArray(body.messageKeys)?body.messageKeys:[];
   return {outside:body.outside,optedOut:new Map(body.opted_out.map(email=>[email,times.get(email)??null])),sends:body.sends.flatMap((item:Record<string,unknown>|null)=>
    item&&typeof item.messageId==='string'&&outcomes.includes(item.outcome)
     ?[{messageId:item.messageId,outcome:item.outcome as RelayOutcome,reason:words(item.reason)}]:[]),
    keys:asked.map(({to,messageKey},index)=>{
     const item=lines[index] as Record<string,unknown>|null|undefined,messageId=typeof item?.messageId==='string'&&mailId.test(item.messageId)?item.messageId:null;
     if(lines.length!==asked.length||item?.to!==to||item.messageKey!==messageKey)return null;
     if(item.outcome==='not_found')return {messageId:null,outcome:'not_found',reason:null};
     return outcomes.includes(item.outcome)&&(messageId||item.outcome==='refused'||item.outcome==='unconfirmed')?{messageId,outcome:item.outcome as RelayOutcome,reason:words(item.reason)}:null;
    })};
  },
  async optOuts(stops){
   const answer=await post('outside/opt-outs',{opt_outs:stops});
   if(answer?.status!==200)return problem(answer);
   return list(answer.body?.invalid)?{invalid:answer.body.invalid}:{problem:'absent'};
  },
 };
}
