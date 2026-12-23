import {draftRecordLinks} from './record-mail-links';
import {isRecordMailDatabase,recordMailRecipientScope} from './record-mail-storage';
import { createId } from '../../shared/ids';
import { WorkbenchError } from '../workbench/repository';
/** An email saved on a deal that has since been won or lost stays with it as history, as one written there afterwards does (OUT-017). */
function keepWithClosedDeal(db:D1Database,id:string,input:{revision:number;reviewedUpdatedAt:string}){
 const closed=`id=? AND revision=? AND updated_at=? AND is_stale=1 AND EXISTS(SELECT 1 FROM opportunities o WHERE o.id=drafts.opportunity_id AND o.lifecycle<>'open')`,draft=[id,input.revision,input.reviewedUpdatedAt];
 return [
  db.prepare(`UPDATE record_mail_context SET history_opportunity_id=(SELECT opportunity_id FROM drafts WHERE id=draft_id) WHERE draft_id IN(SELECT id FROM drafts WHERE ${closed})`).bind(...draft),
  db.prepare(`UPDATE drafts SET opportunity_id=NULL,recommendation_id=NULL WHERE ${closed}`).bind(...draft),
 ];
}
export async function confirmDraftReview(db:D1Database,id:string,actor:string,input:{revision:number;reviewedUpdatedAt:string;recipientContactId:string;recipientEmail:string;subject:string;body:string}){
 const at=new Date().toISOString(),entry=createId(),closed=isRecordMailDatabase(db)?keepWithClosedDeal(db,id,input):[];
 const results=await db.batch([
  ...closed,
  db.prepare(`UPDATE drafts SET merge_review_json=NULL,recipient_contact_id=?,recipient_email=?,subject=?,body=?,revision=revision+1,is_stale=0,stale_reason=NULL,recommendation_id=(SELECT id FROM recommendations WHERE opportunity_id=drafts.opportunity_id AND is_current=1),updated_at=? WHERE id=? AND revision=? AND updated_at=? AND is_stale=1 AND EXISTS(SELECT 1 FROM contacts c LEFT JOIN opportunity_contacts oc ON oc.contact_id=c.id AND oc.opportunity_id=drafts.opportunity_id LEFT JOIN opportunities o ON o.id=oc.opportunity_id WHERE c.id=? AND c.contactability='contactable' AND lower(trim(c.email))=lower(trim(?)) AND (drafts.opportunity_id IS NULL OR (o.lifecycle='open' AND oc.contact_id IS NOT NULL))${recordMailRecipientScope(db,'drafts')})`).bind(input.recipientContactId,input.recipientEmail.trim().toLowerCase(),input.subject,input.body,at,id,input.revision,input.reviewedUpdatedAt,input.recipientContactId,input.recipientEmail),
  db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) SELECT ?,'draft.reviewed',?,?,'operator',?,'outreach',? WHERE EXISTS(SELECT 1 FROM drafts WHERE id=? AND revision=? AND updated_at=?)").bind(entry,at,at,actor,JSON.stringify({draftId:id,reviewedUpdatedAt:input.reviewedUpdatedAt}),id,input.revision+1,at),
  db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) SELECT ?,'opportunity',opportunity_id FROM drafts WHERE id=? AND revision=? AND updated_at=? AND opportunity_id IS NOT NULL").bind(entry,id,input.revision+1,at),
  ...draftRecordLinks(db,id,entry)
 ]);
 if(results[closed.length]!.meta.changes!==1){
  const over=await db.prepare("SELECT 1 FROM drafts d JOIN opportunities o ON o.id=d.opportunity_id WHERE d.id=? AND o.lifecycle<>'open'").bind(id).first();
  throw new WorkbenchError(409,over?'This deal is won or lost, so this draft can no longer go out on it. Write the email again from the deal.':'The draft or recipient changed again, or this contact must not be contacted. Reload before confirming.');
 }
 return {reviewed:true,revision:input.revision+1};
}
