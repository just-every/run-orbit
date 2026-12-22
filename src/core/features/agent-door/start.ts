import {defineTool} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {companyProfile} from '../setup/company-profile';
import {readSetup} from '../setup/repository';
import {broughtMail} from './contact-refusal';
import {firstEmailPermission} from './first-emails';
import {AgentAccess} from './native-access';
import {customerSender,senderSettings} from './mail-sender';
import {objectSchema,outputSchema,standard} from './records';
import {waitingNow} from './waiting';

interface Step {who:'agent'|'person';do:string;tool?:string;scope?:string;url?:string}

/** Facts first, then the steps they leave open, in the order a sale needs them.
 * It reads saved state only. Company policy still decides every call it names. */
async function readStart(bindings:PlatformBindings,operatorId:string) {
  const db=bindings.DB;
  const [setup,waiting,stages,deals]=await Promise.all([
    readSetup(db,operatorId),
    waitingNow(db),
    db.prepare(`SELECT s.name FROM pipeline_stages s JOIN pipeline_stage_rules r ON r.stage_id=s.id
      JOIN pipelines p ON p.id=r.pipeline_id WHERE p.is_default=1 ORDER BY s.position,s.id`).all<{name:string}>(),
    db.prepare(`SELECT
      COALESCE(SUM(o.lifecycle='open'),0) AS open,COALESCE(SUM(o.lifecycle='won'),0) AS won,COALESCE(SUM(o.lifecycle='lost'),0) AS lost,
      COALESCE(SUM(o.lifecycle='open' AND o.owner_id IS NULL),0) AS unassigned,
      COALESCE(SUM(o.lifecycle='open' AND o.owner_id=?1 AND NOT EXISTS(SELECT 1 FROM outbound_messages m WHERE m.opportunity_id=o.id AND m.state<>'cancelled')
        AND NOT EXISTS(SELECT 1 FROM record_mail_outbound_messages m WHERE m.opportunity_id=o.id AND m.state<>'cancelled')
        AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id
          WHERE l.record_type='opportunity' AND l.record_id=o.id AND s.type IN('email.sent','email.replied'))
        AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=o.id AND ${broughtMail('o.id','oc.contact_id')})),0) AS yours_without_email,
      (SELECT count(*) FROM sales_tasks t WHERE t.status='open' AND t.due_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days')) AS tasks_due
      FROM opportunities o`).bind(operatorId).first<{open:number;won:number;lost:number;unassigned:number;yours_without_email:number;tasks_due:number}>(),
  ]);
  const {tasks_due,...counts}=deals!,total=counts.open+counts.won+counts.lost,ready=Boolean(customerSender(bindings));
  const offers=(companyProfile?.offers??[]).map(offer=>offer.name);
  const next:Step[]=[
    ...(waiting.total?[{who:'agent' as const,do:`${waiting.total===1?'1 enquiry or reply is':`${waiting.total} enquiries and replies are`} waiting for an answer, the longest for ${waiting.longest_wait_hours} hours. Look here at the start of every turn: an answer goes at any time, also at the weekend.`,tool:'orbit.waiting.list',scope:'signals:read'}]:[]),
    ...(setup.complete?[]:[{who:'person' as const,do:'Confirm the workspace name, timezone and currency in Orbit.',url:new URL('/app',bindings.AUTH_ORIGIN!).href}]),
    ...(offers.length?[]:[{who:'person' as const,do:'Tell the agent what the company sells and to whom. No offer was saved at installation, so do not guess one in a message.'}]),
    ...(ready?[]:[{who:'person' as const,do:'Connect the customer-mail sender. Everything up to a saved draft works without it; no email can be sent until it is connected.',url:senderSettings(bindings)}]),
    ...(total?[]:[{who:'agent' as const,do:'Check that the default pipeline’s stages fit how this company sells, and change them if not.',tool:'orbit.pipelines.save',scope:'pipelines:write'}]),
    ...(total?[]:[{who:'person' as const,do:'If the company is moving from HubSpot, say so before a lead or form is added. An agent on the owner’s computer can prepare the export, the plan and the switch with this guide. The owner approves the team and the plan.',url:new URL('/docs/moving-in',bindings.AUTH_ORIGIN!).href}]),
    ...(counts.open?[]:[
      {who:'agent' as const,do:'Add a lead you found, with why it fits and why this person may be emailed.',tool:'orbit.prospects.add',scope:'prospects:write'},
      {who:'agent' as const,do:'Or publish an enquiry form and take in the people who ask.',tool:'orbit.forms.create',scope:'forms:write'},
    ]),
    ...(tasks_due?[{who:'agent' as const,do:`Read the ${tasks_due} open task${tasks_due===1?'':'s'} due in the next seven days or overdue.`,tool:'orbit.tasks.list',scope:'records:read'}]:[]),
    ...(counts.unassigned?[{who:'agent' as const,do:`Give ${counts.unassigned} open deal${counts.unassigned===1?'':'s'} an owner by setting owner_id. A first email needs a deal its sender owns.`,tool:'orbit.records.update',scope:'records:write'}]:[]),
    ...(counts.yours_without_email?[
      {who:'agent' as const,do:`Draft the first email for ${counts.yours_without_email} of your open deals that ${counts.yours_without_email===1?'has':'have'} none.`,tool:'orbit.drafts.create',scope:'drafts:write'},
      ...(ready?[{who:'agent' as const,do:'Submit the saved draft. first_email here says whether the owner has to say yes to it first.',tool:'orbit.prospects.contact',scope:'outreach:send'}]:[]),
    ]:[]),
    ...(counts.open?[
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
    mail:{ready,settings_url:senderSettings(bindings)},
    deals:counts,
    next,
  };
}

export function startTools(bindings:PlatformBindings) {
  return [defineTool({
    name:'orbit.start.read',title:'See what this installation needs next',
    description:'Start here on a new installation, or whenever you do not know the next step. Returns the company and what it sells, the pipeline stages, whether customer mail can be sent, whether a first email needs a person’s yes (first_email), how many enquiries and replies wait for an answer, deal counts, and the open steps in order. Each step names the tool and scope for an agent, or the page where a person does it.',
    scope:'records:read',readOnly:true,inputSchema:objectSchema({}),outputSchema,classes:['standard'],clauses:['SURFACE-001','SURFACE-002'],untrusted:true,
    classify:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return standard();},
    run:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return {result:{...await readStart(bindings,ctx.person.id),first_email:await firstEmailPermission(bindings,ctx)}};},
  })];
}
