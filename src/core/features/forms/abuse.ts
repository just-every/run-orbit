import {AccessError} from '../access/errors';
import type {FormIntake} from './definition';
import {clientNetwork} from '../../platform/public-rate-limit';
export interface FormAbuseOptions {secret?:string;turnstileSecret?:string;fetch?:typeof fetch}
const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
export class FormAbuse {
 constructor(readonly db:D1Database,readonly options:FormAbuseOptions={}){}
 private async sign(value:string){if(!this.options.secret)throw new AccessError('prerequisite','Form protection is not configured.');const key=await crypto.subtle.importKey('raw',encoder.encode(this.options.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));}
 async challenge(operationId:string,idempotencyKey:string){const body=JSON.stringify([operationId,idempotencyKey,Date.now()]);return `${btoa(body)}.${await this.sign(body)}`;}
 async counters(formId:string,request?:Request){
  // Only Cloudflare's trusted connection metadata enables its injected address.
  // Local requests share one bucket; X-Forwarded-For never contributes.
  const ip=(request as (Request&{cf?:unknown})|undefined)?.cf?request!.headers.get('CF-Connecting-IP')??'local':'local';
  const network=`form-network:${await this.sign(`form-network:${clientNetwork(ip)}`)}`,now=Date.now(),expires=now+60000;
  // Only a network within its own allowance draws on the form's, so no single network can close the form to everyone else.
  const charge=(bucket:string,condition='1',...args:unknown[])=>this.db.prepare(`INSERT INTO public_rate_limits(bucket,count,expires_at) SELECT ?,1,? WHERE ${condition} ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count`).bind(bucket,expires,...args);
  const result=await this.db.batch<{count:number}>([this.db.prepare('DELETE FROM public_rate_limits WHERE expires_at<=?').bind(now),charge(network),charge(`form:${formId}`,'(SELECT count FROM public_rate_limits WHERE bucket=?)<=10',network)]);
  const sent=result[1]!.results[0]!.count,form=result[2]!.results[0]?.count;
  return {limited:form===undefined||form>30,/** Far past its allowance, a network leaves nothing behind to store. */flood:sent>30};
 }
 async reason(intake:FormIntake,operationId:string,siteKey?:string,hostname?:string){
  if(intake.honeypot?.trim())return 'honeypot';
  const [encoded,signature,...extra]=(intake.fillToken??'').split('.');
  try{const body=atob(encoded),expected=await this.sign(body);let difference=expected.length^signature.length;for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^signature.charCodeAt(i);const [operation,key,issued]=JSON.parse(body);if(extra.length||difference||operation!==operationId||key!==intake.idempotencyKey||!Number.isSafeInteger(issued)||Date.now()-issued<2000||Date.now()-issued>3600000)return 'fill_time';}catch(error){if(error instanceof AccessError)throw error;return 'fill_time';}
  if(siteKey){if(!this.options.turnstileSecret)return 'turnstile_unconfigured';if(!intake.turnstileToken)return 'turnstile';try{const response=await (this.options.fetch??fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:this.options.turnstileSecret,response:intake.turnstileToken})});const result=await response.json() as {success?:boolean;action?:string;hostname?:string};if(!response.ok||result.success!==true||result.action!=='orbit_form'||!hostname||result.hostname!==hostname)return 'turnstile';}catch{return 'turnstile_unavailable';}}
  return null;
 }
}
