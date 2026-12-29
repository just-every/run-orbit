import {useCallback,useState} from 'react';
import {InlineConfirm} from './autosave/inline-confirm';
import {useOperatorResource} from './use-operator-resource';
import {workbenchRequest} from './workbench-api';

export const effect='The company’s mail relay is told. That ends all outreach to them for good, and every newsletter or list they get from this company, from any tool. They can sign up to a list again themselves; Orbit still cannot email them.';

interface Person{email:string;name:string|null;contactId:string|null;why:string;said:string}
const row={display:'flex',gap:8,alignItems:'flex-start',fontWeight:400} as const,space={marginTop:16} as const,box={width:'auto',flex:'none'} as const;
const people=(count:number)=>count===1?'1 person':`${count} people`;
/** People Orbit does not write to without a record that they asked. Telling the relay cannot be undone, so a person decides who did. */
export function CompanyStopList({count,onDecided}:{count:number;onDecided:()=>void}){
 const {data,error,reload}=useOperatorResource('company-mail-undecided',useCallback(async()=>(await workbenchRequest<{people:Person[]}>('/company-mail/undecided')).people,[]));
 const [chosen,setChosen]=useState<ReadonlySet<string>>(new Set()),[confirming,setConfirming]=useState(false),[busy,setBusy]=useState(false),[failure,setFailure]=useState('');
 const groups=new Map<string,Person[]>();for(const person of data??[])groups.set(person.said,[...groups.get(person.said)??[],person]);
 const choose=(emails:string[],on:boolean)=>{setConfirming(false);setChosen(current=>{const next=new Set(current);for(const email of emails)if(on)next.add(email);else next.delete(email);return next;});};
 async function decide(asked:boolean){
  setBusy(true);setFailure('');
  try{await workbenchRequest('/company-mail/undecided',{emails:[...chosen],asked});setChosen(new Set());setConfirming(false);reload();onDecided();}
  catch(problem){setFailure(problem instanceof Error?problem.message:'Nothing was saved. Try again.');}
  finally{setBusy(false);}
 }
 return <details data-testid="company-stop-list"><summary>{people(count)} on Do not contact without a record that they asked to stop</summary>
  <p>Orbit does not write to them, and has not told the company’s mail relay. Check each original before deciding who asked to stop. A bounce alone does not prove a refusal. Only confirmed refusals go to the relay. Leave uncertain cases undecided.</p>
  {error?<p role="alert">{error.message}</p>:!data?<p>Loading…</p>:[...groups].map(([said,group])=>{const emails=group.map(person=>person.email),all=emails.every(email=>chosen.has(email));return <fieldset key={said} style={space}><legend>{said}</legend>
   {group.length>1?<label style={row}><input style={box} type="checkbox" checked={all} onChange={()=>choose(emails,!all)}/> <span>All {group.length}</span></label>:null}
   <ul>{group.map(person=><li key={person.email}><label style={row}><input style={box} type="checkbox" checked={chosen.has(person.email)} onChange={event=>choose([person.email],event.target.checked)}/> <span style={{overflowWrap:'anywhere'}}>{person.name&&person.name!==person.email?`${person.name} · `:''}{person.email}</span></label></li>)}</ul></fieldset>;})}
  {data&&data.length<count?<p>These are the first {data.length}. The rest follow.</p>:null}
  {confirming?<InlineConfirm sentence={`Pass on that ${people(chosen.size)} asked to stop? ${effect}`} action="They asked to stop" keep="Go back" busy={busy} error={failure} onConfirm={()=>void decide(true)} onKeep={()=>setConfirming(false)}/>
   :<><div className="workbench-actions"><button type="button" className="operator-button" disabled={busy||!chosen.size} onClick={()=>setConfirming(true)}>They asked to stop</button><button type="button" className="operator-text-button" disabled={busy||!chosen.size} onClick={()=>void decide(false)}>They did not ask</button></div>{failure?<p role="alert">{failure}</p>:null}</>}
 </details>;
}
