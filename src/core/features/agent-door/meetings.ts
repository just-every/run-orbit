import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {meetingInput,recordMeeting} from '../meetings/ledger';
import {fullSeller} from './evidence';
import {outputSchema,readRecord,recordUri,standard} from './records';

/** Orbit books no meetings. This keeps what the agent read in the booking tool on the deal it belongs to. */
export function meetingTools(bindings:PlatformBindings) {
  const deal=(ctx:ToolContext,id:unknown)=>readRecord(bindings,ctx,'opportunity',String(id));
  return [defineTool({
    name:'orbit.meetings.record',title:'Record what happened to a meeting',
    description:'Save on a deal what a booking tool says about one meeting: booked, rescheduled, cancelled, completed or no_show. Copy event_id, booking_id, occurred_at and starts_at from its answer; '
      +'invitee_email must be a contact on the deal, which keeps a meeting off the wrong one. The same source and event_id is saved once: sending it again returns the first record (recorded: false). '
      +'A booking cancels the follow-ups scheduled for that person, no_show brings the deal to NOW, and completed or no_show replaces the other for the same start. '
      +'It books nothing, sends nothing and never moves, values or closes the deal. It is your report, not proof that the meeting took place.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-001','SIGNAL-002'],untrusted:true,
    inputSchema:{...z.toJSONSchema(meetingInput,{io:'input'}),type:'object' as const},outputSchema,
    target:async(args,ctx)=>({kind:'opportunity',id:(await deal(ctx,args.opportunity_id)).ref.id}),
    classify:async(args,ctx)=>{await fullSeller(bindings,ctx);await deal(ctx,args.opportunity_id);return standard();},
    summary:async(args,ctx)=>({target:{id:String(args.opportunity_id),name:String((await deal(ctx,args.opportunity_id)).fields.title)},items:[`Meeting ${args.status}: ${args.title}`,`${args.source} ${args.booking_id}, starts ${args.starts_at}`]}),
    run:async(args,ctx)=>{
      await fullSeller(bindings,ctx);
      const saved=await recordMeeting(bindings,ctx,args),current=await deal(ctx,args.opportunity_id);
      return {result:{...saved,deal:{id:current.ref.id,title:current.fields.title,lifecycle:current.fields.lifecycle,revision:current.ref.revision}},
        did:saved.recorded?`Recorded the meeting on the deal as ${String(args.status).replace('_',' ')}.`:'This was already on the deal. Nothing changed.',
        resources:[{uri:recordUri('opportunity',current.ref.id),name:'CRM record'}]};
    },
  })];
}
