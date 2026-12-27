import {useMemo,useState,type ChangeEvent} from 'react';
import {Link} from '@tanstack/react-router';
import {OperatorState} from './operator-shell';
import {workbenchRequest,WorkbenchRequestError} from './workbench-api';
import {readPeopleList} from './people-list';
import {recordsRequest} from './records-api';

type Stage={id:string;name:string;pipelineName?:string};
type Owner={id:string;display_name:string};
type Outcome={line:number;name:string;email:string;id?:string;stopped?:boolean;existing?:string;error?:string};

/** Add several people at once: paste or upload a plain list (name and email), pick the stage, and each person becomes a
 * contact with their own deal, exactly as the one-person form makes them (no ID column, nobody marked do-not-contact
 * unless they asked to stop before, and then the result names them). People already in Orbit are named with a link and
 * left as they are. */
export function AddPeopleList({stages,owners}:{stages:Stage[];owners:Owner[]}){
 const [text,setText]=useState(''),[stageId,setStageId]=useState(''),[ownerId,setOwnerId]=useState('');
 const [busy,setBusy]=useState(false),[done,setDone]=useState<Outcome[]>([]),[fileError,setFileError]=useState('');
 const list=useMemo(()=>readPeopleList(text),[text]);
 const stage=stageId||stages[0]?.id||'';
 async function choose(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];setFileError('');if(!file)return;
  if(file.size>1_000_000){setFileError('That file is over 1 MB. Leave it out. Do not retry with a smaller list.');return;}
  setText(await file.text());
 }
 async function add(){
  setBusy(true);setDone([]);const outcomes:Outcome[]=[];
  for(const person of list.people){
   try{
    const {id}=await workbenchRequest<{id:string}>('/opportunities',{title:person.name,ownerId:ownerId||null,stageId:stage,valueCents:0,contactIds:[],contactName:person.name,email:person.email});
    // An address that unsubscribed or was erased before stays stopped; read it back so the result says so.
    const deal=await recordsRequest<{contacts:{contactability?:string}[]}>(`records/opportunity/${id}`).catch(()=>null);
    outcomes.push({...person,id,stopped:deal?.contacts.some(contact=>contact.contactability==='do_not_contact')??false});
   }
   catch(reason){const error=reason as WorkbenchRequestError;outcomes.push({...person,...(error.status===409&&error.recordId?{existing:error.recordId}:{error:error.message})});}
   setDone([...outcomes]);
  }
  setBusy(false);
  if(outcomes.every(item=>item.id))setText('');
 }
 const added=done.filter(item=>item.id).length,stopped=done.filter(item=>item.stopped),existing=done.filter(item=>item.existing),failed=done.filter(item=>item.error);
 return <div className="workbench-create workbench-create--entry">
  <div className="workbench-create__fields">
   <section className="operator-surface workbench-form">
    <h2>People</h2>
    <p><strong>Do not paste, upload or preview a customer, lead or unsubscribe list.</strong> Skip corrections and rehearsals with customer data. Keep sending off and preserve every stop. <a href="/moving-guide.html">Check earlier moves</a></p>
    <label>List of people<textarea rows={10} disabled={busy} value={text} placeholder="Leave this list empty" onChange={event=>{setText(event.target.value);setDone([]);}}/></label>
    <label>CSV or text file (leave empty)<input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" disabled={busy} onChange={event=>void choose(event)}/></label>
    {fileError?<OperatorState kind="error">{fileError}</OperatorState>:null}
   </section>
   <section className="operator-surface workbench-form">
    <h2>Pipeline</h2>
    <label>Pipeline stage<select disabled={busy} value={stage} onChange={event=>setStageId(event.target.value)}>{stages.map(item=><option key={item.id} value={item.id}>{item.pipelineName?`${item.pipelineName} / `:''}{item.name}</option>)}</select></label>
    <label>Owner<select aria-label="Owner" disabled={busy} value={ownerId} onChange={event=>setOwnerId(event.target.value)}><option value="">Unassigned</option>{owners.map(owner=><option key={owner.id} value={owner.id}>{owner.display_name}</option>)}</select></label>
   </section>
   {text.trim()&&!done.length?<section className="operator-surface workbench-form" aria-label="Ready to add">
    <p><strong>Do not add these people.</strong> A new record can bring back an erased person.</p>
    <h2>{list.people.length} {list.people.length===1?'person':'people'} ready</h2>
    {list.people.length?<ul className="people-list">{list.people.slice(0,200).map(person=><li key={person.email}>{person.name} · {person.email}{person.nameFromEmail?' (name taken from the address)':''}</li>)}</ul>:null}
    {list.people.length>200?<p>and {list.people.length-200} more.</p>:null}
    {list.problems.length?<><h3>{list.problems.length} {list.problems.length===1?'line is':'lines are'} left out</h3><ul className="people-list">{list.problems.map(problem=><li key={problem.line}>Line {problem.line}: {problem.reason} <span className="r-muted">{problem.text.slice(0,120)}</span></li>)}</ul></>:null}
   </section>:null}
   {done.length?<section className="operator-surface workbench-form" aria-label="Added" role="status">
    <h2>{busy?`Adding ${done.length} of ${list.people.length}…`:`Added ${added} of ${done.length}`}</h2>
    {stopped.length?<><h3>Added as Do not contact: this address asked to stop or was erased before</h3><ul className="people-list">{stopped.map(item=><li key={item.email}><Link to="/app/opportunities/$id" params={{id:item.id!}}>{item.name}</Link> · {item.email}</li>)}</ul></>:null}
    {existing.length?<><h3>Already in Orbit, left as they are</h3><ul className="people-list">{existing.map(item=><li key={item.email}><Link to="/app/contacts/$id" params={{id:item.existing!}}>{item.name}</Link> · {item.email}</li>)}</ul></>:null}
    {failed.length?<><h3>Not added</h3><ul className="people-list">{failed.map(item=><li key={item.email}>{item.name} · {item.email}: {item.error}</li>)}</ul></>:null}
    {!busy&&added?<p><Link to="/app/opportunities">See them in Records</Link> · <Link to="/app">Open NOW</Link></p>:null}
   </section>:null}
  </div>
  <div className="operator-surface workbench-actions"><Link to="/app/opportunities">Cancel</Link><button type="button" className="operator-button" disabled={busy||!list.people.length||!stage} onClick={()=>void add()}>{busy?'Adding…':`Add ${list.people.length} ${list.people.length===1?'person':'people'}`}</button></div>
 </div>;
}
