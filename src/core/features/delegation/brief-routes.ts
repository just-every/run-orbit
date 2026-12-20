import {Hono} from 'hono';
import {buildBrief,selectedTargets} from '../today/brief';
import {buildMeetingPlan,meetingContext} from '../today/meeting-plan';
import type {Brief,BriefLine} from '../today/types';
import {TodayError} from '../today/errors';
import {delegationTarget} from '../today/links';
import {currentGrant} from './authority';
import {deny,exactSelection,type Grant} from './protocol';

const readable=(g:Grant)=>{if(!JSON.parse(g.scopes_json).includes('crm.evidence.read'))deny(403,'SCOPE_DENIED');return JSON.parse(g.targets_json) as string[];};

// A native brief includes activity from linked signals and handoffs. Neither
// becomes readable evidence merely because it is attached to a selected deal.
function selectedEvidence(scope:Set<string>){
 return (line:BriefLine)=>{
  if(line.evidence.type==='signal')return scope.has('signals/'+line.evidence.id);
  if(line.evidence.type==='handoff')return line.records.some(ref=>
   ref.type==='opportunity'&&scope.has(`opportunities/${ref.id}/handoffs/${line.evidence.id}`));
  return true;
 };
}

function narrowBrief(brief:Brief,scope:Set<string>){
 const allowed=selectedEvidence(scope);
 const accounts=brief.accounts.map(account=>({...account,lines:account.lines.filter(allowed)})).filter(account=>account.lines.length);
 const lines=accounts.flatMap(account=>account.lines).concat(brief.selectedSignals,brief.unresolved,brief.held);
 const count=(match:(line:BriefLine)=>boolean)=>lines.filter(match).length;
 return {...brief,accounts,counts:{...brief.counts,
  replies:count(l=>l.kind==='reply'),meetings:count(l=>l.kind==='meeting'),
  observed:count(l=>l.kind==='signal'&&l.confidence==='observed'),
  inferred:count(l=>l.kind==='signal'&&l.confidence==='inferred'),
  promises:count(l=>l.group==='promise'),proposals:count(l=>l.group==='proposal'),
 }};
}

/** Read-only brief and meeting plans for an application holding crm.evidence.read, narrowed to its selected records.
 * They are further reads under the same scope; /identity keeps its rer-delegation/1 shape. */
export function briefReadRoutes(db:D1Database){
 const app=new Hono<{Variables:{grant:Grant}}>();
 app.get('/brief',async c=>{
  const g=c.get('grant'),targets=readable(g);
  const brief=await buildBrief(db,{operatorId:g.principal_id,visible:selectedTargets(targets)});
  await currentGrant(db,g.id,g);
  return c.json({provider:'orbit',principalId:g.principal_id,observedAt:new Date().toISOString(),
   brief:exactSelection(g)?narrowBrief(brief,new Set(targets)):brief});
 });
 app.get('/plan',async c=>{
  const g=c.get('grant'),targets=readable(g),target=c.req.query('target')??'',signalId=/^signals\/([A-Za-z0-9_-]{1,100})$/.exec(target)?.[1];
  if(!signalId)deny(400,'INVALID_REQUEST');
  try{
   const scope=new Set(targets);
   if(exactSelection(g)){
    if(!scope.has(target))deny(404,'NOT_FOUND');
   }else{
    const context=await meetingContext(db,signalId!);
    if(!scope.has(target)&&!context.links.some(ref=>scope.has(delegationTarget(ref))))deny(404,'NOT_FOUND');
    // Legacy opportunity evidence carries its contacts and company.
    const opportunities=targets.filter(t=>/^opportunities\/[^/]+$/.test(t)).map(t=>t.split('/')[1]);
    const related=await db.prepare(`SELECT 'contacts/'||contact_id AS t FROM opportunity_contacts
      WHERE opportunity_id IN (SELECT value FROM json_each(?1))
      UNION SELECT 'companies/'||company_id FROM opportunities
      WHERE id IN (SELECT value FROM json_each(?1)) AND company_id IS NOT NULL`).bind(JSON.stringify(opportunities)).all<{t:string}>();
    for(const row of related.results)scope.add(row.t);
   }
   const plan=await buildMeetingPlan(db,signalId!,{operatorId:g.principal_id,allowed:ref=>scope.has(delegationTarget(ref)),selection:exactSelection(g)?scope:undefined});
   if(exactSelection(g))plan.promises=plan.promises.filter(selectedEvidence(scope));
   await currentGrant(db,g.id,g);
   return c.json({provider:'orbit',principalId:g.principal_id,target,observedAt:new Date().toISOString(),plan});
  }catch(error){if(error instanceof TodayError)deny(404,'NOT_FOUND');throw error;}
 });
 return app;
}
