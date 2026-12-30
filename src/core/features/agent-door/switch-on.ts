import {intakeItems,intakeReads} from './intake';
import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {customerSender} from './mail-sender';
import {nativeAuthority} from '../delegation/native-authority';
import {prospectEvidenceScopes} from '../prospecting/evidence';
import {readComparison,readSwitchOnPlan} from '../switch-on/comparison';
import {periodQuery,planQuery,proposalInput,sendLogInput,type Actor} from '../switch-on/model';
import {replay} from '../switch-on/replay';
import {readOldTool} from '../switch-on/old-tool';
import {parsed,SwitchOnRepository} from '../switch-on/repository';
import {AgentAccess,agentDatabase} from './native-access';
import {items,resultSchema,standard,textOrNull} from './records';

const input = (schema:z.ZodType) => ({...z.toJSONSchema(schema,{io:'input'}),type:'object' as const});
const path = '/app/settings/mail/switch-on';
const text = {type:'string'} as const, whole = {type:'integer'} as const, part = {type:'object',additionalProperties:true} as const, texts = {type:'array',items:text} as const;
const partOrNull = {type:['object','null'],additionalProperties:true} as const;
const sides = {old:textOrNull,new:textOrNull,better:{type:['string','null'],enum:['old','new','same',null]}} as const;
// A file loaded before answers with its first reading, a preview with a sample, a new file with its id.
const loaded = {id:text,alreadyLoaded:{type:'boolean'},preview:{type:'boolean'},sample:items,sends:whole,people:whole,untimed:whole,inEarlierLogs:whole,unresolved:whole,coveredFrom:textOrNull,coveredTo:textOrNull,
  stopped:whole,stopRows:{type:'array',items:whole},undeliveredRows:{type:'array',items:whole},replied:whole,sendsUntil:text,oldTool:partOrNull,mayAskToStop:items,addsWarnings:{type:'boolean'}} as const;

