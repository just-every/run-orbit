import {useState,type FormEvent,type ReactNode} from 'react';
import {AuditValue} from '../audit-value';
import {EntryPrivacy} from '../entry-privacy';
import {DeleteTimelineEntry} from '../delete-timeline-entry';
import {mailEvidenceTitle} from '../mail-evidence';
import {formatDateTime,label,sourceLabel} from '../formatters';
import type {RecordKind} from '../records-api';
import {workbenchRequest} from '../workbench-api';
import {Opens,type ActivityEntry} from './activity';
import {EntryEditor} from './entry-editor';
import {signalKind} from './next-action';

/** A timeline line as both record reads give it. */
export interface TimelineLine{id:string;kind:string;occurredAt:string;recordedAt:string;actorType:string;actorName:string|null;sourceName:string;signalType?:string|null;payload:Record<string,unknown>}

const words:Record<string,string>={'lead.created':'Lead','lead.note':'Lead note','lead.call':'Lead call','lead.meeting':'Lead meeting','lead.qualified':'Lead','lead.converted':'Lead','action.completed':'Done','manual.note':'Note','manual.call':'Call','manual.meeting':'Meeting','stage.changed':'Moved','owner.changed':'Changed','record.updated':'Changed','record.created':'Created','lifecycle.changed':'Closed','message.accepted':'Sent','provider.delivered':'Delivered','provider.bounce':'Bounce','provider.open':'Opened','provider.click':'Clicked'};
const text=(value:unknown)=>typeof value==='string'?value:'';
const firstLine=(value:string)=>value.split('\n')[0]??'';
const restLines=(value:string)=>value.split('\n').slice(1).join('\n');
const quote=(value:string)=>value.length>160?`“${value.slice(0,157).trimEnd()}…”`:`“${value}”`;
const taskEvents:Record<string,string>={'task.created':'Created','task.completed':'Completed','task.cancelled':'Cancelled','task.reassigned':'Reassigned','task.rescheduled':'Rescheduled','task.updated':'Updated'};

/** The kind word, title and quiet line for one timeline entry, in the owner's words; evaluations stay in Recorded details.
 * contactNames names the record's people by id and by lowercased email. */
