import {useState} from 'react';
import {workbenchRequest} from './workbench-api';

/** The reviewed subject and message as text, for sending from the person's own mailbox while Orbit has no sender.
 * After sending it, the person says so: Orbit records their word, not a delivery. */
export function DraftCopy({draftId,subject,body,onSentByHand}:{draftId:string;subject:string;body:string;onSentByHand?:()=>void}){
 const [copied,setCopied]=useState<'subject'|'message'|'failed'|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function copy(part:'subject'|'message'){
  try{await navigator.clipboard.writeText(part==='subject'?subject:body);setCopied(part);}catch{setCopied('failed');}
 }
 async function sentByHand(){
  setBusy(true);setError('');
  try{await workbenchRequest(`/drafts/${draftId}/sent-by-hand`,{});onSentByHand?.();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <><p className="draft-copy"><button type="button" onClick={()=>void copy('subject')}>Copy subject</button> <button type="button" onClick={()=>void copy('message')}>Copy message</button>{copied&&<span role="status"> {copied==='failed'?'Your browser did not allow copying. Select the text above instead.':`Copied the ${copied}.`}</span>}</p>
  <p className="draft-copy"><button type="button" disabled={busy} onClick={()=>void sentByHand()}>I sent this from my own mailbox</button> Orbit does not send it. This records that you did, and when.</p>
  {error&&<p role="alert">{error}</p>}</>;
}
