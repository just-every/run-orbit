import {useCallback,useState,type ReactNode} from 'react';
import {Link} from '@tanstack/react-router';
import {operatorApi,type OpportunityDetail,type WorkspacePresentation} from '../operator-api';
import {RecommendationRefresh} from '../manual-action';
import {workbenchRequest} from '../workbench-api';
import {formatDateTime,label,sourceLabel} from '../formatters';
import {useOperatorResource} from '../use-operator-resource';

const kindWords:Record<string,[string,string]>={'email.replied':['reply','replies'],'email.sent':['message sent','messages sent'],'meeting.booked':['meeting booked','meetings booked'],'meeting.completed':['meeting held','meetings held'],'form.submitted':['form','forms'],'content.downloaded':['download','downloads'],'page.viewed':['visit','visits'],'email.bounced':['delivery problem','delivery problems']};
const shortKind:Record<string,string>={'email.replied':'Reply','email.sent':'Sent','meeting.booked':'Meeting','meeting.completed':'Meeting','form.submitted':'Form','email.bounced':'Bounce','page.viewed':'Visit','content.downloaded':'Download'};
export const signalKind=(type:string)=>shortKind[type]??label(type);
const count=(type:string,n:number)=>{const words=kindWords[type];return `${n} ${words?words[n===1?0:1]:label(type).toLowerCase()}`;};
const firstName=(name:string)=>name.split(/\s+/)[0]??name;

/** The contact each signal came with, where its timeline line names one. */
export function signalContacts(opportunity:OpportunityDetail){
 const names=new Map(opportunity.contacts.map(contact=>[contact.id,contact.name??contact.email??null]));
 const result=new Map<string,string>();
 for(const entry of opportunity.timeline){const payload=(entry.payload??{}) as Record<string,unknown>;const signal=typeof payload.signalId==='string'?payload.signalId:entry.id,contact=typeof payload.contactId==='string'?names.get(payload.contactId):null;if(contact)result.set(signal,contact);}
 return result;
}

/** Both record cards cite the same subject and occurred time, including beside a saved recommendation. */
export function nextActionCitation(opportunity:OpportunityDetail,presentation:WorkspacePresentation,contacts:Map<string,string>){
 const signal=opportunity.signals.find(item=>item.id===opportunity.nextActionSignalId);
 const subject=signal&&(signal.subject||`${signalKind(signal.type)} · from ${sourceLabel(signal.source)}`);
 const explanation=opportunity.recommendation?.explanation;
 const citeReply=opportunity.queueState==='now'&&opportunity.queueReason==='Customer reply';
 const when=signal&&(!explanation||citeReply)
  ? [explanation?subject:null,formatDateTime(signal.occurredAt,presentation),contacts.get(signal.id)].filter(Boolean).join(' · ')
  : null;
 return {line:explanation??subject,when};
}

/** The first card of a deal: why it is in NOW, the evidence for the next action (or the recommendation's own words),
 * Write follow-up, Draft with AI, Mark done and Skip, and a fold saying why it is first. */
