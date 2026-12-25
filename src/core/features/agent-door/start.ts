import {defineTool,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {closedForms} from '../forms/closed-forms';
import {companyProfile} from '../setup/company-profile';
import {readSetup} from '../setup/repository';
import {noDealYet} from '../opportunities/no-deal-yet';
import {readOldTool} from '../switch-on/old-tool';
import {firstDrafts} from './first-drafts';
import {firstEmailPermission} from './first-emails';
import {mailState} from './mail-state';
import {AgentAccess} from './native-access';
import {objectSchema,outputSchema,standard} from './records';
import {unsentLetters} from './unsent-letters';
import {waitingNow} from './waiting';

interface Step {who:'agent'|'person';do:string;tool?:string;scope?:string;url?:string}

/** Facts first, then the steps they leave open, in the order a sale needs them.
 * It reads saved state only. Company policy still decides every call it names. */
async function readStart(bindings:PlatformBindings,who:Pick<ToolContext,'agent'|'person'>) {
  const db=bindings.DB,operatorId=who.person.id;
  const [oldTool,firstEmail,setup,closed,waiting,unsent,stages,first,mail,deals]=await Promise.all([
    readOldTool(db,new Date()),
    firstEmailPermission(bindings,who),
    readSetup(db,operatorId),
    closedForms(db),
    waitingNow(db),
    unsentLetters(db,operatorId),
    db.prepare(`SELECT s.name FROM pipeline_stages s JOIN pipeline_stage_rules r ON r.stage_id=s.id
      JOIN pipelines p ON p.id=r.pipeline_id WHERE p.is_default=1 ORDER BY s.position,s.id`).all<{name:string}>(),
    firstDrafts(db,operatorId),
    mailState(bindings),
    db.prepare(`SELECT
      COALESCE(SUM(o.lifecycle='open' AND NOT o.approached),0) AS open,COALESCE(SUM(o.lifecycle='won'),0) AS won,COALESCE(SUM(o.lifecycle='lost'),0) AS lost,
      COALESCE(SUM(o.lifecycle='open' AND NOT o.approached AND o.owner_id IS NULL),0) AS unassigned,COALESCE(SUM(o.approached),0) AS people_without_deal_yet,
      COALESCE(SUM(o.approached AND o.owner_id IS NULL),0) AS unowned_people,(SELECT count(*) FROM sales_tasks t WHERE t.status='open' AND t.due_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days')) AS tasks_due
      FROM (SELECT o.lifecycle,o.owner_id,${noDealYet()} AS approached FROM opportunities o) o`).first<{open:number;won:number;lost:number;unassigned:number;people_without_deal_yet:number;unowned_people:number;tasks_due:number}>(),
  ]);
  const {tasks_due,unowned_people,...counts}=deals!,unowned=counts.unassigned+unowned_people,people=counts.people_without_deal_yet,worked=counts.open+people,total=worked+counts.won+counts.lost;
  const {refused,saved}=first,missing=first.unwritten-saved-refused.total,connected=mail.sender==='connected';
  const dealCount=(count:number)=>`${count} of your open deals${people?' and people without a deal yet':''}`;
  const offers=(companyProfile?.offers??[]).map(offer=>offer.name);
  const next:Step[]=[
    ...closed.map(form=>({who:'agent' as const,do:`The form “${form.title}” is closed: visitors to ${new URL(form.path,bindings.AUTH_ORIGIN!).href} cannot open it, so nobody can write in. Inspect publication ${form.operation_id} for the reason, then publish it again.`,tool:'orbit.forms.inspect',scope:'forms:read'})),
    ...(waiting.total?[{who:'agent' as const,do:`${waiting.total===1?'1 enquiry or reply is':`${waiting.total} enquiries and replies are`} waiting for an answer, the longest for ${waiting.longest_wait_hours} hours. Look here at the start of every turn: an answer goes at any time, also at the weekend.`,tool:'orbit.waiting.list',scope:'signals:read'}]:[]),
    ...(unsent.total?[{who:'agent' as const,do:`${unsent.total===1?'1 saved letter has':`${unsent.total} saved letters have`} not gone to people you already write with: drafts.unsent names them. Tell nobody that they went. Send each one, or discard it if it is no longer wanted.`,tool:'orbit.prospects.continue',scope:'outreach:continue'}]:[]),
    ...(oldTool?.outOfDate?[{who:'agent' as const,do:`The old tool still sends until ${oldTool.sendsUntil}, and its sends are loaded up to ${oldTool.loadedTo??'no known time'}. Get its export of sent mail and load it with coveredTo ${oldTool.neededTo} or later and sendsUntil as before. Until then no email that you start leaves; answers do.`,tool:'orbit.switch_on.load_sends',scope:'prospects:write'}]:[]),
    ...(setup.complete?[]:[{who:'person' as const,do:'Finish first-run setup: confirm the workspace name, time zone, currency and stages. Until the owner has, every link to a page in Orbit, a saved draft included, opens this setup first and the linked page straight after it.',url:new URL('/setup',bindings.AUTH_ORIGIN!).href}]),
    ...(offers.length?[]:[{who:'person' as const,do:'Tell the agent what the company sells and to whom. No offer was saved at installation, so do not guess one in a message.'}]),
    ...(connected?mail.ready===false?[{who:'person' as const,do:`Put customer mail right, as last checked at ${mail.checked_at}. ${mail.says}`,url:mail.settings_url}]:[]
      :[{who:'person' as const,do:'Connect the customer-mail sender. Everything up to a saved draft works without it; no email can be sent until it is connected.',url:mail.settings_url}]),
    ...(total?[]:[{who:'agent' as const,do:'Check that the default pipeline’s stages fit how this company sells, and change them if not.',tool:'orbit.pipelines.save',scope:'pipelines:write'}]),
    ...(total?[]:[{who:'person' as const,do:'If the company is moving from HubSpot, Pipedrive, Zoho CRM, another sales tool or its own spreadsheet and mail folder, say so before a lead or form is added. An agent on the owner’s computer can prepare the export, the plan and the switch with this guide. The owner approves the team and the plan.',url:new URL('/docs/moving-in',bindings.AUTH_ORIGIN!).href}]),
    ...(worked?[]:[
      {who:'agent' as const,do:'Add a lead you found, with why it fits and why this person may be emailed.',tool:'orbit.prospects.add',scope:'prospects:write'},
      {who:'agent' as const,do:'Or publish an enquiry form and take in the people who ask.',tool:'orbit.forms.create',scope:'forms:write'},
    ]),
    ...(tasks_due?[{who:'agent' as const,do:`Read the ${tasks_due} open task${tasks_due===1?'':'s'} due in the next seven days or overdue.`,tool:'orbit.tasks.list',scope:'records:read'}]:[]),
    ...(unowned?[{who:'agent' as const,do:`Give ${unowned} open deal${unowned===1?'':'s'}${unowned_people?' and people without a deal yet':''} an owner by setting owner_id. A first email needs a deal its sender owns.`,tool:'orbit.records.update',scope:'records:write'}]:[]),
    ...(missing?[{who:'agent' as const,do:`Draft the first email for ${dealCount(missing)} that ${missing===1?'has':'have'} none.`,tool:'orbit.drafts.create',scope:'drafts:write'}]:[]),
    ...(oldTool?.firstEmailsHeld?[{who:'agent' as const,do:`${oldTool.firstEmailsHeld} Do not submit a first email before then. Save drafts, and propose each first email for a time after that day. Tell the owner what waits, until when, and that they decided it.`,tool:'orbit.switch_on.propose',scope:'prospects:write'}]:[]),
    ...(saved&&connected&&!oldTool?.firstEmailsHeld?[{who:'agent' as const,do:`Submit the first email saved for ${dealCount(saved)}. ${firstEmail.explanation}${mail.ready===false?' Mail is held now, so wait until a person has put it right; the call then asks the mail service again.':''}`,tool:'orbit.prospects.contact',scope:'outreach:send'}]:[]),
    ...(refused.total?[{who:'agent' as const,do:`A person refused the first email for ${dealCount(refused.total)}: drafts.refused says when and why. Do not write it again unless the reason or the person asks for another. If a deal should not go on, close it with orbit.opp.lifecycle.`,tool:'orbit.drafts.read',scope:'drafts:read'}]:[]),
    ...(worked?[
      {who:'agent' as const,do:'Read who replied and what is due.',tool:'orbit.briefs.read',scope:'briefs:read'},
      {who:'agent' as const,do:'When a buyer decides, record the deal as won or lost with the reason.',tool:'orbit.opp.lifecycle',scope:'records:write'},
    ]:[]),
    ...(counts.won+counts.lost?[{who:'agent' as const,do:'Read results and won and lost reasons back from a report.',tool:'orbit.reports.list',scope:'reports:read'}]:[]),
  ];
  return {
    company:{name:setup.workspace?.name??null,timezone:setup.workspace?.timezone??null,currency:setup.workspace?.currency??null,about:companyProfile?.about??null,offers},
    you:{operator_id:operatorId},
    waiting,
    setup_confirmed:setup.complete,
    default_pipeline:{stages:stages.results.map(stage=>stage.name)},
    mail,
    old_tool:oldTool,
    first_email:oldTool?.firstEmailsHeld?{...firstEmail,explanation:`${oldTool.firstEmailsHeld} After that: ${firstEmail.explanation}`}:firstEmail,
    deals:{...counts,yours_without_email:first.unwritten,
      says:`${counts.open} open deal${counts.open===1?'':'s'}${people?`, and ${people===1?'1 person':`${people} people`} being approached who ${people===1?'has':'have'} no deal yet`:''}.`},
    drafts:{saved,refused:refused.drafts,unsent:unsent.letters},
    next,
  };
}

export function startTools(bindings:PlatformBindings) {
  return [defineTool({
    name:'orbit.start.read',title:'See what this installation needs next',
    description:'Start here on a new installation, or whenever you do not know the next step. Returns the company and what it sells, the pipeline stages, what is known about customer mail (a sender connected or missing; mail to outsiders on, off or not_known until the first try), whether your next first email to someone waits for a person’s yes (first_email), how many enquiries and replies wait for an answer, how many deals there are and, apart from them, how many people are being approached who have no deal yet, first emails saved and first emails a person refused with their reason, letters you saved that never went (read this before you report what you sent), and the open steps in order. Each step names the tool and scope for an agent, or the page where a person does it.',
    scope:'records:read',readOnly:true,inputSchema:objectSchema({}),outputSchema,classes:['standard'],clauses:['SURFACE-001','SURFACE-002'],untrusted:true,
    classify:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return standard();},
    run:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return {result:await readStart(bindings,ctx)};},
  })];
}
