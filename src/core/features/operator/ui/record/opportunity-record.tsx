import {QuotesPanel} from './quotes-panel';
import {ObligationPanel} from './obligation-panel';
import {useAppAccess} from '../../../access/app-access';
import {ReadOnlyRecord} from './read-only-record';
import {useCallback,useMemo,useState,type FormEvent} from 'react';
import {Link,useParams} from '@tanstack/react-router';
import type {OpportunityContext} from '../../../relationships/contracts';
import {SavedLabel} from '../autosave/saved-label';
import {useAutosave,type Values} from '../autosave/use-autosave';
import {EvidenceActions} from '../evidence-actions';
import {operatorApi} from '../operator-api';
import {OperatorShell,OperatorState} from '../operator-shell';
import {recordsRequest} from '../records-api';
import {readOnboarding} from '../setup-line';
import {readOperatorResource,useOperatorResource} from '../use-operator-resource';
import {workbenchRequest} from '../workbench-api';
import {WorkflowRecordApprovals} from '../workflows-record-approvals';
import {FollowUpResults,type Outcomes} from '../follow-up-outcomes';
import {DealActivity,type DealMessages,type HandoffEntry} from './deal-activity';
import {DealContext} from './deal-context';
import {DealFiles} from './deal-files';
import {DealOutcome} from './deal-outcome';
import {DealValues} from './deal-details';
import {DetailsPanel} from './details-panel';
import {NextAction} from './next-action';
import {DealPeople} from './people';
import {dealContextValues,patchRecord,readContext,readRecord,recordValues,saveDealContext,type DealContextValues} from './record-api';
import {RecordFoot} from './record-foot';
import {RecordFrame,RecordTitle} from './record-page';
import {useRefresh} from './use-refresh';
import {RecordedDetails} from './recorded-details';
import {useFieldDefinitions} from './custom-values';

/** An opportunity at /app/opportunities/<id>: one page, its next action first, its details beside the work, every
 * value saving as it changes. Its reads go out together; the secondary ones (mail, hand-offs, setup) never block it. */