export function timelineEntry({line,kind,recordId,contactNames,reload,onChanged,onDeleted,extraTools}:{line:TimelineLine;kind:RecordKind;recordId:string;contactNames:Map<string,string>;reload:()=>void;onChanged?:()=>void;onDeleted?:(fileCleanupPending?:boolean)=>void;extraTools?:ReactNode}):ActivityEntry|null{
 if(line.kind==='opportunity.evaluated'||line.kind==='draft.created')return null;
 const payload=line.payload,type=line.signalType??text(payload.type)??'',by=line.actorType==='operator'&&line.actorName?`Recorded by ${line.actorName}`:`From ${sourceLabel(line.actorName??line.sourceName)}`;
 let kindWord=words[line.kind]??(line.kind.includes('.')&&/^(email|meeting|form|page|content)\./.test(line.kind)?signalKind(line.kind):label(line.kind));
 let title:ReactNode=text(payload.subject)||firstLine(text(payload.text))||mailEvidenceTitle(line.kind,type||undefined),rest:ReactNode=null,tools:ReactNode=null;
 if(line.kind.startsWith('task.')){
  const next=line.kind==='task.created'&&(Number(payload.occurrence)>0||payload.reason==='Next recurring occurrence');
  kindWord='Task';title=text(payload.title)||'Untitled task';
  rest=[next?'Next occurrence created':taskEvents[line.kind]||'Updated',line.kind==='task.created'&&text(payload.dueAt)?`Due ${formatDateTime(text(payload.dueAt))}`:'',by].filter(Boolean).join(' · ');
 }
 else if(line.kind==='signal.recorded'){
  kindWord=signalKind(type||'email.replied');rest=by;
  if(type==='email.replied'&&typeof payload.sender==='string'&&Array.isArray(payload.quote))
   tools=<ReplyToCapture path={`/records/${kind}/${recordId}/entries/${line.id}/reply`}/>;
 }
 else if(/^(email|meeting|form|page|content)\./.test(line.kind)){rest=text(payload.body)?quote(text(payload.body)):by;}
 else if(line.kind==='message.accepted'){const recipient=text(payload.recipient);rest=`To ${contactNames.get(recipient.toLowerCase())??(recipient||'the recipient')} · accepted by the mail provider`;}
 else if(line.kind==='action.completed'){const skipped=text(payload.outcome)==='skipped';kindWord=skipped?'Skipped':'Done';title=skipped?'Skipped the next action':'Marked the next action done';rest=text(payload.note)||by;}
 else if(line.kind==='owner.changed'){const before=text(payload.previousOwnerName),after=text(payload.currentOwnerName);title=before||after?`Owner: ${before||'Unassigned'} → ${after||'Unassigned'}`:'Owner changed';rest=text(payload.rule)||by;}
 else if(line.kind==='stage.changed'){const crossing=payload.previousPipelineId&&payload.currentPipelineId&&payload.previousPipelineId!==payload.currentPipelineId;title=`${crossing?text(payload.previousPipelineName)+' / ':''}${text(payload.previousStageName)||'A stage'} → ${crossing?text(payload.currentPipelineName)+' / ':''}${text(payload.currentStageName)||'a stage'}`;rest=by;}
 else if(line.kind==='queue.now'&&line.actorType==='operator'){kindWord='NOW';title='Put in NOW';rest=[text(payload.reason),by].filter(Boolean).join(' · ');}
 else if(line.kind==='lifecycle.changed'){const state=text(payload.state);kindWord=state==='won'?'Won':state==='lost'?'Lost':'Reopened';title=state==='open'?'Reopened':`Closed as ${state}`;rest=text(payload.reason)||by;}
 else if(line.kind==='file.deleted'){
  kindWord=payload.scope==='version'?'File version deleted':'File deleted';
  title=text(payload.name);
  rest=[payload.scope==='call'?'Logged call deleted':'',by].filter(Boolean).join(' · ');
 }
 else if(line.kind==='record.updated'||line.kind==='record.created'||line.kind.startsWith('relationship.')){title=firstLine(text(payload.text))||label(line.kind);rest=[restLines(text(payload.text)),line.actorName?`By ${line.actorName}`:''].filter(Boolean).join('\n');kindWord=words[line.kind]??'Changed';}
 else if(line.kind.startsWith('lead.')){
  rest=[restLines(text(payload.text)),text(payload.source),payload.contactability==='do_not_contact'?'Do not contact':'',by].filter(Boolean).join(' · ');
 }
 else if(line.kind.startsWith('manual.')){
  const minutes=Number(payload.durationMinutes??0),people=(Array.isArray(payload.contactIds)?payload.contactIds:[]).map(id=>contactNames.get(String(id))).filter(Boolean);
  rest=[restLines(text(payload.text)),[minutes?`${minutes} minutes`:'',people.length?`with ${people.join(', ')}`:''].filter(Boolean).join(' · ')].filter(Boolean).join('\n')||null;
  const editable=!['twilio','calendar-writeback','calendar writeback'].includes(line.sourceName.toLowerCase());
  tools=<><EntryPrivacy source="entry" id={line.id}/>{editable?<><Opens summary="Edit entry">{()=><EntryEditor kind={kind} recordId={recordId} entry={{id:line.id,kind:line.kind,occurredAt:line.occurredAt,text:text(payload.text),durationMinutes:minutes,contactIds:Array.isArray(payload.contactIds)?payload.contactIds.map(String):[]}} onSaved={()=>onChanged?.()}/>}</Opens><DeleteTimelineEntry kind={kind} recordId={recordId} entryId={line.id} onDeleted={onDeleted??reload} call={kind==='opportunity'&&line.kind==='manual.call'}/>{extraTools}</>:null}</>;
 }
 else rest=text(payload.note)||by;
 // A subject that is just the event label needs one label, not a second headline.
 const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
 if(typeof title==='string'&&(same(title,kindWord)||same(title,mailEvidenceTitle(line.kind,type||undefined)))){kindWord=title;title=null;}
 return {key:`timeline-${line.id}`,anchor:`entry-${line.id}`,kind:kindWord,title,line:rest,at:line.occurredAt,tools,
  details:<><p className="r-muted">Occurred {formatDateTime(line.occurredAt)} · recorded {formatDateTime(line.recordedAt)} · {line.actorName??label(line.actorType)} · {sourceLabel(line.sourceName)}</p><AuditValue value={payload}/></>};
}

function ReplyToCapture({path}:{path:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function reply(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  setBusy(true);setError('');
  try{
   const draft=await workbenchRequest<{id:string}>(path,{});
   window.location.assign(`/app/drafts/${draft.id}`);
  }catch(error){setError((error as Error).message);setBusy(false);}
 }
 return <form method="post" action={`/api/v1/workbench${path}`} onSubmit={reply}>
  <button type="submit" className="operator-text-button" disabled={busy}>{busy?'Opening draft…':'Reply'}</button>
  {error&&<p role="alert">{error}</p>}
 </form>;
}