export function NextAction({opportunity,presentation,aiConfigured,reload,composing,onCompose,deal,readOnly=false}:{opportunity:OpportunityDetail;presentation:WorkspacePresentation;aiConfigured:boolean;reload:()=>void;composing:boolean;onCompose:()=>void;deal?:ReactNode;readOnly?:boolean}){
 const rec=opportunity.recommendation,contacts=signalContacts(opportunity);
 const citation=nextActionCitation(opportunity,presentation,contacts);
 const reasonChip=opportunity.lifecycle==='open'&&opportunity.queueState==='now'&&opportunity.queueReason?opportunity.queueReason:null;
 // The Why NOW chip already says the queue reason, so the line never repeats it.
 const line=citation.line??(reasonChip?null:opportunity.queueReason)??'Review the customer evidence and choose your next step.';
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function finish(outcome:'completed'|'skipped'){if(!rec)return;setBusy(true);setError('');try{await workbenchRequest(`/recommendations/${rec.id}/complete`,{outcome,note:''});reload();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="operator-surface r-next" aria-labelledby={`next-${opportunity.id}`} data-testid="next-action">
  <h2 id={`next-${opportunity.id}`} className="sr-only">Next action</h2>
  {opportunity.evaluation?.failureAt?<div role="alert" data-testid="evaluation-failure"><p>Priorities could not be refreshed at {formatDateTime(opportunity.evaluation.failureAt,presentation)}. The score and evidence shown are from the last successful evaluation and may be out of date.</p>{!readOnly&&<RecommendationRefresh opportunityId={opportunity.id} reload={reload}/>}</div>:null}
  {deal}
  {reasonChip?<div className="r-why"><span className="r-why-label">Why NOW</span><span className="r-chip">{reasonChip}</span></div>:null}
  <p className="r-next-line">{line}</p>
  {citation.when?<p className="r-next-when">{citation.when}</p>:null}
  {!readOnly&&<div className="r-next-actions">
   <button type="button" className="orbit-button orbit-button--primary" aria-expanded={composing} onClick={onCompose}>Write follow-up</button>
   {aiConfigured?<Link className="orbit-button orbit-button--secondary" to="/app/assistance/$id" params={{id:opportunity.id}}>Draft with AI</Link>:null}
   {rec?<span className="r-quiet-actions"><button type="button" className="operator-text-button" disabled={busy} onClick={()=>void finish('completed')}>Mark done</button><button type="button" className="operator-text-button" disabled={busy} onClick={()=>void finish('skipped')}>Skip</button></span>:null}
  </div>}
  {error?<p className="r-fail" role="alert">{error}</p>:null}
  <WhyFirst key={opportunity.id} opportunity={opportunity} presentation={presentation} contacts={contacts} readOnly={readOnly}/>
 </section>;
}

/** "Why this is first": the contributing signals with their points, then the other signals with none. */
function WhyFirst({opportunity,presentation,contacts,readOnly}:{readOnly:boolean;opportunity:OpportunityDetail;presentation:WorkspacePresentation;contacts:Map<string,string>}){
 const [openSignalId,setOpenSignalId]=useState<string|null>(null);
 const contributions=opportunity.evaluation?.contributions??[],counted=new Set(contributions.map(item=>item.signalId)),signals=new Map(opportunity.signals.map(signal=>[signal.id,signal]));
 const used=new Set(opportunity.recommendation?.evidenceSignalIds??[]),other=opportunity.signals.filter(signal=>!counted.has(signal.id));
 const types=new Map<string,number>();for(const item of contributions)types.set(item.signalType,(types.get(item.signalType)??0)+1);
 const people=new Set(contributions.map(item=>contacts.get(item.signalId)).filter(Boolean) as string[]),from=people.size===1?` from ${firstName([...people][0]!)}`:'';
 const reasons=[...types].map(([type,n])=>count(type,n)).join(', ');
 const summary=contributions.length?`Why this is first: ${reasons}${from} · score ${opportunity.evaluation?.score??opportunity.score}`:`Why this is first: score ${opportunity.evaluation?.score??opportunity.score}`;
 const subject=(id:string,type:string,source:string)=>signals.get(id)?.subject||`${signalKind(type)} · from ${sourceLabel(source)}`;
 return <details className="r-fold" data-testid="contributing-evidence"><summary>{summary}</summary>
  {contributions.length?<ul className="r-why-list">{contributions.map(item=>{
   const expanded=openSignalId===item.signalId,evidenceId=`score-evidence-${opportunity.id}-${item.signalId}`;
   return <li key={item.signalId}>
    <span className="r-why-what">
     <button type="button" className="operator-text-button r-why-evidence-toggle" aria-expanded={expanded} aria-controls={expanded?evidenceId:undefined} aria-describedby={`${evidenceId}-meta ${evidenceId}-time`} onClick={()=>setOpenSignalId(expanded?null:item.signalId)}>{subject(item.signalId,item.signalType,item.source)}</button>
     <span className="r-why-meta" id={`${evidenceId}-meta`}><span>{label(item.signalType)}</span> · {sourceLabel(item.source)} · {label(item.confidence).toLowerCase()}{used.has(item.signalId)?' · Used for this recommendation':''}</span>
    </span>
    <time className="r-muted" dateTime={item.occurredAt} id={`${evidenceId}-time`}>{formatDateTime(item.occurredAt,presentation)}</time>
    <b>{item.contribution>0?'+':''}{item.contribution}</b>
    {expanded?<SignalEvidence key={evidenceId} id={evidenceId} opportunityId={opportunity.id} signalId={item.signalId} presentation={presentation}/>:null}
   </li>;
  })}</ul>:<p className="r-muted">No signals contribute to the current score.</p>}
  {other.length?<><h3>Other signals</h3><ul className="r-why-list">{other.map(signal=><li key={signal.id}><span className="r-why-what"><span>{subject(signal.id,signal.type,signal.source)}</span><span className="r-why-meta"><span>{label(signal.type)}</span> · {sourceLabel(signal.source)} · {label(signal.confidence).toLowerCase()}</span></span><span className="r-muted">{formatDateTime(signal.occurredAt,presentation)}</span><span className="r-none">No points</span></li>)}</ul></>:null}
  {!opportunity.signals.length?<p className="r-muted">No customer signals yet. {!readOnly&&<a href="/app/settings/capture">Connect a source</a>}</p>:null}
 </details>;
}

function SignalEvidence({id,opportunityId,signalId,presentation}:{id:string;opportunityId:string;signalId:string;presentation:WorkspacePresentation}){
 const load=useCallback(()=>operatorApi.readOpportunitySignal(opportunityId,signalId),[opportunityId,signalId]);
 const {data,error,loading,reload}=useOperatorResource(id,load);
 const signal=data?.signal;
 return <section className="r-why-evidence" id={id} aria-labelledby={`${id}-title`}>
  <h3 id={`${id}-title`}>Saved signal evidence</h3>
  {loading?<p role="status">Loading saved evidence…</p>:null}
  {error?<div role="alert"><p>{error.message}</p><button type="button" className="operator-text-button" onClick={reload}>Retry</button></div>:null}
  {signal?<dl>
   <dt>Signal ID</dt><dd>{signal.id}</dd>
   <dt>Source</dt><dd>{sourceLabel(signal.source)}</dd>
   <dt>Occurred</dt><dd><time dateTime={signal.occurredAt}>{formatDateTime(signal.occurredAt,presentation)}</time></dd>
   <dt>Confidence</dt><dd>{label(signal.confidence)}</dd>
   <dt>Linking basis</dt><dd>{label(signal.linkingBasis)}</dd>
  </dl>:null}
 </section>;
}
