import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {returnedStatements,sentMessage} from '../outreach/returned-mail';
import {audit,timeline} from '../records/shared';
import {contactStopStatements} from '../records/suppression-effects';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,resultSchema,standard} from './records';

const anotherAddress='Reach the person another way. With an address that works: a person sets Email permission to Contactable on the contact’s page, then correct the email with orbit.records.update, '
  +'then save a new draft with orbit.drafts.create. A person sends that draft from its page, /app/drafts/{id}, because the deal already has its first email.';

/** Mail comes back to the company's own inbox when no provider reports deliveries to Orbit. The agent that reads the
 * returned mail says so here, so nobody keeps waiting for an answer to a letter that never arrived. */
export function returnedMailTools(bindings:PlatformBindings) {
  const report=(args:Record<string,unknown>)=>({status:String(args.status),diagnostic:String(args.reason).trim()});
  async function returned(args:Record<string,unknown>,ctx:ToolContext) {
    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),message=await sentMessage(bindings.DB,String(args.message_id));
    if(!message)throw new ToolRefusal('resource_unavailable','Orbit sent no message with this id. Nothing changed.',{field:'message_id',
      next:'Use the id in the receipt from orbit.prospects.contact, or find it with orbit.drafts.read for the deal and person.'});
    if(message.recipient_email.trim().toLowerCase()!==String(args.email).trim().toLowerCase())throw new ToolRefusal('invalid_arguments','This message went to another address. Nothing changed.',{field:'email',
      next:'Use the address the returned mail names, and the message Orbit sent to it.'});
    if(!['accepted','delivered','bounced'].includes(message.state))throw new ToolRefusal('resource_unavailable',`This message is ${message.state}, so it cannot have come back. Nothing changed.`,{field:'message_id',
      next:`Read it at orbit://outreach/${message.id} with drafts:read.`});
    return {access,actor,message};
  }
  return [defineTool({
    name:'orbit.outreach.record_returned',title:'Record that an email came back undelivered',
    description:'Use this when the mail system returned an email Orbit sent, for example a “could not be delivered” note in the company’s inbox. Give the id of the message, the address, the status code and the reason in the note. '
      +'The message then reads bounced and an open deal returns to NOW as a delivery problem, because the person has heard nothing. A status starting with 5 is permanent: it also marks the person do-not-contact and cancels their scheduled email. '
      +'Only a person can lift that, in Orbit, once there is an address that works. Find another way to reach them, such as the phone number they gave. Sending it again changes nothing. It sends no email.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['RECORD-012','OUT-009'],
    outputSchema:resultSchema({message_id:{type:'string'},state:{type:'string'},changed:{type:'boolean'},stopped:{type:'boolean'},contact_id:{type:['string','null']},opportunity_id:{type:['string','null']},next:{type:'string'}},['next']),
    inputSchema:objectSchema({
      message_id:{type:'string',minLength:1,maxLength:200,description:'The id in the send’s receipt.'},
      email:{type:'string',minLength:3,maxLength:320,description:'The address the returned mail names.'},
      status:{type:'string',pattern:'^[45]\\.[0-9]{1,3}\\.[0-9]{1,3}$',description:'The status code in the note, such as 5.1.1. 5 is permanent, 4 is temporary.'},
      reason:{type:'string',minLength:1,maxLength:500,description:'The note’s own words.'},
    }),
    classify:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return standard();},
    summary:async(args,ctx)=>({target:{id:String(args.message_id),name:String((await returned(args,ctx)).message.recipient_email)},items:['Record this email as returned undelivered',`${args.status} ${args.reason}`]}),
    run:async(args,ctx)=>{
      const {access,actor,message}=await returned(args,ctx),said=report(args),at=new Date().toISOString(),permanent=said.status.startsWith('5'),changed=message.state!=='bounced';
      const {contact_id,opportunity_id}=message,stopped=permanent&&Boolean(contact_id);
      if(changed){
        const db=agentDatabase(bindings.DB,access,actor,ctx),history={messageId:message.id,...said};
        await db.batch([
          ...await returnedStatements(db,message,said,at),
          ...stopped?await contactStopStatements(db,contact_id!,[message.recipient_email]):[],
          ...opportunity_id?[db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Delivery problem',next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(at,opportunity_id),
            ...timeline(db,ctx.person.id,'opportunity',opportunity_id,'message.returned',history)]:[],
          ...contact_id?timeline(db,ctx.person.id,'contact',contact_id,'message.returned',history):[],
          audit(db,ctx.person.id,'message.returned','message',message.id,{status:said.status}),
        ]);
      }
      return {result:{message_id:message.id,state:'bounced',changed,stopped,contact_id,opportunity_id,...stopped?{next:anotherAddress}:{}},
        did:changed?`Recorded that the email came back.${stopped?' The person is now Do not contact.':''}`:'This was already recorded. Nothing changed.'};
    },
  })];
}
