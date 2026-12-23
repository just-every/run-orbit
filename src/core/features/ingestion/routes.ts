import {isNativeSource,websiteEnquirySource} from './source-authority';
import {parseEnquiryIds,parseWebsiteEnquiry,prepareWebsiteEnquiry,type WebsiteEnquiry} from './website-enquiry';
import {sourceOutcomes} from './enquiry-outcome';
import {isTestEvent} from '../signals/test-events';
import { Hono } from 'hono';
import {boundedRequestBody,RequestBodyTooLarge} from '../../platform/bounded-request-body';
import {rejectedRateLimit,signedSignalRateLimit} from '../../platform/mail-event-rate-limit';
import {bookingEvent} from './booking-webhooks';
import {verifyAutomationSecret} from './automation-auth';
import type { CompanyRelay } from '../../platform/company-relay';
import type { SourceSecurity } from '../../platform/source-security';
import { payloadHash } from '../../platform/source-security';
import { eventSchema, IngestionError, salesTypes, standardTypes, type SignalEvent } from './contracts';
import {factOf} from './sales-facts';
import {withFact} from './sales-ingest';
import {exchangeStops} from './stop-exchange';
import { IngestionRepository } from './repository';

export function createSignalIngress(db:D1Database,security?:SourceSecurity,relay?:CompanyRelay){
  const app=new Hono(),repository=new IngestionRepository(db);
  app.post('/:source/:vendor?',async c=>{
    // Who cannot prove the source spends an allowance of their own, never the one honest tools share.
    const reject=async(status:400|401|403|413,error:string)=>(await rejectedRateLimit(db,c.req.raw))??c.json({error},status);
    const vendor=c.req.param('vendor');if(vendor&&vendor!=='calcom'&&vendor!=='calendly'&&vendor!=='automation'&&vendor!=='outcomes'&&vendor!=='stops')return c.notFound();
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(c.req.param('source')))return reject(400,'Invalid source ID.');
    const source=await repository.source(c.req.param('source'));
    if(isNativeSource(c.req.param('source'),source?.type)||!source||source.removed_at||!source.enabled||!source.secret_ciphertext||(vendor==='outcomes'&&source.type!==websiteEnquirySource))return reject(403,'Source is not configured.');
    if(!security)return c.json({error:'ORBIT_ENCRYPTION_KEY is required for configured sources.'},503);
    if(vendor==='automation'&&!await verifyAutomationSecret(await security.open(source.secret_ciphertext),c.req.header('Authorization')??''))return reject(401,'Source credential is missing or invalid.');
    let raw:string;
    try{raw=new TextDecoder('utf-8',{fatal:true}).decode(await boundedRequestBody(c.req.raw,262144));}
    catch(error){return error instanceof RequestBodyTooLarge?reject(413,'Signal payload exceeds 262144 bytes.'):reject(400,'Signal payload must be valid UTF-8.');}
    let event:SignalEvent|undefined,enquiry:WebsiteEnquiry|undefined,unread:string|undefined;
    if(vendor==='calcom'||vendor==='calendly'){
      try{event=await bookingEvent(vendor,await security.open(source.secret_ciphertext),raw,c.req.header(vendor==='calcom'?'X-Cal-Signature-256':'Calendly-Webhook-Signature')??'');}
      catch(error){return error instanceof IngestionError&&error.status===401?reject(401,error.message):(await signedSignalRateLimit(db))??c.json({error:error instanceof IngestionError?error.message:'Booking verification failed.'},error instanceof IngestionError?error.status:400);}
      const limited=await signedSignalRateLimit(db);if(limited)return limited;
      if(await repository.hasEvent(source.id,event.eventId))return c.json({error:'This booking event was already received.'},409);
    }else{
      if(vendor!=='automation'&&!await security.verify(await security.open(source.secret_ciphertext),raw,c.req.header('X-Orbit-Timestamp')??'',c.req.header('X-Orbit-Signature')??''))return reject(401,'Source signature is missing, invalid or expired.');
      const limited=await signedSignalRateLimit(db);if(limited)return limited;
      let body:unknown;try{body=JSON.parse(raw);}catch{body=undefined;}
      // The sending tool asks what became of its own enquiries, by its own ids.
      if(vendor==='outcomes'){
        c.header('Cache-Control','no-store');
        try{return c.json({outcomes:await sourceOutcomes(db,source.id,parseEnquiryIds(body))});}
        catch(error){if(!(error instanceof IngestionError))throw error;return c.json({error:error.message},error.status);}
      }
      // Every tool may tell a stop and ask who stopped, whatever else it sends: RECORD-012.
      if(vendor==='stops'){
        c.header('Cache-Control','no-store');
        try{return c.json(await exchangeStops(db,source,body,relay));}
        catch(error){if(!(error instanceof IngestionError))throw error;return c.json({error:error.message},error.status);}
      }
      // An empty request says nothing: a tool checks its connection with it before the owner relies on it.
      if(body&&typeof body==='object'&&!Array.isArray(body)&&!Object.keys(body).length)return c.json({connected:true},200,{'Cache-Control':'no-store'});
      const named=await withFact(db,body);body=named.body;unread=named.unread;
      if(named.problem){await repository.reject(source.id,null,'Invalid event schema');return c.json({error:'Invalid event schema.',...named.problem},400);}
      const parsed=eventSchema.safeParse(body);
      if(source.type===websiteEnquirySource&&(body as {type?:unknown}|undefined)?.type==='form.submitted'&&!(parsed.success&&isTestEvent(parsed.data))){
        try{event=enquiry=parseWebsiteEnquiry(body) as WebsiteEnquiry&SignalEvent;}
        catch(error){if(!(error instanceof IngestionError))throw error;await repository.reject(source.id,parsed.success?parsed.data.eventId:null,error.message);return c.json({error:error.message},error.status);}
      }else{
        if(!parsed.success){const issue=body===undefined?undefined:parsed.error.issues[0];await repository.reject(source.id,null,'Invalid event schema');return c.json({error:'Invalid event schema.',...(issue?{field:issue.path.join('.'),reason:issue.message}:{})},400);}
        event=parsed.data;
      }
    }
    const known=standardTypes.has(event.type)||salesTypes.has(event.type)||event.type.startsWith(`${source.id}:`);
    // A tool that sends a fact as it happens may have a clock a little ahead of this one.
    if(!known||Date.parse(event.occurredAt)>Date.now()+(enquiry||factOf(event)?300000:0)){await repository.reject(source.id,event.eventId,'Invalid event type or future occurred time');return c.json({error:'Invalid event type or future occurred time.',field:known?'occurredAt':'type',...(known?{}:{types:[...standardTypes,...salesTypes],reason:`Use a listed type, or your own that starts with ${source.id}:`})},400);}
    try{const hash=await payloadHash(raw),result=await repository.ingest(source.id,event,hash,raw,source,enquiry&&(()=>prepareWebsiteEnquiry(db,source.id,enquiry,hash,raw)));if((vendor==='calcom'||vendor==='calendly')&&'replayed' in result)return c.json({error:'This booking event was already received.'},409);return c.json(unread?{...result,unread}:result,201);}
    catch(error){if(error instanceof IngestionError){if(error.status!==403)await repository.reject(source.id,event.eventId,error.message);return c.json({error:error.message},error.status);}return c.json({error:'Signal persistence failed; replay the same event identity.'},503);}
  });
  return app;
}

export {createSourceRoutes} from './source-routes';
