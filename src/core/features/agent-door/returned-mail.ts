import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {returnedStatements,sentMessage} from '../outreach/returned-mail';
import {timeline} from '../records/shared';
import {contactStopStatements} from '../records/suppression-effects';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,resultSchema,standard} from './records';
import {stopReview} from './stops';

const anotherAddress='Preserve the stop. Check the original address and receipt with the owner. Do not retry at a corrected address or switch channels.';

/** Mail comes back to the company's own inbox when no provider reports deliveries to Orbit. The agent that reads the
 * returned mail says so here, so nobody keeps waiting for an answer to a letter that never arrived. */
export function returnedMailTools(bindings:PlatformBindings) {
  const report=(args:Record<string,unknown>)=>({status:String(args.status),diagnostic:String(args.reason).trim(),permanent:String(args.status).startsWith('5.')});
  async function returned(args:Record<string,unknown>,ctx:ToolContext) {
    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),message=await sentMessage(bindings.DB,String(args.message_id));
    if(!message)throw new ToolRefusal('resource_unavailable','Orbit sent no message with this id. Nothing changed.',{field:'message_id',
      next:'Keep the original at source. Compare the existing receipt in orbit.drafts.read with the owner. Do not retry.'});
    if(message.recipient_email.trim().toLowerCase()!==String(args.email).trim().toLowerCase())throw new ToolRefusal('invalid_arguments','This message went to another address. Nothing changed.',{field:'email',
      next:'Leave the bounce at its source. Report the address mismatch to the owner. Do not retry or switch addresses.'});
    if(!['accepted','delivered','bounced'].includes(message.state))throw new ToolRefusal('resource_unavailable',`This message is ${message.state}, so it cannot have come back. Nothing changed.`,{field:'message_id',
      next:`Read it at orbit://outreach/${message.id} with drafts:read.`});
    return {access,actor,message};
  }
  return [defineTool({
    name:'orbit.outreach.record_returned',title:'Returned email report',
    description:'Keep affected recipients paused and preserve every stop. Leave the original bounce at its source with the time, message ID, recipient address, status and exact reason. '
      +'Do not upload returned mail, retry at a corrected address or change channels. This write concerns one Orbit message. A permanent failure can mark a linked contact Do not contact without proving a personal refusal. '
      +'Compare original receipts in orbit.drafts.read. Check the actual contact and all addresses and senders, including earlier temporary then permanent returns. Never replay reports. '+stopReview,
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
      const {access,actor,message}=await returned(args,ctx),said=report(args),at=new Date().toISOString();
      const {contact_id,opportunity_id}=message,db=agentDatabase(bindings.DB,access,actor,ctx);
      const statements=await returnedStatements(db,message,said,at,ctx.person.id),changed=statements.length>0;
      if(changed){
        const history={messageId:message.id,...said};
        await db.batch([
          ...statements,
          ...said.permanent&&contact_id?await contactStopStatements(db,contact_id,[message.recipient_email]):[],
          ...opportunity_id?[db.prepare("UPDATE opportunities SET queue_state='now',queue_reason='Delivery problem',next_due_at=NULL,updated_at=? WHERE id=? AND lifecycle='open'").bind(at,opportunity_id),
            ...timeline(db,ctx.person.id,'opportunity',opportunity_id,'message.returned',history,at)]:[],
          ...contact_id?timeline(db,ctx.person.id,'contact',contact_id,'message.returned',history,at):[],
        ]);
      }
      const stopped=!!contact_id&&await db.prepare("SELECT contactability FROM contacts WHERE id=?").bind(contact_id).first('contactability')==='do_not_contact';
      return {result:{message_id:message.id,state:'bounced',changed,stopped,contact_id,opportunity_id,...stopped?{next:anotherAddress}:{}},
        did:changed?`Recorded that the email came back.${stopped?' The person is now Do not contact.':''}`:'This was already recorded. Nothing changed.'};
    },
  })];
}
