import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {renderDraft,type RenderReview} from '../drafts/render';
import {WorkbenchError} from '../workbench/repository';
import type {OutboundMessage} from './approval-repository';
import {clickPolicyAllows,clickTrackingPolicy} from './click-tracking-settings';

export const clickPath='/mail/click/';
export const clickPrivacyPath='/mail/click-privacy';
const maxLinks=100;

export function clickTrackingOrigin(value:string,hosted:boolean){
 try{
  const url=new URL(value);
  const local=!hosted&&url.protocol==='http:'&&(['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.hostname.endsWith('.localhost'));
  if((url.protocol==='https:'||local)&&url.href===url.origin+'/')return url.origin;
 }catch{}
 return undefined;
}

/** The transport sends plain text. Track literal HTTP(S) URLs in that text, preserving their bytes. */
function bodyLinks(body:string,origin:string){
 const links:{destination:string;offset:number}[]=[];
 for(const match of body.matchAll(/\bhttps?:\/\/[^\s<>"\u0000-\u001f\u007f]+/gi)){
  let destination=match[0];
  // Angle brackets explicitly delimit a URL whose final punctuation belongs to it.
  if(body[match.index-1]!=='<'||body[match.index+destination.length]!=='>'){
   destination=destination.replace(/[.,!?;:’']+$/u,'');
   for(const [open,close] of [['(',')'],['[',']'],['{','}']] as const){
    let unmatched=destination.split(close).length-destination.split(open).length;
    while(unmatched>0&&destination.endsWith(close)){destination=destination.slice(0,-1);unmatched--;}
   }
  }
  if(!/^[\x21-\x7e]+$/.test(destination)||destination.includes('\\'))continue;
  try{
   const url=new URL(destination);
   const existingCapability=url.origin===origin&&(url.pathname.startsWith(clickPath)||url.pathname.startsWith('/unsubscribe/'));
   if(!url.hostname||url.username||url.password||existingCapability)continue;
   links.push({destination,offset:match.index});
  }catch{continue;}
 }
 return links;
}

export interface ClickTrackingPreview {
 available:boolean;
 reason?:string;
 disclosure?:string;
 privacyUrl?:string;
 destinations?:string[];
 reviewHash?:string;
 renderHash?:string;
}
export async function reviewClickTracking(db:D1Database,draftId:string,origin:string|undefined,render:RenderReview|{actor:string}){
 const policy=await clickTrackingPolicy(db);
 if(!policy.enabled)return {preview:{available:false,reason:'Workspace click tracking is off.'} satisfies ClickTrackingPreview};
 if(!origin)return {preview:{available:false,reason:'Click tracking needs the installation’s HTTPS address.'} satisfies ClickTrackingPreview};
 const review='actor' in render?(await renderDraft(db,draftId,render.actor)).review:render;
 const destinations=bodyLinks(review.body,origin).map(link=>link.destination);
 if(!destinations.length||destinations.length>maxLinks)return {preview:{available:false,reason:destinations.length?'Click tracking supports up to 100 links per message.':'Add an HTTP or HTTPS link to track clicks.'} satisfies ClickTrackingPreview};
 const privacyUrl=origin+clickPrivacyPath;
 const reviewHash=await payloadHash(JSON.stringify({draftId,render:review.reviewHash,origin,policy,destinations}));
 return {policy,origin,preview:{available:true,disclosure:policy.disclosure,privacyUrl,destinations,reviewHash,renderHash:review.reviewHash} satisfies ClickTrackingPreview};
}

type ReviewedClicks=Awaited<ReturnType<typeof reviewClickTracking>>;
export function bindClickTracking(db:D1Database,messageId:string,review:ReviewedClicks,reviewHash:string|undefined,basis:string|undefined){
 if(!review.preview.available||!review.policy||!review.origin||review.preview.reviewHash!==reviewHash){
  throw new WorkbenchError(409,'Click tracking settings or link destinations changed. Review the exact disclosure and links again.');
 }
 const permission=basis?.trim();
 if(!permission||permission.length>500)throw new WorkbenchError(409,'Record the applicable consent or qualified basis for tracking this recipient before approving.');
 const {version,disclosure}=review.policy,origin=review.origin;
 const links=review.preview.destinations.map(destination=>({destination,id:createId(),token:Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('')}));
 return {snapshot:{origin,disclosure,basis:permission,destinations:review.preview.destinations},statements:[
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'click_review_changed',NULL WHERE NOT ${clickPolicyAllows('?')}`).bind(version),
  db.prepare(`INSERT INTO outreach_click_links(id,token,origin,destination,message_id,contact_id,ordinal,policy_version,contactability_revision)
   SELECT json_extract(l.value,'$.id'),json_extract(l.value,'$.token'),?,json_extract(l.value,'$.destination'),m.id,m.contact_id,l.key,?,c.contactability_revision
   FROM outbound_messages m JOIN contacts c ON c.id=m.contact_id CROSS JOIN json_each(?) l WHERE m.id=?`).bind(origin,version,JSON.stringify(links),messageId),
 ]};
}

export async function clickTrackedBody(db:D1Database,message:OutboundMessage){
 const snapshot=message.render_snapshot_json?JSON.parse(message.render_snapshot_json).clickTracking as {origin:string;disclosure:string;basis?:string;destinations?:string[]}|undefined:undefined;
 if(!snapshot)return message.body;
 if(!snapshot.basis)throw new Error('Click tracking permission requires fresh approval.');
 const links=(await db.prepare(`SELECT token,destination FROM outreach_click_links WHERE message_id=? AND ${clickPolicyAllows('outreach_click_links.policy_version')} ORDER BY ordinal`).bind(message.id).all<{token:string;destination:string}>()).results;
 const matches=bodyLinks(message.body,snapshot.origin);
 if(!links.length||matches.length!==links.length||snapshot.destinations?.length!==links.length||matches.some((match,index)=>match.destination!==links[index]?.destination||match.destination!==snapshot.destinations?.[index]))throw new Error('Approved click destinations are unavailable. Review the email again.');
 let result='',offset=0;
 for(const [index,match] of matches.entries()){
  result+=message.body.slice(offset,match.offset)+snapshot.origin+clickPath+links[index]!.token;
  offset=match.offset+match.destination.length;
 }
 return result+message.body.slice(offset)+`\n\n${snapshot.disclosure}\nPrivacy notice: ${snapshot.origin}${clickPrivacyPath}`;
}
