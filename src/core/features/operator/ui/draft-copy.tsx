import {useState} from 'react';

/** The reviewed subject and message as text, for sending from the person's own mailbox while Orbit has no sender. */
export function DraftCopy({subject,body}:{subject:string;body:string}){
 const [copied,setCopied]=useState<'subject'|'message'|'failed'|null>(null);
 async function copy(part:'subject'|'message'){
  try{await navigator.clipboard.writeText(part==='subject'?subject:body);setCopied(part);}catch{setCopied('failed');}
 }
 return <p className="draft-copy"><button type="button" onClick={()=>void copy('subject')}>Copy subject</button> <button type="button" onClick={()=>void copy('message')}>Copy message</button>{copied&&<span role="status"> {copied==='failed'?'Your browser did not allow copying. Select the text above instead.':`Copied the ${copied}.`}</span>}</p>;
}
