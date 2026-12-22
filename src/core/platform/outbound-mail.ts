import type {CompanyRelay} from './company-relay';
import type {ReturnRoute} from '../features/outreach/submission';
import { createManagedOutboundMail, ManagedMailError } from './managed-outbound-mail';
import { validateRerConfig } from '../../base/modules/mail/src/adapters/rer/contract.mjs';
import { sendDevelopment } from '../../base/modules/mail/src/development/index.mjs';
import { sendSendGrid, SendGridSendError, serializeSendGridMessage, type SendGridMessage } from '../../base/modules/mail/src/sendgrid-email/index.mjs';
export interface OutboundMailBinding{id:string;operator_id:string;message_id:string;mailbox_source_id?:string|null;mailbox_connection_id?:string|null;mailbox_address?:string|null}
export interface OutboundSendInput{id:string;recipient_email:string;subject:string;body:string;message_id?:string;reference_ids?:string;idempotency_key?:string;opt_out?:boolean;opt_out_url?:string;return_route?:ReturnRoute}
export interface OutboundMail {
 available?:(operatorId:string)=>Promise<boolean>;
 resolve?:(message:OutboundMailBinding)=>Promise<OutboundMail>;
 provider?:'rer'|'sendgrid'|'development'|'gmail'|'microsoft';
 optOutOrigin?:string;
 send(input:OutboundSendInput):Promise<{providerMessageId:string|null;messageId?:string}>;
 /** Read from the serialized request this transport is about to submit, before it crosses the send boundary. */
 returnRoute?(input:OutboundSendInput):Promise<ReturnRoute|undefined>;
 lookup?(idempotencyKey:string):Promise<{providerMessageId:string}|undefined>;
 /** The sender's domain, so each Message-ID names a real domain instead of a placeholder. */
 messageIdDomain?:string;

