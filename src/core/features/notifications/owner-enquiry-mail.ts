import type {MailSender} from '@runeditrun/rer/modules/operator-auth';
import {publicProductConfig} from '../../app/mounts/public-config';
import type {PlatformBindings} from '../../platform/assets';
import {archiveImportActive} from '../../platform/archive-maintenance';
import {logUnexpected} from '../../platform/unexpected-error';
import {createId} from '../../shared/ids';
import {escapeHtml} from '../content/model';
import {identityMailSender} from '../identity/mail';
import {websiteEnquiryBasis} from '../ingestion/source-authority';
import {audit,RecordError} from '../records/shared';
import {customerSignalSql} from '../signals/test-events';

/** Kept per installation, so an archive never switches mail on somewhere else. No row means off. */
const control='owner_enquiry_mail';
const owner="SELECT id,email FROM operators WHERE setup_owner=1 AND status='active'";
/** An enquiry this old was seen another way; a sender set up later never works off a backlog. */
const freshFor=24*3_600_000;
/** A website may deliver late. Older than this it is not looked for, which keeps each minute's read off the whole history. */
const deliveredWithin=30*freshFor;
const perRun=10;

type Bindings=Partial<PlatformBindings>;
/** The company's own system sender, the one that carries sign-in email, or in plain words why there is none. */
function ownSender(bindings:Bindings|undefined):{sender:MailSender}|{unavailable:string}{
 if(bindings?.RER_DEMO==='1')return {unavailable:'This is a demo, which sends no email.'};
 if(bindings?.AUTH_LOCAL==='true')return {unavailable:'Orbit runs on this computer only, where it sends no email.'};
 const none='No mail sender is set up, so Orbit sends nothing. Enquiries still show in Orbit. Set up the sender above.';
 if(!bindings?.AUTH_ORIGIN)return {unavailable:none};
 try{const sender=identityMailSender(bindings as PlatformBindings);return sender?{sender}:{unavailable:none};}
 catch{return {unavailable:'The mail sender is only partly set up, so Orbit sends nothing. Enquiries still show in Orbit. Finish the sender above.'};}
}

async function switchedOnAt(db:D1Database){
 return db.prepare('SELECT value FROM runtime_controls WHERE name=?').bind(control).first<string>('value');
}

export async function ownerEnquiryMail(db:D1Database,actor:string,bindings?:Bindings){
 const [since,to,last]=await Promise.all([switchedOnAt(db),db.prepare(owner).first<{id:string;email:string}>(),
  db.prepare("SELECT occurred_at AS at,json_extract(details_json,'$.state') AS state FROM audit_entries WHERE action='mail.owner_enquiry' ORDER BY occurred_at DESC,id DESC LIMIT 1").first<{at:string;state:string}>()]);
 const own=ownSender(bindings);
 return {on:Boolean(since),email:to?.email??null,editable:to?.id===actor,unavailable:'unavailable' in own?own.unavailable:null,last};
}

export async function setOwnerEnquiryMail(db:D1Database,actor:string,on:boolean){
 if((await db.prepare(owner).first<{id:string}>())?.id!==actor)throw new RecordError(403,'Only this installation’s owner can change this.');
 if(Boolean(await switchedOnAt(db))===on)return;
 await db.batch([on?db.prepare('INSERT INTO runtime_controls(name,value) VALUES(?,?) ON CONFLICT(name) DO NOTHING').bind(control,new Date().toISOString())
  :db.prepare('DELETE FROM runtime_controls WHERE name=?').bind(control),
  audit(db,actor,'owner_enquiry_mail.changed','workspace','workspace',{on})]);
}

interface Enquiry {id:string;through:string;contact_id:string|null}
/** Accepted enquiries since the owner switched this on. Spam and refused submissions never become a signal; imports and
 * connection tests carry another basis; what an archive brought in is older than its restore. */
const due=`SELECT s.id,CASE WHEN s.linking_basis='${websiteEnquiryBasis}' THEN source.name ELSE s.subject END AS through,
  (SELECT record_id FROM signal_links WHERE signal_id=s.id AND record_type='contact' ORDER BY record_id LIMIT 1) AS contact_id
 FROM signals s JOIN signal_sources source ON source.id=s.source_id
 WHERE s.type='form.submitted' AND (s.linking_basis='${websiteEnquiryBasis}' OR substr(s.source_id,1,5)='form:') AND ${customerSignalSql()}
  AND s.occurred_at>=?3
  AND s.received_at>=max(?1,?2,COALESCE((SELECT max(occurred_at) FROM audit_entries WHERE entity_type='workspace' AND entity_id='workspace' AND action='data.restored'),''))
  AND NOT EXISTS(SELECT 1 FROM audit_entries a WHERE a.id='enquiry-mail:'||s.id AND json_extract(a.details_json,'$.state')<>'waiting')
 ORDER BY s.received_at,s.id LIMIT ${perRun}`;

/** Names no customer and repeats none of their words: only the owner's own name for the form or website, and the link. */
function letter(enquiry:Enquiry,origin:string){
 const product=publicProductConfig.name,through=enquiry.through.replace(/\s+/g,' ').trim();
 const lines=[`A new enquiry arrived through ${through}.`,
  enquiry.contact_id?`Read it and answer: ${origin}/app/contacts/${enquiry.contact_id}`:`${product} could not match it to one person, so it waits in Review: ${origin}/app/review`,
  `You get one email for each enquiry because you switched this on. Switch it off: ${origin}/app/settings/mail`];
 return {subject:`New enquiry in ${product}`,text:lines.join('\n\n'),
  html:lines.map(line=>`<p>${escapeHtml(line).replace(/https?:\/\/\S+$/,url=>`<a href="${url}">${url}</a>`)}</p>`).join('')};
}

/** FORM-004: one email to the installation's owner for each accepted enquiry. The claim comes before the send and is
 * never taken twice, so a retry, a restart or two runs at once cannot send a second one. */
export async function mailOwnerEnquiries(db:D1Database,bindings:Bindings,now=new Date(),own=ownSender(bindings)){
 const since=await switchedOnAt(db);
 if(!since||'unavailable' in own||await archiveImportActive(db))return;
 const before=(ms:number)=>new Date(now.getTime()-ms).toISOString();
 const {results}=await db.prepare(due).bind(since,before(freshFor),before(deliveredWithin)).all<Enquiry>();
 for(const enquiry of results){
  const id=`enquiry-mail:${enquiry.id}`,to=await db.prepare(owner).first<{id:string;email:string}>();
  if(!to||!await switchedOnAt(db))return;
  const claim=await db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) VALUES(?,NULL,'mail.owner_enquiry','signal',?,json_object('state','attempted'),?)
   ON CONFLICT(id) DO UPDATE SET details_json=excluded.details_json,occurred_at=excluded.occurred_at WHERE json_extract(audit_entries.details_json,'$.state')='waiting'`).bind(id,enquiry.id,now.toISOString()).run();
  if(!claim.meta.changes)continue;
  const state=await own.sender.send({deliveryId:createId(),from:bindings.MAIL_FROM!,to:[to.email],headers:{},...letter(enquiry,new URL(bindings.AUTH_ORIGIN!).origin)})
   .then(sent=>sent.status,error=>{logUnexpected('owner-enquiry-mail',error);return 'uncertain' as const;});
  // Only a provider that says "later" took nothing, so only that may go again.
  await db.prepare("UPDATE audit_entries SET details_json=json_set(details_json,'$.state',?) WHERE id=?").bind(state==='rate_limited'?'waiting':state,id).run();
  if(state==='rate_limited')return;
 }
}
