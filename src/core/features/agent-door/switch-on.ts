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
    name:'orbit.switch_on.read',title:'See who has already been contacted',
    description:'Read what would be sent if outbound were switched on (your saved proposals, unsent drafts and scheduled messages) beside what was actually sent to each person by the company\'s own scripts, a connected mailbox, the old CRM whose history was moved here, by hand and by Orbit. '
      + 'standing is contacted, unknown (no send log is loaded, so never assume zero) or not_in_log (no earlier outside send found). Check blocked independently. A stop still applies even without a send or with approval. coverage.to is where the logs end and afterLog marks a send they do not reach. '
      + 'Orbit refuses your own first email to anyone already emailed in a loaded log, and your answer to an enquiry when the log shows an email since they asked. A person can approve either if no stop applies. It also refuses a first email to anyone with email from the old CRM; the deal’s owner writes that one from their own mailbox. oldTool.firstEmailsHeld, when set, says that the owner holds every first email and until which day. senderReady says only that a sender is connected; mail in orbit.start.read also says whether mail to people outside the company is on. counts cover the first 1,000 planned emails (counts.shown of counts.sends). Pass emails to check exact addresses before you write to them. page is the link to give the owner. This read sends nothing.',
    scope:prospectEvidenceScopes.read,readOnly:true,classes:['standard'],untrusted:true,clauses:['PROSPECT-006','PROSPECT-008'],
    inputSchema:input(planQuery),outputSchema:resultSchema({asOf:text,senderReady:{type:'boolean'},logs:items,people:items,counts:part,coverage:partOrNull,oldTool:partOrNull,notes:partOrNull,page:text}),classify:standard,
    run:async (args,ctx)=>{ await new AgentAccess(bindings,ctx).fullOperator(); return {result:await read(args.emails as string[]|undefined,ctx)}; },
  }),defineTool({
    name:'orbit.switch_on.replay',title:'See what would have happened if Orbit had done it',
    description:'What would have happened last month if Orbit had done this? For a past period you name, from (included) to to (not included) in UTC, compare what the company\'s own scripts really sent (old) with what Orbit would have sent (new). For a calendar month use the company\'s own clock (its time zone is in orbit.start.read) and give those moments in UTC. '
      + 'old comes from the loaded send logs (orbit.switch_on.load_sends) and new from the emails saved with a time in that period (orbit.switch_on.propose). If either is missing that side is null, which means unknown, never zero or clear. '
      + 'Tell the owner the headline, where old did better as well as where new did, and what is in not_compared. better is null where the records do not show which way did better. "known" after a number means there may be more. '
      + 'Nobody is named; url is the page where the owner sees every case. This read changes nothing and reaches nobody.',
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
    name:'orbit.switch_on.propose',title:'Show the owner what you would send',
    description:'Save up to 50 emails you would send if outbound were on, so the owner can review them on one page: email, step (your own name for it, such as First email or Follow-up 2), sendAt (past or future), subject, body and reason. '
      + 'Past times let you replay recent weeks. summary and needs are your own words to the owner: what the plan is and what you need before switching on. '
      + 'The same email and step replaces the earlier version. replace:true clears the plan first. It creates no contact, draft or enrolment and sends nothing, and it works with sending off.',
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
    name:'orbit.switch_on.load_sends',title:'Load what the company\'s scripts already sent',
    description:'Load a CSV export of emails the company already sent outside Orbit. Column names are forgiving: it needs a recipient, and reads time, subject, body, step, campaign, name and status when present. '
      + 'Call with preview:true first. It says which columns were read, which were guessed or ignored, and every row that was refused, partial, repeated or marked as not sent, by row number. '
      + 'A send with no readable time still counts as contacted. Give dateOrder when dates could be day-first or month-first, timezone when the times are not on the workspace clock, and coveredFrom and coveredTo when the export is complete earlier than its first send or later than its last. '
      + 'If the tool it comes from still sends by itself for a while, a sequence in the old CRM for example, give sendsUntil, its last day. From then on Orbit starts no email of yours until that tool’s sends up to the start of today are loaded, so load its export each morning; one with the same column names and no rows says, with coveredTo, that nothing went. oldTool says what is missing. That tool can still write to somebody after you did: where it can reach a person and nobody can take them out, propose their first email for the day after sendsUntil. '
      + 'The owner can decide on page that no first email goes to anybody until that tool has stopped. oldTool.firstEmailsHeld then says so: propose every first email for after sendsUntil and tell the owner what waits, until which day, and that they decided it. A later sendsUntil holds them longer; you cannot name an earlier one meanwhile. '
      + 'Check stopped, stopRows and replied. A stop in any recognized outcome column, including Email Status, marks Do not contact even on an unsent row. undeliveredRows are the ones that say only that mail failed (bounced, blocked, dropped); the others say that the person wants no more, or give no reason. Check queued follow-ups. Suppressed alone counts as zero sends. "No reply" adds no reported reply. If alreadyLoaded, the saved reading stays unchanged. Reconcile before removing a file. Recorded stops remain. '
      + 'Many exports leave stops out; ask for the old tool’s list of them too. '
      + 'Up to 10,000 rows. It creates no contact and sends nothing, and these sends stay out of Orbit\'s sent, reply and deal counts.',
    scope:prospectEvidenceScopes.write,readOnly:false,imports:true,classes:['standard'],untrusted:true,clauses:['RECORD-012','PROSPECT-006','PROSPECT-008'],
    inputSchema:input(sendLogInput),outputSchema:resultSchema({rows:whole,reports:items,columns:part,guessed:texts,ignored:texts,dateOrder:textOrNull,timezone:text,page:text,...loaded},Object.keys(loaded)),classify:standard,
    summary:args=>({target:{name:`Send log ${args.name ?? ''}`.trim()},items:[args.preview ? 'Preview only' : 'Load past sends and mark stops Do not contact. This can cancel queued mail and flag drafts for review. Check mail already in progress. Removing the file keeps the stops. Nothing is sent.']}),
    run:async (args,ctx)=>{
      const {repository,by} = await writer(ctx), {idempotency_key:_,...log} = args;
      return {result:{...await repository.loadLog(log,by),oldTool:await readOldTool(bindings.DB,new Date(ctx.now())),page:page()}};
    },
  })];
}
