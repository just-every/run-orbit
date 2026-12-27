import {useRef,useState} from 'react';
import {useNavigate} from '@tanstack/react-router';
import {InlineConfirm} from '../autosave/inline-confirm';
import {formatDateTime,formatDay,formatTime} from '../formatters';
import {recordsRequest,type RecordKind} from '../records-api';
import {listPath} from '../records-query';
import {closedOn} from './deal-outcome';

type DealCounts={opportunityId:string;count:number}[];
interface ErasureReceipt {withdrawnTaskRequests?:DealCounts;removedDealTasks?:DealCounts}
declare module '@tanstack/react-router' {
 interface HistoryState extends ErasureReceipt {}
}

type Asking={kind:'won'|'lost'}|{kind:'delete'}|null;
const noun:Record<RecordKind,string>={opportunity:'opportunity',contact:'contact',company:'company'};
// A deal closes as a yes or a no: words that read the same for a customer buying and a person taking an invitation.
const answer={won:'yes',lost:'no'} as const;

/** "Created 29 Oct 2026, 4:41 pm · updated 7:05 pm": the update's day only when it differs. */
export function CreatedLine({created,updated}:{created?:string;updated?:string}){
 if(!created)return null;
 const sameDay=updated&&formatDay(updated)===formatDay(created);
 return <p className="r-created">Created {formatDateTime(created)}{updated&&updated!==created?` · updated ${sameDay?formatTime(updated):formatDateTime(updated)}`:''}</p>;
}

/** The record's foot: a deal closes as won or lost (asking once, with why) or reopens; any record deletes, asking once
 * in the same place. Never a dialog. */
export function RecordFoot({kind,id,name,record,deleteSentence,onChanged}:{kind:RecordKind;id:string;name:string;record:Record<string,any>;deleteSentence:string;onChanged:()=>void}){
 const navigate=useNavigate(),opener=useRef<HTMLButtonElement|null>(null),[asking,setAsking]=useState<Asking>(null),[reason,setReason]=useState(''),[day,setDay]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function run(work:()=>Promise<void>){setBusy(true);setError('');try{await work();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const close=(state:'won'|'lost'|'open')=>run(async()=>{await recordsRequest(`records/opportunity/${id}/lifecycle`,'POST',{state,reason:state==='open'?'':reason,...(state!=='open'&&day?{closed_on:day}:{})});setAsking(null);setReason('');setDay('');onChanged();});
 const remove=()=>run(async()=>{
  const {withdrawnTaskRequests,removedDealTasks}=await recordsRequest<ErasureReceipt>(`records/${kind}/${id}`,'DELETE',{confirmed:true});
  await navigate({to:listPath[kind],replace:true,ignoreBlocker:true,state:{withdrawnTaskRequests,removedDealTasks}});
 });
 // Keeping things as they were returns focus to the button that asked.
 const keep=()=>{setAsking(null);setError('');requestAnimationFrame(()=>opener.current?.focus());};
 const ask=(next:Asking)=>(event:React.MouseEvent<HTMLButtonElement>)=>{opener.current=event.currentTarget;setAsking(next);setError('');};
 const closed=kind==='opportunity'&&record.lifecycle!=='open';
 return <div className="r-foot">
  {closed?<p className="r-closed">{closedOn(record)}{record.close_reason?` · ${record.close_reason}`:''}</p>:null}
  <div className="r-foot-actions">
   {kind==='opportunity'&&!closed?<><button type="button" className="r-pill" aria-expanded={asking?.kind==='won'} onClick={ask({kind:'won'})}>They said yes</button><button type="button" className="r-pill" aria-expanded={asking?.kind==='lost'} onClick={ask({kind:'lost'})}>They said no</button></>:null}
   {closed?<button type="button" className="r-pill" disabled={busy} onClick={()=>void close('open')}>Reopen</button>:null}
   <button type="button" className="operator-text-button r-danger" aria-expanded={asking?.kind==='delete'} onClick={ask({kind:'delete'})}>Delete {noun[kind]}</button>
  </div>
  {asking&&asking.kind!=='delete'?<InlineConfirm focusAction={false} sentence={`Close ${name}: they said ${answer[asking.kind]}? Its scheduled follow-ups stop.`} action={`Close: said ${answer[asking.kind]}`} keep="Cancel" busy={busy} error={error} onConfirm={()=>void close(asking.kind)} onKeep={keep}>
   <label>Why it closed<textarea autoFocus rows={2} maxLength={2000} value={reason} onChange={event=>setReason(event.target.value)}/></label>
   <label>Day they said {answer[asking.kind]} (today if left empty)<input type="date" value={day} onChange={event=>setDay(event.target.value)}/></label>
  </InlineConfirm>:null}
  {asking?.kind==='delete'?<InlineConfirm sentence={deleteSentence} action="Delete" keep="Keep it" busy={busy} error={error} onConfirm={()=>void remove()} onKeep={keep}>
   {kind==='contact'?<p>Check tasks and pending approvals first. Orbit removes tasks and withdraws requests linked only to this contact’s deals, even if the work was for someone else. Workflow versions that reference this contact will stop. The owner can review them in Workflows.</p>:null}
  </InlineConfirm>:null}
  {!asking&&error?<p className="r-fail" role="alert">{error}</p>:null}
  <CreatedLine created={record.created_at} updated={record.updated_at}/>
 </div>;
}
