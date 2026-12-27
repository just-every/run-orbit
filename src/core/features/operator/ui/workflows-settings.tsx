import {useCallback,useEffect,useState} from 'react';
import {recordsRequest} from './records-api';
import {WorkflowsEditor} from './workflows-editor';
import {WorkflowsApprovals,WorkflowsRuns} from './workflows-activity';
import {WorkflowFieldPolicies} from './workflows-field-policies';
import {WorkflowsVersionUndo} from './workflows-version-undo';
import {Workflow,WorkflowData,WorkflowMetadata,workflowLabel,workflowRequest,workflowTime} from './workflows-types';
import './workflows.css';

export function WorkflowsSettings() {
 const [manage,setManage]=useState<boolean>(),[ownApprovals,setOwnApprovals]=useState<WorkflowData['approvals']>(),[data,setData]=useState<WorkflowData>(),[metadata,setMetadata]=useState<WorkflowMetadata>({operators:[],stages:[],pipelines:[]}),[selected,setSelected]=useState(''),[newKey,setNewKey]=useState(0),[tab,setTab]=useState('workflows'),[error,setError]=useState(''),[metadataError,setMetadataError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  const access=await workflowRequest<{manage:boolean}>('/access');
  setManage(access.manage);
  if(!access.manage){
   setData(undefined);setMetadataError('');
   const next=await workflowRequest<Pick<WorkflowData,'approvals'>>('/approvals');
   setOwnApprovals(next.approvals);return next;
  }
  const [workflows,settings]=await Promise.allSettled([workflowRequest<WorkflowData>(),recordsRequest<WorkflowMetadata>('settings')]);
  if(settings.status==='fulfilled'){setMetadata(settings.value);setMetadataError('');}else setMetadataError((settings.reason as Error).message);
  if(workflows.status==='rejected')throw workflows.reason;
  const next=workflows.value;setData(next);setSelected(current=>current||(!next.workflows.length?'new':''));return next;
 },[]);
 useEffect(()=>{let active=true;setBusy(true);void load().catch(caught=>{if(active)setError((caught as Error).message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[load]);
 const onSaved=useCallback((workflow:Workflow)=>{setData(previous=>previous?{...previous,workflows:previous.workflows.some(item=>item.id===workflow.id)?previous.workflows.map(item=>item.id===workflow.id?{...item,...workflow}:item):[workflow,...previous.workflows]}:previous);},[]);
 async function run(path:string,body:object={}){setBusy(true);setError('');setNotice('');try{const result=await workflowRequest<Record<string,unknown>>(path,body);await load();setNotice(result.message?String(result.message):manage?'Done. Execution history reflects the result.':'Done. Your approvals are up to date.');}catch(caught){setError((caught as Error).message);}finally{setBusy(false);}}
 async function refresh(){setBusy(true);setError('');try{await load();}catch(caught){setError((caught as Error).message);}finally{setBusy(false);}}
 const workflow=data?.workflows.find(item=>item.id===selected);
 const withdrawn=data?.withdrawnVersions?.find(item=>item.workflowId===selected&&item.version===workflow?.version);
 const loaded=manage===true?!!data:manage===false?ownApprovals!==undefined:false;
 return <section className="operator-surface workflows-settings" aria-labelledby="workflows-title"><div className="workflows-heading"><div><h2 id="workflows-title">{manage===false?'Workflow approvals':'Workflows'}</h2><p>{manage===false?'Review workflow changes assigned to you.':'Sales events that start repeatable actions, previewed before each version goes live.'}</p></div><button type="button" disabled={busy} onClick={()=>void refresh()}>{manage===false?'Refresh approvals':'Refresh workflows'}</button></div>
  {manage===true&&<div className="workflows-tabs" role="group" aria-label="Workflow views">{[['workflows','Workflows'],['runs','Execution history'],['approvals',`Approvals${data?.approvals.filter(item=>item.status==='pending').length?` (${data.approvals.filter(item=>item.status==='pending').length})`:''}`]].map(([value,label])=><button type="button" aria-pressed={tab===value} key={value} onClick={()=>setTab(value)}>{label}</button>)}</div>}
  {error&&<p className="operator-state operator-state--error" role="alert">{error}</p>}{notice&&<p className="operator-state" role="status">{notice}</p>}
  {!loaded&&!error&&<p role="status">{manage===false?'Loading approvals…':'Loading workflows…'}</p>}
  {manage===false&&ownApprovals&&<WorkflowsApprovals approvals={ownApprovals} busy={busy} onRun={run}/>}
  {manage===true&&data&&<div className="workflows-stack" hidden={tab!=='workflows'}>
   {data.withdrawnVersions?.length>0&&<details className="workflows-card">
    <summary>Versions withdrawn because a contact is unavailable ({data.withdrawnVersions.length})</summary>
    <p>These versions can’t run or accept approvals. Select a workflow to check which version is active. Review Execution history before recreating work.</p>
    <ul>{data.withdrawnVersions.map(item=><li key={item.workflowId+':'+item.version}><button type="button" disabled={busy} onClick={()=>setSelected(item.workflowId)}>{item.name} · v{item.version}</button></li>)}</ul>
   </details>}
   {data.delegations.length>0&&<section className="workflows-stack" aria-label="Agent activations">
    <h3>Agent activations</h3>
    <p>Match the workflow ID, version and preview with the manager’s request. Pausing stops outstanding work only on that version. Other versions can still edit. Check Execution history for earlier changes.</p>
    {data.delegations.map(item=><div className="workflows-card" key={item.workflowId+':'+item.version} style={{overflowWrap:'anywhere'}}>
     <strong>{item.name} · v{item.version} · {workflowLabel(item.status)}</strong>
     <p>Agent {item.agentId??'unavailable'} · Sponsor {item.sponsorId} · Activated {item.activatedAt}</p>
     <p>Workflow {item.workflowId} · Preview {item.previewId}</p>
     {item.status!=='paused'&&<button type="button" disabled={busy} onClick={()=>void run(
      `/${encodeURIComponent(item.workflowId)}/pause-delegation`,{version:item.version,previewId:item.previewId}
     )}>Pause agent version {item.version}</button>}
    </div>)}
   </section>}
   <div className="workflows-heading"><label>Choose workflow<select value={selected} onChange={event=>{setSelected(event.target.value);setNotice('');}}><option value="">Choose a workflow</option>{data.workflows.map(item=><option value={item.id} key={item.id}>{item.name} · v{item.version} · {workflowLabel(item.status)}{item.needsReactivation?' · Needs reactivation':''}</option>)}<option value="new">New workflow</option></select></label><button type="button" onClick={()=>{setSelected('new');setNewKey(key=>key+1);}}>New workflow</button></div>
   {metadataError&&<p className="operator-state operator-state--error" role="alert">Could not load operator and pipeline choices: {metadataError}</p>}
   {workflow?.needsReactivation&&<p className="operator-state">This workflow needs reactivation. Check its actions and current permissions, then preview it again.</p>}
   {workflow&&(workflow.activeVersion||workflow.status==='active')&&!data.delegations.some(item=>item.workflowId===workflow.id&&item.status==='active')&&<div className="workflows-buttons"><span className="workflows-meta">Version {workflow.activeVersion??workflow.version} is active{workflow.activatedAt?` · Activated ${workflowTime(workflow.activatedAt)}`:''}</span><button type="button" disabled={busy} onClick={()=>void run(`/${encodeURIComponent(workflow.id)}/pause`)}>Pause active version</button></div>}
   {withdrawn&&<p role="status">A contact in this version was merged or erased. Choose New workflow, check the conditions and preview who qualifies before activation.</p>}
   {(selected==='new'||workflow&&!withdrawn)&&<WorkflowsEditor key={selected==='new'?`new-${newKey}`:`editor-${selected}`} initial={workflow} metadata={metadata} onSaved={onSaved} onAction={async()=>{await load();}}/>}
   {workflow&&<WorkflowsVersionUndo key={`undo-${workflow.id}`} workflow={workflow} onChanged={load}/>}
   <WorkflowFieldPolicies/>
  </div>}
  {manage===true&&data&&tab==='runs'&&<WorkflowsRuns runs={data.runs} busy={busy} onRun={run}/>}{manage===true&&data&&tab==='approvals'&&<WorkflowsApprovals approvals={data.approvals} busy={busy} onRun={run}/>}
 </section>;
}
