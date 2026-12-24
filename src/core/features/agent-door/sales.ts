import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {IngestionError} from '../ingestion/contracts';
import {joinFact,openFacts} from '../ingestion/sales-join';
import {salesNow} from '../ingestion/sales-view';
import {externalSourceSql} from '../ingestion/source-authority';
import {refused} from './answers';
import {fullSeller} from './evidence';
import {AgentAccess,agentDatabase} from './native-access';
import {items,objectSchema,recordUri,resultSchema,standard,string,textOrNull} from './records';
import {waitingNow} from './waiting';

/** SIGNAL-004: what the calendar, the offers and the payments say about each deal, and the one call for a fact nobody could place. */
export function salesTools(bindings:PlatformBindings) {
  const db=bindings.DB;
  return [
    defineTool({
      name:'orbit.sales.list',title:'See each deal’s calls, offers and money',
      description:'What connected calendars, offer tools and payment tools say, already on the right deal: every call (booked, moved, held, missed, cancelled), offer (sent, opened, signed, declined, withdrawn, expired) and payment as it stands now, with its source, when it happened there and when Orbit got it. Nobody has to copy any of it. A deal nothing was said about is not here. '
        +'todo says what is left for the company on that deal. came_in adds up the payments per currency; a null amount or time means the tool did not say it, never zero. Amounts are in the currency’s smallest unit and include the tax in tax_minor. '
        +'open lists facts that could belong to more than one deal, or to nobody known here, with the reason: settle each with one orbit.sales.join. still_waiting counts enquiries and replies to answer; orbit.waiting.list names them. '
        +'Pass the last as_of as since for only the deals that changed after it, or opportunity_id for one deal. A connected tool sends each change by itself, so its own lists add nothing to this. tools says when each was last heard: look in the tool itself only when it was used after that and nothing came, because then its connection needs the owner.',
      scope:'signals:read',readOnly:true,classes:['standard'],clauses:['SIGNAL-004','SIGNAL-005'],untrusted:true,
      inputSchema:objectSchema({opportunity_id:string,since:{type:'string',minLength:20,maxLength:35,format:'date-time'},limit:{type:'integer',minimum:1,maximum:100}},[]),
      outputSchema:resultSchema({deals:items,came_in:items,open:items,still_waiting:{type:'object',additionalProperties:true},tools:items,time_zone:{type:'string'},today:{type:'string'},more:{type:'boolean'},as_of:textOrNull}),
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      run:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        const as_of=new Date(ctx.now()).toISOString();
        const [sales,still_waiting,tools]=await Promise.all([
          salesNow(db,{...(args.opportunity_id?{opportunityId:String(args.opportunity_id)}:{}),...(args.since?{since:new Date(String(args.since)).toISOString()}:{}),limit:Number(args.limit??50)},as_of),
          waitingNow(db),
          db.prepare(`SELECT name,enabled,last_accepted_at AS last_heard_at FROM signal_sources WHERE removed_at IS NULL AND ${externalSourceSql} ORDER BY name`).all<{name:string;enabled:number;last_heard_at:string|null}>()]);
        return {result:{...sales,still_waiting,tools:tools.results.map(tool=>({...tool,enabled:Boolean(tool.enabled)})),as_of}};
      },
    }),
    defineTool({
      name:'orbit.sales.join',title:'Say which deal an open call, offer or payment belongs to',
      description:'For a line under open in orbit.sales.list. Pass its signal_id with the opportunity_id it belongs to: everything else said about the same call or offer joins too. When nobody here had its address, that address is kept with the deal’s contact, so the next call or offer finds the deal by itself; name contact_id when the deal has several people. '
        +'Join only what you know belongs together, from the person’s own words or what the company told you. Leave opportunity_id out for somebody new: that starts a deal, and a contact who may not be emailed until a person or their own agreement permits it. Nothing is sent. If either address of the person asked for no more email, the contact stays stopped.',
      scope:'records:write',readOnly:false,classes:['standard'],clauses:['SIGNAL-004','RECORD-012'],
      inputSchema:objectSchema({signal_id:string,opportunity_id:string,contact_id:string,title:{type:'string',minLength:1,maxLength:300,description:'Title for a new deal.'},name:{type:'string',minLength:1,maxLength:300,description:'Name of a new person, when the tool did not say it.'}},['signal_id']),
      outputSchema:resultSchema({opportunity_id:{type:'string'},contact_id:textOrNull,joined:{type:'array',items:{type:'string'}},created:{type:'array',items:{type:'string'}},address_added:{type:'boolean'},stopped:{type:'boolean'}}),
      classify:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return standard();},
      target:args=>args.opportunity_id?{kind:'opportunity',id:String(args.opportunity_id)}:{kind:'signal',id:String(args.signal_id)},
      summary:async args=>{
        const [fact]=await openFacts(db,'s.id=?',[String(args.signal_id)]);
        return {target:{id:String(args.opportunity_id??args.signal_id)},items:[fact?.event.subject??'A fact from another tool',...fact?.event.email?[`Address: ${fact.event.email}`]:[],args.opportunity_id?'Join it to this deal':'Start a new deal with it',
          ...args.contact_id?[`Contact: ${args.contact_id}`]:[],...args.title?[`Deal title: ${args.title}`]:[],...args.name?[`Name: ${args.name}`]:[]]};
      },
      run:async(args,ctx:ToolContext)=>{
        const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator();
        try{
          const joined=await joinFact(agentDatabase(db,access,actor,ctx),String(args.signal_id),{
            ...(args.opportunity_id?{opportunityId:String(args.opportunity_id)}:{}),...(args.contact_id?{contactId:String(args.contact_id)}:{}),
            ...(args.title?{title:String(args.title)}:{}),...(args.name?{name:String(args.name)}:{})},ctx.person.id);
          return {result:{...joined},did:args.opportunity_id?'Joined it to the deal.':'Started a new deal with it. Nothing was sent.',resources:[{uri:recordUri('opportunity',joined.opportunity_id),name:'Deal'}]};
        }catch(error){
          if(!(error instanceof IngestionError))throw error;
          if(error.status===404)throw refused('resource_unavailable');
          throw new ToolRefusal('invalid_arguments',`${error.message} Nothing changed.`,{next:'Read orbit.sales.list again, then resend with a new idempotency_key.'});
        }
      },
    }),
  ];
}