/** Proposals and send logs work with sending off. A loaded stop can cancel pending work. */
export function switchOnTools(bindings:PlatformBindings) {
  const page = () => new URL(path,bindings.AUTH_ORIGIN).href;
  async function writer(ctx:ToolContext) {
    await nativeAuthority(bindings.DB,ctx.person.id);
    const access = new AgentAccess(bindings,ctx), actor = await access.fullOperator();
    const by:Actor = {operatorId:ctx.person.id,agent:ctx.agent.name};
    return {repository:new SwitchOnRepository(agentDatabase(bindings.DB,access,actor,ctx),()=>new Date(ctx.now())),by};
  }
  async function read(emails:string[]|undefined, ctx:ToolContext) {
    const plan = await readSwitchOnPlan(bindings.DB,emails ? {emails} : {},Boolean(customerSender(bindings)),new Date(ctx.now()));
    // Bodies and recipient names from imported history stay on the owner's page.
    // A row outside the plan is named by its number, and its address stays on the owner's page too.
    const logs = plan.logs.map(({reading:{mayAskToStop,rowAddresses:_,...reading},...log})=>({...log,reading:{...reading,...(mayAskToStop ? {mayAskToStop:mayAskToStop.map(({row,column})=>({row,column}))} : {})}}));
    return {...plan,logs,page:page(),people:plan.people.map(person=>({...person,notPlanned:person.notPlanned.length,
      planned:person.planned.map(({body:_,name,...send})=>send.kind==='proposal' ? {...send,name} : send),
      actual:person.actual.map(({body:_,name:_name,names:_names,...send})=>send)}))};
  }
  return [defineTool({
    name:'orbit.switch_on.read',title:'Review existing plans and contact history',
    description:'Compare plans, drafts and scheduled mail with recorded sends. A mailbox may be shared. An ambiguous identity means names differ. Check possibleOverlap against the original files. Proposals do not queue mail and a log does not prove delivery. Check blocked separately from standing. A stop can apply without a send. mayAskToStop names rows where a column Orbit did not keep may hold that person’s request to stop. Hold them until the original row is read. replied means a file or linked mail reports an answer, not what it said. fileRows names the rows that stop this person or were not read in full. sentOutside counts emails known and possible, apart from an unresolved reply. notPlanned counts the names at a shared mailbox that no planned email bears. unknown means no log is loaded, not_in_log means no outside send was found. Neither grants permission.',
    scope:prospectEvidenceScopes.read,readOnly:true,classes:['standard'],untrusted:true,clauses:['PROSPECT-006','PROSPECT-008'],
    inputSchema:input(planQuery),outputSchema:resultSchema({asOf:text,senderReady:{type:'boolean'},logs:items,people:items,counts:part,coverage:partOrNull,oldTool:partOrNull,notes:partOrNull,page:text}),classify:standard,
    run:async (args,ctx)=>{ await new AgentAccess(bindings,ctx).fullOperator(); return {result:await read(args.emails as string[]|undefined,ctx)}; },
  }),defineTool({
    name:'orbit.switch_on.replay',title:'Historical send comparison',
    description:'Compare planned and logged sends for a past UTC period, from inclusive to exclusive. Check not_compared. Read-only, sends nothing. Never replay actual work.',
    scope:prospectEvidenceScopes.read,readOnly:true,classes:['standard'],clauses:['PROSPECT-006','PROSPECT-008'],
    inputSchema:input(periodQuery),outputSchema:resultSchema({basis:{type:'string',const:'replay'},period:resultSchema({from:text,to:text}),ran_at:text,cases:whole,headline:text,
      measures:{type:'array',maxItems:8,items:resultSchema({label:text,...sides})},
      examples:{type:'array',maxItems:12,items:resultSchema({at:text,title:text,...sides,note:text,url:text},['note','url'])},
      not_compared:{...texts,maxItems:6},url:text}),classify:standard,
    run:async (args,ctx)=>{
      await new AgentAccess(bindings,ctx).fullOperator();
      const period = parsed(periodQuery,args), compared = await readComparison(bindings.DB,{period},Boolean(customerSender(bindings)),new Date(ctx.now()));
      return {result:replay(compared,period,{page:`${page()}?${new URLSearchParams(period)}`,contact:id=>new URL(`/app/contacts/${id}`,bindings.AUTH_ORIGIN).href})};
    },
  }),defineTool({
    name:'orbit.switch_on.propose',title:'Proposed email plan',
    description:'Save proposed emails for review. The last eligible proposal for each address and step wins. saved counts survivors in this batch. superseded gives each earlier index and its winning byIndex, starting at zero. replace: true clears the plan first. Nothing is sent or scheduled.',
    scope:prospectEvidenceScopes.write,readOnly:false,classes:['standard'],clauses:['PROSPECT-008'],
    inputSchema:input(proposalInput),reads:intakeReads(bindings),outputSchema:resultSchema({saved:whole,refused:items,
      superseded:{type:'array',items:resultSchema({index:whole,byIndex:whole})},people:items,page:text}),classify:standard,
    summary:async args=>{ const list = (args.proposals ?? []) as {email?:string;step?:string}[];
      return {target:{name:'Proposed sends'},items:[`${list.length} proposed send${list.length===1 ? '' : 's'}. Only the last eligible entry per address and step is kept. Nothing is sent or scheduled.`,...await intakeItems(bindings.DB,list,item=>`${item.email} · ${item.step ?? 'First email'}`)]}; },
    run:async (args,ctx)=>{
      const {repository,by} = await writer(ctx), {idempotency_key:_,...plan} = args;
      const {saved,refused,superseded} = await repository.propose(plan,by);
      // Warn a proposer about ambiguity without disclosing names or whether a contact exists.
      const people = saved.length ? (await read([...new Set(saved)],ctx)).people.map(({email,identity,standing,blocked,replied,sentOutside,notPlanned,mayAskToStop,actual,planned})=>({
        email,standing,blocked,mayAskToStop,...(identity==='ambiguous' ? {identity} : {}),sentBefore:sentOutside.known+actual.filter(send=>send.source==='orbit').length,sentOutside,...(notPlanned ? {notPlanned} : {}),possibleOverlap:actual.some(send=>send.possibleOverlap),replied,
        lastSentAt:actual.at(-1)?.at ?? null,afterLog:planned.some(send=>send.afterLog)})) : [];
      return {result:{saved:saved.length,refused,superseded,people,page:page()},
        did:`Saved ${saved.length} proposed send${saved.length===1 ? '' : 's'}.${superseded.length ? ` ${superseded.length} superseded in this batch.` : ''} Nothing was sent or scheduled.`};
    },
  }),defineTool({
    name:'orbit.switch_on.load_sends',title:'Send log intake',
    description:'Before preview, exclude erased people at source, including earlier addresses and new IDs. Preview the CSV with preview: true. Check dates, guessed columns, rejected rows, stops and mayAskToStop before loading. It names rows where an ignored column may ask to stop, which records no stop. Even unsent rows can mark Do not contact and cancel queued mail. Check earlier logs against originals.',
    scope:prospectEvidenceScopes.write,readOnly:false,imports:true,classes:['standard'],untrusted:true,clauses:['RECORD-012','PROSPECT-006','PROSPECT-008'],
    inputSchema:input(sendLogInput),reads:intakeReads(bindings),outputSchema:resultSchema({rows:whole,reports:items,columns:part,guessed:texts,ignored:texts,dateOrder:textOrNull,timezone:text,page:text,...loaded},Object.keys(loaded)),classify:standard,
    summary:args=>({target:{name:`Send log ${args.name ?? ''}`.trim()},items:[args.preview ? 'Preview only' : 'Load past sends and mark stops Do not contact. This can cancel queued mail and flag drafts for review. Check mail already in progress. Removing the file keeps the stops. Nothing is sent.']}),
    run:async (args,ctx)=>{
      const {repository,by} = await writer(ctx), {idempotency_key:_,...log} = args;
      // The caller holds the file, so its row numbers are enough.
      const {rowAddresses:_a,...loaded} = await repository.loadLog(log,by) as {rowAddresses?:unknown};
      return {result:{...loaded,oldTool:await readOldTool(bindings.DB,new Date(ctx.now())),page:page()}};
    },
  })];
}
