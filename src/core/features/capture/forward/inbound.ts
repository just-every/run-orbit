import {Hono} from 'hono';
import {boundedRequestBody,RequestBodyTooLarge} from '../../../platform/bounded-request-body';
import {signedMailRateLimit,rejectedMailRateLimit} from '../../../platform/mail-event-rate-limit';
import {verifyMailWebhook} from '../../../platform/mail-webhook-security';
import type {SourceSecurity} from '../../../platform/source-security';
import {mailboxConfig} from './address';
import {MAX_FORWARDED_BYTES,receiveForwarded,recordOversized} from './receive';
import {inboundMimeFields,mimeInput} from '../mime';

export interface ForwardInbound {security?:SourceSecurity;address?:string}

/** Cloudflare Email Routing: the Worker's email handler receives the envelope and raw message. */
export async function receiveRoutedEmail(message:ForwardableEmailMessage,db:D1Database,inbound:ForwardInbound){
 const config=mailboxConfig(inbound.address),recipients=[message.to];
 if(message.rawSize>MAX_FORWARDED_BYTES){if(!await recordOversized(db,inbound.security,config,recipients))message.setReject('Unknown address');return;}
 const outcome=await receiveForwarded(db,inbound.security,config,{recipients,...mimeInput(await new Response(message.raw).arrayBuffer())});
 if(outcome.result==='refused')message.setReject(outcome.reason);
}

/**
 * SendGrid Inbound Parse with "POST the raw, full MIME message" on, signed with
 * the same SENDGRID_PARSE_PUBLIC_KEY as Orbit's reply route. Envelope recipients
 * include BCC copies, which never appear in the message headers.
 */
export function createForwardInboundRoutes(db:D1Database,inbound:ForwardInbound&{parseKey?:string}){
 const app=new Hono();
 app.onError((_error,c)=>c.json({error:'Forwarded mail could not be stored; replay it.'},503));
 app.post('/',async c=>{
  const reject=async(status:401|403|413,error:string)=>(await rejectedMailRateLimit(db,c.req.raw))??c.json({error},status);
  if(!inbound.parseKey)return reject(403,'Mail signature key is not configured.');
  let raw:ArrayBuffer;
  try{raw=await boundedRequestBody(c.req.raw,MAX_FORWARDED_BYTES+1024*1024);}
  catch(error){if(error instanceof RequestBodyTooLarge)return reject(413,'Forwarded mail exceeds the size limit.');throw error;}
  if(!await verifyMailWebhook(inbound.parseKey,raw,c.req.header('X-Twilio-Email-Event-Webhook-Timestamp')??'',c.req.header('X-Twilio-Email-Event-Webhook-Signature')??''))return reject(401,'Mail signature is invalid or expired.');
  const limited=await signedMailRateLimit(db);if(limited)return limited;
  const {email,envelope}=inboundMimeFields(raw,c.req.header('content-type')??'');
  let parsed:{to?:unknown}|null;
  try{parsed=JSON.parse(envelope??'');}catch{return c.json({error:'The envelope is missing.'},400);}
  const recipients=Array.isArray(parsed?.to)?parsed.to.filter((value):value is string=>typeof value==='string'):[];
  if(!email?.raw||!recipients.length)return c.json({error:'Turn on raw MIME in Inbound Parse for this address.'},400);
  const mailbox=mailboxConfig(inbound.address);
  if(raw.byteLength>MAX_FORWARDED_BYTES){
   const size=email.binary?email.raw.length:new TextEncoder().encode(email.raw).byteLength;
   if(size>MAX_FORWARDED_BYTES)return c.json({accepted:await recordOversized(db,inbound.security,mailbox,recipients)});
  }
  const outcome=await receiveForwarded(db,inbound.security,mailbox,{recipients,...email});
  // A message for another address is acknowledged so SendGrid does not retry it.
  return c.json({accepted:outcome.result!=='refused'});
 });
 return app;
}