 /** Present where Orbit may send to people outside the company through the company's mail relay. */
 company?:CompanyRelay;
}
export interface OutreachEnvironment { AUTH_ORIGIN?:string; RER_DEMO?:string; DB?:D1Database; MAIL_PROVIDER?:string; MAIL_RELAY_URL?:string; MAIL_API_KEY?:string; MAIL_FROM?: string; SENDGRID_API_KEY?: string; SENDGRID_UNSUBSCRIBE_GROUP_ID?:string; MAIL_REPLY_TO?:string; SENDGRID_WEBHOOK_PUBLIC_KEY?:string }
/** The four settings customer mail needs, in the order Settings → Customer mail sender sets them. */
export const customerMailSettings=['SENDGRID_API_KEY','MAIL_FROM','MAIL_REPLY_TO','SENDGRID_UNSUBSCRIBE_GROUP_ID'] as const;
export interface CustomerMailStatus {provider?:'rer'|'sendgrid';present:number;total:number;missing:string[];problem:string|null}
/** Which customer-mail settings this installation holds, by name only. Customer mail turns on only when all are present and valid. */
export function customerMailStatus(env:OutreachEnvironment):CustomerMailStatus{
 const managed=env.MAIL_PROVIDER==='rer',settings=managed?['MAIL_FROM','MAIL_RELAY_URL','MAIL_API_KEY'] as const:customerMailSettings;
 const missing=settings.filter(name=>!env[name]?.trim()),group=env.SENDGRID_UNSUBSCRIBE_GROUP_ID?.trim();
 let problem=!managed&&group&&!/^[1-9]\d*$/.test(group)?'The unsubscribe group must be the number in SendGrid’s Group ID column.':null;
 if(managed&&env.MAIL_RELAY_URL?.trim())try{validateRerConfig({relayUrl:env.MAIL_RELAY_URL});}catch{problem='The mail relay address must be the assigned HTTPS address.';}
 return {provider:managed?'rer':'sendgrid',present:settings.length-missing.length,total:settings.length,missing,problem};
}
/** The one answer to "is this ready to send?": a complete sender that reaches customers. A demo's local sink never counts. */
export const readyToSend=(mail:OutboundMail|null|undefined):OutboundMail|null=>mail&&mail.provider!=='development'?mail:null;
/** Customer mail, or undefined until every setting is present: a partly configured installation keeps running and says what is missing. */
export function createOutboundMail(env:OutreachEnvironment):OutboundMail|undefined {
 const demo = env.RER_DEMO === '1';
 if(!demo){const status=customerMailStatus(env);if(status.missing.length||status.problem)return undefined;}
 if(!demo&&env.MAIL_PROVIDER==='rer')return createManagedOutboundMail(env,senderDomain(env.MAIL_FROM));
 // OUT-020: the unsubscribe group brings SendGrid's List-Unsubscribe headers and its footer links together, or neither; a message approved before OUT-020 keeps the group.
 const direct=async(message:OutboundSendInput):Promise<SendGridMessage>=>({from:await senderWithName(env.MAIL_FROM!,env.DB),to:[message.recipient_email],subject:message.subject,text:message.body,deliveryId:message.idempotency_key??message.id,replyTo:env.MAIL_REPLY_TO,...(message.opt_out===false?{}:{asmGroupId:Number(env.SENDGRID_UNSUBSCRIBE_GROUP_ID)}),subscriptionTracking:false,customArgs:{rer_product:'orbit'},headers:{'Message-ID':message.message_id??`<${message.id}@${senderDomain(env.MAIL_FROM)}>`,...(message.reference_ids?{'References':message.reference_ids,'In-Reply-To':message.reference_ids}:{})}});
 return {
  provider:demo?'development':'sendgrid',
  messageIdDomain:senderDomain(env.MAIL_FROM),
  ...(demo?{}:{async returnRoute(message:OutboundSendInput){return wireRoute(await direct(message));}}),
  async send(message){
   if(demo){const result=await sendDevelopment({provider:'development',mode:'development'},{deliveryId:message.idempotency_key??message.id,from:env.MAIL_FROM??'Orbit Demo <demo@demo.invalid>',to:[message.recipient_email],subject:message.subject,text:message.body});return {providerMessageId:result.providerMessageId};}
   const outgoing=await direct(message),route=message.return_route;
   // A claimed route is what replies will be matched against. Never submit different routing under it.
   if(route){const wire=wireRoute(outgoing);if(wire?.replyTo!==route.replyTo||wire.messageId!==route.messageId)throw new SendGridSendError('rejected','The submission no longer matches its recorded return route; nothing was sent.');}
   return sendSendGrid({apiKey:env.SENDGRID_API_KEY!,message:outgoing});
  },
  async lookup(id){
   const url=new URL('https://api.sendgrid.com/v3/messages');url.searchParams.set('limit','10');url.searchParams.set('query',`unique_args['rer_delivery_id']="${id.replace(/["\\]/g,'')}"`);
   const response=await fetch(url,{redirect:'manual',headers:{authorization:`Bearer ${env.SENDGRID_API_KEY}`},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw new Error(`SendGrid Email Activity lookup failed (${response.status}); configure Email Activity API access.`);
   const data=await response.json() as {messages?:Array<{msg_id?:string;status?:string}>};
   const accepted=data.messages?.find(row=>['processed','delivered','not_delivered'].includes(row.status??''));
   return accepted?.msg_id?{providerMessageId:accepted.msg_id}:undefined;
  }
 };
}
/** The Reply-To and Message-ID of the exact request bytes the SendGrid adapter submits for this message. */
function wireRoute(message:SendGridMessage):ReturnRoute|undefined{
 const wire=JSON.parse(serializeSendGridMessage(message)) as {reply_to?:{email?:unknown};headers?:Record<string,unknown>};
 const replyTo=wire.reply_to?.email,messageId=wire.headers?.['Message-ID'];
 return typeof replyTo==='string'&&typeof messageId==='string'?{replyTo,messageId}:undefined;
}
/** Customers see the business name from first-run setup beside a bare MAIL_FROM address; a MAIL_FROM that names itself is kept. */
async function senderWithName(from:string,db?:D1Database){
 if(from.includes('<')||!db)return from;
 const row=await db.prepare("SELECT name FROM workspace_settings WHERE id='workspace'").first<{name:string|null}>();
 const name=row?.name?.replace(/[<>"\\\r\n]/g,'').trim();
 return name?`"${name}" <${from.trim()}>`:from;
}
/** The domain of MAIL_FROM, plain or as `Name <address>`. */
export function senderDomain(from:string|undefined){return /@([a-z0-9.-]+\.[a-z]{2,})>?\s*$/i.exec(from?.trim()??'')?.[1]?.toLowerCase();}
export function submissionOutcome(error:unknown):'failed'|'delivery-unknown'{return error instanceof ManagedMailError?error.status==='uncertain'?'delivery-unknown':'failed':error instanceof SendGridSendError&&error.outcome!=='ambiguous'?'failed':'delivery-unknown';}
export function transientSubmission(error:unknown){return error instanceof ManagedMailError?error.status==='rate_limited':error instanceof SendGridSendError&&error.outcome==='rate_limited';}
