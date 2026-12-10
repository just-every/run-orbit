import {draftRecordLinks} from './record-mail-links';
import {renderDraft} from '../drafts/render';
import {createId} from '../../shared/ids';
import {WorkbenchError} from '../workbench/repository';

/** The draft's by-hand send, if its person said they sent it: when they said so and who. Orbit sent nothing. */
export async function draftSentByHand(db:D1Database,draftId:string){
 return await db.prepare("SELECT t.occurred_at AS at,o.display_name AS by,json_extract(t.payload_json,'$.recipient') AS recipient,json_extract(t.payload_json,'$.subject') AS subject,json_extract(t.payload_json,'$.body') AS body FROM timeline_entries t LEFT JOIN operators o ON o.id=t.actor_id WHERE t.kind='draft.sent-by-hand' AND json_extract(t.payload_json,'$.draftId')=? ORDER BY t.occurred_at DESC LIMIT 1").bind(draftId).first<{at:string;by:string|null;recipient:string;subject:string;body:string}>();
}

/** A person copied the message and sent it from their own mailbox, and says so. The draft stops being an unsent draft and
 * the record shows who said it and when. No message row is made: Orbit did not send it and has no delivery report. */
export async function markDraftSentByHand(db:D1Database,id:string,actor:string){
 // The text a person copied is the rendered message, so that is what the record keeps.
 const {draft:{revision,recipient_email:recipient},review}=await renderDraft(db,id,actor),{subject,body}=review;
 const at=new Date().toISOString(),entry=createId();
 await db.batch([
  db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) SELECT ?,'draft.sent-by-hand',?,?,'operator',?,'outreach',? WHERE EXISTS(SELECT 1 FROM drafts WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM outbound_messages WHERE draft_id=? AND state NOT IN('draft','cancelled')) AND NOT EXISTS(SELECT 1 FROM timeline_entries WHERE kind='draft.sent-by-hand' AND json_extract(payload_json,'$.draftId')=?)").bind(entry,at,at,actor,JSON.stringify({draftId:id,revision,recipient,subject,body}),id,revision,id,id),
  db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT ?,'opportunity',opportunity_id FROM drafts WHERE id=? AND opportunity_id IS NOT NULL AND EXISTS(SELECT 1 FROM timeline_entries WHERE id=?)").bind(entry,id,entry),
  ...draftRecordLinks(db,id,entry),
  db.prepare("INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at) SELECT ?,?,'draft.sent-by-hand','draft',?,?,? WHERE EXISTS(SELECT 1 FROM timeline_entries WHERE id=?)").bind(createId(),actor,id,JSON.stringify({revision}),at,entry)
 ]);
 if(!await db.prepare('SELECT 1 FROM timeline_entries WHERE id=?').bind(entry).first())throw new WorkbenchError(409,'This message was already sent, marked as sent by hand, or the draft changed.');
 return {sentByHand:true,at};
}