type InitialQueueAction={title:string;eligible:boolean}|null;
export function OpportunityRecordPage({initialQueueAction}:{initialQueueAction:InitialQueueAction}){
 const {full}=useAppAccess();
 const {id}=useParams({from:'/app/opportunities/$id'});
 return full?<EditableOpportunityRecordPage key={id} id={id} initialQueueAction={initialQueueAction}/>:<ReadOnlyRecord kind="opportunity"/>;
}
function EditableOpportunityRecordPage({id,initialQueueAction}:{id:string;initialQueueAction:InitialQueueAction}){
 const load=useCallback(async()=>{
  const [detail,settings,{opportunity},{drafts},context,configuration,messages,handoffs]=await readOperatorResource([
   readRecord<{record:Values;company:{id:string;name:string}|null;contacts:Values[]}>('opportunity',id),recordsRequest<any>('settings'),operatorApi.readOpportunity(id),operatorApi.listOpportunityDrafts(id),readContext<OpportunityContext>('opportunity',id),
   readOnboarding().catch(()=>null),workbenchRequest<DealMessages&{outcomes:Outcomes}>(`/opportunities/${id}/messages`).catch(()=>null),
   fetch(`/delegation/handoffs/${id}`,{credentials:'same-origin'}).then(response=>response.ok?response.json() as Promise<{tasks:HandoffEntry[]}>:{tasks:[]}).catch(()=>({tasks:[] as HandoffEntry[]})),
  ]);
  return {detail,settings,opportunity,drafts,context,configuration,messages,handoffs:handoffs.tasks};
 },[id]);
 const resource=useOperatorResource(`opportunity:${id}`,load),data=resource.data,reload=resource.reload;
 const definitions=useFieldDefinitions('opportunity');
 const recordCopy=useMemo(()=>data?recordValues(data.detail.record):null,[data?.detail]);
 const contextCopy=useMemo(()=>data?dealContextValues(data.context):null,[data?.context]);
 const record=useAutosave<Values>({key:`opportunity.${id}`,copy:recordCopy,version:copy=>copy.updated_at,
  send:(changes,base,copy,init)=>patchRecord('opportunity',id,changes,base,init,copy),
  reread:async()=>recordValues((await readRecord<{record:Values}>('opportunity',id)).record),onSaved:reload});
 const context=useAutosave<DealContextValues>({key:`deal-context.${id}`,copy:contextCopy,
  send:(changes,_base,copy,init)=>saveDealContext(id,changes,copy,init),
  reread:async()=>dealContextValues(await readContext<OpportunityContext>('opportunity',id)),onSaved:reload});
 const [composing,setComposing]=useState(false);
 const [filesRevision,setFilesRevision]=useState(0);
 const [cleanupQueuedFor,setCleanupQueuedFor]=useState<string>();
 const refreshFiles=()=>setFilesRevision(revision=>revision+1);
 const filesDeleted=(fileCleanupPending?:boolean)=>{
  setCleanupQueuedFor(fileCleanupPending?id:undefined);
  refreshFiles();
  reload();
 };
 useRefresh(reload);
 const open=data?.opportunity.lifecycle==='open';
 const eligible=data?open&&data.opportunity.queueState!=='now':initialQueueAction?.eligible&&!resource.error;
 const next=<>
  {data&&open?<NextAction opportunity={data.opportunity} presentation={data.settings.workspace} aiConfigured={Boolean(data.configuration?.aiConfigured)} reload={reload} composing={composing} onCompose={()=>setComposing(!composing)}/>:null}
  {eligible?<PutInNow id={id} reload={reload}/>:null}
  {data&&open&&composing?<div className="r-composer"><EvidenceActions opportunity={data.opportunity} reload={reload} mode="draft"/></div>:null}
 </>;
 if(!data)return <OperatorShell title={initialQueueAction?.title??'Opportunity'}><RecordFrame next={next} details={null} activity={resource.error?<OperatorState kind="error">{resource.error.message}</OperatorState>:<OperatorState>Loading opportunity…</OperatorState>}/></OperatorShell>;
 const {detail,settings,opportunity,drafts,messages,handoffs}=data,workspace=settings.workspace,name=String(record.value('title')??opportunity.title);
 const closed=opportunity.lifecycle!=='open';
 const titles=new Map(opportunity.contacts.map(contact=>[contact.id,contact.jobTitle]));
 const scheduled=messages?.messages.filter(message=>message.state==='scheduled').length??0;
 const company=detail.company?<Link className="r-eyebrow-link" to="/app/companies/$id" params={{id:detail.company.id}}>{detail.company.name}</Link>:<span>No company</span>;
 return <OperatorShell title={name} eyebrow={<span className="r-eyebrow">{company}<SavedLabel show={record.saved('title')}/></span>} heading={<><RecordTitle form={record} field="title" label="Opportunity title" required="An opportunity needs a title."/>{closed?<DealOutcome record={detail.record}/>:null}</>}>
  <RecordFrame
   waiting={<WorkflowRecordApprovals kind="opportunity" id={id} workspace={workspace} onChanged={reload}/>}
   next={next}
   activity={<DealActivity opportunity={opportunity} drafts={drafts} messages={messages} handoffs={handoffs} reload={reload} onFilesChanged={refreshFiles} onFilesDeleted={filesDeleted}/>}
   folds={<><QuotesPanel key={id} opportunityId={id}/><DealFiles key={id} dealId={id} revision={filesRevision} onUploaded={refreshFiles} onDeleted={filesDeleted} cleanupQueued={cleanupQueuedFor===id}/><ObligationPanel opportunityId={id} presentation={workspace}/><FollowUpResults outcomes={messages?.outcomes} presentation={workspace}/><RecordedDetails opportunity={opportunity} presentation={workspace} reload={reload}/></>}
   details={<DetailsPanel>
    <DealValues id={id} record={record} settings={settings} scheduled={scheduled} definitions={definitions} context={context} onChanged={reload}/>
    <DealPeople dealId={id} form={context} titles={titles} closed={closed}/>
    <DealContext form={context}/>
    <RecordFoot kind="opportunity" id={id} name={name} record={detail.record} deleteSentence={`Delete ${name}? Its messages and timeline go with it.`} onChanged={reload}/>
   </DetailsPanel>}
  />
 </OperatorShell>;
}

function PutInNow({id,reload}:{id:string;reload:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const path=`records/opportunity/${id}/put-in-now`;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  const reason=new FormData(event.currentTarget).get('reason');
  setBusy(true);setError('');
  try{await recordsRequest(path,'POST',{reason});reload();}
  catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <div className="operator-surface r-next"><details className="r-fold">
  <summary>Put in NOW</summary>
  <form className="r-fold-body r-confirm" method="post" action={`/api/v1/${path}`} onSubmit={submit}>
   <label>Reason<input name="reason" required maxLength={2000}/></label>
   <button className="orbit-button orbit-button--secondary" type="submit" disabled={busy}>Put deal in NOW</button>
   {error?<p className="r-fail" role="alert">{error}</p>:null}
  </form>
 </details></div>;
}
