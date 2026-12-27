import {z} from 'zod';
import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {customerSender} from './mail-sender';
import {nativeAuthority} from '../delegation/native-authority';
import {prospectEvidenceScopes} from '../prospecting/evidence';
import {readSwitchOnPlan} from '../switch-on/comparison';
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
const loaded = {id:text,alreadyLoaded:{type:'boolean'},preview:{type:'boolean'},sample:items,sends:whole,people:whole,untimed:whole,inEarlierLogs:whole,coveredFrom:textOrNull,coveredTo:textOrNull,
  stopped:whole,stopRows:{type:'array',items:whole},undeliveredRows:{type:'array',items:whole},replied:whole,sendsUntil:text,oldTool:partOrNull} as const;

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
    // The words of past sends stay on the owner's page. A manager needs who, when and which step.
    return {...plan,page:page(),people:plan.people.map(person=>({...person,
      planned:person.planned.map(({body:_,...send})=>send),actual:person.actual.map(({body:_,...send})=>send)}))};
  }
  return [defineTool({
    name:'orbit.switch_on.read',title:'Review existing plans and contact history',
    description:'Review saved plans, drafts, scheduled mail and earlier sends. Check blocked separately from standing. A stop can apply without a recorded send. unknown means no log is loaded, and not_in_log means no outside send was found. Neither clears an address. Keep sending off even if senderReady is true. Preserve every stop and leave existing logs untouched.',
    scope:prospectEvidenceScopes.read,readOnly:true,classes:['standard'],untrusted:true,clauses:['PROSPECT-006','PROSPECT-008'],
    inputSchema:input(planQuery),outputSchema:resultSchema({asOf:text,senderReady:{type:'boolean'},logs:items,people:items,counts:part,coverage:partOrNull,oldTool:partOrNull,notes:partOrNull,page:text}),classify:standard,
    run:async (args,ctx)=>{ await new AgentAccess(bindings,ctx).fullOperator(); return {result:await read(args.emails as string[]|undefined,ctx)}; },
  }),defineTool({
    name:'orbit.switch_on.replay',title:'Historical send comparison',
    description:'Orbit 0.4.70 and 0.4.71 hold. Do not replay a plan, even for a read-only comparison. Do not rehearse with customer data. Review existing evidence in orbit.switch_on.read. Keep sending off and preserve every stop.',
    scope:prospectEvidenceScopes.read,readOnly:true,classes:['standard'],clauses:['PROSPECT-006','PROSPECT-008'],
    inputSchema:input(periodQuery),outputSchema:resultSchema({basis:{type:'string',const:'replay'},period:resultSchema({from:text,to:text}),ran_at:text,cases:whole,headline:text,
      measures:{type:'array',maxItems:8,items:resultSchema({label:text,...sides})},
      examples:{type:'array',maxItems:12,items:resultSchema({at:text,title:text,...sides,note:text,url:text},['note','url'])},
      not_compared:{...texts,maxItems:6},url:text}),classify:standard,
    run:async (args,ctx)=>{
      await new AgentAccess(bindings,ctx).fullOperator();
      const period = parsed(periodQuery,args), plan = await readSwitchOnPlan(bindings.DB,{period},Boolean(customerSender(bindings)),new Date(ctx.now()));
      return {result:replay(plan,period,{page:`${page()}?${new URLSearchParams(period)}`,contact:id=>new URL(`/app/contacts/${id}`,bindings.AUTH_ORIGIN).href})};
    },
  }),defineTool({
    name:'orbit.switch_on.propose',title:'Proposed email plan',
    description:'Orbit 0.4.70 and 0.4.71 hold. This can replace a saved plan. Do not propose or rehearse with customer data. Leave existing plans untouched. Review existing plans in orbit.switch_on.read. Keep sending off and preserve every stop.',
    scope:prospectEvidenceScopes.write,readOnly:false,classes:['standard'],clauses:['PROSPECT-008'],
    inputSchema:input(proposalInput),outputSchema:resultSchema({saved:whole,refused:items,people:items,page:text}),classify:standard,
    summary:args=>{ const list = (args.proposals ?? []) as {email?:string;step?:string}[];
      return {target:{name:'Proposed sends'},items:[`${list.length} proposed send${list.length===1 ? '' : 's'}. Nothing is sent.`,...list.map(item=>`${item.email} · ${item.step ?? 'First email'}`)]}; },
    run:async (args,ctx)=>{
      const {repository,by} = await writer(ctx), {idempotency_key:_,...plan} = args;
      const {saved,refused} = await repository.propose(plan,by);
      const people = saved.length ? (await read([...new Set(saved)],ctx)).people.map(({email,standing,blocked,actual,planned})=>({
        email,standing,blocked,sentBefore:actual.length,lastSentAt:actual.at(-1)?.at ?? null,afterLog:planned.some(send=>send.afterLog)})) : [];
      return {result:{saved:saved.length,refused,people,page:page()},did:`Saved ${saved.length} proposed send${saved.length===1 ? '' : 's'}. Nothing was sent.`};
    },
  }),defineTool({
    name:'orbit.switch_on.load_sends',title:'Send log intake',
    description:'Orbit 0.4.70 and 0.4.71 hold. Do not upload, load, reload or preview a send log, even with preview: true or an empty, daily or corrected CSV. Skip pulls and retries. Leave existing files in place. Check saved readings with orbit.switch_on.read. Keep sending off and preserve every stop.',
    scope:prospectEvidenceScopes.write,readOnly:false,imports:true,classes:['standard'],untrusted:true,clauses:['RECORD-012','PROSPECT-006','PROSPECT-008'],
    inputSchema:input(sendLogInput),outputSchema:resultSchema({rows:whole,reports:items,columns:part,guessed:texts,ignored:texts,dateOrder:textOrNull,timezone:text,page:text,...loaded},Object.keys(loaded)),classify:standard,
    summary:args=>({target:{name:`Send log ${args.name ?? ''}`.trim()},items:[args.preview ? 'Preview only' : 'Load past sends and mark stops Do not contact. This can cancel queued mail and flag drafts for review. Check mail already in progress. Removing the file keeps the stops. Nothing is sent.']}),
    run:async (args,ctx)=>{
      const {repository,by} = await writer(ctx), {idempotency_key:_,...log} = args;
      return {result:{...await repository.loadLog(log,by),oldTool:await readOldTool(bindings.DB,new Date(ctx.now())),page:page()}};
    },
  })];
}
