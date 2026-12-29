import {useEffect,useMemo,useState,type ChangeEvent} from 'react';
import {Link} from '@tanstack/react-router';
import {OperatorState} from './operator-shell';
import {workbenchRequest,WorkbenchRequestError} from './workbench-api';
import {readPeopleList} from './people-list';
import {recordsRequest} from './records-api';

type Stage={id:string;name:string;pipelineName?:string};
type Owner={id:string;display_name:string};
type Outcome={line:number;erasedRows?:number;name:string;email:string;id?:string;contactability?:string;existing?:string;error?:string;uncertain?:boolean};

/** Screen before preview and again at creation. An unreadable receipt or
 * contact cannot establish whether the person was added or may be contacted. */
export function AddPeopleList({stages,owners}:{stages:Stage[];owners:Owner[]}){
 const [text,setText]=useState(''),[stageId,setStageId]=useState(''),[ownerId,setOwnerId]=useState('');
 const [leftOut,setLeftOut]=useState(0);
 const [busy,setBusy]=useState(false),[done,setDone]=useState<Outcome[]>([]),[fileError,setFileError]=useState('');
 const parsed=useMemo(()=>readPeopleList(text),[text]);
 const [preview,setPreview]=useState<{source:typeof parsed;omitted:Set<number>;error?:string}>();
 useEffect(()=>{
  if(!parsed.people.length)return;
  let current=true;
  const timer=setTimeout(async()=>{
   const omitted=new Set<number>();
   try{
    for(let at=0;current&&at<parsed.people.length;at+=1000){
     const rows=parsed.people.slice(at,at+1000).map(({name,email})=>({name,email}));
     const result=await workbenchRequest<{omitted:number[]}>('/people-preview',rows);
     for(const index of result.omitted)omitted.add(at+index);
    }
    if(current)setPreview({source:parsed,omitted});
   }catch{if(current)setPreview({source:parsed,omitted,error:'Could not check earlier erasures. Check the list and try again.'});}
  },300);
  return ()=>{current=false;clearTimeout(timer);};
 },[parsed]);
 const checked=preview?.source===parsed?preview:null;
 const list={...parsed,people:checked&&!checked.error?parsed.people.filter((_,index)=>!checked.omitted.has(index)):[]};
 const stage=stageId||stages[0]?.id||'';
 async function choose(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];setFileError('');if(!file)return;
  if(file.size>1_000_000){setFileError('That file is over 1 MB. Use a screened file with just names and addresses.');return;}
  setDone([]);setText(await file.text());
 }
 async function add(){
  setBusy(true);setDone([]);setLeftOut(checked?.omitted.size??0);const outcomes:Outcome[]=[];
  for(const person of list.people){
   try{
    const {id,erasedRows}=await workbenchRequest<{id:string;erasedRows?:number}>('/opportunities',{fromList:true,title:person.name,ownerId:ownerId||null,stageId:stage,valueCents:0,contactIds:[],contactName:person.name,email:person.email});
    if(erasedRows){outcomes.push({line:person.line,name:'',email:'',erasedRows});setDone([...outcomes]);continue;}
    const deal=await recordsRequest<{contacts:{contactability?:string}[]}>(`records/opportunity/${id}`).catch(()=>null);
    const contactability=deal?.contacts?.length===1?deal.contacts[0]!.contactability:undefined;
    outcomes.push({...person,id,contactability,uncertain:contactability!=='do_not_contact'&&contactability!=='contactable'});
   }
   catch(error){
    if(error instanceof WorkbenchRequestError&&error.status===409&&error.recordId)outcomes.push({...person,existing:error.recordId});
    else if(error instanceof WorkbenchRequestError&&[400,403,409].includes(error.status))outcomes.push({...person,error:error.message});
    else outcomes.push({...person,uncertain:true});
   }
   setDone([...outcomes]);
  }
  setBusy(false);
  if(outcomes.every(item=>item.id||item.erasedRows||item.existing)){
   setText('');
  }
 }
 const omitted=done.reduce((n,item)=>n+(item.erasedRows??0),0)+leftOut,added=done.filter(item=>item.id).length;
 const stopped=done.filter(item=>item.contactability==='do_not_contact'),uncertain=done.filter(item=>item.uncertain);
 const unstopped=done.filter(item=>item.contactability==='contactable');
 const existing=done.filter(item=>item.existing),failed=done.filter(item=>item.error);
 return <div className="workbench-create workbench-create--entry">
  <div className="workbench-create__fields">
   <section className="operator-surface workbench-form">
    <h2>People</h2>
    <p><strong>Before pasting or uploading, exclude erased people at source, including earlier addresses and new IDs.</strong> Enter one name and email per line. <a href="/moving-guide.html">Check stops before sending</a></p>
    <label>List of people<textarea rows={10} disabled={busy} value={text} placeholder="Priya Nair, priya@example.org" onChange={event=>{setText(event.target.value);setDone([]);}}/></label>
    <label>CSV or text file<input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" disabled={busy} onChange={event=>void choose(event)}/></label>
    {fileError?<OperatorState kind="error">{fileError}</OperatorState>:null}
   </section>
   <section className="operator-surface workbench-form">
    <h2>Pipeline</h2>
    <label>Pipeline stage<select disabled={busy} value={stage} onChange={event=>setStageId(event.target.value)}>{stages.map(item=><option key={item.id} value={item.id}>{item.pipelineName?`${item.pipelineName} / `:''}{item.name}</option>)}</select></label>
    <label>Owner<select aria-label="Owner" disabled={busy} value={ownerId} onChange={event=>setOwnerId(event.target.value)}><option value="">Unassigned</option>{owners.map(owner=><option key={owner.id} value={owner.id}>{owner.display_name}</option>)}</select></label>
   </section>
   {text.trim()&&!done.length?<section className="operator-surface workbench-form" aria-label="Ready to add">
    <p><strong>Check the list before adding.</strong> A new record gives no permission to send.</p>
    {parsed.people.length&&!checked?<p role="status">Checking earlier erasures…</p>:null}
    {checked?.error?<OperatorState kind="error">{checked.error}</OperatorState>:null}
    {checked?.omitted.size?<p>{checked.omitted.size} left out after erasure.</p>:null}
    <h2>{list.people.length} {list.people.length===1?'person':'people'} ready</h2>
    {list.people.length?<ul className="people-list">{list.people.slice(0,200).map(person=><li key={person.email}>{person.name} · {person.email}{person.nameFromEmail?' (name taken from the address)':''}</li>)}</ul>:null}
    {list.people.length>200?<p>and {list.people.length-200} more.</p>:null}
    {list.problems.length?<><h3>{list.problems.length} {list.problems.length===1?'line is':'lines are'} left out</h3><ul className="people-list">{list.problems.map(problem=><li key={problem.line}>Line {problem.line}: {problem.reason} <span className="r-muted">{problem.text.slice(0,120)}</span></li>)}</ul></>:null}
   </section>:null}
   {done.length?<section className="operator-surface workbench-form" aria-label="Added" role="status">
    <h2>{busy?`Adding ${done.length} of ${list.people.length}…`:uncertain.some(item=>!item.id)?`${added} confirmed added`:`Added ${added} of ${done.filter(item=>!item.erasedRows).length+omitted}`}</h2>
    {omitted?<p>{omitted} {omitted===1?'person was':'people were'} left out after erasure.</p>:null}
    {uncertain.length?<><h3>Check in Records</h3><p>Keep contact paused. Check the saved deal and each person’s stops before doing anything else. Do not add them again.</p>
     <ul className="people-list">{uncertain.map(item=><li key={item.email}>{item.id?<Link to="/app/opportunities/$id" params={{id:item.id}}>{item.name}</Link>:item.name} · {item.email} · {item.id?'Added, contact status unknown':'Addition unconfirmed'}</li>)}</ul></>:null}
    {stopped.length?<><h3>Added as Do not contact</h3><ul className="people-list">{stopped.map(item=><li key={item.email}><Link to="/app/opportunities/$id" params={{id:item.id!}}>{item.name}</Link> · {item.email}</li>)}</ul></>:null}
    {unstopped.length?<><h3>Added with no stop recorded</h3><p>Check permission and earlier stops before sending.</p><ul className="people-list">{unstopped.map(item=><li key={item.email}><Link to="/app/opportunities/$id" params={{id:item.id!}}>{item.name}</Link> · {item.email}</li>)}</ul></>:null}
    {existing.length?<><h3>Already in Orbit, left as they are</h3><ul className="people-list">{existing.map(item=><li key={item.email}><Link to="/app/contacts/$id" params={{id:item.existing!}}>{item.name}</Link> · {item.email}</li>)}</ul></>:null}
    {failed.length?<><h3>Not added</h3><ul className="people-list">{failed.map(item=><li key={item.email}>{item.name} · {item.email}: {item.error}</li>)}</ul></>:null}
    {!busy&&(added||uncertain.length)?<p><Link to="/app/opportunities">Open Records</Link> · <Link to="/app">Open NOW</Link></p>:null}
   </section>:null}
  </div>
  <div className="operator-surface workbench-actions"><Link to="/app/opportunities">{done.length&&!busy?'Done':'Cancel'}</Link><button type="button" className="operator-button" disabled={busy||!list.people.length||!stage||!!done.length} onClick={()=>void add()}>{busy?'Adding…':done.length?'Edit list to add more':`Add ${list.people.length} ${list.people.length===1?'person':'people'}`}</button></div>
 </div>;
}
