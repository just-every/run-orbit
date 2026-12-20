import {z} from 'zod';
import type {AuthenticatedOperator} from '../identity';
import {deny,revision,scopes,targetSchema} from './protocol';
import {installation} from './evidence';
import {recordsFor} from './listing';
import {consentPage} from './settings-page';
import {untilRevoked} from './lifetime';

// Leave room for the rest of the form within the 64 KiB native request limit.
// Selection is never sliced to a search page or to the /records page size.
export function selection(input:unknown){
 const result=z.array(targetSchema).safeParse(input);
 if(!result.success)return deny(400,'INVALID_REQUEST');
 const targets=result.data;
 if(new Set(targets).size!==targets.length)return deny(400,'INVALID_REQUEST');
 if(new URLSearchParams({targets:JSON.stringify(targets)}).toString().length>48*1024)deny(413,'SOURCE_TOO_LARGE');
 return targets;
}

const requestSchema=z.object({
 client_id:z.string(),redirect_uri:z.string().url(),response_type:z.literal('code'),
 state:z.string().min(16).max(1024),code_challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),
 code_challenge_method:z.literal('S256'),account_id:z.literal('workspace'),
 scope:z.string().min(1),targets:z.string().max(48*1024),
}).strict();
const approvalSchema=requestSchema.extend({
 duration:z.enum(['30-days',untilRevoked]).optional(),review:z.string().optional(),
});

export async function reviewConsent(db:D1Database,operator:AuthenticatedOperator,input:unknown,approving=false){
 const parsed=approvalSchema.safeParse(input);
 if(!parsed.success)return deny(400,'INVALID_REQUEST');
 const {duration,review,...x}=parsed.data;
 if(!approving&&(duration!==undefined||review!==undefined))deny(400,'INVALID_REQUEST');
 const client=await db.prepare('SELECT origin FROM delegation_clients WHERE id=? AND redirect_uri=? AND enabled=1')
  .bind(x.client_id,x.redirect_uri).first<{origin:string}>();
 if(!client)return deny(400,'INVALID_REQUEST');
 const selected=x.scope.split(' ');
 if(new Set(selected).size!==selected.length||selected.some(s=>!scopes.includes(s as typeof scopes[number])))deny(403,'SCOPE_DENIED');
 let raw:unknown;
 try{raw=JSON.parse(x.targets);}catch{deny(400,'INVALID_REQUEST');}
 const targets=selection(raw);
 if(!targets.length)deny(400,'INVALID_REQUEST');
 const {epoch}=await installation(db);
 const records=await recordsFor(db,targets);
 const present=new Set(records.map(r=>r.target));
 if(targets.some(target=>!present.has(target)))deny(404,'NOT_FOUND');

 // Only the signed-in person's approval can choose a term. Bind the displayed
 // names and exact request to that session. Old forms can only mint 30 days.
 const proof=await revision([operator.sessionId,operator.operatorId,x,records]);
 if(approving&&(duration!==undefined||review!==undefined)&&(review!==proof||!duration))deny(400,'INVALID_REQUEST');
 const render=(message?:string)=>consentPage(x.client_id,client.origin,operator.displayName,selected,records,{...x,review:proof},message);
 // Only legacy consent forms within the original range keep their original
 // opportunity context. Neither the picker nor API page size limits a grant.
 const exact=review!==undefined||targets.length>100;
 return {x,selected,targets,epoch,exact,duration:duration??'30-days' as const,render};
}
