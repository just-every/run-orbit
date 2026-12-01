import {parseMessage} from '../capture/mime';
import {WorkbenchError} from '../workbench/repository';
import {replySender} from './reply-sender';

const messageId=/<[^\s<>@\x00-\x1f\x7f-\uffff]+@[^\s<>@\x00-\x1f\x7f-\uffff]+>/g;
const referenceLimit=980;
export function capturedReplySubject(subject:string|null){
 const original=(subject??'').replace(/[\r\n\x00]/g,' ').trim();
 return (/^re\s*:/i.test(original)?original:original?`Re: ${original}`:'Re:').slice(0,998);
}
export function capturedReplyHeaders(headers:string){
 const message=parseMessage(headers+'\n\n');
 const from=message.rawHeaderAll('from'),replyTo=message.rawHeaderAll('reply-to'),ids=message.headerAll('message-id');
 const sender=from.length===1?replySender(from[0]!):null;
 const recipient=replyTo.length===0?sender:replyTo.length===1?replySender(replyTo[0]!):null;
 const parent=ids.length===1?ids[0]:undefined;
 if(!sender||!recipient||!parent||parent.match(messageId)?.[0]!==parent||parent.length>referenceLimit)
  throw new WorkbenchError(409,'This captured email has no unambiguous reply address and Message-ID.');
 const ancestors=(message.headerAll('references').join(' ')||message.headerAll('in-reply-to').join(' ')).match(messageId)??[];
 const [root,...recent]=[...new Set(ancestors)].filter(id=>id!==parent);
 // Keep the directly answered message last so transports use it for In-Reply-To.
 const chain=[parent];
 let length=parent.length;
 const keepRoot=root!==undefined&&root.length+1+length<=referenceLimit;
 const limit=keepRoot?referenceLimit-root.length-1:referenceLimit;
 // Keep the header usable by the managed relay, which accepts up to twenty IDs.
 for(const id of recent.slice(keepRoot?-18:-19).reverse()){
  if(length+id.length+1>limit)break;
  chain.push(id);
  length+=id.length+1;
 }
 if(keepRoot)chain.push(root);
 return {sender,recipient,inReplyTo:parent,references:chain.reverse().join(' ')};
}

export const replyDraftMarker=(draftId:string)=>`t.id=${draftId} AND t.kind='draft.created' AND json_extract(t.payload_json,'$.replyCaptureItemId') IS NOT NULL`;

export async function replyDraftEvidence(db:D1Database,draftId:string){
 return db.prepare(`SELECT json_extract(t.payload_json,'$.replyCaptureItemId') AS id,c.headers,s.subject
  FROM timeline_entries t LEFT JOIN capture_items c ON c.id=json_extract(t.payload_json,'$.replyCaptureItemId') AND c.kind='message'
  LEFT JOIN signals s ON s.id=c.signal_id WHERE ${replyDraftMarker('?')}`)
  .bind(draftId).first<{id:string;headers:string|null;subject:string|null}>();
}

/** The draft-created entry records the source of a reply without copying its private original. */
export async function replyDraftSource(db:D1Database,draftId:string,recipientEmail:string){
 const source=await replyDraftEvidence(db,draftId);
 if(!source)return null;
 if(source.headers===null)throw new WorkbenchError(409,'The captured email is unavailable. Start a new draft to email this contact.');
 const {recipient,inReplyTo,references}=capturedReplyHeaders(source.headers);
 if(recipient!==recipientEmail.trim().toLowerCase())throw new WorkbenchError(409,'Keep the captured email’s reply address to send this reply.');
 return {inReplyTo,references,subject:capturedReplySubject(source.subject),guard:db.prepare(`INSERT INTO runtime_controls(name,value)
  SELECT 'record_mail_reply_source',NULL WHERE NOT EXISTS(SELECT 1 FROM timeline_entries t JOIN capture_items c ON c.id=?
   JOIN signals s ON s.id=c.signal_id WHERE ${replyDraftMarker('?')} AND json_extract(t.payload_json,'$.replyCaptureItemId')=c.id AND c.headers=? AND s.subject IS ?)`)
  .bind(source.id,draftId,source.headers,source.subject)};
}
